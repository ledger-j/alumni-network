/* UniCircle page module: #profile — see js/pages/_shared.js for the contract.

   Own profile (#profile): filled from UC.state.user, real numbers only: posts, followers and
   following (`follows`), people messaged; cohort editor (programme, grad_year, tutorial_group);
   posts grid linking #feed?post=<id>; Saved tab from `saves` (own only).
   Other member (#profile?id=<id>): read-only card, follow / message / collaborate, posts grid.
   Emits: #map?city=…, #mentoring, #feed?compose=1, #feed?post=<id>, #jobs?id=<id>          */
(function () {
  'use strict';
  window.UCPages = window.UCPages || {};

  const safeUrl = (u) => (window.UC && window.UC.safeUrl ? window.UC.safeUrl(u) : (/^https:\/\/[^\s"'<>]+$/i.test(String(u || '')) ? String(u) : ''));
  const cityOf = (loc) => String(loc || '').split(/[,/·|(]/)[0].trim();
  const initials = (n) => String(n || '?').trim().split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase();
  const validId = (id) => /^[a-z0-9]{1,32}$/i.test(String(id || ''));

  function ago(iso) {
    const t = Date.parse(String(iso || '').replace(' ', 'T'));
    if (!t) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago';
    if (s < 86400 * 30) return Math.round(s / 86400) + 'd ago';
    return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  const API = () => (window.UC && window.UC.API) || '';
  // Instagram-style tile: first media thumb, else legacy image URL, else a text tile.
  function postTile(p) {
    const esc = window.UCP.esc;
    const media = Array.isArray(p.media) ? p.media : (p.media ? [p.media] : []);
    let img = '';
    if (media.length && validId(p.id)) img = API() + '/api/files/' + encodeURIComponent(p.collectionId || 'posts') + '/' + p.id + '/' + encodeURIComponent(media[0]) + '?token=' + encodeURIComponent((window.UC && UC.fileTokenNow && UC.fileTokenNow()) || '') + '&thumb=320x320';
    else if (p.image && safeUrl(p.image)) img = safeUrl(p.image);
    const label = (p.kind === 'case' ? 'Case: ' : '') + (p.title || String(p.text || '').slice(0, 80) || 'Post');
    const likes = Number(p.likes) || 0, com = Number(p.comments_count) || 0;
    return '<a class="uc-sec-tile' + (img ? ' has-img' : '') + '" href="#feed?post=' + encodeURIComponent(p.id) + '" aria-label="' + esc(label) + '">'
      + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">'
        : '<span class="uc-sec-tile-t">' + (p.kind === 'case' ? '<b>Case</b> ' : '') + esc(p.title || String(p.text || '').slice(0, 140)) + '</span>')
      + (media.length > 1 ? '<span class="uc-sec-tile-multi" aria-hidden="true">+' + (media.length - 1) + '</span>' : '')
      + '<span class="uc-sec-tile-meta"><span>' + likes + (likes === 1 ? ' like' : ' likes') + '</span><span>' + com + (com === 1 ? ' comment' : ' comments') + '</span><span>' + esc(ago(p.created)) + '</span></span></a>';
  }
  async function countOf(path) {
    const r = await window.UCP.api('GET', path + (path.indexOf('?') < 0 ? '?' : '&') + 'perPage=1&fields=id');
    return Number(r.totalItems != null ? r.totalItems : (r.items || []).length);
  }

  // ------------------------------------------------ another member's profile
  function renderOther(root, id) {
    const UCP = window.UCP, esc = UCP.esc;
    const own = root.querySelector('[data-pf-own]'), box = root.querySelector('[data-pf-other]');
    const title = root.querySelector('.uc-app-title');
    if (!box) return;
    if (own) own.hidden = true;
    box.hidden = false;
    if (title) title.innerHTML = 'A member of <em>the circle.</em>';
    const me = UCP.user();
    const state = (msg, act) => { box.innerHTML = '<div class="uc-card uc-empty-orbit" style="--uc-node-h:260;"><div class="uc-empty-nodes" aria-hidden="true"><i></i><u></u><i></i></div><p>' + msg + '</p>' + (act || '') + '</div>'; };
    if (!me) state('Member profiles are visible to signed-in members only.', '<button type="button" class="uc-pill-ink uc-pill-sm" data-pf-o-signin>Sign in</button>');
    else if (!UCP.online()) state('The network is offline right now. Try again in a moment.', '<a class="uc-pill-ghost uc-pill-sm" href="#network">Back to the network</a>');
    else box.innerHTML = '<p class="uc-sec-loading" role="status">Loading profile…</p>';
    let followRow = null, followers = null, u = null, busy = false;
    box.addEventListener('click', async (e) => {
      if (e.target.closest('[data-pf-o-signin]') && window.UC) { window.UC.openAuth('signin'); return; }
      if (e.target.closest('[data-pf-o-msg]') && window.UC && window.UC.openChat) { window.UC.openChat(id); return; }
      const fb = e.target.closest('[data-pf-o-follow]');
      if (!fb || busy || !me) return;
      busy = true; fb.disabled = true;
      try {
        if (followRow) { await UCP.api('DELETE', '/api/collections/follows/records/' + encodeURIComponent(followRow)); followRow = null; if (followers != null) followers--; UCP.toast('You no longer follow ' + esc((u && u.name) || 'this member') + '.'); }
        else { const r = await UCP.api('POST', '/api/collections/follows/records', { follower: me.id, following: id }); followRow = r.id; if (followers != null) followers++; UCP.toast('You follow ' + esc((u && u.name) || 'this member') + '.'); }
      } catch (err) { UCP.toast('Could not update follow right now.', 'warn'); }
      busy = false; fb.disabled = false;
      fb.textContent = followRow ? 'Following' : 'Follow'; fb.className = followRow ? 'uc-pill-ghost' : 'uc-pill-ink'; fb.setAttribute('aria-pressed', String(!!followRow));
      const fc = box.querySelector('[data-pf-o-followers]'); if (fc && followers != null) fc.textContent = String(followers);
    });
    if (!me || !UCP.online()) return;
    const q = (f) => encodeURIComponent(f);
    Promise.allSettled([
      UCP.api('GET', '/api/collections/users/records/' + id),
      UCP.api('GET', '/api/collections/posts/records?perPage=60&sort=-created&filter=' + q('author="' + id + '"')),
      countOf('/api/collections/follows/records?filter=' + q('following="' + id + '"')),
      countOf('/api/collections/follows/records?filter=' + q('follower="' + id + '"')),
      UCP.api('GET', '/api/collections/follows/records?perPage=1&fields=id&filter=' + q('follower="' + me.id + '" && following="' + id + '"'))
    ]).then(([ru, rp, rf1, rf2, rmine]) => {
      if (!box.isConnected) return;
      if (ru.status !== 'fulfilled') { state(ru.reason && ru.reason.status === 404 ? 'This member was not found, or their profile is not visible to you.' : 'Couldn’t load this profile right now.', '<a class="uc-pill-ghost uc-pill-sm" href="#network">Back to the network</a>'); return; }
      u = ru.value;
      followers = rf1.status === 'fulfilled' ? rf1.value : null;
      const followingN = rf2.status === 'fulfilled' ? rf2.value : null;
      followRow = rmine.status === 'fulfilled' && rmine.value.items && rmine.value.items[0] ? rmine.value.items[0].id : null;
      const posts = rp.status === 'fulfilled' ? (rp.value.items || []) : null;
      const postsN = posts ? Number(rp.value.totalItems != null ? rp.value.totalItems : posts.length) : null;
      const av = window.UC && window.UC.avatarUrl ? window.UC.avatarUrl(u, 160) : '';
      const chips = [u.programme, u.grad_year ? 'Class of ' + u.grad_year : '', u.tutorial_group ? 'Tutorial ' + u.tutorial_group : '',
        { alumnus: 'Alumnus', student: 'Student', staff: 'Staff' }[String(u.role || '').toLowerCase()] || '', u.mentor ? 'Mentor' : '', u.tutor ? 'Tutor' : '']
        .filter(Boolean).map((c) => '<span class="uc-sec-chip">' + esc(c) + '</span>').join('');
      const same = me.tutorial_group && u.tutorial_group && String(me.tutorial_group).trim().toLowerCase() === String(u.tutorial_group).trim().toLowerCase();
      const door = { points: 'Asks for ' + (Number(u.min_points) || 0) + ' points before a first message', request: 'Request first: send a short request before messaging', closed: 'Not accepting messages right now' }[u.contact_mode] || '';
      const city = cityOf(u.location);
      const num = (n) => (n == null ? '—' : String(n));
      box.innerHTML = '<div class="uc-card uc-sec-other">'
        + '<div class="uc-sec-other-top"><img class="uc-sec-other-av" src="' + esc(av) + '" alt="">'
        + '<div style="min-width:0;"><h2 class="uc-serif uc-sec-other-name">' + esc(u.name || 'UniCircle member') + '</h2>'
        + '<p class="uc-sec-other-hl">' + (u.headline ? esc(u.headline) : 'No headline yet') + '</p>'
        + (city ? '<a class="uc-pf-inline" href="#map?city=' + encodeURIComponent(city) + '">' + esc(city) + '</a>' : '')
        + (same ? ' <span class="uc-sec-chip is-same">Same tutorial group as you</span>' : '') + '</div></div>'
        + '<div class="uc-sec-chips">' + (chips || '<span class="uc-sec-chip is-muted">Cohort not set</span>') + '</div>'
        + '<div class="uc-sec-counts"><span><b>' + num(postsN) + '</b> ' + (postsN === 1 ? 'post' : 'posts') + '</span><span><b data-pf-o-followers>' + num(followers) + '</b> followers</span><span><b>' + num(followingN) + '</b> following</span></div>'
        + '<div class="uc-net-actions">'
        + '<button type="button" class="' + (followRow ? 'uc-pill-ghost' : 'uc-pill-ink') + '" data-pf-o-follow aria-pressed="' + !!followRow + '">' + (followRow ? 'Following' : 'Follow') + '</button>'
        + '<button type="button" class="uc-pill-ghost" data-pf-o-msg' + (u.contact_mode === 'closed' ? ' disabled' : '') + '>Message</button>'
        + '<button type="button" class="uc-pill-ghost" data-uc-collab data-uc-peer="' + esc(u.id) + '" data-name="' + esc(u.name || '') + '">Collaborate</button>'
        + (u.mentor || u.tutor ? '<a class="uc-pill-ghost" href="#mentoring?q=' + encodeURIComponent(u.name || '') + '">Request ' + (u.mentor ? 'mentoring' : 'tutoring') + '</a>' : '')
        + '</div>'
        + (door ? '<p class="uc-net-door">' + esc(door) + '</p>' : '')
        + '<p class="uc-sec-fine"><a href="#network">← Back to the network</a></p></div>'
        + '<div class="uc-card"><h2 class="uc-h2" style="margin:0 0 14px;">Posts</h2><div class="uc-sec-grid">'
        + (posts == null ? '<p class="uc-pf-empty">Couldn’t load posts right now.</p>' : posts.length ? posts.map(postTile).join('') : '<p class="uc-pf-empty">No posts yet.</p>')
        + '</div></div>';
      if (window.Iconify) window.Iconify.scan(box);
    });
  }

  window.UCPages['profile'] = function (root) {
    const UCP = window.UCP;
    const esc = UCP.esc;
    const $ = (s) => root.querySelector(s);
    const page = $('.uc-pf-page') || root;
    const counts = { posts: null, peers: null, followers: null, following: null };
    const otherId = (UCP.params && UCP.params().get('id')) || '';
    const me0 = UCP.user();
    if (otherId && validId(otherId) && !(me0 && me0.id === otherId)) { renderOther(root, otherId); return; }

    // ------------------------------------------------------------- identity
    function fill() {
      const u = UCP.user();
      const nameEl = $('[data-pf="name"]');
      if (!nameEl) return;
      if (!u) {
        nameEl.textContent = 'You’re signed out';
        $('[data-pf="headline"]').textContent = 'Sign in to see and edit your profile.';
        return;
      }
      nameEl.textContent = u.name || 'Your name';

      const hl = $('[data-pf="headline"]');
      hl.textContent = u.headline || 'Add a headline so classmates can find you.';
      hl.style.color = u.headline ? '' : 'var(--uc-muted)';

      const deg = $('[data-pf="degree"]');
      deg.hidden = !u.degree;
      deg.innerHTML = u.degree
        ? '<a href="#network?' + new URLSearchParams({ q: u.degree }).toString() + '" class="uc-pf-inline">' + esc(u.degree) + '</a>'
        : '';

      fillMedia();

      const loc = $('[data-pf="location"]');
      const city = cityOf(u.location);
      loc.innerHTML = u.location
        ? '<a href="#map?' + new URLSearchParams({ city }).toString() + '" class="uc-pf-inline" title="See ' + esc(city) + ' on the map">'
          + '<span class="iconify" data-icon="ph:map-pin-bold" aria-hidden="true"></span> ' + esc(u.location) + '</a>'
        : '<button type="button" class="uc-pf-linkbtn" data-pf-edit>Add your city</button>';

      const m = $('[data-pf="mentor"]');
      const mt = [];
      if (u.mentor) mt.push('mentoring' + (u.mentor_offer ? ' · ' + u.mentor_offer : ''));
      if (u.tutor) mt.push('tutoring' + (u.tutor_subjects ? ' · ' + u.tutor_subjects : ''));
      m.textContent = mt.length ? 'Open to ' + mt.join(' and ') : 'Mentoring & tutoring: not offered';
      m.setAttribute('title', mt.length ? 'See the Mentor & Tutor page' : 'See how mentoring and tutoring work');

      const about = $('[data-pf="about"]');
      const parts = [];
      if (u.headline) parts.push('<p style="margin:0 0 8px;"><strong style="color:var(--uc-ink);">' + esc(u.headline) + '</strong></p>');
      if (u.degree || u.location) {
        parts.push('<p style="margin:0 0 8px;">' + [u.degree ? 'Studied ' + esc(u.degree) : '', u.location ? 'based in ' + esc(u.location) : '']
          .filter(Boolean).join(', ') + '.</p>');
      }
      parts.push('<p style="margin:0;">' + (u.mentor
        ? 'Open to mentoring' + (u.mentor_offer ? ' — ' + esc(u.mentor_offer) : '') + '.'
        : 'Not offering mentoring right now. <button type="button" class="uc-pf-linkbtn" data-pf-edit>Offer mentorship</button>') + '</p>');
      about.innerHTML = u.headline || u.degree || u.location || u.mentor ? parts.join('')
        : '<p style="margin:0;">Tell your circle what you do and what you can help with — <button type="button" class="uc-pf-linkbtn" data-pf-edit>add a headline, programme and mentoring offer</button>.</p>';

      fillMentoring();
      fillContact();
      renderCounts();
      if (window.Iconify) window.Iconify.scan(page);
    }

    // ------------------------------------------------ mentoring & tutoring
    const mtForm = $('[data-pf-mt-form]');
    function fillMentoring() {
      const u = UCP.user();
      if (!mtForm) return;
      const f = mtForm.elements;
      f.role.value = u && /^(alumnus|student|staff)$/.test(String(u.role || '')) ? u.role : '';
      f.mentor.checked = !!(u && u.mentor);
      f.mentor_offer.value = (u && u.mentor_offer) || '';
      f.tutor.checked = !!(u && u.tutor);
      f.tutor_subjects.value = (u && u.tutor_subjects) || '';
      Array.from(f).forEach((el) => { if (el.tagName !== 'BUTTON') el.disabled = !u; });
    }
    if (mtForm) mtForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const u = UCP.user();
      if (!u) { if (window.UC) window.UC.openAuth('signin'); return; }
      if (!/^[a-z0-9]{1,32}$/i.test(String(u.id || ''))) { UCP.toast('Could not save your settings.', 'warn'); return; }
      const f = mtForm.elements;
      const btn = $('[data-pf-mt-save]');
      const body = {
        role: f.role.value,
        mentor: f.mentor.checked,
        mentor_offer: f.mentor_offer.value.trim().slice(0, 200),
        tutor: f.tutor.checked,
        tutor_subjects: f.tutor_subjects.value.trim().slice(0, 200)
      };
      if (btn) btn.disabled = true;
      try {
        const r = await window.UC.api('PATCH', '/api/collections/users/records/' + u.id, body);
        window.UC.state.user = Object.assign({}, window.UC.state.user, body, r && typeof r === 'object' ? r : {});
        UCP.toast('Mentoring & tutoring settings saved.');
        if (page.isConnected) fill();
      } catch (err) {
        UCP.toast('Could not save your settings — please try again.', 'warn');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    function renderCounts() {
      const set = (k, v) => { const el = $('[data-pf-count="' + k + '"]'); if (el) el.textContent = v == null ? '—' : String(v); };
      set('posts', counts.posts);
      set('followers', counts.followers);
      set('following', counts.following);
      const line = $('[data-pf-count-line]');
      if (line) {
        line.textContent = counts.posts == null ? '—'
          : counts.posts + (counts.posts === 1 ? ' post' : ' posts')
            + (counts.followers != null ? ' · ' + counts.followers + (counts.followers === 1 ? ' follower' : ' followers') : '')
            + (counts.following != null ? ' · ' + counts.following + ' following' : '')
            + (counts.peers != null ? ' · ' + counts.peers + (counts.peers === 1 ? ' conversation' : ' conversations') : '');
      }
    }


    // ------------------------------------------- shared: save to users record
    const UCx = () => window.UC;
    function adoptUser(r, body) {
      UCx().state.user = Object.assign({}, UCx().state.user, body || {}, r && typeof r === 'object' ? r : {});
      try {
        const a = JSON.parse(localStorage.getItem('uc_auth') || 'null');
        if (a && typeof a === 'object') { a.user = UCx().state.user; localStorage.setItem('uc_auth', JSON.stringify(a)); }
      } catch (e) { /* storage unavailable */ }
    }
    const ownId = () => { const u = UCP.user(); return u && validId(u.id) ? u.id : null; };
    const needUser = () => { if (UCP.user()) return true; if (window.UC && window.UC.openAuth) window.UC.openAuth('signin'); return false; };

    // ------------------------------------------------------- cover + avatar
    let bandFx = null;
    function fillMedia() {
      const u = UCP.user();
      const av = $('[data-pf="avatar"]');
      if (av) {
        if (u && u.avatar && UCx() && UCx().avatarUrl) {
          av.innerHTML = '<img src="' + esc(UCx().avatarUrl(u, 256)) + '" alt="' + esc((u.name || 'Your') + ' profile photo') + '">';
        } else {
          av.textContent = initials((u && (u.name || u.email)) || '?');
        }
      }
      const img = $('[data-pf-cover-img]');
      const cv = $('[data-pf-cover-canvas]');
      const rm = $('[data-pf-cover-remove]');
      const url = u && UCx() && UCx().coverUrl ? UCx().coverUrl(u, 1584, 396) : null;
      if (img) { img.hidden = !url; if (url) img.src = url; else img.removeAttribute('src'); }
      if (rm) rm.hidden = !url;
      if (cv) {
        cv.hidden = !!url;
        if (!url && !bandFx && window.UCConstellation && typeof window.UCConstellation.mount === 'function') {
          try {
            const pal = window.UCTheme && window.UCTheme.palette ? window.UCTheme.palette(0.62) : null;
            bandFx = window.UCConstellation.mount(cv, Object.assign({ count: 36, wash: null }, pal ? { palette: pal } : {}));
          } catch (e) { bandFx = null; }
        }
      }
      const own = !!u;
      root.querySelectorAll('[data-pf-photo-change],[data-pf-cover-change]').forEach((b) => { b.hidden = !own; });
    }

    async function changeImage(kind) {
      if (!needUser()) return;
      const id = ownId();
      const U = UCx();
      if (!id || !U.pickImage || !U.cropImage || !U.uploadMedia) { UCP.toast('Image upload is not available right now.', 'warn'); return; }
      const isAv = kind === 'avatar';
      let file;
      try { file = await U.pickImage(); } catch (e) { file = null; }
      if (!file) return;
      let out;
      try {
        out = await U.cropImage(file, isAv
          ? { width: 400, height: 400, mime: 'image/jpeg', maxBytes: 2 * 1024 * 1024 }
          : { width: 1584, height: 396, mime: 'image/jpeg', maxBytes: 5 * 1024 * 1024 });
      } catch (e) { UCP.toast(e && e.message ? e.message : 'Could not read that image.', 'warn'); return; }
      const url = URL.createObjectURL(out.blob);
      const kb = Math.max(1, Math.round(out.blob.size / 1024));
      let saving = false;
      const close = UCP.dialog({
        title: isAv ? 'New profile photo' : 'New cover image',
        body: '<div class="uc-pf-prev"><img src="' + esc(url) + '" alt="Preview of your new ' + (isAv ? 'photo' : 'cover') + '"' + (isAv ? ' class="uc-pf-prev-av"' : '') + '>'
          + '<p class="uc-pf-fine" style="margin:0;text-align:center;">Cropped to ' + (isAv ? '400 × 400' : '1584 × 396') + ', about ' + kb + ' KB. Visible to all UniCircle members.</p></div>',
        actions: [
          { label: 'Cancel', onClick: (c) => { if (!saving) c(); } },
          { label: 'Save', primary: true, onClick: async (c, d) => {
            if (saving) return;
            saving = true;
            const btn = d && d.querySelector('button.uc-btn-dark');
            if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
            try {
              const r = await U.uploadMedia('/api/collections/users/records/' + id, 'PATCH', {}, isAv ? 'avatar' : 'cover', out.blob, out.name);
              adoptUser(r);
              UCP.toast(isAv ? 'Photo updated.' : 'Cover updated.');
              c();
              if (page.isConnected) fillMedia();
            } catch (err) {
              saving = false;
              if (btn) { btn.disabled = false; btn.textContent = 'Save'; }
              UCP.toast(err && err.message ? err.message : 'Could not upload the image.', 'warn');
            }
          } }
        ]
      });
      if (close && close.el) close.el.addEventListener('close', () => URL.revokeObjectURL(url));
    }

    function removeCover() {
      if (!needUser()) return;
      const id = ownId();
      if (!id) return;
      UCP.dialog({
        title: 'Remove your cover?',
        body: '<p style="margin:0;">Your cover image will be deleted and the calm default band shows instead.</p>',
        actions: [
          { label: 'Keep it' },
          { label: 'Remove cover', primary: true, onClick: async (c) => {
            try {
              const r = await UCx().api('PATCH', '/api/collections/users/records/' + id, { cover: null });
              adoptUser(r, { cover: '' });
              UCP.toast('Cover removed.');
              c();
              if (page.isConnected) fillMedia();
            } catch (err) { UCP.toast(err && err.message ? err.message : 'Could not remove the cover.', 'warn'); }
          } }
        ]
      });
    }

    // ------------------------------------------------------- contact settings
    const ctForm = $('[data-pf-ct-form]');
    function ctSync() {
      if (!ctForm) return;
      const mode = (ctForm.elements.contact_mode.value || 'open');
      const box = $('[data-pf-ct-points]');
      if (box) box.hidden = mode !== 'points';
    }
    function fillContact() {
      if (!ctForm) return;
      const u = UCP.user();
      const f = ctForm.elements;
      const mode = u && /^(open|points|request|closed)$/.test(String(u.contact_mode || '')) ? u.contact_mode : 'open';
      Array.from(f.contact_mode).forEach((r) => { r.checked = r.value === mode; });
      f.min_points.value = u && u.min_points != null && u.min_points !== '' ? String(u.min_points) : '10';
      f.accepts_internship.checked = !!(u && u.accepts_internship);
      f.accepts_mentoring.checked = !!(u && u.accepts_mentoring);
      f.accepts_collab.checked = !!(u && u.accepts_collab);
      const have = $('[data-pf-ct-have]');
      if (have) { const n = Number(u && u.points) || 0; have.textContent = 'You have ' + n + ' status point' + (n === 1 ? '' : 's') + '.'; }
      Array.from(f).forEach((el) => { if (el.tagName !== 'BUTTON') el.disabled = !u; });
      ctSync();
    }
    if (ctForm) {
      ctForm.addEventListener('change', ctSync);
      ctForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!needUser()) return;
        const id = ownId();
        if (!id) { UCP.toast('Could not save your settings.', 'warn'); return; }
        const f = ctForm.elements;
        const mode = f.contact_mode.value || 'open';
        let min = Math.round(Number(f.min_points.value));
        if (!isFinite(min)) min = 10;
        min = Math.max(0, Math.min(10000, min));
        const body = {
          contact_mode: mode, min_points: min,
          accepts_internship: f.accepts_internship.checked,
          accepts_mentoring: f.accepts_mentoring.checked,
          accepts_collab: f.accepts_collab.checked
        };
        const btn = $('[data-pf-ct-save]');
        if (btn) btn.disabled = true;
        try {
          const r = await UCx().api('PATCH', '/api/collections/users/records/' + id, body);
          adoptUser(r, body);
          UCP.toast('Contact settings saved.');
          if (page.isConnected) fillContact();
        } catch (err) {
          UCP.toast(err && err.message ? err.message : 'Could not save your settings.', 'warn');
        } finally { if (btn) btn.disabled = false; }
      });
    }

    // ----------------------------------------------------------- my colour
    // Stored accent_hue: 1..360 (360 = hue 0), 0/empty = default look.
    const T = window.UCTheme;
    const colNote = $('[data-pf-col-note]');
    const slider = $('[data-pf-hue]');
    const hueN = $('[data-pf-hue-n]');
    let committed = T ? T.get() : null;
    let settingsRow = null;
    function showHue(h) {
      if (slider && h != null) slider.value = String(h);
      if (hueN) hueN.textContent = h == null ? 'default' : String(h);
      root.querySelectorAll('[data-pf-swatch]').forEach((b) => {
        const v = b.dataset.pfSwatch === '' ? null : Number(b.dataset.pfSwatch);
        b.setAttribute('aria-pressed', String(v === h));
      });
    }
    if (T && slider) {
      const sw = $('[data-pf-swatches]');
      sw.innerHTML = (T.presets || []).map((p) =>
        '<button type="button" class="uc-pf-swatch" data-pf-swatch="' + (p.hue == null ? '' : Number(p.hue)) + '" aria-pressed="false">'
        + '<i style="background:' + (p.hue == null ? 'oklch(0.34 0.02 90)' : 'oklch(0.5 0.13 ' + Number(p.hue) + ')') + '"></i>' + esc(p.name) + '</button>').join('');
      sw.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pf-swatch]');
        if (!b) return;
        const h = b.dataset.pfSwatch === '' ? null : Number(b.dataset.pfSwatch);
        T.set(h); showHue(h);
      });
      slider.addEventListener('input', () => {
        const h = Math.max(0, Math.min(360, Math.round(Number(slider.value) || 0)));
        T.set(h); showHue(T.get());
      });
      showHue(committed);
      $('[data-pf-col-cancel]').addEventListener('click', () => { T.set(committed); showHue(committed); if (colNote) colNote.textContent = 'Back to your saved colour.'; });
      $('[data-pf-col-reset]').addEventListener('click', () => { T.set(null); showHue(null); if (colNote) colNote.textContent = 'Default colour. Press Save to keep it.'; });
      $('[data-pf-col-save]').addEventListener('click', async () => {
        if (!needUser()) return;
        const id = ownId();
        if (!id) return;
        const cur = T.get();
        const val = cur == null ? 0 : (cur === 0 ? 360 : Math.max(1, Math.min(360, Math.round(cur))));
        const btn = $('[data-pf-col-save]');
        btn.disabled = true;
        try {
          if (!settingsRow) {
            const r = await UCx().api('GET', '/api/collections/user_settings/records?perPage=1&filter=' + encodeURIComponent('(user="' + id + '")'));
            settingsRow = (r.items || [])[0] || null;
          }
          if (settingsRow) settingsRow = await UCx().api('PATCH', '/api/collections/user_settings/records/' + settingsRow.id, { accent_hue: val });
          else settingsRow = await UCx().api('POST', '/api/collections/user_settings/records', { user: id, accent_hue: val });
          committed = cur;
          UCP.toast('Colour saved.');
          if (colNote) colNote.textContent = 'Saved.';
        } catch (err) {
          UCP.toast(err && err.message ? err.message : 'Could not save your colour.', 'warn');
        } finally { btn.disabled = false; }
      });
      // bring the server copy in (the device copy shows first)
      const id0 = ownId();
      if (id0 && UCP.online()) {
        UCx().api('GET', '/api/collections/user_settings/records?perPage=1&filter=' + encodeURIComponent('(user="' + id0 + '")'))
          .then((r) => {
            if (!page.isConnected) return;
            settingsRow = (r.items || [])[0] || null;
            if (!settingsRow) return;
            const v = Math.round(Number(settingsRow.accent_hue) || 0);
            const h = v <= 0 ? null : (v >= 360 ? 0 : v);
            if (h !== T.get() && T.get() === committed) { T.set(h); committed = h; showHue(h); }
          }).catch(() => { /* keep device copy */ });
      }
    } else if ($('#uc-pf-colour')) { $('#uc-pf-colour').hidden = true; }

    // ------------------------------------------------------ delete account
    function deleteAccount() {
      if (!needUser()) return;
      const id = ownId();
      if (!id) return;
      let go;
      const close = UCP.dialog({
        title: 'Delete my account',
        body: '<p style="margin:0 0 8px;">This permanently removes your profile, messages, mentorships, uploads, points and the events you host. <strong>It cannot be undone.</strong></p>'
          + '<label for="uc-pf-del-in" class="uc-mc-label">Type DELETE to confirm</label>'
          + '<input id="uc-pf-del-in" class="uc-pf-del-in" type="text" autocomplete="off" autocapitalize="characters" maxlength="10">',
        actions: [
          { label: 'Keep my account' },
          { label: 'Delete forever', primary: true, onClick: async (c, d) => {
            const inp = d.querySelector('#uc-pf-del-in');
            if (!inp || inp.value.trim() !== 'DELETE') { UCP.toast('Type DELETE to confirm.', 'warn'); return; }
            go.disabled = true;
            try {
              await UCx().api('DELETE', '/api/collections/users/records/' + id);
              try { localStorage.removeItem('uc_auth'); } catch (e) { /* ignore */ }
              c();
              location.hash = '';
              location.reload();
            } catch (err) {
              go.disabled = false;
              UCP.toast(err && err.message ? err.message : 'Could not delete the account.', 'warn');
            }
          } }
        ]
      });
      go = close.el.querySelector('button.uc-btn-dark');
      go.disabled = true;
      close.el.querySelector('#uc-pf-del-in').addEventListener('input', (e) => { go.disabled = e.target.value.trim() !== 'DELETE'; });
    }

    // -------------------------------------------------------------- posts
    function renderPosts(items, err) {
      const box = $('[data-pf-posts]');
      if (!box) return;
      if (err) { box.innerHTML = '<p class="uc-pf-empty">' + esc(err) + '</p>'; return; }
      if (!items.length) {
        box.innerHTML = '<p class="uc-pf-empty">You haven’t posted yet. <button type="button" class="uc-pf-linkbtn" data-pf-compose>Write your first post</button></p>';
        return;
      }
      box.innerHTML = items.map(postTile).join('');
    }

    async function loadData() {
      const u = UCP.user();
      if (!u) { renderPosts([], 'Sign in to see your posts.'); return; }
      if (!UCP.online()) {
        renderPosts([], 'The network is offline right now — your posts will show when it’s back.');
        $('[data-pf-stats-note]').textContent = 'Offline — counts unavailable';
        return;
      }
      if (!validId(u.id)) { renderPosts([], 'Couldn’t load your posts.'); return; }
      const postsQ = '/api/collections/posts/records?perPage=50&sort=-created&filter=' + encodeURIComponent("(author='" + u.id + "')");
      const msgQ = '/api/collections/messages/records?perPage=200&fields=sender,recipient&filter='
        + encodeURIComponent("(sender='" + u.id + "' || recipient='" + u.id + "')");
      const fq = (f) => '/api/collections/follows/records?filter=' + encodeURIComponent(f);
      const [posts, msgs, fol1, fol2] = await Promise.allSettled([UCP.api('GET', postsQ), UCP.api('GET', msgQ),
        countOf(fq('following="' + u.id + '"')), countOf(fq('follower="' + u.id + '"'))]);
      counts.followers = fol1.status === 'fulfilled' ? fol1.value : null;
      counts.following = fol2.status === 'fulfilled' ? fol2.value : null;
      if (!page.isConnected) return;
      if (posts.status === 'fulfilled') {
        counts.posts = Number(posts.value.totalItems != null ? posts.value.totalItems : (posts.value.items || []).length);
        renderPosts(posts.value.items || []);
      } else {
        renderPosts([], 'Couldn’t load your posts right now.');
      }
      if (msgs.status === 'fulfilled') {
        const peers = new Set();
        (msgs.value.items || []).forEach((m) => {
          if (m.sender && m.sender !== u.id) peers.add(m.sender);
          if (m.recipient && m.recipient !== u.id) peers.add(m.recipient);
        });
        counts.peers = peers.size;
      }
      renderCounts();
    }

    // ------------------------------------------------------- saved (own only)
    let savedLoaded = false;
    const savedEmpty = '<p class="uc-pf-empty">Nothing saved yet. Use the bookmark on a post or a job.</p>';
    async function loadSaved() {
      const box = $('[data-pf-saved]'); const u = UCP.user();
      if (!box) return;
      if (!u) { box.innerHTML = '<p class="uc-pf-empty">Sign in to see what you saved.</p>'; return; }
      if (!UCP.online()) { box.innerHTML = '<p class="uc-pf-empty">The network is offline right now.</p>'; return; }
      box.innerHTML = '<p class="uc-sec-loading" role="status">Loading saved items…</p>';
      try {
        const r = await UCP.api('GET', '/api/collections/saves/records?perPage=100&sort=-created&expand=post,job&filter=' + encodeURIComponent('user="' + u.id + '"'));
        const items = r.items || [];
        savedLoaded = true;
        if (!items.length) { box.innerHTML = savedEmpty; return; }
        box.innerHTML = items.map((sv) => {
          const p = sv.expand && sv.expand.post, j = sv.expand && sv.expand.job;
          const href = p ? '#feed?post=' + encodeURIComponent(p.id) : j ? '#jobs?id=' + encodeURIComponent(j.id) : '';
          const t = p ? (p.title || String(p.text || '').slice(0, 120)) : j ? j.title + (j.company ? ' · ' + j.company : '') : 'No longer available';
          return '<div class="uc-sec-saved"><span class="uc-sec-chip">' + (p ? (p.kind === 'case' ? 'Case' : 'Post') : j ? 'Job' : 'Removed') + '</span>'
            + (href ? '<a href="' + href + '">' + esc(t) + '</a>' : '<span>' + esc(t) + '</span>')
            + '<button type="button" class="uc-pf-linkbtn" data-pf-unsave="' + esc(sv.id) + '">Remove</button></div>';
        }).join('');
      } catch (e) { box.innerHTML = '<p class="uc-pf-empty">Couldn’t load saved items right now. <button type="button" class="uc-pf-linkbtn" data-pf-saved-retry>Try again</button></p>'; }
    }
    async function unsave(id, btn) {
      btn.disabled = true;
      try {
        await UCP.api('DELETE', '/api/collections/saves/records/' + encodeURIComponent(id));
        btn.closest('.uc-sec-saved').remove(); UCP.toast('Removed from saved.');
        const box = $('[data-pf-saved]'); if (box && !box.querySelector('.uc-sec-saved')) box.innerHTML = savedEmpty;
      } catch (e) { btn.disabled = false; UCP.toast('Could not remove it right now.', 'warn'); }
    }

    // ------------------------------------------------------------- cohort
    const coForm = $('[data-pf-co-form]');
    function fillCohort() {
      const u = UCP.user(); if (!coForm) return;
      coForm.elements.programme.value = (u && u.programme) || '';
      coForm.elements.grad_year.value = (u && Number(u.grad_year)) || '';
      coForm.elements.tutorial_group.value = (u && u.tutorial_group) || '';
      Array.from(coForm.elements).forEach((el) => { el.disabled = !u; });
    }
    if (coForm) coForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const note = $('[data-pf-co-note]'); const id = ownId();
      if (!id) { needUser(); return; }
      const el = coForm.elements;
      const body = { programme: el.programme.value.trim().slice(0, 120), tutorial_group: el.tutorial_group.value.trim().slice(0, 40) };
      const y = el.grad_year.value.trim();
      if (y && (!/^\d{4}$/.test(y) || Number(y) < 1950 || Number(y) > 2100)) { note.textContent = 'Graduation year: four digits between 1950 and 2100.'; el.grad_year.focus(); return; }
      body.grad_year = y ? Number(y) : 0;
      const btn = $('[data-pf-co-save]'); btn.disabled = true; note.textContent = 'Saving…';
      try {
        const r = await UCx().api('PATCH', '/api/collections/users/records/' + id, body);
        adoptUser(r, body); fill(); fillCohort();
        note.textContent = 'Saved. Classmates can now find you.';
      } catch (err) { note.textContent = err && err.message ? 'Could not save: ' + err.message : 'Could not save right now.'; }
      btn.disabled = false;
    });

    // ------------------------------------------------------------ actions
    // UC.openProfile() replaces UC.state.user on save; re-fill when it changes.
    function edit() {
      if (!(window.UC && window.UC.openProfile)) return;
      const before = UCP.user();
      window.UC.openProfile();
      let n = 0;
      const t = setInterval(() => {
        n++;
        if (!page.isConnected || n > 600) { clearInterval(t); return; }
        if (UCP.user() !== before) { clearInterval(t); fill(); }
      }, 500);
    }

    function contactInfo() {
      const u = UCP.user();
      if (!u) { if (window.UC) window.UC.openAuth('signin'); return; }
      const li = safeUrl(u.linkedin_url);
      const body = '<dl class="uc-net-dl">'
        + '<div class="uc-net-dl-r"><dt>Email</dt><dd>' + (u.email
          ? '<a href="mailto:' + esc(u.email) + '">' + esc(u.email) + '</a>' : 'Hidden') + '</dd></div>'
        + '<div class="uc-net-dl-r"><dt>LinkedIn</dt><dd>' + (li
          ? '<a href="' + esc(li) + '" target="_blank" rel="noopener noreferrer">' + esc(li.replace(/^https:\/\/(www\.)?/i, '')) + ' ↗</a>'
          : 'Not added yet — use “Import from LinkedIn”.') + '</dd></div>'
        + '</dl><p style="margin:12px 0 0;font-size:12px;color:var(--uc-muted);">Members reach you through UniCircle messages; your email is not shown in the directory.</p>';
      UCP.dialog({
        title: 'Contact info', body,
        actions: [{ label: 'Edit profile', onClick: (close) => { close(); edit(); } }, { label: 'Close', primary: true }]
      });
    }

    function selectTab(name, focus) {
      root.querySelectorAll('[data-pf-tab]').forEach((b) => {
        const on = b.dataset.pfTab === name;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        b.classList.toggle('uc-pill-ink', on);
        b.classList.toggle('uc-pill-ghost', !on);
        if (on && focus) b.focus();
      });
      root.querySelectorAll('[data-pf-panel]').forEach((p) => { p.hidden = p.dataset.pfPanel !== name; });
    }

    // Event delegation: some buttons are re-rendered by fill()/renderPosts().
    page.addEventListener('click', (e) => {
      const t = e.target.closest('button, a');
      if (!t || !page.contains(t)) return;
      if (t.hasAttribute('data-pf-edit')) { edit(); return; }
      if (t.hasAttribute('data-pf-enhance')) {
        if (!UCP.user()) { window.UC && window.UC.openAuth('signin'); return; }
        if (window.UC && window.UC.openLinkedIn) window.UC.openLinkedIn(); else edit();
        return;
      }
      if (t.hasAttribute('data-pf-contact')) { contactInfo(); return; }
      if (t.hasAttribute('data-pf-photo-change')) { changeImage('avatar'); return; }
      if (t.hasAttribute('data-pf-cover-change')) { changeImage('cover'); return; }
      if (t.hasAttribute('data-pf-cover-remove')) { removeCover(); return; }
      if (t.hasAttribute('data-pf-delete')) { deleteAccount(); return; }
      if (t.hasAttribute('data-pf-compose')) { UCP.go('feed', { compose: 1 }); return; }
      if (t.hasAttribute('data-pf-unsave')) { unsave(t.dataset.pfUnsave, t); return; }
      if (t.hasAttribute('data-pf-saved-retry')) { loadSaved(); return; }
      if (t.hasAttribute('data-pf-tab')) { selectTab(t.dataset.pfTab); if (t.dataset.pfTab === 'saved' && !savedLoaded) loadSaved(); }
    });
    const tablist = $('[role="tablist"]');
    if (tablist) tablist.addEventListener('keydown', (e) => {
      const tabs = Array.from(tablist.querySelectorAll('[data-pf-tab]'));
      const i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      let j = -1;
      if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = tabs.length - 1;
      if (j >= 0) { e.preventDefault(); selectTab(tabs[j].dataset.pfTab, true); if (tabs[j].dataset.pfTab === 'saved' && !savedLoaded) loadSaved(); }
    });

    fill(); fillCohort();
    const sec = UCP.params ? UCP.params().get('section') : null;
    if (sec === 'saved') { selectTab('saved'); loadSaved(); }
    if (sec === 'mentoring' || sec === 'cohort') {
      const card = $(sec === 'cohort' ? '#uc-pf-cohort' : '#uc-pf-mentoring');
      if (card) setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
    loadData().catch(() => renderPosts([], 'Couldn’t load your posts right now.'));

    // Slots filled by other lanes (points, deep profile, collaboration inbox).
    ['profilePoints', 'profileDeep', 'profileSupporter'].forEach((n) => {
      try { if (window.UCPages && typeof window.UCPages[n] === 'function') window.UCPages[n](root); } catch (e) { console.warn('[profile] slot ' + n, e); }
    });
    try {
      if (window.UCCollab && window.UCCollab.mountInbox) window.UCCollab.mountInbox(root.querySelector('[data-uc-slot="collab"]'));
    } catch (e) { console.warn('[profile] collab slot', e); }
    try { mountJevMemory(); } catch (e) { console.warn('[profile] jev memory', e); }

    // ------------------------------------------- Jev's memory (own profile only)
    // Rows are written only by the Jev hook (backend/pb_hooks/uc_jev.pb.js); the owner can
    // read and delete them (jev_memory rules in backend/init_schema.py).
    function mountJevMemory() {
      const u = UCP.user();
      const anchor = $('#uc-pf-account');
      if (!u || !validId(u.id) || !UCP.online() || !anchor || $('#uc-pf-jev')) return;
      const card = document.createElement('div');
      card.className = 'uc-card';
      card.id = 'uc-pf-jev';
      card.setAttribute('aria-labelledby', 'uc-pf-jev-title');
      card.innerHTML = '<h2 class="uc-h2" id="uc-pf-jev-title" style="margin:0 0 6px;">Jev’s memory</h2>'
        + '<p class="uc-pf-fine" style="margin:0 0 12px;">Short notes Jev, the assistant, keeps to help you later. Only you can see them. <a href="privacy.html#jev">How Jev works</a></p>'
        + '<ul class="uc-pf-jev-list" style="list-style:none;margin:0 0 12px;padding:0;display:grid;gap:6px;"></ul>'
        + '<button type="button" class="uc-pill-ghost uc-pill-sm" data-jev-forget hidden>Forget everything</button>';
      anchor.parentNode.insertBefore(card, anchor);
      const list = card.querySelector('ul');
      const forget = card.querySelector('[data-jev-forget]');
      const base = '/api/collections/jev_memory/records';
      let rows = [];
      const render = (msg) => {
        forget.hidden = !rows.length;
        list.innerHTML = rows.length ? rows.map((r) =>
          '<li style="display:flex;gap:8px;align-items:center;justify-content:space-between;">'
          + '<span>' + esc(r.text) + ' <small style="color:var(--uc-muted);">' + esc(ago(r.created)) + '</small></span>'
          + '<button type="button" class="uc-pill-ghost uc-pill-sm" data-jev-del="' + esc(r.id) + '" aria-label="Forget: ' + esc(r.text) + '">Delete</button></li>').join('')
          : '<li class="uc-pf-fine" style="color:var(--uc-muted);">' + esc(msg || 'Jev has not stored anything about you.') + '</li>';
      };
      const loadRows = () => UCx().api('GET', base + '?perPage=100&sort=-created&filter=' + encodeURIComponent('(user="' + u.id + '")'))
        .then((r) => { rows = (r.items || []); render(); })
        .catch((err) => { rows = []; render(err && err.status === 404 ? 'Jev’s memory is not set up on this server yet.' : 'Could not load Jev’s memory.'); });
      card.addEventListener('click', async (e) => {
        const del = e.target.closest('[data-jev-del]');
        if (del) {
          del.disabled = true;
          try { await UCx().api('DELETE', base + '/' + encodeURIComponent(del.dataset.jevDel)); rows = rows.filter((r) => r.id !== del.dataset.jevDel); render(); UCP.toast('Forgotten.'); }
          catch (err) { del.disabled = false; UCP.toast('Could not delete that note.', 'warn'); }
          return;
        }
        if (e.target.closest('[data-jev-forget]')) {
          UCP.dialog({
            title: 'Forget everything',
            body: '<p style="margin:0;">Jev will forget all ' + rows.length + ' notes about you. This cannot be undone.</p>',
            actions: [{ label: 'Keep them' }, { label: 'Forget everything', primary: true, onClick: async (c) => {
              const ids = rows.map((r) => r.id);
              let failed = 0;
              for (const id of ids) { try { await UCx().api('DELETE', base + '/' + encodeURIComponent(id)); } catch (err) { failed++; } }
              c();
              await loadRows();
              UCP.toast(failed ? 'Some notes could not be deleted.' : 'Jev forgot everything.', failed ? 'warn' : 'ok');
            } }]
          });
        }
      });
      render('Loading…');
      loadRows();
    }
  };
})();
