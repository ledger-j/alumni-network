/* V2 copy of js/uc-waitlist-form.js (V1 stays unchanged), loaded INSTEAD of it by the V2 pages
   (waitlist-v2.html, landing-v2.html, landing-value-first-v2.html). One addition: opts.extra(role)
   returns more fields for the same sign-up request, used for the V2 questions' answers
   (js/uc-survey-v2.js), so they land on the same `waitlist` row as the spot.

   UniCircle waitlist form (window.UCWaitlist) — shared by the landing hero and
   waitlist.html. Posts to the PocketBase `waitlist` collection.

     UCWaitlist.mount(form, done, { source, extra(role), onDone(body, dup) })

   The form may contain any subset of these fields — missing ones are skipped:
     [data-role] tabs (alumnus | student | university_staff; none active = must be picked), name, email*,
     institution, city* (data-ph-student: its label for students), exchange_city (students), neighbourhood, programme / programme_s, grad_year, tutorial,
     interests (checkboxes), consent*, [data-for="<role>"] blocks shown per role,
     .uc-err (error line), .uc-wl-submit (button). In `done`: [data-done-msg].
   API base: ?api=… (remembered) → localStorage uc_api_base → https://api.unicircle.eu
   Channel tracking: ?ref=… / ?utm_source=… overrides opts.source.

   No sign-up is lost (Dec 2026): when the API cannot be reached (offline, timeout after 15 s,
   404/408/429/5xx), the request is kept in this browser's outbox (localStorage uc_wl_outbox) and
   sent again by itself: with backoff while the page is open, when the connection comes back, and
   on the next visit to a page with this form. A repeat send is safe: the email is unique, so a
   send whose first answer got lost comes back as "already on the list". Kept at most 30 days;
   removed as soon as the server has it. */
