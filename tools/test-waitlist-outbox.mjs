// Waitlist outbox gate (js/uc-waitlist-form-v2.js): no sign-up is lost when the API is down or hangs.
// Needs the site on http://127.0.0.1:5173 (python -m http.server 5173) and playwright on NODE_PATH.
//   node tools/test-waitlist-outbox.mjs   -> 13 checks, exit 1 on any failure. Starts its own fake API on 8097.
import http from 'node:http';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const rows = new Map();
let mode = 'down';          // 'down' = 503, 'hang' = never answers, 'up' = PocketBase-like
const srv = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.url.startsWith('/api/collections/waitlist/records') && req.method === 'POST') {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      if (mode === 'hang') return;   // the client must time out
      if (mode === 'down') { res.writeHead(503, { ...cors, 'Content-Type': 'application/json' }); return res.end('{}'); }
      const body = JSON.parse(b);
      const key = body.email.toLowerCase();
      if (rows.has(key)) {
        res.writeHead(400, { ...cors, 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ message: 'Failed', data: { email: { code: 'validation_not_unique' } } }));
      }
      rows.set(key, body);
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'x' + rows.size, ...body }));
    });
    return;
  }
  res.writeHead(404, cors); res.end();
});
await new Promise((r) => srv.listen(8097, '127.0.0.1', r));

const results = [];
const check = (ok, label) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + label); };
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

async function fillAndJoin(email) {
  await page.goto('about:blank');
  await page.goto('http://127.0.0.1:5173/waitlist.html?api=http://127.0.0.1:8097#join');
  await page.waitForSelector('form [data-role="student"]');
  // answer the questions in whatever form they are rendered: click the first chip of each question
  await page.click('form [data-role="student"]');
  await page.waitForSelector('.uc-v2-inline-q [data-key]');
  await page.evaluate(() => {
    document.querySelectorAll('.uc-v2-inline-q [data-key]').forEach((q) => {
      const c = q.querySelector('.uc-v2-chip:not([data-v="other"])');
      if (c) c.click();
      const t = q.querySelector('textarea'); if (t) { t.value = 'Synthetic answer.'; t.dispatchEvent(new Event('input', { bubbles: true })); }
    });
  });
  await page.fill('form input[name=email]', email);
  await page.fill('form input[name=city]', 'Maastricht');
  const n = await page.$('form input[name=name]'); if (n) await page.fill('form input[name=name]', 'Test Person');
  const c = await page.$('form input[name=consent]'); if (c) await c.check();
  await page.click('form .uc-wl-submit');
}
const box = () => page.evaluate(() => JSON.parse(localStorage.getItem('uc_wl_outbox') || '[]'));
const doneMsg = () => page.evaluate(() => (document.querySelector('[data-done-msg]') || {}).textContent || '');
const errMsg = () => page.evaluate(() => { const e = document.querySelector('form .uc-err'); return e && !e.hidden ? e.textContent : ''; });

// 1. API down -> kept on the device, honest message, nothing lost
mode = 'down';
await fillAndJoin('t1@example.invalid');
await page.waitForTimeout(1500);
const e1 = await errMsg();
if (e1) console.log('   form error: ' + e1);
let b = await box();
check(b.length === 1 && b[0].body.email === 't1@example.invalid', '1. API down: sign-up kept in the outbox (' + b.length + ')');
check(['situation', 'goal', 'obstacle', 'tried', 'commitment'].every((k) => b[0] && b[0].body[k]), '2. the outbox entry carries all five answers');
check(/Saved on this device/.test(await doneMsg()), '3. the visitor is told it is saved on the device, not that it landed');

// 2. API back -> sent by itself, outbox empty, message updated
mode = 'up';
await page.waitForTimeout(6500);    // first retry after 5 s
b = await box();
check(b.length === 0 && rows.has('t1@example.invalid'), '4. API back: retried by itself, row on the server, outbox empty');
check(/Sent ✓/.test(await doneMsg()), '5. the message changes to "Sent"');
check(rows.get('t1@example.invalid') && rows.get('t1@example.invalid').goal, '6. the answers reached the server');

// 3. left the page while down -> sent on the next visit
mode = 'down';
await fillAndJoin('t2@example.invalid');
await page.waitForTimeout(800);
check((await box()).length === 1, '7. second sign-up kept while down');
await page.goto('about:blank');
mode = 'up';
await page.goto('http://127.0.0.1:5173/waitlist.html?api=http://127.0.0.1:8097');
await page.waitForTimeout(3000);
check(rows.has('t2@example.invalid') && (await box()).length === 0, '8. next visit: sent by itself, outbox empty');

// 4. server got it but the answer was lost -> the retry sees "already on the list", no duplicate
await page.evaluate(() => localStorage.setItem('uc_wl_outbox', JSON.stringify([{ body: { email: 't1@example.invalid', role: 'student', city: 'X', consent: true }, at: Date.now() }])));
await page.evaluate(() => window.UCWaitlist.flush());
await page.waitForTimeout(800);
check((await box()).length === 0 && rows.size === 2, '9. resend of a row the server already has: cleared, no duplicate (' + rows.size + ' rows)');

// 5. API hangs -> 15 s timeout, then kept
mode = 'hang';
await fillAndJoin('t3@example.invalid');
await page.waitForTimeout(17000);
check((await box()).length === 1, '10. API never answers: timed out after 15 s and kept');
mode = 'up';
await page.evaluate(() => window.UCWaitlist.flush());
await page.waitForTimeout(1500);
check(rows.has('t3@example.invalid'), '11. then sent');

// 6. API up from the start -> the normal path is unchanged
await fillAndJoin('t4@example.invalid');
await page.waitForTimeout(1500);
check(rows.has('t4@example.invalid') && (await box()).length === 0 && /confirmation/.test(await doneMsg()), '12. API up: normal sign-up, nothing queued');

check(errors.length === 0, '13. no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close(); srv.close();
const failed = results.filter((x) => !x).length;
console.log(`outbox test: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
