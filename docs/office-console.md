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

## Supporters (M6, Wave G)
Supporter = the server-owned flag `users.supporter`. Supporters see classmates by name on events and read
extended profiles shared with supporters only. **No payment in the app:** the office sends an invoice and switches it on.

| Step | Where | Route / rule |
|---|---|---|
| Member asks | own profile, card "Supporter" (`js/pages/profile-supporter.js`) | create in `supporter_requests` (note ≤ 500 characters). Hook `uc_supporter.pb.js`: members only, not when already a supporter, one open request per member (also a partial UNIQUE index). The member cannot set `status` or `resolution`. |
| Office decides | console, "Supporter requests" | `GET supporter-requests?status=open\|granted\|declined\|all`, `POST supporter-requests/{id}/decide` `{decision: grant\|decline, resolution}`. Decline needs a reason. Decided once (second try = 409). |
| Office sets it directly | console, "Current supporters" → End support | `GET supporters?q=`, `POST members/{id}/supporter` `{supporter: true\|false, note}`. Closes an open request. |

The member gets a notification in both cases ("You are now a UniCircle supporter. Thank you!" or the reason).

## Alumni roster: import and dedup (M7, Wave G)
The office's own list of alumni (from the university's records), compared with who is already a member.
Collection `alumni_roster`, **server only** (no API rule; only the office routes read it).

- **Import** (`POST roster/import`, `{rows: [...], batch}`): CSV file (≤ 5 MB) or pasted text in the console.
  Header row required, with a `name` column; also read: email/e-mail, programme/program, grad_year/year/graduation year, city.
  Comma or semicolon, quotes, BOM handled. The browser sends 500 rows per call; total roster cap 50,000.
- **No email address is stored.** Only `sha256(lowercased email)` and the domain (e.g. `maastrichtuniversity.nl`).
  The hash is used to match members and to skip duplicates; no output ever contains the email or the hash.
- **Status per row:** `member` (email hash equals a member's email) · `possible` (same name, and same year when both have one)
  · `new`. Duplicates (same email hash, or same name + programme + year without email) are skipped, inside the file and against the roster.
  Each row gets a `dedup_key` (the email hash, or a SHA-256 of name|programme|year) with a UNIQUE index, and one import
  runs in one write transaction, so parallel imports cannot store a person twice or pass the 50,000-row cap.
  Cells must be text (a number is fine for the year); invisible and direction-changing characters are removed.
- **Result:** received / added / members / possible / duplicates / unusable, with the CSV line number of each unusable row (first 20).
- **Search and remove:** `GET roster?status=&q=&page=`, `GET roster/summary` (totals and coverage %), `POST roster/{id}/remove`.

Before importing real alumni data the university and UniCircle need a data processing agreement (DPA).

Tests: `backend/verify_supporter_roster.py` (66 checks: 401/403 + audit on every new route, member attacks on the
request, 10 parallel requests = one open, 10 parallel decisions = one winner, roster counts, dedup, re-import adds 0,
no email or hash in any output, members cannot read `alumni_roster`, the database holds only 64-hex hashes).
`backend/verify_attack_waveg.py` (85 executed attacks from a fresh-context attacker: privilege, data exposure, input,
parallel imports and decisions, logic).

Known and accepted for now: an office admin can tell whether an address belongs to a member (import it, see
`members: 1`), and can grant supporter to themself (audited). Both need the office role, which only a superuser gives.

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
1. Run `init_schema.py` against production (adds `office_admin`; Wave G adds `supporter_requests` and `alumni_roster`).
2. Copy `uc_office.pb.js`, `uc_supporter.pb.js` and the new `uc_agent_lib.js` to `/opt/unicircle/pb_hooks`, restart PocketBase.
3. Set `office_admin` for each office staff member in the admin UI.
4. Deploy the site (drift check first).