(function () {
  'use strict';

  function apiBase() {
    let api = 'https://api.unicircle.eu';
    try {
      const q = new URLSearchParams(location.search).get('api');
      if (q) localStorage.setItem('uc_api_base', q);
      api = localStorage.getItem('uc_api_base') || api;
    } catch (e) { /* storage blocked */ }
    return api.replace(/\/$/, '');
  }

  const REQUIRED = ['situation', 'goal', 'obstacle', 'tried', 'commitment'];   // the five questions

  // ---- outbox: nothing typed is lost when the API is briefly unreachable ----------------------
  const OUTBOX = 'uc_wl_outbox';
  const TIMEOUT_MS = 15000;
  const KEEP_MS = 30 * 24 * 3600 * 1000;
  const retriable = (status) => status === 0 || status === 404 || status === 408 || status === 429 || status >= 500;

  // One request. status 0 = never answered (offline, timeout, network error).
  async function send(body) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const t = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : 0;
    try {
      const res = await fetch(apiBase() + '/api/collections/waitlist/records', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        signal: ctl ? ctl.signal : undefined,
      });
      const data = await res.json().catch(() => ({}));
      const dup = res.status === 400 && !!(data.data && data.data.email && /unique/i.test(data.data.email.code || ''));
      return { status: res.status, ok: res.ok, dup, data };
    } catch (x) {
      return { status: 0, ok: false, dup: false, data: {} };
    } finally {
      if (t) clearTimeout(t);
    }
  }

  function readBox() {
    try {
      const now = Date.now();
      return (JSON.parse(localStorage.getItem(OUTBOX) || '[]') || []).filter((x) => x && x.body && now - x.at < KEEP_MS);
    } catch (e) { return []; }
  }
  function writeBox(list) {
    try {
      if (list.length) localStorage.setItem(OUTBOX, JSON.stringify(list));
      else localStorage.removeItem(OUTBOX);
      return true;
    } catch (e) { return false; }
  }
  function queue(body) {   // one entry per email: the newest answers win
    const key = String(body.email || '').toLowerCase();
    const list = readBox().filter((x) => String(x.body.email || '').toLowerCase() !== key);
    list.push({ body, at: Date.now() });
    return writeBox(list.slice(-5));
  }

  const listeners = [];
  let flushing = false, backoff = 5000, timer = 0;
  async function flush() {
    if (flushing) return;
    const list = readBox();
    if (!list.length) return;
    flushing = true;
    const keep = [];
    for (const item of list) {
      const r = await send(item.body);
      if (r.ok || r.dup) listeners.forEach((fn) => fn(item.body, r.dup));
      else if (retriable(r.status)) keep.push(item);
      // any other answer (400 etc.): the server refused this data for good, so it is not retried
    }
    const sent = new Set(list.map((x) => x.at));   // keep entries queued while sending, too
    writeBox(keep.concat(readBox().filter((x) => !sent.has(x.at))));
    flushing = false;
    clearTimeout(timer);
    if (readBox().length) { timer = setTimeout(flush, backoff); backoff = Math.min(backoff * 2, 300000); }
    else backoff = 5000;
  }
  function retrySoon() { backoff = 5000; clearTimeout(timer); timer = setTimeout(flush, backoff); }
  window.addEventListener('online', () => { backoff = 5000; flush(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });
  setTimeout(flush, 1500);   // a sign-up left over from an earlier visit

  function mount(form, done, opts) {
    if (!form || form.dataset.wlMounted) return;
    form.dataset.wlMounted = '1';
    opts = opts || {};
    const qs = new URLSearchParams(location.search);
    const SOURCE = (qs.get('ref') || qs.get('utm_source') || opts.source || 'waitlist').slice(0, 60);
    const err = form.querySelector('.uc-err');
    const btn = form.querySelector('.uc-wl-submit');
    const btnLabel = btn ? btn.textContent : '';
    const f = form.elements;
    const val = (n) => (f[n] && f[n].value ? f[n].value.trim() : '');
    const tick = (v, on) => { const c = form.querySelector('input[name=interests][value=' + v + ']'); if (c) c.checked = on; };
    // Tabs but none active: the visitor has to pick (2 Dec 2026). A form without tabs is an alumni form, as before.
    const tabs = [...form.querySelectorAll('[data-role]')];
    let role = (form.querySelector('[data-role].active') || {}).dataset?.role || (tabs.length ? '' : 'alumnus');
    // The city field means two things: a student's hometown, everyone else's city. Each keeps its own text.
    const cityBase = f.city ? { ph: f.city.placeholder, ac: f.city.getAttribute('autocomplete') || '' } : null;
    const cityText = {};
    const cityKind = (r) => (r === 'student' && f.city && f.city.dataset.phStudent ? 'hometown' : 'city');

    function setRole(r) {
      if (f.city) {
        const from = role ? cityKind(role) : cityKind(r), to = cityKind(r);
        if (from !== to) { cityText[from] = f.city.value; f.city.value = cityText[to] || ''; }
        f.city.placeholder = to === 'hometown' ? f.city.dataset.phStudent : cityBase.ph;
        f.city.setAttribute('autocomplete', to === 'hometown' ? 'off' : cityBase.ac);   // no autofill of the current address
      }
      role = r;
      const group = form.querySelector('.uc-tabs--missing');
      if (group && r) { group.classList.remove('uc-tabs--missing'); if (err) err.hidden = true; }
      form.querySelectorAll('[data-role-none]').forEach((el) => { el.hidden = !!r; });
      form.querySelectorAll('[data-role]').forEach((b) => {
        const on = b.dataset.role === r;
        b.classList.toggle('active', on); b.setAttribute('aria-checked', on);
      });
      form.querySelectorAll('[data-for]').forEach((el) => {
        const show = el.dataset.for.split(' ').includes(r);
        el.hidden = !show;
        if (!show) el.querySelectorAll('input[type=checkbox]').forEach((c) => { c.checked = false; });
      });
      if (r === 'student') { tick('find_a_mentor', true); tick('student_exchange', true); }
      else if (r === 'alumnus') tick('mentor_others', true);
    }
    form.querySelectorAll('[data-role]').forEach((b) => b.addEventListener('click', () => setRole(b.dataset.role)));
    const group = form.querySelector('[role=radiogroup]');
    if (group) group.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const i = Math.max(0, tabs.findIndex((t) => t.dataset.role === role));
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      setRole(next.dataset.role); next.focus();
    });

    const showErr = (msg) => { if (err) { err.textContent = msg; err.hidden = false; } };

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (err) err.hidden = true;
      const email = val('email'), city = val('city');
      if (!role) {
        if (group) group.classList.add('uc-tabs--missing');
        tabs[0].focus();
        return showErr('Please pick one first: Student, Alumni or University.');
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { f.email.focus(); return showErr('Please enter a valid email address.'); }
      if (f.city && !city) { f.city.focus(); return showErr(cityKind(role) === 'hometown' ? 'What’s your hometown? City is enough — no street needed.' : 'Which city are you in? City is enough — no street needed.'); }
      if (f.consent && !f.consent.checked) { f.consent.focus(); return showErr('Please tick the box so we can email you when your spot opens.'); }

      let interests = [...form.querySelectorAll('input[name=interests]:checked')].map((c) => c.value);
      if (!form.querySelector('input[name=interests]')) {
        // Compact forms without interest chips: infer the obvious ones from the role.
        interests = role === 'student' ? ['find_a_mentor', 'student_exchange'] : role === 'alumnus' ? ['mentor_others', 'alumni_map'] : ['alumni_map'];
      }
      const body = {
        email, role, city,
        name: val('name'),
        institution: val('institution'),
        // The field the visitor cannot see is never sent (a role switch keeps what was typed in it).
        neighbourhood: role === 'student' && f.exchange_city ? '' : val('neighbourhood'),
        exchange_city: role === 'student' ? val('exchange_city') : '',   // backend/waitlist_answers_schema.py
        programme: role === 'student' ? (val('programme_s') || val('programme')) : val('programme'),
        grad_year: role === 'alumnus' ? val('grad_year') : '',
        tutorial: role === 'student' ? val('tutorial') : '',
        interests,
        consent: true,
        source: SOURCE,
      };
      if (opts.extra) Object.assign(body, opts.extra(role));   // V2: the answers, same request
      // Long form only (30 Nov 2026): no spot without the five answers. The server refuses it too
      // (backend/pb_hooks/waitlist.pb.js); this check just says so before the request.
      if (!REQUIRED.every((k) => String(body[k] || '').trim())) {
        const q = form.querySelector('.uc-v2-inline-q');
        if (q && !q.hidden) return showErr('Please answer the questions above to secure your spot.');
        location.href = 'waitlist.html?ref=' + encodeURIComponent(SOURCE) + '#join';
        return;
      }
      if (body.grad_year && !/^\d{4}$/.test(body.grad_year)) { f.grad_year.focus(); return showErr('Graduation year should look like 2018.'); }

      if (btn) { btn.disabled = true; btn.textContent = 'Joining…'; }
      try {
        const r = await send(body);
        if (r.ok || r.dup) finish(body, r.dup);
        else if (retriable(r.status) && queue(body)) {
          // Not reachable right now: kept on this device and sent by itself (outbox above).
          pending = String(body.email).toLowerCase();
          finish(body, false, true);
          retrySoon();
        } else if (retriable(r.status)) showErr('Could not reach UniCircle — check your connection and try again, or email hello@unicircle.eu.');
        else showErr((r.data && r.data.message) || 'Something went wrong. Please try again.');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = btnLabel; }
      }
    });

    // A hometown is not where a spot opens, so students' messages leave the place out.
    const where = (body) => (cityKind(body.role) === 'hometown' ? '' : ' in ' + body.city);

    // A queued sign-up from this form reached the server: say so.
    let pending = '';
    listeners.push((body) => {
      if (!pending || String(body.email).toLowerCase() !== pending) return;
      pending = '';
      const msg = done && done.querySelector('[data-done-msg]');
      if (msg) msg.textContent = 'Sent ✓ You’re on the list. We’ll email you as soon as your spot opens' + where(body) + '.';
    });

    function finish(body, dup, queued) {
      if (done) {
        form.hidden = true; done.hidden = false;
        const first = (body.name || '').split(/\s+/)[0];
        const msg = done.querySelector('[data-done-msg]');
        if (msg) msg.textContent = queued
          ? 'Saved on this device. We couldn’t reach UniCircle just now, so your sign-up and answers will be sent '
            + 'by themselves as soon as the connection is back (keep this page open, or come back to this page later).'
          : dup
          ? 'You were already on the list — we’ll email you as soon as your spot opens.'
          : 'We’ve sent a confirmation to ' + body.email + ' (check spam if it’s not there in a minute). '
            + (first ? first + ', w' : 'W') + 'e’ll email you again as soon as your spot opens' + where(body) + '.';
        done.focus();
        const share = done.querySelector('[data-share]');
        if (share) share.addEventListener('click', async () => {
          const url = location.origin + '/waitlist.html?ref=friend';
          try {
            if (navigator.share) await navigator.share({ title: 'UniCircle', text: 'Join me on the UniCircle waitlist', url });
            else { await navigator.clipboard.writeText(url); share.textContent = 'Link copied ✓'; }
          } catch (e) { /* share cancelled */ }
        });
      }
      if (opts.onDone) opts.onDone(body, dup);
    }

    setRole(role);
  }

  window.UCWaitlist = { mount, flush };
})();
