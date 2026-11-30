#!/usr/bin/env python3
"""Gate for the social layer (docs/social/CONTRACT.md): posts, post_likes, comments, follows, saves,
notifications, reports, jobs, cohort fields, profiles_deep "supporters" and the classmates route.
Covers the API rules in init_schema.py AND the hooks in pb_hooks/uc_social.pb.js (counters, hashtags,
notifications, block checks, report threshold).
Run: PB_BASE=... PB_TOKEN=<superuser> python3 verify_social.py   (hooks must be loaded)."""
import datetime as dt
import time
import urllib.parse
from vt_common import call, admin_token, Gate, Users

admin = admin_token()
g, users = Gate("social layer"), Users(admin)
C = "/api/collections"
POSTS, LIKES, CMTS = f"{C}/posts/records", f"{C}/post_likes/records", f"{C}/comments/records"
FOLLOWS, SAVES, NOTIF = f"{C}/follows/records", f"{C}/saves/records", f"{C}/notifications/records"
REPORTS, JOBS, BLOCKS = f"{C}/reports/records", f"{C}/jobs/records", f"{C}/blocks/records"
EVENTS, RSVPS, U, DEEP = f"{C}/events/records", f"{C}/rsvps/records", f"{C}/users/records", f"{C}/profiles_deep/records"


def q(filt):
    return "?perPage=200&filter=" + urllib.parse.quote(filt)


def when(days=0, hours=0):
    return (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=days, hours=hours)).strftime("%Y-%m-%d %H:%M:%S.000Z")


def post(who, text, **kw):
    return call("POST", POSTS, {"author": who["id"], "text": text, **kw}, who["token"])


def view_post(pid, who=None):
    return call("GET", f"{POSTS}/{pid}", token=(who or {}).get("token") or admin)


def notifs(who, kind=None, actor=None):
    f = [f'user = "{who["id"]}"']
    if kind:
        f.append(f'kind = "{kind}"')
    if actor:
        f.append(f'actor = "{actor["id"]}"')
    st, r = call("GET", NOTIF + q(" && ".join(f)), token=who["token"])
    return r.get("items", []) if st == 200 else []


def count_reports(target):
    return len(call("GET", REPORTS + q(target), token=admin)[1].get("items", []))


A = users.make("author", verified=True, programme="Economics", grad_year=2019)
B = users.make("bea", programme="Economics", grad_year=2020, tutorial_group="T7")
Cc = users.make("cas", programme="Economics", grad_year=2020, tutorial_group="T12")
D = users.make("dan", programme="Law", grad_year=2018, tutorial_group="T12")
E = users.make("eve", programme="Law", grad_year=2020, tutorial_group="T99")
S = users.make("sup", supporter=True, programme="Economics", grad_year=2020, tutorial_group="T12")
X = users.make("blocked")

# ================================================================ posts: members only, server-owned fields, hashtags
st, p1 = post(A, "Hello #Finance and #berlin again #Finance #x #" + "a" * 31 + " see http://a.b/#frag and &#39;")
g.check("member creates a post (positive control)", st == 200, f"{st} {p1}")
P1 = p1.get("id", "none")
g.check("hashtags extracted lower-case, unique, filtered", p1.get("tags") == ",finance,berlin,", p1.get("tags"))
g.check("new post: likes 0, comments_count 0, hidden false", p1.get("likes") == 0 and p1.get("comments_count") == 0
        and p1.get("hidden") is False, p1)
st, lst = call("GET", POSTS)
g.check("anonymous list of posts returns 0 items", st in (200, 401, 403) and not lst.get("items"), f"{st} {lst.get('totalItems')}")
st, _ = call("GET", f"{POSTS}/{P1}")
g.rejected("anonymous cannot view a post", st)
st, lst = call("GET", POSTS + q(f'id = "{P1}"'), token=B["token"])
g.check("another member lists the post", st == 200 and len(lst.get("items", [])) == 1, st)
for field, val in (("likes", 5), ("comments_count", 7), ("hidden", True), ("tags", ",x,")):
    st, r = post(A, "x", **{field: val})
    g.rejected(f"client cannot set {field} on create", st)
