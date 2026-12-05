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
      <a class="btn btn-big" href="/">Join a game with a code</a>`);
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
  ];
  const PACKS = [['friends', 'Friends'], ['family', 'Family'], ['icebreaker', 'Ice breaker'], ['teamday', 'Team day'], ['holiday', 'Holiday gathering'], ['date', 'Just two of you']];
  function newGame() {
    page(`
      <h1 class="home-title">New game</h1>
      <form id="ngForm" class="stack">
        <div><label for="ngName">Name</label><input id="ngName" value="Our game" maxlength="60" required></div>
        <fieldset class="pick"><legend>Which game?</legend>${GAMES.map(([k, n, d], i) => `
          <label class="card pick-row"><input type="radio" name="kind" value="${k}" ${i ? '' : 'checked'}><span><b>${n}</b><br><span class="small muted">${d}</span></span></label>`).join('')}</fieldset>
        <div id="packRow"><label for="ngPack">Start with a pack of prompts</label><select id="ngPack">${PACKS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div>
        <button class="btn-primary btn-big">Make the game</button>
        <button type="button" class="btn-big" id="ngBack">Back</button>
        <p class="error" id="ngErr" role="alert"></p>
      </form>`);
    const kind = () => document.querySelector('[name=kind]:checked').value;
    document.querySelectorAll('[name=kind]').forEach((r) => r.onchange = () => { $('#packRow').hidden = kind() !== 'snap'; });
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
          <span class="grow"><b>${esc(g.name)}</b><br><span class="small muted">${g.kind === 'snap' ? 'Snap Judgment' : 'Déjà View'} · ${STATUS[g.status] || g.status} · ${g.players} player${g.players === 1 ? '' : 's'}</span></span>
          <span aria-hidden="true">›</span>
        </a>`).join('')}</div>` : '<p class="muted">No games yet.</p>'}
      <div class="card stack">
        ${H.d.email
          ? `<p>Signed in as <b>${esc(H.d.email)}</b>.</p><button class="btn-small" id="outBtn">Sign out</button>`
          : `<h2>Keep your games</h2><p class="small">Right now your games are saved only in this browser. Add your email to get back to them from any device.</p>${emailForm('Email me a link')}`}
      </div>`);
    $('#newBtn').onclick = newGame;
    wireEmail();
    if ($('#outBtn')) $('#outBtn').onclick = async () => { try { await call('/admin/logout', 'POST'); } catch { /* signed out either way */ } setToken(null); welcome(); };
  }

  const link = new URLSearchParams(location.hash.slice(1)).get('signin');
  if (link) useLink(link); else if (H.token) home(); else welcome();
})();
