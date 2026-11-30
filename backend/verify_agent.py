#!/usr/bin/env python3
"""Gate for the admin agent API (backend/pb_hooks/uc_agent.pb.js + uc_agent_lib.js).

Run:  PB_BASE=... PB_TOKEN=<superuser token> [UC_AGENT_KEY=<same key as the server>]
      [UC_AGENT_AUTHOR=<same value as the server>] python3 verify_agent.py
Always: GET /api/uc/agent/openapi.json is public, parses, is OpenAPI 3.1 and equals docs/agent-api.openapi.json
(when the file is next to this repo); a member token never opens the API; refused calls write agent_audit rows;
members cannot read agent_audit.
If the server answers 501 (no UC_AGENT_KEY on the server, e.g. CI): every route is switched off (501).
Otherwise (needs UC_AGENT_KEY here too): missing/short/wrong key 401; right key 200 for stats, members, posts,
reports, audit; no emails or secrets in any answer; perPage capped at 50; hide/unhide removes/restores a post
for other members; report resolve (actioned hides the post, dismissed does not, a second resolve is 409);
announcement posted as UC_AGENT_AUTHOR (or 501 when this run has no UC_AGENT_AUTHOR and the server neither).
Throwaway members, posts and reports are deleted at the end; audit rows stay (they are the log).
"""
import json, os, time, urllib.parse
from vt_common import call, admin_token, Gate, Users

admin = admin_token()
g, users = Gate("admin agent API"), Users(admin)
A = "/api/uc/agent"
AUDIT = "/api/collections/agent_audit/records"
POSTS = "/api/collections/posts/records"
REPORTS = "/api/collections/reports/records"
made_posts, made_reports = [], []
stamp = users.stamp
SECRET_KEYS = ("email", "tester_secret", "password", "passwordHash", "tokenKey", "token", "phone")


def audit_count(flt):
    st, r = call("GET", AUDIT + "?perPage=1&filter=" + urllib.parse.quote(flt), token=admin)
    return r.get("totalItems", -1) if st == 200 else -1


def leaks(obj, extra=()):
    """Return the first forbidden key or value found anywhere in obj."""
    raw = json.dumps(obj)
    for k in SECRET_KEYS:
        if f'"{k}"' in raw:
            return k
    for v in extra:
        if v and v in raw:
            return v
    return None


def bearer(k):
    return "Bearer " + k


# --- public spec (both modes)
st, spec = call("GET", f"{A}/openapi.json")
g.check("openapi.json is public (200, no key)", st == 200, st)
g.check("openapi.json is OpenAPI 3.1 with bearer auth",
        str(spec.get("openapi", "")).startswith("3.1") and "bearerAuth" in spec.get("components", {}).get("securitySchemes", {}),
        spec.get("openapi"))
doc = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "agent-api.openapi.json")
if os.path.exists(doc):
    with open(doc, encoding="utf-8") as f:
        g.check("served spec == docs/agent-api.openapi.json", json.load(f) == spec, "re-sync SPEC in uc_agent_lib.js")
paths = spec.get("paths", {})
g.check("spec lists every agent route", all(p in paths for p in (
    f"{A}/stats", f"{A}/members", f"{A}/posts", f"{A}/posts/{{id}}/hide", f"{A}/posts/{{id}}/unhide",
    f"{A}/reports", f"{A}/reports/{{id}}/resolve", f"{A}/announcements", f"{A}/audit")), sorted(paths))

m1, m2 = users.make("agent_a"), users.make("agent_b")
st, _ = call("GET", AUDIT, token=m1["token"])
g.rejected("a member cannot read agent_audit", st)