st, _ = post(A, "news", kind="announcement")
g.rejected("kind=announcement refused for members", st)
st, r = post(A, "a #case study", kind="case", title="Case #Supply")
g.check("kind=case allowed; title hashtags count", st == 200 and r.get("tags") == ",supply,case,", f"{st} {r.get('tags')}")
st, _ = post(B, "impersonation", author=A["id"])
g.rejected("member cannot post as someone else", st)
many = " ".join(f"#tag{i:02d}" for i in range(14))
st, r = post(A, many)
g.check("at most 10 hashtags stored", st == 200 and r.get("tags", "").count(",") == 11, r.get("tags"))
for field, val in (("likes", 9), ("comments_count", 9), ("hidden", True), ("tags", ",x,"), ("kind", "announcement")):
    st, _ = call("PATCH", f"{POSTS}/{P1}", {field: val}, A["token"])
    g.rejected(f"author cannot set {field} on update", st)
st, _ = call("PATCH", f"{POSTS}/{P1}", {"text": "hijack"}, B["token"])
g.rejected("non-author cannot edit a post", st)
st, _ = call("DELETE", f"{POSTS}/{P1}", token=B["token"])
g.rejected("non-author cannot delete a post", st)
st, r = call("PATCH", f"{POSTS}/{P1}", {"text": "Now in #Zurich"}, A["token"])
g.check("author edit re-extracts tags", st == 200 and r.get("tags") == ",zurich,", f"{st} {r.get('tags')}")
st, lst = call("GET", POSTS + q('tags ~ ",zurich,"'), token=B["token"])
g.check("filter tags ~ \",zurich,\" finds the post", st == 200 and any(i["id"] == P1 for i in lst.get("items", [])), st)

# ================================================================ likes: unique, recount, notification + dedupe
st, l1 = call("POST", LIKES, {"post": P1, "user": B["id"]}, B["token"])
g.check("member likes a post", st == 200, f"{st} {l1}")
g.check("likes recounted to 1", view_post(P1)[1].get("likes") == 1, view_post(P1)[1].get("likes"))
st, _ = call("POST", LIKES, {"post": P1, "user": B["id"]}, B["token"])
g.rejected("cannot like twice", st)
st, _ = call("POST", LIKES, {"post": P1, "user": Cc["id"]}, B["token"])
g.rejected("cannot like in someone else's name", st)
st, _ = call("POST", LIKES, {"post": P1, "user": B["id"]})
g.rejected("anonymous cannot like", st)
n = notifs(A, "like", B)
g.check("post author gets one like notification", len(n) == 1, len(n))
g.check("like notification links to the post", n and n[0].get("link") == f"#feed?post={P1}" and n[0].get("post") == P1, n[:1])
g.check("notification text has no email", n and "@" not in n[0].get("text", ""), n[:1])
st, _ = call("DELETE", f"{LIKES}/{l1.get('id')}", token=B["token"])
g.check("unlike: likes recounted to 0", st in (200, 204) and view_post(P1)[1].get("likes") == 0, st)
st, l1 = call("POST", LIKES, {"post": P1, "user": B["id"]}, B["token"])
g.check("re-like does not add a second unread like notification", st == 200 and len(notifs(A, "like", B)) == 1, len(notifs(A, "like", B)))
st, _ = call("POST", LIKES, {"post": P1, "user": A["id"]}, A["token"])
g.check("own like counts (likes 2) but never notifies yourself", st == 200 and view_post(P1)[1].get("likes") == 2
        and not notifs(A, "like", A), view_post(P1)[1].get("likes"))

