/* UniCircle page module: #feed -- see js/pages/_shared.js and docs/social/CONTRACT.md (lane C1).

   Members-only social feed on PocketBase: composer (text + up to 4 photos, multipart `media`),
   posts with pagination, likes (post_likes, optimistic + rollback, count from the server),
   comments with one-level replies (comments), saves, follows, report (reports), edit/delete own
   post, hashtags (#feed?tag=x -> filter tags ~ ",x,"), deep link #feed?post=<id>, lightbox,
   pinned announcements (kind=announcement) and Case posts (kind=case -> #pbl-hub).

   Also exposes window.UCSocial: small helpers shared with explore.js and notifications.js.
   Never uses the legacy `.feed-posts-list` / `.uc-live-post` classes (unicircle.js observes those). */
(function () {
  'use strict';
  window.UCPages = window.UCPages || {};

  const PER_PAGE = 20;
  const SYSTEM_NAME = 'UniCircle';
  const MAX_FILES = 4;
  const MAX_BYTES = 8 * 1024 * 1024;
  const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const REASONS = [['spam', 'Spam or advertising'], ['harassment', 'Harassment or hate'], ['false_info', 'False information'],
    ['privacy', 'Shares private information'], ['inappropriate', 'Inappropriate content'], ['other', 'Something else']];

  const UCP = () => window.UCP;
  const esc = (s) => UCP().esc(s);
  const API = () => (window.UC && window.UC.API) || '';

  // ------------------------------------------------------------------ shared helpers (UCSocial)
  const hashFor = (page, params) => {
    const qs = params ? new URLSearchParams(params).toString() : '';
    return '#' + page + (qs ? '?' + qs : '');
  };
  const initials = (name) => String(name || '?').trim().split(/\s+/)
    .map((s) => s[0] || '').slice(0, 2).join('').toUpperCase() || '?';
  const hueOf = (seed) => {
    let h = 0; const s = String(seed || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return [235, 275, 305, 185, 145, 45, 25][h % 7];
  };
  const parseDate = (v) => {
    if (!v) return null;
    const t = Date.parse(String(v).replace(' ', 'T'));
    return Number.isNaN(t) ? null : new Date(t);
  };
  function relTime(v) {
    const d = parseDate(v);
    if (!d) return '';
    const s = Math.round((Date.now() - d.getTime()) / 1000);
    if (s < 45) return 'just now';
    const m = Math.round(s / 60); if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60); if (h < 24) return h + ' h ago';
    const days = Math.round(h / 24); if (days < 7) return days + (days === 1 ? ' day ago' : ' days ago');
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  }
  const timeHtml = (v, cls) => {
    const d = parseDate(v);
    return d ? '<time class="' + (cls || 'uc-feed-time') + '" datetime="' + esc(d.toISOString()) + '" title="' + esc(d.toLocaleString()) + '">' + esc(relTime(v)) + '</time>' : '';
  };
  // PocketBase filter string literal
  const pq = (s) => '"' + String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  const cityOf = (location) => String(location || '').split(/[,·|]/)[0].trim();
  function avatarHtml(u, cls) {
    const name = (u && u.name) || '';
    const url = u && u.avatar && u.collectionId && u.id && window.UC && window.UC.avatarOf ? window.UC.avatarOf(u, 100) : '';
    return '<span class="uc-avatar-initials ' + (cls || 'uc-feed-avatar') + '" style="background:oklch(0.9 0.06 ' + hueOf((u && u.id) || name) + ');" aria-hidden="true">'
      + esc(initials(name)) + (url ? '<img src="' + esc(url) + '" alt="" loading="lazy" data-uc-sc-avatar-img>' : '') + '</span>';
  }
  const mediaUrl = (rec, name, thumb) => API() + '/api/files/' + encodeURIComponent(rec.collectionId || 'posts') + '/'
    + encodeURIComponent(rec.id) + '/' + encodeURIComponent(name) + '?token=' + encodeURIComponent((window.UC && UC.fileTokenNow && UC.fileTokenNow()) || '')
    + (thumb ? '&thumb=' + thumb : '');
  const mediaOf = (p) => (Array.isArray(p.media) ? p.media : (p.media ? [p.media] : [])).filter(Boolean);
  const icon = (name) => '<span class="iconify" data-icon="' + name + '" aria-hidden="true"></span>';
  const scan = (el) => { if (window.Iconify && el) window.Iconify.scan(el); };
  const setIcon = (btn, name) => {
    const old = btn.querySelector('.iconify, svg');
    if (!old) return;
    const s = document.createElement('span'); s.className = 'iconify'; s.setAttribute('aria-hidden', 'true'); s.setAttribute('data-icon', name);
    old.replaceWith(s); scan(btn);
  };

  // follows of the signed-in member: userId -> follow record id (shared by feed + explore)
  const follows = new Map();
  async function loadFollows() {
    const me = UCP().user(); follows.clear();
    if (!me) return follows;
    try {
      const r = await UCP().api('GET', '/api/collections/follows/records?perPage=200&filter=' + encodeURIComponent('follower=' + pq(me.id)));
      ((r && r.items) || []).forEach((f) => follows.set(f.following, f.id));
    } catch (e) { /* buttons stay "Follow"; a click still works (unique error handled) */ }
    return follows;
  }
  function followBtnHtml(u, extra) {
    const me = UCP().user();
    if (!u || !u.id || !me || u.id === me.id || u.name === SYSTEM_NAME) return '';
    const on = follows.has(u.id);
    return '<button type="button" class="uc-sc-follow' + (extra ? ' ' + extra : '') + '" data-uc-follow="' + esc(u.id) + '" aria-pressed="' + on + '" aria-label="'
      + (on ? 'Unfollow ' : 'Follow ') + esc(u.name || 'member') + '">' + (on ? 'Following' : 'Follow') + '</button>';
  }
  function paintFollow(uid) {
    const on = follows.has(uid);
    document.querySelectorAll('[data-uc-follow="' + CSS.escape(uid) + '"]').forEach((b) => {
      b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? 'Following' : 'Follow';
      const nm = (b.getAttribute('aria-label') || '').replace(/^(Unfollow|Follow)\s/, '');
      b.setAttribute('aria-label', (on ? 'Unfollow ' : 'Follow ') + nm);
    });
  }
  const busyFollow = new Set();
  async function toggleFollow(uid) {
    const me = UCP().user();
    if (!me) { if (window.UC) window.UC.openAuth('signin'); return; }
    if (busyFollow.has(uid)) return;
    busyFollow.add(uid);
    const prev = follows.get(uid);
    try {
      if (prev) {
        follows.delete(uid); paintFollow(uid);
        if (prev !== 'pending') await UCP().api('DELETE', '/api/collections/follows/records/' + encodeURIComponent(prev));
        UCP().toast('Unfollowed.');
      } else {
        follows.set(uid, 'pending'); paintFollow(uid);
        try {
          const rec = await UCP().api('POST', '/api/collections/follows/records', { follower: me.id, following: uid });
          follows.set(uid, rec.id);
        } catch (err) {
          if (err && err.status === 400) {           // already following (unique) or refused (block)
            await loadFollows();
            if (!follows.has(uid)) throw err;
          } else throw err;
        }
        paintFollow(uid);
        UCP().toast('Following. Their posts show up in your circle.');
      }
    } catch (err) {
      if (prev) follows.set(uid, prev); else follows.delete(uid);
      paintFollow(uid);
      UCP().toast('Could not update follow. Please try again.', 'warn');
    } finally { busyFollow.delete(uid); }
  }
  // one delegated listener for every follow button anywhere in the app
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-uc-follow]');
    if (b) { e.preventDefault(); toggleFollow(b.getAttribute('data-uc-follow')); }
  });

  // Report dialog (post / comment / job / target_user)
  function openReport(kind, id) {
    const me = UCP().user();
    if (!me) { if (window.UC) window.UC.openAuth('signin'); return; }
    const close = UCP().dialog({
      title: 'Report this ' + (kind === 'target_user' ? 'member' : kind),
      body: '<form class="uc-sc-form" novalidate><label for="uc-sc-rep-reason">Reason</label>'
        + '<select id="uc-sc-rep-reason" required>' + REASONS.map(([v, l]) => '<option value="' + v + '">' + esc(l) + '</option>').join('') + '</select>'
        + '<label for="uc-sc-rep-note">Note for the moderators <small>(optional)</small></label>'
        + '<textarea id="uc-sc-rep-note" rows="3" maxlength="500" placeholder="What is wrong with it?"></textarea>'
        + '<p class="uc-sc-formhint">Reports are private. The author is not told who reported.</p></form>',
      actions: [{ label: 'Cancel' }, {
        label: 'Send report', primary: true,
        onClick: async (c, d) => {
          const b = d.querySelector('.uc-dialog-actions .uc-btn-dark');
          b.disabled = true; b.textContent = 'Sending…';
          const body = { reporter: me.id, reason: d.querySelector('#uc-sc-rep-reason').value, note: d.querySelector('#uc-sc-rep-note').value.trim().slice(0, 500) };
          body[kind] = id;
          try {
            await UCP().api('POST', '/api/collections/reports/records', body);
            c(); UCP().toast('Thanks. A moderator will look at it.');
          } catch (err) {
            b.disabled = false; b.textContent = 'Send report';
            UCP().toast('Could not send the report. Please try again.', 'warn');
          }
        }
      }]
    });
    return close;
  }

  window.UCSocial = { hashFor, initials, hueOf, relTime, timeHtml, pq, avatarHtml, mediaUrl, mediaOf, cityOf, icon, scan,
    follows, loadFollows, followBtnHtml, toggleFollow, openReport };

  // ------------------------------------------------------------------ rendering
  // Escaped text -> HTML with safe autolinks, #tag links to the feed filter and <br>.
  function richText(text) {
    const plain = (seg) => esc(seg)
      .replace(/(^|[\s(])#([A-Za-z0-9_]{2,30})(?![A-Za-z0-9_])/g, (m, pre, tag) =>
        pre + '<a href="' + esc(hashFor('feed', { tag: tag.toLowerCase() })) + '" class="uc-feed-tag">#' + tag + '</a>')
      .replace(/\r?\n/g, '<br>');
    const raw = String(text == null ? '' : text);
    const re = /https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;
    let out = ''; let last = 0; let m;
    while ((m = re.exec(raw))) {
      out += plain(raw.slice(last, m.index))
        + '<a href="' + esc(m[0]) + '" target="_blank" rel="noopener noreferrer nofollow ugc" class="uc-feed-ext">' + esc(m[0]) + '</a>';
      last = re.lastIndex;
    }
    return out + plain(raw.slice(last));
  }

  function mediaHtml(p, name) {
    const files = mediaOf(p);
    const legacy = !files.length && p.image && /^https?:\/\//i.test(p.image) ? p.image : '';
    if (!files.length && !legacy) return '';
    if (legacy) {
      return '<div class="uc-sc-media" data-n="1"><button type="button" class="uc-sc-mbtn" data-uc-lightbox="0" aria-label="Open image shared by ' + esc(name) + '">'
        + '<img src="' + esc(legacy) + '" alt="" loading="lazy" data-uc-sc-post-img></button></div>';
    }
    return '<div class="uc-sc-media" data-n="' + files.length + '">' + files.map((f, i) =>
      '<button type="button" class="uc-sc-mbtn" data-uc-lightbox="' + i + '" aria-label="Open image ' + (i + 1) + ' of ' + files.length + ' shared by ' + esc(name) + '">'
      + '<img src="' + esc(mediaUrl(p, f, files.length === 1 ? '1080x0' : '640x0')) + '" alt="" loading="lazy" data-uc-sc-post-img></button>').join('') + '</div>';
  }

  function postHtml(p, st) {
    const a = (p.expand && p.expand.author) || null;
    const me = UCP().user();
    const name = (a && a.name) || 'Member';
    const official = !!(a && a.name === SYSTEM_NAME) || p.kind === 'announcement';
    const mine = !!(me && p.author && p.author === me.id);
    const liked = st.likes.has(p.id);
    const saved = st.saves.has(p.id);
    const city = a ? cityOf(a.location) : '';
    const likes = Number(p.likes) || 0;
    const cc = Number(p.comments_count) || 0;
    const isCase = p.kind === 'case';
    const isAnn = p.kind === 'announcement';

    const nameHtml = a && a.id && !official
      ? '<a href="' + esc(hashFor('profile', { id: a.id })) + '" class="uc-feed-name">' + esc(name) + '</a>'
      : '<span class="uc-feed-name">' + esc(name) + '</span>';
    const metaBits = [];
    if (a && a.headline) metaBits.push(esc(a.headline));
    if (city) metaBits.push('<a href="' + esc(hashFor('map', { city })) + '" class="uc-feed-city">' + esc(city) + '</a>');

    return '<article class="uc-card uc-feed-post uc-sc-post' + (isAnn ? ' uc-sc-announcement' : '') + (p.hidden ? ' uc-sc-hiddenpost' : '') + '" data-uc-post="' + esc(p.id) + '" tabindex="-1" aria-label="'
      + (isAnn ? 'Notice' : 'Post') + ' by ' + esc(name) + '">'
      + (isAnn ? '<div class="uc-sc-pin">' + icon('ph:push-pin-fill') + '<span>Pinned notice</span></div>' : '')
      + '<header class="uc-feed-head">'
      + avatarHtml(a || { name }, 'uc-feed-avatar')
      + '<div class="uc-feed-who">'
      + '<div class="uc-feed-nameline">' + nameHtml
      + (official ? ' <span class="uc-feed-chip uc-feed-official">Official</span>' : '')
      + (isCase ? ' <a href="#pbl-hub" class="uc-feed-chip uc-sc-case">' + icon('ph:puzzle-piece') + 'Case</a>' : '')
      + (p.hidden ? ' <span class="uc-feed-chip uc-sc-warnchip">Hidden after reports</span>' : '')
      + '</div>'
      + (metaBits.length ? '<div class="uc-feed-meta">' + metaBits.join(' · ') + '</div>' : '')
      + '<a class="uc-sc-permalink" href="' + esc(hashFor('feed', { post: p.id })) + '">' + timeHtml(p.created) + '</a>'
      + '</div>'
      + '<div class="uc-sc-headact">'
      + (a && !mine && !official ? followBtnHtml(a) : '')
      + '<div class="uc-sc-menuwrap"><button type="button" class="uc-sc-iconbtn" data-uc-menu aria-haspopup="menu" aria-expanded="false" aria-label="More actions for this post">' + icon('ph:dots-three-bold') + '</button></div>'
      + '</div></header>'
      + (p.title ? '<h3 class="uc-sc-title">' + esc(p.title) + '</h3>' : '')
      + '<div class="uc-feed-text">' + richText(p.text) + '</div>'
      + mediaHtml(p, name)
      + '<footer class="uc-feed-actions uc-sc-actions">'
      + '<button type="button" class="uc-feed-act" data-uc-like aria-pressed="' + liked + '" aria-label="' + (liked ? 'Unlike' : 'Like') + ' this post">'
      + icon(liked ? 'ph:heart-fill' : 'ph:heart') + '<span class="uc-sc-n" data-uc-like-count aria-live="polite">' + likes + '</span><span class="uc-sc-lbl">' + (likes === 1 ? 'like' : 'likes') + '</span></button>'
      + '<button type="button" class="uc-feed-act" data-uc-comments aria-expanded="false" aria-controls="uc-th-' + esc(p.id) + '">'
      + icon('ph:chat-circle') + '<span class="uc-sc-n" data-uc-comment-count aria-live="polite">' + cc + '</span><span class="uc-sc-lbl">' + (cc === 1 ? 'comment' : 'comments') + '</span></button>'
      + (a && a.id && !mine && !official ? '<button type="button" class="uc-feed-act" data-uc-msg="' + esc(a.id) + '" aria-label="Message ' + esc(name) + '">' + icon('ph:paper-plane-tilt') + '<span class="uc-sc-lbl">Message</span></button>' : '')
      + '<span style="flex:1"></span>'
      + '<button type="button" class="uc-feed-act" data-uc-save aria-pressed="' + saved + '" aria-label="' + (saved ? 'Remove from saved' : 'Save this post') + '">'
      + icon(saved ? 'ph:bookmark-simple-fill' : 'ph:bookmark-simple') + '<span class="uc-sc-lbl">' + (saved ? 'Saved' : 'Save') + '</span></button>'
      + '</footer>'
      + '<section class="uc-sc-thread" id="uc-th-' + esc(p.id) + '" data-uc-thread hidden aria-label="Comments"></section>'
      + '</article>';
  }

  function stateHtml(kind, tag) {
    if (kind === 'offline') {
      return '<div class="uc-card uc-feed-state" data-uc-feed-state>' + icon('ph:wifi-slash')
        + '<p class="uc-serif">The live feed is out of reach right now.</p>'
        + '<p class="uc-feed-state-sub">We could not contact the UniCircle server. Check your connection and try again.</p>'
        + '<button type="button" class="uc-btn-ghost" data-uc-feed-retry>Try again</button></div>';
    }
    if (kind === 'signedout') {
      return '<div class="uc-card uc-feed-state" data-uc-feed-state>' + icon('ph:lock-simple')
        + '<p class="uc-serif">Posts are for members of the circle.</p>'
        + '<p class="uc-feed-state-sub">Sign in to read and share updates.</p>'
        + '<button type="button" class="uc-btn-dark" data-uc-feed-signin>Sign in</button></div>';
    }
    if (tag) {
      return '<div class="uc-card uc-feed-state" data-uc-feed-state data-uc-feed-empty>'
        + '<p class="uc-serif">No posts with #' + esc(tag) + ' yet.</p>'
        + '<p class="uc-feed-state-sub">Start the conversation: write a post that uses the tag.</p>'
        + '<a href="#feed" class="uc-btn-ghost">Show all posts</a></div>';
    }
    return '<div class="uc-card uc-feed-state uc-empty-orbit" data-uc-feed-state data-uc-feed-empty style="--uc-node-h:235;">'
      + '<div class="uc-empty-nodes" aria-hidden="true"><i></i><u></u><i></i></div>'
      + '<p class="uc-serif">The feed is quiet. Be the first to post.</p>'
      + '<p class="uc-feed-state-sub">Share a career update, a question for your programme, or an opportunity.</p>'
      + '<button type="button" class="uc-btn-dark" data-uc-feed-compose-focus>Write a post</button></div>';
  }

  // ------------------------------------------------------------------ lightbox
  function openLightbox(p, start) {
    const files = mediaOf(p);
    const urls = files.length ? files.map((f) => mediaUrl(p, f)) : (p.image ? [p.image] : []);
    if (!urls.length) return;
    let i = Math.max(0, Math.min(urls.length - 1, start || 0));
    const opener = document.activeElement;
    const d = document.createElement('dialog');
    d.className = 'uc-sc-lightbox';
    d.setAttribute('aria-label', 'Image viewer');
    d.innerHTML = '<button type="button" class="uc-sc-lb-x" aria-label="Close image viewer">' + icon('ph:x-bold') + '</button>'
      + (urls.length > 1 ? '<button type="button" class="uc-sc-lb-nav uc-sc-lb-prev" aria-label="Previous image">' + icon('ph:caret-left-bold') + '</button>'
        + '<button type="button" class="uc-sc-lb-nav uc-sc-lb-next" aria-label="Next image">' + icon('ph:caret-right-bold') + '</button>' : '')
      + '<figure><img alt=""><figcaption aria-live="polite"></figcaption></figure>';
    const img = d.querySelector('img'); const cap = d.querySelector('figcaption');
    const show = () => {
      img.src = urls[i];
      img.alt = 'Image ' + (i + 1) + ' of ' + urls.length;
      cap.textContent = urls.length > 1 ? (i + 1) + ' / ' + urls.length : '';
    };
    const close = () => { d.close(); d.remove(); if (opener && opener.focus) opener.focus(); };
    const step = (n) => { i = (i + n + urls.length) % urls.length; show(); };
    d.querySelector('.uc-sc-lb-x').addEventListener('click', close);
    d.querySelector('.uc-sc-lb-prev')?.addEventListener('click', () => step(-1));
    d.querySelector('.uc-sc-lb-next')?.addEventListener('click', () => step(1));
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    d.addEventListener('click', (e) => { if (e.target === d) close(); });
    d.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' && urls.length > 1) { e.preventDefault(); step(-1); }
      else if (e.key === 'ArrowRight' && urls.length > 1) { e.preventDefault(); step(1); }
    });
    document.body.appendChild(d);
    show(); d.showModal(); scan(d);
    d.querySelector('.uc-sc-lb-x').focus();
  }

  // ------------------------------------------------------------------ page
  window.UCPages['feed'] = function (root) {
    const list = root.querySelector('[data-uc-feed-list]');
    if (!list) return;
    const stream = root.querySelector('.uc-feed-stream') || list;
    const announceBox = root.querySelector('[data-uc-feed-announce]');
    const filterBar = root.querySelector('[data-uc-feed-filter]');
    const form = root.querySelector('[data-uc-feed-compose]');
    const ta = root.querySelector('#uc-feed-text');
    const submitBtn = root.querySelector('[data-uc-feed-submit]');
    const hint = root.querySelector('[data-uc-feed-hint]');
    const moreWrap = root.querySelector('[data-uc-feed-more-wrap]');
    const moreBtn = root.querySelector('[data-uc-feed-more]');
    const fileInput = root.querySelector('[data-uc-feed-files]');
    const previews = root.querySelector('[data-uc-feed-previews]');

    const params = UCP().params ? UCP().params() : new URLSearchParams();
    const tag = String(params.get('tag') || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30);
    const deepPost = String(params.get('post') || '').replace(/[^\w-]/g, '');

    const st = { likes: new Map(), saves: new Map(), posts: new Map() };
    let page = 0; let totalPages = 1; let loading = false;
    let picked = [];   // [{file, url}]

    const me = UCP().user();
    const meAv = root.querySelector('[data-uc-feed-me]');
    if (meAv) { if (me) meAv.outerHTML = avatarHtml(me, 'uc-feed-avatar'); else meAv.textContent = '?'; }
    if (!me && hint) hint.textContent = 'Sign in to post to your circle.';
    const mLink = root.querySelector('[data-uc-feed-mentor-link]');
    if (mLink && me && me.degree) mLink.setAttribute('href', hashFor('mentoring', { q: me.degree }));
    const mCopy = root.querySelector('[data-uc-feed-mentor-copy]');
    if (mCopy && me && me.mentor) mCopy.innerHTML = 'You offer mentoring — <em style="font-style:italic;">thank you.</em>';

    if (filterBar && tag) {
      filterBar.hidden = false;
      filterBar.innerHTML = '<span>Showing posts tagged <b>#' + esc(tag) + '</b></span><a href="#feed" class="uc-feed-linkbtn">Clear filter</a>';
    }

    // --- per-viewer state for a batch of posts: my likes and saves
    async function hydrate(ids) {
      const user = UCP().user();
      if (!user || !ids.length) return;
      const flt = (field) => encodeURIComponent(ids.map((id) => '(' + field + '=' + pq(user.id) + ' && post=' + pq(id) + ')').join(' || '));
      const [l, s] = await Promise.all([
        UCP().api('GET', '/api/collections/post_likes/records?perPage=200&filter=' + flt('user')).catch(() => null),
        UCP().api('GET', '/api/collections/saves/records?perPage=200&filter=' + flt('user')).catch(() => null),
      ]);
      ((l && l.items) || []).forEach((x) => st.likes.set(x.post, x.id));
      ((s && s.items) || []).forEach((x) => { if (x.post) st.saves.set(x.post, x.id); });
    }

    function render(p) { st.posts.set(p.id, p); return postHtml(p, st); }

    async function loadAnnouncements() {
      if (!announceBox || tag || !UCP().user()) return;
      try {
        const r = await UCP().api('GET', '/api/collections/posts/records?perPage=3&sort=-created&expand=author&filter='
          + encodeURIComponent('kind="announcement"'));
        const items = (r && r.items) || [];
        await hydrate(items.map((p) => p.id));
        try { if (window.UC && UC.fileToken) await UC.fileToken(); } catch (e) { /* images retry on error */ }
        if (!announceBox.isConnected) return;
        announceBox.innerHTML = items.map(render).join('');
        scan(announceBox);
      } catch (e) { /* notices are optional */ }
    }

    function renderTags(items) {
      const box = root.querySelector('[data-uc-feed-tags]');
      if (!box) return;
      const n = new Map();
      items.forEach((p) => String(p.tags || '').split(',').filter(Boolean).forEach((t) => n.set(t, (n.get(t) || 0) + 1)));
      const top = [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
      if (!top.length) return;
      box.innerHTML = top.map(([t, c]) => '<a href="' + esc(hashFor('feed', { tag: t })) + '" class="uc-sc-chip' + (t === tag ? ' is-on' : '') + '">#' + esc(t)
        + ' <small>' + c + '</small></a>').join('');
    }

    async function load(next) {
      if (loading) return;
      if (!UCP().user()) { list.innerHTML = stateHtml('signedout'); list.setAttribute('aria-busy', 'false'); scan(list); return; }
      loading = true;
      list.setAttribute('aria-busy', 'true');
      if (moreBtn) { moreBtn.disabled = true; moreBtn.textContent = 'Loading…'; }
      const want = next ? page + 1 : 1;
      try {
        let f = 'kind != "announcement"';
        if (tag) f += ' && tags ~ ' + pq(',' + tag + ',');
        const r = await UCP().api('GET', '/api/collections/posts/records?sort=-created&expand=author&perPage=' + PER_PAGE
          + '&page=' + want + '&filter=' + encodeURIComponent(f));
        const items = ((r && r.items) || []).filter((p) => p && p.id && !(next && st.posts.has(p.id)));
        await hydrate(items.map((p) => p.id));
        if (!list.isConnected) return;
        page = want; totalPages = (r && r.totalPages) || 1;
        if (!next) { list.innerHTML = ''; renderTags(items); }
        if (!next && !items.length) list.innerHTML = stateHtml('empty', tag);
        else list.insertAdjacentHTML('beforeend', items.map(render).join(''));
      } catch (err) {
        if (!list.isConnected) return;
        if (next) UCP().toast('Could not load more posts.', 'warn');
        else list.innerHTML = stateHtml('offline');
      } finally {
        loading = false;
        if (list.isConnected) {
          list.setAttribute('aria-busy', 'false');
          if (moreWrap) moreWrap.hidden = !(page >= 1 && page < totalPages);
          if (moreBtn) { moreBtn.disabled = false; moreBtn.textContent = 'Load more posts'; }
          scan(list);
        }
      }
    }

    async function openDeepLink() {
      if (!deepPost || !UCP().user()) return;
      let card = stream.querySelector('[data-uc-post="' + CSS.escape(deepPost) + '"]');
      if (!card) {
        try {
          const p = await UCP().api('GET', '/api/collections/posts/records/' + encodeURIComponent(deepPost) + '?expand=author');
          await hydrate([p.id]);
          if (!list.isConnected) return;
          list.querySelector('[data-uc-feed-empty]')?.remove();
          list.insertAdjacentHTML('afterbegin', render(p));
          scan(list);
          card = list.querySelector('[data-uc-post="' + CSS.escape(deepPost) + '"]');
        } catch (e) {
          UCP().toast('That post is no longer available.', 'warn');
          return;
        }
      }
      if (!card) return;
      card.classList.add('uc-sc-focus');
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      card.focus({ preventScroll: true });
      openThread(card, true);
    }

    // --- refresh one post's server counters (like / comment counts)
    async function refreshCounts(card, id) {
      try {
        const p = await UCP().api('GET', '/api/collections/posts/records/' + encodeURIComponent(id));
        const old = st.posts.get(id) || {};
        Object.assign(old, { likes: p.likes, comments_count: p.comments_count });
        setCount(card, 'like', Number(p.likes) || 0);
        setCount(card, 'comment', Number(p.comments_count) || 0);
      } catch (e) { /* keep the optimistic value */ }
    }
    function setCount(card, kind, n) {
      const c = card.querySelector('[data-uc-' + kind + '-count]');
      if (!c) return;
      c.textContent = String(Math.max(0, n));
      const lbl = c.nextElementSibling;
      if (lbl) lbl.textContent = kind === 'like' ? (n === 1 ? 'like' : 'likes') : (n === 1 ? 'comment' : 'comments');
    }

    // --- like (optimistic, rollback on error, count from the server)
    const busy = new Set();
    async function toggleLike(card, btn, id) {
      const user = UCP().user();
      if (!user) { if (window.UC) window.UC.openAuth('signin'); return; }
      if (busy.has('l' + id)) return;
      busy.add('l' + id);
      const was = st.likes.has(id);
      const lid = st.likes.get(id);
      const countEl = card.querySelector('[data-uc-like-count]');
      const before = Number(countEl && countEl.textContent) || 0;
      const paint = (on, n) => {
        btn.setAttribute('aria-pressed', String(on));
        btn.setAttribute('aria-label', (on ? 'Unlike' : 'Like') + ' this post');
        setIcon(btn, on ? 'ph:heart-fill' : 'ph:heart');
        setCount(card, 'like', n);
      };
      paint(!was, before + (was ? -1 : 1));
      if (!was) { btn.classList.remove('uc-sc-pop'); void btn.offsetWidth; btn.classList.add('uc-sc-pop'); }
      try {
        if (was) {
          st.likes.delete(id);
          await UCP().api('DELETE', '/api/collections/post_likes/records/' + encodeURIComponent(lid));
        } else {
          try {
            const rec = await UCP().api('POST', '/api/collections/post_likes/records', { post: id, user: user.id });
            st.likes.set(id, rec.id);
          } catch (err) {
            if (err && err.status === 400) { await hydrate([id]); if (!st.likes.has(id)) throw err; } else throw err;
          }
        }
        await refreshCounts(card, id);
      } catch (err) {
        if (was) st.likes.set(id, lid); else st.likes.delete(id);
        paint(was, before);
        UCP().toast('Could not update the like. Please try again.', 'warn');
      } finally { busy.delete('l' + id); }
    }

    // --- save / unsave
    async function toggleSave(btn, id) {
      const user = UCP().user();
      if (!user) { if (window.UC) window.UC.openAuth('signin'); return; }
      if (busy.has('s' + id)) return;
      busy.add('s' + id);
      const was = st.saves.has(id);
      const sid = st.saves.get(id);
      const paint = (on) => {
        btn.setAttribute('aria-pressed', String(on));
        btn.setAttribute('aria-label', on ? 'Remove from saved' : 'Save this post');
        setIcon(btn, on ? 'ph:bookmark-simple-fill' : 'ph:bookmark-simple');
        const l = btn.querySelector('.uc-sc-lbl'); if (l) l.textContent = on ? 'Saved' : 'Save';
      };
      paint(!was);
      try {
        if (was) {
          st.saves.delete(id);
          await UCP().api('DELETE', '/api/collections/saves/records/' + encodeURIComponent(sid));
          UCP().toast('Removed from saved.');
        } else {
          try {
            const rec = await UCP().api('POST', '/api/collections/saves/records', { user: user.id, post: id });
            st.saves.set(id, rec.id);
          } catch (err) {
            if (err && err.status === 400) { await hydrate([id]); if (!st.saves.has(id)) throw err; } else throw err;
          }
          UCP().toast('Saved. Find it under Explore → Saved.');
        }
      } catch (err) {
        if (was) st.saves.set(id, sid); else st.saves.delete(id);
        paint(was);
        UCP().toast('Could not update saved posts. Please try again.', 'warn');
      } finally { busy.delete('s' + id); }
    }

    // --- comments thread
    function commentHtml(c, post, user) {
      const a = (c.expand && c.expand.author) || { name: 'Member' };
      const canDel = user && (c.author === user.id || post.author === user.id);
      const mine = user && c.author === user.id;
      return '<li class="uc-sc-c" data-uc-c="' + esc(c.id) + '" data-uc-c-author="' + esc(a.name || 'Member') + '">'
        + avatarHtml(a, 'uc-sc-cav')
        + '<div class="uc-sc-cbody"><div class="uc-sc-cbubble">'
        + (a.id ? '<a href="' + esc(hashFor('profile', { id: a.id })) + '" class="uc-sc-cname">' + esc(a.name || 'Member') + '</a>' : '<span class="uc-sc-cname">' + esc(a.name || 'Member') + '</span>')
        + '<div class="uc-sc-ctext">' + richText(c.text) + '</div></div>'
        + '<div class="uc-sc-cmeta">' + timeHtml(c.created, 'uc-sc-ctime')
        + '<button type="button" class="uc-sc-clink" data-uc-reply="' + esc(c.parent || c.id) + '">Reply</button>'
        + (canDel ? '<button type="button" class="uc-sc-clink" data-uc-cdel="' + esc(c.id) + '">Delete</button>' : '')
        + (!mine ? '<button type="button" class="uc-sc-clink" data-uc-creport="' + esc(c.id) + '">Report</button>' : '')
        + '</div></div></li>';
    }

    async function loadThread(card, id, th) {
      const user = UCP().user();
      const post = st.posts.get(id) || { id };
      const body = th.querySelector('[data-uc-cl]');
      try {
        const r = await UCP().api('GET', '/api/collections/comments/records?perPage=200&sort=created&expand=author&filter='
          + encodeURIComponent('post=' + pq(id)));
        const items = (r && r.items) || [];
        const top = items.filter((c) => !c.parent);
        const kids = (pid) => items.filter((c) => c.parent === pid);
        if (!body.isConnected) return;
        body.innerHTML = top.length
          ? '<ul class="uc-sc-comments">' + top.map((c) => commentHtml(c, post, user).replace(/<\/li>$/, '')
            + (kids(c.id).length ? '<ul class="uc-sc-replies">' + kids(c.id).map((k) => commentHtml(k, post, user)).join('') + '</ul>' : '') + '</li>').join('') + '</ul>'
          : '<p class="uc-sc-none">No comments yet. Start the conversation.</p>';
        scan(body);
      } catch (e) {
        body.innerHTML = '<p class="uc-sc-none">Comments could not be loaded. <button type="button" class="uc-sc-clink" data-uc-cretry>Try again</button></p>';
      }
    }

    function openThread(card, force) {
      const id = card.getAttribute('data-uc-post');
      const th = card.querySelector('[data-uc-thread]');
      const tg = card.querySelector('[data-uc-comments]');
      if (!th) return;
      const open = force ? true : th.hidden;
      th.hidden = !open;
      tg && tg.setAttribute('aria-expanded', String(open));
      if (!open) return;
      if (!th.firstChild) {
        const user = UCP().user();
        th.innerHTML = '<div data-uc-cl><p class="uc-sc-none">Loading comments…</p></div>'
          + (user ? '<form class="uc-sc-cform" data-uc-cform novalidate>'
            + avatarHtml(user, 'uc-sc-cav')
            + '<div class="uc-sc-cinput"><div class="uc-sc-replying" data-uc-replying hidden><span></span><button type="button" class="uc-sc-clink" data-uc-reply-cancel>Cancel reply</button></div>'
            + '<label class="uc-feed-sr" for="uc-ci-' + esc(id) + '">Write a comment</label>'
            + '<div class="uc-sc-crow"><input id="uc-ci-' + esc(id) + '" type="text" maxlength="1000" autocomplete="off" placeholder="Add a comment…">'
            + '<button type="submit" class="uc-btn-dark uc-sc-csend">Send</button></div></div></form>' : '');
        loadThread(card, id, th);
      }
      if (!force) th.querySelector('input')?.focus();
    }

    async function sendComment(card, frm) {
      const user = UCP().user();
      if (!user) { if (window.UC) window.UC.openAuth('signin'); return; }
      const id = card.getAttribute('data-uc-post');
      const input = frm.querySelector('input');
      const btn = frm.querySelector('button[type="submit"]');
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      if (text.length > 1000) { UCP().toast('Comments can be at most 1000 characters.', 'warn'); return; }
      btn.disabled = true; btn.textContent = 'Sending…';
      try {
        await UCP().api('POST', '/api/collections/comments/records', { post: id, author: user.id, text, parent: frm.dataset.parent || '' });
        input.value = ''; cancelReply(frm);
        const th = card.querySelector('[data-uc-thread]');
        await Promise.all([loadThread(card, id, th), refreshCounts(card, id)]);
        input.focus();
      } catch (err) {
        UCP().toast(err && err.status === 400 ? 'The comment was refused. It may be too long or the post is closed.' : 'Could not send the comment. Please try again.', 'warn');
      } finally { btn.disabled = false; btn.textContent = 'Send'; }
    }
    function cancelReply(frm) {
      delete frm.dataset.parent;
      const r = frm.querySelector('[data-uc-replying]'); if (r) r.hidden = true;
      frm.querySelector('input').placeholder = 'Add a comment…';
    }

    async function deleteComment(card, cid) {
      UCP().dialog({
        title: 'Delete this comment?',
        body: '<p>It will be removed for everyone. This cannot be undone.</p>',
        actions: [{ label: 'Cancel' }, {
          label: 'Delete comment', primary: true,
          onClick: async (close, d) => {
            const b = d.querySelector('.uc-dialog-actions .uc-btn-dark'); b.disabled = true;
            try {
              await UCP().api('DELETE', '/api/collections/comments/records/' + encodeURIComponent(cid));
              close();
              const id = card.getAttribute('data-uc-post');
              await Promise.all([loadThread(card, id, card.querySelector('[data-uc-thread]')), refreshCounts(card, id)]);
              UCP().toast('Comment deleted.');
            } catch (e) { b.disabled = false; UCP().toast('Could not delete the comment.', 'warn'); }
          }
        }]
      });
    }

    // --- "..." menu
    function closeMenus() {
      root.querySelectorAll('.uc-sc-menu').forEach((m) => m.remove());
      root.querySelectorAll('[data-uc-menu][aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    }
    function openMenu(card, btn) {
      const open = btn.getAttribute('aria-expanded') === 'true';
      closeMenus();
      if (open) return;
      const id = card.getAttribute('data-uc-post');
      const p = st.posts.get(id) || {};
      const user = UCP().user();
      const mine = user && p.author === user.id;
      const items = [['copy', 'ph:link', 'Copy link']];
      if (mine && p.kind !== 'announcement') items.push(['edit', 'ph:pencil-simple', 'Edit post'], ['delete', 'ph:trash', 'Delete post']);
      if (!mine) items.push(['report', 'ph:flag', 'Report post']);
      const m = document.createElement('div');
      m.className = 'uc-sc-menu'; m.setAttribute('role', 'menu');
      m.innerHTML = items.map(([k, ic, l]) => '<button type="button" role="menuitem" data-uc-mi="' + k + '">' + icon(ic) + '<span>' + esc(l) + '</span></button>').join('');
      btn.parentElement.appendChild(m);
      btn.setAttribute('aria-expanded', 'true');
      scan(m);
      m.querySelector('button').focus();
      m.addEventListener('keydown', (e) => {
        const bs = [...m.querySelectorAll('button')]; const i = bs.indexOf(document.activeElement);
        if (e.key === 'Escape') { e.preventDefault(); closeMenus(); btn.focus(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
        else if (e.key === 'Tab') closeMenus();
      });
    }
    async function menuAction(card, k) {
      const id = card.getAttribute('data-uc-post');
      closeMenus();
      if (k === 'copy') {
        const url = location.origin + location.pathname + hashFor('feed', { post: id });
        try { await navigator.clipboard.writeText(url); UCP().toast('Link copied.'); }
        catch (e) { UCP().dialog({ title: 'Link to this post', body: '<p><input type="text" readonly value="' + esc(url) + '" style="width:100%" aria-label="Link to this post"></p>' }); }
      } else if (k === 'report') openReport('post', id);
      else if (k === 'delete') deletePost(card, id);
      else if (k === 'edit') editPost(card, id);
    }
    function editPost(card, id) {
      const p = st.posts.get(id); if (!p) return;
      UCP().dialog({
        title: 'Edit post',
        body: '<form class="uc-sc-form" novalidate><label for="uc-sc-edit">Text</label><textarea id="uc-sc-edit" rows="6" maxlength="2000">' + esc(p.text) + '</textarea>'
          + '<p class="uc-sc-formhint">Photos stay as they are. Hashtags update automatically.</p></form>',
        actions: [{ label: 'Cancel' }, {
          label: 'Save changes', primary: true,
          onClick: async (close, d) => {
            const b = d.querySelector('.uc-dialog-actions .uc-btn-dark');
            const text = d.querySelector('#uc-sc-edit').value.trim();
            if (!text) { d.querySelector('#uc-sc-edit').focus(); return; }
            b.disabled = true; b.textContent = 'Saving…';
            try {
              const rec = await UCP().api('PATCH', '/api/collections/posts/records/' + encodeURIComponent(id), { text });
              Object.assign(p, { text: rec.text, tags: rec.tags, updated: rec.updated });
              close();
              const wasOpen = !card.querySelector('[data-uc-thread]').hidden;
              card.outerHTML = render(p);
              const fresh = stream.querySelector('[data-uc-post="' + CSS.escape(id) + '"]');
              scan(fresh); if (wasOpen) openThread(fresh, true);
              UCP().toast('Post updated.');
            } catch (e) { b.disabled = false; b.textContent = 'Save changes'; UCP().toast('Could not save the post.', 'warn'); }
          }
        }]
      });
      setTimeout(() => document.getElementById('uc-sc-edit')?.focus(), 30);
    }
    function deletePost(card, id) {
      UCP().dialog({
        title: 'Delete this post?',
        body: '<p>It will be removed from the feed for everyone, with its likes and comments. This cannot be undone.</p>',
        actions: [{ label: 'Cancel' }, {
          label: 'Delete post', primary: true,
          onClick: async (close, d) => {
            const b = d.querySelector('.uc-dialog-actions .uc-btn-dark');
            b.disabled = true; b.textContent = 'Deleting…';
            try {
              await UCP().api('DELETE', '/api/collections/posts/records/' + encodeURIComponent(id));
              close(); st.posts.delete(id); card.remove();
              if (!list.querySelector('[data-uc-post]')) { list.innerHTML = stateHtml('empty', tag); scan(list); }
              UCP().toast('Post deleted.');
            } catch (err) { b.disabled = false; b.textContent = 'Delete post'; UCP().toast('Could not delete the post. Please try again.', 'warn'); }
          }
        }]
      });
    }

    // --- delegated events on the whole stream (announcements + list)
    stream.addEventListener('error', (e) => {
      const t = e.target;
      if (t && t.matches && t.matches('[data-uc-sc-avatar-img]')) t.remove();
      else if (t && t.matches && t.matches('[data-uc-sc-post-img]')) {
        const b = t.closest('.uc-sc-mbtn'); const box = t.closest('.uc-sc-media');
        b && b.remove(); if (box && !box.querySelector('.uc-sc-mbtn')) box.remove(); else if (box) box.dataset.n = box.querySelectorAll('.uc-sc-mbtn').length;
      }
    }, true);

    stream.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || !stream.contains(btn) || btn.hasAttribute('data-uc-follow')) return;
      if (btn.hasAttribute('data-uc-feed-retry')) { load(false); return; }
      if (btn.hasAttribute('data-uc-feed-signin')) { if (window.UC) window.UC.openAuth('signin'); return; }
      if (btn.hasAttribute('data-uc-feed-compose-focus')) { focusComposer(); return; }
      const card = btn.closest('[data-uc-post]');
      if (!card) return;
      const id = card.getAttribute('data-uc-post');
      if (btn.hasAttribute('data-uc-like')) return void toggleLike(card, btn, id);
      if (btn.hasAttribute('data-uc-save')) return void toggleSave(btn, id);
      if (btn.hasAttribute('data-uc-comments')) return void openThread(card);
      if (btn.hasAttribute('data-uc-menu')) return void openMenu(card, btn);
      if (btn.hasAttribute('data-uc-mi')) return void menuAction(card, btn.getAttribute('data-uc-mi'));
      if (btn.hasAttribute('data-uc-lightbox')) return void openLightbox(st.posts.get(id) || {}, Number(btn.getAttribute('data-uc-lightbox')));
      if (btn.hasAttribute('data-uc-msg')) { if (window.UC && window.UC.openChat) window.UC.openChat(btn.getAttribute('data-uc-msg')); return; }
      if (btn.hasAttribute('data-uc-cretry')) return void loadThread(card, id, card.querySelector('[data-uc-thread]'));
      if (btn.hasAttribute('data-uc-cdel')) return void deleteComment(card, btn.getAttribute('data-uc-cdel'));
      if (btn.hasAttribute('data-uc-creport')) return void openReport('comment', btn.getAttribute('data-uc-creport'));
      if (btn.hasAttribute('data-uc-reply-cancel')) return void cancelReply(btn.closest('form'));
      if (btn.hasAttribute('data-uc-reply')) {
        const frm = card.querySelector('[data-uc-cform]');
        if (!frm) { if (window.UC) window.UC.openAuth('signin'); return; }
        const who = btn.closest('[data-uc-c]')?.getAttribute('data-uc-c-author') || 'member';
        frm.dataset.parent = btn.getAttribute('data-uc-reply');
        const r = frm.querySelector('[data-uc-replying]'); r.hidden = false; r.querySelector('span').textContent = 'Replying to ' + who;
        const input = frm.querySelector('input'); input.placeholder = 'Reply to ' + who + '…'; input.focus();
      }
    });
    stream.addEventListener('submit', (e) => {
      const frm = e.target.closest('[data-uc-cform]');
      if (!frm) return;
      e.preventDefault();
      sendComment(frm.closest('[data-uc-post]'), frm);
    });
    const onDocClick = (e) => {
      if (!root.isConnected) { document.removeEventListener('click', onDocClick); return; }
      if (!e.target.closest('.uc-sc-menuwrap')) closeMenus();
    };
    document.addEventListener('click', onDocClick);

    moreBtn && moreBtn.addEventListener('click', () => load(true));
    root.querySelector('[data-uc-feed-refresh]')?.addEventListener('click', () => { load(false); loadAnnouncements(); });

    // Live: posts by others arrive over SSE (js/uc-notif.js fires uc:rt-post). Never re-render under the reader:
    // show a pill "N new posts" above the list; a click reloads page 1 and scrolls to the top.
    const fresh = new Set();
    let pill = null;
    function onRtPost(ev) {
      if (!list.isConnected) { document.removeEventListener('uc:rt-post', onRtPost); return; }
      const p = ev.detail || {};
      if (!p.id || st.posts.has(p.id) || p.kind === 'announcement') return;
      if (tag && String(p.tags || '').indexOf(',' + tag + ',') < 0) return;
      fresh.add(p.id);
      if (!pill) {
        pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'uc-sc-newpill';
        pill.addEventListener('click', () => {
          fresh.clear(); pill.hidden = true;
          load(false);
          list.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        list.parentNode.insertBefore(pill, list);
      }
      pill.hidden = false;
      pill.textContent = fresh.size === 1 ? '1 new post · show' : fresh.size + ' new posts · show';
      pill.setAttribute('aria-live', 'polite');
    }
    document.addEventListener('uc:rt-post', onRtPost);

    // ------------------------------------------------------------------ composer
    function focusComposer() {
      if (!ta) return;
      ta.scrollIntoView({ behavior: 'smooth', block: 'center' });
      ta.focus({ preventScroll: true });
    }
    if (ta && !me) ta.addEventListener('focus', () => { if (!UCP().user() && window.UC) window.UC.openAuth('signin'); }, { once: true });
    ta && ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true })); }
    });

    function paintPreviews() {
      if (!previews) return;
      previews.hidden = !picked.length;
      previews.innerHTML = picked.map((x, i) => '<div class="uc-sc-prev"><img src="' + esc(x.url) + '" alt="Selected photo ' + (i + 1) + '">'
        + '<button type="button" class="uc-sc-prev-x" data-uc-prev-x="' + i + '" aria-label="Remove photo ' + (i + 1) + '">' + icon('ph:x-bold') + '</button></div>').join('');
      scan(previews);
    }
    root.querySelector('[data-uc-feed-addphoto]')?.addEventListener('click', () => {
      if (!UCP().user()) { if (window.UC) window.UC.openAuth('signin'); return; }
      if (picked.length >= MAX_FILES) { if (hint) hint.textContent = 'You can add up to ' + MAX_FILES + ' photos.'; return; }
      fileInput && fileInput.click();
    });
    fileInput && fileInput.addEventListener('change', () => {
      const msgs = [];
      [...(fileInput.files || [])].forEach((f) => {
        if (picked.length >= MAX_FILES) { msgs.push('Only ' + MAX_FILES + ' photos per post.'); return; }
        if (!TYPES.includes(f.type)) { msgs.push(f.name + ' is not a JPG, PNG, WebP or GIF.'); return; }
        if (f.size > MAX_BYTES) { msgs.push(f.name + ' is larger than 8 MB.'); return; }
        picked.push({ file: f, url: URL.createObjectURL(f) });
      });
      fileInput.value = '';
      paintPreviews();
      if (hint) hint.textContent = msgs.length ? [...new Set(msgs)].join(' ') : (picked.length + (picked.length === 1 ? ' photo' : ' photos') + ' ready.');
    });
    previews && previews.addEventListener('click', (e) => {
      const b = e.target.closest('[data-uc-prev-x]'); if (!b) return;
      const i = Number(b.getAttribute('data-uc-prev-x'));
      const [x] = picked.splice(i, 1); if (x) URL.revokeObjectURL(x.url);
      paintPreviews();
      if (hint) hint.textContent = picked.length ? picked.length + ' photo(s) ready.' : 'Photo removed.';
      (previews.querySelector('[data-uc-prev-x]') || root.querySelector('[data-uc-feed-addphoto]'))?.focus();
    });

    form && form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = UCP().user();
      if (!user) { if (window.UC) window.UC.openAuth('signin'); return; }
      const text = (ta.value || '').trim();
      if (!text) { ta.focus(); if (hint) hint.textContent = picked.length ? 'Add a few words to go with your photos.' : 'Write something first.'; return; }
      submitBtn.disabled = true; submitBtn.textContent = 'Posting…';
      try {
        let rec;
        if (picked.length) {
          const fd = new FormData();
          fd.append('author', user.id); fd.append('text', text);
          picked.forEach((x) => fd.append('media', x.file, x.file.name));
          rec = await UCP().api('POST', '/api/collections/posts/records', fd);
        } else {
          rec = await UCP().api('POST', '/api/collections/posts/records', { author: user.id, text });
        }
        rec.expand = rec.expand || {}; rec.expand.author = rec.expand.author || user;
        if (!rec.created) rec.created = new Date().toISOString();
        ta.value = '';
        picked.forEach((x) => URL.revokeObjectURL(x.url)); picked = []; paintPreviews();
        if (hint) hint.textContent = 'Posted. Visible to all members of your circle.';
        list.querySelector('[data-uc-feed-state]')?.remove();
        list.insertAdjacentHTML('afterbegin', render(rec));
        scan(list);
        UCP().toast('Posted to your circle.');
      } catch (err) {
        if (err && (err.status === 401 || err.status === 403)) {
          UCP().toast('Your session has expired — please sign in again.', 'warn');
          if (window.UC) window.UC.openAuth('signin');
        } else if (err && err.status === 400) {
          UCP().toast((err.data && err.data.message) || 'The post was refused. Check the photos (JPG/PNG/WebP/GIF, max 8 MB).', 'warn');
        } else {
          UCP().toast('Could not publish your post. Check your connection and try again.', 'warn');
        }
      } finally { submitBtn.disabled = false; submitBtn.textContent = 'Post'; }
    });

    // ------------------------------------------------------------------ "New in your circle"
    async function loadPeople() {
      const box = root.querySelector('[data-uc-feed-people]');
      const user = UCP().user();
      if (!box || !user) return;
      try {
        const r = await UCP().api('GET', '/api/collections/users/records?sort=-created&perPage=3&filter=' + encodeURIComponent('id != ' + pq(user.id)));
        const people = ((r && r.items) || []).filter((u) => u.id !== user.id).slice(0, 3);
        if (!people.length || !box.isConnected) return;
        box.innerHTML = people.map((u) => {
          const name = u.name || 'Member';
          const city = cityOf(u.location);
          const sub = [u.headline ? esc(u.headline) : (u.degree ? esc(u.degree) : '')]
            .concat(city ? ['<a href="' + esc(hashFor('map', { city, layer: 'alumni' })) + '" class="uc-feed-city">' + esc(city) + '</a>'] : [])
            .filter(Boolean).join(' · ');
          return '<div class="uc-feed-person">' + avatarHtml(u, 'uc-feed-avatar-sm')
            + '<div style="flex:1;min-width:0;"><a href="' + esc(hashFor('profile', { id: u.id })) + '" class="uc-feed-side-title">' + esc(name) + '</a>'
            + (sub ? '<div class="uc-feed-side-sub">' + sub + '</div>' : '') + '</div>'
            + followBtnHtml(u, 'uc-sc-follow-sm') + '</div>';
        }).join('');
        root.querySelector('[data-uc-feed-people-sample]')?.remove();
        box.addEventListener('error', (e) => { if (e.target && e.target.matches && e.target.matches('[data-uc-sc-avatar-img]')) e.target.remove(); }, true);
        scan(box);
      } catch (err) { /* keep the labelled sample cards */ }
    }

    (async () => {
      await loadFollows();
      await Promise.all([load(false), loadAnnouncements()]);
      loadPeople();
      openDeepLink();
    })();

    if (params.get('compose') === '1') {
      if (!me && window.UC) window.UC.openAuth('signin');
      else setTimeout(focusComposer, 60);
    }
  };
})();
