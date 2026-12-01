#!/usr/bin/env python3
"""Gate for the alumni-office console (backend/pb_hooks/uc_office.pb.js + handlers in uc_agent_lib.js)
and for realtime notifications (the frontend subscribes to `notifications` and `posts` over SSE).

Run:  PB_BASE=... PB_TOKEN=<superuser token> python3 verify_office.py   (no agent key needed)
Checks: a member cannot make themself office_admin; anonymous 401 and plain member 403 on every office route
(refusals audited); an office admin gets stats, breakdown, members (no emails), the CSV export (no emails,
formula cells neutralised), posts, hide/unhide, report resolve and an announcement posted under their own
name (kind announcement, which members cannot set themselves); audit rows carry "office:<id>".
Realtime: the owner receives the notification for a like over SSE, a third member does not; a members-only
post reaches a member's `posts` subscription, an anonymous subscriber gets nothing.
"""
import json, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from vt_common import call, admin_token, Gate, Users, Sse, get_raw

admin = admin_token()
g, users = Gate("alumni-office console + realtime"), Users(admin)
O = "/api/uc/office"
U = "/api/collections/users/records"
POSTS = "/api/collections/posts/records"
REPORTS = "/api/collections/reports/records"
LIKES = "/api/collections/post_likes/records"
AUDIT = "/api/collections/agent_audit/records"
made = []
SECRET = ("email", "tester_secret", "password", "tokenKey", "phone")


def leaks(obj):
    raw = json.dumps(obj)
    return next((k for k in SECRET if f'"{k}"' in raw), None)


off = users.make("office", programme="=HYPERLINK(\"http://x\")", grad_year=2019, tutorial_group="T-1")
mem = users.make("member", programme="M.Sc. Finance", grad_year=2019)
oth = users.make("other", programme="M.Sc. Finance", grad_year=2020)

# --- the flag is server-owned
st, _ = call("PATCH", f"{U}/{mem['id']}", {"office_admin": True}, mem["token"])
g.rejected("member cannot set office_admin on themself", st)
st, r = call("GET", f"{U}/{mem['id']}", token=admin)
g.check("...and the flag stayed false", st == 200 and r.get("office_admin") is False, r.get("office_admin"))
st, r = call("PATCH", f"{U}/{off['id']}", {"office_admin": True}, admin)
g.check("superuser sets office_admin", st == 200 and r.get("office_admin") is True, st)

ROUTES = [("GET", "/stats"), ("GET", "/breakdown"), ("GET", "/members"), ("GET", "/members.csv"), ("GET", "/posts"),
          ("GET", "/reports"), ("POST", "/posts/aaaaaaaaaaaaaaa/hide"), ("POST", "/posts/aaaaaaaaaaaaaaa/unhide"),
          ("POST", "/reports/aaaaaaaaaaaaaaa/resolve"), ("POST", "/announcements")]
for m, p in ROUTES:
    st, _ = call(m, O + p, {} if m == "POST" else None)
    g.check(f"anonymous {m} {p} -> 401", st == 401, st)
    st, _ = call(m, O + p, {} if m == "POST" else None, mem["token"])
    g.check(f"member {m} {p} -> 403", st == 403, st)
st, r = call("GET", AUDIT + "?perPage=1&filter=" + urllib.parse.quote(f'note ~ "office:{mem["id"]}" && status = 403'), token=admin)
g.check("refused member calls are audited with office:<id>", st == 200 and r.get("totalItems", 0) >= len(ROUTES), r.get("totalItems"))

# --- office admin: numbers
st, s = call("GET", O + "/stats", token=off["token"])
g.check("stats 200 with members_total >= 3", st == 200 and s.get("members_total", 0) >= 3, f"{st} {s}")
st, b = call("GET", O + "/breakdown", token=off["token"])
rows = b.get("by_programme_year", []) if st == 200 else []
fin = [x for x in rows if x.get("programme") == "M.Sc. Finance" and x.get("grad_year") == 2019]
g.check("breakdown counts members per programme + year", st == 200 and fin and fin[0]["members"] >= 1, f"{st} {fin}")
g.check("breakdown has active_30d_by_programme", isinstance(b.get("active_30d_by_programme"), list), b.keys() if st == 200 else st)
st, ml = call("GET", O + "/members?perPage=50", token=off["token"])
g.check("members 200, no emails or secrets", st == 200 and ml.get("items") and not leaks(ml), leaks(ml))

# --- CSV export
st, raw, hdr = get_raw(O + "/members.csv", off["token"])
txt = raw.decode("utf-8-sig", "replace") if st == 200 else ""
g.check("members.csv 200 text/csv attachment", st == 200 and "text/csv" in hdr.get("Content-Type", "")
        and "attachment" in hdr.get("Content-Disposition", ""), f"{st} {hdr.get('Content-Type')}")
g.check("CSV has a header and the test members", txt.startswith("id,name,") and mem["id"] in txt and off["id"] in txt, txt[:80])
g.check("CSV has no email addresses", "@example.test" not in txt and "email" not in txt.split("\r\n")[0])
g.check("formula cell neutralised (starts with ')", "'=HYPERLINK" in txt and ",=HYPERLINK" not in txt and '"=HYPERLINK' not in txt,
        [l for l in txt.split("\r\n") if "HYPERLINK" in l][:1])
st, raw, _ = get_raw(O + "/members.csv", mem["token"])
g.check("member cannot download the CSV (403)", st == 403, st)

