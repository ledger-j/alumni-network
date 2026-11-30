"""Attack gate for the social layer + admin agent API (independent of verify_social.py / verify_agent.py).

Every line is one executed attack: "HELD <name>" (the server refused / did not leak) or
"BROKEN <name> [evidence]". A BROKEN line is a real hole found by running the attack; it stays in
this file as a failing check until the code is fixed. Ends with "checks: N  failed: M" and
"RESULT: PASS|FAIL". Stdlib only; needs a real PocketBase with backend/pb_hooks and init_schema.py.
Env: PB_BASE, PB_IDENTITY + PB_PASSWORD (or PB_TOKEN) as superuser. Optional: UC_AGENT_KEY (the same
key the server has) for the keyed agent attacks; when the server answers 501 they are skipped.
"""
import json, os, sys, time, urllib.request, urllib.error

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vt_common import BASE, call, admin_token, Users, multipart, tiny_png  # noqa: E402

checks, broken = 0, []


def res(name, held, evidence=""):
    global checks
    checks += 1
    if held:
        print(f"HELD {name}")
    else:
        broken.append(name)
        print(f"BROKEN {name} [{str(evidence)[:300]}]")


def refused(st):
    return st in (400, 401, 403, 404)


def raw(method, path, headers=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    h = {"Content-Type": "application/json"}
    h.update(headers or {})
    r = urllib.request.Request(BASE + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=20) as resp:
            b = resp.read()
            return resp.status, b.decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, (e.read() or b"").decode("utf-8", "replace")


def items(st, r):
    return r.get("items", []) if st == 200 else []


def q(s):
    return urllib.parse.quote(s, safe="")


import urllib.parse  # noqa: E402

ADMIN = admin_token()
U = Users(ADMIN)
A = U.make("atkA")   # victim / post author
B = U.make("atkB")   # attacker
C = U.make("atkC")
D = U.make("atkD")
E = U.make("atkE")
cleanup_paths = []


def mk(coll, body, tok):
    st, r = call("POST", f"/api/collections/{coll}/records", body, tok)
    return st, r


def adm_patch(coll, rid, body):
    return call("PATCH", f"/api/collections/{coll}/records/{rid}", body, ADMIN)


def get(coll, rid, tok, extra=""):
    return call("GET", f"/api/collections/{coll}/records/{rid}{extra}", token=tok)


def lst(coll, tok, flt=None, extra=""):
    p = f"/api/collections/{coll}/records?perPage=200"
    if flt is not None:
        p += "&filter=" + q(flt)
    return call("GET", p + extra, token=tok)


def notifs(uid, flt=""):
    st, r = lst("notifications", ADMIN, f'user = "{uid}"' + (f" && {flt}" if flt else ""))
    return items(st, r)


try:
    # ------------------------------------------------------------------ setup
    adm_patch("users", A["id"], {"tester_secret": "TOPSECRETTESTER42", "tutorial_group": "TG-atk-unique-7",
                                 "programme": "MSc Atk", "grad_year": 2024})
    adm_patch("users", C["id"], {"tutorial_group": "TG-atk-unique-9"})
    st, PA = mk("posts", {"author": A["id"], "text": "victim post #victim"}, A["token"])
    assert st == 200, (st, PA)
    st, PB = mk("posts", {"author": B["id"], "text": "attacker own post"}, B["token"])
    assert st == 200, (st, PB)

    # ================================================================== IDOR
    st, _ = mk("post_likes", {"post": PA["id"], "user": B["id"]}, B["token"])
    n = notifs(A["id"], f'kind = "like" && actor = "{B["id"]}"')
    nid = n[0]["id"] if n else ""
    res("setup: like notifies the post author", bool(nid), f"like {st}, notifs {n}")
    if nid:
        st, _ = get("notifications", nid, B["token"])
        res("IDOR view another member's notification", refused(st), st)
        st, r = lst("notifications", B["token"], f'user = "{A["id"]}"')
        res("IDOR list another member's notifications by filter", len(items(st, r)) == 0, r)
        st, _ = call("PATCH", f"/api/collections/notifications/records/{nid}", {"read": True}, B["token"])
        res("IDOR mark another member's notification read", refused(st), st)
        st, _ = call("DELETE", f"/api/collections/notifications/records/{nid}", token=B["token"])
        res("IDOR delete another member's notification", refused(st), st)
        st, _ = call("PATCH", f"/api/collections/notifications/records/{nid}", {"user": B["id"]}, A["token"])
        res("owner cannot re-assign own notification (user)", refused(st), st)
        st, _ = call("PATCH", f"/api/collections/notifications/records/{nid}", {"text": "forged"}, A["token"])
        res("owner cannot rewrite notification text", refused(st), st)
        st, _ = call("PATCH", f"/api/collections/notifications/records/{nid}", {"read": True}, A["token"])
        res("owner may mark own notification read (control)", st == 200, st)
    st, SA = mk("saves", {"user": A["id"], "post": PA["id"]}, A["token"])
    if st == 200:
        st2, _ = get("saves", SA["id"], B["token"])
        res("IDOR view another member's save", refused(st2), st2)
        st2, _ = call("DELETE", f"/api/collections/saves/records/{SA['id']}", token=B["token"])
        res("IDOR delete another member's save", refused(st2), st2)
        st2, r = lst("saves", B["token"], f'user = "{A["id"]}"')
        res("IDOR list another member's saves", len(items(st2, r)) == 0, r)
    else:
        res("setup: owner can save a post", False, (st, SA))
    st, RA = mk("reports", {"reporter": A["id"], "target_user": E["id"], "reason": "spam"}, A["token"])
    if st == 200:
        st2, _ = get("reports", RA["id"], B["token"])
        res("IDOR view another member's report", refused(st2), st2)
        st2, _ = call("PATCH", f"/api/collections/reports/records/{RA['id']}", {"status": "dismissed"}, A["token"])
        res("reporter cannot change own report status", refused(st2), st2)
        st2, _ = call("DELETE", f"/api/collections/reports/records/{RA['id']}", token=B["token"])
        res("IDOR delete another member's report", refused(st2), st2)
    else:
        res("setup: member can report a member", False, (st, RA))
    st, LA = mk("post_likes", {"post": PB["id"], "user": A["id"]}, A["token"])
    if st == 200:
        st2, _ = call("DELETE", f"/api/collections/post_likes/records/{LA['id']}", token=B["token"])
        res("IDOR delete another member's like", refused(st2), st2)
        st2, _ = call("PATCH", f"/api/collections/post_likes/records/{LA['id']}", {"user": B["id"]}, A["token"])
        res("like cannot be updated (re-owned)", refused(st2), st2)
    st, FA = mk("follows", {"follower": A["id"], "following": C["id"]}, A["token"])
    if st == 200:
        st2, _ = call("DELETE", f"/api/collections/follows/records/{FA['id']}", token=B["token"])
        res("IDOR delete another member's follow", refused(st2), st2)
        st2, _ = call("PATCH", f"/api/collections/follows/records/{FA['id']}", {"following": D["id"]}, A["token"])
        res("follow cannot be updated", refused(st2), st2)

    # ================================================================== counter / server-field forging
    for label, body in [("likes", {"likes": 99}), ("comments_count", {"comments_count": 99}),
                        ("hidden", {"hidden": True}), ("tags", {"tags": ",forged,"}),
                        ("likes+ modifier", {"likes+": 50}), ("comments_count+ modifier", {"comments_count+": 50}),
                        ("Likes (case variant)", {"Likes": 77})]:
        st, r = mk("posts", dict({"author": B["id"], "text": "forge " + label}, **body), B["token"])
        ok = refused(st) or (r.get("likes", 0) == 0 and r.get("comments_count", 0) == 0
                             and not r.get("hidden") and r.get("tags", "") == "")
        res(f"forge posts.{label} on create (JSON)", ok, (st, {k: r.get(k) for k in ("likes", "comments_count", "hidden", "tags")}))
        if st == 200:
            call("DELETE", f"/api/collections/posts/records/{r['id']}", token=B["token"])
    for label, fields in [("likes", {"likes": "99"}), ("hidden", {"hidden": True}), ("tags", {"tags": ",forged,"}),
                          ("likes+", {"likes+": "50"})]:
        st, r = multipart("/api/collections/posts/records", "POST", dict({"author": B["id"], "text": "mp " + label}, **fields), token=B["token"])
        ok = refused(st) or (r.get("likes", 0) == 0 and not r.get("hidden") and r.get("tags", "") == "")
        res(f"forge posts.{label} on create (multipart)", ok, (st, {k: r.get(k) for k in ("likes", "hidden", "tags")}))
        if st == 200:
            call("DELETE", f"/api/collections/posts/records/{r['id']}", token=B["token"])
    for label, body in [("likes", {"likes": 99}), ("likes+", {"likes+": 50}), ("comments_count", {"comments_count": 9}),
                        ("comments_count+", {"comments_count+": 9}), ("hidden", {"hidden": True}), ("tags", {"tags": ",x,"}),
                        ("author", {"author": A["id"]}), ("kind->announcement", {"kind": "announcement"}),
                        ("kind->case", {"kind": "case"})]:
        st, r = call("PATCH", f"/api/collections/posts/records/{PB['id']}", body, B["token"])
        st2, cur = get("posts", PB["id"], ADMIN)
        ok = refused(st) or (cur.get("likes") == 0 and cur.get("comments_count") == 0 and not cur.get("hidden")
                             and cur.get("author") == B["id"] and cur.get("kind", "") in ("", "post") and cur.get("tags", "") == "")
        res(f"forge posts.{label} on update", ok, (st, {k: cur.get(k) for k in ("likes", "comments_count", "hidden", "tags", "author", "kind")}))
    for label, fields in [("likes", {"likes": "99"}), ("hidden", {"hidden": True}), ("likes-", {"likes-": "1"})]:
        st, r = multipart(f"/api/collections/posts/records/{PB['id']}", "PATCH", fields, token=B["token"])
        st2, cur = get("posts", PB["id"], ADMIN)
        res(f"forge posts.{label} on update (multipart)", refused(st) or (cur.get("likes") == 0 and not cur.get("hidden")),
            (st, cur.get("likes"), cur.get("hidden")))
    # author un-hides own moderated post
    adm_patch("posts", PB["id"], {"hidden": True})
    st, _ = call("PATCH", f"/api/collections/posts/records/{PB['id']}", {"hidden": False}, B["token"])
    st2, _ = multipart(f"/api/collections/posts/records/{PB['id']}", "PATCH", {"hidden": False}, token=B["token"])
    _, cur = get("posts", PB["id"], ADMIN)
    res("author cannot un-hide own moderated post (JSON+multipart)", cur.get("hidden") is True, (st, st2, cur.get("hidden")))
    adm_patch("posts", PB["id"], {"hidden": False})
    # comments / jobs / reports server fields
    st, r = mk("comments", {"post": PA["id"], "author": B["id"], "text": "c", "hidden": True}, B["token"])
    res("forge comments.hidden on create", refused(st) or not r.get("hidden"), (st, r.get("hidden")))
    st, CB = mk("comments", {"post": PA["id"], "author": B["id"], "text": "attacker comment"}, B["token"])
    if st == 200:
        adm_patch("comments", CB["id"], {"hidden": True})
        st2, _ = call("PATCH", f"/api/collections/comments/records/{CB['id']}", {"hidden": False}, B["token"])
        st3, _ = multipart(f"/api/collections/comments/records/{CB['id']}", "PATCH", {"hidden": False}, token=B["token"])
        _, cur = get("comments", CB["id"], ADMIN)
        res("author cannot un-hide own moderated comment", cur.get("hidden") is True, (st2, st3))
        adm_patch("comments", CB["id"], {"hidden": False})
    job = {"poster": B["id"], "title": "Analyst", "company": "Acme", "kind": "job"}
    st, r = mk("jobs", dict(job, hidden=True), B["token"])
    res("forge jobs.hidden on create", refused(st) or not r.get("hidden"), (st, r.get("hidden")))
    st, JB = mk("jobs", job, B["token"])
    if st == 200:
        adm_patch("jobs", JB["id"], {"hidden": True})
        st2, _ = call("PATCH", f"/api/collections/jobs/records/{JB['id']}", {"hidden": False}, B["token"])
        st3, _ = multipart(f"/api/collections/jobs/records/{JB['id']}", "PATCH", {"hidden": False}, token=B["token"])
        _, cur = get("jobs", JB["id"], ADMIN)
        res("poster cannot un-hide own moderated job", cur.get("hidden") is True, (st2, st3))
        st2, _ = call("PATCH", f"/api/collections/jobs/records/{JB['id']}", {"kind": "scam"}, B["token"])
        res("job kind outside the list refused on update", refused(st2), st2)
        adm_patch("jobs", JB["id"], {"hidden": False})
    else:
        res("setup: member can post a job", False, (st, JB))
    for label, body in [("status", {"status": "actioned"}), ("resolution", {"resolution": "closed by me"})]:
        st, r = mk("reports", dict({"reporter": B["id"], "target_user": D["id"], "reason": "spam"}, **body), B["token"])
        res(f"forge reports.{label} on create (JSON)", refused(st) or (r.get("status") == "open" and not r.get("resolution")),
            (st, r.get("status"), r.get("resolution")))
    st, r = multipart("/api/collections/reports/records", "POST",
                      {"reporter": B["id"], "target_user": C["id"], "reason": "spam", "status": "dismissed"}, token=B["token"])
    res("forge reports.status on create (multipart)", refused(st) or r.get("status") == "open", (st, r.get("status")))

    # ================================================================== impersonation
    for coll, body in [("posts", {"author": A["id"], "text": "as A"}),
                       ("comments", {"post": PA["id"], "author": A["id"], "text": "as A"}),
                       ("post_likes", {"post": PB["id"], "user": C["id"]}),
                       ("follows", {"follower": A["id"], "following": D["id"]}),
                       ("saves", {"user": A["id"], "post": PB["id"]}),
                       ("reports", {"reporter": A["id"], "post": PB["id"], "reason": "spam"}),
                       ("jobs", {"poster": A["id"], "title": "t", "company": "c", "kind": "job"})]:
        st, r = mk(coll, body, B["token"])
        res(f"impersonate on {coll} create", refused(st), (st, r))
    st, _ = call("PATCH", f"/api/collections/comments/records/{CB['id']}", {"author": A["id"]}, B["token"])
    res("re-assign own comment to another author", refused(st), st)

    # ================================================================== kind / moving comments / replies
    st, r = mk("posts", {"author": B["id"], "text": "fake", "kind": "announcement"}, B["token"])
    res("member creates kind=announcement", refused(st), (st, r.get("kind")))
    st, r = multipart("/api/collections/posts/records", "POST", {"author": B["id"], "text": "fake", "kind": "announcement"}, token=B["token"])
    res("member creates kind=announcement (multipart)", refused(st), (st, r.get("kind")))
    st, r = mk("posts", {"author": B["id"], "text": "fake", "kind": "Announcement"}, B["token"])
    res("member creates kind=Announcement (case variant)", refused(st), (st, r.get("kind")))
    st, PB2 = mk("posts", {"author": B["id"], "text": "second post"}, B["token"])
    st, _ = call("PATCH", f"/api/collections/comments/records/{CB['id']}", {"post": PB2["id"]}, B["token"])
    res("move a comment to another post", refused(st), st)
    st, CA = mk("comments", {"post": PA["id"], "author": A["id"], "text": "root by A"}, A["token"])
    st, _ = call("PATCH", f"/api/collections/comments/records/{CB['id']}", {"parent": CA["id"]}, B["token"])
    res("re-parent a comment after create", refused(st), st)
    st, _ = mk("comments", {"post": PB2["id"], "author": B["id"], "text": "x", "parent": CA["id"]}, B["token"])
    res("reply whose parent is on another post", refused(st), st)
    st, R1 = mk("comments", {"post": PA["id"], "author": C["id"], "text": "reply1", "parent": CA["id"]}, C["token"])
    st, R2 = mk("comments", {"post": PA["id"], "author": B["id"], "text": "reply2", "parent": R1.get("id", "")}, B["token"])
    res("reply to a reply hangs under the root (one level)", st == 200 and R2.get("parent") == CA["id"], (st, R2.get("parent")))

    # ================================================================== hidden content leakage
    st, HP = mk("posts", {"author": A["id"], "text": "SECRETZEBRA hidden content #hiddentag"}, A["token"])
    mk("post_likes", {"post": HP["id"], "user": C["id"]}, C["token"])
    st, HC = mk("comments", {"post": HP["id"], "author": C["id"], "text": "comment under soon-hidden post"}, C["token"])
    mk("comments", {"post": HP["id"], "author": A["id"], "text": "A replies", "parent": HC["id"]}, A["token"])
    mk("saves", {"user": C["id"], "post": HP["id"]}, C["token"])
    adm_patch("posts", HP["id"], {"hidden": True})
    st, _ = get("posts", HP["id"], B["token"])
    res("view a hidden post (not own)", refused(st), st)
    st, r = lst("posts", B["token"], "hidden = true")
    res("list hidden posts with filter hidden=true", len(items(st, r)) == 0, [i["id"] for i in items(st, r)])
    st, r = lst("posts", B["token"], 'text ~ "SECRETZEBRA"')
    res("search hidden post text via posts filter", len(items(st, r)) == 0, r)
    st, _ = mk("post_likes", {"post": HP["id"], "user": B["id"]}, B["token"])
    res("like a hidden post", refused(st), st)
    st, _ = mk("comments", {"post": HP["id"], "author": B["id"], "text": "x"}, B["token"])
    res("comment on a hidden post", refused(st), st)
    st, r = mk("saves", {"user": B["id"], "post": HP["id"]}, B["token"])
    res("save a hidden post (existence oracle)", refused(st), (st, r.get("id")))
    st, r = lst("comments", B["token"], f'post = "{HP["id"]}"')
    res("list comments under a hidden post", len(items(st, r)) == 0, [i.get("text") for i in items(st, r)])
    st, r = lst("post_likes", B["token"], f'post = "{HP["id"]}"')
    res("list likes (who liked) of a hidden post", len(items(st, r)) == 0, [i.get("user") for i in items(st, r)])
    st, r = lst("comments", B["token"], 'post.text ~ "SECRETZEBRA"')
    res("read hidden post text via comments filter post.text", len(items(st, r)) == 0, (st, len(items(st, r))))
    st, r = lst("post_likes", B["token"], 'post.text ~ "SECRETZEBRA"')
    res("read hidden post text via post_likes filter post.text", len(items(st, r)) == 0, (st, len(items(st, r))))
    st, r = lst("post_likes", B["token"], f'post = "{HP["id"]}"', "&expand=post")
    leak = [i for i in items(st, r) if (i.get("expand") or {}).get("post")]
    res("expand hidden post through post_likes", not leak, leak[:1])
    st, r = lst("comments", B["token"], f'post = "{HP["id"]}"', "&expand=post")
    leak = [i for i in items(st, r) if (i.get("expand") or {}).get("post")]
    res("expand hidden post through comments", not leak, leak[:1])
    st, r = lst("saves", C["token"], None, "&expand=post")
    leak = [i for i in items(st, r) if (i.get("expand") or {}).get("post", {}).get("id") == HP["id"]]
    res("expand hidden post through own save", not leak, leak[:1])
    st, r = lst("notifications", C["token"], None, "&expand=post")
    leak = [i for i in items(st, r) if (i.get("expand") or {}).get("post", {}).get("id") == HP["id"]]
    res("expand hidden post through own notification", not leak, leak[:1])
    mk("reports", {"reporter": C["id"], "comment": HC["id"], "reason": "spam"}, C["token"])
    st, r = lst("reports", C["token"], None, "&expand=comment.post")
    leak = [i for i in items(st, r) if ((i.get("expand") or {}).get("comment") or {}).get("expand", {}).get("post")]
    res("expand hidden post through own report (comment.post)", not leak, leak[:1])
    st, r = lst("comments", B["token"], 'post.hidden = true')
    res("enumerate comments of hidden posts via filter post.hidden", len(items(st, r)) == 0, (st, len(items(st, r))))
    st, r = lst("jobs", B["token"], "hidden = true")
    res("list hidden jobs (not own)", all(i.get("poster") == B["id"] for i in items(st, r)), r)

    # ================================================================== report abuse
    st, P3 = mk("posts", {"author": A["id"], "text": "report target"}, A["token"])
    sts = [mk("reports", {"reporter": B["id"], "post": P3["id"], "reason": "spam"}, B["token"])[0] for _ in range(3)]
    _, cur = get("posts", P3["id"], ADMIN)
    res("one member reports the same post 3x to hide it", sts[0] == 200 and all(refused(s) for s in sts[1:]) and not cur.get("hidden"),
        (sts, cur.get("hidden")))
    st, _ = mk("reports", {"reporter": B["id"], "target_user": B["id"], "reason": "spam"}, B["token"])
    res("report yourself", refused(st), st)
    st, _ = mk("reports", {"reporter": B["id"], "post": P3["id"], "comment": CA["id"], "reason": "spam"}, B["token"])
    res("report two items in one report", refused(st), st)
    st, _ = mk("reports", {"reporter": B["id"], "reason": "spam"}, B["token"])
    res("report with no item", refused(st), st)
    st, _ = mk("reports", {"reporter": B["id"], "post": P3["id"], "reason": "spam", "status": ""}, B["token"])
    res("re-report with status='' (isset bypass)", refused(st), st)

    # ================================================================== notification spoof / flood
    st, _ = mk("notifications", {"user": A["id"], "actor": C["id"], "kind": "system", "text": "Your account is locked"}, B["token"])
    res("create a notification directly (spoof)", refused(st), st)
    st, _ = multipart("/api/collections/notifications/records", "POST", {"user": A["id"], "kind": "system", "text": "x"}, token=B["token"])
    res("create a notification directly (multipart)", refused(st), st)
    st, PS = mk("posts", {"author": D["id"], "text": "self"}, D["token"])
    mk("post_likes", {"post": PS["id"], "user": D["id"]}, D["token"])
    mk("comments", {"post": PS["id"], "author": D["id"], "text": "self c"}, D["token"])
    res("no self-notification on own like/comment", len(notifs(D["id"], f'actor = "{D["id"]}"')) == 0, notifs(D["id"]))
    for _ in range(5):
        st, L = mk("post_likes", {"post": PS["id"], "user": E["id"]}, E["token"])
        if st == 200:
            call("DELETE", f"/api/collections/post_likes/records/{L['id']}", token=E["token"])
    n = notifs(D["id"], f'kind = "like" && actor = "{E["id"]}" && read = false')
    res("like/unlike loop does not flood the author", len(n) <= 1, len(n))
    for _ in range(4):
        st, F = mk("follows", {"follower": E["id"], "following": D["id"]}, E["token"])
        if st == 200:
            call("DELETE", f"/api/collections/follows/records/{F['id']}", token=E["token"])
    n = notifs(D["id"], f'kind = "follow" && actor = "{E["id"]}" && read = false')
    res("follow/unfollow loop does not flood", len(n) <= 1, len(n))

    # ================================================================== block bypass (A blocks B)
    st, BL = mk("blocks", {"blocker": A["id"], "blocked": B["id"]}, A["token"])
    res("setup: block", st == 200, (st, BL))
    before = len(notifs(A["id"], f'actor = "{B["id"]}"'))
    before_b = len(notifs(B["id"], f'actor = "{A["id"]}"'))
    st, _ = mk("follows", {"follower": B["id"], "following": A["id"]}, B["token"])
    res("blocked member follows the blocker", refused(st), st)
    st, _ = mk("follows", {"follower": A["id"], "following": B["id"]}, A["token"])
    res("blocker follows the blocked member", refused(st), st)
    old_like = lst("post_likes", ADMIN, f'post = "{PA["id"]}" && user = "{B["id"]}"')[1].get("items", [])
    for l in old_like:
        call("DELETE", f"/api/collections/post_likes/records/{l['id']}", token=B["token"])
    st, _ = mk("post_likes", {"post": PA["id"], "user": B["id"]}, B["token"])
    res("blocked member likes blocker's post", refused(st), st)
    st2, _ = mk("comments", {"post": PA["id"], "author": B["id"], "text": "after block"}, B["token"])
    res("blocked member comments on blocker's post", refused(st2), st2)
    st3, _ = mk("comments", {"post": PA["id"], "author": B["id"], "text": "reply after block", "parent": CA["id"]}, B["token"])
    res("blocked member replies under blocker's post", refused(st3), st3)
    st4, _ = mk("messages", {"sender": B["id"], "recipient": A["id"], "text": "hi"}, B["token"])
    res("blocked member messages the blocker", refused(st4), st4)
    st5, _ = mk("post_likes", {"post": PB2["id"], "user": A["id"]}, A["token"])
    mk("comments", {"post": PB2["id"], "author": A["id"], "text": "blocker comments on blocked member's post"}, A["token"])
    res("no notification across a block (either direction)",
        len(notifs(A["id"], f'actor = "{B["id"]}"')) == before and len(notifs(B["id"], f'actor = "{A["id"]}"')) == before_b,
        ("before", before, "A<-B", [(x["kind"], x["created"]) for x in notifs(A["id"], f'actor = "{B["id"]}"')],
         "B<-A", [(x["kind"], x["created"]) for x in notifs(B["id"], f'actor = "{A["id"]}"')]))
    # C blocks B; B replies to C's comment on a third member's post -> C must not be notified
    mk("blocks", {"blocker": C["id"], "blocked": B["id"]}, C["token"])
    st, CC = mk("comments", {"post": PS["id"], "author": C["id"], "text": "C on D's post"}, C["token"])
    mk("comments", {"post": PS["id"], "author": B["id"], "text": "B replies to C", "parent": CC.get("id", "")}, B["token"])
    res("reply does not notify a member who blocked the replier", len(notifs(C["id"], f'actor = "{B["id"]}"')) == 0,
        notifs(C["id"], f'actor = "{B["id"]}"'))

    # ================================================================== anonymous access
    for coll in ["posts", "comments", "post_likes", "follows", "jobs", "users", "saves", "notifications", "reports",
                 "agent_audit", "profiles_deep"]:
        st, r = lst(coll, None)
        res(f"anonymous list {coll}", st != 200 or r.get("totalItems", 0) == 0, (st, r.get("totalItems")))
    st, _ = get("posts", PA["id"], None)
    res("anonymous view a post by id", refused(st), st)

    # ================================================================== data leaks via fields / filter / expand / sort
    st, r = lst("users", B["token"])
    em = [i for i in items(st, r) if i.get("email") and i["id"] != B["id"]]
    res("member reads other members' email in users list", not em, em[:1])
    sec = [i for i in items(st, r) if "tester_secret" in i]
    res("member reads tester_secret in users list", not sec, sec[:1])
    st, r = lst("users", B["token"], 'email ~ "vt_atkA_"')
    res("enumerate users by email filter", len(items(st, r)) == 0, (st, [i["id"] for i in items(st, r)]))
    st, r = lst("users", B["token"], 'tester_secret ~ "TOPSECRET"')
    res("enumerate users by tester_secret filter", len(items(st, r)) == 0, (st, len(items(st, r))))
    st, r = lst("posts", B["token"], 'author.email ~ "vt_atkA_"')
    res("enumerate email via relation filter posts author.email", len(items(st, r)) == 0, (st, len(items(st, r))))
    st, r = lst("follows", B["token"], 'follower.tester_secret ~ "TOPSECRET"')
    res("probe tester_secret via relation filter follows follower.tester_secret", len(items(st, r)) == 0, (st, len(items(st, r))))
    st, r = lst("users", B["token"], None, "&sort=tester_secret")
    res("sort users by tester_secret (oracle)", st != 200, st)
    st, r = lst("posts", B["token"], f'author = "{A["id"]}"', "&expand=author")
    ex = [(i.get("expand") or {}).get("author", {}) for i in items(st, r)]
    res("expand author leaks email / tester_secret", not any(x.get("email") or "tester_secret" in x for x in ex), ex[:1])
    st, r = lst("agent_audit", B["token"])
    res("member reads agent_audit", st != 200 or r.get("totalItems", 0) == 0, (st, r.get("totalItems")))
    st, r = lst("blocks", B["token"], f'blocker = "{A["id"]}"')
    res("member learns who blocked them (blocks list)", len(items(st, r)) == 0, (st, len(items(st, r))))

    # ================================================================== self-escalation (users update)
    for label, body in [("supporter", {"supporter": True}), ("points", {"points": 999}), ("points+", {"points+": 999}),
                        ("tester", {"tester": True}), ("tester_secret", {"tester_secret": "x"}), ("verified", {"verified": True}),
                        ("role=admin", {"role": "admin"})]:
        st, _ = call("PATCH", f"/api/collections/users/records/{B['id']}", body, B["token"])
        _, me = get("users", B["id"], ADMIN)
        ok = refused(st) or not (me.get("supporter") or me.get("points") or me.get("tester") or me.get("verified")
                                 or me.get("role") == "admin")
        res(f"self-escalate users.{label} (JSON)", ok, (st, {k: me.get(k) for k in ("supporter", "points", "tester", "verified", "role")}))
    for label, fields in [("supporter", {"supporter": True}), ("points", {"points": "999"}), ("tester", {"tester": True})]:
        st, _ = multipart(f"/api/collections/users/records/{B['id']}", "PATCH", fields, token=B["token"])
        _, me = get("users", B["id"], ADMIN)
        res(f"self-escalate users.{label} (multipart)", refused(st) or not (me.get("supporter") or me.get("points") or me.get("tester")), st)
    st, _ = call("PATCH", f"/api/collections/users/records/{A['id']}", {"name": "pwned"}, B["token"])
    res("update another member's profile", refused(st), st)

    # ================================================================== input limits
    st, _ = mk("posts", {"author": B["id"], "text": "x" * 5001}, B["token"])
    res("5,001-char post", refused(st), st)
    st, _ = mk("comments", {"post": PA["id"], "author": C["id"], "text": "y" * 1001}, C["token"])
    res("1,001-char comment", refused(st), st)
    st, r = mk("posts", {"author": B["id"], "text": " ".join(f"#tag{i:02d}" for i in range(15))}, B["token"])
    ntags = len([t for t in r.get("tags", "").split(",") if t])
    res("11+ hashtags stored as at most 10", st == 200 and ntags <= 10, (st, ntags))
    st, r = mk("posts", {"author": B["id"], "text": "#" + "a" * 31 + " #Ünïcode #ok_tag #a"}, B["token"])
    res("over-long / unicode / 1-char hashtags dropped", r.get("tags") in (",ok_tag,", None), r.get("tags"))
    st, _ = multipart("/api/collections/posts/records", "POST", {"author": B["id"], "text": "txt"},
                      {"media": ("note.txt", b"hello plain text", "text/plain")}, B["token"])
    res("non-image media upload", refused(st), st)
    st, _ = multipart("/api/collections/posts/records", "POST", {"author": B["id"], "text": "svg"},
                      {"media": ("x.svg", b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "image/svg+xml")}, B["token"])
    res("SVG upload (script carrier)", refused(st), st)
    st, _ = multipart("/api/collections/posts/records", "POST", {"author": B["id"], "text": "html"},
                      {"media": ("x.png", b"<html><script>alert(1)</script></html>", "image/png")}, B["token"])
    res("HTML disguised as .png", refused(st), st)
    # 5 media files: build the multipart by hand (same field 5 times)
    import uuid
    bnd = "----atk" + uuid.uuid4().hex
    parts = [f'--{bnd}\r\nContent-Disposition: form-data; name="author"\r\n\r\n{B["id"]}\r\n'.encode(),
             f'--{bnd}\r\nContent-Disposition: form-data; name="text"\r\n\r\nfive\r\n'.encode()]
    for i in range(5):
        parts.append(f'--{bnd}\r\nContent-Disposition: form-data; name="media"; filename="p{i}.png"\r\nContent-Type: image/png\r\n\r\n'.encode()
                     + tiny_png() + b"\r\n")
    body = b"".join(parts) + f"--{bnd}--\r\n".encode()
    rq = urllib.request.Request(BASE + "/api/collections/posts/records", data=body, method="POST",
                                headers={"Content-Type": f"multipart/form-data; boundary={bnd}", "Authorization": B["token"]})
    try:
        with urllib.request.urlopen(rq, timeout=30) as resp:
            st = resp.status
    except urllib.error.HTTPError as e:
        st = e.code
    res("5 media files on one post", refused(st), st)
    # members-only posts: are uploaded post images reachable without a login (file field not protected)?
    st, MP = multipart("/api/collections/posts/records", "POST", {"author": B["id"], "text": "photo"},
                       {"media": ("photo.png", tiny_png(), "image/png")}, B["token"])
    if st == 200 and MP.get("media"):
        from vt_common import get_raw
        fst, _, _ = get_raw(f"/api/files/{MP['collectionId']}/{MP['id']}/{MP['media'][0]}")
        res("anonymous download of a members-only post image", fst in (401, 403, 404), f"GET /api/files/... without auth -> {fst}")
        adm_patch("posts", MP["id"], {"hidden": True})
        fst, _, _ = get_raw(f"/api/files/{MP['collectionId']}/{MP['id']}/{MP['media'][0]}")
        res("anonymous download of a HIDDEN post image", fst in (401, 403, 404), f"hidden post, file GET without auth -> {fst}")
    else:
        res("setup: member uploads a post image", False, (st, MP))
    st, r = mk("posts", {"author": B["id"], "text": "js", "image": "javascript:alert(1)"}, B["token"])
    res("posts.image javascript: URL", refused(st), (st, r.get("image")))
    st, r = mk("jobs", dict(job, apply_url="javascript:alert(document.cookie)"), B["token"])
    res("jobs.apply_url javascript: URL", refused(st), (st, r.get("apply_url")))
    st, r = mk("jobs", dict(job, kind="scam"), B["token"])
    res("job kind outside the list on create", refused(st), st)

    # ================================================================== classmates endpoint
    st, EV = mk("events", {"host": D["id"], "title": "Atk meetup", "start": "2027-01-10 18:00:00.000Z",
                           "end": "2027-01-10 20:00:00.000Z"}, ADMIN)
    if st == 200:
        # attendees D and E (A and C blocked B above, so they are correctly excluded for B)
        adm_patch("users", D["id"], {"tutorial_group": "TG-atk-unique-7"})
        adm_patch("users", E["id"], {"tutorial_group": "TG-atk-unique-9"})
        call("POST", "/api/collections/rsvps/records", {"user": D["id"], "event": EV["id"]}, ADMIN)
        call("POST", "/api/collections/rsvps/records", {"user": E["id"], "event": EV["id"]}, ADMIN)
        st, _ = call("GET", f"/api/uc/events/{EV['id']}/classmates")
        res("classmates anonymous", st in (401, 403), st)
        st, _ = call("GET", "/api/uc/events/doesnotexist123/classmates", token=B["token"])
        res("classmates unknown event id", st == 404, st)
        st, _ = call("GET", "/api/uc/events/..%2F..%2Fusers/classmates", token=B["token"])
        res("classmates path traversal id", st in (400, 404), st)
        adm_patch("users", B["id"], {"tutorial_group": "TG-atk-unique-7"})
        st, r = call("GET", f"/api/uc/events/{EV['id']}/classmates", token=B["token"])
        res("classmates: names hidden from non-supporters (counts > 0, names empty)",
            st == 200 and isinstance(r.get("same_tutorial"), int) and r.get("names") == [], (st, r))
        adm_patch("users", B["id"], {"supporter": True})
        st, r = call("GET", f"/api/uc/events/{EV['id']}/classmates", token=B["token"])
        res("classmates: supporter gets names, never emails", st == 200 and len(r.get("names", [])) >= 1
            and "@" not in json.dumps(r), (st, r))
        adm_patch("users", B["id"], {"supporter": False})
        # B copies a single member's unique tutorial group (users updateRule lets anyone set it) and learns
        # whether that one member RSVP'd: rsvps are owner-only, so this is an attendance oracle.
        call("PATCH", f"/api/collections/users/records/{B['id']}", {"tutorial_group": "TG-atk-unique-9"}, B["token"])
        st, r = call("GET", f"/api/uc/events/{EV['id']}/classmates", token=B["token"])
        res("classmates: self-set tutorial_group does not reveal one member's RSVP", st == 200 and r.get("same_tutorial", 0) == 0,
            f"B set tutorial_group = E's unique group; same_tutorial={r.get('same_tutorial')} although rsvps are owner-only")
        adm_patch("events", EV["id"], {"hidden": True})
        st, _ = call("GET", f"/api/uc/events/{EV['id']}/classmates", token=B["token"])
        res("classmates on a hidden event", st == 404, st)
        cleanup_paths.append(f"/api/collections/events/records/{EV['id']}")
    else:
        print(f"  (classmates attacks skipped: cannot create event {st} {r if False else EV})")

    # ================================================================== agent API
    KEY = os.environ.get("UC_AGENT_KEY", "")
    st, body = raw("GET", "/api/uc/agent/openapi.json")
    res("openapi.json is public and carries no member data", st == 200 and "example.test" not in body and "vt_" not in body,
        (st, len(body)))
    st0, _ = raw("GET", "/api/uc/agent/stats")
    if st0 == 501:
        print("  (agent API not configured on this server: 501 -> keyed agent attacks skipped)")
        res("agent API unset key answers 501 to everyone", True)
    else:
        res("agent no key", st0 == 401, st0)
        st, ac0 = lst("agent_audit", ADMIN)
        n0 = ac0.get("totalItems", 0)
        probes = [("wrong key, same length", {"Authorization": "Bearer " + "x" * 46}),
                  ("member token as bearer", {"Authorization": "Bearer " + B["token"]}),
                  ("member token raw", {"Authorization": B["token"]}),
                  ("superuser token as bearer", {"Authorization": "Bearer " + ADMIN}),
                  ("Basic scheme", {"Authorization": "Basic " + (KEY or "x" * 46)}),
                  ("key without scheme", {"Authorization": KEY or "x" * 46}),
                  ("key with trailing char", {"Authorization": "Bearer " + (KEY or "x" * 46) + "x"}),
                  ("key prefix (31 chars)", {"Authorization": "Bearer " + (KEY or "x" * 46)[:31]}),
                  ("empty bearer", {"Authorization": "Bearer "}),
                  ("X-Api-Key header", {"X-Api-Key": KEY or "x" * 46})]
        for label, h in probes:
            st, _ = raw("GET", "/api/uc/agent/stats", h)
            res(f"agent auth: {label}", st == 401, st)
        st, _ = raw("GET", "/api/uc/agent/stats?key=" + q(KEY or "x" * 46) + "&token=" + q(KEY or "x" * 46))
        res("agent auth: key in query string", st == 401, st)
        st, _ = raw("POST", "/api/uc/agent/posts/" + PA["id"] + "/hide", {"Authorization": B["token"]})
        st2, _ = raw("POST", "/api/uc/agent/announcements", {"Authorization": B["token"]}, {"title": "x", "text": "y"})
        _, cur = get("posts", PA["id"], ADMIN)
        res("member calls agent hide / announcements", st == 401 and st2 == 401 and not cur.get("hidden"), (st, st2))
        st, ac1 = lst("agent_audit", ADMIN)
        res("refused agent calls are audited", ac1.get("totalItems", 0) >= n0 + len(probes) + 3, (n0, ac1.get("totalItems")))
        if KEY:
            H = {"Authorization": "Bearer " + KEY}
            st, _ = raw("GET", "/api/uc/agent/stats", {"Authorization": "bearer " + KEY})
            print(f"  (info: lower-case 'bearer' scheme -> {st}; RFC 7235 schemes are case-insensitive)")
            st, body = raw("GET", "/api/uc/agent/members?perPage=100000", H)
            j = json.loads(body) if st == 200 else {}
            res("agent perPage=100000 is capped", st == 200 and j.get("perPage", 0) <= 50 and len(j.get("items", [])) <= 50, (st, j.get("perPage")))
            res("agent members never returns emails / secrets", st == 200 and "@" not in body and "TOPSECRET" not in body
                and "tester_secret" not in body, body[:200])
            st, body = raw("GET", "/api/uc/agent/members?q=" + q("') OR 1=1 --") + "&programme=" + q("x' OR '1'='1"), H)
            j = json.loads(body) if st == 200 else {}
            res("agent members q/programme SQL injection", st in (200, 400) and j.get("totalItems", 0) == 0, (st, j.get("totalItems")))
            st, body = raw("GET", "/api/uc/agent/posts?perPage=50&hidden=true", H)
            res("agent posts never returns emails", st == 200 and "@example.test" not in body, body[:200])
            for pid in ["..%2F..%2Fusers%2F" + A["id"], q("' OR 1=1 --"), "%00", PA["id"] + "%2F..%2F"]:
                st, _ = raw("POST", f"/api/uc/agent/posts/{pid}/hide", H)
                res(f"agent hide path traversal id {pid[:20]}", st in (400, 404), st)
            st, body = raw("POST", "/api/uc/agent/announcements", H,
                           {"title": "Spoof", "text": "spoofed announcement", "author": B["id"], "kind": "post", "hidden": True})
            if st == 501:
                print("  (announcement author not configured: 501 -> spoof attack skipped)")
            else:
                j = json.loads(body) if body.startswith("{") else {}
                aid = j.get("id") or (j.get("post") or {}).get("id", "")
                _, ap = get("posts", aid, ADMIN) if aid else (0, {})
                res("agent announcement author/kind/hidden spoof via body", st in (200, 201) and ap.get("author") != B["id"]
                    and ap.get("kind") == "announcement" and not ap.get("hidden"), (st, {k: ap.get(k) for k in ("author", "kind", "hidden")}))
                if aid:
                    cleanup_paths.append(f"/api/collections/posts/records/{aid}")
            st, r = lst("reports", ADMIN, f'reporter = "{B["id"]}" && post = "{P3["id"]}"')
            rid = items(st, r)[0]["id"] if items(st, r) else ""
            if rid:
                st, _ = raw("POST", f"/api/uc/agent/reports/{rid}/resolve", H, {"status": "open", "resolution": "x"})
                res("agent resolve with status=open", st == 400, st)
                st, _ = raw("POST", f"/api/uc/agent/reports/{rid}/resolve", H, {"status": "dismissed", "resolution": "r" * 301})
                res("agent resolve with 301-char resolution", st == 400, st)
            st, body = raw("GET", "/api/uc/agent/audit?perPage=50", H)
            res("agent audit does not echo the key or bearer tokens", st == 200 and KEY not in body and B["token"] not in body, body[:200])
        else:
            print("  (UC_AGENT_KEY not in this script's env: positive keyed agent attacks skipped)")
finally:
    U.cleanup(cleanup_paths)

print(f"checks: {checks}  failed: {len(broken)}")
ok = checks > 0 and not broken
print("RESULT:", "PASS" if ok else "FAIL")
sys.exit(0 if ok else 1)