# ================================================================ notifications: hooks only, owner only
st, _ = call("POST", NOTIF, {"user": A["id"], "actor": B["id"], "kind": "system", "text": "fake"}, B["token"])
g.rejected("member cannot create a notification", st)
st, _ = call("POST", NOTIF, {"user": B["id"], "kind": "system", "text": "fake"}, B["token"])
g.rejected("member cannot create a notification for self", st)
nid = n[0]["id"] if n else "none"
st, lst = call("GET", NOTIF + q(f'user = "{A["id"]}"'), token=B["token"])
g.check("another member lists none of the owner's notifications", st == 200 and not lst.get("items"), lst.get("totalItems"))
st, _ = call("GET", f"{NOTIF}/{nid}", token=B["token"])
g.rejected("another member cannot view a notification", st)
st, _ = call("PATCH", f"{NOTIF}/{nid}", {"read": True}, B["token"])
g.rejected("another member cannot mark it read", st)
st, _ = call("PATCH", f"{NOTIF}/{nid}", {"text": "changed"}, A["token"])
g.rejected("owner cannot change the text", st)
st, r = call("PATCH", f"{NOTIF}/{nid}", {"read": True}, A["token"])
g.check("owner marks a notification read", st == 200 and r.get("read") is True, st)
call("DELETE", f"{LIKES}/{l1.get('id')}", token=B["token"])
call("POST", LIKES, {"post": P1, "user": B["id"]}, B["token"])
g.check("after reading, a new like notifies again", len(notifs(A, "like", B)) == 2, len(notifs(A, "like", B)))

# ================================================================ comments: recount, comment + reply notifications
st, c1 = call("POST", CMTS, {"post": P1, "author": B["id"], "text": "Nice"}, B["token"])
g.check("member comments", st == 200, f"{st} {c1}")
C1 = c1.get("id", "none")
g.check("comments_count recounted to 1", view_post(P1)[1].get("comments_count") == 1, view_post(P1)[1].get("comments_count"))
g.check("post author gets a comment notification", len(notifs(A, "comment", B)) == 1, len(notifs(A, "comment", B)))
st, c2 = call("POST", CMTS, {"post": P1, "author": Cc["id"], "text": "Agree", "parent": C1}, Cc["token"])
g.check("reply to a comment", st == 200, f"{st} {c2}")
g.check("parent author gets a reply notification", len(notifs(B, "reply", Cc)) == 1, len(notifs(B, "reply", Cc)))
g.check("post author gets a comment notification for the reply", len(notifs(A, "comment", Cc)) == 1, len(notifs(A, "comment", Cc)))
st, c3 = call("POST", CMTS, {"post": P1, "author": D["id"], "text": "deep", "parent": c2.get("id")}, D["token"])
g.check("reply to a reply hangs under the root comment", st == 200 and c3.get("parent") == C1, c3.get("parent"))
st, r = call("POST", CMTS, {"post": P1, "author": A["id"], "text": "thanks", "parent": C1}, A["token"])
g.check("post author replying: reply to B, no self-notification", st == 200 and len(notifs(B, "reply", A)) == 1
        and not notifs(A, "comment", A), st)
g.check("comments_count recounted to 4", view_post(P1)[1].get("comments_count") == 4, view_post(P1)[1].get("comments_count"))
st, _ = call("POST", CMTS, {"post": P1, "author": B["id"], "text": "x", "hidden": True}, B["token"])
g.rejected("client cannot set hidden on a comment", st)
st, _ = call("POST", CMTS, {"post": P1, "author": A["id"], "text": "x"}, B["token"])
g.rejected("cannot comment in someone else's name", st)
st, p2 = post(B, "other post")
st, _ = call("POST", CMTS, {"post": p2.get("id"), "author": B["id"], "text": "x", "parent": C1}, B["token"])
g.rejected("reply parent must be on the same post", st)
st, _ = call("PATCH", f"{CMTS}/{C1}", {"text": "edited by stranger"}, Cc["token"])
g.rejected("non-author cannot edit a comment", st)
st, _ = call("DELETE", f"{CMTS}/{c3.get('id')}", token=A["token"])
g.check("post author deletes a comment; count 3", st in (200, 204) and view_post(P1)[1].get("comments_count") == 3,
        f"{st} {view_post(P1)[1].get('comments_count')}")
st, _ = call("DELETE", f"{CMTS}/{c2.get('id')}", token=E["token"])
g.rejected("stranger cannot delete a comment", st)

# ================================================================ follows
st, f1 = call("POST", FOLLOWS, {"follower": B["id"], "following": A["id"]}, B["token"])
g.check("member follows another", st == 200, f"{st} {f1}")
fl = notifs(A, "follow", B)
g.check("followee gets a follow notification", len(fl) == 1 and fl[0].get("link") == f"#profile?id={B['id']}", fl[:1])
st, _ = call("POST", FOLLOWS, {"follower": B["id"], "following": A["id"]}, B["token"])
g.rejected("cannot follow twice", st)
st, _ = call("POST", FOLLOWS, {"follower": B["id"], "following": B["id"]}, B["token"])
g.rejected("cannot follow self", st)
st, _ = call("POST", FOLLOWS, {"follower": Cc["id"], "following": A["id"]}, B["token"])
g.rejected("cannot follow in someone else's name", st)

