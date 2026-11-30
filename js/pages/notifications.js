/* UniCircle page module: #notifications (lane C1, contract docs/social/CONTRACT.md).
   Newest first, unread highlighted, actor avatar, text, time, link. Opening one marks it read;
   "Mark all read"; delete one; filter All / Unread; "Load more". Keeps the rail badge in sync
   through window.UCNotif (js/uc-notif.js). */
(function () {
  'use strict';
  window.UCPages = window.UCPages || {};
  const PER_PAGE = 30;
  const UCP = () => window.UCP;
  const esc = (s) => UCP().esc(s);
  const S = () => window.UCSocial;
  const KIND_ICON = { like: 'ph:heart-fill', comment: 'ph:chat-circle-fill', reply: 'ph:arrow-bend-up-left-bold', follow: 'ph:user-plus-fill',
    message: 'ph:paper-plane-tilt-fill', mentorship: 'ph:handshake-fill', collab: 'ph:puzzle-piece-fill', rsvp: 'ph:calendar-check-fill', system: 'ph:bell-fill' };
  const safeLink = (l) => (/^#[\w-]+(\?[\w=&%.,+~-]*)?$/.test(String(l || '')) ? l : '#notifications');
  const badge = () => window.UCNotif && window.UCNotif.refresh();

  window.UCPages['notifications'] = function (root) {
    const host = root.querySelector('[data-uc-notifications]');
    if (!host) return;
    let page = 0; let totalPages = 1; let only = 'all'; let busy = false;
    const items = new Map();

    host.innerHTML = '<header class="uc-sc-pagehead uc-sc-nhead"><div><div class="uc-eyebrow">Activity</div><h1 class="uc-sc-h1">Notifications</h1></div>'
      + '<button type="button" class="uc-btn-ghost" data-uc-n-all>Mark all read</button></header>'
      + '<div class="uc-sc-tabs" role="group" aria-label="Show">'
      + '<button type="button" aria-pressed="true" data-uc-n-filter="all">All</button>'
      + '<button type="button" aria-pressed="false" data-uc-n-filter="unread">Unread</button></div>'
      + '<p class="uc-feed-sr" aria-live="polite" data-uc-n-status></p>'
      + '<ul class="uc-sc-nlist" data-uc-n-list aria-busy="true"></ul>'
      + '<div class="uc-feed-more-wrap" data-uc-n-more-wrap hidden><button type="button" class="uc-btn-ghost" data-uc-n-more>Load more</button></div>';
    const list = host.querySelector('[data-uc-n-list]');
    const status = host.querySelector('[data-uc-n-status]');
    const moreWrap = host.querySelector('[data-uc-n-more-wrap]');
    const allBtn = host.querySelector('[data-uc-n-all]');

    const rowHtml = (n) => {
      const a = (n.expand && n.expand.actor) || { name: n.kind === 'system' ? 'UniCircle' : 'A member' };
      return '<li class="uc-sc-nrow' + (n.read ? '' : ' is-unread') + '" data-uc-n="' + esc(n.id) + '">'
        + '<a class="uc-sc-nlink" href="' + esc(safeLink(n.link)) + '" data-uc-n-open>'
        + '<span class="uc-sc-nav">' + S().avatarHtml(a, 'uc-feed-avatar')
        + '<span class="uc-sc-nkind" data-k="' + esc(n.kind) + '"><span class="iconify" data-icon="' + (KIND_ICON[n.kind] || 'ph:bell-fill') + '" aria-hidden="true"></span></span></span>'
        + '<span class="uc-sc-ntext"><span>' + esc(n.text || 'New activity') + '</span>' + S().timeHtml(n.created, 'uc-sc-ctime')
        + (n.read ? '' : '<span class="uc-feed-sr"> (unread)</span>') + '</span>'
        + (n.read ? '' : '<span class="uc-sc-ndot" aria-hidden="true"></span>') + '</a>'
        + '<button type="button" class="uc-sc-iconbtn" data-uc-n-del aria-label="Delete notification: ' + esc(n.text || '') + '"><span class="iconify" data-icon="ph:trash" aria-hidden="true"></span></button>'
        + '</li>';
    };
    const emptyHtml = () => '<li class="uc-card uc-feed-state uc-empty-orbit" style="--uc-node-h:15;"><div class="uc-empty-nodes" aria-hidden="true"><i></i><u></u><i></i></div>'
      + '<p class="uc-serif">' + (only === 'unread' ? 'You are all caught up.' : 'No notifications yet.') + '</p>'
      + '<p class="uc-feed-state-sub">Likes, comments, replies, follows and requests show up here.</p>'
      + '<a class="uc-btn-ghost" href="#feed">Go to the feed</a></li>';

    async function load(next) {
      const me = UCP().user();
      if (!me) {
        list.innerHTML = '<li class="uc-card uc-feed-state"><p class="uc-serif">Sign in to see your notifications.</p><button type="button" class="uc-btn-dark" data-uc-n-signin>Sign in</button></li>';
        list.setAttribute('aria-busy', 'false'); allBtn.hidden = true; return;
      }
      if (busy) return; busy = true;
      list.setAttribute('aria-busy', 'true');
      if (!next) list.innerHTML = '<li class="uc-card uc-feed-state uc-sc-skel" aria-hidden="true"><i></i><i></i><i></i></li>';
      const want = next ? page + 1 : 1;
      try {
        let f = 'user=' + S().pq(me.id); if (only === 'unread') f += ' && read=false';
        const r = await UCP().api('GET', '/api/collections/notifications/records?sort=-created&expand=actor&perPage=' + PER_PAGE + '&page=' + want + '&filter=' + encodeURIComponent(f));
        if (!list.isConnected) return;
        const rows = (r && r.items) || [];
        page = want; totalPages = (r && r.totalPages) || 1;
        if (!next) { list.innerHTML = ''; items.clear(); }
        rows.forEach((n) => items.set(n.id, n));
        if (!next && !rows.length) list.innerHTML = emptyHtml();
        else list.insertAdjacentHTML('beforeend', rows.map(rowHtml).join(''));
        status.textContent = (r && r.totalItems || 0) + (only === 'unread' ? ' unread' : ' notifications');
      } catch (e) {
        if (!list.isConnected) return;
        if (next) UCP().toast('Could not load more notifications.', 'warn');
        else list.innerHTML = '<li class="uc-card uc-feed-state"><p class="uc-serif">Could not load notifications.</p><button type="button" class="uc-btn-ghost" data-uc-n-retry>Try again</button></li>';
      } finally {
        busy = false;
        if (list.isConnected) {
          list.setAttribute('aria-busy', 'false');
          moreWrap.hidden = !(page >= 1 && page < totalPages);
          paintAllBtn(); S().scan(list);
        }
      }
    }
    function paintAllBtn() {
      const unread = [...items.values()].some((n) => !n.read) || ((window.UCNotif && window.UCNotif.count) || 0) > 0;
      allBtn.disabled = !unread;
      allBtn.hidden = false;
    }
    function markRowRead(li) {
      li.classList.remove('is-unread');
      li.querySelector('.uc-sc-ndot')?.remove();
      li.querySelectorAll('.uc-feed-sr').forEach((x) => { if (/unread/.test(x.textContent)) x.remove(); });
    }
    async function markRead(id) {
      const n = items.get(id);
      if (!n || n.read) return;
      n.read = true;
      const li = list.querySelector('[data-uc-n="' + CSS.escape(id) + '"]'); if (li) markRowRead(li);
      try { await UCP().api('PATCH', '/api/collections/notifications/records/' + encodeURIComponent(id), { read: true }); }
      catch (e) { n.read = false; }
      badge(); paintAllBtn();
    }

    list.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-uc-n-open]');
      if (a) {
        const id = a.closest('[data-uc-n]').getAttribute('data-uc-n');
        const href = a.getAttribute('href');
        if (href === '#notifications') e.preventDefault();
        markRead(id);   // fire and forget; the link navigates
        return;
      }
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-uc-n-retry')) return void load(false);
      if (b.hasAttribute('data-uc-n-signin')) { if (window.UC) window.UC.openAuth('signin'); return; }
      if (b.hasAttribute('data-uc-n-del')) {
        const li = b.closest('[data-uc-n]'); const id = li.getAttribute('data-uc-n');
        b.disabled = true;
        try {
          await UCP().api('DELETE', '/api/collections/notifications/records/' + encodeURIComponent(id));
          items.delete(id);
          const nextFocus = li.nextElementSibling || li.previousElementSibling;
          li.remove();
          if (!list.querySelector('[data-uc-n]')) list.innerHTML = emptyHtml();
          (nextFocus && nextFocus.querySelector('[data-uc-n-del]') || allBtn).focus();
          status.textContent = 'Notification deleted.';
          badge(); paintAllBtn();
        } catch (err) { b.disabled = false; UCP().toast('Could not delete it. Please try again.', 'warn'); }
      }
    });

    allBtn.addEventListener('click', async () => {
      const me = UCP().user(); if (!me) return;
      allBtn.disabled = true; allBtn.textContent = 'Marking…';
      try {
        // every unread one, not only the loaded page
        const r = await UCP().api('GET', '/api/collections/notifications/records?perPage=200&fields=id&filter=' + encodeURIComponent('user=' + S().pq(me.id) + ' && read=false'));
        const ids = ((r && r.items) || []).map((x) => x.id);
        const res = await Promise.allSettled(ids.map((id) => UCP().api('PATCH', '/api/collections/notifications/records/' + encodeURIComponent(id), { read: true })));
        const failed = res.filter((x) => x.status === 'rejected').length;
        ids.forEach((id, i) => { if (res[i].status === 'fulfilled') { const n = items.get(id); if (n) n.read = true; const li = list.querySelector('[data-uc-n="' + CSS.escape(id) + '"]'); if (li) markRowRead(li); } });
        if (only === 'unread') load(false);
        status.textContent = failed ? failed + ' could not be marked read.' : 'All notifications marked read.';
        UCP().toast(failed ? 'Some notifications could not be marked read.' : 'All caught up.', failed ? 'warn' : 'ok');
      } catch (e) { UCP().toast('Could not mark notifications read.', 'warn'); }
      allBtn.textContent = 'Mark all read';
      await badge(); paintAllBtn();
    });

    host.querySelectorAll('[data-uc-n-filter]').forEach((b) => b.addEventListener('click', () => {
      only = b.getAttribute('data-uc-n-filter');
      host.querySelectorAll('[data-uc-n-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      load(false);
    }));
    host.querySelector('[data-uc-n-more]').addEventListener('click', () => load(true));
    list.addEventListener('error', (e) => { if (e.target && e.target.matches && e.target.matches('[data-uc-sc-avatar-img]')) e.target.remove(); }, true);

    load(false);
    badge();
  };
})();
