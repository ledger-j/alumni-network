#!/usr/bin/env node
/* UniCircle load simulation (zero dependencies, Node 18+).
   Simulates N signed-in members hitting a REAL PocketBase with the social mix of the app:
   feed reads, notifications, directory, explore search, likes, comments, new posts, events.
   It creates throwaway members (superuser API), runs closed-loop virtual users at a fixed
   concurrency for a duration, prints p50/p95/p99 per action, errors and throughput as JSON,
   then deletes every member it created (cascade removes their posts, likes, comments).

   NEVER point this at production without Jean's go: it writes data and loads the box.

   Usage:
     PB_BASE=http://127.0.0.1:8090 PB_IDENTITY=<superuser> PB_PASSWORD=<pw> \
       node tools/load-sim.mjs --members 200 --concurrency 500 --duration 60 [--out report.json]
   Concurrency = requests in flight at once (each virtual user waits for its answer, then
   thinks --think ms, then sends the next). 500 and 1000 are the two targets in docs/capacity-plan.md. */
import http from 'node:http';
import https from 'node:https';
import { writeFileSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = (process.env.PB_BASE || 'http://127.0.0.1:8090').replace(/\/$/, '');
const MEMBERS = Number(arg('members', 200));
const CONC = Number(arg('concurrency', 500));
const DURATION = Number(arg('duration', 60)) * 1000;
const THINK = Number(arg('think', 0));
const OUT = arg('out', '');
const RUN = 'ls' + Date.now().toString(36);
if (/unicircle\.eu/.test(BASE) && process.env.UC_LOAD_PROD !== 'yes-jean-approved') {
  console.error('Refusing to load production. Set UC_LOAD_PROD=yes-jean-approved only with Jean\'s go.'); process.exit(2);
}

const lib = BASE.startsWith('https') ? https : http;
const agent = new lib.Agent({ keepAlive: true, maxSockets: Infinity });
function call(method, path, body, token) {
  return new Promise((ok) => {
    const t0 = performance.now();
    const data = body ? JSON.stringify(body) : null;
    const req = lib.request(BASE + path, { method, agent, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}), ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}) }, timeout: 30000 }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => { let json = null; try { json = JSON.parse(Buffer.concat(chunks).toString() || 'null'); } catch { /* not json */ } ok({ status: res.statusCode, json, ms: performance.now() - t0 }); });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => ok({ status: 0, json: null, ms: performance.now() - t0, err: String(e.message || e) }));
    if (data) req.write(data); req.end();
  });
}

async function superToken() {
  const r = await call('POST', '/api/collections/_superusers/auth-with-password', { identity: process.env.PB_IDENTITY, password: process.env.PB_PASSWORD });
  if (r.status !== 200) throw new Error('superuser login failed: ' + r.status);
  return r.json.token;
}

async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } })); return out; }

const stats = {};
const rec = (name, r) => {
  const s = stats[name] || (stats[name] = { n: 0, err: 0, codes: {}, ms: [] });
  s.n++; s.ms.push(r.ms); s.codes[r.status] = (s.codes[r.status] || 0) + 1;
  if (r.status === 0 || r.status >= 500 || r.status === 429) s.err++;
};
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]); };