# ================================================================ block checks (like, comment, follow) + no notification across a block
st, _ = call("POST", BLOCKS, {"blocker": A["id"], "blocked": X["id"]}, A["token"])
g.check("A blocks X (setup)", st == 200, st)
st, _ = call("POST", LIKES, {"post": P1, "user": X["id"]}, X["token"])
g.check("blocked member cannot like the blocker's post (403)", st == 403, st)
st, _ = call("POST", CMTS, {"post": P1, "author": X["id"], "text": "hi"}, X["token"])
g.check("blocked member cannot comment on the blocker's post (403)", st == 403, st)
st, _ = call("POST", FOLLOWS, {"follower": X["id"], "following": A["id"]}, X["token"])
g.check("blocked member cannot follow the blocker (403)", st == 403, st)
st, _ = call("POST", FOLLOWS, {"follower": A["id"], "following": X["id"]}, A["token"])
g.check("blocker cannot follow the blocked member either (403)", st == 403, st)
st, px = post(X, "x post")
st, _ = call("POST", LIKES, {"post": px.get("id"), "user": A["id"]}, A["token"])
g.check("blocker may like the blocked member's post (positive control)", st == 200, st)
g.check("...but no notification crosses the block", not notifs(X, "like"), len(notifs(X, "like")))

# ================================================================ notifications for message, mentorship, collab, rsvp
st, _ = call("POST", f"{C}/messages/records", {"sender": B["id"], "recipient": A["id"], "text": "hello"}, B["token"])
call("POST", f"{C}/messages/records", {"sender": B["id"], "recipient": A["id"], "text": "again"}, B["token"])
m = notifs(A, "message", B)
g.check("message: recipient notified once while unread", st == 200 and len(m) == 1, f"{st} {len(m)}")
st, ms = call("POST", f"{C}/mentorships/records", {"mentor": A["id"], "mentee": B["id"], "kind": "mentoring",
                                                    "topic": "career", "status": "requested"}, B["token"])
g.check("mentorship request: mentor notified", st == 200 and len(notifs(A, "mentorship", B)) == 1, f"{st} {ms}")
st, cr = call("POST", f"{C}/collab_requests/records", {"from": Cc["id"], "to": A["id"], "kind": "project",
                                                        "status": "pending"}, Cc["token"])
g.check("collab request: recipient notified", st == 200 and len(notifs(A, "collab", Cc)) == 1, f"{st} {cr}")
st, ev = call("POST", EVENTS, {"title": "Cohort drinks", "start": when(5), "host": A["id"], "city": "Maastricht"}, A["token"])
EV = ev.get("id", "none")
g.check("host creates an event (setup)", st == 200, f"{st} {ev}")
st, _ = call("POST", RSVPS, {"event": EV, "user": B["id"]}, B["token"])
rs = notifs(A, "rsvp", B)
g.check("rsvp: host notified with event link", st == 200 and len(rs) == 1 and rs[0].get("link") == f"#events?id={EV}", rs[:1])
st, _ = call("POST", RSVPS, {"event": EV, "user": X["id"]}, X["token"])
g.check("rsvp by a blocked member: no notification to the host", st == 200 and not notifs(A, "rsvp", X), st)

# ================================================================ saves: private bookmarks
st, s1 = call("POST", SAVES, {"user": B["id"], "post": P1}, B["token"])
g.check("member saves a post", st == 200, f"{st} {s1}")
st, lst = call("GET", SAVES + q(f'user = "{B["id"]}"'), token=A["token"])
g.check("saves are private (others list 0)", st == 200 and not lst.get("items"), lst.get("totalItems"))
st, _ = call("GET", f"{SAVES}/{s1.get('id')}", token=A["token"])
g.rejected("others cannot view a save", st)
st, _ = call("POST", SAVES, {"user": A["id"], "post": P1}, B["token"])
g.rejected("cannot save in someone else's name", st)

