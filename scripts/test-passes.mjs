// Player limits, passes and the daily clean-up. Local only (needs DEV_LINKS=1 and STRIPE_WEBHOOK_SECRET=whsec_test in .dev.vars).
// Usage: node scripts/test-passes.mjs http://localhost:8787
import { createHmac } from 'node:crypto';
const [base = 'http://localhost:8787'] = process.argv.slice(2);
let ok = 0, bad = 0; const t = (name, cond, info = '') => { cond ? ok++ : bad++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(info).slice(0, 400))); };
const call = async (path, { method = 'GET', body, host, game, player } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(host ? { 'x-admin': host } : {}), ...(game ? { 'x-game': game } : {}), ...(player ? { 'x-player': player } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const hook = async (obj, { secret = 'whsec_test', at = Math.floor(Date.now() / 1000) } = {}) => {
  const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: obj } });
  const v1 = createHmac('sha256', secret).update(`${at}.${body}`).digest('hex');
  const r = await fetch(base + '/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': `t=${at},v1=${v1}` }, body });
  return r.status;
};

const host = (await call('/api/auth/start', { method: 'POST' })).token;
const g = await call('/api/admin/game', { method: 'POST', host, body: { name: 'Limits', kind: 'snap', pack: 'friends' } });
const H = { host, game: g.code };
const st = await call('/api/admin/state', H);
const team = st.teams[0];
const join = (n) => call('/api/join', { method: 'POST', game: g.code, body: { name: 'P' + n, team_id: team.id } });
let me = await call('/api/admin/games', { host });
t('a new host has no pass and sees the limits', me.pass === null && me.limits.free === 8 && me.limits.pass === 50, me);
for (let i = 1; i <= 8; i++) await join(i);
const ninth = await join(9);
t('a free game is full at 8 players', ninth.status === 403 && ninth.full === true, ninth);
t('with no Stripe key, passes are not on sale', (await call('/api/admin/checkout', { method: 'POST', host, body: { kind: 'day' } })).status === 503);
t('a pass has to be a day or a year', (await call('/api/admin/checkout', { method: 'POST', host, body: { kind: 'decade' } })).status === 400);

// Find this host's id the way Stripe would send it back: we need it for the webhook. A test server shows it in /games? No: use a second route.
const hostId = (await call('/api/admin/whoami', { host })).host_id;
const paid = { id: 'cs_test_' + Date.now(), payment_status: 'paid', amount_total: 2400, metadata: { host_id: hostId, kind: 'day' }, customer_details: { email: `buyer${Date.now()}@example.com` } };
t('a message with the wrong signature is refused', (await hook(paid, { secret: 'whsec_wrong' })) === 400);
t('an old message is refused', (await hook(paid, { at: Math.floor(Date.now() / 1000) - 3600 })) === 400);
t('an unpaid checkout gives nothing', (await hook({ ...paid, id: paid.id + 'u', payment_status: 'unpaid' })) === 200 && (await call('/api/admin/games', { host })).pass === null);
t('a paid checkout is accepted', (await hook(paid)) === 200);
me = await call('/api/admin/games', { host });
const dayMs = 24 * 3600000;
t('the host now has a day pass for 24 hours', me.pass?.kind === 'day' && Math.abs(me.pass.until - Date.now() - dayMs) < 60000, me.pass);
t('paying saves the email on the account', me.email === paid.customer_details.email, me.email);
await hook(paid);
t('the same payment twice counts once', Math.abs((await call('/api/admin/games', { host })).pass.until - Date.now() - dayMs) < 60000);
t('with a pass, a ninth player can join', (await join(9)).status === 200);
await hook({ ...paid, id: paid.id + 'y', amount_total: 5900, metadata: { host_id: hostId, kind: 'year' } });
me = await call('/api/admin/games', { host });
t('a year pass adds a year on top', me.pass.kind === 'year' && Math.abs(me.pass.until - Date.now() - dayMs * 366) < 60000, me.pass);

// Clean-up: nothing recent is touched.
const before = (await call('/api/admin/state', H)).players.length;
const r = await call('/api/admin/cleanup', { method: 'POST', host });
t('the clean-up runs and leaves a new game alone', r.status === 200 && (await call('/api/admin/state', H)).players.length === before, r);
await call('/api/admin/game', { method: 'DELETE', ...H });
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
