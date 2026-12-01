#!/usr/bin/env python3
"""Gate for Wave G: supporter requests (M6) and the alumni roster import (M7), office side in
uc_agent_lib.js (routes uc_office.pb.js), member side in uc_supporter.pb.js + supporter_requests rules.

Run:  PB_BASE=... PB_TOKEN=<superuser token> python3 verify_supporter_roster.py
Checks (executed, not reasoned): status/resolution cannot be set by members; no request for someone else;
one open request at a time, also under 10 parallel creates; supporters cannot request; members read only
their own; anonymous 401 / member 403 on every new office route (audited); grant flips users.supporter and
notifies the member; decline needs a reason; 10 parallel decisions -> exactly one wins; direct grant/revoke
closes an open request; roster import stores and returns NO email and NO hash, dedups inside a batch and
across batches, matches members by e-mail (case-insensitive) and flags name matches as "possible", rejects
bad rows with a row number, caps a call at 500 rows; members cannot read alumni_roster through the API.
"""
import json, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from vt_common import call, admin_token, Gate, Users

admin = admin_token()
g, users = Gate("supporters (M6) + alumni roster (M7)"), Users(admin)
O = "/api/uc/office"
U = "/api/collections/users/records"
RQ = "/api/collections/supporter_requests/records"
ROSTER = "/api/collections/alumni_roster/records"
NOTIF = "/api/collections/notifications/records"
AUDIT = "/api/collections/agent_audit/records"
made = []


def leaks(obj):
    raw = json.dumps(obj).lower()
    return next((k for k in ('"email"', "@example.test", '"email_hash"', "tester_secret", '"password"') if k in raw), None)


off = users.make("rosteroffice")
mem = users.make("supreq", programme="M.Sc. Finance", grad_year=2018)
mem2 = users.make("supreq2")
sup = users.make("supalready", supporter=True)
call("PATCH", f"{U}/{off['id']}", {"office_admin": True}, admin)

# ================================================================ access to the new office routes
ROUTES = [("GET", "/supporter-requests"), ("POST", "/supporter-requests/aaaaaaaaaaaaaaa/decide"), ("GET", "/supporters"),
          ("POST", f"/members/{mem['id']}/supporter"), ("POST", "/roster/import"), ("GET", "/roster"),
          ("GET", "/roster/summary"), ("POST", "/roster/aaaaaaaaaaaaaaa/remove")]
for m, p in ROUTES:
    st, _ = call(m, O + p, {} if m == "POST" else None)
    g.check(f"anonymous {m} {p} -> 401", st == 401, st)
    st, _ = call(m, O + p, {"supporter": True, "rows": [{"name": "x"}]} if m == "POST" else None, mem["token"])
    g.check(f"member {m} {p} -> 403", st == 403, st)
st, cur = call("GET", f"{U}/{mem['id']}", token=admin)
g.check("member's self-grant attempt did not set supporter", st == 200 and cur.get("supporter") is False, cur.get("supporter"))
st, r = call("GET", AUDIT + "?perPage=1&filter=" + urllib.parse.quote(f'note ~ "office:{mem["id"]}" && status = 403'), token=admin)
g.check("refused calls audited with office:<id>", st == 200 and r.get("totalItems", 0) >= len(ROUTES), r.get("totalItems"))

# ================================================================ member side: requests
st, _ = call("POST", RQ, {"user": mem["id"], "message": "x", "status": "granted"}, mem["token"])
g.rejected("member cannot create a request with status", st)
st, _ = call("POST", RQ, {"user": mem["id"], "message": "x", "resolution": "ok"}, mem["token"])
g.rejected("member cannot create a request with resolution", st)
st, _ = call("POST", RQ, {"user": mem2["id"], "message": "for you"}, mem["token"])
g.rejected("member cannot file a request for someone else", st)
st, _ = call("POST", RQ, {"user": mem["id"], "message": "anon"})
g.rejected("anonymous cannot file a request", st)
st, _ = call("POST", RQ, {"user": sup["id"], "message": "again"}, sup["token"])
g.rejected("an existing supporter cannot request again", st)

with ThreadPoolExecutor(10) as ex:
    res = list(ex.map(lambda i: call("POST", RQ, {"user": mem["id"], "message": f"Please {i} <b>bold</b>"}, mem["token"]), range(10)))
ok = [r for s, r in res if s == 200]
g.check("10 parallel requests -> exactly one open request", len(ok) == 1, [s for s, _ in res])
rq = ok[0] if ok else {}
g.check("request is forced open, message kept as text", rq.get("status") == "open" and "<b>bold</b>" in rq.get("message", ""), rq)
st, _ = call("POST", RQ, {"user": mem["id"], "message": "second"}, mem["token"])
g.rejected("a second open request is refused", st)
st, lst = call("GET", RQ, token=mem2["token"])
g.check("another member sees none of it", st == 200 and lst.get("totalItems") == 0, lst.get("totalItems"))
st, lst = call("GET", RQ, token=mem["token"])
g.check("the member sees their own request", st == 200 and lst.get("totalItems") == 1, lst.get("totalItems"))
st, _ = call("PATCH", f"{RQ}/{rq.get('id')}", {"status": "granted"}, mem["token"])
g.rejected("member cannot update their request", st)
st, _ = call("DELETE", f"{RQ}/{rq.get('id')}", token=mem["token"])
g.rejected("member cannot delete their request", st)