# --- moderation
st, p = call("POST", POSTS, {"author": mem["id"], "text": "office gate post"}, mem["token"])
pid = p.get("id"); made.append(f"{POSTS}/{pid}")
st, _ = call("POST", f"{O}/posts/{pid}/hide", {"note": "gate"}, off["token"])
g.check("office hides a post", st == 200)
st, _ = call("GET", f"{POSTS}/{pid}", token=oth["token"])
g.check("...other members no longer see it", st == 404, st)
st, _ = call("POST", f"{O}/posts/{pid}/unhide", {}, off["token"])
g.check("office unhides it, members see it again", st == 200 and call("GET", f"{POSTS}/{pid}", token=oth["token"])[0] == 200)
st, rp = call("POST", REPORTS, {"reporter": oth["id"], "post": pid, "reason": "spam"}, oth["token"])
rid = rp.get("id")
if rid:
    made.append(f"{REPORTS}/{rid}")
    st, q = call("GET", O + "/reports", token=off["token"])
    g.check("report queue lists the open report", st == 200 and any(i["id"] == rid for i in q.get("items", [])), st)
    st, r = call("POST", f"{O}/reports/{rid}/resolve", {"status": "actioned", "resolution": "gate"}, off["token"])
    g.check("office resolves (actioned hides the post)", st == 200 and r.get("item_hidden") is True, f"{st} {r}")
    st, _ = call("POST", f"{O}/reports/{rid}/resolve", {"status": "dismissed", "resolution": "again"}, off["token"])
    g.check("second resolve is 409", st == 409, st)
else:
    g.check("report created for the queue test", False, rp)

# race: 10 simultaneous resolves of one report, mixed outcomes -> exactly one wins, the rest 409
st, rp2 = call("POST", REPORTS, {"reporter": oth["id"], "post": pid, "reason": "spam"}, oth["token"])
rid2 = rp2.get("id")
if rid2:
    made.append(f"{REPORTS}/{rid2}")
    def fire(i):
        return call("POST", f"{O}/reports/{rid2}/resolve",
                    {"status": "actioned" if i % 2 else "dismissed", "resolution": f"race {i}"}, off["token"])[0]
    with ThreadPoolExecutor(10) as ex:
        codes = list(ex.map(fire, range(10)))
    g.check("10 parallel resolves: exactly one 200, the rest 409", codes.count(200) == 1 and codes.count(409) == 9, codes)
    call("POST", f"{O}/posts/{pid}/unhide", {}, off["token"])
st, r = call("GET", AUDIT + "?perPage=1&filter=" + urllib.parse.quote('note ~ "office:anonymous" && status = 401'), token=admin)
g.check("anonymous refusals are audited as office:anonymous", st == 200 and r.get("totalItems", 0) >= 1, r.get("totalItems"))

# --- announcement under the office member's own name
st, a = call("POST", O + "/announcements", {"title": "Sample: alumni day", "text": "Sample announcement from the office."}, off["token"])
g.check("office announcement 200, kind announcement", st == 200 and a.get("kind") == "announcement", f"{st} {a}")
if st == 200:
    made.append(f"{POSTS}/{a['id']}")
    st, full = call("GET", f"{POSTS}/{a['id']}", token=admin)
    g.check("...authored by the office member", full.get("author") == off["id"], full.get("author"))
st, _ = call("POST", O + "/announcements", {"title": "", "text": "x"}, off["token"])
g.check("announcement without title -> 400", st == 400, st)
st, _ = call("POST", POSTS, {"author": mem["id"], "text": "fake", "kind": "announcement"}, mem["token"])
g.rejected("a member cannot post kind=announcement directly", st)
st, r = call("GET", AUDIT + "?perPage=1&filter=" + urllib.parse.quote(f'note ~ "office:{off["id"]}" && status = 200'), token=admin)
g.check("office actions audited with office:<id>", st == 200 and r.get("totalItems", 0) >= 8, r.get("totalItems"))

# --- realtime (the frontend's live badge and new-posts pill rely on this)
s_owner, s_other, s_anon = Sse(mem["token"], ["notifications"]), Sse(oth["token"], ["notifications"]), Sse(None, ["posts"])
s_posts = Sse(oth["token"], ["posts"])
ready = all(s.wait_ready() for s in (s_owner, s_other, s_anon, s_posts))
g.check("four SSE clients connected", ready)
st, p2 = call("POST", POSTS, {"author": mem["id"], "text": "realtime gate post"}, mem["token"])
pid2 = p2.get("id"); made.append(f"{POSTS}/{pid2}")
call("POST", LIKES, {"post": pid2, "user": oth["id"]}, oth["token"])
ev = s_owner.wait_for(lambda e: e[0] == "notifications" and e[1].get("action") == "create")
g.check("owner receives the like notification live", ev is not None and ev[1]["record"].get("user") == mem["id"], ev)
g.check("another member receives no one else's notification", s_other.wait_for(lambda e: e[0] == "notifications", 2) is None)
evp = s_posts.wait_for(lambda e: e[0] == "posts" and e[1].get("record", {}).get("id") == pid2)
g.check("a member's posts subscription sees the new post", evp is not None)
g.check("an anonymous posts subscription sees nothing (members only)", s_anon.wait_for(lambda e: e[0] == "posts", 1) is None)
for s in (s_owner, s_other, s_anon, s_posts):
    s.close()

users.cleanup(made)
g.done()
