/* ==========================================
   UniCircle — alumni network
   SPA Router & Dynamic Fallback Controller (Jun 2026)
   ========================================== */

document.addEventListener('DOMContentLoaded', () => {
  // Route → on-demand HTML partial. Each page is fetched lazily and cached, so
  // the initial JS payload stays small (templates no longer inlined in this file).
  const routes = {
    feed: 'components/feed.html',
    network: 'components/network.html',
    uni: 'components/uni.html',
    events: 'components/events.html',
    jobs: 'components/jobs.html',
    mentoring: 'components/mentoring.html',
    profile: 'components/profile.html',
    'pbl-hub': 'components/pbl-hub.html',
    map: 'components/map.html',
    benefits: 'components/benefits.html',
    explore: 'components/explore.html',
    notifications: 'components/notifications.html',
    office: 'components/office.html',
    landing: 'components/landing.html'
  };
  // `#page?key=value` → page name + params (e.g. #network?q=finance&city=Berlin).
  // Page modules read the params from window.UCP.params().
  function parseHash() {
    const raw = window.location.hash.replace(/^#/, '');
    const i = raw.indexOf('?');
    return { page: i < 0 ? raw : raw.slice(0, i), params: new URLSearchParams(i < 0 ? '' : raw.slice(i + 1)) };
  }
  window.UCP = window.UCP || {};
  window.UCP.params = () => parseHash().params;
  const pageCache = {};
  async function fetchPage(name) {
    if (pageCache[name] != null) return pageCache[name];
    const res = await fetch(routes[name] + '?v=18');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    pageCache[name] = html;
    return html;
  }

  // The one authenticated app shell: a dark-nuance side rail (Design System §5).
  // Every signed-in page is rendered inside it; only the main column swaps.
  // The menu is on the RIGHT (content left, navigation + messages right) and its
  // dots are real nodes of the constellation behind it (see js/uc-constellation.js).
  const RAIL_ITEMS = [
    ['feed', 'Feed', '235'], ['explore', 'Explore', '210'], ['notifications', 'Notifications', '15'], ['network', 'Network', '275'],
    ['uni', 'University Area', '220'], ['uni?u=maastricht', 'Maastricht University', '230', 'sub'],
    ['map', 'Map', '25'], ['mentoring', 'Mentor & Tutor', '45'],
    ['events', 'Events', '305'], ['pbl-hub', 'Case Hub', '145'],
    ['jobs', 'Jobs', '185'], ['benefits', 'Why UniCircle', '90'], ['profile', 'My profile', '260']
  ];
  // Phone / tablet (<= 860 px, also the Android app): the rail becomes a dark bottom tab bar with these
  // four tabs + More; Notifications, Messages and Jev move to a dark top app bar. Desktop is unchanged.
  const TABS = ['feed', 'explore', 'network', 'events'];
  const ICON = {
    bell: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1z"/></svg>',
    chat: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2z"/></svg>',
    home: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3z"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM16 16l5 5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M12 4v16M4 12h16"/></svg>',
    people: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm7.5 0a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM1 20c0-3.3 3.6-6 8-6s8 2.7 8 6v1H1zm16.5 1v-1c0-1.9-.8-3.6-2.2-4.9 3.6.3 6.7 2.4 6.7 4.9v1z"/></svg>',
    cal: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7 2h2v2h6V2h2v2h3a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3zm-2 7v10h14V9z"/></svg>',
    bag: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M9 3h6a2 2 0 0 1 2 2v2h4a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1h4V5a2 2 0 0 1 2-2zm0 4h6V5H9z"/></svg>',
    menu: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16"/></svg>',
    mic: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>'
  };
  // The app bar's buttons forward to the rail's own buttons (data-proxy) and mirror their badges (data-mirror),
  // so chat, notifications and voice keep one source of truth.
  function appbarHtml(active) {
    const onN = active === 'notifications';
    return '<header class="uc-appbar">'
      + '<a class="uc-appbar-brand" href="#feed" aria-label="UniCircle home"><img src="assets/img/logo-u-badge-128.png" alt="" width="36" height="36"><span class="uc-serif">UniCircle</span></a>'
      + '<form class="uc-appbar-search" role="search" data-appbar-search><label class="uc-feed-sr" for="uc-appbar-q">Search the circle</label>'
      + '<input id="uc-appbar-q" name="q" type="search" maxlength="80" placeholder="Search people, posts, #tags…" autocomplete="off"></form>'
      + '<div class="uc-appbar-actions">'
      + '<button type="button" class="uc-appbar-create" data-create>' + ICON.plus + '<span>Create post</span></button>'
      + '<a class="uc-appbar-btn' + (onN ? ' active' : '') + '" href="#notifications" aria-label="Notifications"' + (onN ? ' aria-current="page"' : '') + '>' + ICON.bell
      + '<span class="uc-rail-badge" data-mirror="uc-rail-notif-badge" hidden>0</span></a>'
      + '<button type="button" class="uc-appbar-btn" data-proxy="uc-rail-msgs" aria-label="Messages">' + ICON.chat
      + '<span class="uc-rail-badge" data-mirror="uc-rail-badge" hidden>0</span></button>'
      + '<button type="button" class="uc-appbar-btn" data-proxy="uc-rail-jev" data-mirror-pressed="uc-rail-jev" aria-pressed="false" aria-label="Talk to Jev, the assistant">' + ICON.mic + '</button>'
      + '</div></header>';
  }
  // Desktop (> 860 px): a slim dark icon sidebar on the LEFT, in the rail's design. The rail on the right is unchanged.
  function initials(name) {
    return String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';
  }
  function leftbarHtml(active) {
    const me = (window.UC && window.UC.state && window.UC.state.user) || {};
    const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const link = (route, label, icon, hue, extra) => '<a href="#' + route + '" class="uc-lb-btn' + (active === route ? ' active" aria-current="page' : '') + '" style="--h:' + hue + '" aria-label="' + label + '" data-tip="' + label + '">'
      + icon + (extra || '') + '</a>';
    return '<nav class="uc-leftbar" aria-label="Quick menu">'
      + '<a class="uc-lb-logo" href="#feed" aria-label="UniCircle home"><img src="assets/img/logo-u-badge-128.png" alt="" width="40" height="40"></a>'
      + link('feed', 'Feed', ICON.home, 235)
      + link('explore', 'Explore', ICON.search, 210)
      + link('notifications', 'Notifications', ICON.bell, 15, '<span class="uc-rail-badge" data-mirror="uc-rail-notif-badge" hidden>0</span>')
      + '<button type="button" class="uc-lb-btn" style="--h:25" data-proxy="uc-rail-msgs" aria-label="Messages" data-tip="Messages">' + ICON.chat
      + '<span class="uc-rail-badge" data-mirror="uc-rail-badge" hidden>0</span></button>'
      + '<button type="button" class="uc-lb-btn" style="--h:150" data-create aria-label="Create a post" data-tip="Create a post">' + ICON.plus + '</button>'
      + link('network', 'Network', ICON.people, 275)
      + link('events', 'Events', ICON.cal, 305)
      + link('jobs', 'Jobs', ICON.bag, 185)
      + '<a href="#profile" class="uc-lb-btn uc-lb-me' + (active === 'profile' ? ' active" aria-current="page' : '') + '" aria-label="My profile" data-tip="My profile"><span class="uc-lb-avatar" aria-hidden="true">' + esc(initials(me.name)) + '</span></a>'
      + '<span class="uc-lb-spacer"></span>'
      + '<button type="button" class="uc-lb-btn" data-more-toggle aria-expanded="false" aria-controls="uc-more-sheet" aria-label="More pages" data-tip="More">' + ICON.menu + '</button>'
      + '</nav>';
  }
  function footbarHtml() {
    return '<footer class="uc-footbar"><nav aria-label="About UniCircle">'
      + '<a href="about.html">About</a><a href="#benefits">Why UniCircle</a><a href="privacy.html">Privacy</a>'
      + '<a href="mailto:hello@unicircle.eu">Contact</a></nav>'
      + '<span class="uc-footbar-copy">© 2026 UniCircle · alumni network</span></footer>';
  }
  function moreSheetHtml(active) {
    const me = window.UC && window.UC.state && window.UC.state.user;
    const items = (me && me.office_admin ? RAIL_ITEMS.concat([['office', 'Alumni office', '330']]) : RAIL_ITEMS)
      .filter((it) => TABS.indexOf(it[0]) < 0 && it[0] !== 'notifications');
    return '<div class="uc-more-sheet" id="uc-more-sheet" hidden><nav class="uc-more-grid" aria-label="More pages">'
      + items.map((it) => '<a href="#' + it[0] + '" class="uc-rail-link' + (active === it[0] ? ' active" aria-current="page' : '') + '" style="--h:' + it[2] + '">'
        + '<span class="uc-rail-dot" aria-hidden="true"></span>' + it[1] + '</a>').join('')
      + '<button type="button" class="uc-rail-link" data-proxy="uc-dash-signout">← Sign out</button>'
      + '</nav></div>';
  }
  function railHtml(active) {
    // The alumni-office console shows only for members with the server-owned office_admin flag
    // (the server checks the flag again on every /api/uc/office call).
    const me = window.UC && window.UC.state && window.UC.state.user;
    const items = me && me.office_admin ? RAIL_ITEMS.concat([['office', 'Alumni office', '330']]) : RAIL_ITEMS;
    const links = items.map(function (it) {
      // A sub-item (it[3] === 'sub', e.g. one university under University Area) is the active entry for
      // its route; its parent then shows as open instead of active.
      const route = it[0].split('?')[0], hasSub = items.some((x) => x[3] === 'sub' && x[0].split('?')[0] === it[0]);
      const on = active === route && !hasSub;
      return '<a href="#' + it[0] + '" class="uc-rail-link' + (it[3] === 'sub' ? ' uc-rail-sub' : '') + (TABS.indexOf(it[0]) >= 0 ? ' uc-tab' : '') + (on ? ' active' : '') + (hasSub && active === route ? ' uc-rail-open' : '') + '" data-route="' + it[0] + '"'
        + ' style="--h:' + it[2] + '"' + (on ? ' aria-current="page"' : '') + '>'
        + '<span class="uc-rail-dot" aria-hidden="true"></span>' + it[1]
        + (it[0] === 'notifications' ? '<span class="uc-rail-badge" id="uc-rail-notif-badge" hidden>0</span>' : '') + '</a>';
    }).join('');
    return '<nav class="uc-rail" aria-label="Primary">'
      + '<canvas class="uc-rail-canvas" aria-hidden="true"></canvas>'
      + '<div class="uc-rail-inner">'
      + '<a class="uc-rail-brand" href="#feed" aria-label="UniCircle home"><img src="assets/img/logo-u-badge-256.png" alt="" width="56" height="56"><span class="uc-serif">UniCircle</span></a>'
      + links
      + '<button type="button" class="uc-rail-link uc-rail-more' + (TABS.indexOf(active) < 0 ? ' active' : '') + '" aria-expanded="false" aria-controls="uc-more-sheet" style="--h:45">'
      + '<span class="uc-rail-dot" aria-hidden="true"></span>More</button>'
      + '<button type="button" class="uc-rail-link" id="uc-rail-msgs" data-route="messages" style="--h:25">'
      + '<span class="uc-rail-dot" aria-hidden="true"></span>Messages<span class="uc-rail-badge" id="uc-rail-badge" hidden>0</span></button>'
      + '<button type="button" class="uc-rail-link uc-jev-btn" id="uc-rail-jev" aria-pressed="false" aria-label="Talk to Jev, the assistant (shortcut V)" aria-keyshortcuts="v" style="--h:200"><svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>Jev</button>'
      + '<div class="uc-rail-spacer"></div>'
      + '<div class="uc-rail-dock" id="uc-dock" aria-label="Recent conversations"></div>'
      + '<button type="button" class="uc-rail-link" id="uc-dash-signout">← Sign out</button>'
      + '</div></nav>';
  }

  // Mount the rail constellation: anchors = the menu dots, hover draws a line to the
  // active dot, click sends a pulse along it. Anchor positions are re-measured on resize.
  let _railFx = null, _railRO = null;
  function mountRailFx(active) {
    if (_railFx) { _railFx.destroy(); _railFx = null; }
    if (_railRO) { _railRO.disconnect(); _railRO = null; }
    const rail = document.querySelector('.uc-rail');
    const canvas = rail && rail.querySelector('.uc-rail-canvas');
    if (!rail || !canvas || !window.UCConstellation) return;
    if (window.matchMedia('(max-width: 860px)').matches) return; // bottom bar: no canvas
    _railFx = window.UCConstellation.mount(canvas, {
      count: 46, wash: null, ink: '250,249,246', linkAlpha: 0.10, linkDist: 76, linkEvery: 2,
      pull: null, pointerRadius: 150, speed: 0.7, thread: true, anchorAlpha: 0.30,
      palette: (window.UCTheme && window.UCTheme.palette(0.74)) || ['oklch(0.74 0.14 235)', 'oklch(0.74 0.14 275)', 'oklch(0.74 0.14 305)', 'oklch(0.74 0.14 185)'],
      alpha: [0.35, 0.7]
    });
    if (!_railFx) return;
    const measure = () => {
      const box = canvas.getBoundingClientRect();
      const list = [];
      rail.querySelectorAll('.uc-rail-link[data-route]').forEach((a) => {
        const d = a.querySelector('.uc-rail-dot'); if (!d) return;
        const r = d.getBoundingClientRect();
        list.push({ id: a.dataset.route, hue: parseInt(a.style.getPropertyValue('--h'), 10) || 275,
          x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 });
      });
      _railFx.setAnchors(list);
    };
    measure();
    _railFx.setActive(active);
    if (window.ResizeObserver) { _railRO = new ResizeObserver(measure); _railRO.observe(rail); }
    rail.querySelector('.uc-rail-inner').addEventListener('scroll', measure, { passive: true });
    rail.querySelectorAll('.uc-rail-link[data-route]').forEach((a) => {
      a.addEventListener('pointerenter', () => _railFx && _railFx.hover(a.dataset.route));
      a.addEventListener('focus', () => _railFx && _railFx.hover(a.dataset.route));
      a.addEventListener('pointerleave', () => _railFx && _railFx.hover(null));
      a.addEventListener('blur', () => _railFx && _railFx.hover(null));
      a.addEventListener('click', () => { if (_railFx && a.dataset.route !== active) _railFx.pulse(active, a.dataset.route, 280); });
    });
  }

  // Phone / tablet bars: forward clicks to the rail's buttons, mirror badges and Jev's pressed state, More sheet.
  let _mirrorObs = [];
  function wireMobileBars() {
    _mirrorObs.forEach((o) => o.disconnect()); _mirrorObs = [];
    document.querySelectorAll('[data-proxy]').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault(); closeMore(true);
      const t = document.getElementById(b.getAttribute('data-proxy')); if (t) t.click();
    }));
    const sync = (el) => {
      const src = document.getElementById(el.getAttribute('data-mirror')); if (!src) return;
      if (el.textContent !== src.textContent) el.textContent = src.textContent;
      el.hidden = src.hidden;
    };
    document.querySelectorAll('[data-mirror]').forEach((el) => {
      const src = document.getElementById(el.getAttribute('data-mirror')); if (!src) return;
      sync(el);
      const o = new MutationObserver(() => sync(el));
      o.observe(src, { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true });
      _mirrorObs.push(o);
    });
    document.querySelectorAll('[data-mirror-pressed]').forEach((el) => {
      const src = document.getElementById(el.getAttribute('data-mirror-pressed')); if (!src) return;
      const s2 = () => el.setAttribute('aria-pressed', src.getAttribute('aria-pressed') || 'false');
      s2();
      const o = new MutationObserver(s2); o.observe(src, { attributes: true, attributeFilter: ['aria-pressed'] }); _mirrorObs.push(o);
    });
    document.querySelectorAll('[data-create]').forEach((b) => b.addEventListener('click', () => {
      const focus = (n) => { const t = document.getElementById('uc-feed-text'); if (t) { t.focus(); t.scrollIntoView({ block: 'center' }); } else if (n > 0) setTimeout(() => focus(n - 1), 150); };
      if (parseHash().page !== 'feed') window.location.hash = '#feed';
      focus(20);
    }));
    document.querySelector('[data-appbar-search]')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = (e.target.q.value || '').trim();
      window.location.hash = '#explore' + (q ? '?q=' + encodeURIComponent(q) : '');
    });
    const sheet = document.getElementById('uc-more-sheet');
    if (!sheet) return;
    document.querySelectorAll('.uc-rail-more, [data-more-toggle]').forEach((m) => m.addEventListener('click', () => (sheet.hidden ? openMore(m) : closeMore())));
    sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('a')) closeMore(true); });
  }
  let _moreOpener = null;
  function openMore(opener) {
    const sheet = document.getElementById('uc-more-sheet');
    if (!sheet) return;
    _moreOpener = opener || document.querySelector('.uc-rail-more');
    sheet.hidden = false;
    document.querySelectorAll('.uc-rail-more, [data-more-toggle]').forEach((m) => m.setAttribute('aria-expanded', 'true'));
    const first = sheet.querySelector('a, button'); if (first) first.focus();
  }
  function closeMore(keepFocus) {
    const sheet = document.getElementById('uc-more-sheet');
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true;
    document.querySelectorAll('.uc-rail-more, [data-more-toggle]').forEach((m) => m.setAttribute('aria-expanded', 'false'));
    if (_moreOpener && !keepFocus) _moreOpener.focus();
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMore(); });

  // Common wiring for every shell page: profile, sign-out, header search.
  function initShell(pageName) {
    document.body.classList.add('uc-has-rail');
    mountRailFx(pageName);
    // "Messages" is not a route: it opens the chat panel.
    document.getElementById('uc-rail-msgs')?.addEventListener('click', (e) => {
      e.preventDefault();
      if (window.UC) window.UC.openChat();
    });
    if (window.UCChat && window.UCChat.mountDock) window.UCChat.mountDock(document.getElementById('uc-dock'));
    wireMobileBars();
    document.getElementById('uc-dash-signout')?.addEventListener('click', () => {
      try { localStorage.removeItem('uc_auth'); } catch (e) { /* ignore */ }
      window.location.hash = '';
      window.location.reload();
    });
    // Header search → the directory, carrying the query (#network?q=…).
    document.querySelector('[data-uc-search]')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = (e.target.querySelector('input')?.value || '').trim();
      window.location.hash = '#network' + (q ? '?q=' + encodeURIComponent(q) : '');
    });
    // Connect / Message / Accept-match → open the messages drawer.
    // (Page modules may handle these themselves; data-uc-peer targets a real member.)
    document.querySelectorAll('[data-uc-connect],[data-uc-message]').forEach((b) =>
      b.addEventListener('click', () => window.UC && window.UC.openChat(b.dataset.ucPeer || undefined)));
    // Edit-profile affordances → open the profile modal.
    document.querySelectorAll('[data-uc-profile]').forEach((b) =>
      b.addEventListener('click', () => window.UC && window.UC.openProfile()));
    // Personalise the profile screen from the signed-in user.
    const u = window.UC && window.UC.state && window.UC.state.user;
    if (u) {
      const nm = document.getElementById('uc-profile-name'); if (nm && u.name) nm.textContent = u.name;
      const hl = document.getElementById('uc-profile-headline'); if (hl && u.headline) hl.textContent = u.headline;
      const loc = document.getElementById('uc-profile-location'); if (loc && u.location) loc.textContent = u.location;
      const av = document.getElementById('uc-profile-initials');
      if (av && u.name) av.textContent = u.name.trim().split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase();
    }
    if (window.Iconify) window.Iconify.scan(appViewport);
  }


  const appViewport = document.getElementById('app-viewport');
  // "Try again" on a page that failed to load
  appViewport.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-uc-retry]');
    if (b) loadPage(b.getAttribute('data-uc-retry'));
  });
  const navItems = document.querySelectorAll('.nav-menu .nav-item[data-page]');

  // True once auth-ready and user is logged in — gates nav clicks
  let _navReady = false;

  // Initialize router
  function initRouter() {
    // Hash-change: only route when a user is authenticated
    window.addEventListener('hashchange', () => {
      if (!_navReady) return;
      const newPage = parseHash().page;
      if (routes[newPage]) loadPage(newPage);
    });

    // Navigation click handlers
    navItems.forEach(item => {
      item.addEventListener('click', () => {
        if (!_navReady) {
          // Guest clicks nav → the waitlist (public sign-up is closed)
          location.href = 'waitlist.html?ref=app-nav';
          return;
        }
        const targetPage = item.getAttribute('data-page');
        window.location.hash = `#${targetPage}`;
      });

      // Accessibility key support (Enter / Space)
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          item.click();
        }
      });
    });

    // The member's own accent colour lives in their owner-only user_settings row; the device
    // copy (UCTheme) paints first, this makes it follow them to another device.
    function syncAccentFromServer() {
      const u = window.UC && window.UC.state && window.UC.state.user;
      if (!u || !window.UCTheme || !window.UC.state.online || !/^[a-z0-9]{1,32}$/i.test(u.id)) return;
      window.UC.api('GET', '/api/collections/user_settings/records?perPage=1&filter=' + encodeURIComponent('user="' + u.id + '"'))
        .then((r) => {
          const row = r && r.items && r.items[0];
          // Stored as 1..360 for a chosen hue (360 = hue 0); 0 or empty = the default brand look.
          const v = row ? Number(row.accent_hue) : NaN;
          if (row && !isNaN(v)) window.UCTheme.set(v === 0 ? null : v % 360);
        }).catch(() => { /* collection not live yet: keep the device colour */ });
    }

    // unicircle.js dispatches 'uc:auth-ready' once bootSession() resolves
    document.addEventListener('uc:auth-ready', (e) => {
      if (e.detail && e.detail.user) {
        _navReady = true;
        syncAccentFromServer();
        const h = parseHash();
        let page = h.page;
        if (!routes[page] || page === 'landing') { page = 'feed'; window.location.hash = '#feed'; }
        loadPage(page);
      } else {
        _navReady = false;
        loadPage('landing');
      }
    }, { once: true });

    // unicircle.js dispatches 'uc:login' after a successful sign-in
    document.addEventListener('uc:login', () => {
      _navReady = true;
      syncAccentFromServer();
      window.location.hash = '#feed';
      loadPage('feed');
    });
  }

  // Load page content from its on-demand HTML partial (fetched + cached).
  // Every authenticated page renders inside the side-rail shell; the guest
  // landing carries its own nav pill. The global top header is never shown.
  let _lastPage = null;
  async function loadPage(pageName) {
    document.body.classList.add('uc-hide-header');

    let html, failed = false;
    try {
      html = await fetchPage(pageName);
    } catch (e) {
      // Self-heal: re-probe the connection and try the partial once more before giving up.
      try {
        if (window.UC && window.UC.probeNow) await window.UC.probeNow();
        html = await fetchPage(pageName);
      } catch (e2) {
        failed = true;
        if (window.UC) window.UC.toast('Reconnecting…', 'warn');
        html = '<div style="padding:80px 24px;text-align:center;color:var(--uc-ink-2);font-family:var(--uc-font-body);">'
          + '<p style="font-family:var(--uc-font-display);font-size:24px;">This page didn’t load.</p>'
          + '<p style="margin:8px 0 16px;">We are trying to reconnect. It loads by itself when the connection is back.</p>'
          + '<button type="button" class="uc-pill-ink" data-uc-retry="' + pageName + '">Try again</button></div>';
        // Reload this page by itself once the connection is back (one listener per failure).
        document.addEventListener('uc:reconnected', () => { if (_lastPage === null && parseHash().page === pageName) loadPage(pageName); }, { once: true });
      }
    }

    const render = () => {
      if (pageName === 'landing') {
        appViewport.innerHTML = html;
      } else {
        appViewport.innerHTML = '<div class="uc-dashboard-shell">'
          + leftbarHtml(pageName) + '<div class="uc-main-col">' + appbarHtml(pageName) + html + footbarHtml() + '</div>' + railHtml(pageName) + moreSheetHtml(pageName) + '</div>';
      }
      document.body.classList.toggle('uc-has-rail', pageName !== 'landing');
      if (failed) { if (pageName !== 'landing') initShell(pageName); } else initializePageInteractivity(pageName);
    };

    // Animate only real page changes in a visible tab; same-page re-renders
    // (e.g. #network?q=a → #network?q=b) and hidden tabs render directly — an
    // aborted transition there could skip the render.
    const animate = document.startViewTransition && !document.hidden && pageName !== _lastPage;
    _lastPage = failed ? null : pageName;
    if (animate) {
      // If the browser skips the transition without running the callback,
      // render anyway — never leave the "Recalling…" placeholder on screen.
      let done = false;
      const once = () => { if (!done) { done = true; render(); } };
      try {
        // A transition that is skipped (fast route changes, hidden tab, resize) rejects ready,
        // updateCallbackDone and finished; swallow all three so nothing surfaces as an
        // "Uncaught (in promise)" console error. The render still runs via `once`.
        const vt = document.startViewTransition(once);
        const quiet = () => {};
        vt.ready.catch(quiet); vt.updateCallbackDone.catch(quiet); vt.finished.catch(quiet);
      } catch (e) { once(); }
      setTimeout(once, 600);
    } else {
      render();
    }
  }

  // Initialize specific interactive scripts per component page
  function initializePageInteractivity(pageName) {
    if (pageName !== 'landing') initShell(pageName);
    if (pageName === 'landing') {
      initLandingInteractivity();
    } else if (pageName === 'feed') {
      initFeedInteractivity();
    }
    // Page modules (js/pages/*.js) register window.UCPages[page](root) and wire
    // everything page-specific: cross-links, filters, dialogs, live data.
    const mod = window.UCPages && window.UCPages[pageName];
    if (typeof mod === 'function') {
      try { mod(appViewport); } catch (err) { console.error('[UCPages:' + pageName + ']', err); }
    }
    if (window.Iconify) window.Iconify.scan(appViewport);
  }

  /* ==========================================
     0. LANDING PAGE INTERACTIVITY
     ========================================== */
  function initLandingInteractivity() {
    const openSignup = () => { location.href = 'waitlist.html?ref=landing'; };   // sign-up closed
    const openSignin = () => window.UC?.openAuth('signin');

    // Nav + footer + feature CTAs open the full modal (LinkedIn / CSV import live there).
    document.getElementById('lp-bottom-join')?.addEventListener('click', openSignup);
    document.getElementById('lp-signin-link')?.addEventListener('click', (e) => { e.preventDefault(); openSignin(); });
    document.getElementById('lp-foot-signin')?.addEventListener('click', (e) => { e.preventDefault(); openSignin(); });

    // --- Tabbed inline sign-in card (Password / Email link / Create) ---
    const card = document.getElementById('lp-login');
    if (card) {
      const form = document.getElementById('lp-auth');
      const nameEl = form.name, emailEl = form.email, pwEl = form.password, codeEl = form.code;
      const hint = document.getElementById('lp-hint');
      const forgot = document.getElementById('lp-forgot');
      const errEl = form.querySelector('.uc-err');
      let mode = 'password';   // 'password' | 'magic' | 'create'
      let otpId = null;

      const setMode = (m) => {
        mode = m; otpId = null; errEl.hidden = true; hint.textContent = '';
        codeEl.hidden = true; codeEl.value = '';
        card.querySelectorAll('.uc-tab').forEach(b => b.classList.toggle('active', b.dataset.lpTab === m));
        nameEl.hidden = m !== 'create';
        pwEl.hidden = m === 'magic';
        forgot.style.visibility = m === 'password' ? 'visible' : 'hidden';
      };
      card.querySelectorAll('[data-lp-tab]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.lpTab)));

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!(window.UC && window.UC.auth.requireBackend())) return;
        errEl.hidden = true;
        const email = emailEl.value.trim();
        try {
          if (mode === 'password') {
            await window.UC.auth.password(email, pwEl.value);
          } else if (mode === 'create') {
            await window.UC.auth.signup(nameEl.value.trim(), email, pwEl.value);
          } else if (!otpId) {
            otpId = await window.UC.auth.otpRequest(email);
            codeEl.hidden = false; codeEl.focus();
            hint.textContent = 'Code sent — check your inbox.';
          } else {
            await window.UC.auth.otpVerify(otpId, codeEl.value.trim());
          }
          // success → completeAuth fires 'uc:login' and the app loads the dashboard
        } catch (err) {
          errEl.textContent = err && err.status === 400
            ? (mode === 'magic' && otpId ? 'That code is incorrect or expired.' :
               mode === 'create' ? 'Check your details — email may already be registered.' :
               'Email or password not recognised.')
            : (err && err.message) || 'Something went wrong.';
          errEl.hidden = false;
        }
      });

      forgot.addEventListener('click', async (e) => {
        e.preventDefault();
        if (!(window.UC && window.UC.auth.requireBackend())) return;
        const email = emailEl.value.trim();
        if (!email) { errEl.textContent = 'Enter your email above first.'; errEl.hidden = false; return; }
        try { await window.UC.auth.resetRequest(email); hint.textContent = 'Reset link sent — check your inbox.'; }
        catch { errEl.textContent = 'Could not send a reset link.'; errEl.hidden = false; }
      });
    }

    // --- No sign-up form on the home (30 Nov 2026): every "Join" link opens waitlist.html#join, the long
    // form with the questions, the only way onto the waitlist. In-page jumps are buttons (data-scroll),
    // because the URL hash belongs to this router.
    appViewport.querySelectorAll('[data-scroll]').forEach((b) => b.addEventListener('click', () => {
      document.getElementById(b.dataset.scroll)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    mountLandingMap(appViewport);

    // Constellation particle field behind the hero, and the phone example's pause control
    mountConstellation(document.getElementById('lp-constellation'), 340);
    window.UCGlimpse?.mount(appViewport);
  }

  /* Paper-side constellation (landing hero, feed ribbon) = the shared engine with
     its defaults. Several can run at once; each cleans up when its canvas leaves the DOM. */
  let _ribbonFx = null;
  // The home's map preview (Maxime's "Tap a dot", sample data only): same engine as waitlist.html.
  function mountLandingMap(root) {
    const el = root.querySelector('#v2-map');
    const panel = root.querySelector('#v2-map-panel');
    if (!el || !panel || !window.UCMap || !window.L) return;
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const map = window.UCMap.create(el, {
      layers: ['alumni'], zoom: el.clientWidth < 520 ? 3 : 4,
      onSelect(b) {
        const n = b.people.length;
        const where = (b.area ? b.area + ', ' : '') + b.city;
        if (b.layer === 'students') {
          panel.innerHTML = '<div class="uc-eyebrow"><span class="uc-s-dot blue"></span>Students · sample</div>'
            + '<h3 class="uc-serif">' + esc(where) + '</h3><p><b>' + n + '</b> from <b>' + esc(b.tutorial) + '</b> here this term.</p>';
        } else {
          const mentors = b.people.filter((x) => x.mentor).length;
          panel.innerHTML = '<div class="uc-eyebrow"><span class="uc-s-dot red"></span>Alumni · sample</div>'
            + '<h3 class="uc-serif">' + esc(where) + '</h3><p><b>' + n + '</b> ' + (n === 1 ? 'alumnus' : 'alumni')
            + ' in this neighbourhood' + (mentors ? ', <b>' + mentors + '</b> open to mentoring' : '') + '.</p>';
        }
      },
    });
    if (!map) return;
    map.setPoints(window.UCMap.samplePoints());
    const btns = [...root.querySelectorAll('#v2-map-layers [data-layer]')];
    btns.forEach((b) => b.addEventListener('click', () => {
      btns.forEach((x) => { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-pressed', on); });
      map.setLayers(b.dataset.layer === 'both' ? ['alumni', 'students'] : [b.dataset.layer]);
    }));
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { map.invalidate(); o.disconnect(); } }).observe(el);
    }
  }

  function mountConstellation(canvas, count, palette) {
    if (!canvas || !window.UCConstellation) return null;
    const opts = { count: count };
    if (palette) opts.palette = palette;
    return window.UCConstellation.mount(canvas, opts);
  }

  // A member picked (or cleared) an accent colour: recolour the live canvases in place.
  document.addEventListener('uc:theme', () => {
    const T = window.UCTheme;
    const rail = T && T.palette(0.74);
    if (_railFx) {
      if (rail) _railFx.setPalette(rail);
      else _railFx.setPalette(['oklch(0.74 0.14 235)', 'oklch(0.74 0.14 275)', 'oklch(0.74 0.14 305)', 'oklch(0.74 0.14 185)']);
    }
    if (_ribbonFx && _ribbonFx.setPalette) {
      const pp = T && T.palette(0.62);
      _ribbonFx.setPalette(pp || ['oklch(0.62 0.14 235)', 'oklch(0.62 0.14 275)', 'oklch(0.62 0.14 305)', 'oklch(0.62 0.14 185)']);
    }
  });

  /* ==========================================
     1. FEED COMPONENT INTERACTIVITY
     ========================================== */
  // Dashboard (authenticated home). Shell chrome (rail, sign-out, search) is
  // wired by initShell(); this only handles the dashboard-specific welcome line
  // and the quiet swarm ribbon.
  function initFeedInteractivity() {
    const nameEl = document.getElementById('uc-welcome-name');
    if (nameEl) {
      const u = window.UC && window.UC.state && window.UC.state.user;
      const first = u && u.name ? String(u.name).trim().split(/\s+/)[0] : '';
      nameEl.textContent = (first || 'there') + '.';
    }
    _ribbonFx = mountConstellation(document.getElementById('uc-ribbon-canvas'), 90, window.UCTheme && window.UCTheme.palette(0.62));
    if (window.Iconify) window.Iconify.scan(appViewport);
  }

  /* Pages other than landing/feed are wired by their modules in js/pages/*.js
     (the legacy inline handlers that used to live here were retired). */

  // Load router
  initRouter();
});
