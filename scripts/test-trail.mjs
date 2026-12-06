// Breadcrumbs: one photo at a time, an answer straight away, hints that cost time, and an early finish.
// Local only. Usage: node scripts/test-trail.mjs http://localhost:8787
const [base = 'http://localhost:8787'] = process.argv.slice(2);
let ok = 0, bad = 0; const t = (name, cond, info = '') => { cond ? ok++ : bad++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(info).slice(0, 400))); };
const call = async (path, { method = 'GET', body, host, game, player } = {}) => {
  const form = body instanceof FormData;
  const r = await fetch(base + path, { method, headers: { ...(body && !form ? { 'content-type': 'application/json' } : {}), ...(host ? { 'x-admin': host } : {}), ...(game ? { 'x-game': game } : {}), ...(player ? { 'x-player': player } : {}) }, body: form ? body : body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const pic = () => new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'], { type: 'image/svg+xml' });

const host = (await call('/api/auth/start', { method: 'POST' })).token;
const g = await call('/api/admin/game', { method: 'POST', host, body: { name: 'Trail test', kind: 'trail' } });
const H = { host, game: g.code };
// Four spots about 300 m apart, running north.
const spots = [0, 1, 2, 3].map((i) => [40.7 + i * 0.003, -74]);
for (const [i, [lat, lng]] of spots.entries()) {
  const fd = new FormData(); fd.append('image', pic(), 'i.svg'); fd.append('thumb', pic(), 't.svg'); fd.append('lat', lat); fd.append('lng', lng);
  await call('/api/admin/photos', { method: 'POST', ...H, body: fd });
}
let st = await call('/api/admin/state', H);
t('a Breadcrumbs game is made with its photos', st.game.kind === 'trail' && st.photos.length === 4, st.game);
await call('/api/admin/photos/' + st.photos[1].id, { method: 'PATCH', ...H, body: { hint: 'By the red door' } });
const [ta, tb] = st.teams;
const join = async (name, team) => (await call('/api/join', { method: 'POST', game: g.code, body: { name, team_id: team.id } })).token;
const ann = await join('Ann', ta), bob = await join('Bob', tb);
const poll = (tok) => call('/api/poll', { method: 'POST', player: tok, body: {} });
const here = (tok, photoId, [lat, lng]) => { const f = new FormData(); f.append('photo_id', photoId); f.append('lat', lat); f.append('lng', lng); f.append('acc', 10); return call('/api/checkin', { method: 'POST', player: tok, body: f }); };
const spotOf = (id) => spots[st.photos.findIndex((p) => p.id === id)];
await call('/api/admin/game', { method: 'PATCH', ...H, body: { action: 'start', countdown: 0 } });

let a = await poll(ann), b = await poll(bob);
t('each team sees just one photo', a.photos.length === 1 && b.photos.length === 1 && a.trail.total === 4 && a.trail.done === 0, a.trail);
t('teams start at different photos', a.trail.current !== b.trail.current, [a.trail.current, b.trail.current]);
t('the hint stays hidden until asked for', a.photos.every((p) => !p.hint) && a.trail.hint === null);
const far = await here(ann, a.trail.current, [41, -74]);
t('the wrong place says so, and nothing moves', far.result === 'far' && (await poll(ann)).trail.done === 0, far);
const skip = st.photos.find((p) => p.id !== a.trail.current);
t("a photo that isn't the current one can't be claimed", (await here(ann, skip.id, spotOf(skip.id))).result === 'far');
const first = await here(ann, a.trail.current, spotOf(a.trail.current));
const a2 = await poll(ann);
t('the right place unlocks the next photo', first.result === 'found' && first.done === 1 && a2.trail.done === 1 && a2.trail.current !== a.trail.current && a2.photos.length === 2, [first, a2.trail]);
t('other teams see the race', (await poll(bob)).teams.find((x) => x.id === ta.id).submitted === 1);

// Hints: the host's words if there are any, otherwise which way to walk.
const want = (await poll(bob)).trail.current, wantSpot = spotOf(want);
const h1 = await call('/api/hint', { method: 'POST', player: bob, body: { lat: wantSpot[0] - 0.003, lng: wantSpot[1] } });
const hosted = want === st.photos[1].id;
t('a hint tells you which way to go, or what the host wrote', h1.ok && (hosted ? h1.text === 'By the red door' : /3[05]0 m to the north/.test(h1.text)), h1);
const h2 = await call('/api/hint', { method: 'POST', player: bob, body: { lat: 0, lng: 0 } });
t('asking twice gives the same hint and counts once', h2.text === h1.text && (await poll(bob)).trail.hints === 1, h2);
t('the hint shows for the whole team', (await poll(bob)).trail.hint === h1.text);

// Ann's team finishes; then Bob's, which ends the game early.
let cur = (await poll(ann)).trail.current, last;
while (cur) { last = await here(ann, cur, spotOf(cur)); cur = (await poll(ann)).trail.current; }
t('finding the last photo finishes the trail', last.result === 'finished' && (await poll(ann)).trail.done === 4, last);
t('the game keeps going for the others', (await poll(bob)).game.status === 'live');
cur = (await poll(bob)).trail.current;
while (cur) { await here(bob, cur, spotOf(cur)); cur = (await poll(bob)).trail.current; }
const end = await poll(bob);
t('when every team is done the game ends and the results show', end.game.status === 'ended' && end.game.revealed === true, end.game);
const ranked = end.teams.filter((x) => x.players > 0 || x.found);
t('the first team to finish wins', end.teams[0].id === ta.id && end.teams[0].found === 4 && end.teams[1].id === tb.id, end.teams.map((x) => [x.name, x.found]));
t('after the results everyone sees all the photos', end.photos.length === 4);
await call('/api/admin/game', { method: 'DELETE', ...H });
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