async function main() {
  const su = await superToken();
  const PW = 'load-sim-' + RUN + '-pw';
  console.error(`[setup] creating ${MEMBERS} throwaway members on ${BASE} …`);
  const programmes = ['M.Sc. Finance', 'M.Sc. Marketing', 'B.Sc. Economics', 'M.Sc. International Business'];
  const members = (await pool([...Array(MEMBERS).keys()], 20, async (i) => {
    const email = `${RUN}-${i}@example.test`;
    const c = await call('POST', '/api/collections/users/records', { email, password: PW, passwordConfirm: PW, name: `Load ${i}`, verified: true,
      programme: programmes[i % 4], grad_year: 2015 + (i % 10), tutorial_group: 'T-' + String(i % 20).padStart(2, '0') }, su);
    if (c.status !== 200) return null;
    const a = await call('POST', '/api/collections/users/auth-with-password', { identity: email, password: PW });
    return a.status === 200 ? { id: c.json.id, token: a.json.token } : null;
  })).filter(Boolean);
  if (!members.length) throw new Error('could not create members');
  console.error(`[setup] ${members.length} members ready; seeding posts …`);
  const seedPosts = (await pool(members.slice(0, Math.min(100, members.length)), 20, async (m, i) => {
    const r = await call('POST', '/api/collections/posts/records', { author: m.id, text: `Load test post ${i} #loadtest #finance` }, m.token);
    return r.status === 200 ? r.json.id : null;
  })).filter(Boolean);

  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const ACTIONS = [
    [40, 'feed', (m) => call('GET', '/api/collections/posts/records?sort=-created&perPage=20&expand=author', null, m.token)],
    [12, 'notifications', (m) => call('GET', `/api/collections/notifications/records?filter=${encodeURIComponent('read=false')}&perPage=20&sort=-created`, null, m.token)],
    [8, 'directory', (m) => call('GET', `/api/collections/users/records?perPage=30&filter=${encodeURIComponent('programme="M.Sc. Finance"')}`, null, m.token)],
    [6, 'explore_search', (m) => call('GET', `/api/collections/posts/records?perPage=20&filter=${encodeURIComponent('text~"finance"')}`, null, m.token)],
    [7, 'events', (m) => call('GET', '/api/collections/events/records?perPage=20&sort=start', null, m.token)],
    [6, 'comments_read', (m) => call('GET', `/api/collections/comments/records?perPage=50&filter=${encodeURIComponent(`post="${pick(seedPosts)}"`)}&expand=author`, null, m.token)],
    [10, 'like_toggle', async (m) => {
      const post = pick(seedPosts);
      const r = await call('POST', '/api/collections/post_likes/records', { post, user: m.id }, m.token);
      if (r.status === 200) { rec('like_toggle', r); return call('DELETE', '/api/collections/post_likes/records/' + r.json.id, null, m.token); }
      return r;
    }],
    [6, 'comment', (m) => call('POST', '/api/collections/comments/records', { post: pick(seedPosts), author: m.id, text: 'Load comment' }, m.token)],
    [3, 'post_create', (m) => call('POST', '/api/collections/posts/records', { author: m.id, text: 'Load post #loadtest' }, m.token)],
    [2, 'follow', (m) => call('POST', '/api/collections/follows/records', { follower: m.id, following: pick(members).id }, m.token)],
  ];
  const total = ACTIONS.reduce((s, a) => s + a[0], 0);
  const choose = () => { let x = Math.random() * total; for (const a of ACTIONS) { if ((x -= a[0]) < 0) return a; } return ACTIONS[0]; };

  console.error(`[run] concurrency ${CONC} for ${DURATION / 1000}s …`);
  const t0 = Date.now(); let done = 0;
  await Promise.all(Array.from({ length: CONC }, async (_, i) => {
    const m = members[i % members.length];
    while (Date.now() - t0 < DURATION) {
      const [, name, fn] = choose(); const r = await fn(m); rec(name, r); done++;
      if (THINK) await new Promise((ok) => setTimeout(ok, THINK));
    }
  }));
  const secs = (Date.now() - t0) / 1000;

  const all = Object.values(stats).flatMap((s) => s.ms);
  const errs = Object.values(stats).reduce((s, x) => s + x.err, 0);
  const report = {
    base: BASE, run: RUN, members: members.length, concurrency: CONC, seconds: Math.round(secs), requests: all.length,
    rps: Math.round(all.length / secs), error_rate: +(errs / Math.max(1, all.length)).toFixed(4),
    latency_ms: { p50: pct(all, 50), p95: pct(all, 95), p99: pct(all, 99), max: Math.round(Math.max(...all)) },
    by_action: Object.fromEntries(Object.entries(stats).map(([k, s]) => [k, { n: s.n, err: s.err, p50: pct(s.ms, 50), p95: pct(s.ms, 95), p99: pct(s.ms, 99), codes: s.codes }])),
  };
  console.log(JSON.stringify(report, null, 2));
  if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2));

  if (process.argv.includes('--keep')) { console.error(`[keep] ${members.length} members of run ${RUN} kept (password-only test accounts)`); agent.destroy(); return; }
  console.error('[cleanup] deleting throwaway members …');
  const del = await pool(members, 20, (m) => call('DELETE', '/api/collections/users/records/' + m.id, null, su));
  console.error(`[cleanup] deleted ${del.filter((r) => r.status === 204).length}/${members.length}`);
  agent.destroy();
}
main().catch((e) => { console.error('load-sim failed:', e.message); process.exit(1); });
