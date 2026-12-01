#!/usr/bin/env node
/* CI app gate: headless Chromium opens every route of the SPA at 1440 and 390 px against the mock backend
   and runs tools/verify.js (the deterministic defect probe) in the page.
   Requires: app on http://127.0.0.1:5173, tools/mock-pb.mjs on :8099, `playwright` resolvable (NODE_PATH).
   Ship-blockers (exit 1): h-scroll, overflow-x, contrast, tap-target, broken-img, img-no-alt, console errors.
   Reported only: clipped-text, motion-slow, no-reduced-motion. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const APP = process.env.APP || 'http://127.0.0.1:5173';
const API = process.env.API || 'http://127.0.0.1:8099';
const routes = ['feed', 'network', 'events', 'jobs', 'mentoring', 'profile', 'pbl-hub', 'map', 'benefits', 'office'];
const sizes = [[1440, 900], [390, 844]];
const BLOCK = new Set(['probe-error', 'h-scroll', 'overflow-x', 'contrast', 'tap-target', 'broken-img', 'img-no-alt']);
const probe = readFileSync(new URL('./verify.js', import.meta.url), 'utf8');

const login = await (await fetch(`${API}/mock/login?user=u1`, { method: 'POST' })).json();
const browser = await chromium.launch();
let blockers = 0, notes = 0;

for (const [w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
  await ctx.addInitScript(({ api, auth }) => {
    localStorage.setItem('uc_api_base', api);
    localStorage.setItem('uc_auth', JSON.stringify(auth));
  }, { api: API, auth: { token: login.token, user: login.record } });
  for (const r of routes) {
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    console.log(`... ${r}@${w}`);
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    const bad = [];  // URLs that answered >= 400, printed when the route fails (a bare console 404 names no URL)
    page.on('response', (x) => { if (x.status() >= 400) bad.push(`${x.status()} ${x.request().method()} ${x.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 160)}`); });
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_FAILED|net::/.test(m.text())) errors.push('console: ' + m.text().slice(0, 160)); });
    await page.goto(`${APP}/index.html#${r}`, { waitUntil: 'load' });
    await page.waitForSelector('#page-root > *, main > *', { timeout: 8000 }).catch(() => {});
    // no networkidle wait: the realtime SSE connection never lets the network go idle (cost 20 s per route)
    await page.waitForTimeout(900); // route view-transition + first render settle (known flake otherwise)
    const res = await Promise.race([page.evaluate(`(${probe.trim().replace(/;$/, '')})()`), new Promise((_, rej) => setTimeout(() => rej(new Error('probe timed out after 60 s')), 60000))]).catch((e) => ({ defects: [{ kind: 'probe-error', where: r, detail: e.message }] }));
    // an <img> with no src at all (hidden placeholder slot) is not a broken image
    const hard = res.defects.filter((d) => BLOCK.has(d.kind) && !(d.kind === 'broken-img' && !d.detail));
    const soft = res.defects.filter((d) => !BLOCK.has(d.kind) || (d.kind === 'broken-img' && !d.detail));
    const tag = `${r}@${w}`;
    if (hard.length || errors.length) {
      blockers += hard.length + errors.length;
      console.log(`FAIL ${tag}`);
      hard.forEach((d) => console.log(`   ${d.kind} ${d.where} ${d.detail}`));
      errors.forEach((e) => console.log('   ' + e));
      bad.forEach((u) => console.log('   http ' + u));
    } else console.log(`ok   ${tag}`);
    soft.forEach((d) => { notes++; console.log(`   note ${d.kind} ${d.where} ${d.detail}`); });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(`app-gate: ${blockers} blocker(s), ${notes} note(s)`);
process.exit(blockers ? 1 : 0);
