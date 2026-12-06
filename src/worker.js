// One Worker serving the JSON API and photos.
// Static files in /public are served by Cloudflare before this runs.

import { PACKS, BINGO_PACKS, promptCard } from './packs.js';

const DEFAULT_TEAMS = [
  ['Red', '#ee352e'], ['Blue', '#0039a6'], ['Green', '#00933c'], ['Amber', '#f59f00'],
];
// Extra teams for "Random teams" when the host asks for more than four.
const MORE_TEAMS = [['Purple', '#6f42c1'], ['Yellow', '#d4a106'], ['Teal', '#0f8b8d'], ['Pink', '#d63384']];
const POINTS = { 1: 1, 2: 2, 3: 3 };
// Random teams: players join without a team and only see theirs once the host reveals the shuffle.
const teamsHidden = (game) => !!game.random_teams && !game.teams_ready;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// The team with the fewest players (ties broken at random), for late joiners once teams are picked.
async function smallestTeam(env, gameId) {
  const rows = (await env.DB.prepare(`SELECT t.id, (SELECT COUNT(*) FROM players p WHERE p.team_id = t.id AND p.kicked_at IS NULL) AS n
    FROM teams t WHERE t.game_id = ?`).bind(gameId).all()).results;
  if (!rows.length) return '';
  const min = Math.min(...rows.map((r) => r.n));
  return shuffle(rows.filter((r) => r.n === min))[0].id;
}
// Default play area: Canal St (6th Ave to Greenwich), Greenwich St (Canal to Christopher),
// Christopher St (Greenwich to 6th Ave), 6th Ave (Christopher to Canal). Traced from OpenStreetMap.
const DEFAULT_BOUNDARY = [[40.721882,-74.005355],[40.723845,-74.008033],[40.724026,-74.008445],[40.724495,-74.008916],[40.724597,-74.00921],[40.724722,-74.009309],[40.726,-74.0091],[40.7296,-74.0084],[40.732877,-74.007514],[40.734146,-73.999182],[40.729621,-74.002232],[40.72212,-74.005379]];
const STATE_TTL_MS = 60000; // safety net only: the cache is keyed on the game's version
const PING_EVERY_MS = 12000;
const AUTOPILOT_MINUTES = 60; // an autopilot game needs an end time; this is the default
const COUNTDOWN_MS = 10000; // "Get ready… 10, 9, 8…" on every phone and the TV before the hunt opens // how often a phone's location is saved (teammates and the TV see it)

// Per-isolate cache of the shared game state, so a burst of polls costs one set of reads.
const stateCache = new Map();
// Every write bumps the game's version. Phones and the TV send the last version they saw and get a
// tiny "nothing new" reply until it changes, so they can check every few seconds cheaply.
async function bump(env, gameId) {
  stateCache.delete(gameId);
  await env.DB.prepare('UPDATE games SET version = version + 1 WHERE id = ?').bind(gameId).run();
}
const tag = (game) => `${game.id}:${game.version || 0}:${effectiveStatus(game)}`;

// TV settings. The TV page has no password and no buttons: the host changes these from the admin page.
// By default the map shows no locations at all (no players, trails or photo spots) and no results.
const TV_DEFAULTS = { noSpoilers: true, players: false, trails: false, names: true, spots: false, popups: true, joinCode: true, sound: true, speed: 1 };
const TV_CMDS = ['replay', 'skip', 'close'];
function tvSettings(game) {
  let s = {};
  try { s = JSON.parse(game.tv_settings || '{}') || {}; } catch { /* use defaults */ }
  const out = { ...TV_DEFAULTS };
  for (const k of Object.keys(TV_DEFAULTS)) if (k in s) out[k] = k === 'speed' ? ([1, 2, 4].includes(+s[k]) ? +s[k] : 1) : !!s[k];
  return out;
}

// The test address has no static-assets binding: its pages are copied into KV by scripts/deploy-staging.sh.
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', json: 'application/json' };
async function pageFromKV(env, path) {
  let name = path.replace(/^\/+|\/+$/g, '') || 'index.html';
  if (!/\.[a-z0-9]+$/i.test(name)) name += '.html';
  const body = await env.PHOTOS.get('asset/' + name, 'arrayBuffer');
  if (!body) return new Response('Not found', { status: 404 });
  return new Response(body, { headers: { 'content-type': TYPES[name.split('.').pop()] || 'application/octet-stream', 'cache-control': name.startsWith('vendor/') ? 'public, max-age=86400' : 'no-cache' } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/img/')) return serveImage(env, url.pathname.slice(5));
      if (url.pathname === '/api/stripe/webhook' && request.method === 'POST') return await stripeWebhook(request, env);
      if (url.pathname.startsWith('/api/auth/')) return await auth(request, env, url);
      if (url.pathname.startsWith('/api/admin/')) {
        const who = await adminFromRequest(env, request);
        if (!who) return json({ error: 'Wrong password' }, 401);
        return await admin(request, env, url, who);
      }
      if (url.pathname.startsWith('/api/')) return await player(request, env, url);
      // skedaddle.games/KQRT is a game's join page; /KQRT/tv, /KQRT/host and /KQRT/map are its other screens.
      const m = url.pathname.match(/^\/([bcdfghjkmnpqrstvwxz]{4})(?:\/(tv|host|map))?\/?$/i);
      const page = m ? ({ tv: '/tv', host: '/admin', map: '/area' }[m[2]] || '/') : null;
      if (m && env.ASSETS) return env.ASSETS.fetch(new Request(new URL(page, url.origin), request));
      // The public site's front page. Without SITE set, / is the join page (the original one-game setup).
      const home = env.SITE && url.pathname === '/' ? '/home' : null;
      if (home && env.ASSETS) return env.ASSETS.fetch(new Request(new URL(home, url.origin), request));
      if (!env.ASSETS) return pageFromKV(env, page || home || url.pathname);
      return new Response('Not found', { status: 404 });
    } catch (err) {
      if (err.status === 413) return json({ error: err.message }, 413);
      console.error(err);
      return json({ error: 'Something went wrong on our end. Please try again.' }, 500);
    }
  },
  // Once a day (see triggers in the wrangler config).
  async scheduled(event, env, ctx) {
    ctx.waitUntil(cleanUp(env).then((r) => console.log('clean-up', JSON.stringify(r))));
  },
};

// ---------- admin sign-in ----------
// Two ways in: the main password (ADMIN_PASSWORD secret), or a personal password someone set through a
// one-time invite link. Signing in gives the browser a session token; only its hash is stored.
const INVITE_DAYS = 7, SESSION_DAYS = 60, PBKDF2_ROUNDS = 10000; // rounds kept modest for Workers' CPU limit
const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const randomToken = () => b64(crypto.getRandomValues(new Uint8Array(24)));
const sha256 = async (s) => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s))));
async function pbkdf2(password, saltB64) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ROUNDS }, key, 256);
  return { salt: b64(salt), hash: b64(new Uint8Array(bits)) };
}
// Compare without leaking how many characters matched.
async function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  return crypto.subtle.timingSafeEqual(enc.encode(x), enc.encode(y));
}
const sessionCache = new Map(); // token hash -> { who, at }, so polling doesn't hit the database every time
async function adminFromRequest(env, request) {
  const token = request.headers.get('x-admin');
  if (!token) return null;
  // `owner` = signed in with the main password (or as one of its extra admins): may run every game.
  const OWNER = { hostId: 'owner', owner: true };
  if (await sameSecret(token, env.ADMIN_PASSWORD)) return { id: null, name: 'Host', ...OWNER }; // older browsers still hold the main password
  const th = await sha256(token);
  const hit = sessionCache.get(th);
  if (hit && now() - hit.at < 60000) return hit.who;
  // A host account: this browser, or an email signed in on it.
  const host = await env.DB.prepare(
    'SELECT h.id, h.email FROM host_sessions s JOIN hosts h ON h.id = s.host_id WHERE s.token_hash = ? AND s.expires_at > ?'
  ).bind(th, now()).first();
  if (host) {
    const who = { id: null, name: host.email || 'Host', hostId: host.id, email: host.email || null, owner: false };
    sessionCache.set(th, { who, at: now() });
    return who;
  }
  const row = env.ADMIN_PASSWORD ? await env.DB.prepare(
    'SELECT s.admin_id, a.name FROM admin_sessions s LEFT JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = ? AND s.expires_at > ?'
  ).bind(th, now()).first() : null;
  // A personal session whose admin was removed doesn't count.
  const who = row && (row.admin_id === null || row.name) ? { id: row.admin_id, name: row.name || 'Host', ...OWNER } : null;
  if (who) sessionCache.set(th, { who, at: now() }); else sessionCache.delete(th);
  return who;
}
async function newSession(env, adminId) {
  const token = randomToken();
  await env.DB.prepare('INSERT INTO admin_sessions (token_hash, admin_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), adminId, now(), now() + SESSION_DAYS * 86400000).run();
  return token;
}
async function newHostSession(env, hostId) {
  const token = randomToken();
  await env.DB.prepare('INSERT INTO host_sessions (token_hash, host_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), hostId, now(), now() + HOST_SESSION_DAYS * 86400000).run();
  return token;
}
const HOST_SESSION_DAYS = 365, LOGIN_LINK_MINUTES = 20;
// Email goes out through Resend when a key is set. Returns false if it couldn't be sent.
async function sendEmail(env, to, subject, text) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text }),
  });
  if (!res.ok) console.error('email failed', res.status, await res.text());
  return res.ok;
}
// Simple per-address limits, kept in memory (per server instance, so a brake, not a wall).
const starts = new Map(), emails = new Map(), joins = new Map();
function tooMany(map, ip, max, windowMs) {
  const f = map.get(ip);
  const cur = f && now() - f.at < windowMs ? { n: f.n + 1, at: f.at } : { n: 1, at: now() };
  map.set(ip, cur);
  return cur.n > max;
}
// Slow down password guessing: 8 wrong tries from one address within 10 minutes locks it out for a while.
const failures = new Map();
function tooManyFailures(ip) { const f = failures.get(ip); return f && f.n >= 8 && now() - f.at < 600000; }
function noteFailure(ip) { const f = failures.get(ip); failures.set(ip, f && now() - f.at < 600000 ? { n: f.n + 1, at: f.at } : { n: 1, at: now() }); }