# ================================================================ office side: decide
st, ol = call("GET", O + "/supporter-requests", token=off["token"])
mine = [x for x in ol.get("items", []) if x.get("id") == rq.get("id")] if st == 200 else []
g.check("office lists the open request with the member's name", mine and mine[0]["name"] == "VT supreq" and mine[0]["programme"] == "M.Sc. Finance", mine)
g.check("request list has no emails", st == 200 and not leaks(ol), leaks(ol))
st, _ = call("POST", f"{O}/supporter-requests/{rq.get('id')}/decide", {"decision": "decline"}, off["token"])
g.check("decline without a reason -> 400", st == 400, st)
st, _ = call("POST", f"{O}/supporter-requests/{rq.get('id')}/decide", {"decision": "maybe", "resolution": "x"}, off["token"])
g.check("unknown decision -> 400", st == 400, st)
st, _ = call("POST", f"{O}/supporter-requests/../../users/decide", {"decision": "grant"}, off["token"])
g.check("traversal id never reaches a handler (404/400, or the router's 307 path clean-up)", st in (404, 400, 307), st)

with ThreadPoolExecutor(10) as ex:
    res = list(ex.map(lambda i: call("POST", f"{O}/supporter-requests/{rq.get('id')}/decide",
                                     {"decision": "grant" if i % 2 == 0 else "decline", "resolution": f"r{i}"}, off["token"]), range(10)))
codes = sorted(s for s, _ in res)
g.check("10 parallel decisions -> exactly one 200, nine 409", codes == [200] + [409] * 9, codes)
win = next(r for s, r in res if s == 200)
st, cur = call("GET", f"{U}/{mem['id']}", token=admin)
g.check("member flag matches the winning decision", st == 200 and cur.get("supporter") is (win.get("status") == "granted"), f"{win.get('status')} {cur.get('supporter')}")
st, nl = call("GET", NOTIF + "?filter=" + urllib.parse.quote('kind = "system"'), token=mem["token"])
g.check("member got a system notification about the decision", st == 200 and nl.get("totalItems", 0) >= 1, nl.get("totalItems"))
st, lst = call("GET", RQ, token=mem["token"])
g.check("member sees the decision on their request", st == 200 and lst["items"][0]["status"] == win.get("status"), lst.get("items"))

# direct grant / revoke (mem2 has an open request that gets closed)
st, r2 = call("POST", RQ, {"user": mem2["id"], "message": "hi"}, mem2["token"])
g.check("second member files a request", st == 200, st)
st, m2 = call("POST", f"{O}/members/{mem2['id']}/supporter", {"supporter": "yes"}, off["token"])
g.check("supporter must be a boolean -> 400", st == 400, st)
st, m2 = call("POST", f"{O}/members/{mem2['id']}/supporter", {"supporter": True, "note": "invoice 42 paid"}, off["token"])
g.check("office grants directly", st == 200 and m2.get("supporter") is True and not leaks(m2), m2)
st, lst = call("GET", RQ, token=mem2["token"])
g.check("...and the open request is closed as granted", st == 200 and lst["items"][0]["status"] == "granted", lst.get("items"))
st, sl = call("GET", O + "/supporters?perPage=50&q=supreq2", token=off["token"])
g.check("supporters list shows the member", st == 200 and any(x["id"] == mem2["id"] for x in sl.get("items", [])), sl.get("totalItems"))
st, m2 = call("POST", f"{O}/members/{mem2['id']}/supporter", {"supporter": False}, off["token"])
g.check("office revokes", st == 200 and m2.get("supporter") is False, m2)
st, _ = call("POST", f"{O}/members/zzzzzzzzzzzzzzz/supporter", {"supporter": True}, off["token"])
g.check("unknown member -> 404", st == 404, st)