# ================================================================ jobs + reports: 3 distinct reporters hide, 2 do not
st, job = call("POST", JOBS, {"poster": A["id"], "title": "Analyst", "company": "Sample Co", "kind": "job"}, A["token"])
JOB = job.get("id", "none")
g.check("member posts a job (setup)", st == 200, f"{st} {job}")
st, _ = call("POST", SAVES, {"user": B["id"], "post": P1, "job": JOB}, B["token"])
g.rejected("a save holds a post XOR a job", st)
st, _ = call("POST", JOBS, {"poster": A["id"], "title": "x", "company": "y", "kind": "job", "hidden": True}, A["token"])
g.rejected("client cannot set hidden on a job", st)
st, pr = post(A, "reportable #post")
PR = pr.get("id", "none")
for who in (B, Cc):
    st, _ = call("POST", REPORTS, {"reporter": who["id"], "post": PR, "reason": "spam"}, who["token"])
    g.check(f"report by {who['id'][:4]} accepted", st == 200, st)
st, _ = call("POST", REPORTS, {"reporter": B["id"], "post": PR, "reason": "spam"}, B["token"])
g.rejected("the same member cannot report the same item twice", st)
g.check("2 reports: post still visible to members", view_post(PR, D)[0] == 200 and view_post(PR)[1].get("hidden") is False,
        view_post(PR)[1].get("hidden"))
st, rp = call("POST", REPORTS, {"reporter": D["id"], "post": PR, "reason": "spam"}, D["token"])
g.check("report stored with status open", st == 200 and rp.get("status") == "open", rp.get("status"))
g.check("3 distinct reporters: post hidden", view_post(PR)[1].get("hidden") is True, view_post(PR)[1].get("hidden"))
g.check("hidden post invisible to members", view_post(PR, D)[0] == 404, view_post(PR, D)[0])
st, lst = call("GET", POSTS + q(f'id = "{PR}"'), token=E["token"])
g.check("hidden post not in members' list", st == 200 and not lst.get("items"), lst.get("totalItems"))
g.check("hidden post still visible to its author", view_post(PR, A)[0] == 200, view_post(PR, A)[0])
st, _ = call("POST", REPORTS, {"reporter": E["id"], "post": PR, "reason": "spam", "status": "dismissed"}, E["token"])
g.rejected("client cannot set a report status", st)
st, _ = call("POST", REPORTS, {"reporter": E["id"], "post": P1, "job": JOB, "reason": "spam"}, E["token"])
g.rejected("a report names exactly one item (two given)", st)
st, _ = call("POST", REPORTS, {"reporter": E["id"], "reason": "spam"}, E["token"])
g.rejected("a report names exactly one item (none given)", st)
st, _ = call("POST", REPORTS, {"reporter": B["id"], "post": P1, "reason": "spam"}, E["token"])
g.rejected("cannot report in someone else's name", st)
st, lst = call("GET", REPORTS + q(f'post = "{PR}"'), token=E["token"])
g.check("reports are private to the reporter", st == 200 and not lst.get("items"), lst.get("totalItems"))
before = view_post(P1)[1].get("comments_count")
for who in (D, E, S):
    call("POST", REPORTS, {"reporter": who["id"], "comment": C1, "reason": "harassment"}, who["token"])
st, cm = call("GET", f"{CMTS}/{C1}", token=admin)
g.check("3 reports hide a comment", cm.get("hidden") is True, cm.get("hidden"))
g.check("hidden comment leaves comments_count", view_post(P1)[1].get("comments_count") == before - 1,
        f"{before} -> {view_post(P1)[1].get('comments_count')}")
g.check("hidden comment invisible to other members", call("GET", f"{CMTS}/{C1}", token=D["token"])[0] == 404)
for who in (B, Cc):
    call("POST", REPORTS, {"reporter": who["id"], "job": JOB, "reason": "false_info"}, who["token"])
g.check("2 reports: job still visible", call("GET", f"{JOBS}/{JOB}", token=E["token"])[0] == 200)
call("POST", REPORTS, {"reporter": D["id"], "job": JOB, "reason": "false_info"}, D["token"])
g.check("3 reports hide a job", call("GET", f"{JOBS}/{JOB}", token=admin)[1].get("hidden") is True
        and call("GET", f"{JOBS}/{JOB}", token=E["token"])[0] == 404)