async function auth(request, env, url) {
  const path = url.pathname.replace('/api/auth', ''), method = request.method;
  const ip = request.headers.get('cf-connecting-ip') || 'local';

  // A new host account for this browser. No email needed to start a game; adding one later keeps the games.
  if (path === '/start' && method === 'POST') {
    if (tooMany(starts, ip, 30, 3600000)) return json({ error: 'Too many new games from here. Try again in an hour.' }, 429);
    const hostId = id();
    await env.DB.prepare('INSERT INTO hosts (id, created_at) VALUES (?, ?)').bind(hostId, now()).run();
    return json({ token: await newHostSession(env, hostId) });
  }

  // Email a one-time sign-in link. Sent from a browser that already has games, the link ties them to the email.
  if (path === '/email' && method === 'POST') {
    if (tooMany(emails, ip, 8, 3600000)) return json({ error: 'Too many emails from here. Try again in an hour.' }, 429);
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return json({ error: 'That email address doesn\'t look right.' }, 400);
    const who = await adminFromRequest(env, request);
    const t = randomToken();
    await env.DB.prepare('INSERT INTO host_login_tokens (token_hash, email, host_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256(t), email, who && !who.owner ? who.hostId : null, now(), now() + LOGIN_LINK_MINUTES * 60000).run();
    const link = `${url.origin}/host#signin=${t}`;
    const sent = await sendEmail(env, email, 'Your sign-in link', `Tap to sign in:\n\n${link}\n\nThis link works once, for ${LOGIN_LINK_MINUTES} minutes. If you didn't ask for it, ignore this email.`);
    if (!sent && !env.DEV_LINKS) return json({ error: 'Email isn\'t set up yet.' }, 503);
    return json({ ok: true, ...(env.DEV_LINKS ? { link } : {}) });
  }

  // Use a sign-in link.
  if (path === '/verify' && method === 'POST') {
    const { token } = await request.json().catch(() => ({}));
    const th = await sha256(String(token || ''));
    const claim = await env.DB.prepare('UPDATE host_login_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?').bind(now(), th, now()).run();
    if (!claim.meta.changes) return json({ error: 'That link has been used or has run out. Ask for a new one.' }, 400);
    const row = await env.DB.prepare('SELECT email, host_id FROM host_login_tokens WHERE token_hash = ?').bind(th).first();
    const known = await env.DB.prepare('SELECT id FROM hosts WHERE email = ?').bind(row.email).first();
    let hostId = known?.id;
    if (known && row.host_id && row.host_id !== known.id) {
      // This browser made games before signing in: move them to the account.
      await env.DB.batch([
        env.DB.prepare('INSERT OR IGNORE INTO game_hosts (game_id, host_id, created_at) SELECT game_id, ?, created_at FROM game_hosts WHERE host_id = ?').bind(known.id, row.host_id),
        env.DB.prepare('DELETE FROM game_hosts WHERE host_id = ?').bind(row.host_id),
        env.DB.prepare('UPDATE photo_sets SET host_id = ? WHERE host_id = ?').bind(known.id, row.host_id),
      ]);
    } else if (!known) {
      hostId = row.host_id || id();
      if (row.host_id) await env.DB.prepare('UPDATE hosts SET email = ? WHERE id = ?').bind(row.email, hostId).run();
      else await env.DB.prepare('INSERT INTO hosts (id, email, created_at) VALUES (?, ?, ?)').bind(hostId, row.email, now()).run();
    }
    sessionCache.clear();
    return json({ token: await newHostSession(env, hostId), email: row.email });
  }

  // Sign in with the main password or a personal one.
  if (path === '/login' && method === 'POST') {
    if (tooManyFailures(ip)) return json({ error: 'Too many wrong tries. Wait a few minutes and try again.' }, 429);
    const { password } = await request.json().catch(() => ({}));
    const pw = String(password || '');
    if (await sameSecret(pw, env.ADMIN_PASSWORD)) return json({ token: await newSession(env, null), name: 'Host' });
    const admins = (await env.DB.prepare('SELECT * FROM admins ORDER BY created_at LIMIT 10').all()).results;
    for (const a of admins) {
      const { hash } = await pbkdf2(pw, a.salt);
      if (await sameSecret(hash, a.hash)) return json({ token: await newSession(env, a.id), name: a.name });
    }
    noteFailure(ip);
    return json({ error: 'Wrong password.' }, 401);
  }

  // Look at an invite link before setting a password.
  if (path === '/invite' && method === 'GET') {
    const t = url.searchParams.get('t') || '';
    const inv = t && await env.DB.prepare('SELECT name, expires_at, used_at FROM admin_invites WHERE token_hash = ?').bind(await sha256(t)).first();
    if (!inv || inv.used_at || inv.expires_at < now()) return json({ ok: false });
    return json({ ok: true, name: inv.name });
  }

  // Set a password through an invite link. Works once.
  if (path === '/accept' && method === 'POST') {
    const { token, password } = await request.json().catch(() => ({}));
    const pw = String(password || '');
    if (pw.length < 8) return json({ error: 'Use at least 8 characters.' }, 400);
    if (await sameSecret(pw, env.ADMIN_PASSWORD)) return json({ error: 'Pick a different password from the main one.' }, 400);
    const th = await sha256(String(token || ''));
    // Claim the invite first, so the same link can't be used twice at once.
    const claim = await env.DB.prepare('UPDATE admin_invites SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?').bind(now(), th, now()).run();
    if (!claim.meta.changes) return json({ error: 'This link has expired or was already used. Ask for a new one.' }, 400);
    const inv = await env.DB.prepare('SELECT name FROM admin_invites WHERE token_hash = ?').bind(th).first();
    const { salt, hash } = await pbkdf2(pw);
    // Same name again (e.g. a new link after forgetting the password): replace the password and sign out old devices.
    const existing = await env.DB.prepare('SELECT id FROM admins WHERE name_key = ?').bind(nameKey(inv.name)).first();
    let adminId = existing?.id;
    if (adminId) {
      await env.DB.batch([
        env.DB.prepare('UPDATE admins SET salt = ?, hash = ? WHERE id = ?').bind(salt, hash, adminId),
        env.DB.prepare('DELETE FROM admin_sessions WHERE admin_id = ?').bind(adminId),
      ]);
      sessionCache.clear();
    } else {
      adminId = id();
      await env.DB.prepare('INSERT INTO admins (id, name, name_key, salt, hash, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(adminId, inv.name, nameKey(inv.name), salt, hash, now()).run();
    }
    return json({ token: await newSession(env, adminId), name: inv.name });
  }

  return json({ error: 'Not found' }, 404);
}

// ---------- helpers ----------

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}
const id = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
const now = () => Date.now();
const nameKey = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

async function serveImage(env, key) {
  const obj = await env.PHOTOS.getWithMetadata(key, { type: 'stream', cacheTtl: 3600 });
  if (!obj.value) return new Response('Not found', { status: 404 });
  return new Response(obj.value, {
    headers: {
      'content-type': obj.metadata?.type || 'image/jpeg',
      'cache-control': 'public, max-age=31536000, immutable',
    },
  });
}

// Add prompts to a Snap Judgment game. Each gets a drawn card stored as its picture.
async function addPrompts(env, gameId, list) {
  const start = (await env.DB.prepare('SELECT COALESCE(MAX(sort), 0) AS n FROM photos WHERE game_id = ?').bind(gameId).first()).n;
  const stmts = [];
  for (let i = 0; i < list.length; i++) {
    const [text, d] = list[i], key = `prompt/${id()}.svg`;
    await env.PHOTOS.put(key, promptCard(text, start + i), { metadata: { type: 'image/svg+xml' } });
    stmts.push(env.DB.prepare('INSERT INTO photos (id, game_id, title, difficulty, points, image_key, thumb_key, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id(), gameId, text, d, POINTS[d] || 1, key, key, start + i + 1));
  }
  await env.DB.batch(stmts);
}

async function putImage(env, file, prefix) {
  if (!file || typeof file === 'string') return null;
  if (file.size > MAX_IMAGE_BYTES) throw Object.assign(new Error('That picture is too big. Try again.'), { status: 413 });
  const key = `${prefix}/${id()}.jpg`;
  await env.PHOTOS.put(key, await file.arrayBuffer(), { metadata: { type: file.type || 'image/jpeg' } });
  return key;
}

// ---------- limits and passes ----------
// One person pays, everyone else joins free. A free game holds 8 players; a pass raises that to 50.
const FREE_PLAYERS = 8, PASS_PLAYERS = 50, OWNER_PLAYERS = 300;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024, MAX_PHOTOS = 100;
const PASSES = {
  day: { name: 'Skedaddle day pass', cents: 2400, ms: 24 * 3600000 },
  year: { name: 'Skedaddle year pass', cents: 5900, ms: 365 * 24 * 3600000 },
};
// How many players a game holds: the most generous of its hosts decides.
async function playerCap(env, gameId) {
  const rows = (await env.DB.prepare('SELECT gh.host_id, h.pass_until FROM game_hosts gh LEFT JOIN hosts h ON h.id = gh.host_id WHERE gh.game_id = ?').bind(gameId).all()).results;
  if (!rows.length || rows.some((r) => r.host_id === 'owner')) return OWNER_PLAYERS; // the original one-game setup
  return rows.some((r) => r.pass_until > now()) ? PASS_PLAYERS : FREE_PLAYERS;
}
async function grantPass(env, hostId, kind, paymentId, amount, email) {
  const pass = PASSES[kind];
  const host = pass && await env.DB.prepare('SELECT id, email, pass_kind, pass_until FROM hosts WHERE id = ?').bind(hostId).first();
  if (!host) return false;
  const first = await env.DB.prepare('INSERT OR IGNORE INTO payments (id, host_id, kind, amount, email, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(paymentId, hostId, kind, amount ?? null, email || null, now()).run();
  if (!first.meta.changes) return true; // this payment was already counted
  // A new pass starts when the current one runs out, so buying early never loses time.
  const until = Math.max(now(), host.pass_until || 0) + pass.ms;
  const keepYear = host.pass_kind === 'year' && host.pass_until > now();
  await env.DB.prepare('UPDATE hosts SET pass_kind = ?, pass_until = ? WHERE id = ?').bind(keepYear ? 'year' : kind, until, hostId).run();
  // Paying with an email is a way back to the pass if this browser is cleared.
  const mail = String(email || '').trim().toLowerCase();
  if (mail && !host.email) await env.DB.prepare('UPDATE hosts SET email = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM hosts WHERE email = ?)').bind(mail, hostId, mail).run();
  return true;
}
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
// Stripe tells us a checkout was paid. The signature proves the message is from Stripe.
async function stripeWebhook(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) return json({ error: 'Not set up' }, 503);
  const body = await request.text();
  const sig = Object.fromEntries((request.headers.get('stripe-signature') || '').split(',').map((kv) => kv.split('=')));
  const fresh = Math.abs(now() / 1000 - Number(sig.t)) < 600;
  if (!fresh || !sig.v1 || !(await sameSecret(sig.v1, await hmacHex(env.STRIPE_WEBHOOK_SECRET, `${sig.t}.${body}`)))) return json({ error: 'Bad signature' }, 400);
  const ev = JSON.parse(body);
  const o = ev.data?.object;
  if (ev.type === 'checkout.session.completed' && o?.payment_status === 'paid' && o.metadata?.host_id) {
    await grantPass(env, o.metadata.host_id, o.metadata.kind, o.id, o.amount_total, o.customer_details?.email);
  }
  return json({ received: true });
}

// ---------- clean-up (runs once a day) ----------
// Locations go a day after a game ends; games, photos and pictures go after 30 days. The main
// password's own games are left alone.
const KEEP_LOCATIONS_MS = 24 * 3600000, KEEP_GAMES_MS = 30 * 24 * 3600000;
async function cleanUp(env) {
  const t = now(), out = { locations: 0, games: 0, images: 0 };
  const notOwner = "EXISTS (SELECT 1 FROM game_hosts h WHERE h.game_id = g.id) AND NOT EXISTS (SELECT 1 FROM game_hosts h WHERE h.game_id = g.id AND h.host_id = 'owner')";
  const done = (await env.DB.prepare(`SELECT g.id FROM games g WHERE ${notOwner} AND ((g.ends_at IS NOT NULL AND g.ends_at < ?) OR (g.ends_at IS NULL AND g.created_at < ?))
      AND (EXISTS (SELECT 1 FROM pings p WHERE p.game_id = g.id) OR EXISTS (SELECT 1 FROM players p WHERE p.game_id = g.id AND p.last_lat IS NOT NULL)) LIMIT 50`)
    .bind(t - KEEP_LOCATIONS_MS, t - 7 * 24 * 3600000).all()).results;
  for (const g of done) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM pings WHERE game_id = ?').bind(g.id),
      env.DB.prepare('UPDATE players SET last_lat = NULL, last_lng = NULL, last_accuracy = NULL WHERE game_id = ?').bind(g.id),
      env.DB.prepare('UPDATE finds SET lat = NULL, lng = NULL, accuracy_m = NULL WHERE game_id = ?').bind(g.id),
    ]);
    stateCache.delete(g.id); out.locations++;
  }
  const old = (await env.DB.prepare(`SELECT g.id FROM games g WHERE ${notOwner} AND COALESCE(g.ends_at, g.created_at) < ? LIMIT 10`).bind(t - KEEP_GAMES_MS).all()).results;
  for (const g of old) {
    const keys = (await env.DB.prepare('SELECT image_key AS k FROM photos WHERE game_id = ?1 UNION SELECT thumb_key FROM photos WHERE game_id = ?1 UNION SELECT proof_key FROM finds WHERE game_id = ?1 AND proof_key IS NOT NULL UNION SELECT proof_key FROM claims WHERE game_id = ?1 AND proof_key IS NOT NULL').bind(g.id).all()).results.map((r) => r.k);
    await env.DB.batch([...['finds', 'pings', 'players', 'messages', 'photos', 'teams', 'game_hosts', 'votes', 'stars', 'hints', 'claims'].map((tb) => env.DB.prepare(`DELETE FROM ${tb} WHERE game_id = ?`).bind(g.id)),
      env.DB.prepare('DELETE FROM games WHERE id = ?').bind(g.id)]);
    for (const k of keys) {
      // A saved photo set or a copied game may still use the same picture.
      const used = await env.DB.prepare('SELECT 1 FROM photos WHERE image_key = ?1 OR thumb_key = ?1 UNION ALL SELECT 1 FROM photo_set_items WHERE image_key = ?1 OR thumb_key = ?1 LIMIT 1').bind(k).first();
      if (!used) { await env.PHOTOS.delete(k); out.images++; }
    }
    stateCache.delete(g.id); out.games++;
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM host_sessions WHERE expires_at < ?').bind(t),
    env.DB.prepare('DELETE FROM host_login_tokens WHERE expires_at < ?').bind(t),
  ]);
  return out;
}

// The main password's newest game (not one made by another host). Only used where there's a main
// password: the original one-game setup, and the tests.
async function currentGame(env) {
  return env.DB.prepare("SELECT * FROM games g WHERE NOT EXISTS (SELECT 1 FROM game_hosts h WHERE h.game_id = g.id AND h.host_id != 'owner') ORDER BY g.created_at DESC LIMIT 1").first();
}
const gameById = async (env, gameId) => settle(env, await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(gameId).first());
// Autopilot: once the game is over, close calls count and the results are revealed, with nobody pressing anything.
// Runs the first time anyone looks at the game after it ends.
async function settle(env, game) {
  if (!game || !game.autopilot || game.revealed_at || effectiveStatus(game) !== 'ended') return game;
  const at = now();
  await env.DB.batch([
    env.DB.prepare("UPDATE finds SET status = 'approved', judged_at = ? WHERE game_id = ? AND status = 'pending'").bind(at, game.id),
    env.DB.prepare("UPDATE games SET status = 'ended', revealed_at = ?, version = version + 1 WHERE id = ? AND revealed_at IS NULL").bind(at, game.id),
  ]);
  stateCache.delete(game.id);
  return env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(game.id).first();
}
// Join codes: four letters, no vowels (so no words) and no look-alikes.
const CODE_CHARS = 'BCDFGHJKMNPQRSTVWXZ';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const codeOf = (request, url) => cleanCode(request.headers.get('x-game') || url.searchParams.get('g'));
// The game a visitor means: by its join code. Without a code, the newest game, but only in the one-game setup.
async function gameByCode(env, request, url) {
  const code = codeOf(request, url);
  if (code) return settle(env, await env.DB.prepare('SELECT * FROM games WHERE join_code = ?').bind(code).first());
  return env.ADMIN_PASSWORD ? settle(env, await currentGame(env)) : null;
}
// The game a host is working on: the one named by code if they may run it, else their newest.
async function hostGame(env, request, url, who) {
  const code = codeOf(request, url);
  if (code) {
    const game = await env.DB.prepare('SELECT * FROM games WHERE join_code = ?').bind(code).first();
    if (!game || who.owner) return settle(env, game);
    const ok = await env.DB.prepare('SELECT 1 FROM game_hosts WHERE game_id = ? AND host_id = ?').bind(game.id, who.hostId).first();
    return ok ? settle(env, game) : null;
  }
  if (who.owner) return settle(env, await currentGame(env));
  return env.DB.prepare('SELECT g.* FROM games g JOIN game_hosts h ON h.game_id = g.id WHERE h.host_id = ? ORDER BY g.created_at DESC LIMIT 1').bind(who.hostId).first();
}

// A game counts as live only between Start and End (or the end time passing).
// setup → starting (10 s countdown) → live → ended
function effectiveStatus(game) {
  if (game.status === 'live' && game.started_at && now() < game.started_at) return 'starting';
  if (game.status === 'live' && game.ends_at && now() > game.ends_at) return 'ended';
  return game.status;
}

