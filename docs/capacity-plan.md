# Capacity plan: 500 and 1,000 concurrent requests (2026-11-30)

**Question:** what does the server need when 500 or 1,000 requests are in flight at once on the signed-in platform?

## How it was measured
- Tool: `tools/load-sim.mjs` (zero dependencies). It creates throwaway members, runs closed-loop virtual users
  with **no think time** (each user sends its next request as soon as the last one answers), then deletes them.
- Target: a real PocketBase 0.39.4 with every UniCircle hook loaded (`backend/pb_hooks`, incl. the social layer
  and the agent API), on Jean's Windows laptop. This is **not** the LMS box: absolute numbers will differ
  there, but the shape (what breaks first) carries over. Rate limits were off (they are opt-in, `UC_RATE_LIMITS=1`).
- Traffic mix per request: feed 40 %, notifications 12 %, like + unlike 10 %, directory 8 %, events 7 %,
  explore search 6 %, comment threads 6 %, new comment 6 %, new post 3 %, follow 2 %.
- 300 members, 60 s per run. Raw JSON reports: `load-500.json`, `load-1000.json` (scratchpad, not committed).

## Results
| In flight | Requests | Throughput | Errors | p50 | p95 | p99 |
|---|---|---|---|---|---|---|
| 500 | 57,742 | 950 req/s | 0 % | 12 ms | 2.7 s | 4.0 s |
| 500, request log at "warn" | 65,179 | 1,074 req/s | 0 % | 11 ms | 2.5 s | 3.9 s |
| 1,000 | 55,967 | 900 req/s | 0 % | 13 ms | 5.7 s | 8.4 s |

Per action at 1,000 in flight: **reads stay fast** (feed p95 304 ms, notifications 496 ms, directory 231 ms,
explore 192 ms). **Writes queue**: like p95 7.8 s, comment 8.9 s, follow 6.5 s, new post 4.0 s.
(The few 400s are expected: a second follow or like of the same item is refused by the unique index.)

## What it means
1. **The limit is writes, not reads.** PocketBase stores everything in SQLite, which takes one write at a time.
   Each like or comment also recounts the post and writes a notification, so one click = 2 to 3 writes.
   The laptop sustained about **300 writes/s**; beyond that, writes wait in line. Nothing failed: 0 errors at
   1,000 in flight; users would only see slow likes and comments.
2. **Translate to people.** A real member sends roughly one request every 5 to 10 seconds. 1,000 requests in
   flight with no think time is therefore in the range of **5,000 to 10,000 members active at the same moment**.
   UniCircle's whole waitlist today is far below that. The current box is enough for the launch phase.
3. **The request log costs about 13 %.** PocketBase logs every request into `auxiliary.db` (70 MB after these runs).

## What the server needs
| Phase | Active at once | Box | Actions |
|---|---|---|---|
| Launch (now) | < 1,000 | current LMS box (shared) | set request log to "warn" and 7 days; switch on `UC_RATE_LIMITS=1`; keep the snapshot backup |
| Growth | 1,000 to 5,000 | dedicated 4 vCPU / 8 GB / NVMe (Hetzner CPX31 class), PocketBase alone on it | same; watch write p95 in Kuma; move notifications to a batched cron if like/comment p95 > 1 s |
| Scale | > 5,000 | split: PocketBase for auth + files, a Postgres-backed API for the feed | a re-architecture, not a setting; decide when the numbers show it |

## Not verified
- The LMS box itself was not loaded (it is shared with the CRM and other services; a production load test needs
  Jean's go and a quiet window; `load-sim.mjs` refuses `unicircle.eu` hosts unless `UC_LOAD_PROD=yes-jean-approved`).
- The Caddy reverse proxy and TLS in front of PocketBase were not in the path.
- Realtime (SSE) connections were not simulated; each open tab holds one, which costs memory, not writes.
- File uploads (images) were not in the mix.
