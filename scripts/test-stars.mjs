// A team's shortlist: any teammate stars a photo, the whole team sees it, other teams don't.
// Local only. Usage: node scripts/test-stars.mjs http://localhost:8787
const [base = 'http://localhost:8787'] = process.argv.slice(2);
let ok = 0, bad = 0; const t = (name, cond, info = '') => { cond ? ok++ : bad++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(info).slice(0, 400))); };
const call = async (path, { method = 'GET', body, host, game, player } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(host ? { 'x-admin': host } : {}), ...(game ? { 'x-game': game } : {}), ...(player ? { 'x-player': player } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const host = (await call('/api/auth/start', { method: 'POST' })).token;
const g = await call('/api/admin/game', { method: 'POST', host, body: { name: 'Star test', kind: 'snap', pack: 'family' } });
const H = { host, game: g.code };
const st = await call('/api/admin/state', H);
const [ta, tb] = st.teams, [p1, p2] = st.photos;
const join = async (name, team) => (await call('/api/join', { method: 'POST', game: g.code, body: { name, team_id: team.id } })).token;
const ann = await join('Ann', ta), al = await join('Al', ta), bob = await join('Bob', tb);
const stars = async (tok) => (await call('/api/poll', { method: 'POST', player: tok, body: {} })).stars;
const star = (tok, photo_id, on) => call('/api/star', { method: 'POST', player: tok, body: { photo_id, on } });

t('nothing is starred to begin with', (await stars(ann)).length === 0);
t('a player can star a photo', (await star(ann, p1.id, true)).ok);
t('their teammate sees the star', (await stars(al)).includes(p1.id));
t("another team doesn't", (await stars(bob)).length === 0);
await star(al, p1.id, true); await star(al, p2.id, true);
t('starring twice keeps one star', (await stars(ann)).length === 2, await stars(ann));
await star(al, p1.id, false);
t('a teammate can take a star off', JSON.stringify(await stars(ann)) === JSON.stringify([p2.id]), await stars(ann));
t('a photo from nowhere is refused', (await star(ann, 'nope', true)).status === 404);
t('you need to be in the game', (await star('bad-token', p1.id, true)).status === 401);
await call('/api/admin/game', { method: 'PATCH', ...H, body: { action: 'reset' } });
const again = await join('Ann', ta);
t('a reset clears the stars', (await stars(again)).length === 0);
await call('/api/admin/game', { method: 'DELETE', ...H });
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
