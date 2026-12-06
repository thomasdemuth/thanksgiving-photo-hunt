// Land Grab: the play area in squares, taking one with a picture, the 10-minute lock, stealing, the hot square.
// Local only. Usage: node scripts/test-land.mjs http://localhost:8787
const [base = 'http://localhost:8787'] = process.argv.slice(2);
let ok = 0, bad = 0; const t = (name, cond, info = '') => { cond ? ok++ : bad++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(info).slice(0, 400))); };
const call = async (path, { method = 'GET', body, host, game, player } = {}) => {
  const form = body instanceof FormData;
  const r = await fetch(base + path, { method, headers: { ...(body && !form ? { 'content-type': 'application/json' } : {}), ...(host ? { 'x-admin': host } : {}), ...(game ? { 'x-game': game } : {}), ...(player ? { 'x-player': player } : {}) }, body: form ? body : body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const pic = () => new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'], { type: 'image/svg+xml' });

const host = (await call('/api/auth/start', { method: 'POST' })).token;
const g = await call('/api/admin/game', { method: 'POST', host, body: { name: 'Land test', kind: 'land', pack: 'friends' } });
const H = { host, game: g.code };
let st = await call('/api/admin/state', H);
t('a Land Grab game starts with photo tasks', st.game.kind === 'land' && st.photos.length === 12, st.photos.length);
t("it can't start without a play area", (await call('/api/admin/game', { method: 'PATCH', ...H, body: { action: 'start', countdown: 0 } })).status === 400);
// A square about 500 m across.
const lat0 = 40.7, lng0 = -74, dLat = 250 / 111320, dLng = 250 / (111320 * Math.cos(lat0 * Math.PI / 180));
await call('/api/admin/game', { method: 'PATCH', ...H, body: { boundary: [[lat0 + dLat, lng0 - dLng], [lat0 + dLat, lng0 + dLng], [lat0 - dLat, lng0 + dLng], [lat0 - dLat, lng0 - dLng]] } });
const [ta, tb] = st.teams;
const join = async (name, team) => (await call('/api/join', { method: 'POST', game: g.code, body: { name, team_id: team.id } })).token;
const ann = await join('Ann', ta), bob = await join('Bob', tb);
const poll = (tok) => call('/api/poll', { method: 'POST', player: tok, body: {} });
let a = await poll(ann);
const L = a.land;
t('the play area is cut into 12 to 24 squares', L && L.cells.length >= 12 && L.cells.length <= 24 && L.cells.every((c) => !c.team_id && c.task), L && L.cells.length);
const mid = (i) => [L.north - (Math.floor(i / L.cols) + 0.5) * L.dLat, L.west + ((i % L.cols) + 0.5) * L.dLng];
const claim = (tok, i, { at = mid(i), withPic = true, cell = i } = {}) => { const f = new FormData(); f.append('lat', at[0]); f.append('lng', at[1]); f.append('acc', 10); f.append('cell', cell); if (withPic) f.append('proof', pic(), 'p.svg'); return call('/api/claim', { method: 'POST', player: tok, body: f }); };
const c0 = L.cells[0].i, c1 = L.cells[1].i;
t('nothing can be taken before the game starts', (await claim(ann, c0)).result === 'not_started');
await call('/api/admin/game', { method: 'PATCH', ...H, body: { action: 'start', countdown: 0 } });
t('a square needs a picture', (await claim(ann, c0, { withPic: false })).status === 400);
t('standing outside the area takes nothing', (await claim(ann, c0, { at: [41, -74] })).result === 'outside');
t('you have to be in the square you tapped', (await claim(ann, c0, { at: mid(c1) })).result === 'moved');
const first = await claim(ann, c0);
t('standing in a free square with a picture takes it', first.result === 'claimed' && first.from === null, first);
a = await poll(ann);
const cell0 = a.land.cells.find((c) => c.i === c0);
t('the square is now the team’s and locked for 10 minutes', cell0.team_id === ta.id && Math.abs(cell0.locked_until - Date.now() - 600000) < 5000, cell0);
t('the square gets a new task for the next team', cell0.task !== L.cells[0].task);
t('your own square cannot be taken again', (await claim(ann, c0)).result === 'yours');
const early = await claim(bob, c0);
t('another team is locked out for now', early.result === 'locked' && early.until > Date.now(), early);
let b = await poll(bob);
t('everyone sees the score during the game', b.teams.find((x) => x.id === ta.id).score >= 1 && b.teams.find((x) => x.id === ta.id).held === 1, b.teams.map((x) => [x.name, x.score]));
// Wind the lock back 11 minutes (test servers only) and steal the square.
await call('/api/admin/land-age', { method: 'POST', ...H, body: { minutes: 11 } });
const steal = await claim(bob, c0);
t('once the lock is over, another team can take the square', steal.result === 'claimed' && steal.from === ta.id, steal);
a = await poll(ann);
t('the team that lost it is told who took it', a.lost && a.lost.team_id === tb.id && a.lost.cell === c0, a.lost);
t('the square changed colour', a.land.cells.find((c) => c.i === c0).team_id === tb.id && a.teams.find((x) => x.id === ta.id).held === 0);
// The hot square: taking it is worth 2 extra.
const hot = a.land.hot[Math.floor((Date.now() - a.game.started_at) / a.land.hot_ms) % a.land.hot.length];
const hotCell = a.land.cells.find((c) => c.i === hot);
if (hotCell.team_id) await call('/api/admin/land-age', { method: 'POST', ...H, body: { minutes: 11 } });
const taker = hotCell.team_id === ta.id ? bob : ann, takerTeam = taker === ann ? ta : tb;
const beforeScore = (await poll(taker)).teams.find((x) => x.id === takerTeam.id).score;
const hotTake = await claim(taker, hot);
t('taking the hot square gives 2 extra points', hotTake.result === 'claimed' && hotTake.bonus === 2 && (await poll(taker)).teams.find((x) => x.id === takerTeam.id).score === beforeScore + 3, hotTake);
// The end: results and every picture.
await call('/api/admin/game', { method: 'PATCH', ...H, body: { action: 'end' } });
const end = await poll(bob);
t('when the game ends the results show', end.game.status === 'ended' && end.game.revealed === true, end.game);
t('afterwards everyone sees every picture with its task', end.album.length === 3 && end.album.every((x) => x.proof && x.task), end.album);
t('nothing can be taken after the end', (await claim(ann, c1)).result === 'ended');
await call('/api/admin/game', { method: 'DELETE', ...H });
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
