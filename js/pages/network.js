/* UniCircle page module: #network (see js/pages/_shared.js for the contract).

   Directory of real members (`users`, members only) with cohort filters: programme,
   graduation year, tutorial group (the oldest promise), city, role, mentor/tutor, free text.
   Follow / unfollow via `follows`; tabs Directory · Followers · Following.
   SAMPLE profiles (fictional, read from components/network.html) appear ONLY when the
   API is offline, the viewer is signed out, or no other member exists; they are labelled.
   Contact doors (contact_mode) are shown as text; the chat module enforces them.
   Hash params: q, programme, year, group, city, role, help (mentor|tutor), tab, mine=1  */
(function () {
  'use strict';
  window.UCPages = window.UCPages || {};

  const HUES = [275, 185, 235, 25, 45, 305, 145];
  const FIELDS = 'id,collectionId,name,headline,location,degree,mentor,mentor_offer,tutor,tutor_subjects,role,'
    + 'programme,grad_year,tutorial_group,avatar,cover,contact_mode,min_points,supporter';
  const ROLE_LABEL = { alumnus: 'Alumnus', student: 'Student', staff: 'Staff' };

  const esc = (s) => window.UCP.esc(s);
  const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();
  const cityOf = (loc) => String(loc || '').split(/[,/·|(]/)[0].trim();
  const initials = (n) => String(n || '?').trim().split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase();
  const hueOf = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; };
  const validId = (id) => /^[a-z0-9]{1,32}$/i.test(String(id || ''));

  function contactOf(u) {
    const m = String(u.contact_mode || '');
    if (m === 'points') return 'Asks for ' + Math.max(0, Math.min(10000, Math.round(Number(u.min_points) || 0))) + ' points';
    if (m === 'request') return 'Request first';
    if (m === 'closed') return 'Not accepting messages';
    return '';
  }

  function personFromUser(u) {
    const name = String(u.name || '').trim() || 'UniCircle member';
    const UC = window.UC || {};
    return {
      id: u.id, sample: false, name,
      headline: u.headline || '', location: u.location || '', city: cityOf(u.location),
      programme: String(u.programme || '').trim(), year: Number(u.grad_year) || 0,
      group: String(u.tutorial_group || '').trim(), role: String(u.role || '').toLowerCase(),
      mentor: !!u.mentor, tutor: !!u.tutor, offer: u.mentor_offer || '', subjects: u.tutor_subjects || '',
      degree: u.degree || '', contact: contactOf(u), closed: u.contact_mode === 'closed',
      avatar: u.avatar && u.collectionId && UC.avatarUrl ? UC.avatarUrl(u, 100) : '',
      hue: hueOf(name)
    };
  }
  function personFromSample(el) {
    const d = el.dataset;
    return {
      id: d.id, sample: true, name: d.name || 'Sample person', headline: d.headline || '',
      location: d.location || '', city: cityOf(d.location), programme: d.programme || '',
      year: Number(d.year) || 0, group: d.group || '', role: d.role || 'alumnus',
      mentor: d.mentor === '1', tutor: d.tutor === '1', offer: d.offer || '', subjects: '', degree: '',
      contact: '', closed: false, avatar: '', hue: Number(d.hue) || hueOf(d.name)
    };
  }

  window.UCPages['network'] = function (root) {
    const UCP = window.UCP;
    const $ = (s) => root.querySelector(s);
    const grid = $('[data-net-grid]');
    if (!grid) return;
    const band = $('[data-net-band]');
    if (band && window.UCConstellation) window.UCConstellation.mount(band, { count: 60 });

    const F = {
      q: $('[data-net-q]'), programme: $('[data-net-f="programme"]'), year: $('[data-net-f="year"]'),
      group: $('[data-net-f="group"]'), city: $('[data-net-f="city"]'), role: $('[data-net-f="role"]'),
      help: $('[data-net-f="help"]')
    };
    const mineBtn = $('[data-net-mine]');
    const mineHint = $('[data-net-mine-hint]');
    const countEl = $('[data-net-count]');
    const noticeEl = $('[data-net-notice]');
    const emptyEl = $('[data-net-empty]');
    const emptyT = $('[data-net-empty-t]');
    const sampleHead = $('[data-net-sample-head]');
    const tabs = Array.from(root.querySelectorAll('[data-net-tab]'));
    const filtersBox = $('[data-net-filterbox]');

    const srcBox = $('[data-net-samples]');
    const samples = srcBox ? Array.from(srcBox.querySelectorAll('[data-sample]')).map(personFromSample) : [];
    if (srcBox) srcBox.remove();

    const meRec = () => UCP.user();
    let members = [];            // real people (not me)
    let useSamples = true;       // only while offline / signed out / no other member
    let following = new Map();   // userId -> follows row id
    let followers = new Set();   // userIds who follow me
    let followsLoaded = false;
    let tab = 'all';
    let busy = new Set();

    const pool = () => (useSamples ? samples : members);
    const byId = (id) => members.concat(samples).find((p) => p.id === id);
    const myGroup = () => String((meRec() && meRec().tutorial_group) || '').trim();

    function notice(msg) { noticeEl.hidden = !msg; noticeEl.textContent = msg || ''; }

    function setOptions(el, values, allLabel, fmt) {
      const keep = el.value;
      const vals = Array.from(new Set(values.filter(Boolean).map(String)));
      if (keep && !vals.includes(keep)) vals.push(keep);
      vals.sort((a, b) => (/^\d+$/.test(a) && /^\d+$/.test(b) ? Number(b) - Number(a) : a.localeCompare(b)));
      el.innerHTML = '<option value="">' + esc(allLabel) + '</option>'
        + vals.map((v) => '<option value="' + esc(v) + '">' + esc(fmt ? fmt(v) : v) + '</option>').join('');
      el.value = keep;
    }
    function fillOptions() {
      const p = pool();
      setOptions(F.programme, p.map((x) => x.programme), 'All programmes');
      setOptions(F.year, p.map((x) => x.year ? String(x.year) : ''), 'All years', (v) => 'Class of ' + v);
      setOptions(F.group, p.map((x) => x.group).concat(myGroup()), 'All tutorial groups');
      setOptions(F.city, p.map((x) => x.city), 'All cities');
    }

    function matches(p) {
      if (tab === 'following' && !following.has(p.id)) return false;
      if (tab === 'followers' && !followers.has(p.id)) return false;
      if (F.programme.value && norm(p.programme) !== norm(F.programme.value)) return false;
      if (F.year.value && String(p.year) !== F.year.value) return false;
      if (F.group.value && norm(p.group) !== norm(F.group.value)) return false;
      if (F.city.value && norm(p.city) !== norm(F.city.value)) return false;
      if (F.role.value && p.role !== F.role.value) return false;
      if (F.help.value === 'mentor' && !p.mentor) return false;
      if (F.help.value === 'tutor' && !p.tutor) return false;
      const words = norm(F.q.value).split(/\s+/).filter(Boolean);
      if (words.length) {
        const hay = norm([p.name, p.headline, p.programme, p.location, p.offer, p.subjects, p.group, p.year || '', p.degree].join(' '));
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    }
    const filtersActive = () => !!(F.q.value.trim() || F.programme.value || F.year.value || F.group.value || F.city.value || F.role.value || F.help.value);

    function chip(text, cls) { return '<span class="uc-sec-chip' + (cls ? ' ' + cls : '') + '">' + text + '</span>'; }

    function cardHtml(p) {
      const av = p.avatar
        ? '<img class="uc-net-av" src="' + esc(p.avatar) + '" alt="" loading="lazy">'
        : '<div class="uc-avatar-initials uc-net-av" aria-hidden="true" style="background:oklch(0.9 0.06 ' + p.hue + ');">' + esc(initials(p.name)) + '</div>';
      const same = !p.sample && p.group && norm(p.group) === norm(myGroup());
      const cohort = [];
      if (p.programme) cohort.push(chip(esc(p.programme)));
      if (p.year) cohort.push(chip('Class of ' + esc(p.year)));
      if (p.group) cohort.push(chip('Tutorial ' + esc(p.group), same ? 'is-same' : ''));
      if (ROLE_LABEL[p.role]) cohort.push(chip(ROLE_LABEL[p.role]));
      if (p.mentor) cohort.push(chip('Mentor', 'is-offer'));
      if (p.tutor) cohort.push(chip('Tutor' + (p.subjects ? ': ' + esc(p.subjects) : ''), 'is-offer'));
      const isF = following.has(p.id);
      const followsMe = followers.has(p.id);
      const nameEl = p.sample
        ? '<button type="button" class="uc-net-name" data-act="view">' + esc(p.name) + '</button>'
        : '<a class="uc-net-name" href="#profile?id=' + encodeURIComponent(p.id) + '">' + esc(p.name) + '</a>';
      return '<article class="uc-card uc-net-card" data-id="' + esc(p.id) + '"' + (p.sample ? ' data-sample="1"' : '') + '>'
        + (p.sample ? '<span class="uc-net-badge" title="Fictional sample profile, not a member">Sample</span>' : '')
        + '<div class="uc-net-top">' + av + '<div style="min-width:0;">' + nameEl
        + '<span class="uc-net-sub">' + (p.city ? esc(p.city) : 'City not set') + (followsMe ? ' · follows you' : '') + '</span></div></div>'
        + '<p class="uc-net-headline">' + (p.headline ? esc(p.headline) : '<span style="color:var(--uc-muted);">No headline yet</span>') + '</p>'
        + '<div class="uc-sec-chips">' + (cohort.join('') || chip('Cohort not set', 'is-muted')) + '</div>'
        + '<div class="uc-net-actions">'
        + '<button type="button" class="' + (isF ? 'uc-pill-ghost' : 'uc-pill-ink') + '" data-act="follow" aria-pressed="' + isF + '">' + (isF ? 'Following' : 'Follow') + '</button>'
        + '<button type="button" class="uc-pill-ghost" data-act="message" aria-label="Message ' + esc(p.name) + '"' + (p.closed ? ' disabled title="Not accepting messages"' : '') + '>Message</button>'
        + (p.sample ? '' : '<button type="button" class="uc-pill-ghost" data-uc-collab data-uc-peer="' + esc(p.id) + '" data-name="' + esc(p.name) + '">Collaborate</button>')
        + '</div>'
        + (p.contact ? '<p class="uc-net-door"><span class="iconify" data-icon="ph:lock-simple-bold" aria-hidden="true"></span> ' + esc(p.contact) + '</p>' : '')
        + '<div class="uc-net-more">'
        + (p.sample ? '<button type="button" class="uc-net-link" data-act="view">View sample</button>'
          : '<a class="uc-net-link" href="#profile?id=' + encodeURIComponent(p.id) + '">View profile</a>')
        + (p.city ? '<a class="uc-net-link" href="#map?city=' + encodeURIComponent(p.city) + '">See on map</a>' : '')
        + (p.sample ? '' : '<button type="button" class="uc-net-link" data-act="invite">Invite to a case</button>')
        + '</div></article>';
    }

    function render() {
      if (!grid.isConnected) return;
      const list = pool().filter(matches);
      grid.innerHTML = list.map(cardHtml).join('');
      grid.hidden = !list.length;
      sampleHead.hidden = !(useSamples && list.length);
      emptyEl.hidden = !!list.length;
      if (!list.length) {
        emptyT.textContent = tab === 'following' ? (following.size ? 'No one you follow matches these filters.' : 'You don’t follow anyone yet.')
          : tab === 'followers' ? (followers.size ? 'No follower matches these filters.' : 'No followers yet. Post something or say hello to a classmate.')
          : 'No one matches those filters yet.';
      }
      root.querySelectorAll('[data-net-clear]').forEach((b) => { if (!b.closest('[data-net-empty]')) b.hidden = !filtersActive(); });
      const total = pool().length;
      countEl.textContent = 'Showing ' + list.length + ' of ' + total + (useSamples ? ' sample profiles' : (total === 1 ? ' member' : ' members'));
      const g = myGroup();
      const on = !!g && norm(F.group.value) === norm(g);
      mineBtn.setAttribute('aria-pressed', String(on));
      mineBtn.classList.toggle('is-on', on);
      mineHint.hidden = !!g || !meRec();
      tabs.forEach((t) => {
        const sel = t.dataset.netTab === tab;
        t.setAttribute('aria-selected', String(sel)); t.tabIndex = sel ? 0 : -1;
        const n = t.querySelector('[data-n]');
        if (n) n.textContent = t.dataset.netTab === 'following' ? (followsLoaded ? following.size : '–')
          : t.dataset.netTab === 'followers' ? (followsLoaded ? followers.size : '–') : members.length;
      });
      renderCities();
      if (window.Iconify) window.Iconify.scan(root);
    }

    function renderCities() {
      const box = $('[data-net-cities]');
      const note = $('[data-net-cities-note]');
      if (!box) return;
      const counts = {};
      pool().forEach((p) => { if (p.city) counts[p.city] = (counts[p.city] || 0) + 1; });
      const top = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b)).slice(0, 6);
      note.textContent = useSamples ? 'Sample: from the illustrative profiles' : 'From members’ profile locations (city level)';
      if (!top.length) {
        box.innerHTML = '<div class="uc-empty-orbit" style="--uc-node-h:275;grid-column:1/-1;padding:18px 8px;"><div class="uc-empty-nodes" aria-hidden="true"><i></i><u></u><i></i></div>'
          + '<p style="margin:0;font-size:13px;">No locations yet. Add yours in your profile.</p><a class="uc-pill-ink uc-pill-sm" href="#profile">Add my city</a></div>';
        return;
      }
      box.innerHTML = top.map((c) => {
        const n = counts[c]; const act = norm(F.city.value) === norm(c);
        return '<div class="uc-net-city' + (act ? ' is-active' : '') + '">' + (useSamples ? '<span class="uc-net-badge">Sample</span>' : '')
          + '<div class="uc-net-city-n uc-serif">' + esc(c) + '</div>'
          + '<div class="uc-net-city-c">' + n + ' ' + (useSamples ? 'sample profile' : 'member') + (n === 1 ? '' : 's') + '</div>'
          + '<div class="uc-net-city-a"><button type="button" class="uc-pill-ink uc-pill-sm" data-city-filter="' + esc(c) + '" aria-pressed="' + act + '">Show people</button>'
          + '<a class="uc-pill-ghost uc-pill-sm" href="#map?city=' + encodeURIComponent(c) + '">See on map</a></div></div>';
      }).join('');
    }

    function syncHash() {
      const p = new URLSearchParams();
      if (F.q.value.trim()) p.set('q', F.q.value.trim());
      ['programme', 'year', 'group', 'city', 'role', 'help'].forEach((k) => { if (F[k].value) p.set(k, F[k].value); });
      if (tab !== 'all') p.set('tab', tab);
      try { history.replaceState(null, '', '#network' + (p.toString() ? '?' + p : '')); } catch (e) { /* ignore */ }
    }
    function setSel(el, v) {
      if (!v) { el.value = ''; return; }
      if (!Array.from(el.options).some((o) => o.value === v)) { const o = document.createElement('option'); o.value = v; o.textContent = v; el.appendChild(o); }
      el.value = v;
    }
    function applyParams() {
      const ps = (UCP.params && UCP.params()) || new URLSearchParams();
      F.q.value = ps.get('q') || '';
      ['programme', 'year', 'group', 'city', 'role', 'help'].forEach((k) => setSel(F[k], ps.get(k) || ''));
      if (ps.get('mentor') === '1') F.help.value = 'mentor';
      if (ps.get('mine') === '1' && myGroup()) setSel(F.group, myGroup());
      const t = ps.get('tab'); tab = t === 'following' || t === 'followers' ? t : 'all';
    }
    function clearAll() {
      F.q.value = ''; ['programme', 'year', 'group', 'city', 'role', 'help'].forEach((k) => { F[k].value = ''; });
      render(); syncHash(); F.q.focus();
    }

    // ------------------------------------------------------------ actions
    function signIn(msg) { if (window.UC && window.UC.openAuth) window.UC.openAuth('signin'); UCP.toast(msg || 'Sign in first.', 'warn'); }
    function sampleNote(what) { UCP.toast('This is a fictional sample profile, there is no one to ' + what + '.', 'warn'); }

    async function toggleFollow(p, btn) {
      if (p.sample) return sampleNote('follow');
      const me = meRec(); if (!me) return signIn('Sign in to follow members.');
      if (busy.has(p.id)) return;
      busy.add(p.id); if (btn) btn.disabled = true;
      try {
        if (following.has(p.id)) {
          await UCP.api('DELETE', '/api/collections/follows/records/' + encodeURIComponent(following.get(p.id)));
          following.delete(p.id);
          UCP.toast('You no longer follow ' + esc(p.name) + '.');
        } else {
          const r = await UCP.api('POST', '/api/collections/follows/records', { follower: me.id, following: p.id });
          following.set(p.id, r.id);
          UCP.toast('You follow ' + esc(p.name) + '. Their posts show up in your feed.');
        }
      } catch (e) {
        UCP.toast(e && e.status === 400 ? 'Could not follow this member (blocked or already following).' : 'Could not update follow right now.', 'warn');
        await loadFollows();
      }
      busy.delete(p.id); render();
    }
    function message(p) {
      if (p.sample) return sampleNote('message');
      if (!meRec()) return signIn('Sign in to message members.');
      if (window.UC && window.UC.openChat) window.UC.openChat(p.id);
    }
    function viewSample(p) {
      UCP.dialog({
        title: p.name,
        body: '<p style="margin:0 0 8px;"><span class="uc-net-badge" style="position:static;">Sample</span> ' + esc(p.headline) + '</p>'
          + '<p style="margin:0 0 8px;font-size:13px;">' + esc([p.programme, p.year ? 'Class of ' + p.year : '', p.group ? 'Tutorial ' + p.group : '', p.city].filter(Boolean).join(' · ')) + '</p>'
          + '<p style="margin:0;font-size:12px;color:var(--uc-muted);">Fictional sample profile that shows how the directory works. Not a member.</p>',
        actions: [{ label: 'Close', primary: true }]
      });
    }
    async function invite(p) {
      if (!meRec()) return signIn();
      let cases = [];
      try {
        const r = await UCP.api('GET', '/api/collections/posts/records?perPage=20&sort=-created&filter=' + encodeURIComponent('kind="case"') + '&fields=id,title,text');
        cases = r.items || [];
      } catch (e) { /* show empty */ }
      const first = p.name.split(/\s+/)[0];
      const mark = 'uc-net-inv-' + Date.now();
      const body = '<div id="' + mark + '">' + (cases.length
        ? '<p style="margin:0 0 12px;">Invite ' + esc(first) + ' to think along on a case. “Draft in chat” opens your chat with the link; you press Send.</p><ul class="uc-net-cases">'
          + cases.map((c) => '<li><span class="uc-net-case-t">' + esc(c.title || String(c.text || '').slice(0, 80)) + '</span><span class="uc-net-case-a">'
            + '<a class="uc-pill-ghost uc-pill-sm" href="#pbl-hub?id=' + encodeURIComponent(c.id) + '">Open case</a>'
            + '<button type="button" class="uc-pill-ink uc-pill-sm" data-case-send="' + esc(c.id) + '">Draft in chat</button></span></li>').join('') + '</ul>'
        : '<p style="margin:0;">No open cases yet. <a href="#pbl-hub?new=1">Post the first case</a>.</p>') + '</div>';
      const close = UCP.dialog({ title: 'Invite to a case', body, actions: [{ label: 'Close' }] });
      const host = document.getElementById(mark);
      if (host) host.addEventListener('click', (e) => {
        if (e.target.closest('a')) { close(); return; }
        const b = e.target.closest('[data-case-send]'); if (!b) return;
        const c = cases.find((x) => x.id === b.dataset.caseSend); close();
        message(p);
        draftInChat(p.id, 'Hi ' + first + ', I thought of you for this case on UniCircle: "' + (c.title || 'a case') + '" ' + location.origin + location.pathname + '#pbl-hub?id=' + encodeURIComponent(c.id));
      });
    }
    function draftInChat(peerId, text) {
      let tries = 0;
      const t = setInterval(() => {
        tries++;
        const inp = document.getElementById('uc-msg-input');
        const form = document.getElementById('uc-msg-form');
        if (inp && form && !form.hidden && inp.offsetParent) { clearInterval(t); if (!inp.value.trim()) inp.value = text; inp.focus(); UCP.toast('Case link drafted in chat. Press Send when you are ready.'); }
        else if (tries > 30) clearInterval(t);
      }, 150);
    }

    // ---------------------------------------------------------------- wiring
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const card = b.closest('.uc-net-card'); const p = card && byId(card.dataset.id); if (!p) return;
      const a = b.dataset.act;
      if (a === 'follow') toggleFollow(p, b);
      else if (a === 'message') message(p);
      else if (a === 'view') viewSample(p);
      else if (a === 'invite') invite(p);
    });
    $('[data-net-form]').addEventListener('submit', (e) => { e.preventDefault(); render(); syncHash(); });
    let qT = 0;
    F.q.addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { render(); syncHash(); }, 200); });
    ['programme', 'year', 'group', 'city', 'role', 'help'].forEach((k) => F[k].addEventListener('change', () => { render(); syncHash(); }));
    root.querySelectorAll('[data-net-clear]').forEach((b) => b.addEventListener('click', clearAll));
    mineBtn.addEventListener('click', () => {
      if (!meRec()) return signIn('Sign in to find your tutorial group.');
      const g = myGroup();
      if (!g) { mineHint.hidden = false; UCP.toast('Add your tutorial group in your profile first.', 'warn'); return; }
      setSel(F.group, norm(F.group.value) === norm(g) ? '' : g);
      render(); syncHash();
    });
    $('[data-net-cities]').addEventListener('click', (e) => {
      const f = e.target.closest('[data-city-filter]'); if (!f) return;
      setSel(F.city, norm(F.city.value) === norm(f.dataset.cityFilter) ? '' : f.dataset.cityFilter);
      render(); syncHash();
    });
    function selectTab(t, focus) {
      if ((t === 'following' || t === 'followers') && !meRec()) return signIn('Sign in to see who you follow.');
      tab = t; render(); syncHash();
      if (focus) { const el = tabs.find((x) => x.dataset.netTab === t); if (el) el.focus(); }
    }
    tabs.forEach((t) => t.addEventListener('click', () => selectTab(t.dataset.netTab)));
    const tl = $('[data-net-tabs]');
    if (tl) tl.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(document.activeElement); if (i < 0) return;
      const j = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : -1;
      if (j >= 0) { e.preventDefault(); selectTab(tabs[j].dataset.netTab, true); }
    });

    // ------------------------------------------------------------- data load
    async function loadFollows() {
      const me = meRec(); if (!me || !validId(me.id)) return;
      try {
        const [a, b] = await Promise.all([
          UCP.api('GET', '/api/collections/follows/records?perPage=200&fields=id,following&filter=' + encodeURIComponent('follower="' + me.id + '"')),
          UCP.api('GET', '/api/collections/follows/records?perPage=200&fields=id,follower&filter=' + encodeURIComponent('following="' + me.id + '"'))
        ]);
        following = new Map((a.items || []).map((r) => [r.following, r.id]));
        followers = new Set((b.items || []).map((r) => r.follower));
        followsLoaded = true;
      } catch (e) { followsLoaded = false; }
    }

    applyParams(); fillOptions(); applyParams();
    const me = meRec();
    if (!me) { notice('You’re signed out, so only labelled sample profiles are shown. Sign in to search real members.'); render(); return; }
    if (!UCP.online()) { notice('The network is offline right now, so only labelled sample profiles are shown.'); render(); return; }
    notice('Loading members…');
    grid.innerHTML = '<p class="uc-sec-loading" role="status">Loading members…</p>'; grid.hidden = false; emptyEl.hidden = true;
    Promise.all([
      UCP.api('GET', '/api/collections/users/records?perPage=200&sort=-created&fields=' + encodeURIComponent(FIELDS)),
      loadFollows()
    ]).then(([r]) => {
      if (!grid.isConnected) return;
      members = (r.items || []).filter((u) => u.id !== me.id).map(personFromUser);
      useSamples = !members.length;
      notice(useSamples ? 'No other members yet. The profiles below are labelled samples; invite classmates to fill the directory.' : '');
      fillOptions(); applyParams(); render();
    }).catch(() => {
      if (!grid.isConnected) return;
      useSamples = true;
      notice('Couldn’t load members right now, so only labelled sample profiles are shown.');
      fillOptions(); render();
    });
  };
})();
