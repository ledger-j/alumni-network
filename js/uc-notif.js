/* Notification badge (lane C1, contract docs/social/CONTRACT.md).
   Keeps the rail badge #uc-rail-notif-badge = my unread notifications count.
   Polls every 60 s while signed in (and on tab focus / route change). js/unicircle.js exposes no
   realtime helper, so there is no SSE subscription here (polling only). Safe when signed out:
   the badge is hidden and nothing is requested.
   API: window.UCNotif.refresh() -> Promise<count>, window.UCNotif.set(n), window.UCNotif.count */
(function () {
  'use strict';
  const POLL_MS = 60000;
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

  function start() {
    stop();
    if (!user()) { set(0); return; }
    refresh();
    timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }

  window.UCNotif = { refresh, set, count: 0, start, stop };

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
