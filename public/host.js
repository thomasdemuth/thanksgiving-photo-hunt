// "My games": where a host starts a game and comes back to the ones they've made.
// A browser gets a host account the first time it makes a game; adding an email keeps the games
// if the browser is cleared and brings them to other devices.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const H = { token: localStorage.getItem('hostToken'), d: null };
  const STATUS = { setup: 'Not started', starting: 'Starting', live: 'Playing now', ended: 'Finished' };

  async function call(path, method = 'GET', body) {
    const res = await fetch('/api' + path, {
      method,
      headers: { ...(H.token ? { 'x-admin': H.token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status });
    return data;
  }
  const setToken = (t) => { H.token = t; if (t) localStorage.setItem('hostToken', t); else localStorage.removeItem('hostToken'); };
  const page = (inner) => { $('#app').innerHTML = `<main class="home-wrap stack">${inner}</main>`; };

  // ---------- signed out ----------
  function welcome(note) {
    page(`
      <h1 class="home-title">Start a game</h1>
      <p>Make a game, share its code, and play. Nothing to install, and no account needed to begin.</p>
      ${note ? `<p class="note">${esc(note)}</p>` : ''}
      <button class="btn-primary btn-big" id="newBtn">Make a new game</button>
      <div class="card stack">
        <h2>Made games before?</h2>
        ${emailForm('Email me a sign-in link')}
      </div>
      <a class="btn btn-big" href="/">Back to the front page</a>`);
    $('#newBtn').onclick = newGame;
    wireEmail();
  }

  // ---------- email sign-in ----------
  const emailForm = (label) => `
    <form id="emailForm" class="stack"><label for="email">Your email</label>
      <input id="email" type="email" autocomplete="email" inputmode="email" required>
      <button class="btn-big">${label}</button><p class="small muted" id="emailMsg" role="status"></p></form>`;
  function wireEmail() {
    const f = $('#emailForm'); if (!f) return;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = f.querySelector('button'); btn.disabled = true;
      try {
        const r = await call('/auth/email', 'POST', { email: $('#email').value });
        // On a test server there's no email: the link comes straight back.
        $('#emailMsg').innerHTML = r.link ? `Test server: <a href="${esc(r.link)}">open the sign-in link</a>` : 'Sent. Open the link in the email on this device. It works for 20 minutes.';
      } catch (err) { $('#emailMsg').textContent = err.message; }
      btn.disabled = false;
    };
  }
  async function useLink(token) {
    history.replaceState(null, '', location.pathname); // drop the token from the address bar
    page('<p>Signing you in…</p>');
    try { setToken((await call('/auth/verify', 'POST', { token })).token); await home(); }
    catch (err) { H.token ? home(err.message) : welcome(err.message); }
  }

  // ---------- my games ----------
  const GAMES = [
    ['snap', 'Snap Judgment', 'A list of things to photograph. Works anywhere, no setup. Everyone votes on the pictures at the end.'],
    ['spot', 'Déjà View', 'You take photos around the neighborhood. Teams race to stand in the same spots.'],
    ['bingo', 'Bingo', 'A card of things to find and photograph. Works anywhere, no setup. Lines score extra.'],
    ['land', 'Land Grab', 'The play area is cut into squares. Do a photo task in a square to take it. Most squares wins.'],
    ['trail', 'Breadcrumbs', 'Your photos, one at a time. Find a spot and the next one appears. First team to the end wins.'],
  ];
  const BINGO_PACKS = [['city', 'City streets'], ['park', 'Park'], ['neighborhood', 'Neighborhood'], ['team', 'Team day']];
  const PACKS = [['friends', 'Friends'], ['family', 'Family'], ['icebreaker', 'Ice breaker'], ['teamday', 'Team day'], ['holiday', 'Holiday gathering'], ['date', 'Just two of you']];
  function newGame() {
    page(`
      <h1 class="home-title">New game</h1>
      <form id="ngForm" class="stack">
        <div><label for="ngName">Name</label><input id="ngName" value="Our game" maxlength="60" required></div>
        <fieldset class="pick"><legend>Which game?</legend>${GAMES.map(([k, n, d], i) => `
          <label class="card pick-row"><input type="radio" name="kind" value="${k}" ${i ? '' : 'checked'}><span><b>${n}</b><br><span class="small muted">${d}</span></span></label>`).join('')}</fieldset>
        <div id="packRow"><label for="ngPack" id="ngPackLabel">Start with a pack of prompts</label><select id="ngPack">${PACKS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div>
        <button class="btn-primary btn-big">Make the game</button>
        <button type="button" class="btn-big" id="ngBack">Back</button>
        <p class="error" id="ngErr" role="alert"></p>
      </form>`);
    const kind = () => document.querySelector('[name=kind]:checked').value;
    document.querySelectorAll('[name=kind]').forEach((r) => r.onchange = () => {
      const k = kind(), list = k === 'bingo' ? BINGO_PACKS : PACKS;
      $('#packRow').hidden = k !== 'snap' && k !== 'bingo' && k !== 'land';
      $('#ngPack').innerHTML = list.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
      $('#ngPackLabel').textContent = k === 'bingo' ? 'Where are you playing?' : 'Start with a pack of prompts';
    });
    $('#ngBack').onclick = () => (H.token ? home() : welcome());
    $('#ngForm').onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button'); btn.disabled = true;
      try {
        if (!H.token) setToken((await call('/auth/start', 'POST')).token);
        const g = await call('/admin/game', 'POST', { name: $('#ngName').value.trim() || 'Our game', kind: kind(), pack: $('#ngPack').value });
        location.href = `/${g.code}/host`;
      } catch (err) { $('#ngErr').textContent = err.message; btn.disabled = false; }
    };
  }

  // Free games hold 8 players. One person buys a pass and everyone else still joins free.
  const money = (cents) => '$' + (cents % 100 ? (cents / 100).toFixed(2) : cents / 100);
  const dayText = (t) => new Date(t).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  function passCard() {
    const d = H.d;
    if (d.owner) return '';
    if (d.pass) return `<div class="card stack"><h2>${d.pass.kind === 'year' ? 'Year pass' : 'Day pass'}</h2>
      <p class="small">Your games hold up to ${d.limits.pass} players until ${d.pass.kind === 'year' ? dayText(d.pass.until) : new Date(d.pass.until).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}.</p></div>`;
    return `<div class="card stack"><h2>Playing with more than ${d.limits.free}?</h2>
      <p class="small">Free games hold ${d.limits.free} players. A pass raises that to ${d.limits.pass}. You pay once and everyone else joins free.</p>
      ${d.sales ? `<div class="row"><button class="btn-big grow" data-buy="day">Day pass · ${money(d.prices.day)}</button><button class="btn-big grow" data-buy="year">Year pass · ${money(d.prices.year)}</button></div>
      <p class="small muted" id="buyMsg" role="status"></p>` : '<p class="small muted">Passes go on sale soon.</p>'}</div>`;
  }

  async function home(note) {
    try { H.d = await call('/admin/games'); }
    catch (err) { if (err.status === 401) { setToken(null); return welcome(); } return page(`<p class="note">${esc(err.message)}</p><button class="btn-big" onclick="location.reload()">Try again</button>`); }
    const games = H.d.games;
    page(`
      <h1 class="home-title">My games</h1>
      ${note ? `<p class="note">${esc(note)}</p>` : ''}
      <button class="btn-primary btn-big" id="newBtn">Make a new game</button>
      ${games.length ? `<div class="game-list">${games.map((g) => `
        <a class="card game-row" href="/${esc(g.code)}/host">
          <span class="game-code">${esc(g.code || '')}</span>
          <span class="grow"><b>${esc(g.name)}</b><br><span class="small muted">${{ snap: 'Snap Judgment', trail: 'Breadcrumbs', bingo: 'Bingo', land: 'Land Grab' }[g.kind] || 'Déjà View'} · ${STATUS[g.status] || g.status} · ${g.players} player${g.players === 1 ? '' : 's'}</span></span>
          <span aria-hidden="true">›</span>
        </a>`).join('')}</div>` : '<p class="muted">No games yet.</p>'}
      ${passCard()}
      <div class="card stack">
        ${H.d.email
          ? `<p>Signed in as <b>${esc(H.d.email)}</b>.</p><button class="btn-small" id="outBtn">Sign out</button>`
          : `<h2>Keep your games</h2><p class="small">Right now your games are saved only in this browser. Add your email to get back to them from any device.</p>${emailForm('Email me a link')}`}
      </div>`);
    $('#newBtn').onclick = newGame;
    wireEmail();
    document.querySelectorAll('[data-buy]').forEach((b) => b.onclick = async () => {
      b.disabled = true;
      try { location.href = (await call('/admin/checkout', 'POST', { kind: b.dataset.buy })).url; }
      catch (err) { $('#buyMsg').textContent = err.message; b.disabled = false; }
    });
    if ($('#outBtn')) $('#outBtn').onclick = async () => { try { await call('/admin/logout', 'POST'); } catch { /* signed out either way */ } setToken(null); welcome(); };
  }

  const link = new URLSearchParams(location.hash.slice(1)).get('signin');
  const paid = new URLSearchParams(location.search).has('paid');
  if (paid) history.replaceState(null, '', location.pathname);
  if (link) useLink(link); else if (H.token) home(paid ? 'Thanks. Your pass is on its way; refresh in a moment if you don\'t see it below.' : ''); else welcome();
})();
