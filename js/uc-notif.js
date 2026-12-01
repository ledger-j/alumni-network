/* Notification badge (lane C1, contract docs/social/CONTRACT.md).
   Keeps the rail badge #uc-rail-notif-badge = my unread notifications count.
   Live (Wave F): one PocketBase realtime connection (SSE) subscribed to `notifications` (owner-only by
   the list rule) and `posts` (members only). A new notification bumps the badge at once; a new post by
   someone else fires `uc:rt-post` on document (the feed shows a "new posts" pill). While the stream is
   live the safety poll runs every 5 min; without it (no EventSource, error) it polls every 60 s.
   Safe when signed out: the badge is hidden, nothing is requested, the stream is closed.
   API: window.UCNotif.refresh() -> Promise<count>, window.UCNotif.set(n), window.UCNotif.count, .live */
(function () {
  'use strict';
  const POLL_MS = 60000, LIVE_POLL_MS = 300000;
  let es = null, live = false, esUser = '';
  let timer = null;
  let count = 0;
  let inflight = null;

  const user = () => (window.UC && window.UC.state && window.UC.state.user) || null;

  function paint() {
    const b = document.getElementById('uc-rail-notif-badge');
    if (!b) return;
    const n = user() ? count : 0;
    b.textContent = n > 99 ? '99+' : String(n);
    b.hidden = !n;
    b.setAttribute('aria-label', n + (n === 1 ? ' unread notification' : ' unread notifications'));
    b.setAttribute('role', 'status');
  }

  function set(n) {
    count = Math.max(0, Number(n) || 0);
    if (window.UCNotif) window.UCNotif.count = count;
    paint();
    document.dispatchEvent(new CustomEvent('uc:notif-count', { detail: { count } }));
  }

  function refresh() {
    const u = user();
    if (!u || !window.UC || !window.UC.api) { set(0); return Promise.resolve(0); }
    if (inflight) return inflight;
    const flt = encodeURIComponent('user="' + String(u.id).replace(/"/g, '') + '" && read=false');
    inflight = window.UC.api('GET', '/api/collections/notifications/records?perPage=1&fields=id&filter=' + flt, null, { retry: false })
      .then((r) => { set((r && r.totalItems) || 0); return count; })
      .catch(() => count)                                  // keep the last known count when offline
      .finally(() => { inflight = null; });
    return inflight;
  }

  function schedule() {
    if (timer) clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) refresh(); }, live ? LIVE_POLL_MS : POLL_MS);
  }
  function start() {
    stop();
    if (!user()) { set(0); return; }
    refresh();
    schedule();
    connect();
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } disconnect(); }

  // ------------------------------------------------------------- realtime (SSE)
  function disconnect() {
    if (es) { try { es.close(); } catch (e) { /* closed */ } }
    es = null; esUser = '';
    if (live) { live = false; if (window.UCNotif) window.UCNotif.live = false; }
  }
  function connect() {
    const u = user();
    if (!u || !window.EventSource || !window.UC || !window.UC.API) return;
    if (es && esUser === u.id) return;
    disconnect();
    try {
      es = new EventSource(window.UC.API + '/api/realtime');
      esUser = u.id;
      es.addEventListener('PB_CONNECT', (ev) => {
        let id = ev.lastEventId;
        try { id = JSON.parse(ev.data).clientId || id; } catch (e) { /* keep lastEventId */ }
        window.UC.api('POST', '/api/realtime', { clientId: id, subscriptions: ['notifications', 'posts'] }, { retry: false })
          .then(() => { live = true; window.UCNotif.live = true; schedule(); refresh(); })
          .catch(() => { live = false; schedule(); });
      });
      es.addEventListener('notifications', (ev) => {
        let d = null;
        try { d = JSON.parse(ev.data); } catch (e) { return; }
        const me = user();
        if (!d || !d.record || !me || d.record.user !== me.id) return;
        if (d.action === 'create' && !d.record.read) {
          set(count + 1);
          document.dispatchEvent(new CustomEvent('uc:rt-notification', { detail: d.record }));
          const t = String(d.record.text || '').slice(0, 80);
          if (t && window.UCP && window.UCP.toast && !/^#notifications/.test(location.hash)) window.UCP.toast(t);
        } else {
          refresh();
        }
      });
      es.addEventListener('posts', (ev) => {
        let d = null;
        try { d = JSON.parse(ev.data); } catch (e) { return; }
        const me = user();
        if (!d || d.action !== 'create' || !d.record || !me || d.record.author === me.id) return;
        document.dispatchEvent(new CustomEvent('uc:rt-post', { detail: d.record }));
      });
      // EventSource reconnects by itself; PB_CONNECT then subscribes again. A closed stream falls back to polling.
      es.onerror = () => {
        if (live) { live = false; window.UCNotif.live = false; schedule(); }
        if (es && es.readyState === 2) { es = null; esUser = ''; }
      };
    } catch (e) { disconnect(); }
  }

  window.UCNotif = { refresh, set, count: 0, start, stop, live: false };

  document.addEventListener('uc:auth-ready', start);
  document.addEventListener('uc:login', start);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && user()) refresh(); });
  // the rail is re-rendered by the router: repaint, and notice a sign-out
  window.addEventListener('hashchange', () => {
    setTimeout(() => { if (!user()) { stop(); set(0); } else { if (!timer) start(); paint(); } }, 400);
  });
  if (document.readyState !== 'loading') setTimeout(() => { if (user()) start(); }, 0);
  else document.addEventListener('DOMContentLoaded', () => setTimeout(() => { if (user() && !timer) start(); }, 0));
})();