# --- mode detection
before501 = audit_count("status = 501")
st, r = call("GET", f"{A}/stats", token=bearer("probe-" + "x" * 40))
if st == 501:
    print("  (server has no UC_AGENT_KEY: checking the switched-off path)")
    g.check("stats -> 501 when the key is not set", True)
    g.check("501 message says switched off", "not switched on" in str(r.get("message", "")), r)
    codes = [call(meth, f"{A}{p}", body, bearer("probe-" + "x" * 40))[0] for meth, p, body in (
        ("GET", "/members", None), ("GET", "/posts", None), ("POST", "/posts/abcdefghijklmno/hide", {}),
        ("GET", "/reports", None), ("POST", "/reports/abcdefghijklmno/resolve", {"status": "dismissed", "resolution": "x"}),
        ("POST", "/announcements", {"title": "t", "text": "t"}), ("GET", "/audit", None))]
    g.check("every keyed route -> 501", codes == [501] * 7, codes)
    st, _ = call("GET", f"{A}/stats", token=m1["token"])
    g.check("member token -> 501 too (nothing opens the API)", st == 501, st)
    after = audit_count("status = 501")
    g.check("refused calls are audited (9 rows)", before501 >= 0 and after - before501 == 9, f"{before501} -> {after}")
    users.cleanup(); g.done()

key = os.environ.get("UC_AGENT_KEY", "")
if len(key) < 32:
    g.check("UC_AGENT_KEY (32+ chars) must be set here: the server has the API on", False, f"server answered {st}")
    users.cleanup(); g.done()
g.check("bogus key -> 401", st == 401, st)

# --- refused calls
before401 = audit_count("status = 401")
refused = [
    ("no header", None),
    ("empty bearer", "Bearer "),
    ("short key", bearer(key[:8])),
    ("wrong key, same length", bearer(key[:-1] + ("A" if key[-1] != "A" else "B"))),
    ("key with extra char", bearer(key + "x")),
    ("key without Bearer scheme", key),
    ("member token as is", m1["token"]),
    ("member token as Bearer", bearer(m1["token"])),
]
for label, tok in refused:
    st, r = call("GET", f"{A}/stats", token=tok)
    g.check(f"{label} -> 401", st == 401, st)
st, r = call("GET", f"{A}/members", token=bearer(key.upper() if key.upper() != key else key.lower()))
g.check("key compare is case-sensitive -> 401", st == 401, st)
after401 = audit_count("status = 401")
g.check(f"refused calls are audited ({len(refused) + 1} new 401 rows)", after401 - before401 == len(refused) + 1,
        f"{before401} -> {after401}")
st, rows = call("GET", AUDIT + "?perPage=20&sort=-created", token=admin)
g.check("audit rows never contain the key", st == 200 and key not in json.dumps(rows), st)
K = bearer(key)

# --- stats
st, s = call("GET", f"{A}/stats", token=K)
want = ("members_total", "members_new_7d", "members_active_7d", "posts_7d", "comments_7d",
        "mentorships_closed_30d", "reports_open", "jobs_open")
g.check("stats -> 200 with every number", st == 200 and all(isinstance(s.get(k), int) for k in want), f"{st} {s}")
g.check("stats counts the new members", s.get("members_total", 0) >= 2 and s.get("members_new_7d", 0) >= 2, s)

# --- members
prog = f"VT Prog {stamp}"
call("PATCH", f"/api/collections/users/records/{m1['id']}",
     {"programme": prog, "grad_year": 2019, "tutorial_group": f"TG{stamp[-4:]}", "headline": "Agent test"}, admin)
st, ml = call("GET", f"{A}/members?programme=" + urllib.parse.quote(prog), token=K)
items = ml.get("items", [])
g.check("members filter by programme -> exactly the member", st == 200 and [i.get("id") for i in items] == [m1["id"]], f"{st} {ml}")
it = items[0] if items else {}
g.check("member item has the contract fields", all(k in it for k in (
    "id", "name", "headline", "location", "programme", "grad_year", "tutorial_group", "role", "mentor", "supporter", "created")), it)
st, ml2 = call("GET", f"{A}/members?q=VT%20agent_&grad_year=2019&tutorial_group=TG{stamp[-4:]}", token=K)
g.check("members q + grad_year + tutorial_group", st == 200 and [i.get("id") for i in ml2.get("items", [])] == [m1["id"]], ml2)
st, ml3 = call("GET", f"{A}/members?perPage=500", token=K)
g.check("perPage is capped at 50", st == 200 and ml3.get("perPage") == 50 and len(ml3.get("items", [])) <= 50, ml3.get("perPage"))
bad = leaks([ml, ml2, ml3], extra=("@example.test",))
g.check("member answers carry no email / secret / token", bad is None, bad)
st, _ = call("GET", f"{A}/members?grad_year=abc", token=K)
g.check("bad grad_year -> 400", st == 400, st)

