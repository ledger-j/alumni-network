/* UniCircle mock PocketBase, social layer (UI testing only, NOT a security test).
   Mirrors docs/social/CONTRACT.md in simplified form; the real rules and hooks are proven by
   backend/verify_social.py against a real PocketBase. Imported by tools/mock-pb.mjs, runs before r2.
   Covers: posts (members only, media, counters, tags), post_likes, comments, follows, saves,
   notifications, reports, jobs, supporter_requests (Wave G), GET /api/uc/events/:id/classmates. Demo data only. */

const SOCIAL = ['posts', 'post_likes', 'comments', 'follows', 'saves', 'notifications', 'reports', 'jobs', 'supporter_requests'];
const REL = { author: 'users', user: 'users', actor: 'users', poster: 'users', follower: 'users', following: 'users',
  reporter: 'users', target_user: 'users', post: 'posts', job: 'jobs', parent: 'comments' };

export function install(ctx) {
  const { users, posts, send, now, rid, clients } = ctx;
  const U = (id) => users.find((u) => u.id === id);
  const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString().replace('T', ' ');
  const cohort = { u1: ['M.Sc. Finance', 2019, 'T-07'], u2: ['M.Sc. Finance', 2019, 'T-07'], u3: ['B.Sc. Economics', 2027, 'T-12'],
    u4: ['M.Sc. International Business', 2017, 'T-03'], u5: ['M.Sc. Finance', 2019, 'T-02'], u6: ['M.Sc. Marketing', 2026, 'T-12'] };
  for (const [id, [programme, grad_year, tutorial_group]] of Object.entries(cohort)) Object.assign(U(id) || {}, { programme, grad_year, tutorial_group });

  for (const p of posts) Object.assign(p, { comments_count: 0, hidden: false, tags: '', kind: '', media: [], title: '' });
  posts.push(
    { id: 'p2', collectionName: 'posts', author: 'u4', text: 'Sample: hiring two analysts in Berlin next spring. #finance #berlin', image: '', degree: '', likes: 1, comments_count: 1, hidden: false, tags: ',finance,berlin,', kind: '', media: [], title: '', created: ago(5), updated: ago(5) },
    { id: 'p3', collectionName: 'posts', author: 'u3', text: 'Sample case: how should a regional bank price green mortgages?', image: '', degree: '', likes: 0, comments_count: 0, hidden: false, tags: '', kind: 'case', media: [], title: 'Green mortgage pricing', created: ago(30), updated: ago(30) },
  );
  const db = {
    posts,
    post_likes: [{ id: 'lk1', post: 'p2', user: 'u2', created: ago(4) }],
    comments: [{ id: 'cm1', post: 'p2', author: 'u2', text: 'Sample: sharing this with my finance circle.', parent: '', hidden: false, created: ago(3), updated: ago(3) }],
    follows: [{ id: 'fo1', follower: 'u2', following: 'u1', created: ago(48) }, { id: 'fo2', follower: 'u1', following: 'u4', created: ago(40) }],
    saves: [],
    notifications: [
      { id: 'nt1', user: 'u1', actor: 'u2', kind: 'follow', text: 'Mira Visser follows you', post: '', link: '#profile?id=u2', read: false, created: ago(48) },
      { id: 'nt2', user: 'u1', actor: 'u4', kind: 'collab', text: 'Lena Berger sent you a collaboration request', post: '', link: '#profile', read: true, created: ago(24) },
    ],
    reports: [],
    supporter_requests: [],
    jobs: [
      { id: 'jb1', poster: 'u4', title: 'Sample: Junior product analyst', company: 'Sample GmbH', city: 'Berlin', remote: false, kind: 'job', sector: 'Tech', description: 'Sample listing for UI testing.', apply_url: 'https://example.org/apply', closes: ago(-24 * 20), hidden: false, created: ago(10), updated: ago(10) },
      { id: 'jb2', poster: 'u2', title: 'Sample: Thesis internship, risk modelling', company: 'Sample Bank', city: 'Rotterdam', remote: true, kind: 'thesis', sector: 'Finance', description: 'Sample listing for UI testing.', apply_url: '', closes: '', hidden: false, created: ago(50), updated: ago(50) },
    ],
  };
  const files = new Map();

  // ---- filter: a && b, a || b, (..) stripped; ops = != ~ !~ >= <= > < ; dotted fields (post.author)
  const lit = (v) => { v = v.trim(); if (v === 'true') return true; if (v === 'false') return false; if (/^(".*"|'.*')$/.test(v)) return v.slice(1, -1); return isNaN(Number(v)) || v === '' ? v : Number(v); };
  const get = (row, f) => f.split('.').reduce((o, k, i, a) => { if (o == null) return undefined; const v = o[k]; return i < a.length - 1 && REL[k] && typeof v === 'string' ? (db[REL[k]] || users).find((x) => x.id === v) : v; }, row);
  const cmp = (row, term) => {
    const m = term.trim().replace(/^\(+|\)+$/g, '').match(/^([\w.]+)\s*(!=|!~|>=|<=|=|~|>|<)\s*(.+)$/);
    if (!m) return true;
    const [, f, op, raw] = m; const v = lit(raw); const x = get(row, f);
    if (op === '~' || op === '!~') { const hit = String(x ?? '').toLowerCase().includes(String(v).toLowerCase()); return op === '~' ? hit : !hit; }
    if (op === '=') return x === v || (x == null && v === '') || String(x) === String(v);
    if (op === '!=') return !(x === v || String(x ?? '') === String(v));
    const a = typeof x === 'number' ? x : String(x ?? ''), b = typeof x === 'number' ? Number(v) : String(v);
    return op === '>=' ? a >= b : op === '<=' ? a <= b : op === '>' ? a > b : a < b;
  };
  const filt = (rows, f) => !f ? rows : rows.filter((r) => f.split('||').some((or) => or.split('&&').every((t) => cmp(r, t))));
  const pub = (u) => u && ({ ...u, email: undefined, tester_secret: undefined });
  const decorate = (col, r) => ({ collectionId: 'c_' + col, collectionName: col, ...r });
  const expand = (row, spec) => {
    if (!spec) return row; const ex = {};
    spec.split(',').map((s) => s.trim()).forEach((k) => {
      const [head, sub] = k.split('.'); const target = REL[head]; if (!target || !row[head]) return;
      const rec = target === 'users' ? pub(U(row[head])) : (db[target] || []).find((x) => x.id === row[head]);
      if (rec) ex[head] = sub ? expand(decorate(target, rec), sub) : decorate(target, rec);
    });
    return { ...row, expand: ex };
  };
  const list = (items, pp, pg) => { pp = Math.max(1, Math.min(200, Number(pp) || 30)); pg = Math.max(1, Number(pg) || 1); return { page: pg, perPage: pp, totalItems: items.length, totalPages: Math.max(1, Math.ceil(items.length / pp)), items: items.slice((pg - 1) * pp, pg * pp) }; };

  const readAll = (req) => new Promise((ok) => { const b = []; req.on('data', (c) => b.push(c)); req.on('end', () => ok(Buffer.concat(b))); });
  async function parseBody(req) {
    const buf = await readAll(req), ct = req.headers['content-type'] || ''; const mm = ct.match(/boundary=(.+)$/);
    if (!mm) { try { return { fields: JSON.parse(buf.toString() || '{}'), files: [] }; } catch { return { fields: {}, files: [] }; } }
    const fields = {}, fl = []; const sep = Buffer.from('--' + mm[1]); let pos = buf.indexOf(sep);
    while (pos >= 0) {
      const next = buf.indexOf(sep, pos + sep.length); if (next < 0) break;
      const part = buf.slice(pos + sep.length + 2, next - 2); const he = part.indexOf('\r\n\r\n');
      const head = part.slice(0, he).toString(); const data = part.slice(he + 4);
      const name = (head.match(/name="([^"]+)"/) || [])[1]; const fn = (head.match(/filename="([^"]*)"/) || [])[1];
      const mime = ((head.match(/Content-Type:\s*(.+)/i) || [])[1] || '').trim();
      if (name) { if (fn !== undefined) fl.push({ field: name, name: fn, mime, data }); else fields[name] = data.toString(); }
      pos = next;
    }
    return { fields, files: fl };
  }

  const canSee = {
    posts: (r, me) => !r.hidden || r.author === me.id,
    post_likes: () => true, follows: () => true,
    comments: (r, me) => !r.hidden || r.author === me.id,
    saves: (r, me) => r.user === me.id, notifications: (r, me) => r.user === me.id,
    reports: (r, me) => r.reporter === me.id, supporter_requests: (r, me) => r.user === me.id, jobs: (r, me) => !r.hidden || r.poster === me.id,
  };
  const name = (id) => U(id)?.name || 'A member';
  function notify(user, actor, kind, text, post = '', link = '') {
    if (!user || user === actor) return;
    if (kind === 'like' && db.notifications.some((n) => n.user === user && n.actor === actor && n.kind === 'like' && n.post === post && !n.read)) return;
    const n = { id: rid(), user, actor, kind, text, post, link, read: false, created: now() };
    db.notifications.push(n);
    for (const c of clients.values()) if (c.subs.has('notifications') && c.user?.id === user)
      c.res.write(`id: ${Date.now()}\nevent: notifications\ndata: ${JSON.stringify({ action: 'create', record: decorate('notifications', n) })}\n\n`);
  }
  const recount = (postId) => { const p = posts.find((x) => x.id === postId); if (!p) return; p.likes = db.post_likes.filter((l) => l.post === postId).length; p.comments_count = db.comments.filter((c) => c.post === postId && !c.hidden).length; };
  const tagsOf = (t) => { const s = [...new Set((String(t).match(/#([a-z0-9_]{2,30})/gi) || []).map((x) => x.slice(1).toLowerCase()))].slice(0, 10); return s.length ? ',' + s.join(',') + ',' : ''; };
  const SERVER = { posts: ['likes', 'comments_count', 'hidden', 'tags'], comments: ['hidden'], jobs: ['hidden'], reports: ['status', 'resolution'], supporter_requests: ['status', 'resolution'] };

  return async function handle(req, res, url, me) {
    const p = url.pathname; let m;
    if ((m = p.match(/^\/api\/files\/c_posts\/(\w+)\/(.+)$/))) {
      const f = files.get(`${m[1]}/${decodeURIComponent(m[2])}`);
      if (!f) return send(res, 404, { message: 'no file' }), true;
      res.writeHead(200, { 'Content-Type': f.mime, 'Access-Control-Allow-Origin': '*' }); res.end(f.data); return true;
    }
    if ((m = p.match(/^\/api\/uc\/events\/(\w+)\/classmates$/))) {
      if (!me) return send(res, 401, { message: 'Sign in first.' }), true;
      const going = ['u1', 'u2', 'u5'].filter((id) => id !== me.id).map(U).filter(Boolean);
      const tut = going.filter((u) => u.tutorial_group && u.tutorial_group === me.tutorial_group);
      const py = going.filter((u) => u.programme === me.programme && u.grad_year === me.grad_year);
      { const k = (n) => (me.supporter || n >= 3 ? n : 0); return send(res, 200, { same_tutorial: k(tut.length), same_programme_year: k(py.length), few: !me.supporter && ((tut.length > 0 && tut.length < 3) || (py.length > 0 && py.length < 3)), names: me.supporter ? [...new Set([...tut, ...py])].map((u) => u.name) : [] }), true; }
    }
    if (!(m = p.match(/^\/api\/collections\/(\w+)\/records(?:\/(\w+))?$/))) return false;
    const [, col, id] = m; if (!SOCIAL.includes(col)) return false;
    const rows = db[col];
    if (!me) return send(res, req.method === 'GET' ? 200 : 401, req.method === 'GET' ? list([]) : { message: 'Sign in first.' }), true;
    const see = canSee[col];

    if (req.method === 'GET' && !id) {
      let items = filt(rows.filter((r) => see(r, me)), url.searchParams.get('filter'));
      const sort = (url.searchParams.get('sort') || '').split(',')[0];
      if (sort) { const k = sort.replace(/^[-+]/, ''); items = [...items].sort((a, b) => (String(a[k] ?? '') < String(b[k] ?? '') ? -1 : String(a[k] ?? '') > String(b[k] ?? '') ? 1 : 0) * (sort.startsWith('-') ? -1 : 1)); }
      const out = list(items, url.searchParams.get('perPage'), url.searchParams.get('page'));
      out.items = out.items.map((r) => expand(decorate(col, r), url.searchParams.get('expand')));
      return send(res, 200, out), true;
    }
    if (req.method === 'GET') { const r = rows.find((x) => x.id === id && see(x, me)); return send(res, r ? 200 : 404, r ? expand(decorate(col, r), url.searchParams.get('expand')) : { message: 'not found' }), true; }

    const bad = (code, msg) => (send(res, code, { message: msg }), true);
    if (req.method === 'POST') {
      const b = await parseBody(req); const body = { ...b.fields };
      for (const k of SERVER[col] || []) if (k in body) return bad(400, 'Failed to create record.');
      const rec = { id: rid(), ...body, created: now(), updated: now() };
      if (col === 'posts') {
        if (rec.author !== me.id) return bad(400, 'author must be you');
        if (rec.kind && !['post', 'case'].includes(rec.kind)) return bad(400, 'Failed to create record.');
        if (!String(rec.text || '').trim()) return bad(400, 'Text is required.');
        rec.media = [];
        for (const f of b.files.filter((x) => x.field === 'media' || x.field === 'media+').slice(0, 4)) {
          if (!/^image\/(jpeg|png|webp|gif)$/.test(f.mime)) return bad(400, 'Unsupported image type.');
          if (f.data.length > 8 * 1024 * 1024) return bad(400, 'Image too large (8 MB).');
          const fn = `${rid()}_${f.name.replace(/[^\w.]/g, '')}`; files.set(`${rec.id}/${fn}`, f); rec.media.push(fn);
        }
        Object.assign(rec, { likes: 0, comments_count: 0, hidden: false, tags: tagsOf(rec.text), kind: rec.kind || '', title: rec.title || '' });
        posts.unshift(rec); return send(res, 200, decorate(col, rec)), true;
      }
      if (col === 'post_likes') {
        if (rec.user !== me.id) return bad(400, 'user must be you');
        if (rows.some((x) => x.post === rec.post && x.user === me.id)) return bad(400, 'Value must be unique.');
        const post = posts.find((x) => x.id === rec.post); if (!post) return bad(404, 'not found');
        rows.push(rec); recount(rec.post); notify(post.author, me.id, 'like', name(me.id) + ' liked your post', post.id, '#feed?post=' + post.id);
        return send(res, 200, decorate(col, rec)), true;
      }
      if (col === 'comments') {
        if (rec.author !== me.id) return bad(400, 'author must be you');
        const post = posts.find((x) => x.id === rec.post); if (!post) return bad(404, 'not found');
        if (!String(rec.text || '').trim() || String(rec.text).length > 1000) return bad(400, 'Comment must be 1 to 1000 characters.');
        rec.hidden = false; rec.parent = rec.parent || ''; rows.push(rec); recount(rec.post);
        const par = rec.parent && rows.find((x) => x.id === rec.parent);
        if (par) notify(par.author, me.id, 'reply', name(me.id) + ' replied to your comment', post.id, '#feed?post=' + post.id);
        notify(post.author, me.id, 'comment', name(me.id) + ' commented on your post', post.id, '#feed?post=' + post.id);
        return send(res, 200, decorate(col, rec)), true;
      }
      if (col === 'follows') {
        if (rec.follower !== me.id || rec.following === me.id) return bad(400, 'Failed to create record.');
        if (rows.some((x) => x.follower === me.id && x.following === rec.following)) return bad(400, 'Value must be unique.');
        rows.push(rec); notify(rec.following, me.id, 'follow', name(me.id) + ' follows you', '', '#profile?id=' + me.id);
        return send(res, 200, decorate(col, rec)), true;
      }
      if (col === 'saves') {
        if (rec.user !== me.id || (!!rec.post === !!rec.job)) return bad(400, 'Failed to create record.');
        if (rows.some((x) => x.user === me.id && ((rec.post && x.post === rec.post) || (rec.job && x.job === rec.job)))) return bad(400, 'Value must be unique.');
        rows.push(rec); return send(res, 200, decorate(col, rec)), true;
      }
      if (col === 'reports') {
        if (rec.reporter !== me.id) return bad(400, 'reporter must be you');
        rec.status = 'open'; rows.push(rec);
        for (const [k, c] of [['post', posts], ['comment', db.comments], ['job', db.jobs]]) {
          if (!rec[k]) continue;
          const n = new Set(rows.filter((x) => x[k] === rec[k] && x.status === 'open').map((x) => x.reporter)).size;
          const item = c.find((x) => x.id === rec[k]); if (item && n >= 3) { item.hidden = true; if (k === 'comment') recount(item.post); }
        }
        return send(res, 200, decorate(col, rec)), true;
      }
      if (col === 'jobs') {
        if (rec.poster !== me.id || !['job', 'internship', 'freelance', 'thesis'].includes(rec.kind)) return bad(400, 'Failed to create record.');
        if (!rec.title || !rec.company) return bad(400, 'Title and company are required.');
        rec.hidden = false; rec.remote = rec.remote === true || rec.remote === 'true'; rows.unshift(rec); return send(res, 200, decorate(col, rec)), true;
      }
      if (col === 'supporter_requests') {
        if (rec.user !== me.id) return bad(400, 'Failed to create record.');
        if (U(me.id)?.supporter) return bad(400, 'You are already a supporter.');
        if (rows.some((x) => x.user === me.id && x.status === 'open')) return bad(400, 'You already have an open request.');
        rec.message = String(rec.message || '').slice(0, 500); rec.status = 'open'; rec.resolution = '';
        rows.push(rec); return send(res, 200, decorate(col, rec)), true;
      }
      return bad(403, 'Only the server writes here.');
    }

    const row = rows.find((x) => x.id === id);
    if (!row || !see(row, me)) return bad(404, 'not found');
    if (req.method === 'PATCH') {
      const b = (await parseBody(req)).fields;
      for (const k of SERVER[col] || []) if (k in b) return bad(400, 'Failed to update record.');
      if (col === 'notifications') { if ('read' in b) row.read = b.read === true || b.read === 'true'; return send(res, 200, decorate(col, row)), true; }
      const owner = row.author || row.poster;
      if (!owner || owner !== me.id) return bad(404, 'not found');
      for (const k of ['author', 'poster', 'post', 'parent', 'kind']) if (k in b && col !== 'jobs') delete b[k];
      Object.assign(row, b, { updated: now() }); if (col === 'posts') row.tags = tagsOf(row.text);
      return send(res, 200, decorate(col, row)), true;
    }
    if (req.method === 'DELETE') {
      const post = col === 'comments' ? posts.find((x) => x.id === row.post) : null;
      const ok = { posts: row.author === me.id, comments: row.author === me.id || post?.author === me.id, post_likes: row.user === me.id,
        follows: row.follower === me.id, saves: row.user === me.id, notifications: row.user === me.id, jobs: row.poster === me.id }[col];
      if (!ok) return bad(404, 'not found');
      rows.splice(rows.indexOf(row), 1);
      if (col === 'post_likes' || col === 'comments') recount(row.post);
      if (col === 'posts') for (const c of ['post_likes', 'comments', 'saves']) db[c] = db[c].filter((x) => x.post !== row.id);
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*' }); res.end(); return true;
    }
    return bad(405, 'method');
  };
}
