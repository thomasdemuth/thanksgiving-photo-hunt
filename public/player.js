// Player app. Plain JS, no build step. Three views (Photos, Map, Scores) plus a photo detail.
(() => {
  const POLL_MS = 4000;   // quick check for news; the server answers "nothing new" cheaply
  const LOC_MS = 15000;   // how often to read the phone's location in the background
  const DIFF = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };
  // Base map: Esri Topographic (calm gray, street names, subway stations, house numbers up close).
  // If its tiles keep failing, switch to OpenStreetMap automatically.
  const TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}';
  const TILE_ATTR = '© <a href="https://www.esri.com/">Esri</a>, HERE, Garmin, USGS, OpenStreetMap';
  const BACKUP_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const BACKUP_ATTR = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  function addBaseMap(map) {
    const opts = { maxZoom: 20, maxNativeZoom: 19 };
    map.attributionControl.setPrefix(false); // keep the credit line short on phones
    const main = L.tileLayer(TILES, { ...opts, attribution: TILE_ATTR }).addTo(map);
    let errors = 0, loaded = 0;
    main.on('tileload', () => { loaded++; });
    main.on('tileerror', () => {
      if (++errors >= 6 && loaded < errors && map.hasLayer(main)) {
        map.removeLayer(main);
        L.tileLayer(BACKUP_TILES, { ...opts, attribution: BACKUP_ATTR }).addTo(map);
      }
    });
  }
  const ICON = {
    photos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/></svg>',
    scores: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>',
  };
  const $ = (sel) => document.querySelector(sel);
  const diffTag = (d) => `<span class="diff"><span class="bullet d${d}">${'EMH'[d - 1]}</span>${DIFF[d]}</span>`;
  const ptsText = (n) => `${n} pt${n === 1 ? '' : 's'}`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CODE = ((location.pathname.match(/^\/([bcdfghjkmnpqrstvwxz]{4})(?:\/|$)/i) || [])[1] || '').toUpperCase(); // this game's join code, from the address
  const HOME = CODE ? '/' + CODE : '';
  // Each game keeps its own sign-in and unsent photos on this phone; the display options are shared.
  const nk = (k) => (CODE && (k === 'token' || k === 'queue') ? CODE + ':' + k : k);
  const store = {
    get: (k, d = null) => { try { return JSON.parse(localStorage.getItem(nk(k))) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(nk(k), JSON.stringify(v)); return true; } catch { return false; } }, // false = storage full
    del: (k) => localStorage.removeItem(nk(k)),
  };

  const S = {
    token: store.get('token'),
    data: null, view: 'photos', detail: null,
    // Photo list options, remembered on this phone.
    filter: store.get('filter', 'todo'), diff: store.get('diff', 0), dense: store.get('dense', null),
    fix: null, locDenied: false, offset: 0, sig: '', map: null, layers: null, seen: null,
  };
  if (store.get('big')) document.body.classList.add('big');
  // Snap Judgment never uses location, so it never asks for it.
  const setKind = (k) => { if (k && k !== S.kind) { S.kind = k; store.set('kind', k); } document.body.classList.toggle('snap', noLoc()); };
  // Snap Judgment and Bingo are lists of things to photograph: no location, no map.
  const noLoc = () => S.kind === 'snap' || S.kind === 'bingo';
  setKind(store.get('kind', ''));

  // ---------- network ----------
  async function api(path, body, opts = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeout || 20000);
    try {
      const res = await fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...(S.token ? { 'x-player': S.token } : {}), ...(CODE ? { 'x-game': CODE } : {}) },
        body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 && data.error === 'not_joined') { resetPlayer(data.kicked ? 'kicked' : 'reset'); throw Object.assign(new Error('not_joined'), { handled: true }); }
      // 4xx = the server said no (don't retry). 5xx = treat like no signal and retry later.
      if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { server: res.status < 500, status: res.status });
      return data;
    } finally { clearTimeout(timer); }
  }

  function resetPlayer(why) {
    // Token no longer valid (removed by the host, game reset, or a new game): start fresh.
    try { sessionStorage.setItem('bye', why || 'reset'); } catch { /* private mode */ }
    store.del('token');
    store.del('queue'); // queued check-ins belong to the old game
    location.reload();
  }

  // ---------- location ----------
  function getFix(timeoutMs = 12000, goodEnough = 25) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('no_geo'));
      let best = null;
      const done = (err) => {
        navigator.geolocation.clearWatch(watch); clearTimeout(timer);
        if (best) resolve(best); else reject(err || new Error('timeout'));
      };
      const watch = navigator.geolocation.watchPosition((p) => {
        const fix = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy), at: Date.now() };
        if (!best || fix.acc <= best.acc) best = fix;
        gotFix(fix);
        if (fix.acc <= goodEnough) done();
      }, (err) => { if (err.code === 1) setLocDenied(true); done(err); },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: timeoutMs });
      const timer = setTimeout(() => done(), timeoutMs);
    });
  }

  const posFix = (p) => ({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy), at: Date.now() });

  function gotFix(fix) {
    const wasDenied = S.locDenied;
    S.fix = fix; S.locDenied = false; S.lowAcc = false;
    const gid = S.data?.game?.id;
    // Walked trail, only while the game is on. Skip fuzzy fixes so the line doesn't zigzag.
    if (gid && S.data.game.status === 'live' && fix.acc <= 50) {
      const trail = store.get(trailKey(), []);
      const last = trail[trail.length - 1];
      if (!last || dist(last[0], last[1], fix.lat, fix.lng) > 12) {
        trail.push([+fix.lat.toFixed(6), +fix.lng.toFixed(6)]); if (trail.length > 3000) trail.shift();
        store.set(trailKey(), trail);
        if (S.view === 'map') drawTrail();
      }
    }
    if (wasDenied) { renderAll(true); S.screenSig = ''; }
    if (S.view === 'map') updateMe();
  }

  function setLocDenied(on) {
    if (S.locDenied === on) return;
    S.locDenied = on;
    if (on) stopWatch();
    S.screenSig = ''; renderAll(true);
  }

  // What to show: 'ok', 'off' (blocked), or 'searching' (allowed, but no fresh location yet).
  function locStatus() {
    if (noLoc()) return 'ok';
    if (!navigator.geolocation || S.locDenied) return 'off';
    return S.fix && Date.now() - S.fix.at < 120000 ? 'ok' : 'searching';
  }

  // The browser's own answer, where it gives one: 'granted', 'denied' or 'prompt'. Also notices when the
  // player turns location back on in Settings, so the warning goes away by itself.
  async function watchPermission() {
    try {
      const st = await navigator.permissions.query({ name: 'geolocation' });
      S.perm = st.state;
      if (st.state === 'denied') setLocDenied(true);
      st.onchange = () => {
        S.perm = st.state;
        if (st.state === 'denied') setLocDenied(true);
        else { setLocDenied(false); startWatch(); locTick(); }
      };
    } catch { /* older phones: we find out from the location calls instead */ }
  }

  // Follow the phone the whole time the page is open (phones stop this when the screen locks, so it
  // restarts when the page comes back). locTick below tops it up and restarts it if it goes quiet.
  function startWatch() {
    if (noLoc() || S.watch != null || !navigator.geolocation || document.hidden || S.locDenied) return;
    S.watchAt = Date.now();
    S.watch = navigator.geolocation.watchPosition(
      (p) => gotFix(posFix(p)),
      (err) => { if (err.code === 1) setLocDenied(true); }, // 2 and 3 (no GPS yet / too slow): keep waiting
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  }
  function stopWatch() {
    if (S.watch == null) return;
    navigator.geolocation.clearWatch(S.watch); S.watch = null;
  }

  // One trail per round: a reset (or a new game) starts a fresh line.
  const trailKey = () => `trail-${S.data.game.id}-${S.data.game.started_at || 0}`;

  function dist(a, b, c, d) {
    const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r;
    return Math.sqrt(x * x + y * y) * 6371000;
  }
  function insideArea(lat, lng, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [yi, xi] = poly[i], [yj, xj] = poly[j];
      if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  // Meters from a point to the nearest edge of the play area.
  function edgeDist(lat, lng, poly) {
    const k = Math.cos(lat * Math.PI / 180) * 111320, m = 110540;
    let best = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const ax = (poly[j][1] - lng) * k, ay = (poly[j][0] - lat) * m, bx = (poly[i][1] - lng) * k, by = (poly[i][0] - lat) * m;
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
    return best;
  }
  // How far outside the play area this phone is (0 when inside, or when we can't tell).
  function outsideBy() {
    const b = S.data?.game.boundary, f = S.fix;
    if (!b || b.length < 3 || !f || Date.now() - f.at > 60000 || insideArea(f.lat, f.lng, b)) return 0;
    const d = edgeDist(f.lat, f.lng, b);
    return d > Math.max(30, Math.min(f.acc || 0, 80)) ? d : 0; // a little slack for GPS wobble near the line
  }
  const distText = (m) => m < 160 ? `${Math.round(m / 10) * 10} m` : `${(m / 1609).toFixed(m < 1609 ? 2 : 1)} mi`;
  const homeDist = () => { const h = S.data?.game.home, f = S.fix; return h && f && Date.now() - f.at < 180000 ? dist(f.lat, f.lng, h.lat, h.lng) : null; };
  const directionsUrl = (h) => isIOS ? `https://maps.apple.com/?daddr=${h.lat},${h.lng}&dirflg=w` : `https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}&travelmode=walking`;

  // Every 15 s: make sure we're following the phone, and ask directly if nothing has come in lately.
  function locTick() {
    if (noLoc() || document.hidden || !navigator.geolocation || !S.token || S.locBusy) return;
    if (S.locDenied && S.perm !== 'prompt' && S.perm !== 'granted') return; // blocked: wait for "Try again" or Settings
    startWatch();
    const age = S.fix ? Date.now() - S.fix.at : Infinity;
    if (age < 25000) return;
    // Quiet for over a minute and a half: the watch is probably stuck, so start it over.
    if (age > 90000 && S.watch != null && Date.now() - S.watchAt > 90000) { stopWatch(); startWatch(); }
    S.locBusy = true;
    navigator.geolocation.getCurrentPosition(
      (p) => { S.locBusy = false; gotFix(posFix(p)); },
      (err) => {
        S.locBusy = false;
        if (err.code === 1) setLocDenied(true);
        else S.lowAcc = !S.lowAcc; // no GPS between tall buildings: try the rougher wifi/cell location next time
      },
      { enableHighAccuracy: !S.lowAcc, maximumAge: 20000, timeout: 14000 });
  }

  // ---------- location help (blocked, or opened inside another app) ----------
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (!/Android/.test(navigator.userAgent) && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const inAppBrowser = /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|LinkedInApp|GSA\/|Twitter|; wv\)/i.test(navigator.userAgent);
  function locSteps() {
    if (inAppBrowser) return `<p><b>You opened this inside another app</b>, which can't share your location. Tap <b>⋯</b> or the share button and choose <b>Open in ${isIOS ? 'Safari' : 'Chrome'}</b>, or copy this address into ${isIOS ? 'Safari' : 'Chrome'}:</p>
      <p class="loc-url"><b>${esc(location.host)}</b></p>`;
    if (isIOS && /CriOS/.test(navigator.userAgent)) return `<ol class="loc-steps"><li>Open the <b>Settings</b> app → <b>Privacy &amp; Security</b> → <b>Location Services</b>. Make sure it's <b>on</b>.</li>
      <li>In Settings, scroll down to <b>Chrome</b> → <b>Location</b> → <b>While Using the App</b>.</li><li>Come back here and tap <b>Try again</b>.</li></ol>`;
    if (isIOS) return `<ol class="loc-steps"><li>Open the <b>Settings</b> app → <b>Privacy &amp; Security</b> → <b>Location Services</b>. Make sure it's <b>on</b>.</li>
      <li>On that same screen, scroll down to <b>Safari Websites</b> and pick <b>While Using the App</b>.</li>
      <li>Back in Safari, tap <b>aA</b> (or the ☰ icon) next to the web address → <b>Website Settings</b> → <b>Location</b> → <b>Allow</b>.</li>
      <li>Come back here and tap <b>Try again</b>.</li></ol>`;
    return `<ol class="loc-steps"><li>Swipe down from the top of the screen and make sure <b>Location</b> is <b>on</b>.</li>
      <li>Tap the icon to the left of the web address (⚙ or 🔒) → <b>Permissions</b> → <b>Location</b> → <b>Allow</b>.</li>
      <li>Come back here and tap <b>Try again</b>.</li></ol>`;
  }
  // Ask again from a button press (some phones only show the "Allow?" box after a tap).
  async function retryLocation(btn, onOk) {
    btn.disabled = true; btn.textContent = 'Checking…';
    try {
      await getFix(12000, 150);
      setLocDenied(false); startWatch(); onOk();
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Try again';
      const msg = btn.parentElement.querySelector('.loc-msg');
      if (msg) msg.textContent = e && e.code === 1 ? 'Still blocked. Follow the steps above, then try again.' : 'Location is allowed, but your phone couldn\'t find you yet. Step outside or wait a moment.';
      if (e && e.code !== 1) { setLocDenied(false); startWatch(); }
    }
  }
  function showLocHelp() {
    const st = locStatus();
    sheet(st === 'searching' && !inAppBrowser
      ? `<div class="emoji">📡</div><h2>Looking for your location…</h2><p class="muted">Location is allowed, but your phone hasn't found you yet. This is normal indoors or between tall buildings. Step outside for a moment.</p>
        <button class="btn-primary btn-big" id="locRetry">Try again</button><p class="loc-msg muted small"></p><button class="btn-big" data-close>Close</button>`
      : `<div class="emoji">📍</div><h2>Turn on location</h2><p class="muted">The game needs your location to check your photos and show your teammates where you are.</p>
        <div class="loc-help">${locSteps()}</div>
        <button class="btn-primary btn-big" id="locRetry">Try again</button><p class="loc-msg muted small"></p><button class="btn-big" data-close>Not now</button>`);
    $('#sheet').classList.add('tall');
    $('#locRetry').onclick = (ev) => retryLocation(ev.currentTarget, () => { $('#sheet')?.remove(); toast('#00933c', '<b>📍 Location is on.</b> You\'re all set!'); });
  }

  // ---------- join ----------
  function hero(title, sub, turkey) {
    return `<div class="join-title">${turkey ? '<div class="turkey"><img src="/logo-mark.svg" alt="Skedaddle" width="56" height="56"></div>' : ''}<h1>${esc(title)}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div>`;
  }

  async function showJoin() {
    const app = $('#app');
    let info;
    try { info = await api('/api/game'); } catch (e) {
      app.innerHTML = `<div class="screen stack">${hero('Skedaddle', '', true)}<p class="note">Can't reach the game. Check your signal.</p><button class="btn-primary btn-big" onclick="location.reload()">Try again</button></div>`;
      return;
    }
    if (info.game) setKind(info.game.kind);
    if (!info.game) {
      // No game at this address: ask for a code, or offer to start one.
      app.innerHTML = `<div class="screen stack">${hero('Join a game', CODE ? `There's no game with the code ${esc(CODE)}. Check it and try again.` : 'Type the 4-letter code on the screen or from your host.', true)}
        <form id="codeForm" class="stack"><input id="codeIn" class="code-in" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="4" placeholder="CODE" aria-label="Game code" required>
        <button class="btn-primary btn-big">Join</button></form>
        <a class="btn btn-big" href="/host">Start your own game</a></div>`;
      $('#codeForm').onsubmit = (e) => { e.preventDefault(); const c = $('#codeIn').value.toUpperCase().replace(/[^A-Z]/g, ''); if (c.length === 4) location.href = '/' + c; };
      return;
    }
    // Explain why this phone is back on the join screen.
    let bye = null; try { bye = sessionStorage.getItem('bye'); sessionStorage.removeItem('bye'); } catch { /* ignore */ }
    const byeNote = bye === 'kicked' ? '<p class="note">The host removed you from the game. You can join again below.</p>'
      : bye ? '<p class="note">The host reset the game. Join again to play.</p>' : '';
    app.innerHTML = `
      <div class="screen stack">
        ${byeNote}
        ${hero(info.game.name, 'Find the spots in the photos and snap a picture there.', true)}
        <form id="nameForm" class="join-form">
          <label for="name">Your first name</label>
          <input id="name" autocomplete="given-name" autocapitalize="words" maxlength="30" required placeholder="e.g. Mike">
          <button class="btn-primary btn-big">Next</button>
          <p id="joinErr" class="error"></p>
        </form>
        <button class="btn-big join-how" id="joinHow">How to play</button>
      </div>`;
    $('#joinHow').onclick = () => showHowTo();
    $('#nameForm').onsubmit = async (ev) => {
      ev.preventDefault();
      const name = $('#name').value.trim();
      if (!name) return;
      // Typing "admin" (any case or spacing) opens the admin sign-in instead of joining.
      if (/^(admin|administrator)$/.test(name.toLowerCase().replace(/[^a-z]/g, ''))) { location.href = CODE ? HOME + '/host' : '/admin'; return; }
      try {
        const { matches } = await api('/api/lookup', { name });
        if (matches.length) askIsThisYou(name, matches, info); else if (info.game.random_teams) finishJoin({ name }); else pickTeam(name, info);
      } catch (e) { $('#joinErr').textContent = e.message; }
    };
  }

  function askIsThisYou(name, matches, info) {
    $('#app').innerHTML = `
      <div class="screen stack">
        ${hero('Welcome back?')}
        ${matches.map((m) => `<button class="team-btn" style="background:${esc(m.color)}" data-id="${esc(m.id)}"><span>Yes, I'm ${esc(m.name)}</span><small>${m.team ? `${esc(m.team)} team` : 'Already joined'}</small></button>`).join('')}
        <button class="btn-big" id="newMe">No, I'm someone new</button>
      </div>`;
    document.querySelectorAll('[data-id]').forEach((b) => b.onclick = () => finishJoin({ player_id: b.dataset.id }));
    $('#newMe').onclick = () => info.game.random_teams ? finishJoin({ name }) : pickTeam(name, info);
  }

  function pickTeam(name, info) {
    $('#app').innerHTML = `
      <div class="screen stack">
        ${hero(`Hi ${name}!`, 'Pick your team.')}
        ${info.teams.map((t) => `
          <button class="team-btn" style="background:${esc(t.color)}" data-team="${esc(t.id)}">
            <span>${esc(t.name)}</span>
            <small>${t.members?.length ? esc(t.members.join(', ')) : 'No one yet'}</small>
          </button>`).join('')}
        <button class="btn-ghost btn-small" id="back">← Back</button>
        <p id="joinErr" class="error"></p>
      </div>`;
    document.querySelectorAll('[data-team]').forEach((b) => b.onclick = () => finishJoin({ name, team_id: b.dataset.team }));
    $('#back').onclick = showJoin;
  }

  async function finishJoin(body) {
    if (S.joining) return;
    S.joining = true;
    document.querySelectorAll('.team-btn, #newMe').forEach((b) => { b.disabled = true; });
    try {
      const r = await api('/api/join', body);
      S.token = r.token; store.set('token', r.token);
      let perm = null;
      try { perm = (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { /* not supported */ }
      if (noLoc()) startGame();
      else if (inAppBrowser || perm === 'denied' || !navigator.geolocation) showLocBlocked();
      else if (perm === 'granted') startGame();
      else showLocationAsk();
    } catch (e) {
      const el = $('#joinErr'); if (el) el.textContent = e.message; else alert(e.message);
      document.querySelectorAll('.team-btn, #newMe').forEach((b) => { b.disabled = false; });
    } finally { S.joining = false; }
  }

  function showLocationAsk() {
    $('#app').innerHTML = `
      <div class="screen stack">
        ${hero('One more step', 'The game uses your location when you send a picture, and shows your teammates where you are. Your phone will ask. <b>Tap "Allow".</b>')}
        <div class="allow-mock">
          <b>Allow "${esc(location.host)}" to use your current location?</b>
          <div class="btns"><span>Don't Allow</span><span>Allow</span></div>
        </div>
        <button class="btn-primary btn-big" id="askLoc">OK, ask me</button>
      </div>`;
    $('#askLoc').onclick = () => {
      $('#askLoc').disabled = true; $('#askLoc').textContent = 'Waiting…';
      getFix(15000, 150).then(startGame, (e) => {
        if (e && (e.code === 1 || e.message === 'no_geo')) showLocBlocked(); else startGame(); // timeout: keep trying in the game
      });
    };
  }

  // The phone said no without asking (location switched off, or blocked earlier), or the player tapped "Don't Allow".
  function showLocBlocked() {
    $('#app').innerHTML = `
      <div class="screen stack">
        ${hero('Location is blocked', 'Your phone didn\'t let the game see your location. Here\'s how to turn it on:')}
        <div class="card loc-help">${locSteps()}</div>
        <button class="btn-primary btn-big" id="locRetry">Try again</button>
        <p class="loc-msg muted small"></p>
        <button class="btn-ghost btn-small" id="locSkip">Skip for now (you can't send photos without it)</button>
      </div>`;
    $('#locRetry').onclick = (ev) => retryLocation(ev.currentTarget, startGame);
    $('#locSkip').onclick = startGame;
  }

  // ---------- main ----------
  function startGame() {
    $('#app').innerHTML = `
      <header class="sign" id="top"></header>
      <main class="with-tabs">
        <div class="screen" id="vPhotos"></div>
        <div class="screen hidden" id="vMap">
          <div id="mapNote"></div>
          <div class="map-wrap">
            <div id="map"></div>
            <div class="map-key" id="mapKey"></div>
            <div class="map-buttons"><button id="homeBtn" class="hidden" aria-label="Home base">🏠</button><button id="fitArea">Whole area</button><button class="btn-primary" id="centerMe">Show me</button></div>
          </div>
        </div>
        <div class="screen hidden" id="vScores"></div>
        <div class="screen hidden detail" id="vDetail"></div>
      </main>
      <nav class="tabs">
        ${['photos', 'map', 'scores'].map((v) => `<button data-view="${v}">${ICON[v]}${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}
      </nav>
      <input type="file" accept="image/*" capture="environment" id="cam" class="hidden">
      <div class="toasts" id="toasts" aria-live="polite"></div>`;
    document.querySelectorAll('[data-view]').forEach((b) => b.onclick = () => go(b.dataset.view));
    $('#fitArea').onclick = () => fitArea();
    $('#homeBtn').onclick = () => { const h = S.data?.game.home; if (h && S.map) S.map.flyTo([h.lat, h.lng], 17, { duration: 0.6 }); };
    $('#centerMe').onclick = () => { if (S.fix && S.map) S.map.flyTo([S.fix.lat, S.fix.lng], 17, { duration: 0.6 }); else locTick(); };
    $('#cam').onchange = onPhotoTaken;
    go('photos');
    poll();
    S.locSince = Date.now();
    watchPermission(); startWatch(); locTick();
    // Check every 4 s, or every 1.5 s in the lobby so everyone's countdown starts together.
    setInterval(() => { if (Date.now() - (S.lastPoll || 0) >= (phase() === 'lobby' ? 2500 : POLL_MS)) poll(); }, 500);
    setInterval(locTick, LOC_MS);
    setInterval(() => { renderClock(); renderScreen(); renderLocBar(); landTick(); }, 250);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { stopWatch(); return; }
      poll(); startWatch(); locTick();
    });
    window.addEventListener('online', flushQueue);
    window.addEventListener('popstate', () => { if (S.detail) closeDetail(true); });
  }

  function go(view) {
    if (S.detail) { S.detail = null; history.back(); } // drop the photo's history entry
    S.view = view;
    document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    $('#vPhotos').classList.toggle('hidden', view !== 'photos');
    $('#vMap').classList.toggle('hidden', view !== 'map');
    $('#vScores').classList.toggle('hidden', view !== 'scores');
    $('#vDetail').classList.add('hidden');
    if (view === 'map') openMap();
    renderAll(true);
    window.scrollTo(0, 0);
  }

  async function poll(force) {
    if (!S.token) return;
    if (S.polling) { S.pollAgain = true; return; } // e.g. right after sending a photo: check again when this one finishes
    if (document.hidden && S.data && force !== true) return; // phone locked or app in the background
    S.polling = true;
    S.lastPoll = Date.now();
    try {
      const body = S.fix && Date.now() - S.fix.at < 180000 ? { lat: S.fix.lat, lng: S.fix.lng, acc: S.fix.acc } : {};
      body.loc = locStatus();
      if (S.data && S.v) body.v = S.v; // "I already have this version"
      const d = await api('/api/poll', body, { timeout: 12000 });
      S.offset = d.now - Date.now();
      const wasOffline = S.offline;
      S.offline = false;
      if (d.same && S.data) {
        // Nothing changed: just move teammates' dots.
        S.data.mates = d.mates;
        if (S.view === 'map') updateMates();
        renderScreen();
        if (wasOffline) renderTop();
      } else {
        S.data = d; S.v = d.v; setKind(d.game.kind);
        announce(d); hostMessage(d); teamReveal(d);
        renderAll();
      }
      flushQueue();
    } catch (e) {
      if (!e.handled) {
        S.offline = true; renderTop(); renderScreen();
        if (!S.data) $('#vPhotos').innerHTML = '<div class="empty">Can\'t reach the game right now. Check your signal. Trying again…</div>';
      }
    } finally {
      S.polling = false;
      if (S.pollAgain) { S.pollAgain = false; poll(); }
    }
  }

  // "Red team found something!" pop-ups. Other teams stay anonymous; teammates show what they sent.
  function announce(d) {
    const evs = d.events || [];
    if (!S.seen) { S.seen = new Set(evs.map((e) => e.id)); return; } // don't replay old news on open
    const fresh = evs.filter((e) => !S.seen.has(e.id));
    fresh.forEach((e) => S.seen.add(e.id));
    const msgs = [];
    for (const e of fresh) {
      const t = d.teams.find((x) => x.id === e.team_id);
      if (!t) continue;
      if (e.team_id === d.me.team_id) {
        const f = d.finds.find((x) => x.id === e.id);
        if (f && !f.by_me) msgs.push([t.color, `<b>${esc(f.player_name || 'Your team')}</b> sent #${numOf(f.photo_id)}`]);
      } else msgs.push([t.color, `<b>${esc(t.name)} team</b> found something!`]);
    }
    if (msgs.length > 3) { toast('#111', `<b>${msgs.length} new finds</b> while you were away`); return; }
    msgs.forEach(([c, m], i) => setTimeout(() => toast(c, m), i * 700));
  }

  // Random teams: the moment the host reveals them, show this player their team and teammates.
  function teamReveal(d) {
    const g = d.game, t = d.teams.find((x) => x.id === d.me.team_id);
    if (!g.random_teams || !g.teams_ready || !t) { if (!g.teams_ready) $('#teamReveal')?.remove(); return; }
    const key = 'team-' + g.id, val = `${g.teams_at}:${t.id}`;
    if (store.get(key) === val) return;
    store.set(key, val);
    const mates = t.members.filter((n) => n !== d.me.name);
    let o = $('#teamReveal');
    if (!o) { o = document.createElement('div'); o.id = 'teamReveal'; document.body.appendChild(o); }
    o.className = 'team-reveal'; o.style.background = t.color;
    o.innerHTML = `<div class="tr-in"><p class="tr-small">The teams are in!</p>
      <h1>You're on the<br>${esc(t.name)} team!</h1>
      ${mates.length ? `<p class="tr-mates">You're with <b>${mates.map((n) => esc(n)).join(', ')}</b></p>` : '<p class="tr-mates">More teammates may join soon.</p>'}
      <button class="btn-big" id="trOk">Let's go!</button></div>`;
    $('#trOk').onclick = () => o.remove();
    if (navigator.vibrate) navigator.vibrate([100, 60, 100, 60, 400]);
    confetti();
  }

  // Messages from the host: to everyone ("Dinner's ready, come back!") or just to this team.
  // Each one pops up once per phone; several unseen ones show together, newest first.
  function hostMessage(d) {
    const g = d.game, key = 'msg-' + g.id;
    const all = [
      ...(g.announce ? [{ id: 'all-' + g.announce.at, text: g.announce.text, at: g.announce.at, team: false }] : []),
      ...(d.messages || []).map((m) => ({ id: m.id, text: m.text, at: m.at, team: true })),
    ].sort((a, b) => b.at - a.at);
    // Drop any message the host took down while it was on screen.
    S.shownMsgs = (S.shownMsgs || []).filter((m) => all.some((x) => x.id === m.id));
    const seen = store.get(key, 0);
    const fresh = all.filter((m) => m.at > seen && Date.now() + S.offset - m.at < 20 * 60000); // skip old news for someone who just opened the app
    if (all.length) store.set(key, Math.max(seen, all[0].at));
    if (fresh.length) S.shownMsgs = [...fresh, ...S.shownMsgs.filter((m) => !fresh.some((f) => f.id === m.id))];
    let o = $('#hostMsg');
    if (!S.shownMsgs.length) { o?.remove(); return; }
    if (!fresh.length && o && o.dataset.ids === S.shownMsgs.map((m) => m.id).join()) return;
    if (!fresh.length && !o) return;
    if (!o) { o = document.createElement('div'); o.id = 'hostMsg'; o.className = 'sheet host-msg'; document.body.appendChild(o); }
    o.dataset.ids = S.shownMsgs.map((m) => m.id).join();
    const team = myTeam();
    o.innerHTML = `<div class="panel stack"><div class="hm-icon">📣</div>
      ${S.shownMsgs.map((m) => `<div class="hm-one"><div class="hm-from small muted">${m.team ? `Just for ${team ? `<b style="color:${esc(team.color)}">${esc(team.name)}</b>` : 'your team'}` : 'Message from the host'} · ${timeText(m.at)}</div>
        <p class="hm-text">${esc(m.text)}</p></div>`).join('')}
      <button class="btn-primary btn-big" id="hmOk">Got it</button></div>`;
    $('#hmOk').onclick = () => { o.remove(); S.shownMsgs = []; };
    if (fresh.length && navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 400]);
  }

  function toast(color, html) {
    const box = $('#toasts'); if (!box) return;
    box.style.top = Math.round(($('#top')?.getBoundingClientRect().bottom || 90) + 8) + 'px'; // just under the header
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span class="burst" style="background:${esc(color)}"></span><span>${html}</span>`;
    el.onclick = () => el.remove();
    box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    if (navigator.vibrate) navigator.vibrate(60);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 4500);
  }

  const myTeam = () => S.data?.teams.find((t) => t.id === S.data.me.team_id);
  const numOf = (pid) => S.data.photos.findIndex((p) => p.id === pid) + 1;
  // My team's answer for a photo (there's at most one).
  const findFor = (photoId) => S.data.finds.find((f) => f.photo_id === photoId && f.team_id === S.data.me.team_id) || null;
  // Saved on this phone, waiting for signal.
  const queuedFor = (photoId) => store.get('queue', []).some((a) => a.photo_id === photoId);
  const isSent = (photoId) => !!findFor(photoId) || queuedFor(photoId);
  const byWho = (f) => esc(f.player_name || 'the judge');
  const revealed = () => !!S.data?.game.revealed;
  const timeText = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  function renderAll(force) {
    if (!S.data) return;
    renderScreen();
    renderTop();
    const sig = JSON.stringify([S.data.finds.map((f) => [f.id, f.counted]), S.data.photos.map((p) => p.id + p.points + p.difficulty + (p.hint || '')),
      S.data.teams.map((t) => [t.score, t.submitted, t.name, t.roster]), S.data.game.status, S.data.game.revealed, S.data.game.home, S.data.game.boundary, S.filter, S.diff, S.dense, S.data.trail, S.data.bingo, S.data.land, S.data.lost, S.landSig, S.data.stars, S.locDenied, store.get('queue', []).length]);
    if (!force && sig === S.sig) { if (S.view === 'map') updateMates(); return; }
    S.sig = sig;
    renderPhotos(); renderScores();
    if (S.detail) renderDetail();
    if (S.view === 'map') updateMap();
  }

  // ---------- full screens: lobby before the start, countdown, and "game over" ----------
  // Which screen to show right now. Uses the server's clock, so every phone flips at the same moment.
  function phase() {
    const g = S.data?.game;
    if (!g) return 'game';
    const t = Date.now() + S.offset;
    if (g.status === 'setup') return 'lobby';
    // On autopilot the results (and, in Snap Judgment, the voting) are on the phones, so don't lock them.
    if (g.status === 'ended' || (g.ends_at && t >= g.ends_at)) return g.autopilot && g.revealed ? 'game' : 'over';
    if (g.started_at && t < g.started_at) return 'countdown';
    if (g.started_at && t < g.started_at + 1500) return 'go';
    return 'game';
  }

  function renderScreen() {
    if (!S.data) return;
    const g = S.data.game, t = Date.now() + S.offset;
    // The countdown just finished on this phone's clock: open the game now, without waiting for the next check.
    if (g.status === 'starting' && t >= g.started_at) { g.status = 'live'; renderAll(true); return; }
    const ph = phase();
    let el = $('#screen');
    if (ph === 'game') {
      if (el) { el.remove(); document.body.classList.remove('locked'); }
      S.screenSig = '';
      // Joined after the start, so never saw the lobby: show the steps once.
      if (S.lastPh !== 'go' && !store.get('howto-seen') && !$('#sheet')) showHowTo();
      S.lastPh = ph;
      return;
    }
    if (!el) { el = document.createElement('div'); el.id = 'screen'; document.body.appendChild(el); }
    document.body.classList.add('locked'); // the game underneath can't scroll or be tapped
    const me = S.data.me, team = myTeam(), color = team?.color || (g.random_teams ? '#5b4636' : '#333');
    let html = '', sig = '';
    if (ph === 'lobby') {
      const ls = locStatus();
      const waitTeams = g.random_teams && !team; // teams are being picked at random
      sig = JSON.stringify(['lobby', me, S.data.teams.map((x) => [x.id, x.name, x.color, x.members]), S.data.everyone, g.random_teams, g.teams_ready, S.switching, ls, !!S.offline, !!S.statusOpen]);
      // Status in the corner: a quiet dot when location and internet are fine (tap it to see so),
      // a warning with what's wrong when they aren't.
      const net = !S.offline;
      const problem = !net ? 'No internet' : ls === 'off' ? 'Location is off' : ls === 'searching' ? 'Finding location…' : '';
      const statusBtn = `<button class="lob-status ${problem ? (ls === 'searching' && net ? 'wait' : 'bad') : 'good'}" data-status aria-label="${problem || 'Status: all good'}">${problem ? `<span class="lob-si">${ls === 'searching' && net ? '…' : '!'}</span>${esc(problem)}` : '<span class="lob-dot"></span>'}</button>`;
      const statusPop = S.statusOpen ? `<div class="lob-pop">
          <div>${ls === 'ok' ? '📍 Location is on' : ls === 'off' ? '⚠️ Location is off. You can\'t send photos without it.' : '📡 Looking for your location…'}</div>
          <div>${net ? '📶 Internet connection is good' : '⚠️ No internet. Check your signal or Wi-Fi.'}</div>
          ${ls !== 'ok' ? '<button class="btn-small" data-lochelp>How to fix location</button>' : ''}</div>` : '';
      // Everything fits on one screen: names are one line per team (yours gets two), cut off with "+N more".
      const names = (list, mineName) => list.length
        ? list.map((n) => n === mineName ? `<b>${esc(n)} (you)</b>` : esc(n)).join(', ')
        : '<span class="muted">No one yet</span>';
      const teamsHtml = waitTeams ? `
        <div class="lob-team mine"><div class="lob-th"><b>Who's here</b><span class="lob-n">${(S.data.everyone || []).length}</span></div>
          <div class="lob-names l3">${names(S.data.everyone || [], me.name)}</div></div>`
        : S.data.teams.map((x) => {
          const mine = x.id === me.team_id;
          return `<div class="lob-team ${mine ? 'mine' : ''}">
            <div class="lob-th"><span class="swatch" style="background:${esc(x.color)}"></span><b class="lob-tn">${esc(x.name)}</b><span class="lob-n">${x.members.length}</span>
              <span class="grow"></span>${mine ? '<span class="lob-here">Your team</span>' : g.random_teams ? '' : `<button class="btn-small" data-switch="${esc(x.id)}" ${S.switching ? 'disabled' : ''}>Switch</button>`}</div>
            <div class="lob-names ${mine ? 'l2' : 'l1'}">${names(x.members, mine ? me.name : null)}</div>
          </div>`;
        }).join('');
      html = `<div class="lob">
        <div class="lob-top"><span class="lob-gn">${esc(g.name)}</span>${statusBtn}${statusPop}</div>
        <div class="lob-hero">
          <h1>${waitTeams ? 'Waiting for the teams' : 'Waiting for everyone to join'}<span class="lob-dots"><i></i><i></i><i></i></span></h1>
          ${waitTeams ? '<p class="lob-you">The host is picking the teams.</p>' : ''}
        </div>
        <div class="lob-teams">${teamsHtml}</div>
        <button class="btn-big lob-howbtn" data-howto>How to play</button>
      </div>`;
    } else if (ph === 'countdown' || ph === 'go') {
      if ($('#sheet.tour')) $('#sheet').remove(); // the hunt is starting: put the how-to cards away so everyone sees the countdown
      const n = Math.max(1, Math.ceil((g.started_at - t) / 1000));
      sig = ph + (ph === 'go' ? '' : n) + color;
      html = ph === 'go'
        ? `<div class="cd"><div class="cd-n go">GO!</div><p>Off you go!</p></div>`
        : `<div class="cd"><p>Get ready!</p><div class="cd-n" key="${n}">${n}</div></div>`;
      if (ph === 'go' && S.lastPh !== 'go' && navigator.vibrate) navigator.vibrate([150, 80, 300]);
    } else {
      const q = store.get('queue', []).length, h = g.home, hd = homeDist();
      sig = 'over' + q + (h ? h.lat + h.label : '') + (hd == null ? '' : Math.round(hd / 50));
      html = `<div class="cd over"><div class="cd-icon">🏁</div><h1>Game over!</h1><p>${h ? `Head back to <b>${esc(h.label)}</b>. ` : ''}See the results on the main screen.</p>
        ${q ? `<p class="small">📶 Sending ${q} saved photo${q > 1 ? 's' : ''} when you have signal. Keep this open for a moment.</p>` : ''}
        ${h ? `${hd != null ? `<p class="small">🏠 ${distText(hd)} away</p>` : ''}<a class="btn btn-big" href="${directionsUrl(h)}" target="_blank" rel="noopener">Walking directions</a>` : ''}</div>`;
    }
    S.lastPh = ph;
    if (sig === S.screenSig) return;
    S.screenSig = sig;
    el.className = 'screen-full ' + ph;
    el.style.background = ph === 'over' ? '#111' : color;
    el.innerHTML = html;
    el.querySelectorAll('[data-lochelp]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); S.statusOpen = false; showLocHelp(); });
    el.querySelectorAll('[data-status]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); S.statusOpen = !S.statusOpen; renderScreen(); });
    el.onclick = (e) => { if (S.statusOpen && !e.target.closest('.lob-pop')) { S.statusOpen = false; renderScreen(); } };
    el.querySelectorAll('[data-howto]').forEach((b) => b.onclick = () => showHowTo());
    el.querySelectorAll('[data-switch]').forEach((b) => b.onclick = async () => {
      S.switching = true; renderScreen();
      try { await api('/api/team', { team_id: b.dataset.switch }); } catch (e) { if (!e.handled) alert(e.message); }
      S.switching = false; S.screenSig = ''; poll(true);
    });
  }

  // ---------- how to play: a short card tour (lobby, first time in the game, and the "?" button) ----------
  // The short version for the lobby. The TV demo's "How to play" sheet uses the same words.
  const TOUR_PARTS = ['The game', 'Using the app'];
  const ptsFor = (d) => S.data?.photos.find((p) => p.difficulty === d)?.points ?? d;
  // Little drawings for the cards, made from the same pieces as the real screens.
  const taPic = (emoji, hue, cls = '') => `<span class="ta-pic ${cls}" style="--h:${hue}">${emoji}</span>`;
  const taTabs = (on) => `<div class="ta-tabs">${['photos', 'map', 'scores'].map((v) => `<span class="${v === on ? 'on' : ''}">${ICON[v]}${v[0].toUpperCase() + v.slice(1)}</span>`).join('')}</div>`;
  const taBadge = (wait, who) => wait ? '<div class="ta-badge wait"><b>📶</b>Waiting for signal</div>' : `<div class="ta-badge"><b>✓</b>Sent by ${esc(who)}</div>`;

  function tourCards() {
    const team = myTeam(), color = team?.color || '#ee352e', me = S.data?.me?.name;
    const mate = team?.members?.find((n) => n !== me) || 'Ava';
    const home = S.data?.game.home;
    const teams = (S.data?.teams || []).slice(0, 3);
    if (S.kind === 'land') return [
      { part: 0, title: 'Take the map',
        art: `<div class="ta-hunt">${taPic('🟥', 6)}${taPic('🟦', 220)}${taPic('⬜', 60)}</div><div class="ta-cap"><span class="bullet" style="background:${esc(color)}">${esc((team?.name || '?')[0])}</span>Most squares wins</div>`,
        text: 'The play area is cut into squares. Walk into one, do its photo task, and it turns your team\'s color. The team holding the most squares when time is up wins.' },
      { part: 0, title: 'You can take squares back',
        art: `<div class="ta-end"><span class="ta-big">🚩</span><span class="ta-arrow">→</span><div class="ta-sign">🔒 10:00</div></div>`,
        text: 'A square another team holds can be taken the same way. A square that was just taken is locked for 10 minutes, so there is no need to stand guard.' },
      { part: 0, title: 'Head for the star',
        art: `<div class="ta-end"><span class="ta-big">★</span><span class="ta-arrow">→</span><div class="ta-sign">+2</div></div>`,
        text: 'One square at a time is the hot square. Taking it is worth 2 extra points. It moves every few minutes, so you will keep running into the other teams.' },
      { part: 1, title: 'One button',
        art: `<div class="ta-phone ta-detail">${taPic('🗺️', 120, 'wide')}<div class="ta-btn">Claim this square</div></div>`,
        text: 'The map shows which square you are in. The button under it says what you can do there. No running needed: split up, walk, and plan.' },
    ];
    if (S.kind === 'bingo') return [
      { part: 0, title: 'Fill your card',
        art: `<div class="ta-hunt">${taPic('🚪', 6)}${taPic('🐕', 120)}${taPic('⛲', 200)}</div><div class="ta-cap"><span class="bullet" style="background:${esc(color)}">${esc((team?.name || '?')[0])}</span>Find them with your team</div>`,
        text: 'You play on a team. Your card has things to find, like <b>a red door</b>. Go outside, find one, and take its picture to fill the square.' },
      { part: 0, title: 'Lines score more',
        art: `<div class="ta-end"><span class="ta-big">▦</span><span class="ta-arrow">→</span><div class="ta-sign">Line!</div><span class="ta-arrow">→</span><span class="ta-big">🏆</span></div>`,
        text: 'Each square is a point. A full row, column or diagonal is a line, worth 3 more. Every team has the same things in different places.' },
      { part: 0, title: 'A full card ends the game',
        art: `<div class="ta-end"><div class="ta-sign">0:00 left</div><span class="ta-arrow">→</span><span class="ta-big">🏁</span></div>`,
        text: 'The game is over when time is up, or when a team fills every square. The team with the most points wins.' },
      { part: 1, title: 'Tap a square',
        art: `<div class="ta-phone ta-detail">${taPic('🚪', 6, 'wide')}<div class="ta-btn">📸 Take the picture</div></div>`,
        text: 'Tap a square, then <b>📸 Take the picture</b>. Got a better one later? Open the square and send it again. Tap <b>?</b> at the top to see this guide again.' },
    ];
    if (S.kind === 'trail') return [
      { part: 0, title: 'Follow the trail',
        art: `<div class="ta-hunt">${taPic('🏛️', 28)}<span class="ta-arrow">→</span>${taPic('🌳', 120)}<span class="ta-arrow">→</span>${taPic('🏁', 6)}</div>`,
        text: 'You play on a team. The app shows one photo of a spot nearby. Find it, stand where it was taken, and the next photo appears.' },
      { part: 0, title: 'First team to the end wins',
        art: `<div class="ta-end"><div class="ta-sign">0:00 left</div><span class="ta-arrow">→</span><span class="ta-big">🏆</span></div>`,
        text: 'Every team gets the same photos in a different order. If nobody finishes before time is up, the team that found the most wins.' },
      { part: 1, title: "Tap We're here",
        art: `<div class="ta-phone ta-detail">${taPic('🏛️', 28, 'wide')}<div class="ta-btn">We're here</div><div class="ta-link">Stuck? Get a hint</div></div>`,
        text: 'When you think you are standing on the spot, tap <b>We\'re here</b>. The app checks where you are and tells you straight away.' },
      { part: 1, title: 'Hints cost time',
        art: `<div class="ta-end"><span class="ta-big">💡</span><span class="ta-arrow">→</span><div class="ta-sign">+2:00</div></div>`,
        text: 'Stuck? A hint tells you more, but it adds 2 minutes to your team\'s time. Tap <b>?</b> at the top to see this guide again.' },
    ];
    if (S.kind === 'snap') return [
      { part: 0, title: 'Take the pictures on the list',
        art: `<div class="ta-hunt">${taPic('🤸', 28)}${taPic('🐕', 120)}${taPic('🗿', 200)}</div><div class="ta-cap"><span class="bullet" style="background:${esc(color)}">${esc((team?.name || '?')[0])}</span>Head out with your team</div>`,
        text: 'You play on a team. The app has a list of pictures to take, like <b>your whole team off the ground</b>. Go outside and get as many as you can.' },
      { part: 0, title: 'Pick any one',
        art: `<div class="ta-pts">${[1, 2, 3].map((d) => `<div><span class="bullet d${d}">${'EMH'[d - 1]}</span><b>${DIFF[d]}</b><em>${ptsText(ptsFor(d))}</em></div>`).join('')}</div>`,
        text: 'Go in any order. Harder ones are worth more points. Your team gets one picture for each, and a newer picture replaces the old one.' },
      { part: 0, title: 'Then everyone votes',
        art: `<div class="ta-end"><div class="ta-sign">0:00 left</div><span class="ta-arrow">→</span><span class="ta-big">🗳️</span><span class="ta-arrow">→</span><span class="ta-big">🏆</span></div>`,
        text: 'When time is up, every team\'s pictures show up on your phone. Give your one vote to the best picture from another team. Each vote is a bonus point.' },
      { part: 1, title: 'Tap one, take the picture',
        art: `<div class="ta-phone ta-detail">${taPic('🤸', 28, 'wide')}<div class="ta-btn">📸 Take the picture</div></div>`,
        text: 'Open one from the list and tap <b>📸 Take the picture</b>. <b>To find</b> has the ones left, and <b>Sent</b> has the ones your team sent. Tap <b>☆</b> on one your team plans to do next.' },
      { part: 1, title: 'Sent, or waiting for signal',
        art: `<div class="ta-two"><div class="ta-tile">${taPic('🐕', 120)}${taBadge(false, mate)}</div><div class="ta-tile">${taPic('🗿', 200)}${taBadge(true)}</div></div>`,
        text: '<b>✓ Sent</b> means it went through. <b>📶 Waiting for signal</b> means it\'s saved on your phone and will send by itself later. Tap <b>?</b> at the top to see this guide again.' },
    ];
    return [
      { part: 0, title: 'Find the spots in the photos',
        art: `<div class="ta-hunt">${taPic('🏛️', 28)}${taPic('🌳', 120)}${taPic('🚒', 6)}</div><div class="ta-cap"><span class="bullet" style="background:${esc(color)}">${esc((team?.name || '?')[0])}</span>Walk there with your team</div>`,
        text: 'You play on a team. The app has photos of spots around the neighborhood. Walk to each spot together and take a picture there.' },
      { part: 0, title: 'Pick any photo',
        art: `<div class="ta-pts">${[1, 2, 3].map((d) => `<div><span class="bullet d${d}">${'EMH'[d - 1]}</span><b>${DIFF[d]}</b><em>${ptsText(ptsFor(d))}</em></div>`).join('')}</div>`,
        text: 'Go in any order. Every team can find every photo. Harder photos are worth more points, and the team with the most points wins.' },
      { part: 0, title: 'Stand right on the spot',
        art: `<div class="ta-spot"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="#fff4d6" stroke="#d4a106" stroke-width="2" stroke-dasharray="5 4"/><circle cx="60" cy="60" r="32" fill="#d7f0df" stroke="#00933c" stroke-width="2.5"/><text x="60" y="71" text-anchor="middle" font-size="30">📍</text></svg>
          <ul><li><i class="g"></i>Close enough: it counts</li><li><i class="y"></i>Close call: the host decides</li><li><i class="x">✕</i>Too far: it doesn't count</li></ul></div>`,
        text: 'Stand where the photo was taken, then take your picture. Your phone tells the game where you are, so get as close as you can.' },
      { part: 0, title: 'Results stay secret',
        art: `<div class="ta-secret"><div class="ta-tile">${taPic('🌳', 120)}${taBadge(false, mate)}</div><div class="ta-shh">🤫<small>Results at the end</small></div></div>`,
        text: 'After you send a picture, you\'ll only see <b>Sent</b>. Nobody finds out what counted until the end. Wrong spot? Send it again. Your team gets one answer per photo, so the newest picture replaces the old one.' },
      { part: 0, title: 'Come back when time is up',
        art: `<div class="ta-end"><div class="ta-sign">0:00 left</div><span class="ta-arrow">→</span><span class="ta-big">🏠</span><span class="ta-arrow">→</span><span class="ta-big">🏆</span></div>`,
        text: `Keep an eye on the clock at the top. When time is up, head back to ${home ? `<b>${esc(home.label)}</b>` : 'home base'}. The winners are shown on the TV!` },

      { part: 1, title: 'Photos: every spot to find',
        art: `<div class="ta-phone"><div class="ta-seg"><span class="on">To find · 9</span><span>Sent · 3</span></div>
          <div class="ta-chips"><span class="on">All</span>${[1, 2, 3].map((d) => `<span><i class="bullet d${d}">${'EMH'[d - 1]}</i>${DIFF[d]}</span>`).join('')}</div>
          <div class="ta-grid">${taPic('🏛️', 28)}${taPic('🌳', 120)}${taPic('🚒', 6)}</div>${taTabs('photos')}</div>`,
        text: 'Tap a photo to see it big. Pinch to zoom in. <b>To find</b> has the ones left, and <b>Sent</b> has the ones your team sent. Think you know a spot? Tap <b>☆</b> and your whole team sees it under <b>★</b>.' },
      { part: 1, title: 'Found it? Take the picture',
        art: `<div class="ta-phone ta-detail">${taPic('🏛️', 28, 'wide')}<div class="ta-btn">📸 I found it! Take the picture</div><div class="ta-link">Send without a picture</div></div>`,
        text: 'Open the photo and tap <b>📸 I found it!</b> Take the picture, then hold still for a few seconds while the app checks where you are. Camera trouble? Tap <b>Send without a picture</b>.' },
      { part: 1, title: 'Sent, or waiting for signal',
        art: `<div class="ta-two"><div class="ta-tile">${taPic('🌳', 120)}${taBadge(false, mate)}</div><div class="ta-tile">${taPic('🚒', 6)}${taBadge(true)}</div></div>`,
        text: '<b>✓ Sent</b> means it went through. <b>📶 Waiting for signal</b> means it\'s saved on your phone and will send by itself later. Pictures taken before time is up still count.' },
      { part: 1, title: 'The Map',
        art: `<div class="ta-phone ta-map"><svg viewBox="0 0 190 104" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <rect width="190" height="104" fill="#ecebe4"/>${[30, 80, 130, 175].map((x) => `<line x1="${x}" y1="0" x2="${x}" y2="104" stroke="#fff" stroke-width="6"/>`).join('')}${[22, 56, 90].map((y) => `<line x1="0" y1="${y}" x2="190" y2="${y}" stroke="#fff" stroke-width="6"/>`).join('')}
            <polygon points="10,8 182,12 178,98 14,96" fill="none" stroke="#e8590c" stroke-width="3"/>
            <polyline points="30,90 30,56 80,56 80,22 112,22" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><polyline points="30,90 30,56 80,56 80,22 112,22" fill="none" stroke="#0039a6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
            <g transform="translate(30 56)"><circle r="7" fill="${esc(color)}" stroke="#fff" stroke-width="1.5"/><text y="3" text-anchor="middle" font-size="8" font-weight="700" fill="#fff">✓</text></g>
            <circle cx="104" cy="28" r="4.5" fill="${esc(color)}" stroke="#fff" stroke-width="2"/><text x="104" y="43" text-anchor="middle" font-size="8" font-weight="700" fill="#333">${esc(mate)}</text>
            <circle cx="112" cy="22" r="5.5" fill="#0039a6" stroke="#fff" stroke-width="2"/>
            ${home ? '<text x="155" y="80" text-anchor="middle" font-size="14">🏠</text>' : ''}
          </svg>${taTabs('map')}</div>`,
        text: 'You\'re the blue dot, and the line is where you\'ve walked. You\'ll see your teammates, and ✓ where your team sent photos. Stay inside the orange line. The photo spots aren\'t on the map. That\'s the hunt!' },
      { part: 1, title: 'Scores',
        art: `<div class="ta-phone ta-scores"><div class="ta-note">🤫 Points are secret until the end</div>
          ${(teams.length ? teams : [{ name: 'Red', color: '#ee352e', submitted: 0 }, { name: 'Blue', color: '#0039a6', submitted: 0 }]).map((t) => `<div class="ta-srow"><span class="bullet" style="background:${esc(t.color)}">${esc(t.name[0])}</span><b>${esc(t.name)}</b><span class="grow"></span><b>${t.submitted ?? 0}</b> sent</div>`).join('')}
          ${taTabs('scores')}</div>`,
        text: 'See how many photos each team, and each player, has sent. The points stay secret until the results are shown on the TV at the end.' },
      { part: 1, title: 'Location and help',
        art: `<div class="ta-help"><div class="ta-sign"><span class="bullet" style="background:${esc(color)}">${esc((team?.name || '?')[0])}</span><span class="grow"></span><b class="hl">?</b><b class="hl">Aa</b></div>
          <div class="ta-locbar"><span>📍 <b>Location is off.</b></span><b>Fix it</b></div></div>`,
        text: 'The game needs your location. If a red <b>Location is off</b> bar shows up, tap <b>Fix it</b>. Tap <b>?</b> at the top to see this guide again, and <b>Aa</b> for bigger text. Phone locked? Just open this page again.' },
    ];
  }

  // Next / Back, swipe, dots, and Skip. Opens at the first card, or at the start of a part.
  function showHowTo(start = 0) {
    store.set('howto-seen', true);
    const cards = tourCards();
    let i = Math.max(0, Math.min(start, cards.length - 1));
    sheet('');
    const o = $('#sheet'), panel = o.querySelector('.panel');
    o.classList.add('tall', 'tour');
    const close = () => o.remove();
    const step = (n) => { const j = i + n; if (j >= cards.length) return close(); if (j < 0 || j === i) return; const dir = n > 0 ? 'next' : 'back'; i = j; draw(dir); };
    const draw = (dir) => {
      const c = cards[i], last = i === cards.length - 1;
      panel.innerHTML = `
        <div class="tour-top">
          <div class="tour-parts">${TOUR_PARTS.map((p, k) => `<button data-part="${k}" class="${c.part === k ? 'on' : ''}" aria-pressed="${c.part === k}">${p}</button>`).join('')}</div>
          <button class="btn-ghost btn-small tour-skip" data-skip>${last ? 'Close' : 'Skip'}</button>
        </div>
        <div class="tour-card ${dir ? 'in-' + dir : ''}" aria-live="polite">
          <div class="ta" aria-hidden="true">${c.art}</div>
          <h2>${c.title}</h2>
          <p>${c.text}</p>
        </div>
        <div class="tour-dots" aria-label="Card ${i + 1} of ${cards.length}">${cards.map((x, k) => `<i class="${k === i ? 'on' : k < i ? 'done' : ''}${k && x.part !== cards[k - 1].part ? ' gap' : ''}"></i>`).join('')}</div>
        <div class="tour-nav">
          <button class="btn-big" data-go="-1" ${i ? '' : 'disabled'}>← Back</button>
          <button class="btn-primary btn-big" data-go="1">${last ? 'Got it!' : 'Next →'}</button>
        </div>`;
      panel.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => step(Number(b.dataset.go)));
      panel.querySelectorAll('[data-part]').forEach((b) => b.onclick = () => { const j = cards.findIndex((x) => x.part === Number(b.dataset.part)); if (j !== i) step(j - i); });
      panel.querySelector('[data-skip]').onclick = close;
    };
    // Swipe left for the next card, right to go back.
    let sx = null, sy = 0;
    panel.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    panel.addEventListener('touchend', (e) => {
      if (sx == null) return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && !(dx < 0 && i === cards.length - 1)) step(dx < 0 ? 1 : -1);
    }, { passive: true });
    draw();
  }

  function rankText(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

  function clockState() {
    const g = S.data?.game;
    if (!g) return ['', ''];
    if (g.status === 'setup') return ['Starts soon', ''];
    if (g.status === 'ended') return ['Game over', 'over'];
    if (!g.ends_at) return ['', 'live'];
    const left = Math.max(0, g.ends_at - (Date.now() + S.offset));
    if (!left) return ['Game over', 'over'];
    const m = Math.floor(left / 60000), h = Math.floor(m / 60), s = Math.floor(left / 1000) % 60;
    return [(h ? `${h}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`) + ' left', 'live'];
  }
  function renderClock() {
    const el = $('#clock'); if (!el || S.offline) return;
    const [t, c] = clockState(); el.textContent = t; el.className = 'clock ' + c;
  }

  function renderTop() {
    const top = $('#top');
    if (!top || !S.data) return;
    const t = myTeam();
    const total = S.data.trail ? S.data.trail.total : S.data.bingo ? S.data.bingo.cells.length : S.data.land ? S.data.land.cells.length : S.data.photos.length;
    const [ct, cc] = clockState();
    const sent = t?.submitted ?? 0;
    // Before the reveal the header only shows how many photos the team has submitted.
    const line = revealed()
      ? `<span><b>${t?.score ?? 0} pts</b> · ${rankText(S.data.teams.indexOf(t) + 1)} of ${S.data.teams.length} · ${t?.found ?? 0} counted</span>`
      : `<span><b>${sent}</b> of ${total} ${S.data.land ? 'squares' : S.data.trail || S.data.bingo ? 'found' : 'sent'}</span>`;
    top.innerHTML = `
      <div class="top">
        <span class="team"><span class="bullet" style="background:${esc(t?.color)}">${esc((t?.name || '?')[0])}</span><span class="tn">${esc(t?.name)} team</span></span>
        <span class="${S.offline ? 'clock over' : 'clock ' + cc}" id="clock">${S.offline ? 'No signal' : ct}</span>
        <button class="btn-small text-btn" id="helpBtn" aria-label="How to play">?</button>
        <button class="btn-small text-btn" id="bigBtn" aria-label="Bigger text">Aa</button>
      </div>
      <div class="score">${line}</div>
      <div class="progress"><span style="width:${total ? (100 * sent) / total : 0}%"></span></div>
      <div id="locBar"></div>`;
    S.locBarSig = '';
    renderLocBar();
    $('#helpBtn').onclick = () => showHowTo();
    $('#bigBtn').onclick = () => { const on = document.body.classList.toggle('big'); store.set('big', on); };
  }

  // A strip under the header on every tab when location isn't working.
  function renderLocBar() {
    const el = $('#locBar'); if (!el) return;
    const st = locStatus();
    const show = st === 'off' || (st === 'searching' && Date.now() - S.locSince > 30000);
    // Outside the orange line while the hunt is on.
    const out = !show && S.data?.game.status === 'live' && phase() === 'game' ? outsideBy() : 0;
    if (out && !S.wasOut && navigator.vibrate) navigator.vibrate([300, 150, 300]);
    S.wasOut = !!out;
    const sig = show ? st : out ? 'out' + Math.round(out / 50) : '';
    if (sig === S.locBarSig) return;
    S.locBarSig = sig;
    el.className = show ? 'loc-bar ' + st : out ? 'loc-bar out' : '';
    el.innerHTML = out ? `<span>🚧 <b>You're outside the game area</b> (${distText(out)} past the orange line). No photos out here.</span><button class="btn-small">Map</button>`
      : !show ? '' : st === 'off'
      ? '<span>📍 <b>Location is off.</b> Teammates can\'t see you and photos can\'t be sent.</span><button class="btn-small">Fix it</button>'
      : '<span>📡 <b>Looking for your location…</b></span><button class="btn-small">Help</button>';
    if (out) el.querySelector('button').onclick = () => { go('map'); setTimeout(() => { if (S.map && S.fix) S.map.fitBounds([...S.data.game.boundary, [S.fix.lat, S.fix.lng]], { padding: [20, 20] }); }, 200); };
    else if (show) el.querySelector('button').onclick = showLocHelp;
  }

  function notes() {
    const g = S.data.game;
    let html = '';
    if (g.status === 'setup') html += `<div class="note info">⏳ The game hasn't started yet. Look over the photos and plan your route!</div>`;
    if (g.status === 'ended' && !g.revealed) html += `<div class="note good">🏁 <b>Game over!</b> Head back to ${g.home ? `<b>${esc(g.home.label)}</b>` : 'home base'}. The results will be revealed there.</div>`;
    if (g.status === 'ended' && g.revealed) html += `<div class="note good">🏆 <b>The results are in!</b> See Scores.</div>`;
    const q = store.get('queue', []);
    if (q.length) html += `<div class="note">📶 ${q.length} photo${q.length > 1 ? 's' : ''} waiting for signal. We'll send ${q.length > 1 ? 'them' : 'it'} automatically.</div>`;
    return html ? `<div class="stack notes">${html}</div>` : '';
  }

  // Badge on a photo: "Submitted" during the game, then counted / didn't count after the reveal.
  function badge(f, queued) {
    if (!f) return queued ? '<div class="stamp wait"><span class="check">📶</span>Waiting for signal</div>' : '';
    if (!revealed()) return `<div class="stamp"><span class="check">✓</span>Sent by ${byWho(f)}</div>`;
    return f.counted ? `<div class="stamp"><span class="check">✓</span>Counted!</div>` : `<div class="stamp no"><span class="check">✕</span>Didn't count</div>`;
  }

  function tile(p) {
    const f = findFor(p.id), q = !f && queuedFor(p.id);
    // Sent with a picture: show your team's picture, with the photo you were hunting in the corner.
    if (f && f.proof) {
      const res = revealed() ? (f.counted ? '<span class="pill yes">✓ Counted</span>' : '<span class="pill no">✕ Didn\'t count</span>') : `<span class="pill">✓ ${esc(f.player_name || 'Sent')}</span>`;
      return `<button class="tile sent-pic" data-photo="${esc(p.id)}">
        <img src="${esc(f.proof)}" alt="Your picture for photo ${numOf(p.id)}" loading="lazy">
        <img class="inset" src="${esc(p.thumb)}" alt="" loading="lazy">
        <span class="num">#${numOf(p.id)}</span>${res}
        <div class="meta">${diffTag(p.difficulty)}<b>${ptsText(p.points)}</b></div>
      </button>`;
    }
    return `<button class="tile ${f || q ? 'found' : ''}" data-photo="${esc(p.id)}">
      <img src="${esc(p.thumb)}" alt="Photo ${numOf(p.id)}" loading="lazy">
      <span class="num">#${numOf(p.id)}</span>${!f && !q && isStar(p.id) ? '<span class="star" aria-label="Starred by your team">★</span>' : ''}
      ${badge(f, q)}
      <div class="meta">${diffTag(p.difficulty)}<b>${ptsText(p.points)}</b></div>
    </button>`;
  }

  const isStar = (pid) => (S.data.stars || []).includes(pid);
  async function setStar(pid, on) {
    // Show it at once; the next poll brings the team's real list.
    S.data.stars = on ? [...(S.data.stars || []), pid] : (S.data.stars || []).filter((x) => x !== pid);
    renderAll(true); if (S.detail) renderDetail();
    try { await api('/api/star', { photo_id: pid, on }); } catch (e) { if (!e.handled) alert(e.message); }
  }

  // Breadcrumbs: one photo at a time. Stand where it was taken and the next one appears.
  function renderTrail(el) {
    const tr = S.data.trail, g = S.data.game, live = g.status === 'live';
    const p = S.data.photos.find((x) => x.id === tr.current);
    const strip = `<div class="trail"><div class="trail-dots">${Array.from({ length: tr.total }, (_, i) => `<i class="${i < tr.done ? 'done' : i === tr.done ? 'now' : ''}"></i>`).join('')}</div><b>${Math.min(tr.done + 1, tr.total)} of ${tr.total}</b></div>`;
    if (!tr.total) { el.innerHTML = `${notes()}<div class="empty">No photos yet.</div>`; return; }
    if (!p) {
      const ahead = S.data.teams.filter((t) => t.id !== S.data.me.team_id && t.submitted >= tr.total).length;
      el.innerHTML = `${notes()}${strip.replace(/<b>.*<\/b>/, '<b>Done</b>')}
        <div class="trail-end"><h1>You reached the end</h1><p>${ahead ? `${ahead} team${ahead > 1 ? 's' : ''} got there before you.` : 'You are the first team there.'}${tr.hints ? ` You took ${tr.hints} hint${tr.hints > 1 ? 's' : ''}.` : ''}</p>
        <p class="muted">${g.home ? `Head back to ${esc(g.home.label)}.` : 'Head back to where you started.'} The results show when everyone is done or time is up.</p></div>`;
      return;
    }
    el.innerHTML = `${notes()}${strip}
      <img class="trail-photo" src="${esc(p.image)}" alt="The photo to find">
      ${tr.hint ? `<div class="note info"><b>Hint:</b> ${esc(tr.hint)}</div>` : ''}
      ${live ? `<button class="btn-primary btn-big" id="hereBtn">We're here</button>
        ${tr.hint ? '' : '<button class="btn-ghost" id="hintBtn">Stuck? Get a hint (adds 2 minutes)</button>'}`
        : `<div class="note info">${g.status === 'setup' ? 'The first photo unlocks when the game starts.' : 'The game is over.'}</div>`}`;
    const hb = $('#hereBtn');
    if (hb) hb.onclick = () => { S.warm = getFix(15000, 20); S.pending = { photo_id: p.id, replace: false }; checkIn(null); };
    const hint = $('#hintBtn');
    if (hint) hint.onclick = () => {
      sheet(`<div class="emoji">💡</div><h2>Take a hint?</h2><p class="muted">It adds 2 minutes to your team's time.</p>
        <button class="btn-primary btn-big" id="hintYes">Show the hint</button><button class="btn-big" data-close>Keep looking</button>`);
      $('#hintYes').onclick = async () => {
        sheet('<div class="spinner"></div><h2>Getting your hint…</h2>');
        const fix = S.fix && Date.now() - S.fix.at < 90000 ? S.fix : await getFix(10000, 50).catch(() => null);
        try { await api('/api/hint', { lat: fix?.lat, lng: fix?.lng }); $('#sheet')?.remove(); await poll(true); }
        catch (e) { if (!e.handled) sheet(`<div class="emoji">😕</div><h2>${esc(e.message)}</h2><button class="btn-primary btn-big" data-close>OK</button>`); }
      };
    };
  }

  // ---------- Land Grab ----------
  // The play area as a grid in team colours. One button says what you can do in the square you're standing in.
  const landNow = () => Date.now() + (S.offset || 0);
  const mmss = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  function landWhere() {
    const L = S.data?.land, f = S.fix;
    if (!L || !f || Date.now() - f.at > 60000) return null;
    const r = Math.floor((L.north - f.lat) / L.dLat), c = Math.floor((f.lng - L.west) / L.dLng);
    if (r < 0 || c < 0 || r >= L.rows || c >= L.cols) return -1;
    return L.cells.some((x) => x.i === r * L.cols + c) ? r * L.cols + c : -1;
  }
  const landHot = () => { const L = S.data.land, g = S.data.game; return g.status === 'live' && g.started_at && landNow() >= g.started_at ? L.hot[Math.floor((landNow() - g.started_at) / L.hot_ms) % L.hot.length] : -1; };
  function landTick() {
    if (S.kind !== 'land' || !S.data?.land || S.view !== 'photos') return;
    const sig = [landWhere(), landHot(), S.data.land.cells.filter((c) => c.locked_until > landNow()).map((c) => c.i)].join('|');
    if (sig !== S.landSig) { S.landSig = sig; renderAll(true); return; }
    const b = $('#landBtn'); // only the countdown changes between redraws
    if (b && b.dataset.until) { const t = b.querySelector('[data-t]'); if (t) t.textContent = mmss(b.dataset.until - landNow()); }
  }
  function renderLand(el) {
    const L = S.data.land, g = S.data.game, live = g.status === 'live', myTeamId = S.data.me.team_id;
    if (!L) { el.innerHTML = `${notes()}<div class="empty">The host hasn't set the play area yet.</div>`; return; }
    const team = Object.fromEntries(S.data.teams.map((t) => [t.id, t])), byI = Object.fromEntries(L.cells.map((c) => [c.i, c]));
    const here = landWhere(), hot = live ? landHot() : -1, now = landNow();
    const free = L.cells.filter((c) => !c.team_id).length;
    const grid = Array.from({ length: L.rows * L.cols }, (_, i) => {
      const c = byI[i];
      if (!c) return '<i class="off"></i>';
      const locked = c.team_id && c.locked_until > now && live;
      return `<i class="${i === here ? 'me' : ''} ${i === hot ? 'hot' : ''}" ${c.team_id ? `style="background:${esc(team[c.team_id]?.color || '#999')}"` : ''}>${i === hot ? '★' : locked ? '🔒' : ''}</i>`;
    }).join('');
    const cell = here >= 0 ? byI[here] : null, holder = cell?.team_id ? team[cell.team_id] : null;
    let btn, sub = '';
    if (revealed() || g.status === 'ended') btn = '';
    else if (!live) btn = '<div class="note info">You can take squares once the game starts.</div>';
    else if (here === null) btn = '<button class="btn-big" id="landBtn" disabled>Finding where you are…</button>';
    else if (here < 0) btn = '<button class="btn-big" id="landBtn" disabled>Walk into the play area</button>';
    else if (cell.team_id === myTeamId) btn = `<button class="btn-big" id="landBtn" disabled ${cell.locked_until > now ? `data-until="${cell.locked_until}"` : ''}>This square is yours${cell.locked_until > now ? ` · safe for <span data-t>${mmss(cell.locked_until - now)}</span>` : ''}</button>`;
    else if (holder && cell.locked_until > now) btn = `<button class="btn-big" id="landBtn" disabled data-until="${cell.locked_until}">${esc(holder.name)}'s square · locked for <span data-t>${mmss(cell.locked_until - now)}</span></button>`;
    else btn = `<button class="btn-primary btn-big" id="landBtn">${holder ? `Take this square from ${esc(holder.name)}` : 'Claim this square'}${here === hot ? ' ★' : ''}</button>`;
    if (live) {
      const lost = S.data.lost, mins = lost ? Math.max(0, Math.round((now - lost.at) / 60000)) : 0;
      sub = here === hot && cell && cell.team_id !== myTeamId ? 'This is the hot square: 2 extra points for taking it now.'
        : hot >= 0 ? `★ is the hot square, worth 2 extra points. It moves every ${Math.round(L.hot_ms / 60000)} minutes.` : '';
      if (lost && mins < 10) sub = `${esc(team[lost.team_id]?.name || 'Another team')} took a square from you ${mins ? `${mins} minute${mins > 1 ? 's' : ''} ago` : 'just now'}.`;
    }
    const album = revealed() && (S.data.album || []).length ? `<h2 class="land-h">Every picture</h2><div class="land-album">${S.data.album.map((a) => `
        <figure><img src="${esc(a.proof)}" alt="" loading="lazy"><figcaption><span class="bullet" style="background:${esc(team[a.team_id]?.color)}">${esc((team[a.team_id]?.name || '?')[0])}</span> ${esc(a.task)}${a.by ? ` · ${esc(a.by)}` : ''}</figcaption></figure>`).join('')}</div>` : '';
    el.innerHTML = `${notes()}
      <div class="land-score">${S.data.teams.filter((t) => t.players || t.held).map((t) => `<span><span class="bullet" style="background:${esc(t.color)}">${esc(t.name[0])}</span> ${t.score ?? 0}</span>`).join('')}<span class="grow"></span><span class="small muted">${free} free</span></div>
      <div class="land" style="--cols:${L.cols};aspect-ratio:${L.cols}/${L.rows}">${grid}</div>
      ${btn}${sub ? `<p class="small muted land-sub">${sub}</p>` : ''}${album}`;
    const b = $('#landBtn');
    if (b && !b.disabled) b.onclick = () => {
      const task = S.data.photos.find((p) => p.id === cell.task);
      sheet(`<p class="land-holder">${holder ? `<span class="bullet" style="background:${esc(holder.color)}">${esc(holder.name[0])}</span> ${esc(holder.name)} holds this square` : 'Nobody holds this square yet'}</p>
        <div class="land-task">${esc(task?.title || 'A picture of your team here')}</div>
        <button class="btn-primary btn-big" id="landPic">📸 Take the picture</button><button class="btn-big" data-close>Back to the map</button>`);
      $('#landPic').onclick = () => { S.warm = getFix(15000, 30); S.pending = { land: true, cell: here }; $('#cam').value = ''; $('#cam').click(); };
    };
  }
  async function landClaim(file) {
    const { cell } = S.pending;
    sheet('<div class="spinner"></div><h2>Claiming the square…</h2><p class="muted">Stay where you are for a few seconds.</p>');
    const ok = '<button class="btn-primary btn-big" data-close>OK</button>';
    const proof = await shrink(file, 900, 0.6).catch(() => null);
    let fix; try { fix = await S.warm; } catch { fix = S.fix && Date.now() - S.fix.at < 90000 ? S.fix : await getFix(10000, 50).catch(() => null); }
    if (!fix || !proof) { sheet(`<div class="emoji">📍</div><h2>${fix ? "That picture didn't work" : "We couldn't find your location"}</h2><p class="muted">Try again.</p>${ok}`); return; }
    const fd = new FormData();
    fd.append('lat', fix.lat); fd.append('lng', fix.lng); fd.append('acc', fix.acc ?? ''); fd.append('cell', cell); fd.append('proof', proof, 'proof.jpg');
    let r;
    try { r = await api('/api/claim', fd, { timeout: 30000 }); }
    catch (e) { if (!e.handled) sheet(`<div class="emoji">${e.server ? '😕' : '📶'}</div><h2>${e.server ? esc(e.message) : 'No signal right now'}</h2>${e.server ? '' : '<p class="muted">Squares can only be taken with a signal. Try again in a moment.</p>'}${ok}`); return; }
    const msgs = {
      claimed: `<div class="emoji">🚩</div><h1>It's yours!</h1><p class="muted">${r.bonus ? `That was the hot square: ${r.bonus} extra points. ` : ''}The square is safe for 10 minutes.</p>${ok}`,
      locked: `<div class="emoji">🔒</div><h2>Just too late</h2><p class="muted">Another team took this square first. It is locked for a few minutes.</p>${ok}`,
      yours: `<div class="emoji">✅</div><h2>Your team already holds this square.</h2>${ok}`,
      moved: `<div class="emoji">🧭</div><h2>You walked into another square</h2><p class="muted">Check the map and try again from there.</p>${ok}`,
      outside: `<div class="emoji">🚧</div><h2>You're outside the play area</h2>${ok}`,
      not_started: `<div class="emoji">⏰</div><h2>The game hasn't started yet.</h2>${ok}`,
      ended: `<div class="emoji">🏁</div><h2>The game is over.</h2>${ok}`,
    };
    sheet(msgs[r.result] || `<div class="emoji">😕</div><h2>Something went wrong. Please try again.</h2>${ok}`);
    if (r.result === 'claimed') confetti();
    poll(true);
  }

  // Bingo: a card of things to find. Tap a square to take its picture; a finished line gets an orange outline.
  function renderBingo(el) {
    const b = S.data.bingo, byId = Object.fromEntries(S.data.photos.map((p) => [p.id, p]));
    if (!b.size) { el.innerHTML = `${notes()}<div class="empty">The card isn't ready yet.</div>`; return; }
    const inLine = new Set(b.lines.flat());
    el.innerHTML = `${notes()}
      <div class="bingo-top"><b>${b.lines.length} line${b.lines.length === 1 ? '' : 's'}</b><span class="muted">${b.done} of ${b.cells.length} found</span></div>
      <div class="bingo" style="--n:${b.size}">${b.cells.map((id, i) => {
        const p = byId[id], f = findFor(id), q = !f && queuedFor(id);
        return `<button class="${f ? 'got' : q ? 'wait' : ''} ${inLine.has(i) ? 'line' : ''}" data-photo="${esc(id)}" ${f && f.proof ? `style="background-image:url('${esc(f.proof)}')"` : ''}><span>${esc(p?.title || '')}</span></button>`;
      }).join('')}</div>
      <p class="small muted bingo-tip">${S.data.game.status === 'live' ? 'Tap a square to take its picture.' : S.data.game.status === 'setup' ? 'You can fill squares once the game starts.' : 'The game is over.'}</p>`;
    el.querySelectorAll('[data-photo]').forEach((x) => x.onclick = () => openDetail(x.dataset.photo));
  }

  function renderPhotos() {
    const el = $('#vPhotos');
    if (S.data.trail && !revealed()) { renderTrail(el); return; }
    if (S.data.bingo && !revealed()) { renderBingo(el); return; }
    if (S.kind === 'land') { renderLand(el); return; }
    const photos = S.data.photos;
    const snap = noLoc();
    if (S.filter === 'star' && revealed()) S.filter = 'todo';
    const byDiff = S.diff ? photos.filter((p) => p.difficulty === S.diff) : photos;
    const done = byDiff.filter((p) => isSent(p.id)), todo = byDiff.filter((p) => !isSent(p.id));
    const starred = todo.filter((p) => isStar(p.id));
    let list = S.filter === 'todo' ? todo : S.filter === 'star' ? starred : done;
    const empty = S.filter === 'todo'
      ? (photos.length ? (S.diff ? `No ${DIFF[S.diff]} photos left. Nice!` : 'Your team sent them all!') : 'No photos yet.')
      : S.filter === 'star' ? 'No stars yet. Open a photo and tap ☆ when your team thinks it knows the spot.'
      : (S.diff ? `No ${DIFF[S.diff]} photos sent yet.` : 'Nothing sent yet. Get hunting!');
    // One look, sized to the list: long lists start on small tiles. The player can switch either way.
    const dense = S.dense ?? photos.length > 24;
    el.innerHTML = `
      ${notes()}
      <div class="seg">
        <button data-f="todo" class="${S.filter === 'todo' ? 'on' : ''}">To find ${todo.length}</button>
        ${revealed() ? '' : `<button data-f="star" class="narrow ${S.filter === 'star' ? 'on' : ''}" aria-label="Starred by your team: ${starred.length}">★ ${starred.length}</button>`}
        <button data-f="done" class="${S.filter === 'done' ? 'on' : ''}">Sent ${done.length}</button>
      </div>
      <div class="chips" role="group" aria-label="Difficulty">
        <button data-d="0" class="${!S.diff ? 'on' : ''}">All</button>
        ${[1, 2, 3].map((d) => `<button data-d="${d}" class="${S.diff === d ? 'on' : ''}"><span class="bullet d${d}">${'EMH'[d - 1]}</span>${DIFF[d]}</button>`).join('')}
        <button id="denseBtn" class="icon" aria-pressed="${dense}" aria-label="${dense ? 'Show big tiles' : 'Show small tiles'}">${dense ? '▦' : '▤'}</button>
      </div>
      ${photos.length > 30 ? `<form id="jumpForm" class="jump"><input id="jumpNum" inputmode="numeric" pattern="[0-9]*" placeholder="Go to a number, 1 to ${photos.length}" aria-label="Go to ${snap ? 'prompt' : 'photo'} number"></form>` : ''}
      ${list.length ? `<div class="grid ${dense ? 'dense' : ''}">${list.map(tile).join('')}</div>` : `<div class="empty">${empty}</div>`}`;
    el.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { S.filter = b.dataset.f; store.set('filter', S.filter); renderAll(true); });
    el.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { S.diff = Number(b.dataset.d); store.set('diff', S.diff); renderAll(true); });
    $('#denseBtn').onclick = () => { S.dense = !dense; store.set('dense', S.dense); renderAll(true); };
    const jf = $('#jumpForm');
    if (jf) jf.onsubmit = (e) => {
      e.preventDefault();
      const n = parseInt($('#jumpNum').value, 10), ph = photos[n - 1];
      if (ph) openDetail(ph.id); else $('#jumpNum').value = '';
    };
    el.querySelectorAll('[data-photo]').forEach((b) => b.onclick = () => openDetail(b.dataset.photo));
  }

  // Tapping the little picture in a map pin's bubble opens that photo big.
  document.addEventListener('click', (e) => { const im = e.target.closest('img[data-open]'); if (im && im.dataset.open) { go('photos'); openDetail(im.dataset.open); } });
  function openDetail(pid) {
    S.detail = pid;
    history.pushState({ detail: pid }, '');
    $('#vPhotos').classList.add('hidden');
    $('#vDetail').classList.remove('hidden');
    renderDetail();
    window.scrollTo(0, 0);
    if (S.data.game.status === 'live') locTick(); // warm up GPS
  }
  function closeDetail(fromPop) {
    S.detail = null;
    $('#vDetail').classList.add('hidden');
    $('#vPhotos').classList.remove('hidden');
    if (!fromPop) history.back();
  }

  function renderDetail() {
    const p = S.data.photos.find((x) => x.id === S.detail);
    const el = $('#vDetail');
    if (!p) { closeDetail(); return; }
    const f = findFor(p.id);
    const live = S.data.game.status === 'live';
    const snap = noLoc(), bingo = S.kind === 'bingo'; // photo prompts
    if (snap && revealed()) { renderGallery(p, el); return; }
    const others = revealed() ? S.data.teams.filter((t) => t.id !== S.data.me.team_id && S.data.finds.some((x) => x.photo_id === p.id && x.team_id === t.id && x.counted)) : [];
    let action;
    if (f && revealed()) action = f.counted ? `<div class="note good"><b>✓ Counted!</b> ${f.player_name ? 'Sent by ' + byWho(f) : 'Added by the judge'}.</div>` : `<div class="note"><b>✕ Didn't count.</b> Sent by ${byWho(f)}, but it wasn't the right spot.</div>`;
    else if (!f && queuedFor(p.id)) action = `<div class="note">📶 <b>Saved on your phone.</b> It will send by itself when you have signal.</div>`;
    else if (f) action = `<div class="note good"><b>✓ Sent</b> by ${byWho(f)} at ${timeText(f.created_at)}. ${bingo ? 'That square is filled.' : snap ? 'Everyone votes on the pictures when time is up.' : "You'll find out if it counted at the end."}</div>
      ${live ? `<button class="btn-ghost" id="againBtn">${snap ? 'Got a better one? Send it again' : 'Wrong spot? Send it again'}</button>` : ''}`;
    else if (live) action = snap ? '<button class="btn-primary btn-big" id="foundBtn">📸 Take the picture</button>'
      : `<button class="btn-primary btn-big" id="foundBtn">📸 I found it! Take the picture</button>
      <button class="btn-ghost" id="noPicBtn">Send without a picture</button>`;
    else action = `<div class="note info">${S.data.game.status === 'setup' ? 'You can send pictures once the game starts.' : 'The game is over.'}</div>`;
    el.innerHTML = `
      <div class="detail-top"><button class="btn-small" id="backBtn">← Back</button><span class="grow"></span>${!f && !revealed() && S.data.me.team_id ? `<button class="btn-small star-btn ${isStar(p.id) ? 'on' : ''}" id="starBtn" aria-pressed="${isStar(p.id)}" aria-label="${isStar(p.id) ? 'Take the star off' : 'Star this for your team'}">${isStar(p.id) ? '★' : '☆'}</button>` : ''}${diffTag(p.difficulty)}<b>${ptsText(p.points)}</b></div>
      ${f && f.proof ? `<div class="compare" id="compare">
          <figure><img src="${esc(p.image)}" alt="Photo ${numOf(p.id)}"><figcaption>The photo</figcaption></figure>
          <figure><img src="${esc(f.proof)}" alt="Your team's picture"><figcaption>Your team's picture${f.player_name ? ' · ' + esc(f.player_name) : ''}</figcaption></figure>
        </div>` : `<img class="full" src="${esc(p.image)}" alt="Photo ${numOf(p.id)}">`}
      <h2 class="detail-title">#${numOf(p.id)}${p.title ? ' · ' + esc(p.title) : ''}</h2>
      ${(f && f.proof) || others.length ? `<p class="muted small">${f && f.proof ? 'Tap the pictures to see them bigger.' : ''}${others.length ? ` Also found by ${others.map((t) => esc(t.name)).join(', ')}.` : ''}</p>` : ''}
      ${p.hint ? `<div class="note info"><b>Hint:</b> ${esc(p.hint)}</div>` : ''}
      <div class="action stack">${action}</div>`;
    $('#backBtn').onclick = () => closeDetail();
    const sb = $('#starBtn'); if (sb) sb.onclick = () => setStar(p.id, !isStar(p.id));
    const cmp = $('#compare'); if (cmp) cmp.onclick = () => cmp.classList.toggle('big');
    const start = (replace, withPic) => {
      S.warm = snap ? null : getFix(15000, 20); S.pending = { photo_id: p.id, replace };
      if (withPic) { $('#cam').value = ''; $('#cam').click(); } else checkIn(null);
    };
    const fb = $('#foundBtn'); if (fb) fb.onclick = () => start(false, true);
    const nb = $('#noPicBtn'); if (nb) nb.onclick = () => start(false, false);
    const ab = $('#againBtn');
    if (ab) ab.onclick = () => {
      sheet(`<div class="emoji">🔁</div><h2>Send #${numOf(p.id)} again?</h2><p class="muted">${snap ? "Your team's new picture replaces the old one." : "Your team's new picture and location replace the old one. Only the newest one counts."}</p>
        <button class="btn-primary btn-big" id="againYes">Take a new picture</button><button class="btn-big" data-close>Cancel</button>`);
      $('#againYes').onclick = () => { $('#sheet')?.remove(); start(true, true); };
    };
  }

  // Snap Judgment, after the results: every team's picture for this prompt, and your one vote.
  function renderGallery(p, el) {
    const pics = S.data.finds.filter((f) => f.photo_id === p.id && f.proof);
    const myVote = store.get('vote:' + S.data.game.id);
    const team = (id) => S.data.teams.find((t) => t.id === id) || { name: '', color: '#666' };
    el.innerHTML = `
      <div class="detail-top"><button class="btn-small" id="backBtn">← Back</button><span class="grow"></span><b>${ptsText(p.points)}</b></div>
      <h2 class="detail-title">${esc(p.title || '#' + numOf(p.id))}</h2>
      <p class="muted small">You have one vote in this game, for another team's picture. Each vote is a point. You can move it.</p>
      ${pics.length ? pics.map((f) => {
        const t = team(f.team_id), mine = f.team_id === S.data.me.team_id;
        return `<figure class="gal"><img src="${esc(f.proof)}" alt="${esc(t.name)} team's picture" loading="lazy">
          <figcaption><span class="swatch" style="background:${esc(t.color)}"></span><b>${esc(t.name)}</b>${f.player_name ? ' · ' + esc(f.player_name) : ''}<span class="grow"></span>${f.votes ? `<b>${f.votes} vote${f.votes === 1 ? '' : 's'}</b>` : ''}</figcaption>
          ${mine ? '' : myVote === f.id ? '<div class="note good"><b>✓ Your vote</b></div>' : S.kind === 'bingo' ? '' : `<button class="btn-primary" data-vote="${esc(f.id)}">Vote for this one</button>`}</figure>`;
      }).join('') : '<div class="note info">Nobody sent a picture for this one.</div>'}`;
    $('#backBtn').onclick = () => closeDetail();
    el.querySelectorAll('[data-vote]').forEach((b) => b.onclick = async () => {
      b.disabled = true;
      try { await api('/api/vote', { find_id: b.dataset.vote }); store.set('vote:' + S.data.game.id, b.dataset.vote); await poll(true); renderDetail(); }
      catch (e) { if (!e.handled) alert(e.message); b.disabled = false; }
    });
  }

  // ---------- check-in ----------
  function onPhotoTaken(ev) {
    const file = ev.target.files[0];
    if (file && S.pending?.land) landClaim(file); else if (file && S.pending) checkIn(file);
  }

  async function checkIn(file) {
    const snap = noLoc();
    sheet(snap ? '<div class="spinner"></div><h2>Sending…</h2>' : `<div class="spinner"></div><h2>Getting your location…</h2><p class="muted">Hold still for a few seconds.</p>`);
    let proof = null;
    if (file) proof = await shrink(file, 900, 0.6).catch(() => null);
    let fix;
    if (snap) fix = { lat: null, lng: null, acc: null }; // judged by people, not by where you stood
    else try { fix = await S.warm; } catch {
      // Fall back to a recent background fix, then one more try, before giving up.
      if (S.fix && Date.now() - S.fix.at < 90000) fix = S.fix;
      else fix = await getFix(10000, 50).catch(() => null);
    }
    if (!fix && S.locDenied) { showLocHelp(); return; }
    if (!fix) {
      sheet(`<div class="emoji">📍</div><h2>We couldn't find your location</h2>
        <p class="muted">Make sure Location is on for this website, step out from under any awning, and try again.</p>
        <button class="btn-primary btn-big" data-close>OK</button>`);
      return;
    }
    // "at" is in server time so a check-in sent late (no signal) still counts if it was taken before the end.
    const attempt = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), photo_id: S.pending.photo_id, lat: fix.lat, lng: fix.lng, acc: fix.acc, replace: S.pending.replace ? 1 : 0, proof: proof ? await blobToDataUrl(proof) : null, at: Date.now() + S.offset, round: S.data.game.started_at || 0 };
    send(attempt);
  }

  async function send(attempt, fromQueue) {
    const fd = new FormData();
    fd.append('photo_id', attempt.photo_id);
    fd.append('lat', attempt.lat); fd.append('lng', attempt.lng); fd.append('acc', attempt.acc ?? '');
    fd.append('replace', attempt.replace ? '1' : '0');
    fd.append('at', Math.round(attempt.at));
    if (attempt.proof) fd.append('proof', dataUrlToBlob(attempt.proof), 'proof.jpg');
    let r;
    try { r = await api('/api/checkin', fd, { timeout: 30000 }); } catch (e) {
      if (e.handled) return true;
      if (e.server) { sheet(`<div class="emoji">😕</div><h2>${esc(e.message)}</h2><button class="btn-primary btn-big" data-close>OK</button>`); return true; }
      if (!fromQueue) {
        const q = store.get('queue', []);
        q.push(attempt);
        // If the phone's storage is full, save it without the picture rather than lose it.
        let saved = store.set('queue', q);
        if (!saved) { q[q.length - 1] = { ...attempt, proof: null }; saved = store.set('queue', q); }
        sheet(saved
          ? `<div class="emoji">📶</div><h2>No signal right now</h2><p class="muted">We saved your photo and location and will send them once you're back online. Keep hunting!</p><button class="btn-primary btn-big" data-close data-back>OK</button>`
          : `<div class="emoji">📶</div><h2>No signal right now</h2><p class="muted">We couldn't save this one. Try again when you have signal.</p><button class="btn-primary btn-big" data-close>OK</button>`);
        renderAll(true);
      }
      return false;
    }
    showResult(r, attempt, fromQueue);
    poll(true);
    return true;
  }

  async function flushQueue() {
    if (S.flushing || !store.get('queue', []).length) return;
    S.flushing = true;
    try {
      for (;;) {
        const next = store.get('queue', [])[0];
        if (!next) break;
        // Saved before the admin reset the game: that round is over, so drop it.
        if (S.data && next.round !== undefined && next.round !== (S.data.game.started_at || 0)) {
          store.set('queue', store.get('queue', []).filter((a) => a.id !== next.id));
          continue;
        }
        const ok = await send(next, true);
        if (!ok) break;
        // Re-read before removing, in case a new check-in was queued while this one was sending.
        store.set('queue', store.get('queue', []).filter((a) => (a.id || a.at) !== (next.id || next.at)));
      }
    } finally { S.flushing = false; renderAll(true); }
  }

  function showResult(r, attempt, fromQueue) {
    // Sent from the offline queue: don't pop a sheet over whatever the player is doing now.
    if (fromQueue) {
      const n = numOf(attempt.photo_id);
      if (r.result === 'submitted') toast('#00933c', `<b>Sent!</b> Photo #${n} went through.`);
      else if (r.result === 'found' || r.result === 'finished') toast('#00933c', '<b>Found it!</b> That was the spot.');
      else if (r.result === 'far') toast('#666', 'That was not the spot. Keep looking.');
      else if (r.result === 'already') toast('#666', `Photo #${n}: a teammate already sent this one.`);
      else if (r.result === 'ended') toast('#ee352e', `Photo #${n} arrived too late. The game is over.`);
      return;
    }
    const back = '<button class="btn-primary btn-big" data-close data-back>Back to photos</button>';
    const msgs = {
      submitted: `<div class="emoji">📸</div><h1>Sent!</h1><p class="muted">${r.full ? 'That fills the whole card. Game over!' : S.kind === 'bingo' ? `Square filled. ${r.lines ? `Your team has ${r.lines} line${r.lines > 1 ? 's' : ''}.` : 'A full row, column or diagonal makes a line.'}` : S.kind === 'snap' ? 'Your picture is in. Everyone votes on the pictures when time is up.' : "Your picture and location are in. You'll find out what counted when the results are revealed at the end."}</p>${back}`,
      already: `<div class="emoji">✅</div><h2>Your team already sent this one.</h2><p class="muted">Only one answer per team counts. Sending yours replaces your teammate's, even if theirs was right.</p>
        ${back}<button class="btn-big" id="replaceBtn">Send mine instead</button>`,
      found: `<div class="emoji">📍</div><h1>That's the spot!</h1><p class="muted">${r.done} of ${r.total} found. Here comes the next one.</p><button class="btn-primary btn-big" data-close>Next photo</button>`,
      finished: `<div class="emoji">🏁</div><h1>You reached the end!</h1><p class="muted">That was the last photo.</p><button class="btn-primary btn-big" data-close>OK</button>`,
      far: `<div class="emoji">🧭</div><h2>Not here yet</h2><p class="muted">Stand right where the photo was taken, then try again.</p><button class="btn-primary btn-big" data-close>Keep looking</button>`,
      not_started: `<div class="emoji">⏰</div><h2>The game hasn't started yet.</h2><button class="btn-primary btn-big" data-close>OK</button>`,
      ended: `<div class="emoji">🏁</div><h2>The game is over.</h2><p class="muted">Head back to home base!</p><button class="btn-primary btn-big" data-close>OK</button>`,
    };
    sheet(msgs[r.result] || `<div class="emoji">😕</div><h2>Something went wrong. Please try again.</h2><button class="btn-primary btn-big" data-close>OK</button>`);
    if (r.result === 'submitted' || r.result === 'found' || r.result === 'finished') confetti();
    const rb = $('#replaceBtn');
    if (rb) rb.onclick = () => { sheet('<div class="spinner"></div><h2>Sending…</h2>'); send({ ...attempt, replace: 1 }); };
  }

  function sheet(html) {
    let o = $('#sheet');
    if (!o) { o = document.createElement('div'); o.id = 'sheet'; document.body.appendChild(o); }
    o.className = 'sheet'; // drop extras ("tall", "tour") left by the last sheet
    o.innerHTML = `<div class="panel stack">${html}</div>`;
    o.querySelectorAll('[data-close]').forEach((b) => b.onclick = () => { o.remove(); if (b.hasAttribute('data-back') && S.detail) closeDetail(); });
  }

  // ---------- images ----------
  async function shrink(file, max, quality) {
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
      src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    }
    const w = src.width, h = src.height, k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
  }
  const blobToDataUrl = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
  function dataUrlToBlob(u) {
    const [head, b64] = u.split(','); const bin = atob(b64); const a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: head.match(/:(.*?);/)[1] });
  }

  // ---------- scores ----------
  // During the game: how many photos each team and person has sent. After the reveal: points.
  function renderScores() {
    const el = $('#vScores');
    const g = S.data.game, show = revealed();
    const winner = show && S.data.teams[0];
    const roster = (t) => (t.roster || []).length
      ? `<div class="roster">${t.roster.map((p) => `<span>${esc(p.name)} <b>${p.submitted}</b></span>`).join('')}</div>`
      : '<div class="small muted">No players yet</div>';
    el.innerHTML = `
      ${winner ? `<div class="winner" style="background:${esc(winner.color)}"><h1>🏆 ${esc(winner.name)} team wins!</h1><p>${winner.score} points${S.data.teams[1]?.score === winner.score ? ' · tied, but got there first' : ''}</p></div>` : ''}
      ${!show && S.kind === 'land' ? '<div class="note info notes"><b>The map so far.</b> Each number is how many squares a team holds right now.</div>' : !show && S.data.bingo ? '<div class="note info notes"><b>The cards so far.</b> Each number is how many squares a team has filled.</div>' : !show && S.data.trail ? '<div class="note info notes"><b>The race so far.</b> Each number is how many photos a team has found.</div>' : !show ? `<div class="note info notes">🤫 <b>Points are secret until the end.</b> ${g.status === 'ended' ? 'The results will be revealed at home base.' : 'For now you can see how many photos everyone has sent.'}</div>` : ''}
      <div class="card">
        <h2>${show ? 'Final scores' : S.kind === 'land' ? 'Squares held' : S.data.bingo ? 'Squares filled' : S.data.trail ? 'Photos found' : 'Photos sent'}</h2>
        ${S.data.teams.map((t, i) => `
          <div class="score-row ${t.id === S.data.me.team_id ? 'me' : ''}">
            ${show ? `<span class="rank">${i + 1}</span>` : ''}
            <span class="bullet" style="background:${esc(t.color)}">${esc(t.name[0])}</span>
            <div class="grow">
              <b class="name">${esc(t.name)}</b>
              ${roster(t)}
              ${show ? `<div class="counts">
                ${[1, 2, 3].map((d) => `<span><span class="bullet d${d}">${'EMH'[d - 1]}</span>${t.by_diff?.[d - 1] ?? 0}</span>`).join('')}
                <span class="muted">${t.found} of ${t.submitted} counted</span>
              </div>` : ''}
            </div>
            <span class="pts">${show ? t.score : t.submitted}<small>${show ? 'pts' : 'sent'}</small></span>
          </div>`).join('')}
      </div>
      <p class="muted small scores-foot">You're playing as <b>${esc(S.data.me.name)}</b>.</p>`;
  }

  // ---------- map ----------
  function loadLeaflet() {
    if (window.L) return Promise.resolve();
    if (S.leafletLoading) return S.leafletLoading;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/vendor/leaflet.css'; document.head.appendChild(css);
    S.leafletLoading = new Promise((res, rej) => { const s = document.createElement('script'); s.src = '/vendor/leaflet.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    return S.leafletLoading;
  }

  async function openMap() {
    locTick();
    try { await loadLeaflet(); } catch { $('#mapNote').innerHTML = '<div class="note">The map needs a signal to load. Try again in a moment.</div>'; return; }
    if (!S.map) {
      S.map = L.map('map', { zoomControl: false, attributionControl: true, zoomSnap: 0.25 }).setView([40.728, -74.005], 15);
      L.control.zoom({ position: 'topright' }).addTo(S.map);
      addBaseMap(S.map);
      S.layers = { area: L.layerGroup().addTo(S.map), trail: L.layerGroup().addTo(S.map), pins: L.layerGroup().addTo(S.map), mates: L.layerGroup().addTo(S.map), me: L.layerGroup().addTo(S.map) };
      S.mapFitted = false;
    }
    setTimeout(() => {
      S.map.invalidateSize();
      updateMap();
      if (!S.mapFitted && S.data?.game.boundary) { fitArea(); S.mapFitted = true; }
    }, 80);
  }

  function updateMap() {
    if (!S.map || !S.data) return;
    const { area, pins } = S.layers;
    area.clearLayers(); pins.clearLayers();
    const b = S.data.game.boundary;
    if (b) {
      // Dim everything outside the play area.
      L.polygon([[[-85, -180], [-85, 180], [85, 180], [85, -180]], b], { stroke: false, fillColor: '#000', fillOpacity: 0.3, interactive: false }).addTo(area);
      L.polygon(b, { color: '#e8590c', weight: 4, fill: false, interactive: false }).addTo(area);
    }
    const h = S.data.game.home;
    if (h) {
      const hd = homeDist();
      L.marker([h.lat, h.lng], { icon: L.divIcon({ className: '', html: '<div class="home-pin">🏠</div>', iconSize: [34, 34], iconAnchor: [17, 17] }), zIndexOffset: 800 })
        .bindTooltip(esc(h.label), { permanent: true, direction: 'bottom', offset: [0, 14], className: 'home-label' })
        .bindPopup(`<b>🏠 ${esc(h.label)}</b>${hd != null ? `<br>${distText(hd)} from you` : ''}<br><a href="${directionsUrl(h)}" target="_blank" rel="noopener">Walking directions</a>`)
        .addTo(area);
    }
    $('#homeBtn').classList.toggle('hidden', !h);
    const team = myTeam(), color = team?.color || '#2f855a';
    $('#mapKey').innerHTML = `${h ? `<div><span class="key-home">🏠</span> ${esc(h.label)}</div>` : ''}<div><span class="swatch" style="background:#0039a6"></span> You + your trail</div>
      <div><span class="swatch" style="background:${esc(color)};outline:2px solid #fff;outline-offset:-4px"></span> Teammates</div>
      <div><span class="key-pin" style="background:${esc(color)}">✓</span> Sent by your team</div>`;
    // Spots where your team sent photos, marked with a check.
    const icon = (txt, cls = '') => L.divIcon({ className: '', html: `<div class="find-pin ${cls}" style="background:${esc(color)}">${txt}</div>`, iconSize: [24, 24] });
    S.data.finds.filter((f) => f.team_id === S.data.me.team_id && f.lat != null).forEach((f) => {
      const p = S.data.photos.find((x) => x.id === f.photo_id);
      const mark = revealed() ? (f.counted ? '✓' : '✕') : '✓';
      L.marker([f.lat, f.lng], { icon: icon(mark, revealed() && !f.counted ? 'miss' : '') })
        .bindPopup(`<img src="${esc(p?.thumb)}" data-open="${esc(p?.id)}" style="width:150px;border-radius:6px;margin-bottom:4px;cursor:zoom-in"><b>#${numOf(f.photo_id)}</b> · ${esc(f.player_name || '')} · ${timeText(f.created_at)}`).addTo(pins);
    });
    drawTrail(); updateMates(); updateMe();
  }

  // Strava-style line of where this phone has walked during the game.
  function drawTrail() {
    if (!S.map || !S.data) return;
    const t = store.get(trailKey(), []);
    const line = t.length > 1 ? t : [];
    if (!S.trailLine) {
      S.trailCase = L.polyline([], { color: '#fff', weight: 8, opacity: 0.9, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(S.layers.trail);
      S.trailLine = L.polyline([], { color: '#0039a6', weight: 4, opacity: 0.9, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(S.layers.trail);
    }
    S.trailCase.setLatLngs(line); S.trailLine.setLatLngs(line);
  }

  // Teammates' last known spots (sent every ~25 seconds while their app is open).
  function updateMates() {
    if (!S.map || !S.data) return;
    const layer = S.layers.mates; layer.clearLayers();
    const color = myTeam()?.color || '#2f855a', nowMs = Date.now() + S.offset;
    (S.data.mates || []).forEach((m) => {
      const mins = Math.round((nowMs - m.seen_at) / 60000), stale = mins >= 5;
      L.marker([m.lat, m.lng], { icon: L.divIcon({ className: '', html: `<div class="player-pin ${stale ? 'stale' : ''}" style="background:${esc(color)}"></div>`, iconSize: [18, 18] }), zIndexOffset: 500 })
        .bindTooltip(`${esc(m.name)}${stale ? ` · ${mins} min ago` : ''}`, { permanent: true, direction: 'top', offset: [0, -9], className: 'mate-label' })
        .addTo(layer);
    });
  }

  function fitArea() { if (S.map && S.data?.game.boundary) S.map.fitBounds(S.data.game.boundary, { padding: [12, 12] }); }

  function updateMe() {
    if (!S.map || !S.fix) return;
    const me = S.layers.me; me.clearLayers();
    if (S.fix.acc > 15) L.circle([S.fix.lat, S.fix.lng], { radius: S.fix.acc, color: '#0039a6', weight: 1, opacity: 0.4, fillOpacity: 0.08, interactive: false }).addTo(me);
    L.marker([S.fix.lat, S.fix.lng], { icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18] }), interactive: false, zIndexOffset: 1000 }).addTo(me);
  }

  // ---------- confetti ----------
  function confetti() {
    const c = document.createElement('canvas'); c.id = 'confetti'; document.body.appendChild(c);
    c.width = innerWidth; c.height = innerHeight;
    const ctx = c.getContext('2d');
    const colors = ['#e8590c', '#fccc0a', '#00933c', '#ee352e', '#0039a6', '#8b4513'];
    const bits = Array.from({ length: 140 }, () => ({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * 0.5, vx: (Math.random() - 0.5) * 4, vy: 2 + Math.random() * 4, r: Math.random() * 6.28, s: 6 + Math.random() * 6, col: colors[(Math.random() * colors.length) | 0] }));
    const start = performance.now();
    (function frame(tm) {
      ctx.clearRect(0, 0, c.width, c.height);
      bits.forEach((b) => { b.x += b.vx; b.y += b.vy; b.vy += 0.05; b.r += 0.1; ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.col; ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); ctx.restore(); });
      if (tm - start < 3000) requestAnimationFrame(frame); else c.remove();
    })(start);
  }

  // ---------- boot ----------
  if (S.token) startGame(); else showJoin();
})();
