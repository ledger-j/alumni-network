/* UniCircle: page module profile-supporter ("Supporter" card on your own profile, M6 Wave G).
   Called by profile.js: window.UCPages.profileSupporter(root). Renders into [data-uc-slot="supporter"].
   Supporter = the server-owned flag users.supporter, set only by the alumni office (console #office).
   A member asks with a short note (collection supporter_requests; one open request at a time, enforced
   by backend/pb_hooks/uc_supporter.pb.js). Payment is manual: the office sends an invoice. No payment in the app.
   Shown only on your own profile; nothing for other members' profiles. */
(function () {
  'use strict';
  window.UCPages = window.UCPages || {};
  const RQ = '/api/collections/supporter_requests/records';

  const PERKS = '<ul class="uc-sup-perks">'
    + '<li>See classmates <b>by name</b> on events (same programme and year, or your tutorial group).</li>'
    + '<li>Read the extended profiles members share with supporters only.</li>'
    + '<li>Keep UniCircle independent: it is funded by alumni, not by ads or selling data.</li></ul>';

  function day(s) {
    const d = new Date(String(s || '').replace(' ', 'T'));
    return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  window.UCPages.profileSupporter = async function (root) {
    const UCP = window.UCP;
    const slot = root && root.querySelector('[data-uc-slot="supporter"]');
    if (!slot || !UCP) return;
    const me = UCP.user();
    const qid = UCP.params ? UCP.params().get('id') : null;
    if (!me || (qid && qid !== me.id)) { slot.innerHTML = ''; return; }
    const esc = UCP.esc;

    slot.innerHTML = '<div class="uc-card uc-sup" aria-labelledby="uc-sup-title"><div class="uc-sup-top"><h2 class="uc-h2" id="uc-sup-title">Supporter</h2>'
      + '<span class="uc-sup-badge" data-sup-badge hidden>Supporter</span></div><div data-sup-body><p class="uc-pf-fine">Loading…</p></div></div>';
    const body = slot.querySelector('[data-sup-body]'), badge = slot.querySelector('[data-sup-badge]');

    async function render() {
      let supporter = !!me.supporter, last = null;
      try {
        const rec = await UCP.api('GET', '/api/collections/users/records/' + encodeURIComponent(me.id));
        if (rec) { supporter = !!rec.supporter; me.supporter = supporter; }   // server-owned: re-read, never trust the cache
      } catch (e) { /* keep cached */ }
      try {
        const r = await UCP.api('GET', RQ + '?sort=-created&perPage=1');
        last = r && r.items && r.items[0] ? r.items[0] : null;
      } catch (e) { last = null; }
      badge.hidden = !supporter;

      if (supporter) {
        body.innerHTML = '<p>Thank you for supporting UniCircle. You have:</p>' + PERKS
          + '<p class="uc-pf-fine">Questions about your support or the invoice? Ask your alumni office.</p>';
        return;
      }
      let state = '';
      if (last && last.status === 'open') {
        state = '<p class="uc-sup-state" role="status">Your request from ' + esc(day(last.created)) + ' is with the alumni office. They will send you an invoice and switch it on.</p>';
      } else if (last && last.status === 'declined') {
        state = '<p class="uc-sup-state">The alumni office answered your last request' + (last.resolution ? ': “' + esc(last.resolution) + '”' : '.') + ' You can ask again.</p>';
      }
      const open = last && last.status === 'open';
      body.innerHTML = '<p>Supporters help keep the circle running and get a little more out of it:</p>' + PERKS + state
        + (open ? '' : '<form class="uc-sup-form" data-sup-form novalidate><label for="uc-sup-msg">A note for the alumni office (optional)</label>'
          + '<textarea id="uc-sup-msg" name="message" rows="2" maxlength="500" placeholder="e.g. Please invoice my company, ref. 1234"></textarea>'
          + '<div class="uc-sup-actions"><button type="submit" class="uc-pill-ink">Ask to become a supporter</button>'
          + '<span class="uc-pf-fine">No payment here: the alumni office sends you an invoice.</span></div></form>');
    }

    slot.addEventListener('submit', async (ev) => {
      const f = ev.target.closest('[data-sup-form]'); if (!f) return;
      ev.preventDefault();
      const btn = f.querySelector('button'); btn.disabled = true;
      try {
        await UCP.api('POST', RQ, { user: me.id, message: f.message.value.trim() });
        UCP.toast('Request sent to the alumni office.');
      } catch (e) {
        UCP.toast((e && e.message) || 'Could not send it. Try again.', 'warn');
        btn.disabled = false;
      }
      render();
    });

    render();
  };
})();
