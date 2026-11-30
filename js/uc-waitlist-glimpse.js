/* UniCircle "Product glimpse" design (waitlist.html, and the home page components/landing.html).
   The phone example in the hero is pure CSS; this file only:
   - shows the pause/play button (a real control: moving content longer than 5 s needs one, WCAG 2.2.2),
     and hides it again when the visitor prefers reduced motion (the CSS then shows the final frame);
   - pauses the loop while the phone is off screen;
   - ?still in the URL shows the final frame without motion (for side-by-side screenshots).
   Static pages run it on load; the app home (rendered later by js/app.js) calls UCGlimpse.mount(root). */
(function () {
  'use strict';
  function mount(root) {
  var fig = (root || document).querySelector('.uc-glimpse .a4-glimpse, .a4-glimpse');
  if (!fig || fig.dataset.a4Mounted) return;
  fig.dataset.a4Mounted = '1';
  var btn = fig.querySelector('.a4-pause');

  if (/[?&]still\b/.test(location.search)) fig.classList.add('a4-still');

  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function syncButton() {
    if (!btn) return;
    btn.hidden = (reduce && reduce.matches) || fig.classList.contains('a4-still');
  }
  syncButton();
  if (reduce) {
    if (reduce.addEventListener) reduce.addEventListener('change', syncButton);
    else if (reduce.addListener) reduce.addListener(syncButton);
  }

  if (btn) {
    btn.addEventListener('click', function () {
      var paused = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', paused ? 'true' : 'false');
      fig.classList.toggle('a4-paused', paused);
    });
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { fig.classList.toggle('a4-offscreen', !e.isIntersecting); });
    }).observe(fig);
  }
  }
  window.UCGlimpse = { mount: mount };
  if (document.querySelector('.uc-glimpse .a4-glimpse')) mount(document);
})();