# --- posts: hide / unhide
st, p = call("POST", POSTS, {"author": m1["id"], "text": f"agent gate post {stamp} " + "y" * 700}, m1["token"])
g.check("member creates a post", st == 200, f"{st} {p}")
pid = p.get("id", "")
if pid: made_posts.append(pid)
st, s2 = call("GET", f"{A}/stats", token=K)
g.check("stats: the post makes its author active and counts in posts_7d",
        s2.get("members_active_7d", 0) >= s.get("members_active_7d", 0) + 1 and s2.get("posts_7d", 0) >= s.get("posts_7d", 0) + 1,
        f"{s} -> {s2}")
st, pl = call("GET", f"{A}/posts?q=" + urllib.parse.quote(f"agent gate post {stamp}"), token=K)
pi = (pl.get("items") or [{}])[0]
g.check("agent lists the post", st == 200 and pi.get("id") == pid, f"{st} {pl}")
g.check("post text cut to 500 and author name given", len(pi.get("text", "")) <= 500 and pi.get("author_name") == "VT agent_a", pi)
g.check("post answers carry no email / secret", leaks(pl, extra=("@example.test",)) is None, leaks(pl))
st, h = call("POST", f"{A}/posts/{pid}/hide", {"note": "gate"}, K)
g.check("hide -> 200, hidden true", st == 200 and h.get("hidden") is True, f"{st} {h}")
st, _ = call("GET", f"{POSTS}/{pid}", token=m2["token"])
g.check("hidden post is gone for other members", st == 404, st)
st, lst = call("GET", POSTS + "?filter=" + urllib.parse.quote(f"id='{pid}'"), token=m2["token"])
g.check("hidden post absent from member list", st == 200 and lst.get("totalItems") == 0, lst.get("totalItems"))
st, _ = call("GET", f"{POSTS}/{pid}", token=m1["token"])
g.check("author still sees the hidden post", st == 200, st)
st, hl = call("GET", f"{A}/posts?hidden=true&q=" + urllib.parse.quote(f"agent gate post {stamp}"), token=K)
g.check("agent posts?hidden=true finds it", st == 200 and [i.get("id") for i in hl.get("items", [])] == [pid], hl)
st, u = call("POST", f"{A}/posts/{pid}/unhide", {}, K)
g.check("unhide -> 200, hidden false", st == 200 and u.get("hidden") is False, f"{st} {u}")
st, _ = call("GET", f"{POSTS}/{pid}", token=m2["token"])
g.check("unhidden post is back for other members", st == 200, st)
st, _ = call("POST", f"{A}/posts/zzzzzzzzzzzzzzz/hide", {}, K)
g.check("hide unknown post -> 404", st == 404, st)
st, _ = call("GET", f"{A}/posts?tag=" + urllib.parse.quote("bad tag!"), token=K)
g.check("bad tag -> 400", st == 400, st)

# --- reports
st, rp = call("POST", REPORTS, {"reporter": m2["id"], "post": pid, "reason": "spam", "note": "gate"}, m2["token"])
g.check("member files a report", st == 200, f"{st} {rp}")
rid = rp.get("id", "")
if rid: made_reports.append(rid)
st, rl = call("GET", f"{A}/reports?perPage=50", token=K)
mine = [i for i in rl.get("items", []) if i.get("id") == rid]
if not mine and rl.get("totalItems", 0) > 50:      # older open reports on a busy server: look at the last page
    last = (rl["totalItems"] + 49) // 50
    st, rl = call("GET", f"{A}/reports?perPage=50&page={last}", token=K)
    mine = [i for i in rl.get("items", []) if i.get("id") == rid]
