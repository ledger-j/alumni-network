/* UniCircle service worker: offline fallback, and a cache that never shows an old version.
   Rules (30 Nov 2026, together with /.htaccess):
   - Pages, components/*.html (the app's page parts), voice/*.json and the manifest: NETWORK FIRST.
     A deploy shows on the next load; the cache is only the offline fallback.
   - CSS, JS, images, fonts: CACHE FIRST by the FULL URL (query included). The deploy stamps every CSS/JS
     link with ?v=<content hash> (tools/stamp-assets.py), so a changed file is a new URL and is fetched fresh.
   - VERSION is stamped by deploy/site-deploy.sh as uc-<commit>: every deploy empties the old caches on activate. */
const VERSION = 'uc-v10';
const CACHE = 'unicircle-' + VERSION;

// Offline fallback set: plain paths (matched without the query only when the network is down).
const SHELL = [
  '/index.html', '/offline.html', '/assets/img/logo-u-badge-128.png', '/assets/img/logo-u-128.png', '/assets/img/favicon-32.png',
  '/css/main.css', '/css/components.css', '/css/unicircle.css', '/css/redesign.css',
  '/css/uc-orbit.css', '/css/pages.css', '/css/p-feed.css', '/css/p-network.css',
  '/css/p-events-jobs.css', '/css/p-mentoring-cases.css', '/css/p-map.css', '/css/p-profile.css', '/css/p-profile2.css', '/css/uc-collab.css', '/css/uc-chat.css',
  '/js/uc-theme.js', '/js/uc-constellation.js', '/js/app.js', '/js/unicircle.js', '/js/uc-media.js', '/js/uc-chat.js', '/js/uc-collab.js',
  '/js/pages/_shared.js', '/js/uc-waitlist-form.js', '/js/uc-survey-v2.js', '/js/uc-map.js',
  '/js/pages/feed.js', '/js/pages/network.js', '/js/pages/map.js',
  '/js/pages/mentoring.js', '/js/pages/events.js', '/js/pages/pbl-hub.js',
  '/js/pages/jobs.js', '/js/pages/profile.js', '/js/pages/profile-deep.js', '/js/pages/profile-points.js', '/js/pages/profile-supporter.js',
  '/js/pages/benefits.js', '/js/pages/explore.js', '/js/uc-notif.js', '/css/uc-social.css', '/css/uc-sections.css', '/js/pages/notifications.js', '/js/pages/office.js', '/js/uc-enter.js', '/js/uc-voice.js', '/css/uc-voice.css',
  '/css/site.css', '/css/waitlist.css', '/css/v2.css', '/css/uc-waitlist-glimpse.css', '/js/uc-waitlist-glimpse.js',
  '/voice/intents.json', '/voice/responses.json'
];

self.addEventListener('install', (event) => {
  // Cache each file separately so one missing file cannot block the install.
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(SHELL.map((url) => cache.add(url).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  // Drop caches of older versions, then take control of open pages.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('unicircle-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Never touch: non-GET, other origins (api.unicircle.eu, fonts, CDNs), /api/ paths.
  if (req.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  const asset = /\.(css|js|png|jpe?g|webp|gif|svg|ico|woff2?)$/i.test(url.pathname) && url.pathname !== '/sw.js';

  if (!asset) {
    // Pages and data: network first; keep a copy for offline; offline: that copy, the shell, or the offline page.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const key = req.mode === 'navigate' && url.pathname === '/' ? '/index.html' : req;
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(key, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req, { ignoreSearch: true }).then((hit) => {
            if (hit) return hit;
            if (req.mode !== 'navigate') return Response.error();
            return caches.match('/index.html').then((shell) =>
              (url.pathname === '/' || url.pathname === '/index.html') && shell ? shell : caches.match('/offline.html'));
          })
        )
    );
    return;
  }

  // Assets: exact URL from the cache, else the network (stored for next time). Offline: any cached copy of that path.
  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(req).then((hit) => hit || fetch(req)
        .then((res) => {
          if (res.ok && res.type === 'basic') cache.put(req, res.clone());
          return res;
        })
        .catch(() => cache.match(req, { ignoreSearch: true }).then((old) => old || Response.error()))
      )
    )
  );
});
