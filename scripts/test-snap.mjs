// Snap Judgment: prompts instead of photos, pictures count without GPS, and after the results every
// player gives one vote to another team's picture. Local only. Usage: node scripts/test-snap.mjs http://localhost:8787
const [base = 'http://localhost:8787'] = process.argv.slice(2);
let ok = 0, bad = 0; const t = (name, cond, info = '') => { cond ? ok++ : bad++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(info).slice(0, 400))); };
const call = async (path, { method = 'GET', body, host, game, player } = {}) => {
  const form = body instanceof FormData;
  const r = await fetch(base + path, { method, headers: { ...(body && !form ? { 'content-type': 'application/json' } : {}), ...(host ? { 'x-admin': host } : {}), ...(game ? { 'x-game': game } : {}), ...(player ? { 'x-player': player } : {}) }, body: form ? body : body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const pic = () => new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'], { type: 'image/svg+xml' });

const host = (await call('/api/auth/start', { method: 'POST' })).token;
const packs = await call('/api/admin/packs', { host });
t('packs are listed', packs.packs.length >= 5 && packs.packs.every((p) => p.count >= 10), packs);
const g = await call('/api/admin/game', { method: 'POST', host, body: { name: 'Snap test', kind: 'snap', pack: 'friends' } });
const H = { host, game: g.code };
let st = await call('/api/admin/state', H);
t('a Snap Judgment game starts with its pack of prompts', st.game.kind === 'snap' && st.photos.length === 12 && st.photos.every((p) => p.title && p.lat == null), st.photos[0]);
const card = await fetch(base + '/img/' + st.photos[0].image_key);
const svg = await card.text();
t('each prompt has a drawn card as its picture', card.headers.get('content-type') === 'image/svg+xml' && svg.includes('<text'), svg.slice(0, 100));
await call('/api/admin/prompts', { method: 'POST', ...H, body: { text: 'A <b>dog</b> & its "owner"' } });
st = await call('/api/admin/state', H);
const custom = st.photos[st.photos.length - 1];
const svg2 = await (await fetch(base + '/img/' + custom.image_key)).text();
t('a host can add their own prompt', st.photos.length === 13 && custom.title.includes('dog'));
t('prompt text is escaped on its card', !svg2.includes('<b>') && svg2.includes('&lt;b&gt;'), svg2.slice(200, 500));
t('an empty prompt is refused', (await call('/api/admin/prompts', { method: 'POST', ...H, body: { text: '  ' } })).status === 400);
const spot = await call('/api/admin/game', { method: 'POST', host, body: { name: 'Spot test' } });
t("a photo-hunt game doesn't take prompts", (await call('/api/admin/prompts', { method: 'POST', host, game: spot.code, body: { text: 'x' } })).status === 400);

const [ta, tb] = st.teams, [p1, p2] = st.photos;
const a = await call('/api/join', { method: 'POST', game: g.code, body: { name: 'Ann', team_id: ta.id } });
const b = await call('/api/join', { method: 'POST', game: g.code, body: { name: 'Bob', team_id: tb.id } });
const send = (tok, photo, withPic = true) => { const f = new FormData(); f.append('photo_id', photo.id); if (withPic) f.append('proof', pic(), 'p.svg'); return call('/api/checkin', { method: 'POST', player: tok, body: f }); };
await call('/api/admin/game', { method: 'PATCH', ...H, body: { action: 'start', countdown: 0 } });
const s1 = await send(a.token, p1), s2 = await send(a.token, p2), s3 = await send(b.token, p1);
t('a picture is accepted with no location', s1.result === 'submitted' && s2.result === 'submitted' && s3.result === 'submitted', [s1, s2, s3]);
t('a prompt needs a picture', (await send(b.token, p2, false)).status === 400);
let pv = await call('/api/poll', { method: 'POST', player: b.token, body: {} });
t("during the game, other teams' pictures stay hidden", pv.finds.every((f) => f.team_id === tb.id), pv.finds);
const aFinds = () => st.finds.filter((f) => f.team_id === ta.id);
st = await call('/api/admin/state', H);
t('voting is closed until the results', (await call('/api/vote', { method: 'POST', player: b.token, body: { find_id: aFinds()[0].id } })).status === 400);

await call('/api/admin/game', { method: 'PATCH', ...H, body: { action: 'end' } });
pv = await call('/api/poll', { method: 'POST', player: b.token, body: {} });
const score = (v, tid) => v.teams.find((x) => x.id === tid).score;
t('after the results, everyone sees every picture', pv.game.revealed && pv.finds.filter((f) => f.team_id === ta.id && f.proof).length === 2, pv.finds);
const before = score(pv, ta.id);
t('every prompt done scores its points', before > 0 && score(pv, tb.id) > 0, pv.teams);
const [f1, f2] = pv.finds.filter((f) => f.team_id === ta.id), own = pv.finds.find((f) => f.team_id === tb.id);
t("you can't vote for your own team", (await call('/api/vote', { method: 'POST', player: b.token, body: { find_id: own.id } })).status === 400);
t('a vote is accepted', (await call('/api/vote', { method: 'POST', player: b.token, body: { find_id: f1.id } })).ok);
pv = await call('/api/poll', { method: 'POST', player: b.token, body: {} });
t('a vote is a point for that team', score(pv, ta.id) === before + 1 && pv.finds.find((f) => f.id === f1.id).votes === 1, pv.teams);
await call('/api/vote', { method: 'POST', player: b.token, body: { find_id: f2.id } });
pv = await call('/api/poll', { method: 'POST', player: b.token, body: {} });
t('voting again moves your one vote', score(pv, ta.id) === before + 1 && pv.finds.find((f) => f.id === f1.id).votes === 0 && pv.finds.find((f) => f.id === f2.id).votes === 1, pv.finds);

await call('/api/admin/game', { method: 'DELETE', ...H });
await call('/api/admin/game', { method: 'DELETE', host, game: spot.code });
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