# ================================================================ roster import
st, _ = call("POST", O + "/roster/import", {"rows": [{"name": f"Row {i}"} for i in range(501)]}, off["token"])
g.check("501 rows in one call -> 400", st == 400, st)
st, _ = call("POST", O + "/roster/import", {"rows": []}, off["token"])
g.check("empty rows -> 400", st == 400, st)
st, _ = call("POST", O + "/roster/import", {"rows": "not a list"}, off["token"])
g.check("rows not a list -> 400", st == 400, st)
mem_email = f"vt_supreq_{users.stamp}@example.test"
rows = [
    {"name": "VT supreq", "email": mem_email.upper(), "programme": "M.Sc. Finance", "grad_year": 2018, "city": "Maastricht"},  # member by email
    {"name": "VT supreq2", "programme": "", "grad_year": ""},                                                                # possible by name
    {"name": "Sample Graduate One", "email": "one@uni.example", "programme": "B.Sc. IB", "grad_year": "2015", "city": "Utrecht"},
    {"name": "Sample Graduate One", "email": "ONE@uni.example"},                                                              # dup in batch
    {"name": "Sample No Mail", "programme": "LLM", "grad_year": 2020},
    {"name": "Sample No Mail", "programme": "llm", "grad_year": 2020},                                                        # dup (no email)
    {"name": "", "email": "x@y.z"},                                                                                            # invalid
    {"name": "Bad Mail", "email": "not-an-address"},                                                                           # invalid
    {"name": "Bad Year", "grad_year": "20x5"},                                                                                 # invalid
    {"name": "=HYPERLINK(\"http://x\")", "city": "<img src=x onerror=alert(1)>"},                                              # stored as text
    "a string row",                                                                                                            # invalid
]
st, imp = call("POST", O + "/roster/import", {"rows": rows, "batch": f"vt-{users.stamp}"}, off["token"])
g.check("import 200", st == 200, f"{st} {imp}")
g.check("import counts: 11 received, 5 added, 1 member, 1 possible, 2 duplicates, 4 invalid",
        (imp.get("received"), imp.get("added"), imp.get("members"), imp.get("possible"), imp.get("duplicates"), imp.get("invalid")) == (11, 5, 1, 1, 2, 4), imp)
g.check("errors name the row numbers", sorted(e["row"] for e in imp.get("errors", [])) == [7, 8, 9, 11], imp.get("errors"))
st, imp2 = call("POST", O + "/roster/import", {"rows": rows[:5], "batch": "again"}, off["token"])
g.check("re-import of the same rows adds nothing (dedup across batches)", st == 200 and imp2.get("added") == 0 and imp2.get("duplicates") == 5, imp2)

st, rl = call("GET", O + "/roster?perPage=50&q=" + urllib.parse.quote("VT supreq"), token=off["token"])
items = rl.get("items", []) if st == 200 else []
byname = {x["name"]: x for x in items}
g.check("roster: member row matched to the member", byname.get("VT supreq", {}).get("status") == "member"
        and byname["VT supreq"].get("member_id") == mem["id"], byname.get("VT supreq"))
g.check("roster: name-only row flagged possible", byname.get("VT supreq2", {}).get("status") == "possible", byname.get("VT supreq2"))
st, rl2 = call("GET", O + "/roster?perPage=50&q=Sample", token=off["token"])
g.check("roster list has no email and no hash", st == 200 and not leaks(rl) and not leaks(rl2) and "one@uni" not in json.dumps(rl2).lower(), leaks(rl2))
dom = [x for x in rl2.get("items", []) if x["name"] == "Sample Graduate One"]
g.check("only the email domain is kept", dom and dom[0]["email_domain"] == "uni.example", dom)
st, rl3 = call("GET", O + "/roster?perPage=50&q=" + urllib.parse.quote("onerror"), token=off["token"])
g.check("HTML stays plain text in the roster", st == 200 and rl3.get("items") and rl3["items"][0]["city"].startswith("<img"), rl3.get("items"))
st, _ = call("GET", O + "/roster?status=evil", token=off["token"])
g.check("bad status filter -> 400", st == 400, st)
st, sm = call("GET", O + "/roster/summary", token=off["token"])
g.check("summary counts + coverage", st == 200 and sm.get("total", 0) >= 5 and sm.get("member", 0) >= 1 and 0 < sm.get("coverage_pct", 0) <= 100, sm)

st, raw = call("GET", ROSTER, token=mem["token"])
g.check("members cannot list alumni_roster through the API", st in (403, 404) or (st == 200 and raw.get("totalItems") == 0), st)
st, raw = call("GET", ROSTER, token=off["token"])
g.check("office member cannot list alumni_roster through the API either", st in (403, 404) or (st == 200 and raw.get("totalItems") == 0), st)
st, raw = call("GET", ROSTER + "?perPage=200&filter=" + urllib.parse.quote(f'batch = "vt-{users.stamp}"'), token=admin)
stored = json.dumps(raw).lower()
g.check("the database itself stores no e-mail address", st == 200 and "one@uni.example" not in stored and mem_email.lower() not in stored, st)
g.check("...only a 64-hex hash", st == 200 and all(len(x.get("email_hash", "")) in (0, 64) for x in raw.get("items", [])), st)

# remove a row
rid = dom[0]["id"] if dom else "aaaaaaaaaaaaaaa"
st, _ = call("POST", f"{O}/roster/{rid}/remove", {}, off["token"])
g.check("office removes a roster row", st == 200, st)
st, _ = call("POST", f"{O}/roster/{rid}/remove", {}, off["token"])
g.check("removing it again -> 404", st == 404, st)

# cleanup: roster rows of this run
for b in (f"vt-{users.stamp}", "again"):
    st, raw = call("GET", ROSTER + "?perPage=200&filter=" + urllib.parse.quote(f'batch = "{b}"'), token=admin)
    for x in raw.get("items", []) if st == 200 else []:
        made.append(f"{ROSTER}/{x['id']}")
users.cleanup(made)
g.done()