st, _ = call("POST", REPORTS, {"reporter": B["id"], "target_user": B["id"], "reason": "other"}, B["token"])
g.rejected("cannot report yourself", st)
st, _ = call("POST", REPORTS, {"reporter": B["id"], "target_user": X["id"], "reason": "other"}, B["token"])
g.check("a member can be reported", st == 200, st)

# ================================================================ cohort fields (M1) + profiles_deep supporters (M6)
st, r = call("PATCH", f"{U}/{E['id']}", {"programme": "Data Science", "grad_year": 2021, "tutorial_group": "T3"}, E["token"])
g.check("owner writes programme, grad_year, tutorial_group", st == 200 and r.get("grad_year") == 2021
        and r.get("tutorial_group") == "T3", f"{st} {r}")
st, _ = call("PATCH", f"{U}/{D['id']}", {"programme": "Hijack"}, E["token"])
g.rejected("cohort fields of others are not writable", st)
st, _ = call("PATCH", f"{U}/{E['id']}", {"supporter": True}, E["token"])
g.rejected("member cannot make themself a supporter", st)
st, dp = call("POST", DEEP, {"user": A["id"], "offer": "Sample offer", "visibility": "supporters"}, A["token"])
g.check("owner sets profiles_deep visibility = supporters", st == 200, f"{st} {dp}")
if st == 200:
    st, lst = call("GET", DEEP + q(f'user = "{A["id"]}"'), token=B["token"])
    g.check("supporters-only deep profile hidden from a non-supporter", st == 200 and not lst.get("items"), lst.get("totalItems"))
    g.check("...and not viewable by id", call("GET", f"{DEEP}/{dp['id']}", token=B["token"])[0] == 404)
    g.check("supporter sees it", call("GET", f"{DEEP}/{dp['id']}", token=S["token"])[0] == 200)
    g.check("owner sees it", call("GET", f"{DEEP}/{dp['id']}", token=A["token"])[0] == 200)
    call("DELETE", f"{DEEP}/{dp['id']}", token=A["token"])

# ================================================================ GET /api/uc/events/{id}/classmates
CL = f"/api/uc/events/{EV}/classmates"
st, _ = call("GET", CL)
g.check("classmates: anonymous gets 401", st == 401, st)
call("PATCH", f"{U}/{E['id']}", {"programme": "Law", "grad_year": 2020, "tutorial_group": "T99"}, E["token"])
for who in (Cc, D, E):
    call("POST", RSVPS, {"event": EV, "user": who["id"]}, who["token"])
# going: B (Economics 2020, T7), X, Cc (Economics 2020, T12), D (Law 2018, T12), E (Law 2020, T99)
# caller S (Economics 2020, T12, supporter): programme+year -> B, Cc; tutorial -> Cc, D
st, r = call("GET", CL, token=S["token"])
g.check("supporter: counts per cohort match", st == 200 and r.get("same_programme_year") == 2 and r.get("same_tutorial") == 2, f"{st} {r}")
g.check("supporter: names of the 3 distinct classmates, no emails", sorted(r.get("names", [])) == ["VT bea", "VT cas", "VT dan"]
        and not any("@" in x for x in r.get("names", [])), r.get("names"))
# caller Cc (Economics 2020, T12, not a supporter): programme+year -> B; tutorial -> D (self excluded)
st, r = call("GET", CL, token=Cc["token"])
g.check("non-supporter: counts below 3 hidden (0 + few), names = []", st == 200 and r.get("same_programme_year") == 0
        and r.get("same_tutorial") == 0 and r.get("few") is True and r.get("names") == [], f"{st} {r}")
st, r = call("GET", CL, token=X["token"])
g.check("caller without cohort fields gets zeros", st == 200 and r.get("same_tutorial") == 0 and r.get("same_programme_year") == 0, r)
st, _ = call("GET", "/api/uc/events/doesnotexist123/classmates", token=S["token"])
g.check("classmates: unknown event 404", st == 404, st)

# ================================================================ cleanup
for path in (f"{EVENTS}/{EV}", f"{JOBS}/{JOB}"):
    call("DELETE", path, token=admin)
users.cleanup()
g.done()
