/* ==========================================================================
   UniCircle — public in-depth pages (map.html, mentoring.html, …)
   One source for the frame: nav, closing waitlist card and footer are rendered
   into placeholders so every page stays identical.

   Page contract:
     <body data-page="map" data-source="page-map">
       <div data-site-nav></div>
       …page content (use classes from css/site.css)…
       <div data-site-cta data-title="Optional heading"></div>
       <div data-site-footer></div>
   Scripts: js/uc-waitlist-form.js, js/uc-survey-v2.js, then js/site.js (all defer).
   ========================================================================== */
(function () {
  'use strict';

  const PAGES = [
    ['map', 'The map', 'map.html'],
    ['mentoring', 'Mentoring', 'mentoring.html'],
    ['tutoring', 'Tutoring', 'tutoring.html'],
    ['exchange', 'Student exchange', 'student-exchange.html'],
    ['universities', 'For universities', 'universities.html'],
    ['about', 'About', 'about.html'],
  ];
  const page = document.body.dataset.page || '';
  const source = document.body.dataset.source || ('page-' + page);

  // ---- nav ----
  const nav = document.querySelector('[data-site-nav]');
  if (nav) {
    nav.outerHTML = '<header class="uc-s-navwrap"><nav class="uc-navpill uc-s-nav" aria-label="Main">'
      + '<a class="uc-s-brand" href="index.html"><img src="assets/img/logo-u-badge-128.png" alt=""><span>UniCircle</span></a>'
      + '<button type="button" class="uc-s-burger" aria-expanded="false" aria-controls="uc-s-links" aria-label="Menu"><span></span><span></span></button>'
      + '<div class="uc-s-links" id="uc-s-links">'
      + PAGES.map((p) => '<a href="' + p[2] + '"' + (p[0] === page ? ' aria-current="page"' : '') + '>' + p[1] + '</a>').join('')
      + '</div>'
      + '<div class="uc-s-actions">'
      + '<a class="uc-btn-dark" href="waitlist.html?ref=' + encodeURIComponent(page + '-nav') + '">Join the waitlist</a></div>'
      + '</nav></header>';
    const burger = document.querySelector('.uc-s-burger');
    const links = document.getElementById('uc-s-links');
    burger.addEventListener('click', () => {
      const open = burger.getAttribute('aria-expanded') !== 'true';
      burger.setAttribute('aria-expanded', open);
      links.classList.toggle('open', open);
    });
  }

  // ---- constellation band: the brand's one moving idea, in every page hero ----
  // One aria-hidden canvas above the hero text (never behind it, so text contrast is untouched).
  const heroInner = document.querySelector('.uc-s-hero-inner');
  if (heroInner && window.UCConstellation && !heroInner.querySelector('.uc-band')) {
    const band = document.createElement('div');
    band.className = 'uc-band uc-s-band';
    band.setAttribute('aria-hidden', 'true');
    const cv = document.createElement('canvas');
    band.appendChild(cv);
    heroInner.insertBefore(band, heroInner.firstChild);
    window.UCConstellation.mount(cv, { count: 70, wash: null, pull: null, linkEvery: 2, linkAlpha: 0.1, linkDist: 80, anchorRange: 0 });
  }

  // ---- closing waitlist card ----
  const cta = document.querySelector('[data-site-cta]');
  if (cta) {
    const title = cta.dataset.title || 'Be first in the circle.';
    cta.outerHTML = '<section class="uc-s-cta" id="join"><div class="uc-s-cta-inner">'
      + '<div class="uc-s-cta-copy"><div class="uc-eyebrow">Waitlist · opening in waves</div>'
      + '<h2 class="uc-serif">' + title + '</h2>'
      + '<p>We open city by city. Tell us who you are, where you are and what you need — then we put you on the map when your city opens.</p></div>'
      + '<div class="uc-login-card uc-s-wl">'
      + '<div class="uc-eyebrow" style="text-align:left;">Join the waitlist</div>'
      + '<p style="margin:12px 0 18px;">Five short questions help us open the right circles first. Takes about a minute.</p>'
      + '<a class="uc-btn-dark uc-wl-submit" style="display:flex;justify-content:center;" href="waitlist.html?ref='
      + encodeURIComponent(source) + '#join">Join the waitlist <span class="uc-nudge" aria-hidden="true">→</span></a>'
      + '</div></div></section>';
    // No short form here (30 Nov 2026): the only way onto the waitlist is the long form with the questions
    // on waitlist.html#join; ?ref keeps this page's source tag. The server refuses a spot without answers too.
  }

  // ---- footer ----
  const foot = document.querySelector('[data-site-footer]');
  if (foot) {
    foot.outerHTML = '<footer class="uc-footer-dark uc-s-footer"><div class="uc-s-footer-inner">'
      + '<div class="uc-s-footer-top"><a class="uc-s-brand uc-s-brand--light" href="index.html"><img src="assets/img/logo-u-badge-128.png" alt=""><span class="uc-serif">UniCircle</span></a>'
      + '<nav class="uc-s-footer-links" aria-label="Footer">' + PAGES.map((p) => '<a href="' + p[2] + '">' + p[1] + '</a>').join('')
      + '<a href="waitlist.html">Waitlist</a></nav></div>'
      + '<div class="uc-s-rule"></div>'
      + '<div class="uc-s-footer-bottom"><span>© 2026 UniCircle · unicircle.eu · a Beyond Borders Marketing Consultancy project</span>'
      + '<span><a href="privacy.html">Privacy</a> · <a href="mailto:hello@unicircle.eu">Contact</a></span></div>'
      + '</div></footer>';
  }

  // Smooth-scroll in-page anchors (nav "Join the waitlist" → #join), focus the form.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const el = document.getElementById(a.getAttribute('href').slice(1));
    if (!el) return;
    e.preventDefault();
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (a.getAttribute('href') === '#join') setTimeout(() => el.querySelector('input[name=email]')?.focus({ preventScroll: true }), 500);
    document.getElementById('uc-s-links')?.classList.remove('open');
  });

  // Reveal-on-scroll for .uc-s-reveal blocks (respects reduced motion).
  if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -10% 0px' });
    document.querySelectorAll('.uc-s-reveal').forEach((el) => io.observe(el));
  } else {
    document.querySelectorAll('.uc-s-reveal').forEach((el) => el.classList.add('in'));
  }
})();
