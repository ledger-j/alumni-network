/* UniCircle page module: #explore (lane C1, contract docs/social/CONTRACT.md).
   Search with tabs: People (users), Posts (text ~ q), Tags (popular tags from recent posts),
   Saved (my saves expanded to post / job). Follow buttons on people (shared UCSocial follow state).
   URL state: #explore?tab=people|posts|tags|saved&q=... */
(function () {
  'use strict';
  window.UCPages = window.UCPages || {};

  const TABS = [['people', 'People', 'ph:users-three'], ['posts', 'Posts', 'ph:article'], ['tags', 'Tags', 'ph:hash'], ['saved', 'Saved', 'ph:bookmark-simple']];
  const UCP = () => window.UCP;
  const esc = (s) => UCP().esc(s);
  const S = () => window.UCSocial;

  window.UCPages['explore'] = function (root) {
    const host = root.querySelector('[data-uc-explore]');
    if (!host) return;
    const params = UCP().params ? UCP().params() : new URLSearchParams();
    let tab = TABS.some((t) => t[0] === params.get('tab')) ? params.get('tab') : 'people';
    let q = String(params.get('q') || '').slice(0, 80);
    let seq = 0;

    host.innerHTML = '<header class="uc-sc-pagehead"><div class="uc-eyebrow">Discover</div><h1 class="uc-sc-h1">Explore your circle</h1></header>'
      + '<form class="uc-sc-search" role="search" data-uc-x-form>'
      + '<label for="uc-x-q" class="uc-feed-sr">Search people, posts and tags</label>'
      + '<span class="iconify" data-icon="ph:magnifying-glass" aria-hidden="true"></span>'
      + '<input id="uc-x-q" type="search" autocomplete="off" maxlength="80" placeholder="Search by name, programme, city, tutorial group, topic…" value="' + esc(q) + '">'
      + '<button type="submit" class="uc-btn-dark">Search</button></form>'
      + '<div class="uc-sc-tabs" role="tablist" aria-label="Explore sections">'
      + TABS.map(([k, l, ic]) => '<button type="button" role="tab" id="uc-x-tab-' + k + '" aria-controls="uc-x-panel" aria-selected="' + (k === tab) + '" tabindex="' + (k === tab ? 0 : -1) + '" data-uc-x-tab="' + k + '">'
        + '<span class="iconify" data-icon="' + ic + '" aria-hidden="true"></span>' + esc(l) + '</button>').join('') + '</div>'
      + '<p class="uc-feed-sr" aria-live="polite" data-uc-x-status></p>'
      + '<div id="uc-x-panel" role="tabpanel" class="uc-sc-xpanel" data-uc-x-panel aria-labelledby="uc-x-tab-' + tab + '"></div>';
    const panel = host.querySelector('[data-uc-x-panel]');
    const status = host.querySelector('[data-uc-x-status]');
    const input = host.querySelector('#uc-x-q');

    const syncUrl = () => {
      const p = { tab }; if (q) p.q = q;
      history.replaceState(null, '', S().hashFor('explore', p));   // no hashchange -> no re-render
    };
    const loadingHtml = '<div class="uc-card uc-feed-state uc-sc-skel" aria-hidden="true"><i></i><i></i><i></i></div>';
    const emptyHtml = (title, sub, cta) => '<div class="uc-card uc-feed-state"><p class="uc-serif">' + esc(title) + '</p>'
      + (sub ? '<p class="uc-feed-state-sub">' + esc(sub) + '</p>' : '') + (cta || '') + '</div>';
    const errorHtml = '<div class="uc-card uc-feed-state"><p class="uc-serif">Could not load this right now.</p>'
      + '<button type="button" class="uc-btn-ghost" data-uc-x-retry>Try again</button></div>';

    async function people(my) {
      const fields = ['name', 'headline', 'location', 'programme', 'tutorial_group'];
      const me = UCP().user();
      let f = 'id != ' + S().pq(me.id);
      if (q) f += ' && (' + fields.map((k) => k + ' ~ ' + S().pq(q)).join(' || ') + ')';
      const r = await UCP().api('GET', '/api/collections/users/records?perPage=40&sort=-created&filter=' + encodeURIComponent(f));
      if (my !== seq) return;
      const ql = q.toLowerCase();
      // the server filters; the same check here keeps the list honest against simpler backends
      const items = ((r && r.items) || []).filter((u) => u.id !== me.id && (!ql || fields.some((k) => String(u[k] || '').toLowerCase().includes(ql))));
      status.textContent = items.length + (items.length === 1 ? ' person' : ' people') + ' found';
      if (!items.length) return void (panel.innerHTML = emptyHtml(q ? 'No members match "' + q + '".' : 'No members yet.', q ? 'Try a city, a programme or a tutorial group such as T-07.' : ''));
      panel.innerHTML = '<ul class="uc-sc-people">' + items.map((u) => {
        const meta = [u.headline, [u.programme, u.grad_year].filter(Boolean).join(' '), u.tutorial_group ? 'Tutorial ' + u.tutorial_group : '']
          .filter(Boolean).map(esc).join(' · ');
        const city = S().cityOf(u.location);
        return '<li class="uc-card uc-sc-person">' + S().avatarHtml(u, 'uc-feed-avatar')
          + '<div class="uc-sc-pmain"><a class="uc-feed-name" href="' + esc(S().hashFor('profile', { id: u.id })) + '">' + esc(u.name || 'Member') + '</a>'
          + (meta ? '<div class="uc-feed-meta">' + meta + '</div>' : '')
          + (city ? '<a class="uc-feed-city" href="' + esc(S().hashFor('map', { city })) + '">' + esc(city) + '</a>' : '') + '</div>'
          + '<div class="uc-sc-pact">' + S().followBtnHtml(u)
          + '<button type="button" class="uc-sc-iconbtn" data-uc-x-msg="' + esc(u.id) + '" aria-label="Message ' + esc(u.name || 'member') + '"><span class="iconify" data-icon="ph:paper-plane-tilt" aria-hidden="true"></span></button>'
          + '</div></li>';
      }).join('') + '</ul>';
    }

    const postRow = (p, extra) => {
      const a = (p.expand && p.expand.author) || {};
      const media = S().mediaOf(p);
      const txt = String(p.text || '');
      return '<li class="uc-card uc-sc-prow">'
        + (media.length ? '<img class="uc-sc-pthumb" src="' + esc(S().mediaUrl(p, media[0], '320x320')) + '" alt="" loading="lazy">' : '')
        + '<div class="uc-sc-pmain"><div class="uc-feed-meta"><b>' + esc(a.name || 'Member') + '</b> · ' + S().timeHtml(p.created, 'uc-sc-ctime')
        + (p.kind === 'case' ? ' · Case' : '') + (p.kind === 'announcement' ? ' · Notice' : '') + '</div>'
        + '<a class="uc-sc-plink" href="' + esc(S().hashFor('feed', { post: p.id })) + '">' + esc(p.title || (txt.length > 180 ? txt.slice(0, 180) + '…' : txt)) + '</a>'
        + '<div class="uc-feed-meta">' + (Number(p.likes) || 0) + ' likes · ' + (Number(p.comments_count) || 0) + ' comments</div></div>'
        + (extra || '') + '</li>';
    };

    async function posts(my) {
      if (!q) { panel.innerHTML = emptyHtml('Search posts', 'Type a word above to search every post in your circle.'); status.textContent = ''; return; }
      const r = await UCP().api('GET', '/api/collections/posts/records?perPage=30&sort=-created&expand=author&filter=' + encodeURIComponent('text ~ ' + S().pq(q)));
      try { if (window.UC && UC.fileToken) await UC.fileToken(); } catch (e) { /* images retry on error */ }
      if (my !== seq) return;
      const items = (r && r.items) || [];
      status.textContent = items.length + (items.length === 1 ? ' post' : ' posts') + ' found';
      panel.innerHTML = items.length ? '<ul class="uc-sc-rows">' + items.map((p) => postRow(p)).join('') + '</ul>'
        : emptyHtml('No posts mention "' + q + '".', 'Try another word, or browse the popular tags.');
    }

    async function tags(my) {
      const r = await UCP().api('GET', '/api/collections/posts/records?perPage=200&sort=-created&fields=id,tags');
      if (my !== seq) return;
      const n = new Map();
      ((r && r.items) || []).forEach((p) => String(p.tags || '').split(',').filter(Boolean).forEach((t) => n.set(t, (n.get(t) || 0) + 1)));
      const ql = q.toLowerCase().replace(/^#/, '');
      const top = [...n.entries()].filter(([t]) => !ql || t.includes(ql)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 40);
      status.textContent = top.length + ' tags';
      panel.innerHTML = top.length ? '<p class="uc-feed-meta">Popular in recent posts. Pick one to see every post with it.</p><div class="uc-sc-chips uc-sc-chips-lg">'
        + top.map(([t, c]) => '<a class="uc-sc-chip" href="' + esc(S().hashFor('feed', { tag: t })) + '">#' + esc(t) + ' <small>' + c + (c === 1 ? ' post' : ' posts') + '</small></a>').join('') + '</div>'
        : emptyHtml(ql ? 'No tag matches "' + ql + '".' : 'No tags yet.', 'Tags appear when members write #something in a post.', '<a class="uc-btn-ghost" href="#feed?compose=1">Write a post</a>');
    }

    async function saved(my) {
      const me = UCP().user();
      const r = await UCP().api('GET', '/api/collections/saves/records?perPage=100&sort=-created&expand=post,job,post.author&filter=' + encodeURIComponent('user=' + S().pq(me.id)));
      if (my !== seq) return;
      const items = ((r && r.items) || []).filter((s) => s.expand && (s.expand.post || s.expand.job));
      const ql = q.toLowerCase();
      const shown = items.filter((s) => !ql || JSON.stringify([s.expand.post && s.expand.post.text, s.expand.job && s.expand.job.title, s.expand.job && s.expand.job.company]).toLowerCase().includes(ql));
      status.textContent = shown.length + ' saved';
      if (!shown.length) return void (panel.innerHTML = emptyHtml(items.length ? 'Nothing saved matches "' + q + '".' : 'Nothing saved yet.',
        'Tap Save on a post or a job to keep it here. Only you see this list.', '<a class="uc-btn-ghost" href="#feed">Go to the feed</a>'));
      const unsave = (s) => '<button type="button" class="uc-sc-follow" data-uc-x-unsave="' + esc(s.id) + '" aria-label="Remove from saved">Remove</button>';
      panel.innerHTML = '<ul class="uc-sc-rows">' + shown.map((s) => {
        if (s.expand.post) return postRow(s.expand.post, unsave(s));
        const j = s.expand.job;
        return '<li class="uc-card uc-sc-prow"><span class="uc-sc-jobic"><span class="iconify" data-icon="ph:briefcase" aria-hidden="true"></span></span>'
          + '<div class="uc-sc-pmain"><div class="uc-feed-meta">Job · ' + esc([j.company, j.city].filter(Boolean).join(' · ')) + '</div>'
          + '<a class="uc-sc-plink" href="' + esc(S().hashFor('jobs', { id: j.id })) + '">' + esc(j.title || 'Job') + '</a></div>' + unsave(s) + '</li>';
      }).join('') + '</ul>';
    }

    async function run() {
      const my = ++seq;
      panel.setAttribute('aria-labelledby', 'uc-x-tab-' + tab);
      if (!UCP().user()) {
        panel.innerHTML = emptyHtml('Explore is for members.', 'Sign in to search people and posts.', '<button type="button" class="uc-btn-dark" data-uc-x-signin>Sign in</button>');
        return;
      }
      panel.innerHTML = loadingHtml;
      panel.setAttribute('aria-busy', 'true');
      try {
        if (tab === 'people') await people(my);
        else if (tab === 'posts') await posts(my);
        else if (tab === 'tags') await tags(my);
        else await saved(my);
      } catch (e) {
        if (my === seq) { panel.innerHTML = errorHtml; status.textContent = 'Could not load results.'; }
      } finally {
        if (my === seq) { panel.setAttribute('aria-busy', 'false'); S().scan(panel); }
      }
    }

    function select(k, focus) {
      tab = k;
      host.querySelectorAll('[data-uc-x-tab]').forEach((b) => {
        const on = b.getAttribute('data-uc-x-tab') === k;
        b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
        if (on && focus) b.focus();
      });
      syncUrl(); run();
    }

    host.querySelector('[data-uc-x-form]').addEventListener('submit', (e) => {
      e.preventDefault();
      q = input.value.trim().slice(0, 80);
      if (q.startsWith('#') && tab !== 'tags') { tab = 'tags'; select('tags'); return; }
      syncUrl(); run();
    });
    let t = null;
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { q = input.value.trim().slice(0, 80); syncUrl(); run(); }, 350); });

    const tablist = host.querySelector('[role="tablist"]');
    tablist.addEventListener('click', (e) => { const b = e.target.closest('[data-uc-x-tab]'); if (b) select(b.getAttribute('data-uc-x-tab')); });
    tablist.addEventListener('keydown', (e) => {
      const i = TABS.findIndex((x) => x[0] === tab);
      if (e.key === 'ArrowRight') { e.preventDefault(); select(TABS[(i + 1) % TABS.length][0], true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); select(TABS[(i - 1 + TABS.length) % TABS.length][0], true); }
      else if (e.key === 'Home') { e.preventDefault(); select(TABS[0][0], true); }
      else if (e.key === 'End') { e.preventDefault(); select(TABS[TABS.length - 1][0], true); }
    });

    panel.addEventListener('error', (e) => {
      const x = e.target;
      if (x && x.matches && x.matches('[data-uc-sc-avatar-img]')) x.remove();
      else if (x && x.matches && x.matches('.uc-sc-pthumb')) x.remove();
    }, true);
    panel.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-uc-x-retry')) return void run();
      if (b.hasAttribute('data-uc-x-signin')) { if (window.UC) window.UC.openAuth('signin'); return; }
      if (b.hasAttribute('data-uc-x-msg')) { if (window.UC && window.UC.openChat) window.UC.openChat(b.getAttribute('data-uc-x-msg')); return; }
      if (b.hasAttribute('data-uc-x-unsave')) {
        b.disabled = true;
        try {
          await UCP().api('DELETE', '/api/collections/saves/records/' + encodeURIComponent(b.getAttribute('data-uc-x-unsave')));
          b.closest('li').remove();
          UCP().toast('Removed from saved.');
          if (!panel.querySelector('li')) run();
        } catch (err) { b.disabled = false; UCP().toast('Could not remove it. Please try again.', 'warn'); }
      }
    });

    (async () => { if (S() && UCP().user()) await S().loadFollows(); run(); })();
  };
})();
