/* UniCircle page module: #pbl-hub, the Case Hub (see js/pages/_shared.js for the contract).

   Cases are `posts` with kind="case" (title + text, optional media). List with search, tag chips
   and sort; create a case (dialog, title + text; draft kept on this device and labelled);
   open a case (#pbl-hub?id=<postId>) → thread from `comments` (one-level replies, delete own),
   upvote via `post_likes`, "Share to feed" link #feed?post=<id>.                              */
(function () {
  'use strict';
  window.UCPages = window.UCPages || {};

  const DRAFT_KEY = 'case_draft';
  const validId = (id) => /^[a-z0-9]{1,32}$/i.test(String(id || ''));
  const ts = (iso) => { const t = Date.parse(String(iso || '').replace(' ', 'T')); return isNaN(t) ? 0 : t; };
  function ago(iso) {
    const t = ts(iso); if (!t) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago';
    if (s < 86400 * 30) return Math.round(s / 86400) + 'd ago';
    return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const tagsOf = (p) => String(p.tags || '').split(',').filter(Boolean);
  const nameOf = (rec, key) => (rec.expand && rec.expand[key] && rec.expand[key].name) || 'A member';

  window.UCPages['pbl-hub'] = function (root) {
    const UCP = window.UCP, esc = UCP.esc;
    const $ = (s) => root.querySelector(s);
    const page = $('.uc-ch') || root;
    const listEl = $('[data-case-list]'), board = $('[data-case-board]'), detail = $('[data-case-detail]');
    if (!listEl || !detail) return;
    const status = $('[data-case-status]'), empty = $('[data-case-empty]'), emptyT = $('[data-case-empty-t]');
    const search = $('[data-case-search]'), sortSel = $('[data-case-sort]'), topics = $('[data-case-topics]');
    const me = () => UCP.user();
    let cases = [], loaded = false, tag = '';
    let cur = null, comments = [], myLike = null, replyTo = null;

    function signIn(msg) { if (window.UC && window.UC.openAuth) window.UC.openAuth('signin'); UCP.toast(msg || 'Sign in first.', 'warn'); }
    const mediaUrl = (p, n, thumb) => ((window.UC && window.UC.API) || '') + '/api/files/' + encodeURIComponent(p.collectionId || 'posts') + '/' + p.id + '/' + encodeURIComponent(n) + (thumb ? '?thumb=' + thumb : '');

    // ------------------------------------------------------------------ list
    function renderList() {
      if (!listEl.isConnected) return;
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      let shown = cases.filter((c) => (!tag || tagsOf(c).includes(tag))
        && words.every((w) => (String(c.title) + ' ' + String(c.text) + ' ' + nameOf(c, 'author')).toLowerCase().includes(w)));
      const k = sortSel.value;
      shown = shown.slice().sort((a, b) => k === 'top' ? (b.likes || 0) - (a.likes || 0) : k === 'active' ? (b.comments_count || 0) - (a.comments_count || 0) : ts(b.created) - ts(a.created));
      listEl.innerHTML = shown.map((c) => {
        const media = Array.isArray(c.media) ? c.media : [];
        return '<article class="uc-sec-case">'
          + (media.length ? '<img class="uc-sec-case-img" src="' + esc(mediaUrl(c, media[0], '320x320')) + '" alt="" loading="lazy">' : '')
          + '<div style="min-width:0;flex:1;"><h3 class="uc-sec-case-t"><a href="#pbl-hub?id=' + encodeURIComponent(c.id) + '" data-case-open="' + esc(c.id) + '">' + esc(c.title || String(c.text).slice(0, 80)) + '</a></h3>'
          + '<p class="uc-sec-case-x">' + esc(String(c.text || '').slice(0, 220)) + (String(c.text || '').length > 220 ? '…' : '') + '</p>'
          + '<div class="uc-sec-case-m">' + esc(nameOf(c, 'author')) + ' · ' + esc(ago(c.created)) + ' · ' + (Number(c.likes) || 0) + ' upvotes · ' + (Number(c.comments_count) || 0) + ' replies'
          + tagsOf(c).slice(0, 4).map((t) => ' <span class="uc-sec-chip">#' + esc(t) + '</span>').join('') + '</div></div>'
          + '<a class="uc-pill-ghost uc-pill-sm" href="#pbl-hub?id=' + encodeURIComponent(c.id) + '" data-case-open="' + esc(c.id) + '">Open case</a></article>';
      }).join('');
      empty.hidden = !loaded || shown.length > 0;
      emptyT.textContent = cases.length ? 'No cases match these filters.' : 'No cases yet. Post the first one.';
      if (loaded) status.textContent = shown.length + ' of ' + cases.length + (cases.length === 1 ? ' case' : ' cases');
      const all = Array.from(new Set(cases.flatMap(tagsOf))).slice(0, 12);
      topics.innerHTML = all.length ? ['<button type="button" class="uc-chip" data-case-tag="" aria-pressed="' + !tag + '">All</button>']
        .concat(all.map((t) => '<button type="button" class="uc-chip" data-case-tag="' + esc(t) + '" aria-pressed="' + (tag === t) + '">#' + esc(t) + '</button>')).join('') : '';
    }

    async function loadList() {
      if (!me()) { status.innerHTML = 'Cases are visible to signed-in members. <button type="button" class="uc-ej-link" data-case-signin>Sign in</button>'; empty.hidden = true; return; }
      if (!UCP.online()) { status.innerHTML = 'The network is offline right now. <button type="button" class="uc-ej-link" data-case-retry>Try again</button>'; return; }
      status.textContent = 'Loading cases…';
      listEl.innerHTML = '<p class="uc-sec-loading">Loading…</p>';
      try {
        const r = await UCP.api('GET', '/api/collections/posts/records?perPage=100&sort=-created&expand=author&filter=' + encodeURIComponent('kind="case"'));
        cases = (r.items || []).filter((p) => p.kind === 'case');
        loaded = true; renderList();
      } catch (e) {
        listEl.innerHTML = '';
        status.innerHTML = 'Couldn’t load cases right now. <button type="button" class="uc-ej-link" data-case-retry>Try again</button>';
      }
    }

    // ---------------------------------------------------------------- create
    function newCase() {
      const u = me(); if (!u) return signIn('Sign in to post a case.');
      if (!UCP.online()) return UCP.toast('The network is offline right now.', 'warn');
      const d0 = UCP.store(DRAFT_KEY) || {};
      const body = '<form class="uc-sec-form" data-case-form novalidate>'
        + '<label class="uc-sec-field"><span>Title *</span><input name="title" maxlength="140" required value="' + esc(d0.title || '') + '" placeholder="e.g. How should a regional bank price green mortgages?"></label>'
        + '<label class="uc-sec-field"><span>The case *</span><textarea name="text" rows="7" maxlength="5000" required placeholder="Context, the question, what you tried. Add #tags such as #finance.">' + esc(d0.text || '') + '</textarea></label>'
        + '<p class="uc-sec-fine" data-draft-note>' + (d0.title || d0.text ? 'Draft restored from this device (not posted yet).' : 'Your draft is kept on this device only until you post.') + '</p>'
        + '<p class="uc-sec-fine">Posted cases are visible to signed-in members. Do not include confidential client data.</p>'
        + '<p class="uc-sec-err" data-err role="alert" hidden></p></form>';
      const close = UCP.dialog({
        title: 'Post a case', body,
        actions: [{ label: 'Discard draft', onClick: (c) => { UCP.store(DRAFT_KEY, null); c(); UCP.toast('Draft discarded.'); } },
          { label: 'Keep draft', onClick: (c) => c() },
          { label: 'Post case', primary: true, onClick: (c, d) => submitCase(c, d) }]
      });
      const d = close.el; if (!d) return;
      const f = d.querySelector('[data-case-form]');
      f.addEventListener('input', () => { UCP.store(DRAFT_KEY, { title: f.elements.title.value, text: f.elements.text.value }); d.querySelector('[data-draft-note]').textContent = 'Draft saved on this device (not posted yet).'; });
      f.elements.title.focus();
    }
    async function submitCase(close, d) {
      const f = d.querySelector('[data-case-form]'), err = d.querySelector('[data-err]');
      const title = f.elements.title.value.trim(), text = f.elements.text.value.trim();
      const fail = (m, el) => { err.hidden = false; err.textContent = m; el.setAttribute('aria-invalid', 'true'); el.focus(); };
      if (title.length < 5) return fail('Give the case a title (at least 5 characters).', f.elements.title);
      if (text.length < 20) return fail('Describe the case in at least 20 characters.', f.elements.text);
      const btn = d.querySelector('button.uc-btn-dark'); btn.disabled = true;
      try {
        const r = await UCP.api('POST', '/api/collections/posts/records', { author: me().id, kind: 'case', title, text });
        r.expand = r.expand || { author: me() };
        UCP.store(DRAFT_KEY, null);
        cases.unshift(r); loaded = true; close(); renderList();
        UCP.toast('Case posted.');
        UCP.go('pbl-hub', { id: r.id });
      } catch (e) { btn.disabled = false; err.hidden = false; err.textContent = e && e.message ? 'Could not post: ' + e.message : 'Could not post right now.'; }
    }

    // ---------------------------------------------------------------- detail
    function showList() { detail.hidden = true; detail.innerHTML = ''; board.hidden = false; cur = null; }
    async function openCase(id) {
      board.hidden = true; detail.hidden = false;
      if (!me()) { detail.innerHTML = '<p>Cases are visible to signed-in members. <button type="button" class="uc-ej-link" data-case-signin>Sign in</button></p><a href="#pbl-hub">← All cases</a>'; return; }
      detail.innerHTML = '<p class="uc-sec-loading" role="status">Loading the case…</p>';
      try {
        const [p, cm, lk] = await Promise.all([
          UCP.api('GET', '/api/collections/posts/records/' + encodeURIComponent(id) + '?expand=author'),
          UCP.api('GET', '/api/collections/comments/records?perPage=200&sort=created&expand=author&filter=' + encodeURIComponent('post="' + id + '"')),
          UCP.api('GET', '/api/collections/post_likes/records?perPage=1&filter=' + encodeURIComponent('post="' + id + '" && user="' + me().id + '"'))
        ]);
        if (!detail.isConnected) return;
        cur = p; comments = cm.items || []; myLike = lk.items && lk.items[0] ? lk.items[0].id : null; replyTo = null;
        renderDetail();
        const h = detail.querySelector('h2'); if (h) h.focus();
      } catch (e) {
        detail.innerHTML = '<p>' + (e && e.status === 404 ? 'This case was not found or is no longer visible.' : 'Couldn’t load this case right now.') + '</p><a class="uc-pill-ghost uc-pill-sm" href="#pbl-hub">← All cases</a>';
      }
    }
    function commentHtml(c, isReply) {
      const u = me(); const canDel = u && (c.author === u.id || (cur && cur.author === u.id));
      return '<li class="uc-sec-cm' + (isReply ? ' is-reply' : '') + '" data-cm="' + esc(c.id) + '">'
        + '<div class="uc-sec-cm-h"><a href="#profile?id=' + encodeURIComponent(c.author) + '">' + esc(nameOf(c, 'author')) + '</a> <span class="uc-sec-fine">' + esc(ago(c.created)) + '</span></div>'
        + '<p class="uc-ev-pre">' + esc(c.text) + '</p><div class="uc-sec-cm-a">'
        + (isReply ? '' : '<button type="button" class="uc-pf-linkbtn" data-cm-reply="' + esc(c.id) + '">Reply</button>')
        + (canDel ? '<button type="button" class="uc-pf-linkbtn" data-cm-del="' + esc(c.id) + '">Delete</button>' : '')
        + '</div></li>';
    }
    function renderDetail() {
      const p = cur; const u = me();
      const media = Array.isArray(p.media) ? p.media : [];
      const tops = comments.filter((c) => !c.parent);
      const thread = tops.map((c) => commentHtml(c) + comments.filter((r) => r.parent === c.id).map((r) => commentHtml(r, true)).join('')).join('');
      const rt = replyTo && comments.find((c) => c.id === replyTo);
      detail.innerHTML = '<a class="uc-pf-inline" href="#pbl-hub">← All cases</a>'
        + '<div class="uc-eyebrow" style="margin:14px 0 6px;">Case</div>'
        + '<h2 class="uc-serif uc-sec-case-h" tabindex="-1">' + esc(p.title || 'Untitled case') + '</h2>'
        + '<p class="uc-sec-case-m">Posted by <a href="#profile?id=' + encodeURIComponent(p.author) + '">' + esc(nameOf(p, 'author')) + '</a> · ' + esc(ago(p.created))
        + tagsOf(p).map((t) => ' <span class="uc-sec-chip">#' + esc(t) + '</span>').join('') + '</p>'
        + '<p class="uc-ev-pre uc-sec-case-body">' + esc(p.text) + '</p>'
        + (media.length ? '<div class="uc-sec-case-media">' + media.map((n) => '<a href="' + esc(mediaUrl(p, n)) + '" target="_blank" rel="noopener noreferrer"><img src="' + esc(mediaUrl(p, n, '640x0')) + '" alt="Case image"></a>').join('') + '</div>' : '')
        + '<div class="uc-net-actions">'
        + '<button type="button" class="' + (myLike ? 'uc-pill-ink' : 'uc-pill-ghost') + '" data-case-like aria-pressed="' + !!myLike + '">' + (myLike ? 'Upvoted' : 'Upvote') + ' · ' + (Number(p.likes) || 0) + '</button>'
        + '<a class="uc-pill-ghost" href="#feed?post=' + encodeURIComponent(p.id) + '">Share to feed</a>'
        + '<button type="button" class="uc-pill-ghost" data-case-copy>Copy link</button>'
        + (u && p.author === u.id ? '<button type="button" class="uc-pill-ghost uc-sec-danger" data-case-del>Delete case</button>' : '')
        + '</div>'
        + '<h3 class="uc-h2" style="margin:24px 0 10px;">Thread <span class="uc-sec-fine">' + comments.length + (comments.length === 1 ? ' reply' : ' replies') + '</span></h3>'
        + (thread ? '<ol class="uc-sec-thread">' + thread + '</ol>' : '<p class="uc-sec-fine">No replies yet. Share how you would approach it.</p>')
        + '<form class="uc-sec-form" data-cm-form novalidate>'
        + (rt ? '<p class="uc-sec-fine">Replying to ' + esc(nameOf(rt, 'author')) + ' <button type="button" class="uc-pf-linkbtn" data-cm-cancel>Cancel reply</button></p>' : '')
        + '<label class="uc-sec-field"><span>' + (rt ? 'Your reply' : 'Your approach') + '</span><textarea name="text" rows="3" maxlength="1000" required></textarea></label>'
        + '<div class="uc-sec-formrow"><button type="submit" class="uc-pill-ink">Post reply</button><span class="uc-sec-fine" data-cm-count>0 / 1000</span></div>'
        + '<p class="uc-sec-err" data-err role="alert" hidden></p></form>';
      const f = detail.querySelector('[data-cm-form]');
      f.elements.text.addEventListener('input', () => { detail.querySelector('[data-cm-count]').textContent = f.elements.text.value.length + ' / 1000'; });
      f.addEventListener('submit', (e) => { e.preventDefault(); postComment(f); });
    }
    async function postComment(f) {
      const text = f.elements.text.value.trim(); const err = f.querySelector('[data-err]');
      if (!text) { err.hidden = false; err.textContent = 'Write something first.'; f.elements.text.focus(); return; }
      const btn = f.querySelector('button[type="submit"]'); btn.disabled = true;
      try {
        const body = { post: cur.id, author: me().id, text: text.slice(0, 1000) };
        if (replyTo) body.parent = replyTo;
        const r = await UCP.api('POST', '/api/collections/comments/records', body);
        r.expand = r.expand || { author: me() };
        comments.push(r); cur.comments_count = (Number(cur.comments_count) || 0) + 1; replyTo = null;
        const c = cases.find((x) => x.id === cur.id); if (c) c.comments_count = cur.comments_count;
        renderDetail(); UCP.toast('Reply posted.');
      } catch (e) { btn.disabled = false; err.hidden = false; err.textContent = e && e.message ? 'Could not post: ' + e.message : 'Could not post right now.'; }
    }
    async function delComment(id) {
      try {
        await UCP.api('DELETE', '/api/collections/comments/records/' + encodeURIComponent(id));
        const gone = new Set([id].concat(comments.filter((c) => c.parent === id).map((c) => c.id)));
        comments = comments.filter((c) => !gone.has(c.id)); cur.comments_count = comments.length; renderDetail(); UCP.toast('Reply deleted.');
      } catch (e) { UCP.toast('Could not delete it right now.', 'warn'); }
    }
    let likeBusy = false;
    async function toggleLike(btn) {
      if (likeBusy) return; likeBusy = true; btn.disabled = true;
      try {
        if (myLike) { await UCP.api('DELETE', '/api/collections/post_likes/records/' + encodeURIComponent(myLike)); myLike = null; cur.likes = Math.max(0, (Number(cur.likes) || 1) - 1); }
        else { const r = await UCP.api('POST', '/api/collections/post_likes/records', { post: cur.id, user: me().id }); myLike = r.id; cur.likes = (Number(cur.likes) || 0) + 1; }
        const c = cases.find((x) => x.id === cur.id); if (c) c.likes = cur.likes;
      } catch (e) { UCP.toast('Could not update the upvote right now.', 'warn'); }
      likeBusy = false; renderDetail();
      const b = detail.querySelector('[data-case-like]'); if (b) b.focus();
    }
    function delCase() {
      UCP.dialog({
        title: 'Delete this case?', body: '<p style="margin:0;">The case and its whole thread are removed for everyone. This cannot be undone.</p>',
        actions: [{ label: 'Cancel' }, { label: 'Delete', primary: true, onClick: async (close) => {
          try { await UCP.api('DELETE', '/api/collections/posts/records/' + encodeURIComponent(cur.id)); cases = cases.filter((x) => x.id !== cur.id); close(); UCP.toast('Case deleted.'); UCP.go('pbl-hub'); }
          catch (e) { close(); UCP.toast('Could not delete it right now.', 'warn'); }
        } }]
      });
    }

    // ---------------------------------------------------------------- wiring
    page.addEventListener('click', (e) => {
      const t = e.target.closest('button, a'); if (!t || !page.contains(t)) return;
      if (t.hasAttribute('data-case-new')) return newCase();
      if (t.hasAttribute('data-case-signin')) return signIn();
      if (t.hasAttribute('data-case-retry')) return loadList();
      if (t.hasAttribute('data-case-tag')) { tag = t.dataset.caseTag; renderList(); return; }
      if (!cur) return;
      if (t.hasAttribute('data-case-like')) toggleLike(t);
      else if (t.hasAttribute('data-case-del')) delCase();
      else if (t.hasAttribute('data-case-copy')) {
        const link = location.origin + location.pathname + '#pbl-hub?id=' + encodeURIComponent(cur.id);
        (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => UCP.toast('Link copied.'), () => UCP.toast('Copy this link: ' + esc(link)));
      } else if (t.hasAttribute('data-cm-reply')) { replyTo = t.dataset.cmReply; renderDetail(); const ta = detail.querySelector('[data-cm-form] textarea'); if (ta) ta.focus(); }
      else if (t.hasAttribute('data-cm-cancel')) { replyTo = null; renderDetail(); }
      else if (t.hasAttribute('data-cm-del')) delComment(t.dataset.cmDel);
    });
    search.addEventListener('input', renderList);
    sortSel.addEventListener('change', renderList);

    const ps = (UCP.params && UCP.params()) || new URLSearchParams();
    const id = ps.get('id');
    if (validId(id)) { openCase(id); loadList(); }
    else { showList(); loadList(); if (ps.get('new') === '1') newCase(); }
  };
})();
