// Autopilot: when the game ends, close calls count and every phone gets the results, with no host action.
// Local only. Usage: node scripts/test-autopilot.mjs http://localhost:8787
const [base = 'http://localhost:8787'] = process.argv.slice(2);
let ok = 0, bad = 0; const t = (name, cond, info = '') => { cond ? ok++ : bad++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(info).slice(0, 400))); };
const call = async (path, { method = 'GET', body, host, game, player } = {}) => {
  const form = body instanceof FormData;
  const r = await fetch(base + path, { method, headers: { ...(body && !form ? { 'content-type': 'application/json' } : {}), ...(host ? { 'x-admin': host } : {}), ...(game ? { 'x-game': game } : {}), ...(player ? { 'x-player': player } : {}) }, body: form ? body : body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const pic = () => new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'], { type: 'image/svg+xml' });
const SPOT = { lat: 40.7265, lng: -74.0065 };

async function setup(autopilot) {
  const host = (await call('/api/auth/start', { method: 'POST' })).token;
  const g = await call('/api/admin/game', { method: 'POST', host, body: { name: 'Auto test' } });
  const H = { host, game: g.code };
  if (!autopilot) await call('/api/admin/game', { method: 'PATCH', ...H, body: { autopilot: false } });
  const fd = new FormData(); fd.append('image', pic(), 'i.svg'); fd.append('thumb', pic(), 't.svg'); fd.append('lat', SPOT.lat); fd.append('lng', SPOT.lng);
  await call('/api/admin/photos', { method: 'POST', ...H, body: fd });
  const st = await call('/api/admin/state', H);
  const [ta, tb] = st.teams, photo = st.photos[0];
  const a = await call('/api/join', { method: 'POST', game: g.code, body: { name: 'Ann', team_id: ta.id } });
  const b = await call('/api/join', { method: 'POST', game: g.code, body: { name: 'Bob', team_id: tb.id } });
  const send = (tok, dLat) => { const f = new FormData(); f.append('photo_id', photo.id); f.append('lat', SPOT.lat + dLat); f.append('lng', SPOT.lng); f.append('acc', 10); f.append('photo', pic(), 'p.svg'); return call('/api/checkin', { method: 'POST', player: tok, body: f }); };
  return { H, st, ta, tb, a, b, send, photo };
}

// --- autopilot on (the default for a new game)
let G = await setup(true);
t('a new game is on autopilot', G.st.game.autopilot === 1 || G.st.game.autopilot === true, G.st.game);
await call('/api/admin/game', { method: 'PATCH', ...G.H, body: { action: 'start', countdown: 0 } });
let st = await call('/api/admin/state', G.H);
t('started without a length, it gets an hour', st.game.ends_at && Math.abs(st.game.ends_at - st.game.started_at - 3600000) < 5000, st.game);
await G.send(G.a.token, 0);       // right on the spot
await G.send(G.b.token, 0.0005);  // about 55 m away: a close call
st = await call('/api/admin/state', G.H);
const status = (teamId) => st.finds.find((f) => f.team_id === teamId)?.status;
t('on the spot counts; a near miss waits', status(G.ta.id) === 'auto' && status(G.tb.id) === 'pending', st.finds.map((f) => f.status));
let pv = await call('/api/poll', { method: 'POST', player: G.b.token, body: {} });
t('nothing is revealed while the game is on', pv.game.revealed === false && pv.teams.every((x) => x.score === undefined), pv.teams);
await call('/api/admin/game', { method: 'PATCH', ...G.H, body: { action: 'end' } });
pv = await call('/api/poll', { method: 'POST', player: G.b.token, body: {} });
t('when it ends, phones get the results with nobody pressing reveal', pv.game.status === 'ended' && pv.game.revealed === true, pv.game);
t('the close call counted', pv.finds.find((f) => f.by_me)?.counted === true && pv.teams.find((x) => x.id === G.tb.id)?.score > 0, [pv.finds, pv.teams]);
st = await call('/api/admin/state', G.H);
t('the host sees it as approved', status(G.tb.id) === 'approved', st.finds.map((f) => f.status));
const tv = await call('/api/tv?g=' + G.H.game);
t('the TV gets the results too', tv.game.revealed === true);
await call('/api/admin/game', { method: 'DELETE', ...G.H });

// --- autopilot off: the host judges and reveals, as before
G = await setup(false);
await call('/api/admin/game', { method: 'PATCH', ...G.H, body: { action: 'start', countdown: 0 } });
st = await call('/api/admin/state', G.H);
t('with autopilot off there is no timer unless one is set', !st.game.ends_at, st.game);
await G.send(G.b.token, 0.0005);
await call('/api/admin/game', { method: 'PATCH', ...G.H, body: { action: 'end' } });
pv = await call('/api/poll', { method: 'POST', player: G.b.token, body: {} });
t('with autopilot off, nothing is revealed until the host does it', pv.game.status === 'ended' && pv.game.revealed === false, pv.game);
st = await call('/api/admin/state', G.H);
t('and the close call still waits for the judge', status(G.tb.id) === 'pending');
await call('/api/admin/game', { method: 'DELETE', ...G.H });

console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
