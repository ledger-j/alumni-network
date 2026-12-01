# Alumni-office console (`#office`, M7)

The page the alumni office (group A, the buyer) uses inside the app: how the network is doing this week,
who is in it by programme and year, the report queue, post moderation, announcements and a member export.

## Who can open it
- A signed-in member whose `users.office_admin` is `true`. Only a superuser can set it (PocketBase admin UI
  → `users` → the member → `office_admin`). Members cannot set it on themselves: the users update rule
  refuses the field (`NO_SERVER` in `backend/init_schema.py`).
- The rail shows "Alumni office" only for those members. Everyone else who opens `#office` sees a short notice
  and the page sends no office requests. The server checks the flag again on every call, so editing the
  browser's stored user does not help (403).

## What it does (all routes under `/api/uc/office/`, file `backend/pb_hooks/uc_office.pb.js`)
| Section | Route | Notes |
|---|---|---|
| Weekly numbers | `GET stats` | members, new and active this week, posts, comments, mentorships closed (30 days), open reports, open jobs. Same numbers as the agent API. |
| Members by programme and year | `GET breakdown` | members per programme and graduation year; members active in the last 30 days per programme (posted, commented, liked or RSVP'd). |
| Report queue | `GET reports`, `POST reports/{id}/resolve` | "Hide the item" = `actioned` (hides the reported post, comment or job), "Dismiss" = `dismissed`. A reason (1–300 characters) is stored with the report. A report can be resolved once (second try = 409). |
| Posts | `GET posts?q=&hidden=`, `POST posts/{id}/hide`, `/unhide` | Search by text; filter hidden or visible. |
| Announcement | `POST announcements` | Posted in the feed under the office member's own name, `kind = announcement` (pinned notice). Members cannot post that kind themselves. |
| Export | `GET members` (JSON), `GET members.csv` | Columns: id, name, headline, location, programme, grad_year, tutorial_group, role, mentor, supporter, created. **No email addresses, phone numbers or secrets.** Cells starting with `= + - @` get a leading `'` so a spreadsheet never runs them as formulas. At most 20,000 rows. |

## Audit
Every office call, refused ones included, is a row in `agent_audit` with the note `office:<member id> …`.
Superusers read it in the admin UI or through the agent API (`GET /api/uc/agent/audit`).

## Live updates (same release)
The bell badge and a "N new posts · show" button on the feed now update over PocketBase realtime (SSE)
instead of polling every 60 seconds. The browser subscribes to `notifications` and `posts` with the member's
own token; the collection rules decide what reaches whom (only your own notifications; posts members only).
If the realtime connection fails, the old 60-second poll takes over.

## Tests
`backend/verify_office.py` (51 checks: flag server-owned, 401/403 on every route, numbers, CSV without emails and
with formulas neutralised, hide/unhide, resolve + 409, 10 parallel resolves = exactly one winner, announcement author, audit incl. office:anonymous, realtime delivery and isolation).

## Switching it on in production (Jean)
1. Run `init_schema.py` against production (adds `office_admin`).
2. Copy `uc_office.pb.js` and the new `uc_agent_lib.js` to `/opt/unicircle/pb_hooks`, restart PocketBase.
3. Set `office_admin` for each office staff member in the admin UI.
4. Deploy the site (drift check first).