ri = mine[0] if mine else {}
g.check("open report in the queue", st == 200 and ri.get("item_type") == "post" and ri.get("item_id") == pid, f"{st} {ri}")
g.check("report answers carry no email / secret", leaks(rl, extra=("@example.test",)) is None, leaks(rl))
st, _ = call("POST", f"{A}/reports/{rid}/resolve", {"status": "maybe", "resolution": "x"}, K)
g.check("resolve with a bad status -> 400", st == 400, st)
st, _ = call("POST", f"{A}/reports/{rid}/resolve", {"status": "actioned", "resolution": ""}, K)
g.check("resolve without resolution -> 400", st == 400, st)
st, rr = call("POST", f"{A}/reports/{rid}/resolve", {"status": "actioned", "resolution": "spam, hidden by gate"}, K)
g.check("resolve actioned -> 200", st == 200 and rr.get("status") == "actioned" and rr.get("item_hidden") is True, f"{st} {rr}")
st, _ = call("GET", f"{POSTS}/{pid}", token=m2["token"])
g.check("actioned report hid the post for members", st == 404, st)
st, _ = call("POST", f"{A}/reports/{rid}/resolve", {"status": "dismissed", "resolution": "again"}, K)
g.check("second resolve -> 409", st == 409, st)
st, cur = call("GET", f"{REPORTS}/{rid}", token=admin)
g.check("report stored as actioned with resolution", cur.get("status") == "actioned" and cur.get("resolution") == "spam, hidden by gate", cur)
call("POST", f"{A}/posts/{pid}/unhide", {}, K)
st, rp2 = call("POST", REPORTS, {"reporter": m1["id"], "post": pid, "reason": "other"}, m1["token"])
rid2 = rp2.get("id", "")
if rid2: made_reports.append(rid2)
st, rd = call("POST", f"{A}/reports/{rid2}/resolve", {"status": "dismissed", "resolution": "fine"}, K)
st2, _ = call("GET", f"{POSTS}/{pid}", token=m2["token"])
g.check("dismissed report leaves the post visible", st == 200 and rd.get("status") == "dismissed" and st2 == 200, f"{st} {st2}")
st, _ = call("POST", f"{A}/reports/zzzzzzzzzzzzzzz/resolve", {"status": "dismissed", "resolution": "x"}, K)
g.check("resolve unknown report -> 404", st == 404, st)

# --- announcements
author_env = os.environ.get("UC_AGENT_AUTHOR", "").strip()
st, an = call("POST", f"{A}/announcements", {"title": f"Gate {stamp}", "text": "Agent gate announcement"}, K)
if st == 501:
    g.check("announcement 501 only when no UC_AGENT_AUTHOR is configured", not author_env, f"run has UC_AGENT_AUTHOR but server said {an}")
else:
    aid = an.get("id", "")
    if aid: made_posts.append(aid)
    g.check("announcement -> 200, kind announcement", st == 200 and an.get("kind") == "announcement", f"{st} {an}")
    st, rec = call("GET", f"{POSTS}/{aid}?expand=author", token=admin)
    au = rec.get("expand", {}).get("author", {})
    if author_env:
        g.check("announcement author == UC_AGENT_AUTHOR", author_env in (au.get("id"), au.get("email")), au.get("id"))
    st, seen = call("GET", f"{POSTS}/{aid}", token=m2["token"])
    g.check("members see the announcement", st == 200 and seen.get("kind") == "announcement", st)
    st, _ = call("POST", f"{A}/announcements", {"title": "", "text": "x"}, K)
    g.check("announcement without title -> 400", st == 400, st)
    st, _ = call("POST", f"{A}/announcements", {"title": "t", "text": "x" * 5001}, K)
    g.check("announcement text over 5000 -> 400", st == 400, st)
st, _ = call("POST", POSTS, {"author": m1["id"], "text": "fake", "kind": "announcement"}, m1["token"])
g.rejected("a member cannot post kind=announcement directly", st)

# --- audit endpoint
st, al = call("GET", f"{A}/audit?perPage=50", token=K)
pathsseen = {i.get("path") for i in al.get("items", [])}
g.check("audit -> 200 with recent calls", st == 200 and f"{A}/posts/{pid}/hide" in pathsseen and f"{A}/reports/{rid}/resolve" in pathsseen, f"{st} {sorted(pathsseen)[:6]}")
g.check("audit rows have method/status/ip/agent", all(k in (al.get("items") or [{}])[0] for k in ("method", "path", "status", "ip", "agent", "note")), al.get("items", [{}])[:1])
g.check("audit answer never contains the key", key not in json.dumps(al), "key leaked")

for rid_ in made_reports:
    call("DELETE", f"{REPORTS}/{rid_}", token=admin)
for pid_ in made_posts:
    call("DELETE", f"{POSTS}/{pid_}", token=admin)
users.cleanup()
g.done()
