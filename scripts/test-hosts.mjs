// Many hosts, many games: each host only sees and runs their own games, players join by code,
// and signing in by email keeps a browser's games. Local only. Needs DEV_LINKS=1 in .dev.vars.
// Usage: node scripts/test-hosts.mjs http://localhost:8787
const [base = 'http://localhost:8787'] = process.argv.slice(2);
let ok = 0, bad = 0; const t = (name, cond, info = '') => { cond ? ok++ : bad++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(info).slice(0, 400))); };
const call = async (path, { method = 'GET', body, host, game, player } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(host ? { 'x-admin': host } : {}), ...(game ? { 'x-game': game } : {}), ...(player ? { 'x-player': player } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const start = async () => (await call('/api/auth/start', { method: 'POST' })).token;

const A = await start(), B = await start();
t('two browsers get different host accounts', A && B && A !== B);
const ga = await call('/api/admin/game', { method: 'POST', host: A, body: { name: 'Game A' } });
const gb = await call('/api/admin/game', { method: 'POST', host: B, body: { name: 'Game B' } });
t('each new game gets a 4-letter code', /^[A-Z]{4}$/.test(ga.code) && /^[A-Z]{4}$/.test(gb.code) && ga.code !== gb.code, [ga, gb]);

const listA = await call('/api/admin/games', { host: A });
t("a host's list has only their own games", listA.games.length === 1 && listA.games[0].code === ga.code, listA);
const stA = await call('/api/admin/state', { host: A, game: ga.code });
t('a new game starts blank: default teams, no photos, no play area', stA.game.name === 'Game A' && stA.teams.length === 4 && stA.photos.length === 0 && !stA.game.boundary, stA.game);
t("a host can't open another host's game", (await call('/api/admin/state', { host: A, game: gb.code })).status === 403);
t("a host can't change another host's game", (await call('/api/admin/game', { method: 'PATCH', host: A, game: gb.code, body: { name: 'Hacked' } })).status === 403);
t("a host can't delete another host's game", (await call('/api/admin/game', { method: 'DELETE', host: A, game: gb.code })).status === 403);
t('no session, no host API', (await call('/api/admin/games')).status === 401);

// Players join by code and stay in their own game.
const pubA = await call('/api/game?g=' + ga.code), pubB = await call('/api/game?g=' + gb.code);
t('the join page finds each game by its code', pubA.game?.name === 'Game A' && pubB.game?.name === 'Game B', [pubA.game, pubB.game]);
t('a wrong code finds nothing', (await call('/api/game?g=ZZZZ')).game === null);
const pa = await call('/api/join', { method: 'POST', game: ga.code, body: { name: 'Ann', team_id: pubA.teams[0].id } });
const pb = await call('/api/join', { method: 'POST', game: gb.code, body: { name: 'Bob', team_id: pubB.teams[0].id } });
t('players join the game whose code they used', pa.token && pb.token, [pa, pb]);
t("a team from another game can't be joined", (await call('/api/join', { method: 'POST', game: ga.code, body: { name: 'Eve', team_id: pubB.teams[0].id } })).status === 400);
const pollA = await call('/api/poll', { method: 'POST', player: pa.token, body: {} });
t("a player's updates come from their own game", pollA.game?.name === 'Game A', pollA.game);
const stA2 = await call('/api/admin/state', { host: A, game: ga.code }), stB2 = await call('/api/admin/state', { host: B, game: gb.code });
t('each host sees only their own players', stA2.players.map((p) => p.name).join() === 'Ann' && stB2.players.map((p) => p.name).join() === 'Bob', [stA2.players, stB2.players]);
t('the TV follows the code', (await call('/api/tv?g=' + gb.code)).game?.name === 'Game B');

// A second game for the same host; the code picks which one.
const ga2 = await call('/api/admin/game', { method: 'POST', host: A, body: { name: 'Game A2' } });
t('one host can run two games', (await call('/api/admin/games', { host: A })).games.length === 2);
t('the code picks the game', (await call('/api/admin/state', { host: A, game: ga.code })).game.name === 'Game A' && (await call('/api/admin/state', { host: A, game: ga2.code })).game.name === 'Game A2');

// Email sign-in keeps this browser's games, and brings them to another browser.
const em = `a${Date.now()}@example.com`;
const ask = await call('/api/auth/email', { method: 'POST', host: A, body: { email: em } });
t('asking for a sign-in link works', ask.ok && ask.link, ask);
const tok = ask.link.split('#signin=')[1];
const v = await call('/api/auth/verify', { method: 'POST', body: { token: tok } });
t('the link signs in', v.token && v.email === em, v);
t('the link works only once', (await call('/api/auth/verify', { method: 'POST', body: { token: tok } })).status === 400);
const mine = await call('/api/admin/games', { host: v.token });
t('the games made before signing in are still there', mine.email === em && mine.games.length === 2, mine);
const C = await start();
const gc = await call('/api/admin/game', { method: 'POST', host: C, body: { name: 'Game C' } });
const ask2 = await call('/api/auth/email', { method: 'POST', host: C, body: { email: em } });
const v2 = await call('/api/auth/verify', { method: 'POST', body: { token: ask2.link.split('#signin=')[1] } });
const all = await call('/api/admin/games', { host: v2.token });
t("signing in on another browser adds that browser's games to the account", all.games.length === 3 && all.games.some((g) => g.code === gc.code), all);
t('a bad email is refused', (await call('/api/auth/email', { method: 'POST', body: { email: 'nope' } })).status === 400);

// Photo sets belong to a host.
t("another host's photo sets aren't listed", (await call('/api/admin/sets', { host: B, game: gb.code })).sets.length === 0);

// Pages.
for (const [path, want] of [[`/${ga.code}`, 'player.js'], [`/${ga.code}/tv`, 'tv.js'], [`/${ga.code}/host`, 'admin.js'], [`/${ga.code}/map`, 'area.js'], ['/host', 'host.js']]) {
  const html = await (await fetch(base + path)).text();
  t(`${path.replace(ga.code, 'CODE')} opens the right page`, html.includes(want), html.slice(0, 80));
}

// Deleting.
t('a host can delete their game', (await call('/api/admin/game', { method: 'DELETE', host: v.token, game: ga2.code })).ok);
t('a deleted game is gone for players too', (await call('/api/game?g=' + ga2.code)).game === null);
await call('/api/admin/game', { method: 'DELETE', host: v.token, game: ga.code });
t('after their game is deleted, a player is told to join again', (await call('/api/poll', { method: 'POST', player: pa.token, body: {} })).status === 401);
await call('/api/admin/game', { method: 'DELETE', host: B, game: gb.code });
await call('/api/admin/game', { method: 'DELETE', host: v2.token, game: gc.code });

console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
