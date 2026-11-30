# Social layer contract (frozen 2026-11-30, Wave A)

Builders read this, `backend/init_schema.py` (the schema is the truth) and `CLAUDE.md`. Do not change a
contract file (this file, `backend/init_schema.py`, `tools/mock-pb-r3.mjs`, `js/app.js`, `js/pages/_shared.js`,
`css/` tokens). Need a change? Put it in your return JSON under `contract_requests`.

Decisions (Jean, 2026-11-30): posts, comments and likes are **members only**; the agent API uses **one admin
key** (`UC_AGENT_KEY`, env only, Jean sets it); no stories/reels/video in this build.

## Collections (new or changed)
| Collection | Fields | Who writes | Notes |
|---|---|---|---|
| `posts` (changed) | author, text, image(url, legacy), degree, **likes**, **comments_count**, **hidden**, **tags**, media (≤4 images, 8 MB, thumbs 320x320 / 640x0 / 1080x0), kind (""/"post"/"case"/"announcement"), title | author; **bold = server only** | members only; hidden posts visible to the author only. `kind=announcement` only via agent API |
| `post_likes` | post, user | user (create/delete own) | unique (post,user). Hook recounts `posts.likes` |
| `comments` | post, author, text ≤1000, parent (one-level reply), hidden | author; delete: author or post author | hook recounts `posts.comments_count` |
| `follows` | follower, following | follower | unique; no self-follow; hook refuses if either side blocked the other |
| `saves` | user, post XOR job | owner | private bookmarks |
| `notifications` | user, actor, kind (like, comment, reply, follow, message, mentorship, collab, rsvp, system), text ≤200, post, link (hash route, e.g. `#feed?post=<id>`), read | **hooks only**; owner may set `read` and delete | never notify yourself; never notify across a block |
| `reports` | reporter, post / comment / job / target_user (one), reason (spam, harassment, false_info, privacy, inappropriate, other), note, status (open/actioned/dismissed), resolution | reporter creates; status only via agent API | 3 distinct open reports on one item → item `hidden = true` (hook) |
| `jobs` | poster, title, company, city, remote, kind (job/internship/freelance/thesis), sector, description, apply_url, closes, hidden | poster | members only |
| `agent_audit` | method, path, status, ip, agent, note | agent hook only | superuser only |
| `users` (changed) | + programme, grad_year, tutorial_group (M1 cohort hook) | owner | members only (users list rule) |
| `profiles_deep` (changed) | visibility may be `supporters` → only `@request.auth.supporter = true` members see it (M6) | owner | |

Hashtags: the hook stores lower-case tags without `#`, comma-joined and wrapped in commas (`,finance,berlin,`)
so a filter `tags ~ ",finance,"` matches exactly. Max 10 tags, `[a-z0-9_]{2,30}`.

## Hook behaviour (backend lane B1, file `backend/pb_hooks/uc_social.pb.js`, helpers may be added to `uc_lib.js` at the END only)
- like/unlike, comment create/delete → recount on the post (count query, not +1, so races heal).
- notifications on: like (to post author), comment (to post author), reply (to parent comment author), follow,
  message (to recipient), mentorship request (to mentor), collab request (to `to`), rsvp (to event host).
  De-duplicate likes: at most one unread `like` notification per (user, actor, post).
- block check on like, comment, follow: refuse when the post author / followee blocked the actor.
- report hook: count distinct open reporters per item; at 3 set `hidden = true` (post, comment, job).
- `GET /api/uc/events/{id}/classmates` (member auth): members going (rsvps) who share programme+grad_year or
  tutorial_group with the caller → `{same_tutorial, same_programme_year, names: []}`; `names` only for supporters
  (M6), others get counts.

## Agent API (lane B2, file `backend/pb_hooks/uc_agent.pb.js`)
Auth header `Authorization: Bearer <UC_AGENT_KEY>`. Key unset or shorter than 32 chars → **501**. Wrong key →
**401** (constant-time compare). Every call (also refused ones) → one `agent_audit` row. Rate limit label
`/api/uc/agent/` (init_schema, UC_RATE_LIMITS=1). Never returns emails, phone numbers, tester secrets or tokens.
| Method + path | Does |
|---|---|
| GET `/api/uc/agent/stats` | Friday view: members total, new 7d, active 7d (posted/commented/liked/messaged), posts 7d, comments 7d, mentorships closed 30d, open reports, jobs open |
| GET `/api/uc/agent/members?q=&programme=&grad_year=&tutorial_group=&page=` | id, name, headline, location, programme, grad_year, tutorial_group, role, mentor, supporter, created |
| GET `/api/uc/agent/posts?q=&tag=&hidden=&page=` | id, author name, text (≤500), likes, comments_count, hidden, kind, created |
| POST `/api/uc/agent/posts/{id}/hide` · `/unhide` | moderation |
| GET `/api/uc/agent/reports?status=open` | queue |
| POST `/api/uc/agent/reports/{id}/resolve` `{status: actioned|dismissed, resolution}` | resolve; actioned hides the item |
| POST `/api/uc/agent/announcements` `{title, text}` | creates `posts` kind=announcement by the account `UC_AGENT_AUTHOR` (user id from env); 501 if unset |
| GET `/api/uc/agent/audit?page=` | last calls |
| GET `/api/uc/agent/openapi.json` | **public**, the spec (same as `docs/agent-api.openapi.json`) |

Clients: `tools/uc-agent-mcp.mjs` (stdio MCP for Claude, env `UC_API`, `UC_AGENT_KEY`), the OpenAPI file for
ChatGPT Actions and Gemini function calling, `docs/agent-api.md`.

## Frontend (lanes C1, C2)
- Routes added in `js/app.js` (Wave A): `explore` → `components/explore.html` + `js/pages/explore.js`,
  `notifications` → `components/notifications.html` + `js/pages/notifications.js`. Rail: Explore, Notifications
  (badge `#uc-rail-notif-badge`, unread count; lane C1 fills it via `UCP.onNotif` in its page module or a small
  `js/uc-notif.js`).
- Use `UCP.api`, `esc()`, `UCP.toast`; buttons are `<button>`, links `<a href>`; every click does something
  real or is removed. No localStorage for data that now has a collection (likes, jobs, saved).
- Images: `UC.fileUrl(record, name, thumb)` if present, else `${api}/api/files/<collectionId>/<id>/<name>?thumb=`.
- Test against `node tools/mock-pb.mjs 8099` (now includes r3) and `tools/verify.js`.

## Lane return JSON
`{lane, files_written[], contract_requests[], gate: {command, collected, passed, failed}, open_points[], not_verified[]}`
