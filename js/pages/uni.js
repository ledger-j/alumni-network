/* UniCircle page module: #uni — the University Area.
   One themable, rearrangeable space per university (#uni?u=<slug>).
   A university = TENANTS[slug]: corporate identity (colours, fonts, logo, background)
   + a list of blocks on a 12-column grid. In "Customize" mode the viewer can drag
   blocks, change their width, hide them, add new ones from the library and change
   the theme; the result is kept per device (localStorage) until a backend
   collection holds it. All content here is DEMO content for presentations. */
(function () {
  'use strict';
  window.UCPages = window.UCPages || {};

  const FONTS = {
    'Aptos (UM house font)': 'Aptos, "Segoe UI", system-ui, sans-serif',
    'Georgia (serif)': 'Georgia, "Times New Roman", serif',
    'Inter / system sans': 'Inter, "Segoe UI", system-ui, sans-serif',
    'UniCircle display': 'var(--uc-font-display, Georgia, serif)',
    'Trebuchet': '"Trebuchet MS", Tahoma, sans-serif'
  };
  const BACKGROUNDS = {
    'Plain (house white)': '',
    'Vrijthof': 'assets/img/vrijthof-960.webp',
    'Tapijn campus': 'assets/img/campus-tapijn-960.webp',
    'Servaas bridge': 'assets/img/servaasbrug-960.webp'
  };
  const LIBRARY = {
    hero: 'Hero banner', news: 'News feed', events: 'Major events', map: 'Event & alumni map',
    offers: 'Programmes & offers', stats: 'Key figures', quiz: 'Quiz', poll: 'Poll', survey: 'Survey form',
    game: 'Memory game', text: 'Free text'
  };

  const TENANTS = {
    maastricht: {
      name: 'Maastricht University',
      logo: 'assets/universities/um/logo.svg',
      logoWhite: 'assets/universities/um/logo-white.svg',
      tagline: 'Leading in learning — for life. Your alumni area for news, events and lifelong learning.',
      heroImage: 'assets/img/campus-tapijn-960.webp',
      // UM PowerPoint template 2026 colour scheme + Aptos.
      theme: { primary: '#000830', accent: '#345BD0', soft: '#BEDDF7', warm: '#F9C3B8', highlight: '#F1E798', deep: '#003438',
        bg: '#FCFCFC', head: 'Aptos (UM house font)', body: 'Aptos (UM house font)', bgImage: 'Plain (house white)', radius: 6 },
      center: [51.0, 4.2], zoom: 6,
      blocks: [
        { id: 'b1', type: 'hero', span: 12 },
        { id: 'b2', type: 'news', span: 5 },
        { id: 'b3', type: 'events', span: 7 },
        { id: 'b4', type: 'map', span: 12 },
        { id: 'b5', type: 'offers', span: 12 },
        { id: 'b6', type: 'stats', span: 4 },
        { id: 'b7', type: 'quiz', span: 4 },
        { id: 'b8', type: 'poll', span: 4 },
        { id: 'b9', type: 'survey', span: 6 },
        { id: 'b10', type: 'game', span: 6 }
      ],
      news: [
        { d: '12 Dec 2026', t: 'New AI & Society lab opens at Brightlands', p: 'Alumni are invited to the opening lecture series in January.' },
        { d: '05 Dec 2026', t: 'SBE again among top business schools', p: 'Triple-crown accreditation renewed; alumni panel helped the review.' },
        { d: '28 Nov 2026', t: 'Problem-Based Learning turns 50', p: 'Share your favourite tutorial-group memory for the anniversary book.' },
        { d: '19 Nov 2026', t: 'Alumni mentoring round 2027 is open', p: 'Mentor a current student for one semester — 1 hour a month.' }
      ],
      events: [
        { t: 'Alumni Homecoming 2027', city: 'Maastricht · Vrijthof', ll: [50.8487, 5.6889], date: '2027-01-23', going: 312 },
        { t: 'EU policy evening with SBE alumni', city: 'Brussels', ll: [50.8466, 4.3528], date: '2027-02-04', going: 96 },
        { t: 'Amsterdam chapter: canal-side drinks', city: 'Amsterdam', ll: [52.3676, 4.9041], date: '2027-02-18', going: 140 },
        { t: 'AI in Finance — London panel', city: 'London', ll: [51.5072, -0.1276], date: '2027-03-09', going: 74 },
        { t: 'Career night near the ECB', city: 'Frankfurt am Main', ll: [50.1109, 8.6821], date: '2027-03-25', going: 58 }
      ],
      alumni: [
        ['Maastricht', 50.851, 5.691, 1240], ['Amsterdam', 52.37, 4.9, 860], ['Rotterdam', 51.92, 4.48, 470], ['Brussels', 50.85, 4.35, 540],
        ['Eindhoven', 51.44, 5.47, 300], ['Cologne', 50.94, 6.96, 210], ['Berlin', 52.52, 13.4, 330], ['London', 51.51, -0.13, 410],
        ['Frankfurt', 50.11, 8.68, 290], ['Paris', 48.86, 2.35, 260]
      ],
      offers: [
        { k: 'MBA', t: 'Executive MBA', p: 'Part-time, 24 months, for professionals with 5+ years of experience.', c: 'soft' },
        { k: 'AI training', t: 'AI for Leaders', p: 'Six evenings on using AI responsibly in your organisation.', c: 'highlight' },
        { k: 'Degree', t: 'MSc Data Science for Decision Making', p: 'Full-time or part-time master, starting every September.', c: 'warm' },
        { k: 'Short course', t: 'Summer School: Sustainable Finance', p: 'One week in Maastricht, with case work from partner firms.', c: 'soft' },
        { k: 'Micro-credential', t: 'Lifelong learning certificates', p: 'Stackable online modules, at your own pace.', c: 'highlight' }
      ],
      stats: [['48,000+', 'alumni worldwide'], ['120+', 'countries'], ['22', 'alumni chapters'], ['5', 'events this quarter']],
      quiz: [
        { q: 'In which year was Maastricht University founded?', o: ['1956', '1976', '1990'], a: 1 },
        { q: 'Which teaching method is UM known for?', o: ['Problem-Based Learning', 'Lecture-only', 'Online-only'], a: 0 },
        { q: 'On which square does Homecoming start?', o: ['Markt', 'Vrijthof', 'Onze Lieve Vrouweplein'], a: 1 }
      ],
      poll: { q: 'Which offer would you take in 2027?', o: ['Executive MBA', 'AI for Leaders', 'A full master', 'Summer school'], v: [34, 51, 12, 22] },
      memory: ['🎓', '📚', '🌉', '⚖️']
    }
  };
  const SOON = ['Erasmus University Rotterdam', 'University of Amsterdam', 'Bocconi University'];

  window.UCPages.uni = function (root) {
    const UCP = window.UCP || {}, esc = UCP.esc || ((s) => String(s));
    const host = root.querySelector('[data-uni-root]');
    if (!host) return;
    const params = UCP.params ? UCP.params() : new URLSearchParams();
    const slug = TENANTS[params.get('u')] ? params.get('u') : 'maastricht';
    const T = TENANTS[slug];
    const KEY = 'uc_uni_' + slug;
    const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } };
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } };
    const fresh = () => ({ theme: Object.assign({}, T.theme), blocks: T.blocks.map((b) => Object.assign({}, b)), text: {}, seq: T.blocks.length });
    let state = load() || fresh();
    let editing = false, map = null, pins = [], activeEv = -1;

    function applyTheme() {
      const th = state.theme, s = host.style;
      s.setProperty('--uni-primary', th.primary); s.setProperty('--uni-accent', th.accent); s.setProperty('--uni-soft', th.soft);
      s.setProperty('--uni-warm', th.warm); s.setProperty('--uni-highlight', th.highlight); s.setProperty('--uni-deep', th.deep);
      s.setProperty('--uni-bg', th.bg); s.setProperty('--uni-radius', th.radius + 'px');
      s.setProperty('--uni-head', FONTS[th.head] || FONTS['Aptos (UM house font)']);
      s.setProperty('--uni-body', FONTS[th.body] || FONTS['Aptos (UM house font)']);
      const bg = BACKGROUNDS[th.bgImage];
      s.setProperty('--uni-bg-img', bg ? 'linear-gradient(rgba(252,252,252,.82),rgba(252,252,252,.82)),url("' + bg + '")' : 'none');
    }

    const fmtDay = (iso) => { const d = new Date(iso + 'T12:00:00'); return { day: d.getDate(), mon: d.toLocaleDateString('en-GB', { month: 'short' }) }; };

    // ---------- block renderers ----------
    const R = {
      hero: () => '<div class="uni-hero" style="background-image:url(\'' + esc(T.heroImage) + '\')"><div class="uni-hero-in">'
        + '<img src="' + esc(T.logoWhite) + '" alt="' + esc(T.name) + '"><h1>' + esc(T.name) + ' Alumni Area</h1><p>' + esc(T.tagline) + '</p></div></div>',
      news: () => '<h2>News</h2><ul class="uni-news">' + T.news.map((n) => '<li><div><small>' + esc(n.d) + '</small><b>' + esc(n.t) + '</b><p>' + esc(n.p) + '</p></div></li>').join('') + '</ul>',
      events: () => '<h2>Major events</h2><ul class="uni-events">' + T.events.map((e, i) => {
        const f = fmtDay(e.date);
        return '<li><button type="button" class="uni-ev' + (i === activeEv ? ' on' : '') + '" data-ev="' + i + '"><span class="uni-ev-date"><b>' + f.day + '</b><small>' + esc(f.mon) + '</small></span>'
          + '<span class="uni-ev-t"><b>' + esc(e.t) + '</b><small>' + esc(e.city) + ' · show on map</small></span><span class="uni-ev-n">' + e.going + ' alumni going</span></button></li>';
      }).join('') + '</ul>',
      map: () => '<h2>Where events happen — and where alumni are</h2><div class="uni-map" data-uni-map></div>'
        + '<div class="uni-map-legend"><span><i style="background:var(--uni-primary)"></i>Event (number = list order)</span>'
        + '<span><i style="background:var(--uni-accent);opacity:.45"></i>Alumni in the area (size = count)</span></div>',
      offers: () => '<h2>For you as an alumnus: programmes &amp; offers</h2><div class="uni-offers">' + T.offers.map((o) =>
        '<div class="uni-offer" style="--c:var(--uni-' + o.c + ')"><small>' + esc(o.k) + '</small><b>' + esc(o.t) + '</b><p>' + esc(o.p) + '</p>'
        + '<span class="uni-tag-alumni">Alumni benefit available</span><button type="button" class="uni-btn primary" data-interest="' + esc(o.t) + '">I am interested</button></div>').join('') + '</div>',
      stats: () => '<h2>Key figures</h2><div class="uni-stats">' + T.stats.map((s) => '<div class="uni-stat"><b>' + esc(s[0]) + '</b><small>' + esc(s[1]) + '</small></div>').join('') + '</div>',
      quiz: () => '<h2>Quiz: how well do you know UM?</h2><div data-quiz></div>',
      poll: () => '<h2>Poll</h2><p class="uni-q">' + esc(T.poll.q) + '</p><div class="uni-opts" data-poll>' + T.poll.o.map((o, i) =>
        '<button type="button" class="uni-opt" data-vote="' + i + '"><i class="bar" style="width:0"></i><span>' + esc(o) + '</span></button>').join('') + '</div><p class="uni-meta" data-poll-meta>Tap to vote — results show after you vote.</p>',
      survey: () => '<h2>Survey: help us plan 2027</h2><form class="uni-survey" data-survey>'
        + '<div><div class="uni-q" id="uni-s1">How likely are you to join an event this year?</div><div class="uni-scale" role="group" aria-labelledby="uni-s1">'
        + [1, 2, 3, 4, 5].map((n) => '<button type="button" aria-pressed="false" data-scale="' + n + '">' + n + '</button>').join('') + '</div></div>'
        + '<label>Which format suits you best?<select name="format"><option>On campus</option><option>In my city (chapter)</option><option>Online</option></select></label>'
        + '<label>What should the university offer alumni next?<textarea name="idea" rows="3" maxlength="400"></textarea></label>'
        + '<button type="submit" class="uni-btn primary">Send answers</button></form>',
      game: () => '<h2>Game: campus memory</h2><div class="uni-memory" data-memory></div><p class="uni-meta" data-memory-meta>Find the 4 pairs.</p>',
      text: (b) => '<div class="uni-text"><h2 data-edit="h">' + esc((state.text[b.id] || {}).h || 'Message from the alumni office') + '</h2><div data-edit="p">'
        + ((state.text[b.id] || {}).p ? state.text[b.id].p : '<p>Write anything here: a welcome, a call for mentors, a fundraising update. Click “Customize” and edit this text directly.</p>') + '</div></div>'
    };

    function blockHtml(b) {
      const inner = R[b.type] ? R[b.type](b) : '';
      return '<section class="uni-block' + (b.type === 'hero' ? ' flush' : '') + '" style="--span:' + b.span + '" data-block="' + esc(b.id) + '" draggable="false" aria-label="' + esc(LIBRARY[b.type] || b.type) + '">'
        + '<div class="uni-tools" role="toolbar" aria-label="Arrange block"><button type="button" data-act="left" aria-label="Move earlier">←</button>'
        + '<button type="button" data-act="right" aria-label="Move later">→</button><button type="button" data-act="narrow" aria-label="Narrower">−</button>'
        + '<span>' + b.span + '/12</span><button type="button" data-act="wide" aria-label="Wider">+</button><button type="button" data-act="remove" aria-label="Remove block">✕</button></div>'
        + inner + '</section>';
    }

    function panelHtml() {
      const th = state.theme;
      const color = (k, l) => '<label>' + l + '<input type="color" data-th="' + k + '" value="' + esc(th[k]) + '"></label>';
      const sel = (k, l, opts) => '<label>' + l + '<select data-th="' + k + '">' + Object.keys(opts).map((o) => '<option' + (o === th[k] ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select></label>';
      return '<div class="uni-panel" aria-label="Customize this area"><h3 style="margin-top:0">Corporate identity</h3><div class="uni-panel-grid">'
        + color('primary', 'Primary colour') + color('accent', 'Accent / links') + color('soft', 'Soft tint') + color('warm', 'Warm tint')
        + color('highlight', 'Highlight') + color('bg', 'Page background')
        + sel('head', 'Heading font', FONTS) + sel('body', 'Body font', FONTS) + sel('bgImage', 'Background image', BACKGROUNDS)
        + '<label>Corner radius: ' + th.radius + 'px<input type="range" min="0" max="20" data-th="radius" value="' + th.radius + '"></label></div>'
        + '<h3>Add a block</h3><div class="uni-addlist">' + Object.keys(LIBRARY).map((k) => '<button type="button" class="uni-btn" data-add="' + k + '">+ ' + esc(LIBRARY[k]) + '</button>').join('') + '</div>'
        + '<p class="uni-meta">Drag blocks to reorder, or use ← →. Use − / + to change the width (12 columns). Changes are kept on this device.</p></div>';
    }

    function render() {
      if (map) { map.remove(); map = null; pins = []; }
      applyTheme();
      host.classList.toggle('editing', editing);
      host.innerHTML = '<div class="uni-topbar"><div class="uni-topbar-l"><img src="' + esc(T.logo) + '" alt="' + esc(T.name) + '">'
        + '<label class="uc-feed-sr" for="uni-switch">University</label><select id="uni-switch" class="uni-switch" data-switch>'
        + Object.keys(TENANTS).map((k) => '<option value="' + k + '"' + (k === slug ? ' selected' : '') + '>' + esc(TENANTS[k].name) + '</option>').join('')
        + SOON.map((n) => '<option disabled>' + esc(n) + ' — coming soon</option>').join('') + '</select></div>'
        + '<div style="display:flex;gap:8px;flex-wrap:wrap">' + (editing ? '<button type="button" class="uni-btn" data-reset>Reset to house style</button>' : '')
        + '<button type="button" class="uni-btn' + (editing ? ' primary' : '') + '" data-edit-toggle aria-pressed="' + editing + '">' + (editing ? 'Done' : 'Customize') + '</button></div></div>'
        + '<div class="uni-demo">Demo area: news, events, figures and offers are sample content for presentation.</div>'
        + panelHtml() + '<div class="uni-grid" data-grid>' + state.blocks.map(blockHtml).join('') + '</div>';
      wire();
    }

    // ---------- widgets ----------
    function wire() {
      const mapEl = host.querySelector('[data-uni-map]');
      if (mapEl && window.L) {
        const L = window.L;
        map = L.map(mapEl, { scrollWheelZoom: false }).setView(T.center, T.zoom);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
        const accent = state.theme.accent;
        T.alumni.forEach((a) => L.circle([a[1], a[2]], { radius: 9000 + Math.sqrt(a[3]) * 1400, color: accent, weight: 1, fillColor: accent, fillOpacity: 0.22 })
          .addTo(map).bindTooltip(esc(a[0]) + ': ' + a[3].toLocaleString('en-GB') + ' alumni (demo)'));
        pins = T.events.map((e, i) => L.marker(e.ll, { icon: L.divIcon({ className: 'uni-pin' + (i === activeEv ? ' on' : ''), html: String(i + 1), iconSize: [28, 28] }), title: e.t })
          .addTo(map).bindPopup('<b>' + esc(e.t) + '</b><br>' + esc(e.city) + '<br>' + esc(e.date) + ' · ' + e.going + ' alumni going')
          .on('click', () => focusEvent(i, false)));
        setTimeout(() => map && map.invalidateSize(), 300);
      } else if (mapEl) {
        mapEl.innerHTML = '<p style="padding:20px">The map could not load. Check your connection and reload.</p>';
      }
      wireQuiz(); wirePoll(); wireMemory();
      if (editing) host.querySelectorAll('[data-edit]').forEach((n) => { n.contentEditable = 'true'; });
    }

    function focusEvent(i, fromList) {
      activeEv = i;
      host.querySelectorAll('.uni-ev').forEach((b) => b.classList.toggle('on', Number(b.dataset.ev) === i));
      pins.forEach((p, k) => { const el = p.getElement && p.getElement(); if (el) el.classList.toggle('on', k === i); });
      if (map && fromList) {
        map.flyTo(T.events[i].ll, 7, { duration: 0.8 });
        pins[i].openPopup();
        const mEl = host.querySelector('[data-uni-map]');
        if (mEl && mEl.getBoundingClientRect().top > window.innerHeight) mEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    function wireQuiz() {
      const box = host.querySelector('[data-quiz]'); if (!box) return;
      let i = 0, score = 0;
      const step = () => {
        if (i >= T.quiz.length) {
          box.innerHTML = '<p class="uni-q">You scored ' + score + ' / ' + T.quiz.length + '.</p><button type="button" class="uni-btn" data-again>Play again</button>';
          box.querySelector('[data-again]').onclick = () => { i = 0; score = 0; step(); };
          return;
        }
        const q = T.quiz[i];
        box.innerHTML = '<p class="uni-q">' + (i + 1) + '. ' + esc(q.q) + '</p><div class="uni-opts">' + q.o.map((o, k) => '<button type="button" class="uni-opt" data-k="' + k + '"><span>' + esc(o) + '</span></button>').join('') + '</div>';
        box.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => {
          const k = Number(b.dataset.k);
          if (k === q.a) score++;
          box.querySelectorAll('[data-k]').forEach((x) => { x.disabled = true; if (Number(x.dataset.k) === q.a) x.classList.add('right'); else if (x === b) x.classList.add('wrong'); });
          setTimeout(() => { i++; step(); }, 900);
        });
      };
      step();
    }

    function wirePoll() {
      const box = host.querySelector('[data-poll]'); if (!box) return;
      const VK = KEY + '_vote';
      const show = (mine) => {
        const v = T.poll.v.slice(); v[mine] += 1;
        const tot = v.reduce((a, b) => a + b, 0);
        box.querySelectorAll('[data-vote]').forEach((b) => {
          const k = Number(b.dataset.vote), pct = Math.round(v[k] / tot * 100);
          b.disabled = true; b.querySelector('.bar').style.width = pct + '%';
          b.querySelector('span').textContent = T.poll.o[k] + ' — ' + pct + '%' + (k === mine ? ' (your vote)' : '');
        });
        host.querySelector('[data-poll-meta]').textContent = tot + ' votes (demo numbers + yours).';
      };
      let prev = null; try { prev = localStorage.getItem(VK); } catch (e) { /* ignore */ }
      if (prev != null) show(Number(prev));
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-vote]'); if (!b || b.disabled) return;
        try { localStorage.setItem(VK, b.dataset.vote); } catch (er) { /* ignore */ }
        show(Number(b.dataset.vote));
      });
    }

    function wireMemory() {
      const box = host.querySelector('[data-memory]'); if (!box) return;
      const deck = T.memory.concat(T.memory).map((s) => ({ s, r: Math.random() })).sort((a, b) => a.r - b.r).map((x) => x.s);
      let open = [], found = 0, moves = 0;
      box.innerHTML = deck.map((s, i) => '<button type="button" class="uni-card" data-c="' + i + '" aria-label="Hidden card ' + (i + 1) + '">' + s + '</button>').join('');
      const meta = host.querySelector('[data-memory-meta]');
      box.addEventListener('click', (e) => {
        const c = e.target.closest('[data-c]');
        if (!c || c.classList.contains('up') || c.classList.contains('done') || open.length === 2) return;
        c.classList.add('up'); c.setAttribute('aria-label', 'Card ' + deck[c.dataset.c]); open.push(c);
        if (open.length < 2) return;
        moves++;
        const [a, b] = open;
        if (deck[a.dataset.c] === deck[b.dataset.c]) {
          a.classList.add('done'); b.classList.add('done'); open = []; found++;
          meta.textContent = found === T.memory.length ? 'All pairs found in ' + moves + ' moves!' : found + ' of ' + T.memory.length + ' pairs found.';
        } else {
          setTimeout(() => { a.classList.remove('up'); b.classList.remove('up'); open = []; }, 700);
        }
      });
    }

    // ---------- layout editing ----------
    const idx = (id) => state.blocks.findIndex((b) => b.id === id);
    function commit() { save(); render(); }

    host.addEventListener('click', (e) => {
      const t = e.target;
      const ev = t.closest('[data-ev]');
      if (ev && !editing) { focusEvent(Number(ev.dataset.ev), true); return; }
      if (t.closest('[data-edit-toggle]')) { if (editing) saveTexts(); editing = !editing; render(); return; }
      if (t.closest('[data-reset]')) { state = fresh(); commit(); UCP.toast && UCP.toast('Back to the ' + T.name + ' house style.'); return; }
      const add = t.closest('[data-add]');
      if (add) {
        state.seq = (state.seq || state.blocks.length) + 1;
        state.blocks.push({ id: 'b' + state.seq + '_' + Date.now().toString(36), type: add.dataset.add, span: add.dataset.add === 'map' || add.dataset.add === 'hero' ? 12 : 6 });
        commit(); return;
      }
      const act = t.closest('[data-act]');
      if (act) {
        saveTexts();
        const i = idx(act.closest('[data-block]').dataset.block); if (i < 0) return;
        const b = state.blocks[i], a = act.dataset.act;
        if (a === 'left' && i > 0) state.blocks.splice(i - 1, 0, state.blocks.splice(i, 1)[0]);
        else if (a === 'right' && i < state.blocks.length - 1) state.blocks.splice(i + 1, 0, state.blocks.splice(i, 1)[0]);
        else if (a === 'narrow') b.span = Math.max(3, b.span - 1);
        else if (a === 'wide') b.span = Math.min(12, b.span + 1);
        else if (a === 'remove') state.blocks.splice(i, 1);
        commit(); return;
      }
      const intr = t.closest('[data-interest]');
      if (intr) { UCP.toast && UCP.toast('Thanks — the ' + T.name + ' alumni office will contact you about “' + intr.dataset.interest + '” (demo).'); return; }
      const sc = t.closest('[data-scale]');
      if (sc) sc.parentElement.querySelectorAll('[data-scale]').forEach((b) => b.setAttribute('aria-pressed', b === sc ? 'true' : 'false'));
    });
    host.addEventListener('change', (e) => {
      const s = e.target.closest('[data-switch]');
      if (s) { UCP.go ? UCP.go('uni', { u: s.value }) : (location.hash = '#uni?u=' + s.value); return; }
      const th = e.target.closest('[data-th]');
      if (th) { saveTexts(); state.theme[th.dataset.th] = th.type === 'range' ? Number(th.value) : th.value; commit(); }
    });
    host.addEventListener('input', (e) => {
      const th = e.target.closest('[data-th]');
      if (th && th.type === 'color') { state.theme[th.dataset.th] = th.value; applyTheme(); }
    });
    host.addEventListener('submit', (e) => {
      if (!e.target.closest('[data-survey]')) return;
      e.preventDefault();
      e.target.innerHTML = '<p class="uni-q">Thank you! Your answers help ' + esc(T.name) + ' plan next year (demo — nothing was sent).</p>';
    });

    function saveTexts() {
      host.querySelectorAll('.uni-block').forEach((sec) => {
        const h = sec.querySelector('[data-edit="h"]'), p = sec.querySelector('[data-edit="p"]');
        if (!h || !p) return;
        // Keep only text structure: strip tags except p/br/b/i, so the stored HTML stays harmless.
        const clean = p.innerHTML.replace(/<(?!\/?(p|br|b|i|strong|em)\b)[^>]*>/gi, '').replace(/<(p|br|b|i|strong|em)\b[^>]*>/gi, '<$1>');
        state.text[sec.dataset.block] = { h: h.textContent.slice(0, 120), p: clean.slice(0, 4000) };
      });
      save();
    }

    // Drag & drop reorder (edit mode only).
    let dragId = null;
    host.addEventListener('pointerdown', (e) => {
      const sec = e.target.closest('.uni-block');
      if (sec) sec.draggable = editing && !e.target.closest('button, input, select, textarea, [contenteditable=true], .uni-map');
    });
    host.addEventListener('dragstart', (e) => {
      const sec = e.target.closest && e.target.closest('.uni-block'); if (!sec || !editing) return;
      dragId = sec.dataset.block; sec.classList.add('dragging');
      try { e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move'; } catch (er) { /* ignore */ }
    });
    host.addEventListener('dragover', (e) => {
      if (!dragId) return; e.preventDefault();
      host.querySelectorAll('.drop-before').forEach((n) => n.classList.remove('drop-before'));
      const over = e.target.closest('.uni-block'); if (over && over.dataset.block !== dragId) over.classList.add('drop-before');
    });
    host.addEventListener('drop', (e) => {
      if (!dragId) return; e.preventDefault();
      const over = e.target.closest('.uni-block');
      if (over && over.dataset.block !== dragId) {
        saveTexts();
        const from = idx(dragId); const moved = state.blocks.splice(from, 1)[0];
        state.blocks.splice(idx(over.dataset.block), 0, moved);
        dragId = null; commit();
      }
    });
    host.addEventListener('dragend', () => { dragId = null; host.querySelectorAll('.dragging,.drop-before').forEach((n) => n.classList.remove('dragging', 'drop-before')); });

    render();
  };
})();
