// Bingo: a card of things to find, a different arrangement per team, lines score extra, a full card ends the game.
// Local only. Usage: node scripts/test-bingo.mjs http://localhost:8787
const [base = 'http://localhost:8787'] = process.argv.slice(2);
let ok = 0, bad = 0; const t = (name, cond, info = '') => { cond ? ok++ : bad++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(info).slice(0, 400))); };
const call = async (path, { method = 'GET', body, host, game, player } = {}) => {
  const form = body instanceof FormData;
  const r = await fetch(base + path, { method, headers: { ...(body && !form ? { 'content-type': 'application/json' } : {}), ...(host ? { 'x-admin': host } : {}), ...(game ? { 'x-game': game } : {}), ...(player ? { 'x-player': player } : {}) }, body: form ? body : body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const pic = () => new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'], { type: 'image/svg+xml' });

const host = (await call('/api/auth/start', { method: 'POST' })).token;
const packs = await call('/api/admin/packs?kind=bingo', { host });
t('bingo has its own packs', packs.packs.some((p) => p.id === 'city') && packs.packs.every((p) => p.count >= 16), packs);
const g = await call('/api/admin/game', { method: 'POST', host, body: { name: 'Bingo test', kind: 'bingo', pack: 'city' } });
const H = { host, game: g.code };
const st = await call('/api/admin/state', H);
t('a Bingo game starts with 16 squares', st.game.kind === 'bingo' && st.photos.length === 16, st.photos.length);
const [ta, tb] = st.teams;
const join = async (name, team) => (await call('/api/join', { method: 'POST', game: g.code, body: { name, team_id: team.id } })).token;
const ann = await join('Ann', ta), bob = await join('Bob', tb);
const poll = (tok) => call('/api/poll', { method: 'POST', player: tok, body: {} });
const send = (tok, photoId, withPic = true) => { const f = new FormData(); f.append('photo_id', photoId); if (withPic) f.append('proof', pic(), 'p.svg'); return call('/api/checkin', { method: 'POST', player: tok, body: f }); };
await call('/api/admin/game', { method: 'PATCH', ...H, body: { action: 'start', countdown: 0 } });

let a = await poll(ann), b = await poll(bob);
t('each team has a 4 by 4 card', a.bingo.size === 4 && a.bingo.cells.length === 16 && new Set(a.bingo.cells).size === 16, a.bingo);
t('teams have the same things in different places', a.bingo.cells.join() !== b.bingo.cells.join() && [...a.bingo.cells].sort().join() === [...b.bingo.cells].sort().join());
t('the card is the same every time you look', (await poll(ann)).bingo.cells.join() === a.bingo.cells.join());
t('a square needs a picture', (await send(ann, a.bingo.cells[0], false)).status === 400);
const r1 = await send(ann, a.bingo.cells[0]);
t('a picture fills a square, with no location', r1.result === 'submitted' && r1.done === 1 && r1.lines === 0, r1);
for (const i of [1, 2]) await send(ann, a.bingo.cells[i]);
const r4 = await send(ann, a.bingo.cells[3]);
t('four in a row makes a line', r4.lines === 1 && r4.done === 4 && !r4.full, r4);
a = await poll(ann);
t('the card shows which squares make the line', a.bingo.lines.length === 1 && a.bingo.lines[0].join() === '0,1,2,3', a.bingo.lines);
t('other teams see how the cards are going', (await poll(bob)).teams.find((x) => x.id === ta.id).lines === 1);
for (const i of [5, 10, 15]) await send(ann, a.bingo.cells[i]);
t('a diagonal counts too', (await poll(ann)).bingo.lines.length === 2);
t('voting is only for Snap Judgment', (await call('/api/vote', { method: 'POST', player: bob, body: { find_id: 'x' } })).status === 400);

// Fill the rest of the card: the game ends for everyone.
let last;
for (const id of a.bingo.cells) if (!(await poll(ann)).finds.some((f) => f.photo_id === id)) last = await send(ann, id);
t('the last square says the card is full', last.full === true && last.lines === 10, last);
const end = await poll(bob);
t('a full card ends the game and shows the results', end.game.status === 'ended' && end.game.revealed === true, end.game);
const win = end.teams[0];
t('16 squares and 10 lines is 46 points', win.id === ta.id && win.score === 46 && win.lines === 10, win);
t("after the results everyone sees every team's pictures", end.finds.filter((f) => f.team_id === ta.id && f.proof).length === 16);
await call('/api/admin/game', { method: 'DELETE', ...H });
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