// Find statuses. Players never see these until the admin reveals results.
//   auto     = taken within the photo's radius (counts)
//   pending  = close call, waiting for the judge
//   far      = too far away (doesn't count unless the judge approves it)
//   approved / rejected = the judge's call
//   replaced = the team submitted this photo again; only the newest answer counts
const COUNTS = new Set(['auto', 'approved']);
// 'spot' = Déjà View, 'snap' = Snap Judgment, 'trail' = Breadcrumbs, 'bingo' = Bingo.
const KINDS = new Set(['spot', 'snap', 'trail', 'bingo', 'land']); // 'land' = Land Grab
// Games played with a list of things to photograph instead of the host's own photos: no location needed.
const usesPrompts = (game) => game.kind === 'snap' || game.kind === 'bingo';
const hasPromptList = (game) => usesPrompts(game) || game.kind === 'land';
const packsFor = (kind) => (kind === 'bingo' ? BINGO_PACKS : PACKS);
const packList = (kind, pack) => { const p = packsFor(kind)[pack]; return p ? p.prompts.map((x) => (Array.isArray(x) ? x : [x, 1])) : null; };
// ---------- Land Grab ----------
// The play area is cut into squares about a block across. Stand in one and do its photo task to take it.
const LOCK_MS = 10 * 60000, HOT_MS = 8 * 60000, HOT_BONUS = 2;
function pointInPoly(lat, lng, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// The grid: the coarsest one that gives at least 12 squares inside the area (so teams keep meeting).
function landGrid(boundary) {
  if (!Array.isArray(boundary) || boundary.length < 3) return null;
  const lats = boundary.map((p) => p[0]), lngs = boundary.map((p) => p[1]);
  const south = Math.min(...lats), north = Math.max(...lats), west = Math.min(...lngs), east = Math.max(...lngs);
  const h = haversine(south, west, north, west), w = haversine(south, west, south, east);
  if (!(h > 0 && w > 0)) return null;
  let best = null;
  for (let n = 3; n <= 10; n++) {
    const rows = h >= w ? n : Math.max(2, Math.round((n * h) / w)), cols = h >= w ? Math.max(2, Math.round((n * w) / h)) : n;
    const dLat = (north - south) / rows, dLng = (east - west) / cols;
    const inside = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (pointInPoly(north - (r + 0.5) * dLat, west + (c + 0.5) * dLng, boundary)) inside.push(r * cols + c);
    best = { rows, cols, north, west, dLat, dLng, inside };
    if (inside.length >= 12) break;
  }
  return best;
}
function cellAt(grid, lat, lng) {
  const r = Math.floor((grid.north - lat) / grid.dLat), c = Math.floor((lng - grid.west) / grid.dLng);
  if (r < 0 || c < 0 || r >= grid.rows || c >= grid.cols) return -1;
  const i = r * grid.cols + c;
  return (grid.inside ? grid.inside.includes(i) : grid.cells.some((x) => x.i === i)) ? i : -1;
}
// Which square is "hot" in each 8-minute slot: worth a bonus, so teams keep heading for the same place.
function hotCells(grid, gameId) {
  let seed = 7; for (const ch of gameId) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const out = [];
  for (let k = 0; k < 40; k++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    let i = grid.inside[seed % grid.inside.length];
    if (out.length && i === out[out.length - 1]) i = grid.inside[(grid.inside.indexOf(i) + 1) % grid.inside.length]; // never the same square twice running
    out.push(i);
  }
  return out;
}
const hotNow = (land, startedAt, t) => (startedAt && t >= startedAt ? land.hot[Math.floor((t - startedAt) / HOT_MS) % land.hot.length] : -1);
// Who holds each square, from the list of claims (oldest first).
function landState(game, boundary, photos, claims) {
  const grid = landGrid(boundary);
  if (!grid) return null;
  const cells = Object.fromEntries(grid.inside.map((i) => [i, { i, team_id: null, at: 0, changes: 0 }]));
  for (const c of claims) { const x = cells[c.cell]; if (x) { x.prev = x.team_id; x.team_id = c.team_id; x.at = c.created_at; x.changes++; } }
  // Each square has a task; when it changes hands it gets the next one, so nobody repeats a picture.
  const tasks = photos.map((p) => p.id);
  for (const x of Object.values(cells)) { x.task = tasks.length ? tasks[(x.i * 7 + x.changes) % tasks.length] : null; x.locked_until = x.team_id ? x.at + LOCK_MS : 0; }
  return { rows: grid.rows, cols: grid.cols, north: grid.north, west: grid.west, dLat: grid.dLat, dLng: grid.dLng, cells: Object.values(cells), hot: hotCells(grid, game.id), hot_ms: HOT_MS, lock_ms: LOCK_MS };
}

// Bingo: every team gets the same squares in a different arrangement, so their lines differ.
const LINE_POINTS = 3;
function bingoFor(s, teamId) {
  const size = s.photos.length >= 16 ? 4 : s.photos.length >= 9 ? 3 : s.photos.length >= 4 ? 2 : 0;
  const cells = s.photos.slice(0, size * size).map((p) => p.id);
  // A shuffle that is always the same for the same team.
  let seed = 0; for (const ch of teamId) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const found = new Set(s.finds.filter((f) => f.team_id === teamId && COUNTS.has(f.status)).map((f) => f.photo_id));
  const at = (r, c) => found.has(cells[r * size + c]), idx = [...Array(size).keys()];
  const lines = [];
  for (const r of idx) if (idx.every((c) => at(r, c))) lines.push(idx.map((c) => r * size + c));
  for (const c of idx) if (idx.every((r) => at(r, c))) lines.push(idx.map((r) => r * size + c));
  if (size && idx.every((k) => at(k, k))) lines.push(idx.map((k) => k * size + k));
  if (size && idx.every((k) => at(k, size - 1 - k))) lines.push(idx.map((k) => k * size + size - 1 - k));
  const done = cells.filter((id) => found.has(id)).length;
  return { size, cells, lines, done, full: size > 0 && done === cells.length };
}
const HINT_COST_MS = 2 * 60000;
// Breadcrumbs: every team walks the same loop of photos but starts at a different point, so teams don't just follow each other.
function trailFor(s, teamId) {
  const teams = s.teams.map((t) => t.id).sort(), n = s.photos.length; // sorted by id: stable while scores reorder the list
  const i = Math.max(0, teams.indexOf(teamId));
  const start = n && teams.length ? Math.floor((i * n) / teams.length) : 0;
  const order = s.photos.map((_, k) => s.photos[(start + k) % n]);
  const found = new Set(s.finds.filter((f) => f.team_id === teamId && COUNTS.has(f.status)).map((f) => f.photo_id));
  const current = order.find((p) => !found.has(p.id)) || null;
  return { order, found, current, done: order.filter((p) => found.has(p.id)).length, total: n };
}
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
function whichWay(lat, lng, toLat, toLng) {
  const rad = Math.PI / 180, dLng = (toLng - lng) * rad;
  const y = Math.sin(dLng) * Math.cos(toLat * rad), x = Math.cos(lat * rad) * Math.sin(toLat * rad) - Math.sin(lat * rad) * Math.cos(toLat * rad) * Math.cos(dLng);
  const m = haversine(lat, lng, toLat, toLng);
  const far = m < 75 ? 'Less than 100 m' : `About ${Math.round(m / 50) * 50} m`;
  return `${far} to the ${COMPASS[Math.round((((Math.atan2(y, x) / rad) + 360) % 360) / 45) % 8]} of where you are now.`;
}

// Yes / judge / no from the distance. A little extra room for poor GPS between tall buildings.
function gpsVerdict(distance, radius, acc) {
  const slack = Math.max(radius * 2, radius + Math.min(acc || 0, 60));
  return distance <= radius ? 'auto' : distance <= slack ? 'pending' : 'far';
}

// After a photo's radius or pin changes, re-mark the answers already sent for it.
// The judge's own calls (approved / rejected) are left alone. Returns how many changed.
async function recheck(env, gameId, photoIds) {
  if (photoIds && !photoIds.length) return 0;
  const rows = (await env.DB.prepare(
    `SELECT f.id, f.status, f.lat, f.lng, f.accuracy_m, p.lat AS plat, p.lng AS plng, p.radius_m, p.id AS pid
     FROM finds f JOIN photos p ON p.id = f.photo_id
     WHERE f.game_id = ? AND f.status IN ('auto','pending','far') AND f.lat IS NOT NULL AND p.lat IS NOT NULL`
  ).bind(gameId).all()).results.filter((r) => !photoIds || photoIds.includes(r.pid));
  const updates = [];
  for (const r of rows) {
    const distance = Math.round(haversine(r.lat, r.lng, r.plat, r.plng));
    const status = gpsVerdict(distance, r.radius_m, r.accuracy_m);
    updates.push(env.DB.prepare('UPDATE finds SET status = ?, distance_m = ? WHERE id = ? AND judged_at IS NULL').bind(status, distance, r.id));
  }
  for (let i = 0; i < updates.length; i += 50) await env.DB.batch(updates.slice(i, i + 50));
  return rows.length;
}

// Shared state for one game. Holds everything (locations, statuses); callers decide what each viewer may see.
async function gameState(env, game) {
  // The cache entry is tied to the game row, so a reveal/hide/end seen by any request skips stale data.
  const ver = [game.version || 0, effectiveStatus(game), game.ends_at, game.revealed_at, game.started_at].join('|');
  const hit = stateCache.get(game.id);
  if (hit && hit.ver === ver && now() - hit.at < STATE_TTL_MS) return hit.data;
  const [teams, photos, finds, players, msgs, voteRows, starRows, hintRows, claimRows] = await env.DB.batch([
    env.DB.prepare('SELECT id, name, color FROM teams WHERE game_id = ? ORDER BY rowid').bind(game.id),
    env.DB.prepare('SELECT id, title, difficulty, points, hint, image_key, thumb_key FROM photos WHERE game_id = ? ORDER BY sort, rowid').bind(game.id),
    env.DB.prepare(`SELECT f.id, f.photo_id, f.team_id, f.player_id, f.status, f.lat, f.lng, f.accuracy_m, f.distance_m, f.proof_key,
                           f.created_at, f.judged_at, f.rowid AS seq, p.name AS player_name
                    FROM finds f LEFT JOIN players p ON p.id = f.player_id
                    WHERE f.game_id = ? AND f.status != 'replaced' ORDER BY f.created_at, f.rowid`).bind(game.id),
    env.DB.prepare('SELECT id, team_id, name, adult FROM players WHERE game_id = ? AND kicked_at IS NULL ORDER BY created_at').bind(game.id),
    env.DB.prepare('SELECT id, team_id, text, created_at AS at FROM messages WHERE game_id = ? ORDER BY created_at DESC LIMIT 100').bind(game.id),
    env.DB.prepare('SELECT find_id, COUNT(*) AS n FROM votes WHERE game_id = ? GROUP BY find_id').bind(game.id),
    env.DB.prepare('SELECT team_id, photo_id FROM stars WHERE game_id = ?').bind(game.id),
    env.DB.prepare('SELECT team_id, photo_id, text FROM hints WHERE game_id = ?').bind(game.id),
    env.DB.prepare('SELECT c.id, c.cell, c.team_id, c.player_id, c.photo_id, c.proof_key, c.bonus, c.created_at, p.name AS player_name FROM claims c LEFT JOIN players p ON p.id = c.player_id WHERE c.game_id = ? ORDER BY c.created_at, c.rowid').bind(game.id),
  ]);
  // Snap Judgment: after the results, each vote for a team's picture is a point for that team.
  const votes = Object.fromEntries(voteRows.results.map((v) => [v.find_id, v.n]));
  for (const f of finds.results) f.votes = votes[f.id] || 0;
  const pts = Object.fromEntries(photos.results.map((p) => [p.id, p.points]));
  const diff = Object.fromEntries(photos.results.map((p) => [p.id, p.difficulty]));
  const scored = teams.results.map((t) => {
    const all = finds.results.filter((f) => f.team_id === t.id);
    // Each photo counts once per team, even if two rows slipped in.
    const seen = new Set();
    const mine = all.filter((f) => COUNTS.has(f.status) && !seen.has(f.photo_id) && seen.add(f.photo_id));
    const members = players.results.filter((p) => p.team_id === t.id);
    return {
      ...t,
      members: members.map((p) => p.name),
      players: members.length,
      // What players see during the game: how many photos each person and team has submitted.
      roster: members.map((p) => ({ name: p.name, submitted: all.filter((f) => f.player_id === p.id).length })),
      submitted: new Set(all.map((f) => f.photo_id)).size,
      // Same, but without finds the judge added by hand (those are always a yes, so players mustn't see them early).
      sent: new Set(all.filter((f) => f.player_id).map((f) => f.photo_id)).size,
      // Hidden until the reveal.
      score: mine.reduce((s, f) => s + (pts[f.photo_id] || 0) + f.votes, 0),
      votes: mine.reduce((s, f) => s + f.votes, 0),
      found: mine.length,
      by_diff: [1, 2, 3].map((d) => mine.filter((f) => diff[f.photo_id] === d).length), // [easy, medium, hard]
      // Tie-break: who got there first. In Breadcrumbs each hint adds two minutes.
      hints: hintRows.results.filter((h) => h.team_id === t.id).length,
      reached_at: mine.length ? Math.max(...mine.map((f) => f.created_at)) + (game.kind === 'trail' ? HINT_COST_MS * hintRows.results.filter((h) => h.team_id === t.id).length : 0) : 0,
    };
  });
  const land = game.kind === 'land' ? landState(game, game.boundary_geojson ? JSON.parse(game.boundary_geojson) : null, photos.results, claimRows.results) : null;
  if (game.kind === 'land') {
    // A point for each square held at the end, plus the bonuses for taking the hot square.
    for (const t of scored) {
      const mine = claimRows.results.filter((c) => c.team_id === t.id);
      t.held = land ? land.cells.filter((c) => c.team_id === t.id).length : 0;
      t.bonus = mine.reduce((n, c) => n + c.bonus, 0);
      t.score = t.held + t.bonus; t.found = t.held; t.submitted = mine.length; t.sent = mine.length;
      t.reached_at = mine.length ? mine[mine.length - 1].created_at : 0;
      t.roster = t.roster.map((r) => ({ ...r, submitted: claimRows.results.filter((c) => c.player_name === r.name && c.team_id === t.id).length }));
    }
  }
  if (game.kind === 'bingo') {
    // A point for each square, three more for each finished line.
    const view = { photos: photos.results, finds: finds.results };
    for (const t of scored) { const b = bingoFor(view, t.id); t.lines = b.lines.length; t.found = b.done; t.score = b.done + LINE_POINTS * b.lines.length; }
  }
  scored.sort((a, b) => b.score - a.score || a.reached_at - b.reached_at);
  const data = {
    game: {
      id: game.id, code: game.join_code || null, kind: game.kind || 'spot', name: game.name, status: effectiveStatus(game), boundary: game.boundary_geojson ? JSON.parse(game.boundary_geojson) : null,
      started_at: game.started_at, ends_at: game.ends_at, revealed: !!game.revealed_at, tutorial_at: game.tutorial_at || null,
      // A spot everyone sees on the map (where the TV and dinner are).
      home: game.home_lat != null ? { lat: game.home_lat, lng: game.home_lng, label: game.home_label || 'Home base' } : null,
      // The host's latest message to every phone and the TV.
      announce: game.announce_at ? { text: game.announce_text, at: game.announce_at } : null,
      random_teams: !!game.random_teams, teams_at: game.teams_at || null, teams_ready: !!game.teams_ready,
      autopilot: !!game.autopilot,
    },
    teams: scored,
    photos: photos.results.map((p) => ({
      id: p.id, title: p.title, difficulty: p.difficulty, points: p.points, hint: p.hint,
      thumb: `/img/${p.thumb_key}`, image: `/img/${p.image_key}`,
    })),
    finds: finds.results,
    players: players.results,
    // The host's messages to single teams, newest first. Each phone only gets its own team's.
    messages: msgs.results,
    stars: starRows.results,
    hints: hintRows.results,
    land, claims: claimRows.results,
  };
  stateCache.set(game.id, { at: now(), ver, data });
  return data;
}

// What one player is allowed to see. Before the reveal: no scores, no right/wrong, and other
// teams' finds only as anonymous "Team Red found something" events.
function playerView(s, me, mates) {
  const revealed = s.game.revealed;
  if (s.game.random_teams && !s.game.teams_ready) {
    // Teams are being picked at random: nobody sees a team yet, just who has joined.
    const teams = s.teams.map((t) => ({ id: t.id, name: t.name, color: t.color, members: [], players: 0, roster: [], submitted: 0 }));
    return { game: s.game, teams, photos: s.photos, finds: [], mates: [], events: [], messages: [], everyone: s.players.map((p) => p.name) };
  }
  const teams = s.teams.map((t) => {
    const base = { id: t.id, name: t.name, color: t.color, members: t.members, players: t.players, roster: t.roster, submitted: revealed ? t.submitted : t.sent };
    return revealed ? { ...base, score: t.score, found: t.found, by_diff: t.by_diff, votes: t.votes } : base;
  });
  const gallery = revealed && usesPrompts(s.game); // after the results, everyone sees every picture (and in Snap Judgment, votes)
  if (!revealed) teams.sort((a, b) => b.submitted - a.submitted);
  // Before the reveal, hand-added finds (no player) stay hidden: they'd give away a yes.
  const visible = revealed ? s.finds : s.finds.filter((f) => f.player_id);
  const finds = visible
    .filter((f) => revealed || f.team_id === me.team_id)
    .map((f) => {
      const mine = f.team_id === me.team_id;
      return {
        id: f.id, photo_id: f.photo_id, team_id: f.team_id, player_name: f.player_name, created_at: f.created_at,
        // Other teams' spots would give away photo locations.
        lat: mine ? f.lat : null, lng: mine ? f.lng : null, by_me: f.player_id === me.id,
        // Your own team's picture, so you can compare it with the photo you were hunting.
        proof: (mine || gallery) && f.proof_key ? `/img/${f.proof_key}` : null,
        ...(gallery ? { votes: f.votes } : {}),
        ...(revealed ? { counted: COUNTS.has(f.status) } : {}),
      };
    });
  // Newest arrivals (by insert order, so late offline photos still pop up).
  const events = [...visible].sort((a, b) => a.seq - b.seq).slice(-40).map((f) => ({ id: f.id, team_id: f.team_id, at: f.created_at }));
  const messages = s.messages.filter((m) => m.team_id === me.team_id).slice(0, 10);
  // The team's shortlist of photos they think they know.
  const stars = s.stars.filter((x) => x.team_id === me.team_id).map((x) => x.photo_id);
  if (s.game.kind === 'trail') {
    // Breadcrumbs: a team only ever sees the photos it has found and the one it is looking for.
    const tr = trailFor(s, me.team_id);
    const hint = tr.current && s.hints.find((h) => h.team_id === me.team_id && h.photo_id === tr.current.id);
    const photos = revealed ? s.photos : tr.order.filter((p) => tr.found.has(p.id) || p === tr.current).map((p) => ({ ...p, hint: null }));
    // During the race everyone sees how far each team has got; that is the fun of it.
    const race = teams.map((t) => ({ ...t, submitted: s.teams.find((x) => x.id === t.id).found }));
    return { game: s.game, teams: race, photos, finds, mates, events, messages, stars: [],
      trail: { total: tr.total, done: tr.done, current: tr.current?.id || null, hint: hint ? hint.text : null, hints: s.hints.filter((h) => h.team_id === me.team_id).length } };
  }
  if (s.game.kind === 'land') {
    // Land Grab is played in the open: everyone sees the whole map and the score all game.
    const open = teams.map((t) => { const x = s.teams.find((y) => y.id === t.id); return { ...t, score: x.score, held: x.held, bonus: x.bonus, submitted: x.held }; })
      .sort((a, b) => b.score - a.score);
    let lost = null; const holder = {};
    for (const c of s.claims) { if (holder[c.cell] === me.team_id && c.team_id !== me.team_id) lost = c; holder[c.cell] = c.team_id; }
    // After the results: every picture, square by square.
    const album = revealed ? s.claims.filter((c) => c.proof_key).map((c) => ({ cell: c.cell, team_id: c.team_id, by: c.player_name, at: c.created_at, proof: `/img/${c.proof_key}`, task: s.photos.find((p) => p.id === c.photo_id)?.title || '' })) : [];
    return { game: s.game, teams: open, photos: s.photos.map((p) => ({ id: p.id, title: p.title })), finds: [], mates, events: [], messages, stars: [],
      land: s.land, lost: lost ? { team_id: lost.team_id, at: lost.created_at, cell: lost.cell } : null, album };
  }
  if (s.game.kind === 'bingo') {
    // Bingo is played in the open: everyone sees how many squares and lines each team has.
    const b = bingoFor(s, me.team_id);
    const race = teams.map((t) => { const x = s.teams.find((y) => y.id === t.id); return { ...t, submitted: x.found, lines: x.lines }; });
    return { game: s.game, teams: race, photos: s.photos, finds, mates, events, messages, stars: [], bingo: { size: b.size, cells: b.cells, lines: b.lines, done: b.done } };
  }
  return { game: s.game, teams, photos: s.photos, finds, mates, events, messages, stars };
}

async function playerFromToken(env, request) {
  const token = request.headers.get('x-player');
  if (!token) return null;
  return env.DB.prepare('SELECT * FROM players WHERE token = ? AND kicked_at IS NULL').bind(token).first();
}

// ---------- player API ----------

async function player(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/game' && method === 'GET') {
    const game = await gameByCode(env, request, url);
    if (!game) return json({ game: null });
    const s = await gameState(env, game);
    return json({ game: s.game, teams: s.teams.map(({ id, name, color, players, members }) => ({ id, name, color, players, members })) });
  }

  // The TV at home base. No password, so it only gets what everyone in the room may see:
  // no locations unless the host turns them on, and no results until the reveal (or "No spoilers" off).
  if (path === '/api/tv' && method === 'GET') {
    const game = await gameByCode(env, request, url);
    if (!game) return json({ game: null });
    const tv = tvSettings(game), hidden = teamsHidden(game);
    const since = Number(url.searchParams.get('since')) || 0;
    const rows = (await env.DB.prepare('SELECT id, team_id, name, last_lat, last_lng, last_seen_at FROM players WHERE game_id = ? AND kicked_at IS NULL ORDER BY created_at').bind(game.id).all()).results;
    const players = rows.map((p) => ({
      id: p.id, name: p.name, team_id: hidden ? null : p.team_id, last_seen_at: p.last_seen_at,
      last_lat: tv.players ? p.last_lat : null, last_lng: tv.players ? p.last_lng : null,
    }));
    const pings = tv.trails ? (await env.DB.prepare('SELECT player_id, lat, lng, at FROM pings WHERE game_id = ? AND at > ? ORDER BY at LIMIT 8000')
      .bind(game.id, Math.max(since, now() - 6 * 3600000)).all()).results : [];
    const v = tag(game);
    if (url.searchParams.get('v') === v) return json({ same: true, v, players, pings, now: now() });
    const s = await gameState(env, game);
    const spoil = s.game.revealed || !tv.noSpoilers;
    const teams = s.teams.map((t) => {
      const base = { id: t.id, name: t.name, color: t.color, members: hidden ? [] : t.members, players: hidden ? 0 : t.players, submitted: spoil ? t.submitted : t.sent };
      return spoil ? { ...base, score: t.score, found: t.found, by_diff: t.by_diff, reached_at: t.reached_at } : { ...base, score: 0, found: 0, reached_at: 0 };
    });
    // Hand-added finds are always a yes, so they stay hidden with the rest of the results. Never any find locations.
    const finds = (spoil ? s.finds : s.finds.filter((f) => f.player_id)).map((f) => ({
      id: f.id, photo_id: f.photo_id, team_id: f.team_id, player_id: f.player_id, player_name: f.player_name,
      created_at: f.created_at, seq: f.seq, proof_key: f.proof_key,
      ...(spoil ? { status: f.status, distance_m: f.distance_m } : {}),
    }));
    const spots = tv.spots ? (await env.DB.prepare('SELECT id, lat, lng, radius_m FROM photos WHERE game_id = ? AND lat IS NOT NULL').bind(game.id).all()).results : [];
    const cmd = game.tv_cmd ? { cmd: game.tv_cmd, at: game.tv_cmd_at } : null;
    return json({ game: { ...s.game, cmd }, tv, teams, photos: s.photos, finds, players, spots, pings, v, now: now() });
  }

  // Look for players with this name, for "Is this you, Mike on Blue team?"
  if (path === '/api/lookup' && method === 'POST') {
    const { name } = await request.json();
    const game = await gameByCode(env, request, url);
    if (!game) return json({ error: 'No game yet.' }, 404);
    const rows = await env.DB.prepare(
      'SELECT p.id, p.name, t.name AS team, t.color FROM players p LEFT JOIN teams t ON t.id = p.team_id WHERE p.game_id = ? AND p.name_key = ? AND p.kicked_at IS NULL'
    ).bind(game.id, nameKey(name)).all();
    const hidden = teamsHidden(game);
    return json({ matches: rows.results.map((m) => hidden || !m.team ? { ...m, team: null, color: '#555' } : m) });
  }

  // Switch teams in the lobby. Once the game starts, teams are locked (the host can still move people).
  if (path === '/api/team' && method === 'POST') {
    const me = await playerFromToken(env, request);
    if (!me) return json({ error: 'not_joined' }, 401);
    const game = await gameById(env, me.game_id);
    if (!game) return json({ error: 'not_joined' }, 401);
    if (effectiveStatus(game) !== 'setup') return json({ error: 'The game has started, so teams are locked.' }, 400);
    if (game.random_teams) return json({ error: 'The host is picking the teams.' }, 400);
    const { team_id } = await request.json().catch(() => ({}));
    const team = await env.DB.prepare('SELECT id FROM teams WHERE id = ? AND game_id = ?').bind(team_id, game.id).first();
    if (!team) return json({ error: 'Please pick a team.' }, 400);
    await env.DB.prepare('UPDATE players SET team_id = ? WHERE id = ?').bind(team.id, me.id).run();
    await bump(env, game.id);
    return json({ ok: true });
  }

  if (path === '/api/join' && method === 'POST') {
    const { name, team_id, player_id } = await request.json();
    const game = await gameByCode(env, request, url);
    if (!game) return json({ error: 'No game yet.' }, 404);
    if (player_id) {
      // Rejoin as an existing player (new phone, cleared browser).
      const p = await env.DB.prepare('SELECT * FROM players WHERE id = ? AND game_id = ? AND kicked_at IS NULL').bind(player_id, game.id).first();
      if (!p) return json({ error: 'Could not find that player.' }, 404);
      return json({ token: p.token, player: { id: p.id, name: p.name, team_id: teamsHidden(game) ? null : p.team_id } });
    }
    const clean = String(name || '').trim().slice(0, 30);
    if (!clean) return json({ error: 'Please type your name.' }, 400);
    const ip = request.headers.get('cf-connecting-ip') || 'local';
    if (ip !== 'local' && tooMany(joins, ip, 80, 3600000)) return json({ error: 'Too many people joining from here. Try again in a bit.' }, 429);
    const cap = await playerCap(env, game.id);
    const here = (await env.DB.prepare('SELECT COUNT(*) AS n FROM players WHERE game_id = ? AND kicked_at IS NULL').bind(game.id).first()).n;
    if (here >= cap) return json({ error: cap === FREE_PLAYERS ? `This game is full. Free games hold ${FREE_PLAYERS} players. The host can add a pass for up to ${PASS_PLAYERS}.` : `This game is full (${cap} players).`, full: true }, 403);
    let tid;
    if (game.random_teams) {
      // No picking: wait for the shuffle, or (if teams are already picked) join the smallest team.
      tid = game.teams_at ? await smallestTeam(env, game.id) : '';
    } else {
      const team = await env.DB.prepare('SELECT id FROM teams WHERE id = ? AND game_id = ?').bind(team_id, game.id).first();
      if (!team) return json({ error: 'Please pick a team.' }, 400);
      tid = team.id;
    }
    const p = { id: id(), token: crypto.randomUUID(), name: clean };
    await env.DB.prepare(
      'INSERT INTO players (id, game_id, team_id, name, name_key, token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(p.id, game.id, tid, clean, nameKey(clean), p.token, now()).run();
    await bump(env, game.id);
    return json({ token: p.token, player: { id: p.id, name: p.name, team_id: teamsHidden(game) ? null : tid } });
  }

  // The one combined poll: send my location, get the game back (or "nothing new").
  if (path === '/api/poll' && method === 'POST') {
    const token = request.headers.get('x-player');
    if (!token) return json({ error: 'not_joined' }, 401);
    // Me and the current game in one round trip.
    const [meR, gameR] = await env.DB.batch([
      env.DB.prepare('SELECT * FROM players WHERE token = ?').bind(token),
      env.DB.prepare('SELECT * FROM games WHERE id = (SELECT game_id FROM players WHERE token = ?)').bind(token),
    ]);
    const me = meR.results[0], game = await settle(env, gameR.results[0]);
    // Players from an older game, or removed by the host, go back to the join screen.
    if (me?.kicked_at && game?.id === me.game_id) return json({ error: 'not_joined', kicked: true }, 401);
    if (!me || !game || game.id !== me.game_id) return json({ error: 'not_joined' }, 401);
    const body = await request.json().catch(() => ({}));
    const stmts = [];
    const locState = ['ok', 'off', 'searching'].includes(body.loc) ? body.loc : null;
    if (!me.last_seen_at || now() - me.last_seen_at > PING_EVERY_MS || (locState && locState !== me.loc_state)) {
      const hasLoc = Number.isFinite(body.lat) && Number.isFinite(body.lng);
      if (hasLoc) {
        stmts.push(env.DB.prepare('UPDATE players SET last_lat = ?, last_lng = ?, last_accuracy = ?, last_seen_at = ?, loc_at = ?, loc_state = COALESCE(?, loc_state) WHERE id = ?')
          .bind(body.lat, body.lng, Number.isFinite(body.acc) ? body.acc : null, now(), now(), locState, me.id));
        stmts.push(env.DB.prepare('INSERT INTO pings (player_id, game_id, lat, lng, at) VALUES (?, ?, ?, ?, ?)')
          .bind(me.id, game.id, body.lat, body.lng, now()));
      } else stmts.push(env.DB.prepare('UPDATE players SET last_seen_at = ?, loc_state = COALESCE(?, loc_state) WHERE id = ?').bind(now(), locState, me.id));
    }
    // Teammates' latest spots, read fresh every time (they move without changing the game version).
    const hidden = teamsHidden(game);
    stmts.push(env.DB.prepare('SELECT id, name, last_lat AS lat, last_lng AS lng, last_seen_at AS seen_at FROM players WHERE game_id = ? AND team_id = ? AND id != ? AND last_lat IS NOT NULL AND kicked_at IS NULL')
      .bind(game.id, hidden || !me.team_id ? '-' : me.team_id, me.id));
    const res = await env.DB.batch(stmts);
    const mates = res[res.length - 1].results;
    const v = tag(game);
    if (body.v === v) return json({ same: true, v, mates, now: now() });
    const s = await gameState(env, game);
    return json({ ...playerView(s, me, mates), v, me: { id: me.id, name: me.name, team_id: hidden || !me.team_id ? null : me.team_id }, now: now() });
  }

  // Snap Judgment: after the results, each player gives one vote to another team's picture (they can move it).
  if (path === '/api/vote' && method === 'POST') {
    const me = await playerFromToken(env, request);
    if (!me) return json({ error: 'not_joined' }, 401);
    const game = await gameById(env, me.game_id);
    if (!game || game.kind !== 'snap' || !game.revealed_at) return json({ error: 'Voting opens when the results are in.' }, 400);
    const { find_id } = await request.json().catch(() => ({}));
    const f = await env.DB.prepare("SELECT team_id FROM finds WHERE id = ? AND game_id = ? AND status != 'replaced'").bind(find_id, game.id).first();
    if (!f) return json({ error: 'That picture is gone.' }, 404);
    if (f.team_id === me.team_id) return json({ error: 'Vote for another team\'s picture.' }, 400);
    await env.DB.prepare('INSERT INTO votes (game_id, player_id, find_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (game_id, player_id) DO UPDATE SET find_id = excluded.find_id, created_at = excluded.created_at')
      .bind(game.id, me.id, find_id, now()).run();
    await bump(env, game.id);
    return json({ ok: true });
  }

  // Star or un-star a photo for the whole team.
  if (path === '/api/star' && method === 'POST') {
    const me = await playerFromToken(env, request);
    if (!me) return json({ error: 'not_joined' }, 401);
    if (!me.team_id) return json({ error: 'Pick a team first.' }, 400);
    const { photo_id, on } = await request.json().catch(() => ({}));
    if (on) {
      const ph = await env.DB.prepare('SELECT id FROM photos WHERE id = ? AND game_id = ?').bind(photo_id, me.game_id).first();
      if (!ph) return json({ error: 'That photo is gone.' }, 404);
      await env.DB.prepare('INSERT OR IGNORE INTO stars (game_id, team_id, photo_id, player_id, created_at) VALUES (?, ?, ?, ?, ?)').bind(me.game_id, me.team_id, photo_id, me.id, now()).run();
    } else {
      await env.DB.prepare('DELETE FROM stars WHERE game_id = ? AND team_id = ? AND photo_id = ?').bind(me.game_id, me.team_id, photo_id).run();
    }
    await bump(env, me.game_id);
    return json({ ok: true });
  }

  // Land Grab: take the square you are standing in by doing its photo task.
  if (path === '/api/claim' && method === 'POST') {
    const me = await playerFromToken(env, request);
    if (!me) return json({ error: 'not_joined' }, 401);
    const game = await gameById(env, me.game_id);
    if (!game || game.kind !== 'land') return json({ error: 'not_joined' }, 401);
    if (effectiveStatus(game) !== 'live') return json({ result: effectiveStatus(game) === 'ended' ? 'ended' : 'not_started' });
    if (!me.team_id) return json({ error: "You're not on a team yet. Ask the host." }, 400);
    const form = await request.formData();
    const lat = Number(form.get('lat')), lng = Number(form.get('lng'));
    if (!form.get('lat') || !Number.isFinite(lat) || !Number.isFinite(lng)) return json({ error: "We couldn't get your location. Please try again." }, 400);
    if (!(form.get('proof') instanceof File)) return json({ error: 'Take a picture to claim the square.' }, 400);
    const s = await gameState(env, game);
    if (!s.land) return json({ error: 'The host needs to set the play area first.' }, 400);
    const i = cellAt(s.land, lat, lng);
    if (i < 0) return json({ result: 'outside' });
    if (i !== Number(form.get('cell'))) return json({ result: 'moved' }); // they walked into another square while taking the picture
    const cell = s.land.cells.find((c) => c.i === i);
    if (cell.team_id === me.team_id) return json({ result: 'yours' });
    if (cell.locked_until > now()) return json({ result: 'locked', until: cell.locked_until });
    const bonus = hotNow(s.land, game.started_at, now()) === i ? HOT_BONUS : 0;
    const proofKey = await putImage(env, form.get('proof'), 'proof');
    // Two teams tapping at once: only the first one in the last ten minutes gets it.
    const ins = await env.DB.prepare(`INSERT INTO claims (id, game_id, cell, team_id, player_id, photo_id, proof_key, bonus, created_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM claims WHERE game_id = ? AND cell = ? AND created_at > ?)`)
      .bind(id(), game.id, i, me.team_id, me.id, cell.task, proofKey, bonus, now(), game.id, i, now() - LOCK_MS).run();
    if (!ins.meta.changes) return json({ result: 'locked', until: now() + LOCK_MS });
    await bump(env, game.id);
    return json({ result: 'claimed', bonus, from: cell.team_id });
  }

  // Breadcrumbs: a hint for the photo the team is looking for. The host's hint if they wrote one, otherwise which way to walk.
  if (path === '/api/hint' && method === 'POST') {
    const me = await playerFromToken(env, request);
    if (!me) return json({ error: 'not_joined' }, 401);
    const game = await gameById(env, me.game_id);
    if (!game || game.kind !== 'trail' || effectiveStatus(game) !== 'live') return json({ error: 'Hints work while the game is on.' }, 400);
    const { lat, lng } = await request.json().catch(() => ({}));
    const tr = trailFor(await gameState(env, game), me.team_id);
    if (!tr.current) return json({ error: 'You have found them all.' }, 400);
    const photo = await env.DB.prepare('SELECT id, hint, lat, lng FROM photos WHERE id = ?').bind(tr.current.id).first();
    const here = Number.isFinite(lat) && Number.isFinite(lng) && photo.lat != null;
    if (!photo.hint && !here) return json({ error: "We couldn't get your location for a hint. Try again." }, 400);
    const text = photo.hint || whichWay(lat, lng, photo.lat, photo.lng);
    await env.DB.prepare('INSERT OR IGNORE INTO hints (game_id, team_id, photo_id, text, created_at) VALUES (?, ?, ?, ?, ?)').bind(game.id, me.team_id, photo.id, text, now()).run();
    await bump(env, game.id);
    const kept = await env.DB.prepare('SELECT text FROM hints WHERE game_id = ? AND team_id = ? AND photo_id = ?').bind(game.id, me.team_id, photo.id).first();
    return json({ ok: true, text: kept.text });
  }

  if (path === '/api/checkin' && method === 'POST') {
    const me = await playerFromToken(env, request);
    if (!me) return json({ error: 'not_joined' }, 401);
    const form = await request.formData();
    const photoId = form.get('photo_id');
    const lat = Number(form.get('lat')), lng = Number(form.get('lng'));
    const acc = Number(form.get('acc')) || null;
    const replace = form.get('replace') === '1';

    const game = await gameById(env, me.game_id);
    if (!game) return json({ error: 'not_joined' }, 401);
    // Snap Judgment is judged by people, not by where you stood: a picture is all it needs.
    const snap = usesPrompts(game), located = Number.isFinite(lat) && Number.isFinite(lng) && !!form.get('lat');
    if (!snap && !located) return json({ error: "We couldn't get your location. Please try again." }, 400);
    const status = effectiveStatus(game);
    if (status === 'setup' || status === 'starting') return json({ result: 'not_started' });
    // A check-in saved offline before the end still counts if it arrives within 30 minutes.
    // Clamp the phone's timestamp so it can't be backdated to win a tie-break.
    const takenAt = Math.min(now(), Math.max(now() - 30 * 60000, Number(form.get('at')) || now()));
    if (game.revealed_at) return json({ result: 'ended' }); // results are out: nothing can change them now
    const lateOk = game.ends_at && takenAt <= game.ends_at && takenAt >= (game.started_at || 0) && now() - game.ends_at < 30 * 60000;
    if (status === 'ended' && !lateOk) return json({ result: 'ended' });

    if (!me.team_id) return json({ error: "You're not on a team yet. Ask the host." }, 400);
    const photo = await env.DB.prepare('SELECT * FROM photos WHERE id = ? AND game_id = ?').bind(photoId, game.id).first();
    if (!photo) return json({ error: 'That photo is no longer in the game.' }, 404);
    if (!snap && photo.lat == null) return json({ error: 'This photo has no spot set yet. Tell the organizer.' }, 400);
    if (snap && !(form.get('proof') instanceof File)) return json({ error: 'Take a picture to send.' }, 400);

    if (game.kind === 'trail') {
      // Breadcrumbs answers at once: right spot and the next photo appears, wrong spot and you keep looking.
      const s = await gameState(env, game), tr = trailFor(s, me.team_id);
      if (!tr.current) return json({ result: 'finished' });
      if (tr.current.id !== photo.id) return json({ result: tr.found.has(photo.id) ? 'already' : 'far' });
      const d = Math.round(haversine(lat, lng, photo.lat, photo.lng));
      if (gpsVerdict(d, photo.radius_m, acc) === 'far') return json({ result: 'far' });
      const ins = await env.DB.prepare(`INSERT INTO finds (id, game_id, photo_id, team_id, player_id, lat, lng, accuracy_m, distance_m, proof_key, status, created_at)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'auto', ? WHERE NOT EXISTS (SELECT 1 FROM finds WHERE team_id = ? AND photo_id = ? AND status != 'replaced')`)
        .bind(id(), game.id, photo.id, me.team_id, me.id, lat, lng, acc, d, Math.min(takenAt, now()), me.team_id, photo.id).run();
      if (!ins.meta.changes) return json({ result: 'already' });
      const last = tr.done + 1 >= tr.total;
      // When every team with players has reached the end, the game is over: no need to wait for the clock.
      if (last && status === 'live') {
        const after = s.teams.filter((t) => t.players > 0).every((t) => t.id === me.team_id || trailFor(s, t.id).current === null);
        if (after) await env.DB.prepare('UPDATE games SET ends_at = ? WHERE id = ? AND (ends_at IS NULL OR ends_at > ?)').bind(now(), game.id, now()).run();
      }
      await bump(env, game.id);
      return json({ result: last ? 'finished' : 'found', done: tr.done + 1, total: tr.total });
    }

    // One answer per team per photo. "Submit again" replaces it; only the newest answer counts.
    const prior = await env.DB.prepare("SELECT 1 FROM finds WHERE team_id = ? AND photo_id = ? AND status != 'replaced' LIMIT 1")
      .bind(me.team_id, photo.id).first();
    if (prior && !replace) return json({ result: 'already' });

    // Marked yes/no here, but the player only hears "submitted" until the reveal.
    const distance = snap ? null : Math.round(haversine(lat, lng, photo.lat, photo.lng));
    // On autopilot there's no judge, so a close call that arrives after the results still counts.
    const gps = snap ? 'auto' : gpsVerdict(distance, photo.radius_m, acc);
    const verdict = gps === 'pending' && game.autopilot && game.revealed_at ? 'approved' : gps;

    const proofKey = await putImage(env, form.get('proof'), 'proof');
    const row = [id(), game.id, photo.id, me.team_id, me.id, located ? lat : null, located ? lng : null, acc, distance, proofKey, verdict, Math.min(takenAt, now())];
    const insert = `INSERT INTO finds (id, game_id, photo_id, team_id, player_id, lat, lng, accuracy_m, distance_m, proof_key, status, created_at)`;
    if (replace) {
      // One transaction, so two "submit again" taps still leave exactly one answer. The newest picture
      // (by when it was taken) wins: a late offline one doesn't overwrite a teammate's newer answer.
      const at = row[11];
      await env.DB.batch([
        env.DB.prepare(`${insert} SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
            CASE WHEN EXISTS (SELECT 1 FROM finds WHERE team_id = ? AND photo_id = ? AND status != 'replaced' AND created_at > ?) THEN 'replaced' ELSE ? END, ?`)
          .bind(...row.slice(0, 10), me.team_id, photo.id, at, verdict, at),
        env.DB.prepare("UPDATE finds SET status = 'replaced' WHERE team_id = ? AND photo_id = ? AND status != 'replaced' AND created_at <= ? AND id != ?")
          .bind(me.team_id, photo.id, at, row[0]),
      ]);
    } else {
      // Guards against two teammates tapping at once.
      const ins = await env.DB.prepare(`${insert} SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM finds WHERE team_id = ? AND photo_id = ? AND status != 'replaced')`)
        .bind(...row, me.team_id, photo.id).run();
      if (!ins.meta.changes) return json({ result: 'already' });
    }
    await bump(env, game.id);
    if (game.kind === 'bingo') {
      // A full card ends the game for everyone.
      const b = bingoFor(await gameState(env, await env.DB.prepare('SELECT * FROM games WHERE id = ?').bind(game.id).first()), me.team_id);
      if (b.full && status === 'live') { await env.DB.prepare('UPDATE games SET ends_at = ? WHERE id = ? AND (ends_at IS NULL OR ends_at > ?)').bind(now(), game.id, now()).run(); await bump(env, game.id); }
      return json({ result: 'submitted', lines: b.lines.length, done: b.done, full: b.full });
    }
    return json({ result: 'submitted' });
  }

  return json({ error: 'Not found' }, 404);
}

// ---------- admin API ----------

async function admin(request, env, url, who) {
  const path = url.pathname.replace('/api/admin', '');
  const method = request.method;
  const parts = path.split('/').filter(Boolean); // e.g. ['photos', '<id>']

  if (path === '/login') return json({ ok: true, name: who.name });

  // Sign this browser out.
  if (path === '/logout' && method === 'POST') {
    const th = await sha256(request.headers.get('x-admin') || '');
    await env.DB.batch([
      env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(th),
      env.DB.prepare('DELETE FROM host_sessions WHERE token_hash = ?').bind(th),
    ]);
    sessionCache.delete(th);
    return json({ ok: true });
  }

  // Other admins and open invite links.
  if (parts[0] === 'admins') {
    if (method === 'GET' && !parts[1]) {
      const [admins, invites] = await env.DB.batch([
        env.DB.prepare('SELECT id, name, created_at FROM admins ORDER BY created_at'),
        env.DB.prepare('SELECT token_hash AS id, name, created_at, expires_at FROM admin_invites WHERE used_at IS NULL AND expires_at > ? ORDER BY created_at').bind(now()),
      ]);
      return json({ admins: admins.results, invites: invites.results, me: who });
    }
    if (method === 'POST' && parts[1] === 'invite') {
      const { name } = await request.json().catch(() => ({}));
      const clean = String(name || '').trim().slice(0, 30);
      if (!clean) return json({ error: 'Type their name.' }, 400);
      const token = randomToken();
      await env.DB.prepare('INSERT INTO admin_invites (token_hash, name, created_at, expires_at) VALUES (?, ?, ?, ?)')
        .bind(await sha256(token), clean, now(), now() + INVITE_DAYS * 86400000).run();
      return json({ token, name: clean, expires_at: now() + INVITE_DAYS * 86400000 });
    }
    if (method === 'DELETE' && parts[1] === 'invites' && parts[2]) {
      await env.DB.prepare('DELETE FROM admin_invites WHERE token_hash = ?').bind(decodeURIComponent(parts[2])).run();
      return json({ ok: true });
    }
    if (method === 'DELETE' && parts[1]) {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM admin_sessions WHERE admin_id = ?').bind(parts[1]),
        env.DB.prepare('DELETE FROM admins WHERE id = ?').bind(parts[1]),
      ]);
      sessionCache.clear();
      return json({ ok: true });
    }
  }

  if (path === '/game' && method === 'POST') {
    const { name, copy, kind, pack } = await request.json().catch(() => ({}));
    const g = { id: id(), name: String(name || 'Skedaddle game').slice(0, 60), code: newCode() };
    while (await env.DB.prepare('SELECT 1 FROM games WHERE join_code = ?').bind(g.code).first()) g.code = newCode();
    // The main password's games carry on from the last one. Other hosts start blank unless they ask for a copy.
    const prev = who.owner || copy ? await hostGame(env, request, url, who) : null;
    const stmts = [
      env.DB.prepare('INSERT INTO games (id, name, status, join_code, autopilot, kind, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(g.id, g.name, 'setup', g.code, prev ? (prev.autopilot ? 1 : 0) : who.owner ? 0 : 1, prev ? prev.kind : KINDS.has(kind) ? kind : 'spot', now()),
      env.DB.prepare('INSERT INTO game_hosts (game_id, host_id, created_at) VALUES (?, ?, ?)').bind(g.id, who.hostId, now()),
    ];
    // Keep the previous game's teams (names and colors); otherwise use the defaults.
    const prevTeams = prev ? (await env.DB.prepare('SELECT name, color FROM teams WHERE game_id = ? ORDER BY rowid').bind(prev.id).all()).results : [];
    (prevTeams.length ? prevTeams.map((t) => [t.name, t.color]) : DEFAULT_TEAMS)
      .forEach(([n, c]) => stmts.push(env.DB.prepare('INSERT INTO teams (id, game_id, name, color) VALUES (?, ?, ?, ?)').bind(id(), g.id, n, c)));
    // Carry photos and the boundary over so a fresh game doesn't mean re-uploading.
    if (prev) {
      stmts.push(env.DB.prepare(`INSERT INTO photos (id, game_id, title, difficulty, points, lat, lng, radius_m, hint, image_key, thumb_key, sort)
        SELECT lower(hex(randomblob(8))), ?, title, difficulty, points, lat, lng, radius_m, hint, image_key, thumb_key, sort FROM photos WHERE game_id = ?`).bind(g.id, prev.id));
      stmts.push(env.DB.prepare('UPDATE games SET boundary_geojson = ?, home_lat = ?, home_lng = ?, home_label = ?, random_teams = ?, tv_settings = ?, set_id = ? WHERE id = ?').bind(prev.boundary_geojson || JSON.stringify(DEFAULT_BOUNDARY), prev.home_lat ?? null, prev.home_lng ?? null, prev.home_label ?? null, prev.random_teams ? 1 : 0, prev.tv_settings ?? null, prev.set_id ?? null, g.id));
    } else if (who.owner) {
      stmts.push(env.DB.prepare('UPDATE games SET boundary_geojson = ? WHERE id = ?').bind(JSON.stringify(DEFAULT_BOUNDARY), g.id));
    }
    await env.DB.batch(stmts);
    if (!prev && (kind === 'snap' || kind === 'bingo' || kind === 'land') && packList(kind, pack)) await addPrompts(env, g.id, kind === 'bingo' ? packList(kind, pack).sort(() => Math.random() - 0.5).slice(0, 16) : packList(kind, pack));
    return json({ ok: true, id: g.id, code: g.code });
  }

  // Snap Judgment: the list of prompts, and the ready-made packs.
  if (path === '/packs' && method === 'GET') return json({ packs: Object.entries(packsFor(url.searchParams.get('kind'))).map(([id, p]) => ({ id, name: p.name, count: p.prompts.length })) });

  // This host's games, newest first, and who they're signed in as.
  if (path === '/games' && method === 'GET') {
    const rows = (await env.DB.prepare(`SELECT g.id, g.join_code AS code, g.name, g.kind, g.status, g.started_at, g.ends_at, g.created_at,
        (SELECT COUNT(*) FROM players p WHERE p.game_id = g.id AND p.kicked_at IS NULL) AS players,
        (SELECT COUNT(*) FROM photos ph WHERE ph.game_id = g.id) AS photos
      FROM games g ${who.owner ? '' : 'JOIN game_hosts h ON h.game_id = g.id AND h.host_id = ?'} ORDER BY g.created_at DESC LIMIT 100`).bind(...(who.owner ? [] : [who.hostId])).all()).results;
    const h = who.owner ? null : await env.DB.prepare('SELECT email, pass_kind, pass_until FROM hosts WHERE id = ?').bind(who.hostId).first();
    return json({ email: h?.email || who.email || null, owner: !!who.owner, games: rows.map((g) => ({ ...g, status: effectiveStatus(g) })),
      pass: h && h.pass_until > now() ? { kind: h.pass_kind, until: h.pass_until } : null,
      limits: { free: FREE_PLAYERS, pass: PASS_PLAYERS }, prices: { day: PASSES.day.cents, year: PASSES.year.cents }, sales: !!env.STRIPE_SECRET_KEY });
  }

  if (path === '/whoami') return json({ host_id: who.hostId, email: who.email || null });

  // Test servers only: run the daily clean-up now.
  if (path === '/cleanup' && method === 'POST' && env.DEV_LINKS) return json(await cleanUp(env));

  // Buy a pass: we make a Stripe checkout page and send the host there. The pass is added when Stripe says it's paid.
  if (path === '/checkout' && method === 'POST') {
    const { kind } = await request.json().catch(() => ({}));
    const pass = PASSES[kind];
    if (!pass || who.owner) return json({ error: 'Pick a day pass or a year pass.' }, 400);
    if (!env.STRIPE_SECRET_KEY) return json({ error: 'Passes are not on sale yet.' }, 503);
    const form = new URLSearchParams({
      mode: 'payment', 'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(pass.cents), 'line_items[0][price_data][product_data][name]': pass.name,
      'metadata[host_id]': who.hostId, 'metadata[kind]': kind, client_reference_id: who.hostId,
      success_url: `${url.origin}/host?paid=1`, cancel_url: `${url.origin}/host`,
    });
    if (who.email) form.set('customer_email', who.email);
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded' }, body: form });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.url) { console.error('stripe', r.status, JSON.stringify(data.error || {})); return json({ error: 'The checkout could not open. Please try again.' }, 502); }
    return json({ url: data.url });
  }

  const game = await hostGame(env, request, url, who);
  if (parts[0] === 'sets') return photoSets(request, env, parts, method, who, game);
  if (!game) return codeOf(request, url) ? json({ error: 'You can\'t run this game from this account.', not_host: true }, 403) : json({ game: null });

  // Test servers only: make every claim in this game older, so tests don't have to wait out the 10-minute lock.
  if (path === '/land-age' && method === 'POST' && env.DEV_LINKS) {
    const { minutes } = await request.json().catch(() => ({}));
    await env.DB.prepare('UPDATE claims SET created_at = created_at - ? WHERE game_id = ?').bind((Number(minutes) || 0) * 60000, game.id).run();
    await bump(env, game.id);
    return json({ ok: true });
  }

  // Snap Judgment prompts: add one, or add a whole pack. They live with the photos, each with a drawn card as its picture.
  if (parts[0] === 'prompts' && method === 'POST') {
    if (!hasPromptList(game)) return json({ error: 'This game uses photos, not prompts.' }, 400);
    const b = await request.json().catch(() => ({}));
    const list = b.pack ? packList(game.kind, b.pack) : [[String(b.text || '').trim().slice(0, 120), [1, 2, 3].includes(+b.difficulty) ? +b.difficulty : 1]];
    if (!list || !list[0][0]) return json({ error: 'Type what teams should photograph.' }, 400);
    const have = (await env.DB.prepare('SELECT COUNT(*) AS n FROM photos WHERE game_id = ?').bind(game.id).first()).n;
    if (have + list.length > 60) return json({ error: 'That is more than 60 prompts. Remove some first.' }, 400);
    await addPrompts(env, game.id, list);
    await bump(env, game.id);
    return json({ ok: true, added: list.length });
  }

  // Delete this game and everything in it. Pictures are left to the clean-up job, since photo sets may share them.
  if (path === '/game' && method === 'DELETE') {
    await env.DB.batch(['finds', 'pings', 'players', 'messages', 'photos', 'teams', 'game_hosts', 'votes', 'stars', 'hints', 'claims'].map((tb) => env.DB.prepare(`DELETE FROM ${tb} WHERE game_id = ?`).bind(game.id))
      .concat(env.DB.prepare('DELETE FROM games WHERE id = ?').bind(game.id)));
    stateCache.delete(game.id);
    return json({ ok: true });
  }

  if (path === '/state' && method === 'GET') {
    const [teams, photos, players, finds] = await env.DB.batch([
      env.DB.prepare('SELECT * FROM teams WHERE game_id = ? ORDER BY rowid').bind(game.id),
      env.DB.prepare('SELECT * FROM photos WHERE game_id = ? ORDER BY sort, rowid').bind(game.id),
      env.DB.prepare('SELECT id, team_id, name, last_lat, last_lng, last_accuracy, last_seen_at, loc_state, loc_at, adult FROM players WHERE game_id = ? AND kicked_at IS NULL ORDER BY created_at').bind(game.id),
      env.DB.prepare("SELECT * FROM finds WHERE game_id = ? AND status != 'replaced' ORDER BY created_at DESC").bind(game.id),
    ]);
    const s = await gameState(env, game);
    return json({
      game: { ...game, status: effectiveStatus(game), boundary: s.game.boundary, home: s.game.home, announce: s.game.announce, tv: tvSettings(game) },
      teams: teams.results, photos: photos.results, players: players.results, finds: finds.results,
      scores: s.teams, messages: s.messages, now: now(),
    });
  }

  if (path === '/game' && method === 'PATCH') {
    const b = await request.json();
    const sets = [], vals = [];
    if (b.name !== undefined) { sets.push('name = ?'); vals.push(String(b.name).slice(0, 60)); }
    if (b.autopilot !== undefined) { sets.push('autopilot = ?'); vals.push(b.autopilot ? 1 : 0); }
    if (b.boundary !== undefined) { sets.push('boundary_geojson = ?'); vals.push(b.boundary ? JSON.stringify(b.boundary === 'default' ? DEFAULT_BOUNDARY : b.boundary) : null); }
    if (b.home !== undefined) {
      const h = b.home, ok = h && Number.isFinite(+h.lat) && Number.isFinite(+h.lng);
      sets.push('home_lat = ?', 'home_lng = ?', 'home_label = ?');
      vals.push(ok ? +h.lat : null, ok ? +h.lng : null, ok ? String(h.label || 'Home base').slice(0, 40) : null);
    }
    if (b.announce !== undefined) {
      const t = String(b.announce || '').trim().slice(0, 200);
      sets.push('announce_text = ?', 'announce_at = ?'); vals.push(t || null, t ? now() : null);
    }
    if (b.random_teams !== undefined) {
      if (effectiveStatus(game) !== 'setup') return json({ error: 'Change this before the game starts.' }, 400);
      if (b.random_teams) {
        // Everyone waits for the shuffle: clear the teams they picked.
        await env.DB.prepare("UPDATE players SET team_id = '' WHERE game_id = ?").bind(game.id).run();
        sets.push('random_teams = 1', 'teams_at = NULL', 'teams_ready = 0');
      } else {
        // Back to picking: anyone still without a team goes to the smallest one.
        const loose = (await env.DB.prepare("SELECT id FROM players WHERE game_id = ? AND team_id = '' AND kicked_at IS NULL").bind(game.id).all()).results;
        for (const p of loose) await env.DB.prepare('UPDATE players SET team_id = ? WHERE id = ?').bind(await smallestTeam(env, game.id), p.id).run();
        sets.push('random_teams = 0', 'teams_at = NULL', 'teams_ready = 0');
      }
    }
    if (b.action === 'shuffle') {
      if (effectiveStatus(game) !== 'setup') return json({ error: 'Teams are locked once the game starts.' }, 400);
      const count = Math.max(2, Math.min(8, Math.round(Number(b.count) || 2)));
      // Make exactly `count` teams: keep the first ones (names and colors), add or remove the rest.
      let teams = (await env.DB.prepare('SELECT id, name, color FROM teams WHERE game_id = ? ORDER BY rowid').bind(game.id).all()).results;
      const stmts = [];
      if (teams.length < count) {
        const used = new Set(teams.map((t) => t.name));
        const spare = [...DEFAULT_TEAMS, ...MORE_TEAMS].filter(([n]) => !used.has(n));
        while (teams.length < count) {
          const [n, c] = spare.shift() || [`Team ${teams.length + 1}`, '#6b7280'];
          const t = { id: id(), name: n, color: c };
          stmts.push(env.DB.prepare('INSERT INTO teams (id, game_id, name, color) VALUES (?, ?, ?, ?)').bind(t.id, game.id, n, c));
          teams.push(t);
        }
      }
      for (const t of teams.slice(count)) {
        stmts.push(env.DB.prepare('DELETE FROM finds WHERE team_id = ?').bind(t.id), env.DB.prepare('DELETE FROM teams WHERE id = ?').bind(t.id));
      }
      teams = shuffle(teams.slice(0, count));
      // Adults first, spread one per team in turn, so every team gets one if there are enough. Then kids to the smallest teams.
      const players = (await env.DB.prepare('SELECT id, adult FROM players WHERE game_id = ? AND kicked_at IS NULL').bind(game.id).all()).results;
      const size = Object.fromEntries(teams.map((t) => [t.id, 0]));
      const put = (p, tid) => { size[tid]++; stmts.push(env.DB.prepare('UPDATE players SET team_id = ? WHERE id = ?').bind(tid, p.id)); };
      shuffle(players.filter((p) => p.adult)).forEach((p, i) => put(p, teams[i % count].id));
      shuffle(players.filter((p) => !p.adult)).forEach((p) => {
        const min = Math.min(...teams.map((t) => size[t.id]));
        put(p, shuffle(teams.filter((t) => size[t.id] === min))[0].id);
      });
      await env.DB.batch(stmts);
      sets.push('teams_at = ?', 'teams_ready = 0'); vals.push(now());
    }
    if (b.action === 'show_teams') {
      if (!game.teams_at) return json({ error: 'Shuffle the teams first.' }, 400);
      sets.push('teams_ready = 1');
    }
    if (b.action === 'start') {
      if (teamsHidden(game)) return json({ error: game.teams_at ? 'Reveal the teams first, so everyone knows their team.' : 'Shuffle and reveal the teams first.' }, 400);
      // Starting twice would reset the clock, so only start a game that isn't live.
      if (['live', 'starting'].includes(effectiveStatus(game))) return json({ error: 'The game is already live.' }, 400);
      if (game.kind === 'land' && !landGrid(game.boundary_geojson ? JSON.parse(game.boundary_geojson) : null)) return json({ error: 'Set the play area first. The app cuts it into squares.' }, 400);
      // The hunt opens after the countdown; the timer (if any) runs from then.
      const opens = now() + (b.countdown === 0 ? 0 : COUNTDOWN_MS); // countdown: 0 is for test scripts
      sets.push("status = 'live'", 'started_at = ?', 'ends_at = ?', 'revealed_at = NULL'); vals.push(opens, b.minutes ? opens + b.minutes * 60000 : game.autopilot ? opens + AUTOPILOT_MINUTES * 60000 : null);
    }
    if (b.action === 'end') { sets.push("status = 'ended'", 'ends_at = ?'); vals.push(Math.min(now(), game.ends_at || Infinity)); }
    if (b.action === 'reopen') { sets.push("status = 'live'", 'ends_at = NULL', 'revealed_at = NULL'); }
    if (b.action === 'setup') { sets.push("status = 'setup'", 'started_at = NULL', 'ends_at = NULL', 'revealed_at = NULL'); }
    if (b.action === 'reveal') {
      if (effectiveStatus(game) !== 'ended') return json({ error: 'End the game before revealing the results.' }, 400);
      sets.push('revealed_at = ?'); vals.push(now());
    }
    if (b.action === 'hide') { sets.push('revealed_at = NULL'); }
    // The TV plays its "How to play" demo when this changes; stop clears it.
    if (b.action === 'tutorial') { sets.push('tutorial_at = ?'); vals.push(now()); }
    if (b.action === 'tutorial_stop') { sets.push('tutorial_at = NULL'); }
    // TV settings (merged with what's saved) and one-off TV commands (replay / skip / close the results).
    if (b.tv && typeof b.tv === 'object') { sets.push('tv_settings = ?'); vals.push(JSON.stringify(tvSettings({ tv_settings: JSON.stringify({ ...tvSettings(game), ...b.tv }) }))); }
    if (b.tv_cmd !== undefined) {
      if (!TV_CMDS.includes(b.tv_cmd)) return json({ error: 'Bad TV command' }, 400);
      sets.push('tv_cmd = ?', 'tv_cmd_at = ?'); vals.push(b.tv_cmd, now());
    }
    if (b.action === 'reset') {
      // Play again with the same teams and photos: clear every photo sent and all trails, and remove
      // every player (their phones go back to the join screen).
      await env.DB.batch([
        env.DB.prepare('DELETE FROM finds WHERE game_id = ?').bind(game.id),
        env.DB.prepare('DELETE FROM pings WHERE game_id = ?').bind(game.id),
        env.DB.prepare('DELETE FROM players WHERE game_id = ?').bind(game.id),
        env.DB.prepare('DELETE FROM messages WHERE game_id = ?').bind(game.id),
        env.DB.prepare('DELETE FROM votes WHERE game_id = ?').bind(game.id),
        env.DB.prepare('DELETE FROM stars WHERE game_id = ?').bind(game.id),
        env.DB.prepare('DELETE FROM hints WHERE game_id = ?').bind(game.id),
        env.DB.prepare('DELETE FROM claims WHERE game_id = ?').bind(game.id),
      ]);
      sets.push("status = 'setup'", 'started_at = NULL', 'ends_at = NULL', 'revealed_at = NULL', 'announce_text = NULL', 'announce_at = NULL', 'teams_at = NULL', 'teams_ready = 0');
    }
    if (!sets.length) return json({ error: 'Nothing to change' }, 400);
    await env.DB.prepare(`UPDATE games SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, game.id).run();
    await bump(env, game.id);
    return json({ ok: true });
  }

  // A message to one team: pops up on that team's phones only.
  if (parts[0] === 'messages' && method === 'POST' && !parts[1]) {
    const b = await request.json().catch(() => ({}));
    const text = String(b.text || '').trim().slice(0, 200);
    if (!text) return json({ error: 'Type a message first.' }, 400);
    const team = await env.DB.prepare('SELECT id FROM teams WHERE id = ? AND game_id = ?').bind(b.team_id, game.id).first();
    if (!team) return json({ error: 'That team is gone.' }, 404);
    await env.DB.prepare('INSERT INTO messages (id, game_id, team_id, text, created_at) VALUES (?, ?, ?, ?, ?)').bind(id(), game.id, team.id, text, now()).run();
    await bump(env, game.id);
    return json({ ok: true });
  }
  if (parts[0] === 'messages' && method === 'DELETE' && parts[1]) {
    await env.DB.prepare('DELETE FROM messages WHERE id = ? AND game_id = ?').bind(parts[1], game.id).run();
    await bump(env, game.id);
    return json({ ok: true });
  }

  if (parts[0] === 'teams') {
    if (method === 'POST') {
      const { name, color } = await request.json();
      await env.DB.prepare('INSERT INTO teams (id, game_id, name, color) VALUES (?, ?, ?, ?)').bind(id(), game.id, String(name).slice(0, 30), color || '#6b7280').run();
    } else if (method === 'PATCH') {
      const { name, color } = await request.json();
      await env.DB.prepare('UPDATE teams SET name = COALESCE(?, name), color = COALESCE(?, color) WHERE id = ? AND game_id = ?').bind(name ?? null, color ?? null, parts[1], game.id).run();
    } else if (method === 'DELETE') {
      const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM players WHERE team_id = ? AND kicked_at IS NULL').bind(parts[1]).first();
      if (used.n) return json({ error: 'Move the players off this team first.' }, 400);
      await env.DB.prepare('DELETE FROM teams WHERE id = ? AND game_id = ?').bind(parts[1], game.id).run();
    }
    await bump(env, game.id);
    return json({ ok: true });
  }

  if (parts[0] === 'photos') {
    if (method === 'POST') {
      const have = (await env.DB.prepare('SELECT COUNT(*) AS n FROM photos WHERE game_id = ?').bind(game.id).first()).n;
      if (have >= MAX_PHOTOS && !who.owner) return json({ error: `A game holds up to ${MAX_PHOTOS} photos.` }, 400);
      const form = await request.formData();
      const imageKey = await putImage(env, form.get('image'), 'photo');
      const thumbKey = await putImage(env, form.get('thumb'), 'thumb');
      if (!imageKey || !thumbKey) return json({ error: 'Missing image' }, 400);
      const lat = form.get('lat') ? Number(form.get('lat')) : null;
      const lng = form.get('lng') ? Number(form.get('lng')) : null;
      const sort = await env.DB.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM photos WHERE game_id = ?').bind(game.id).first();
      const pid = id();
      await env.DB.prepare(
        'INSERT INTO photos (id, game_id, title, difficulty, points, lat, lng, radius_m, image_key, thumb_key, sort) VALUES (?, ?, ?, 1, 1, ?, ?, 40, ?, ?, ?)'
      ).bind(pid, game.id, form.get('title') || null, lat, lng, imageKey, thumbKey, sort.n).run();
      await bump(env, game.id);
      return json({ ok: true, id: pid });
    }
    if (method === 'PATCH' && !parts[1]) {
      // Change the radius for every photo at once (or only one difficulty).
      const b = await request.json();
      const r = Math.round(Number(b.radius_m));
      if (!Number.isFinite(r) || r < 5 || r > 500) return json({ error: 'Pick a radius between 5 and 500 meters.' }, 400);
      const d = b.difficulty ? Number(b.difficulty) : null;
      if (d !== null && ![1, 2, 3].includes(d)) return json({ error: 'Bad difficulty' }, 400);
      const res = await env.DB.prepare(`UPDATE photos SET radius_m = ? WHERE game_id = ?${d ? ' AND difficulty = ?' : ''}`).bind(...[r, game.id, ...(d ? [d] : [])]).run();
      const ids = (await env.DB.prepare(`SELECT id FROM photos WHERE game_id = ?${d ? ' AND difficulty = ?' : ''}`).bind(...[game.id, ...(d ? [d] : [])]).all()).results.map((x) => x.id);
      const rechecked = await recheck(env, game.id, ids);
      await bump(env, game.id);
      return json({ ok: true, photos: res.meta.changes, rechecked });
    }
    if (method === 'PATCH') {
      const b = await request.json();
      const sets = [], vals = [];
      const int = (v, lo, hi) => { if (v === '' || v === null) return null; const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
      const clean = {
        title: (v) => String(v ?? '').trim().slice(0, 80) || null,
        hint: (v) => String(v ?? '').trim().slice(0, 200) || null,
        difficulty: (v) => int(v, 1, 3),
        points: (v) => int(v, 0, 100),
        radius_m: (v) => int(v, 5, 500),
        lat: (v) => (v === null ? null : Number.isFinite(Number(v)) ? Number(v) : undefined),
        lng: (v) => (v === null ? null : Number.isFinite(Number(v)) ? Number(v) : undefined),
      };
      for (const f of Object.keys(clean)) {
        if (b[f] === undefined) continue;
        const v = clean[f](b[f]);
        if (v === undefined || (v === null && ['difficulty', 'points', 'radius_m'].includes(f))) return json({ error: `That ${f.replace('_m', '')} value doesn't look right.` }, 400);
        sets.push(`${f} = ?`); vals.push(v);
      }
      if (b.difficulty !== undefined && b.points === undefined) { sets.push('points = ?'); vals.push(POINTS[b.difficulty] || 1); }
      if (!sets.length) return json({ error: 'Nothing to change' }, 400);
      await env.DB.prepare(`UPDATE photos SET ${sets.join(', ')} WHERE id = ? AND game_id = ?`).bind(...vals, parts[1], game.id).run();
      // A new radius or a moved pin changes which answers are close enough.
      const rechecked = (b.radius_m !== undefined || b.lat !== undefined || b.lng !== undefined) ? await recheck(env, game.id, [parts[1]]) : 0;
      await bump(env, game.id);
      return json({ ok: true, rechecked });
    }
    if (method === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM finds WHERE photo_id = ? AND game_id = ?').bind(parts[1], game.id),
        env.DB.prepare('DELETE FROM photos WHERE id = ? AND game_id = ?').bind(parts[1], game.id),
      ]);
      await bump(env, game.id);
      return json({ ok: true });
    }
  }

  if (parts[0] === 'finds') {
    if (method === 'POST' && !parts[1]) {
      // Manual fix: give a team a find.
      const { photo_id, team_id } = await request.json();
      // If the team already answered this photo, approve that answer; otherwise add an approved one.
      const upd = await env.DB.prepare("UPDATE finds SET status = 'approved', judged_at = ? WHERE team_id = ? AND photo_id = ? AND game_id = ? AND status IN ('pending','far','rejected')")
        .bind(now(), team_id, photo_id, game.id).run();
      if (!upd.meta.changes) {
        await env.DB.prepare(
          `INSERT INTO finds (id, game_id, photo_id, team_id, status, created_at, judged_at) SELECT ?, ?, ?, ?, 'approved', ?, ?
           WHERE NOT EXISTS (SELECT 1 FROM finds WHERE team_id = ? AND photo_id = ? AND status != 'replaced')`
        ).bind(id(), game.id, photo_id, team_id, now(), now(), team_id, photo_id).run();
      }
    } else if (method === 'PATCH') {
      const { status } = await request.json();
      if (status === 'reset') {
        // Undo the judge: back to what the GPS said when the photo was taken.
        const f = await env.DB.prepare('SELECT f.distance_m, f.accuracy_m, p.radius_m FROM finds f JOIN photos p ON p.id = f.photo_id WHERE f.id = ? AND f.game_id = ?').bind(parts[1], game.id).first();
        if (!f) return json({ error: 'That photo is gone.' }, 404);
        if (f.distance_m == null) return json({ error: 'The judge added this one by hand. Remove it instead.' }, 400);
        const auto = gpsVerdict(f.distance_m, f.radius_m, f.accuracy_m);
        await env.DB.prepare("UPDATE finds SET status = ?, judged_at = NULL WHERE id = ? AND game_id = ? AND status != 'replaced'").bind(auto, parts[1], game.id).run();
      } else {
        if (!['approved', 'rejected'].includes(status)) return json({ error: 'Bad status' }, 400);
        await env.DB.prepare("UPDATE finds SET status = ?, judged_at = ? WHERE id = ? AND game_id = ? AND status != 'replaced'").bind(status, now(), parts[1], game.id).run();
      }
    } else if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM finds WHERE id = ? AND game_id = ?').bind(parts[1], game.id).run();
    }
    await bump(env, game.id);
    return json({ ok: true });
  }

  // Remove a player. Their phone goes back to the join screen; photos they sent stay with their team.
  if (parts[0] === 'players' && method === 'DELETE') {
    await env.DB.batch([
      env.DB.prepare('UPDATE players SET kicked_at = ? WHERE id = ? AND game_id = ?').bind(now(), parts[1], game.id),
      env.DB.prepare('DELETE FROM pings WHERE player_id = ?').bind(parts[1]),
    ]);
    await bump(env, game.id);
    return json({ ok: true });
  }

  if (parts[0] === 'players' && method === 'PATCH') {
    const { team_id, adult } = await request.json();
    if (team_id !== undefined) await env.DB.prepare('UPDATE players SET team_id = ? WHERE id = ? AND game_id = ?').bind(team_id, parts[1], game.id).run();
    if (adult !== undefined) await env.DB.prepare('UPDATE players SET adult = ? WHERE id = ? AND game_id = ?').bind(adult ? 1 : 0, parts[1], game.id).run();
    await bump(env, game.id);
    return json({ ok: true });
  }

  if (path === '/export' && method === 'GET') {
    const rows = await env.DB.prepare(`SELECT f.created_at, t.name AS team, p.name AS player, ph.title, ph.points, f.status, f.distance_m
      FROM finds f LEFT JOIN teams t ON t.id = f.team_id LEFT JOIN players p ON p.id = f.player_id JOIN photos ph ON ph.id = f.photo_id
      WHERE f.game_id = ? ORDER BY f.created_at`).bind(game.id).all();
    // Quote every cell; prefix formula-like values so spreadsheets don't run them.
    const esc = (v) => { let t = String(v ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
    const csv = ['time,team,player,photo,points,status,distance_m',
      ...rows.results.map((r) => [new Date(r.created_at).toISOString(), r.team, r.player, r.title, r.points, r.status, r.distance_m].map(esc).join(','))].join('\n');
    return new Response(csv, { headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="photo-hunt-results.csv"' } });
  }

  return json({ error: 'Not found' }, 404);
}

// ---------- photo sets ----------
// Saved hunt content (photos, play area, home base) the host can load into a game, e.g. one set per round.
// The game remembers which set it's using (games.set_id). Switching sets (Load, or Start a new set) saves
// the game's photos back into that set first, so nothing is lost.
// Sets copy only the image keys, so a picture in KV may be shared by games and sets: never delete it here.
const SET_COLS = 'title, difficulty, points, lat, lng, radius_m, hint, image_key, thumb_key, sort';

async function photoSets(request, env, parts, method, who, game) {
  const sid = parts[1] ? decodeURIComponent(parts[1]) : null;
  const body = method === 'GET' || method === 'DELETE' ? {} : await request.json().catch(() => ({}));
  const clean = (v) => String(v ?? '').trim().slice(0, 60);
  const cleanName = clean(body.name);
  const nameTaken = async (name, exceptId) => env.DB.prepare('SELECT 1 FROM photo_sets WHERE lower(name) = lower(?) AND id != ? AND host_id = ?').bind(name, exceptId || '', who.hostId).first();

  if (method === 'GET' && !sid) {
    const rows = (await env.DB.prepare(`SELECT s.id, s.name, s.created_at, s.updated_at,
        (SELECT COUNT(*) FROM photo_set_items i WHERE i.set_id = s.id) AS photos,
        s.boundary_geojson IS NOT NULL AS has_area, s.home_lat IS NOT NULL AS has_home, s.home_label
      FROM photo_sets s WHERE s.host_id = ? ORDER BY lower(s.name), s.created_at`).bind(who.hostId).all()).results;
    const current = game?.set_id && rows.some((r) => r.id === game.set_id) ? game.set_id : null;
    return json({ sets: rows, current });
  }

  const set = sid && sid !== 'fresh' ? await env.DB.prepare('SELECT * FROM photo_sets WHERE id = ? AND host_id = ?').bind(sid, who.hostId).first() : null;
  if (sid && sid !== 'fresh' && !set) return json({ error: 'That photo set is gone. Refresh the page.' }, 404);

  if (method === 'PATCH' && set && !parts[2]) {
    if (!cleanName) return json({ error: 'Give the set a name.' }, 400);
    if (await nameTaken(cleanName, set.id)) return json({ error: `There's already a set called "${cleanName}".` }, 400);
    await env.DB.prepare('UPDATE photo_sets SET name = ? WHERE id = ?').bind(cleanName, set.id).run();
    return json({ ok: true });
  }

  if (method === 'DELETE' && set && !parts[2]) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM photo_set_items WHERE set_id = ?').bind(set.id),
      env.DB.prepare('DELETE FROM photo_sets WHERE id = ?').bind(set.id),
      env.DB.prepare('UPDATE games SET set_id = NULL WHERE set_id = ?').bind(set.id),
    ]);
    return json({ ok: true });
  }

  // Everything below needs the current game.
  if (!game) return json({ error: 'Create a game first.' }, 400);
  const count = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM photos WHERE game_id = ?').bind(game.id).first()).n;
  // Statements that make set `setId` hold exactly what's in the game now (photos, play area, home base).
  const saveInto = (setId) => [
    env.DB.prepare('DELETE FROM photo_set_items WHERE set_id = ?').bind(setId),
    env.DB.prepare(`INSERT INTO photo_set_items (id, set_id, ${SET_COLS})
      SELECT lower(hex(randomblob(8))), ?, ${SET_COLS} FROM photos WHERE game_id = ?`).bind(setId, game.id),
    env.DB.prepare('UPDATE photo_sets SET boundary_geojson = ?, home_lat = ?, home_lng = ?, home_label = ?, updated_at = ? WHERE id = ?')
      .bind(game.boundary_geojson ?? null, game.home_lat ?? null, game.home_lng ?? null, game.home_label ?? null, now(), setId),
  ];
  const newSet = (setId, name) => env.DB.prepare('INSERT INTO photo_sets (id, name, host_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(setId, name, who.hostId, now(), now());
  // The set the game is using now, if it still exists.
  const current = game.set_id ? await env.DB.prepare('SELECT id, name FROM photo_sets WHERE id = ?').bind(game.set_id).first() : null;

  // Save the game's photos, play area and home base as a new set (the game now uses it).
  if (method === 'POST' && !sid) {
    if (!cleanName) return json({ error: 'Give the set a name.' }, 400);
    if (await nameTaken(cleanName)) return json({ error: `There's already a set called "${cleanName}". Use Save on it to save over it.` }, 400);
    const n = await count();
    if (!n) return json({ error: 'This game has no photos yet, so there is nothing to save.' }, 400);
    const newId = id();
    await env.DB.batch([newSet(newId, cleanName), ...saveInto(newId), env.DB.prepare('UPDATE games SET set_id = ? WHERE id = ?').bind(newId, game.id)]);
    return json({ ok: true, id: newId, photos: n });
  }

  // Save over a set with what's in the game now (the game now uses it).
  if (method === 'PUT' && set && !parts[2]) {
    const n = await count();
    if (!n) return json({ error: 'This game has no photos, so the set was left as it was.' }, 400);
    await env.DB.batch([...saveInto(set.id), env.DB.prepare('UPDATE games SET set_id = ? WHERE id = ?').bind(set.id, game.id)]);
    return json({ ok: true, photos: n });
  }

  // Switching sets only before the game starts: photos sent point at the game's photos.
  const notSetup = () => json({ error: 'You can only switch photo sets before the game starts. Reset the game on the Live tab first.' }, 400);

  // Start a new, empty set called `name`. The photos here are saved first: into the set the game is using,
  // or, if it isn't using one, into a new set called `old_name`. Play area and home base stay.
  if (method === 'POST' && sid === 'fresh') {
    if (effectiveStatus(game) !== 'setup') return notSetup();
    if (!cleanName) return json({ error: 'Give the new set a name.' }, 400);
    if (await nameTaken(cleanName)) return json({ error: `There's already a set called "${cleanName}". Pick another name, or Load that set.` }, 400);
    const n = await count();
    const stmts = [];
    let savedTo = null;
    if (n && current) { stmts.push(...saveInto(current.id)); savedTo = current.name; }
    else if (n) {
      const oldName = clean(body.old_name);
      if (!oldName) return json({ error: 'Name the photos here first, so they can be saved.', need_old_name: true }, 400);
      if (oldName.toLowerCase() === cleanName.toLowerCase()) return json({ error: 'Give the old photos and the new set different names.' }, 400);
      if (await nameTaken(oldName)) return json({ error: `There's already a set called "${oldName}". Pick another name for the photos here.` }, 400);
      const oldId = id();
      stmts.push(newSet(oldId, oldName), ...saveInto(oldId)); savedTo = oldName;
    }
    const newId = id();
    stmts.push(
      env.DB.prepare('DELETE FROM finds WHERE game_id = ?').bind(game.id),
      env.DB.prepare('DELETE FROM photos WHERE game_id = ?').bind(game.id),
      newSet(newId, cleanName),
      env.DB.prepare('UPDATE photo_sets SET boundary_geojson = ?, home_lat = ?, home_lng = ?, home_label = ? WHERE id = ?')
        .bind(game.boundary_geojson ?? null, game.home_lat ?? null, game.home_lng ?? null, game.home_label ?? null, newId),
      env.DB.prepare('UPDATE games SET set_id = ? WHERE id = ?').bind(newId, game.id),
    );
    await env.DB.batch(stmts);
    await bump(env, game.id);
    return json({ ok: true, id: newId, saved: n, saved_to: savedTo });
  }

  // Load a set: save the game's photos into the set it's using (if any), then replace the game's photos,
  // play area and home base with the chosen set's. Photos already sent point at the old photos, so they go too.
  if (method === 'POST' && set && parts[2] === 'load') {
    if (effectiveStatus(game) !== 'setup') return notSetup();
    const n = await count();
    const autosave = n && current && current.id !== set.id;
    await env.DB.batch([
      ...(autosave ? saveInto(current.id) : []),
      env.DB.prepare('DELETE FROM finds WHERE game_id = ?').bind(game.id),
      env.DB.prepare('DELETE FROM photos WHERE game_id = ?').bind(game.id),
      env.DB.prepare(`INSERT INTO photos (id, game_id, ${SET_COLS})
        SELECT lower(hex(randomblob(8))), ?, ${SET_COLS} FROM photo_set_items WHERE set_id = ? ORDER BY sort, rowid`).bind(game.id, set.id),
      env.DB.prepare('UPDATE games SET boundary_geojson = COALESCE(?, boundary_geojson), home_lat = ?, home_lng = ?, home_label = ?, set_id = ? WHERE id = ?')
        .bind(set.boundary_geojson ?? null, set.home_lat ?? null, set.home_lng ?? null, set.home_label ?? null, set.id, game.id),
    ]);
    await bump(env, game.id);
    return json({ ok: true, photos: await count(), saved_to: autosave ? current.name : null });
  }

  return json({ error: 'Not found' }, 404);
}
