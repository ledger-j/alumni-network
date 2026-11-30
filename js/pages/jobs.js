/* UniCircle page module: #jobs (see js/pages/_shared.js for the contract).

   Listings from the `jobs` collection (members only, docs/social/CONTRACT.md):
   list + filters (search, kind, city, remote, sector, saved, mine, hide closed),
   post / edit / delete own (dialog form with validation), save / unsave via `saves` (job),
   apply = apply_url in a new tab (rel noopener) or a message to the poster,
   report via `reports` (job). Deep link: #jobs?id=<jobId>.
   Supporter card: honest notice, manual payment, nothing charged or stored.            */
(function () {
  'use strict';
  window.UCPages = window.UCPages || {};

  const KINDS = { job: 'Job', internship: 'Internship', freelance: 'Freelance', thesis: 'Thesis' };
  const REASONS = { spam: 'Spam', false_info: 'False or misleading', inappropriate: 'Inappropriate', privacy: 'Privacy problem', harassment: 'Harassment', other: 'Other' };
  const HUES = [185, 235, 275, 25, 45, 305, 145];
  const validId = (id) => /^[a-z0-9]{1,32}$/i.test(String(id || ''));
  const httpsUrl = (u) => (/^https:\/\/[^\s"'<>]+$/i.test(String(u || '').trim()) ? String(u).trim() : '');
  const ts = (iso) => { const t = Date.parse(String(iso || '').replace(' ', 'T')); return isNaN(t) ? 0 : t; };
  const hueOf = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; };
  const initials = (n) => String(n || '?').trim().split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase();
  const norm = (s) => String(s || '').toLowerCase().trim();
  const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  window.UCPages['jobs'] = function (root) {
    const UCP = window.UCP, esc = UCP.esc;
    const $ = (s) => root.querySelector(s);
    const page = $('.uc-jobs-page') || root;
    const list = $('[data-job-list]');
    if (!list) return;
    const status = $('[data-job-status]'), empty = $('[data-job-empty]'), emptyT = $('[data-job-empty-t]');
    const F = { q: $('[data-jf="q"]'), kind: $('[data-jf="kind"]'), city: $('[data-jf="city"]'), remote: $('[data-jf="remote"]'), sector: $('[data-jf="sector"]') };
    const T = { saved: $('[data-jf-saved]'), mine: $('[data-jf-mine]'), open: $('[data-jf-open]') };
    const me = () => UCP.user();

    let jobs = [];
    let saved = new Map();     // jobId -> saves row id
    let loaded = false;
    let openId = '';           // expanded details
    const on = (b) => b.getAttribute('aria-pressed') === 'true';
    const setOn = (b, v) => b.setAttribute('aria-pressed', String(!!v));
    const isClosed = (j) => { const t = ts(j.closes); return t && t < new Date(todayISO() + 'T00:00:00').getTime(); };

    function signIn(msg) { if (window.UC && window.UC.openAuth) window.UC.openAuth('signin'); UCP.toast(msg || 'Sign in first.', 'warn'); }

    function setOptions(el, vals, all) {
      const keep = el.value;
      const v = Array.from(new Set(vals.filter(Boolean))).sort((a, b) => a.localeCompare(b));
      if (keep && !v.includes(keep)) v.push(keep);
      el.innerHTML = '<option value="">' + esc(all) + '</option>' + v.map((x) => '<option value="' + esc(x) + '">' + esc(x) + '</option>').join('');
      el.value = keep;
    }
    function matches(j) {
      const u = me();
      if (F.kind.value && j.kind !== F.kind.value) return false;
      if (F.city.value && norm(j.city) !== norm(F.city.value)) return false;
      if (F.remote.value === '1' && !j.remote) return false;
      if (F.remote.value === '0' && j.remote) return false;
      if (F.sector.value && norm(j.sector) !== norm(F.sector.value)) return false;
      if (on(T.saved) && !saved.has(j.id)) return false;
      if (on(T.mine) && !(u && j.poster === u.id)) return false;
      if (on(T.open) && isClosed(j) && j.id !== openId) return false;
      const words = norm(F.q.value).split(/\s+/).filter(Boolean);
      if (words.length) { const hay = norm([j.title, j.company, j.city, j.sector, j.description, KINDS[j.kind]].join(' ')); if (!words.every((w) => hay.includes(w))) return false; }
      return true;
    }
    const active = () => !!(F.q.value.trim() || F.kind.value || F.city.value || F.remote.value || F.sector.value || on(T.saved) || on(T.mine));

    function fmtDay(iso) { const t = ts(iso); return t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }

    function rowHtml(j) {
      const u = me(); const mine = u && j.poster === u.id;
      const poster = j.expand && j.expand.poster;
      const closed = isClosed(j);
      const apply = httpsUrl(j.apply_url);
      const sv = saved.has(j.id);
      const meta = [esc(j.company), j.city ? esc(j.city) : '', j.remote ? 'Remote possible' : 'On site', KINDS[j.kind] || esc(j.kind), j.sector ? esc(j.sector) : '']
        .filter(Boolean).join(' · ');
      const open = openId === j.id;
      return '<article class="uc-row uc-job' + (closed ? ' is-closed' : '') + '" data-uc-job id="job-' + esc(j.id) + '" data-id="' + esc(j.id) + '" tabindex="-1">'
        + '<div class="uc-avatar-initials uc-job-logo" style="background:oklch(0.95 0.03 ' + hueOf(j.company) + ');" aria-hidden="true">' + esc(initials(j.company)) + '</div>'
        + '<div class="uc-job-body"><h3 class="uc-job-title">' + esc(j.title) + ' <span class="uc-sec-chip">' + esc(KINDS[j.kind] || j.kind) + '</span>' + (closed ? ' <span class="uc-sec-chip is-muted">Closed</span>' : '') + '</h3>'
        + '<div class="uc-job-meta">' + meta + '</div>'
        + '<div class="uc-job-meta">' + (j.closes ? (closed ? 'Closed ' : 'Closes ') + esc(fmtDay(j.closes)) + ' · ' : '')
        + 'Posted by ' + (poster ? '<a href="#profile?id=' + encodeURIComponent(poster.id) + '">' + esc(poster.name || 'a member') + '</a>' : 'a member') + (mine ? ' (you)' : '') + '</div>'
        + '<div class="uc-sec-jobdesc" id="job-desc-' + esc(j.id) + '"' + (open ? '' : ' hidden') + '>' + (j.description ? '<p class="uc-ev-pre">' + esc(j.description) + '</p>' : '<p class="uc-sec-fine">No description.</p>')
        + '<div class="uc-sec-jobmore">' + (mine
          ? '<button type="button" class="uc-pill-ghost uc-pill-sm" data-job-edit>Edit</button><button type="button" class="uc-pill-ghost uc-pill-sm uc-sec-danger" data-job-del>Delete</button>'
          : '<button type="button" class="uc-pill-ghost uc-pill-sm" data-job-msg>Message the poster</button><button type="button" class="uc-pill-ghost uc-pill-sm" data-job-report>Report</button>')
        + '</div></div></div>'
        + '<div class="uc-job-actions">'
        + '<button type="button" class="uc-pill-ghost uc-pill-sm" data-job-details aria-expanded="' + open + '" aria-controls="job-desc-' + esc(j.id) + '">' + (open ? 'Less' : 'Details') + '</button>'
        + '<button type="button" class="uc-job-save" data-job-save aria-pressed="' + sv + '" aria-label="' + (sv ? 'Remove from saved: ' : 'Save: ') + esc(j.title) + '"><span class="iconify" data-icon="ph:bookmark-simple-bold" aria-hidden="true"></span></button>'
        + (closed ? '<button type="button" class="uc-pill-ink" disabled>Closed</button>'
          : apply ? '<a class="uc-pill-ink" href="' + esc(apply) + '" target="_blank" rel="noopener noreferrer">Apply <span aria-hidden="true">↗</span><span class="uc-net-sr"> (opens in a new tab)</span></a>'
            : mine ? '' : '<button type="button" class="uc-pill-ink" data-job-msg>Apply by message</button>')
        + '</div></article>';
    }

    function render() {
      if (!list.isConnected) return;
      const shown = jobs.filter(matches).sort((a, b) => (isClosed(a) - isClosed(b)) || (ts(b.created) - ts(a.created)));
      list.innerHTML = shown.map(rowHtml).join('');
      const has = shown.length > 0;
      empty.hidden = has || !loaded;
      if (!has && loaded) emptyT.textContent = jobs.length ? (on(T.saved) && !saved.size ? 'You haven’t saved any opportunities yet.' : 'No opportunities match these filters.') : 'No opportunities posted yet. Be the first to share one.';
      root.querySelectorAll('[data-job-clear]').forEach((b) => { if (!b.closest('[data-job-empty]')) b.hidden = !active(); });
      if (loaded) status.textContent = shown.length + ' of ' + jobs.length + (jobs.length === 1 ? ' opportunity' : ' opportunities') + (saved.size ? ' · ' + saved.size + ' saved' : '');
      if (window.Iconify) window.Iconify.scan(list);
    }

    function syncHash() {
      const p = new URLSearchParams();
      ['q', 'kind', 'city', 'remote', 'sector'].forEach((k) => { if (F[k].value.trim()) p.set(k, F[k].value.trim()); });
      if (openId) p.set('id', openId);
      try { history.replaceState(null, '', '#jobs' + (p.toString() ? '?' + p : '')); } catch (e) { /* ignore */ }
    }

    async function load() {
      const u = me();
      if (!u) { status.innerHTML = 'Opportunities are visible to signed-in members. <button type="button" class="uc-ej-link" data-job-signin>Sign in</button>'; empty.hidden = true; return; }
      if (!UCP.online()) { status.innerHTML = 'The network is offline right now. <button type="button" class="uc-ej-link" data-job-retry>Try again</button>'; return; }
      status.textContent = 'Loading opportunities…';
      list.innerHTML = '<p class="uc-sec-loading">Loading…</p>';
      try {
        const [r, s] = await Promise.all([
          UCP.api('GET', '/api/collections/jobs/records?perPage=200&sort=-created&expand=poster'),
          UCP.api('GET', '/api/collections/saves/records?perPage=200&fields=id,job&filter=' + encodeURIComponent('user="' + u.id + '"'))
        ]);
        if (!list.isConnected) return;
        jobs = r.items || [];
        saved = new Map((s.items || []).filter((x) => x.job).map((x) => [x.job, x.id]));
        loaded = true;
        setOptions(F.city, jobs.map((j) => j.city), 'All cities');
        setOptions(F.sector, jobs.map((j) => j.sector), 'All sectors');
        applyParams();
        render();
        if (openId) {
          const el = document.getElementById('job-' + openId);
          if (el) { el.classList.add('is-highlight'); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus({ preventScroll: true }); }
          else UCP.toast('That opportunity is no longer available.', 'warn');
        }
      } catch (e) {
        if (!list.isConnected) return;
        list.innerHTML = '';
        status.innerHTML = 'Couldn’t load opportunities right now. <button type="button" class="uc-ej-link" data-job-retry>Try again</button>';
      }
    }
    function applyParams() {
      const ps = (UCP.params && UCP.params()) || new URLSearchParams();
      ['q', 'kind', 'city', 'remote', 'sector'].forEach((k) => {
        const v = ps.get(k); if (!v) return;
        if (F[k].tagName === 'SELECT' && !Array.from(F[k].options).some((o) => o.value === v)) { const o = document.createElement('option'); o.value = v; o.textContent = v; F[k].appendChild(o); }
        F[k].value = v;
      });
      openId = validId(ps.get('id')) ? ps.get('id') : '';
    }

    // ------------------------------------------------------------ actions
    const jobOf = (el) => { const a = el.closest('[data-uc-job]'); return a ? jobs.find((j) => j.id === a.dataset.id) : null; };

    async function toggleSave(j, btn) {
      const u = me(); if (!u) return signIn('Sign in to save opportunities.');
      btn.disabled = true;
      try {
        if (saved.has(j.id)) { await UCP.api('DELETE', '/api/collections/saves/records/' + encodeURIComponent(saved.get(j.id))); saved.delete(j.id); UCP.toast('Removed from saved.'); }
        else { const r = await UCP.api('POST', '/api/collections/saves/records', { user: u.id, job: j.id }); saved.set(j.id, r.id); UCP.toast('Saved. Find it under Saved or in your profile.'); }
      } catch (e) { UCP.toast('Could not update saved right now.', 'warn'); }
      render();
    }

    function messagePoster(j) {
      const u = me(); if (!u) return signIn('Sign in to message the poster.');
      if (!(j.poster && window.UC && window.UC.openChat)) return;
      window.UC.openChat(j.poster);
      let n = 0;
      const t = setInterval(() => {
        n++;
        const inp = document.getElementById('uc-msg-input'); const form = document.getElementById('uc-msg-form');
        if (inp && form && !form.hidden && inp.offsetParent) { clearInterval(t); if (!inp.value.trim()) inp.value = 'Hi, I am interested in "' + j.title + '" at ' + j.company + '. '; inp.focus(); }
        else if (n > 30) clearInterval(t);
      }, 150);
    }

    function field(label, html, hint) { return '<label class="uc-sec-field"><span>' + label + '</span>' + html + (hint ? '<small class="uc-sec-fine">' + hint + '</small>' : '') + '</label>'; }
    function openForm(j) {
      const u = me(); if (!u) return signIn('Sign in to post an opportunity.');
      if (!UCP.online()) return UCP.toast('The network is offline right now.', 'warn');
      const v = (k) => esc(j ? (j[k] == null ? '' : j[k]) : '');
      const closesV = j && j.closes ? String(j.closes).slice(0, 10) : '';
      const body = '<form class="uc-sec-form" data-job-form novalidate>'
        + field('Title *', '<input name="title" required maxlength="140" value="' + v('title') + '">')
        + field('Company or organisation *', '<input name="company" required maxlength="120" value="' + v('company') + '">')
        + '<div class="uc-sec-form-2">'
        + field('Kind *', '<select name="kind">' + Object.keys(KINDS).map((k) => '<option value="' + k + '"' + (j && j.kind === k ? ' selected' : '') + '>' + KINDS[k] + '</option>').join('') + '</select>')
        + field('Sector', '<input name="sector" maxlength="60" value="' + v('sector') + '" placeholder="e.g. Finance">')
        + field('City', '<input name="city" maxlength="80" value="' + v('city') + '" placeholder="e.g. Amsterdam">')
        + field('Closes on', '<input name="closes" type="date" min="' + todayISO() + '" value="' + esc(closesV) + '">')
        + '</div>'
        + '<label class="uc-sec-check"><input type="checkbox" name="remote"' + (j && j.remote ? ' checked' : '') + '> Remote work possible</label>'
        + field('Apply link', '<input name="apply_url" type="url" inputmode="url" maxlength="500" value="' + v('apply_url') + '" placeholder="https://…">', 'Optional. Without a link, members apply by messaging you.')
        + field('Description', '<textarea name="description" rows="5" maxlength="4000">' + v('description') + '</textarea>')
        + '<p class="uc-sec-err" data-err role="alert" hidden></p></form>';
      const close = UCP.dialog({
        title: j ? 'Edit opportunity' : 'Post an opportunity', body,
        actions: [{ label: 'Cancel' }, { label: j ? 'Save changes' : 'Post', primary: true, onClick: (c, d) => submit(c, d, j) }]
      });
      const first = close.el && close.el.querySelector('input[name="title"]'); if (first) first.focus();
    }
    async function submit(close, d, j) {
      const f = d.querySelector('[data-job-form]'), err = d.querySelector('[data-err]');
      const el = f.elements, val = (k) => el[k].value.trim();
      const fail = (msg, k) => { err.hidden = false; err.textContent = msg; if (k) { el[k].setAttribute('aria-invalid', 'true'); el[k].focus(); } };
      Array.from(f.querySelectorAll('[aria-invalid]')).forEach((x) => x.removeAttribute('aria-invalid'));
      if (!val('title')) return fail('Add a title.', 'title');
      if (!val('company')) return fail('Add the company or organisation.', 'company');
      if (!KINDS[val('kind')]) return fail('Choose a kind.', 'kind');
      if (val('apply_url') && !httpsUrl(val('apply_url'))) return fail('The apply link must start with https://', 'apply_url');
      if (val('closes') && val('closes') < todayISO() && !(j && String(j.closes).slice(0, 10) === val('closes'))) return fail('The closing date cannot be in the past.', 'closes');
      const body = { title: val('title'), company: val('company'), kind: val('kind'), sector: val('sector'), city: val('city'),
        remote: !!el.remote.checked, apply_url: val('apply_url'), description: val('description'),
        closes: val('closes') ? val('closes') + ' 23:59:59.000Z' : '' };
      const btn = d.querySelector('button.uc-btn-dark'); btn.disabled = true; err.hidden = true;
      try {
        if (j) { const r = await UCP.api('PATCH', '/api/collections/jobs/records/' + encodeURIComponent(j.id) + '?expand=poster', body); Object.assign(j, r); UCP.toast('Opportunity updated.'); }
        else {
          const r = await UCP.api('POST', '/api/collections/jobs/records?expand=poster', Object.assign({ poster: me().id }, body));
          if (!r.expand) r.expand = { poster: me() };
          jobs.unshift(r); openId = r.id; UCP.toast('Posted. Members can see it now.');
          setOptions(F.city, jobs.map((x) => x.city), 'All cities'); setOptions(F.sector, jobs.map((x) => x.sector), 'All sectors');
        }
        loaded = true; close(); render(); syncHash();
      } catch (e) { btn.disabled = false; fail(e && e.message ? 'Could not save: ' + e.message : 'Could not save right now.'); }
    }

    function del(j) {
      UCP.dialog({
        title: 'Delete this opportunity?',
        body: '<p style="margin:0;">“' + esc(j.title) + '” will be removed for everyone. This cannot be undone.</p>',
        actions: [{ label: 'Cancel' }, { label: 'Delete', primary: true, onClick: async (close, d) => {
          d.querySelector('button.uc-btn-dark').disabled = true;
          try { await UCP.api('DELETE', '/api/collections/jobs/records/' + encodeURIComponent(j.id)); jobs = jobs.filter((x) => x.id !== j.id); saved.delete(j.id); if (openId === j.id) openId = ''; close(); render(); syncHash(); UCP.toast('Deleted.'); }
          catch (e) { close(); UCP.toast('Could not delete it right now.', 'warn'); }
        } }]
      });
    }

    function report(j) {
      const u = me(); if (!u) return signIn();
      const body = '<form class="uc-sec-form" data-rep-form novalidate>'
        + field('Reason', '<select name="reason">' + Object.keys(REASONS).map((k) => '<option value="' + k + '">' + REASONS[k] + '</option>').join('') + '</select>')
        + field('Note (optional)', '<textarea name="note" rows="3" maxlength="500"></textarea>')
        + '<p class="uc-sec-fine">The moderators see your report; the poster does not see who reported. Three reports hide a listing until it is reviewed.</p>'
        + '<p class="uc-sec-err" data-err role="alert" hidden></p></form>';
      UCP.dialog({
        title: 'Report this opportunity', body,
        actions: [{ label: 'Cancel' }, { label: 'Send report', primary: true, onClick: async (close, d) => {
          const f = d.querySelector('[data-rep-form]'); const b = d.querySelector('button.uc-btn-dark'); b.disabled = true;
          try {
            await UCP.api('POST', '/api/collections/reports/records', { reporter: u.id, job: j.id, reason: f.elements.reason.value, note: f.elements.note.value.trim().slice(0, 500) });
            close(); UCP.toast('Thanks. The report was sent to the moderators.');
          } catch (e) { b.disabled = false; const er = d.querySelector('[data-err]'); er.hidden = false; er.textContent = 'Could not send the report right now.'; }
        } }]
      });
    }

    function supporter() {
      const u = me();
      if (u && u.supporter) { UCP.dialog({ title: 'You are a supporter', body: '<p style="margin:0;">Thank you. Your supporter features are active.</p>' }); return; }
      UCP.dialog({
        title: 'Supporter membership',
        body: '<p style="margin:0 0 10px;">Supporter membership is arranged <b>manually</b> for now. There is no payment in the app and nothing is charged here.</p>'
          + '<p style="margin:0 0 10px;">To become a supporter, tell the UniCircle team you are interested (for example at an event or through your alumni office). After a manual payment the team switches on your supporter badge.</p>'
          + '<p class="uc-sec-fine" style="margin:0;">This button does not store anything about you.</p>',
        actions: [{ label: 'Close', primary: true }]
      });
    }

    // ---------------------------------------------------------------- wiring
    page.addEventListener('click', (e) => {
      const t = e.target.closest('button'); if (!t || !page.contains(t)) return;
      if (t.hasAttribute('data-job-post')) return openForm(null);
      if (t.hasAttribute('data-job-signin')) return signIn();
      if (t.hasAttribute('data-job-retry')) return load();
      if (t.hasAttribute('data-supporter-cta')) return supporter();
      if (t.hasAttribute('data-job-clear')) {
        ['q', 'kind', 'city', 'remote', 'sector'].forEach((k) => { F[k].value = ''; });
        setOn(T.saved, false); setOn(T.mine, false); render(); syncHash(); return;
      }
      if (t === T.saved || t === T.mine || t === T.open) {
        if (t !== T.open && !me()) return signIn();
        setOn(t, !on(t)); render(); return;
      }
      const j = jobOf(t); if (!j) return;
      if (t.hasAttribute('data-job-details')) { openId = openId === j.id ? '' : j.id; render(); syncHash(); const b = document.querySelector('#job-' + j.id + ' [data-job-details]'); if (b) b.focus(); }
      else if (t.hasAttribute('data-job-save')) toggleSave(j, t);
      else if (t.hasAttribute('data-job-msg')) messagePoster(j);
      else if (t.hasAttribute('data-job-edit')) openForm(j);
      else if (t.hasAttribute('data-job-del')) del(j);
      else if (t.hasAttribute('data-job-report')) report(j);
    });
    $('[data-job-filters]').addEventListener('submit', (e) => { e.preventDefault(); render(); syncHash(); });
    let qT = 0;
    F.q.addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { render(); syncHash(); }, 200); });
    ['kind', 'city', 'remote', 'sector'].forEach((k) => F[k].addEventListener('change', () => { render(); syncHash(); }));

    const u0 = me();
    if (u0 && u0.supporter) { const st = $('[data-supporter-state]'); if (st) st.textContent = 'You are a supporter. Thank you.'; const b = $('[data-supporter-cta]'); if (b) b.textContent = 'My supporter status'; }
    applyParams();
    load();
  };
})();
