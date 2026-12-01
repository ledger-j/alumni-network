# Handoff log (append-only, newest first)

Format: `## YYYY-MM-DD - who - branch/PR` then What changed / Unverified / Needs a human.

## 2026-12-01 (Wave F) - Claude - claude/unicircle-build-wave-f (UNICI-64)
- Changed: alumni-office console `#office` (M7): weekly numbers, members by programme and year, report queue (hide item / dismiss with reason), post search + hide/unhide, announcement under the office member's name, member CSV without emails. Backend `uc_office.pb.js` (10 routes, handlers in `uc_agent_lib.js`), access = server-owned `users.office_admin` (superuser sets it), every call audited `office:<id>` (`office:anonymous` for anonymous). Realtime: bell badge and "N new posts · show" on the feed over PocketBase SSE, 60 s poll as fallback. Docs `docs/office-console.md`, 3 DECISIONS rows; app-gate now also opens `#office`.
- Verified (local PocketBase 0.39.4, schema twice): verify_office 51/51 (3 runs), all other backend gates PASS except verify_ai (laptop Gemini key); ci-static 0, privacy 0, crawler 0 broken. Browser with two members: console numbers, resolve hides the post, hide/unhide, announcement pinned in the other feed, CSV without addresses, member sees notice and no rail link, new-post pill and live badge without reload, 375 px no overflow.
- Attack wave: fresh-context attacker, 63 executed checks, 1 break: 10 simultaneous resolves of one report let 2-9 through with conflicting outcomes (also via the agent API). Fixed with an atomic conditional UPDATE claim; gate checks exactly one 200 and nine 409. Minor gap fixed: anonymous refusals now audited as `office:anonymous`.
- Unverified: ci-app-gate (no Playwright locally), the CSV save dialog in a real browser, announcement title HTML in the feed (server stores raw; feed escapes post text, title not separately tested), anything on production.
- Also (Jean's request, same PR): phone/tablet/Android bars in the rail's design, desktop rail unchanged (same place, order, width). <= 860 px: dark top bar (brand, Notifications, Messages, Jev; buttons forward to the rail's own buttons and mirror their badges) and dark bottom bar Feed / Explore / Network / Events / More; More opens a dark sheet with the other pages + sign out. Checked at 375, 768 and 1440 px (no overflow; badge mirror, chat from the top bar, More sheet, active state).
- Also (Jean's request, same PR): desktop (> 860 px) gets a slim dark icon sidebar on the LEFT (logo, Feed, Explore, Notifications, Messages, Create, Network, Events, Jobs, profile avatar, More with a panel beside it; hover/focus tooltips), a dark top bar (search to `#explore?q=`, Create post, Notifications, Messages, Jev) and a dark bottom bar (About, Why UniCircle, Privacy, Contact). The right rail keeps its place, width and order (measured: x 1168 / 264 px at 1440, 224 px at 1024). Phone/tablet bars unchanged. Checked at 1440, 1024, 768, 375 px.
- Needs Jean: review backend/ + sw.js; production `init_schema.py` + copy `uc_office.pb.js` and `uc_agent_lib.js` to `/opt/unicircle/pb_hooks` + restart; set `office_admin` for office staff; KAS site deploy after merge (drift check first).

## 2026-11-30 (full build) - Claude - claude/unicircle-full-build (UNICI-64)
- Changed: the signed-in platform is a real social network. Backend: schema +8 collections (post_likes, comments, follows, saves, notifications, reports, jobs, agent_audit), cohort fields on users, posts members-only with server-owned counters; hooks `uc_social.pb.js` (counters, notifications, hashtags, blocks, 3 reports hide, classmates route) and `uc_agent.pb.js` (admin agent API, one key `UC_AGENT_KEY`, audit). Frontend: Feed, new Explore + Notifications (rail badge), Network, Profile, Events, Jobs, Case Hub on real data. Tools: `tools/uc-agent-mcp.mjs`, `tools/load-sim.mjs`, `deploy/backup/`. Docs: `docs/social/CONTRACT.md`, `docs/agent-api.md` + OpenAPI, `docs/capacity-plan.md`.
- Verified (local PocketBase 0.39.4, all hooks): every backend gate PASS (social 117, agent 58, attack 181, plus the 14 existing) except verify_ai (laptop has GEMINI_API_KEY); browser click test with two members: like, comment, follow, 3 notifications + badge, notification deep link, mark all read, job post, protected image visible to members and 404 without token. ci-static 0, privacy 0, crawler 0 broken. Load 500/1,000 in flight: 0 errors, writes are the limit. Restore test PASS.
- Attack wave: a fresh-context attacker found 6 breaks (hidden-post comments/likes/saves, public post images, classmates RSVP oracle); all fixed, attack gate now 181/181.
- Unverified: ci-app-gate (no Playwright locally; CI runs it), realtime push (badge polls 60 s), anything on production, `backup.sh` contents on LMS.
- Needs Jean: production schema + hooks run on LMS, `UC_AGENT_KEY` / `UC_AGENT_AUTHOR` in `/opt/unicircle/.env`, log level warn + `UC_RATE_LIMITS=1`, snapshot line in `backup.sh`, review backend/.github/sw.js, KAS deploy after merge (drift check first). crm.unicircle.eu dashboard panel = separate PR in the waitlist-crm repo.

## 2026-11-30 (answers verified) - Claude - claude/home-glimpse-merge (PR #22)
- Verified on production: one synthetic sign-up through the live form on `unicircle.eu/waitlist.html#join` (student, "Other" text, two pick-several answers, note). `api.unicircle.eu` answered 200 and returned the saved row with situation, goal, obstacle ("no_reply, other: ..."), tried, commitment, sector and note exactly as sent. PocketBase only returns fields that exist in the collection, so all 7 answer fields are in the live schema and stored.
- Needs Jean: delete the test row `50vgfhd8zv6b9j2` (email `verify-answers-...@example.invalid`, source `verify-answers-claude`); anonymous users cannot delete. Its confirmation email cannot be delivered (.invalid).
- Unverified: alumnus and university-staff roles on production (same field names, checked locally only); confirmation email delivery to a real inbox.

## 2026-11-30 (hook live) - Claude - claude/home-glimpse-merge (PR #22)
- Changed: nothing in code. Jean copied `backend/pb_hooks/waitlist.pb.js` to LMS `/opt/unicircle/pb_hooks` (backup `waitlist.pb.js.bak` next to it). Live site = fc26c75.
- Verified: an anonymous POST to `https://api.unicircle.eu/api/collections/waitlist/records` without the five answers gets 400 "Please answer the questions ... (missing: situation, goal, obstacle, tried, commitment)". The probe used an invalid email, so nothing could be stored even if the hook had been missing.
- Unverified: a real long-form sign-up against production after the hook change (would leave a real row).
- Needs a human: unchanged (PR #22 review by Jean + Maxime's OK).

## 2026-11-30 (later) - Claude - claude/home-glimpse-merge (PR #22)
- Changed: home = Maxime's whole waitlist page (hero + phone, team, how it works, for alumni, map "Tap a dot", questions) plus "What the circle offers" and "What you get". Long form ONLY: no sign-up form on the home or the topic pages any more (every Join links to `waitlist.html?ref=<source>#join`); questions always on (`uc-survey-v2.js` enabled() = true); both form modules refuse to send without the five answers; `backend/pb_hooks/waitlist.pb.js` refuses a public create without situation/goal/obstacle/tried/commitment (superusers exempt). `verify_waitlist.py` builds the collection on a fresh instance and checks the refusal.
- Verified: local PocketBase 0.39.4 with these hooks: verify_waitlist 9/9, waitlist_answers_schema --verify 8/8, a short POST gets 400; browser: home has 0 forms, map renders, long form blocks without answers and saves all five with source landing-hero.
- Also: every "Join the waitlist" link (waitlist.html top bar, hero, home nav/footer/benefits) jumps instantly to the long form card below the sticky bar with the cursor in the first empty field (`js/landing-v2.js` toJoin), also when the URL already ends in #join. CI: backend-gates sets `UC_MIN_ACTIVE_HOURS=0.0006` (verify_points needs it; red since 25 Nov) and verify_points expects anonymous sign-up refused (closed since 25 Nov); locally all 14 backend gates exit 0 except verify_ai (not touched).
- Needs Jean: copy `backend/pb_hooks/waitlist.pb.js` to LMS `/opt/unicircle/pb_hooks` (production hook = Jean's step). Until then the browser guards hold, but a script or an old cached page could still save a short sign-up.

## 2026-11-30 - Claude - claude/home-glimpse-merge (PR #22)
- Changed: home (`components/landing.html`) = Maxime's glimpse design + "What the circle offers" + "What you get" + team photo; old landings moved to `archive/2026-11-old-landings/`, root copies forward to `/`, ci-static check 7 blocks links to them. Cache: new `/.htaccess` (pages no-cache, css/js 1 year, images 30 days, skips `/um50/`), `sw.js` network-first for pages and exact-URL cache for assets. Build: `tools/stamp-assets.py` runs at deploy (one CSS bundle, `?v=<hash>` on css/js, sw VERSION = commit). `deploy/site-deploy.sh` runs it, skips `archive/`, ships and checks `.htaccess` via the `X-UC-Cache-Rules` header. Images to WebP with srcset. CI tooling fixes from PR #23 merged in (mock `jev_memory`, crawler).
- Deployed: on Jean's request straight from this branch, bypassing the PR: live = 8d8553f since 2026-11-30, VERIFIED 128/128 + cache headers. `uc-next` is BEHIND live until this PR merges: do not deploy from `uc-next` before that, or the home and cache rules revert.
- Unverified: Lighthouse on the live new home (local build 86, old live home 82); real sign-up from the new home against `api.unicircle.eu`.
- Needs a human: Jean reviews `sw.js`, `.htaccess` and `deploy/` (CODEOWNERS); Maxime OKs the home.

## 2026-11-30 - Claude - claude/ci-gate-fix
- Changed: CI was red on every PR since 25 Nov for three reasons, none of them the PR's own code. (1) `tools/mock-pb.mjs` had no `jev_memory` collection (added with Jev on 25 Nov), so `#profile` got a 404 and app-gate failed `profile@1440/390`; the mock now has it, owner-only list/delete like the real rule. (2) `tools/qa-crawler.mjs` left response bodies unread; on Node 22 with python http.server that crashes fetch (`assert(!this.paused)`), seen on PR #22. It now reads every body. (3) A local crawl also fetched absolute `https://unicircle.eu/...` links (canonical, og:image) from the runner, which All-Inkl refuses ("fetch failed"); a local crawl now checks only the local build (`--external` to include them) and skips the api health probe. CI no longer touches KAS or LMS.
- Unverified: `jobs@1440` timed out once (60 s probe) on PR #21; not reproduced locally, treat as a flake if it returns.
- Needs Jean: GitHub settings. `uc-next` branch protection has no required status check and no review, so a red PR can be merged by any writer. Add `ci` as a required check on `uc-next` (keep code-owner review for backend/deploy/.github). `main` is 70 commits behind `uc-next` and is not the default branch: retire it or fast-forward it.

## 2026-11-29 - Maxime (with Claude) - maxime/waitlist-team-section
- Changed: `waitlist.html` gets a "Who builds this" section after the hero (team photo `assets/img/team.jpg` + short text on why alumni) and an italic line under the "For alumni" paragraph. Styles at the end of `css/uc-waitlist-glimpse.css` (`?v=20261129`). Everyone in the photo agreed to be on the site (Maxime).
- Unverified: the "over 95,000" alumni number has no source yet (Maxime's figure). Not deployed.
- Needs a human: deploy with the next release (UNICI-64), after the drift check.

## 2026-11-28 - Maxime (with Claude) - maxime/waitlist-questions-on
- Changed: waitlist questions on. `waitlist.html` = one-page story + join form with the 7 questions at `#join`, "product glimpse" design (`css/uc-waitlist-glimpse.css`, `js/uc-waitlist-glimpse.js`). Home page and the 6 topic pages hand the visitor to `waitlist.html#join` (details filled in, nothing saved before Join). `waitlist-v2.html` forwards. `privacy.html` waitlist row lists the answers. `sw.js` uc-v9.
- Unverified: whether the live PocketBase `waitlist` collection has the 7 answer fields. The only `pb schema waitlist_answers_schema` run (24 Nov 15:13 UTC) ended with exit 1. No real sign-up against `api.unicircle.eu`; the click test used a local mock.
- Needs a human: Jean confirms the answer fields (or says why the script exited 1) BEFORE deploying, or every answer is dropped silently. `sw.js` review (CODEOWNERS). Then deploy (UNICI-64).

## 2026-11-25 - Claude - claude/learnings-2026-11-25
- Changed: PRs #11, #12, #13, #10, #17, #18 merged into `uc-next`. Live on KAS at d493dd7, VERIFIED 115/115. LMS: pb_hooks + init_schema applied (round-2 collections + `jev_memory`), PocketBase backup `pre-deploy-latest.zip` taken before deploy. DECISIONS.md rows for sign-up, tester access, cover spec, Jev and deploy filter added.
- Unverified: real-mic and real-Gemini tests not yet done. `verify_points` / `verify_waitlist` fail only on Windows local.
- Needs Jean: set `UC_TESTER_KEY` (and optionally `GEMINI_API_KEY`) in `/opt/unicircle/.env`. Jean's LinkedIn image specs are still open.
- Network: SSH from the laptop to LMS hit a rate-limit ban on 2026-11-25; use `ssh -J DeploymentHub LMS` meanwhile.
- Next: AI Hub, guest-lecturing connection, Jev ElevenLabs voice, Jean's LinkedIn image specs.

## 2026-11-25 - Claude (Builder A) - claude/lane-a-tester
- Changed: hidden tester entrance `#enter/<key>` (js/uc-enter.js + backend/pb_hooks/uc_tester.pb.js, `POST /api/uc/tester/enter`), public sign-up closed (users createRule = null, OAuth2 cannot create accounts), new server-owned `users.tester`, sign-in links removed from public pages (members use hidden `#signin`), guest nav goes to the waitlist, tester banner, backend/tester_admin.py (--list / --purge [--yes] / --reset-limits), backend/verify_tester.py. vt_common.Users.make and verify.py now create members with the superuser token; verify_mentorships asserts anonymous signup is refused.
- Unverified: OAuth2 refusal hook (no provider configured locally); `?v=` bumps and sw.js SHELL entry for js/uc-enter.js left for the release (shared lines with other lanes).
- Needs Jean: set `UC_TESTER_KEY` (32+ random chars) in the PocketBase container env, run init_schema.py on production, share the link `https://unicircle.eu/#enter/<key>`; optional: add a throwaway UC_TESTER_KEY to ci.yml backend-gates so the full tester path runs in CI.

## 2026-11-24 - Claude (Sonnet 5.5) - claude/uc-github-hardening
- Changed: CI (`ci.yml`, `tools/ci-static.mjs`, `tools/ci-app-gate.mjs`, `tools/ci-handoff.mjs`), CODEOWNERS for sensitive paths, PR/issue templates, Dependabot, `@claude` workflow, CLAUDE.md/AGENTS.md, this log, CONTRIBUTING rewrite, `static.yml` (Pages) removed, backup tags pruned after 90 days.
- Unverified: first real run of `ci / app-gate` and `ci / backend-gates` happens on this PR; `claude.yml` needs `ANTHROPIC_API_KEY`.
- Needs Jean: make the repo private, unpublish Pages, add `ANTHROPIC_API_KEY` + spend limit, approve the `uc-next` ruleset, review this PR (touches `.github/`).

## 2026-11-24 - Claude - claude/uc-profiles-points (PR #12)
- Changed: round 2 (logo platform-wide, profiles with accent/cover, points, collab requests, map location, events, group chats, mentoring docs) with 12 executed backend gates.
- Unverified: production schema/hooks not applied; live site not diffed after the 24 Nov deploy.
- Needs Jean: production schema run on the LMS box; drift check and repair of the live site before any further deploy.
