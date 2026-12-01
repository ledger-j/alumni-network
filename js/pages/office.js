/* UniCircle page module: #office, the alumni-office console (M7, Wave F).
   For members whose server-owned flag `office_admin` is true; everyone else sees a short notice and
   nothing is requested. Every action goes through /api/uc/office/* (backend/pb_hooks/uc_office.pb.js),
   which checks the flag again on the server and writes each call to the audit log.
   Sections: weekly numbers · members by programme and year · report queue · post moderation ·
   announcement · CSV export (no emails) · supporter requests (M6, Wave G) · alumni roster import (M7, Wave G:
   coverage and duplicates; the server keeps no e-mail addresses, only a fingerprint). */
(function () {
  'use strict';
  window.UCPages = window.UCPages || {};
  const UCP = () => window.UCP;
  const esc = (s) => UCP().esc(s);
  const O = '/api/uc/office';
  const fmt = (n) => (Number(n) || 0).toLocaleString('en-GB');
  const day = (s) => { const d = new Date(String(s || '').replace(' ', 'T')); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };

  const STATS = [
    ['members_total', 'Members'], ['members_new_7d', 'New this week'], ['members_active_7d', 'Active this week'],
    ['posts_7d', 'Posts this week'], ['comments_7d', 'Comments this week'], ['mentorships_closed_30d', 'Mentorships closed (30 days)'],
    ['reports_open', 'Open reports'], ['jobs_open', 'Open jobs'],
  ];

  window.UCPages['office'] = function (root) {
    const host = root.querySelector('[data-uc-office]');
    if (!host) return;
    const me = UCP().user();
    if (!me || !me.office_admin) {
      host.innerHTML = '<header class="uc-sc-pagehead"><div><div class="uc-eyebrow">Alumni office</div><h1 class="uc-sc-h1">Office console</h1></div></header>'
        + '<div class="uc-card uc-off-card"><p>This page is for the alumni office team. If you work there, ask the UniCircle team to switch it on for your account.</p>'
        + '<p><a class="uc-btn-ghost" href="#feed">Back to the feed</a></p></div>';
      return;
    }

    host.innerHTML = '<header class="uc-sc-pagehead"><div><div class="uc-eyebrow">Alumni office</div><h1 class="uc-sc-h1">Your network this week</h1></div>'
      + '<button type="button" class="uc-btn-ghost" data-off-csv>Export members (CSV)</button></header>'
      + '<p class="uc-feed-sr" aria-live="polite" data-off-status></p>'
      + '<section class="uc-off-sec" aria-labelledby="off-h-stats"><h2 id="off-h-stats" class="uc-off-h2">Weekly numbers</h2>'
      + '<div class="uc-off-stats" data-off-stats aria-busy="true"></div><p class="uc-off-fine" data-off-gen></p></section>'
      + '<section class="uc-off-sec" aria-labelledby="off-h-rep"><h2 id="off-h-rep" class="uc-off-h2">Report queue</h2>'
      + '<ul class="uc-off-list" data-off-reports aria-busy="true"></ul></section>'
      + '<section class="uc-off-sec" aria-labelledby="off-h-sup"><h2 id="off-h-sup" class="uc-off-h2">Supporter requests</h2>'
      + '<p class="uc-off-fine">Supporters see classmates by name on events and supporters-only profiles. Payment is by your invoice, outside the app; grant here once it is settled.</p>'
      + '<ul class="uc-off-list" data-off-supreq aria-busy="true"></ul>'
      + '<h3 class="uc-off-h3">Current supporters</h3><ul class="uc-off-list uc-off-compact" data-off-supporters aria-busy="true"></ul></section>'
      + '<section class="uc-off-sec" aria-labelledby="off-h-coh"><h2 id="off-h-coh" class="uc-off-h2">Members by programme and year</h2>'
      + '<div class="uc-off-two"><div class="uc-off-tablewrap" data-off-cohort aria-busy="true"></div><div data-off-active></div></div></section>'
      + '<section class="uc-off-sec" aria-labelledby="off-h-ros"><h2 id="off-h-ros" class="uc-off-h2">Alumni roster</h2>'
      + '<p class="uc-off-fine">Import your list of graduates to see who is already a member and find duplicates. Columns: name, email, programme, grad_year, city (comma or semicolon). E-mail addresses are <b>not stored</b>: only a fingerprint to match members and spot duplicates, plus the domain.</p>'
      + '<div class="uc-off-stats uc-off-stats-sm" data-off-rsum aria-busy="true"></div>'
      + '<form class="uc-off-import" data-off-import><label>CSV file<input type="file" name="file" accept=".csv,text/csv,text/plain"></label>'
      + '<label>…or paste rows<textarea name="paste" rows="4" placeholder="name,email,programme,grad_year,city"></textarea></label>'
      + '<label>Batch name (optional)<input name="batch" maxlength="60" placeholder="e.g. SBE 2015-2020"></label>'
      + '<button type="submit" class="uc-btn-dark">Import</button><p class="uc-off-fine" aria-live="polite" data-off-imsg></p></form>'
      + '<form class="uc-off-search" data-off-rsearch role="search"><label class="uc-feed-sr" for="off-rq">Search the roster</label>'
      + '<input id="off-rq" name="q" type="search" maxlength="100" placeholder="Name, programme or city…">'
      + '<select name="status" aria-label="Show"><option value="">Everyone</option><option value="new">Not a member yet</option><option value="member">Members</option><option value="possible">Possible match</option></select>'
      + '<button type="submit" class="uc-btn-ghost">Search</button></form><div class="uc-off-tablewrap" data-off-roster></div></section>'
      + '<section class="uc-off-sec" aria-labelledby="off-h-mod"><h2 id="off-h-mod" class="uc-off-h2">Posts</h2>'
      + '<form class="uc-off-search" data-off-psearch role="search"><label class="uc-feed-sr" for="off-q">Search posts</label>'
      + '<input id="off-q" name="q" type="search" maxlength="100" placeholder="Text in a post…">'
      + '<select name="hidden" aria-label="Show"><option value="">All posts</option><option value="true">Hidden only</option><option value="false">Visible only</option></select>'
      + '<button type="submit" class="uc-btn-ghost">Search</button></form><ul class="uc-off-list" data-off-posts></ul></section>'
      + '<section class="uc-off-sec" aria-labelledby="off-h-ann"><h2 id="off-h-ann" class="uc-off-h2">Announcement to all members</h2>'
      + '<form class="uc-off-ann" data-off-ann><label>Title<input name="title" required maxlength="160"></label>'
      + '<label>Text<textarea name="text" required maxlength="5000" rows="4"></textarea></label>'
      + '<p class="uc-off-fine">Posted in the feed under your name, marked as an announcement.</p>'
      + '<button type="submit" class="uc-btn-dark">Publish</button></form></section>';

    const $ = (s) => host.querySelector(s);
    const status = $('[data-off-status]');
    const say = (t) => { status.textContent = t; };
    const fail = (box, what) => { box.innerHTML = '<p class="uc-off-fine">Could not load ' + esc(what) + '. <button type="button" class="uc-btn-ghost" data-off-retry>Try again</button></p>'; box.setAttribute('aria-busy', 'false'); };

    async function loadStats() {
      const box = $('[data-off-stats]');
      try {
        const s = await UCP().api('GET', O + '/stats');
        box.innerHTML = STATS.map(([k, l]) => '<div class="uc-off-stat' + (k === 'reports_open' && s[k] ? ' is-alert' : '') + '"><b>' + fmt(s[k]) + '</b><span>' + esc(l) + '</span></div>').join('');
        $('[data-off-gen]').textContent = 'Updated ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '. Active = posted, commented, liked or sent a message.';
        box.setAttribute('aria-busy', 'false');
      } catch (e) { fail(box, 'the numbers'); }
    }

    async function loadCohort() {
      const box = $('[data-off-cohort]'), act = $('[data-off-active]');
      try {
        const b = await UCP().api('GET', O + '/breakdown');
        const rows = (b.by_programme_year || []).filter((r) => r.programme || r.grad_year);
        const none = (b.by_programme_year || []).filter((r) => !r.programme && !r.grad_year).reduce((n, r) => n + r.members, 0);
        box.innerHTML = rows.length
          ? '<table class="uc-off-table"><caption class="uc-feed-sr">Members by programme and graduation year</caption><thead><tr><th scope="col">Programme</th><th scope="col">Year</th><th scope="col">Members</th></tr></thead><tbody>'
            + rows.map((r) => '<tr><td>' + esc(r.programme || '(not set)') + '</td><td>' + (r.grad_year || '–') + '</td><td>' + fmt(r.members) + '</td></tr>').join('') + '</tbody></table>'
          : '<p class="uc-off-fine">No member has added a programme or year yet.</p>';
        if (none) box.insertAdjacentHTML('beforeend', '<p class="uc-off-fine">' + fmt(none) + (none === 1 ? ' member has' : ' members have') + ' not added a programme or year yet.</p>');
        const a = b.active_30d_by_programme || [];
        act.innerHTML = '<h3 class="uc-off-h3">Active in the last 30 days</h3>' + (a.length
          ? '<ul class="uc-off-bars">' + a.map((r) => '<li><span>' + esc(r.programme || '(not set)') + '</span><b>' + fmt(r.active) + '</b></li>').join('') + '</ul>'
          : '<p class="uc-off-fine">No activity yet.</p>');
        box.setAttribute('aria-busy', 'false');
      } catch (e) { fail(box, 'the breakdown'); }
    }

    function reportRow(r) {
      return '<li class="uc-off-item" data-off-report="' + esc(r.id) + '">'
        + '<div class="uc-off-meta"><span class="uc-off-tag">' + esc(r.item_type) + '</span> reported by ' + esc(r.reporter_name || 'a member')
        + ' · ' + esc(r.reason || 'no reason') + ' · ' + esc(day(r.created)) + (r.item_hidden ? ' · <b>hidden now</b>' : '') + '</div>'
        + '<blockquote class="uc-off-quote">' + esc(r.item_preview || '(item no longer exists)') + '</blockquote>'
        + (r.note ? '<p class="uc-off-fine">Note: ' + esc(r.note) + '</p>' : '')
        + '<form class="uc-off-resolve" data-off-resolve><label class="uc-feed-sr" for="res-' + esc(r.id) + '">Reason for your decision</label>'
        + '<input id="res-' + esc(r.id) + '" name="resolution" required maxlength="300" placeholder="Reason (kept with the report)">'
        + '<button type="submit" class="uc-btn-dark" name="status" value="actioned">Hide the item</button>'
        + '<button type="submit" class="uc-btn-ghost" name="status" value="dismissed">Dismiss</button></form></li>';
    }
    async function loadReports() {
      const box = $('[data-off-reports]');
      try {
        const r = await UCP().api('GET', O + '/reports?perPage=50');
        const items = r.items || [];
        box.innerHTML = items.length ? items.map(reportRow).join('') : '<li class="uc-off-fine">No open reports. Nice.</li>';
        if (r.totalItems > items.length) box.insertAdjacentHTML('beforeend', '<li class="uc-off-fine">' + fmt(r.totalItems - items.length) + ' more after these.</li>');
        box.setAttribute('aria-busy', 'false');
      } catch (e) { fail(box, 'the reports'); }
    }

    function postRow(p) {
      return '<li class="uc-off-item" data-off-post="' + esc(p.id) + '"><div class="uc-off-meta">' + esc(p.author_name || 'A member') + ' · ' + esc(day(p.created))
        + (p.kind && p.kind !== 'post' ? ' · ' + esc(p.kind) : '') + ' · ' + fmt(p.likes) + ' likes · ' + fmt(p.comments_count) + ' comments'
        + (p.hidden ? ' · <b>hidden</b>' : '') + '</div>'
        + '<p class="uc-off-quote">' + esc((p.title ? p.title + ': ' : '') + p.text) + '</p>'
        + '<button type="button" class="uc-btn-ghost" data-off-toggle="' + (p.hidden ? 'unhide' : 'hide') + '">' + (p.hidden ? 'Show again' : 'Hide') + '</button></li>';
    }
    async function searchPosts(q, hidden) {
      const box = $('[data-off-posts]');
      box.setAttribute('aria-busy', 'true');
      try {
        const r = await UCP().api('GET', O + '/posts?perPage=30&q=' + encodeURIComponent(q || '') + '&hidden=' + encodeURIComponent(hidden || ''));
        box.innerHTML = (r.items || []).length ? r.items.map(postRow).join('') : '<li class="uc-off-fine">No posts found.</li>';
      } catch (e) { box.innerHTML = '<li class="uc-off-fine">Search failed. Try again.</li>'; }
      box.setAttribute('aria-busy', 'false');
    }

    // ---- supporters (M6)
    function reqRow(r) {
      return '<li class="uc-off-item" data-off-req="' + esc(r.id) + '"><div class="uc-off-meta"><b>' + esc(r.name || 'A member') + '</b>'
        + (r.programme ? ' · ' + esc(r.programme) : '') + (r.grad_year ? ' ' + esc(r.grad_year) : '') + ' · asked ' + esc(day(r.created)) + '</div>'
        + (r.message ? '<blockquote class="uc-off-quote">' + esc(r.message) + '</blockquote>' : '')
        + '<form class="uc-off-resolve" data-off-decide><label class="uc-feed-sr" for="dec-' + esc(r.id) + '">Note or reason</label>'
        + '<input id="dec-' + esc(r.id) + '" name="resolution" maxlength="300" placeholder="Note (needed to decline)">'
        + '<button type="submit" class="uc-btn-dark" name="decision" value="grant">Make supporter</button>'
        + '<button type="submit" class="uc-btn-ghost" name="decision" value="decline">Decline</button></form></li>';
    }
    async function loadSupporters() {
      const box = $('[data-off-supreq]'), cur = $('[data-off-supporters]');
      try {
        const r = await UCP().api('GET', O + '/supporter-requests?perPage=50');
        box.innerHTML = (r.items || []).length ? r.items.map(reqRow).join('') : '<li class="uc-off-fine">No open requests.</li>';
        box.setAttribute('aria-busy', 'false');
      } catch (e) { fail(box, 'the requests'); }
      try {
        const s = await UCP().api('GET', O + '/supporters?perPage=50');
        cur.innerHTML = (s.items || []).length
          ? s.items.map((m) => '<li class="uc-off-item" data-off-sup="' + esc(m.id) + '"><span>' + esc(m.name || 'A member') + (m.programme ? ' · ' + esc(m.programme) : '') + '</span>'
            + '<button type="button" class="uc-btn-ghost" data-off-revoke>End support</button></li>').join('')
            + (s.totalItems > s.items.length ? '<li class="uc-off-fine">' + fmt(s.totalItems - s.items.length) + ' more.</li>' : '')
          : '<li class="uc-off-fine">No supporters yet.</li>';
        cur.setAttribute('aria-busy', 'false');
      } catch (e) { fail(cur, 'the supporters'); }
    }

    // ---- alumni roster (M7)
    const RSTATUS = { new: 'Not a member yet', member: 'Member', possible: 'Possible match' };
    async function loadRosterSummary() {
      const box = $('[data-off-rsum]');
      try {
        const s = await UCP().api('GET', O + '/roster/summary');
        box.innerHTML = [[s.total, 'On your roster'], [s.member, 'Already members'], [s.possible, 'Possible matches'], [s.new, 'Not members yet']]
          .map(([n, l]) => '<div class="uc-off-stat"><b>' + fmt(n) + '</b><span>' + esc(l) + '</span></div>').join('')
          + '<div class="uc-off-stat"><b>' + esc(String(s.coverage_pct || 0)) + '%</b><span>Coverage</span></div>';
        box.setAttribute('aria-busy', 'false');
      } catch (e) { fail(box, 'the roster numbers'); }
    }
    async function searchRoster(q, st) {
      const box = $('[data-off-roster]');
      box.setAttribute('aria-busy', 'true');
      try {
        const r = await UCP().api('GET', O + '/roster?perPage=50&q=' + encodeURIComponent(q || '') + '&status=' + encodeURIComponent(st || ''));
        const items = r.items || [];
        box.innerHTML = items.length
          ? '<table class="uc-off-table"><caption class="uc-feed-sr">Alumni roster</caption><thead><tr><th scope="col">Name</th><th scope="col">Programme</th><th scope="col">Year</th><th scope="col">City</th><th scope="col">Status</th><th scope="col"><span class="uc-feed-sr">Actions</span></th></tr></thead><tbody>'
            + items.map((x) => '<tr data-off-ros="' + esc(x.id) + '"><td>' + esc(x.name) + (x.email_domain ? '<br><span class="uc-off-fine">@' + esc(x.email_domain) + '</span>' : '') + '</td><td>' + esc(x.programme || '–') + '</td><td>' + (x.grad_year || '–')
              + '</td><td>' + esc(x.city || '–') + '</td><td><span class="uc-off-tag" data-s="' + esc(x.status) + '">' + esc(RSTATUS[x.status] || x.status) + '</span>'
              + (x.member_name ? '<br><span class="uc-off-fine">' + (x.status === 'possible' ? 'maybe ' : '') + esc(x.member_name) + '</span>' : '')
              + '</td><td><button type="button" class="uc-btn-ghost" data-off-rremove aria-label="Remove ' + esc(x.name) + ' from the roster">Remove</button></td></tr>').join('')
            + '</tbody></table>' + (r.totalItems > items.length ? '<p class="uc-off-fine">Showing ' + fmt(items.length) + ' of ' + fmt(r.totalItems) + '. Search to narrow it down.</p>' : '')
          : '<p class="uc-off-fine">' + (q || st ? 'Nobody found.' : 'The roster is empty. Import a list above.') + '</p>';
      } catch (e) { box.innerHTML = '<p class="uc-off-fine">Could not load the roster. Try again.</p>'; }
      box.setAttribute('aria-busy', 'false');
    }
    // CSV with quotes ("a, b"), comma or semicolon, header row required. Returns [{name,email,programme,grad_year,city}].
    function parseCsv(text) {
      text = String(text || '').replace(/^\uFEFF/, '');
      const first = text.split(/\r?\n/, 1)[0] || '';
      const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
      const rows = []; let row = [], cell = '', q = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
        if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; }
        else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
        else cell += c;
      }
      if (cell || row.length) { row.push(cell); rows.push(row); }
      const clean = rows.filter((r) => r.some((x) => x.trim()));
      if (!clean.length) return [];
      const ALIAS = { name: 'name', 'full name': 'name', email: 'email', 'e-mail': 'email', programme: 'programme', program: 'programme', grad_year: 'grad_year', year: 'grad_year', 'graduation year': 'grad_year', city: 'city' };
      const head = clean[0].map((h) => ALIAS[h.trim().toLowerCase()] || '');
      if (head.indexOf('name') < 0) throw new Error('The first row must name the columns, with at least "name".');
      return clean.slice(1).map((r) => { const o = {}; head.forEach((k, j) => { if (k) o[k] = (r[j] || '').trim(); }); return o; });
    }
    async function runImport(f) {
      const msg = $('[data-off-imsg]'), btn = f.querySelector('button[type=submit]');
      let text = f.paste.value;
      if (f.file.files && f.file.files[0]) {
        if (f.file.files[0].size > 5e6) { msg.textContent = 'That file is over 5 MB. Split it first.'; return; }
        text = await f.file.files[0].text();
      }
      let rows;
      try { rows = parseCsv(text); } catch (e) { msg.textContent = e.message; return; }
      if (!rows.length) { msg.textContent = 'No rows found. Add a header row and at least one graduate.'; return; }
      btn.disabled = true;
      const tot = { added: 0, members: 0, possible: 0, duplicates: 0, invalid: 0 }, errs = [];
      try {
        for (let i = 0; i < rows.length; i += 500) {
          msg.textContent = 'Importing ' + fmt(Math.min(i + 500, rows.length)) + ' of ' + fmt(rows.length) + '…';
          const r = await UCP().api('POST', O + '/roster/import', { rows: rows.slice(i, i + 500), batch: f.batch.value.trim() });
          Object.keys(tot).forEach((k) => { tot[k] += r[k] || 0; });
          (r.errors || []).forEach((x) => { if (errs.length < 10) errs.push('line ' + (i + x.row + 1) + ': ' + x.message); });
        }
        msg.textContent = 'Done: ' + fmt(tot.added) + ' added (' + fmt(tot.members) + ' already members, ' + fmt(tot.possible) + ' possible matches), '
          + fmt(tot.duplicates) + ' duplicates skipped, ' + fmt(tot.invalid) + ' rows not usable' + (errs.length ? ' (' + errs.join('; ') + ')' : '') + '.';
        f.paste.value = ''; f.file.value = '';
      } catch (e) { msg.textContent = 'The import stopped: ' + (e && e.message ? e.message : 'try again') + '. Rows already sent are kept.'; }
      btn.disabled = false;
      loadRosterSummary(); searchRoster('', '');
    }

    async function exportCsv(btn) {
      btn.disabled = true; say('Preparing the export…');
      try {
        const tok = window.UC && window.UC.state && window.UC.state.token;
        const res = await fetch(window.UC.API + O + '/members.csv', { headers: tok ? { Authorization: tok } : {} });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const blob = await res.blob();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'unicircle-members-' + new Date().toISOString().slice(0, 10) + '.csv';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        say('Export downloaded (no email addresses in it).');
      } catch (e) { UCP().toast('The export failed. Try again.', 'warn'); say(''); }
      btn.disabled = false;
    }

    host.addEventListener('submit', async (ev) => {
      const f = ev.target;
      if (f.matches('[data-off-psearch]')) { ev.preventDefault(); searchPosts(f.q.value.trim(), f.hidden.value); return; }
      if (f.matches('[data-off-rsearch]')) { ev.preventDefault(); searchRoster(f.q.value.trim(), f.status.value); return; }
      if (f.matches('[data-off-import]')) { ev.preventDefault(); runImport(f); return; }
      if (f.matches('[data-off-decide]')) {
        ev.preventDefault();
        const li = f.closest('[data-off-req]'); const id = li && li.getAttribute('data-off-req');
        const decision = (ev.submitter && ev.submitter.value) || 'grant';
        const resolution = f.resolution.value.trim();
        if (decision === 'decline' && !resolution) { f.resolution.focus(); UCP().toast('Add a short reason to decline.', 'warn'); return; }
        f.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        try {
          await UCP().api('POST', O + '/supporter-requests/' + encodeURIComponent(id) + '/decide', { decision, resolution });
          UCP().toast(decision === 'grant' ? 'Supporter added. They got a notification.' : 'Request declined.');
        } catch (e) { UCP().toast('Could not save that. It may already be decided.', 'warn'); }
        loadSupporters();
        return;
      }
      if (f.matches('[data-off-resolve]')) {
        ev.preventDefault();
        const li = f.closest('[data-off-report]'); const id = li && li.getAttribute('data-off-report');
        const st = (ev.submitter && ev.submitter.value) || 'dismissed';
        const resolution = f.resolution.value.trim();
        if (!resolution) { f.resolution.focus(); return; }
        f.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        try {
          await UCP().api('POST', O + '/reports/' + encodeURIComponent(id) + '/resolve', { status: st, resolution });
          li.remove(); UCP().toast(st === 'actioned' ? 'Item hidden, report closed.' : 'Report dismissed.');
          loadStats();
          if (!$('[data-off-reports]').children.length) loadReports();
        } catch (e) { UCP().toast('Could not save that. It may already be resolved.', 'warn'); loadReports(); }
        return;
      }
      if (f.matches('[data-off-ann]')) {
        ev.preventDefault();
        const title = f.title.value.trim(), text = f.text.value.trim();
        if (!title || !text) return;
        const btn = f.querySelector('button'); btn.disabled = true;
        try {
          await UCP().api('POST', O + '/announcements', { title, text });
          f.reset(); UCP().toast('Announcement published in the feed.');
        } catch (e) { UCP().toast('Could not publish. Try again.', 'warn'); }
        btn.disabled = false;
      }
    });

    host.addEventListener('click', async (ev) => {
      const t = ev.target.closest('button'); if (!t) return;
      if (t.hasAttribute('data-off-csv')) { exportCsv(t); return; }
      if (t.hasAttribute('data-off-retry')) { loadStats(); loadReports(); loadCohort(); loadSupporters(); loadRosterSummary(); return; }
      if (t.hasAttribute('data-off-revoke')) {
        const li = t.closest('[data-off-sup]'); const id = li.getAttribute('data-off-sup');
        if (!window.confirm('End supporter status for ' + li.querySelector('span').textContent + '?')) return;
        t.disabled = true;
        try { await UCP().api('POST', O + '/members/' + encodeURIComponent(id) + '/supporter', { supporter: false }); UCP().toast('Supporter status ended.'); loadSupporters(); }
        catch (e) { t.disabled = false; UCP().toast('Could not change it.', 'warn'); }
        return;
      }
      if (t.hasAttribute('data-off-rremove')) {
        const tr = t.closest('[data-off-ros]'); const id = tr.getAttribute('data-off-ros');
        t.disabled = true;
        try { await UCP().api('POST', O + '/roster/' + encodeURIComponent(id) + '/remove', {}); tr.remove(); loadRosterSummary(); UCP().toast('Removed from the roster.'); }
        catch (e) { t.disabled = false; UCP().toast('Could not remove it.', 'warn'); }
        return;
      }
      const act = t.getAttribute('data-off-toggle');
      if (act) {
        const li = t.closest('[data-off-post]'); const id = li.getAttribute('data-off-post');
        t.disabled = true;
        try {
          const p = await UCP().api('POST', O + '/posts/' + encodeURIComponent(id) + '/' + act, { note: 'office console' });
          li.outerHTML = postRow(p);
          UCP().toast(act === 'hide' ? 'Post hidden from members.' : 'Post visible again.');
        } catch (e) { t.disabled = false; UCP().toast('Could not change the post.', 'warn'); }
      }
    });

    loadStats(); loadReports(); loadCohort(); searchPosts('', ''); loadSupporters(); loadRosterSummary(); searchRoster('', '');
  };
})();
