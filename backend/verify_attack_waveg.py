#!/usr/bin/env python3
"""Attack gate for Wave G (supporter requests M6, alumni roster M7). Every check EXECUTES an attack against a
running PocketBase with backend/pb_hooks. An attack the system holds = PASS; a successful break = FAIL.
Lines starting with NOTE are observations (by-design trade-offs), not counted as checks.

Run:  PB_BASE=... PB_IDENTITY=... PB_PASSWORD=... python3 verify_attack_waveg.py   (or PB_TOKEN=<superuser token>)
Lenses: privilege (self-grant, batch API, multipart, forged/superuser tokens, revoked office flag), data exposure
(alumni_roster via collections API, back-relation filters/expand on users, realtime, audit notes), injection
(non-string types, __proto__, zero-width/RTL names, SQL-ish q, huge bodies, path ids), concurrency (parallel imports
dedup, request create vs direct grant, batch double create), logic (decline -> ask again, deleted member, revoke,
later join, dedup normalisation).
"""
import hashlib, json, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from vt_common import call, admin_token, Gate, Users, Sse, multipart, BASE

admin = admin_token()
g, users = Gate("ATTACK wave G: supporters (M6) + roster (M7)"), Users(admin)
O = "/api/uc/office"
U = "/api/collections/users/records"
RQ = "/api/collections/supporter_requests/records"
ROSTER = "/api/collections/alumni_roster/records"
AUDIT = "/api/collections/agent_audit/records"
S = users.stamp
BATCHES = [f"atk-{S}", f"atk-{S}-race", f"atk-{S}-inj", f"atk-{S}-join"]
extra_users = []


def note(msg):
    print("  NOTE " + msg)


def email_of(tag):
    return f"vt_{tag}_{S}@example.test"


def q(s):
    return urllib.parse.quote(s)


def roster_rows(batch):
    st, raw = call("GET", ROSTER + "?perPage=500&filter=" + q(f'batch = "{batch}"'), token=admin)
    return raw.get("items", []) if st == 200 else []


off = users.make("atkoffice")
mem = users.make("atkmem", programme="M.Sc. Attack", grad_year=2019)
mem2 = users.make("atkmem2")
spy = users.make("atkspy")
call("PATCH", f"{U}/{off['id']}", {"office_admin": True}, admin)

# ================================================================ 1. privilege
st, _ = call("PATCH", f"{U}/{mem['id']}", {"supporter": True}, mem["token"])
g.rejected("P1 member PATCH own users.supporter=true", st)
st, _ = call("PATCH", f"{U}/{mem['id']}", {"office_admin": True}, mem["token"])
g.rejected("P2 member PATCH own users.office_admin=true", st)
st, _ = multipart(f"{U}/{mem['id']}", "PATCH", {"supporter": True, "name": "VT atkmem"}, token=mem["token"])
g.rejected("P3 member multipart PATCH supporter=true", st)
st, r = call("POST", "/api/batch", {"requests": [{"method": "PATCH", "url": f"{U}/{mem['id']}", "body": {"supporter": True}}]}, mem["token"])
st2, cur = call("GET", f"{U}/{mem['id']}", token=admin)
g.check("P4 /api/batch PATCH supporter=true does not set the flag", cur.get("supporter") is False, f"batch {st} flag {cur.get('supporter')}")
st, r = call("POST", "/api/batch", {"requests": [{"method": "POST", "url": RQ, "body": {"user": mem["id"], "message": "b", "status": "granted"}}]}, mem["token"])
st2, lst = call("GET", RQ + "?filter=" + q(f'user = "{mem["id"]}"'), token=admin)
g.check("P5 /api/batch create request with status=granted refused", not any(x["status"] == "granted" for x in lst.get("items", [])), f"batch {st}")
st, r = call("POST", "/api/batch", {"requests": [{"method": "POST", "url": RQ, "body": {"user": mem2["id"], "message": "for you"}}]}, mem["token"])
st2, lst = call("GET", RQ + "?filter=" + q(f'user = "{mem2["id"]}"'), token=admin)
g.check("P6 /api/batch create request for another member refused", lst.get("totalItems") == 0, f"batch {st}")
st, r = multipart(RQ, "POST", {"user": mem["id"], "message": "m", "status": "granted"}, token=mem["token"])
g.check("P7 multipart create with status=granted refused or forced open", st in (400, 403, 404) or r.get("status") == "open", f"{st} {r.get('status')}")
if st == 200:
    call("DELETE", f"{RQ}/{r['id']}", token=admin)
st, r = call("POST", RQ, {"user": mem["id"], "message": "own", "status": ""}, mem["token"])
g.rejected("P8 create with status:\"\" (isset) refused", st)
st, r = call("POST", RQ, {"user": mem["id"], "message": "own", "id": "a" + str(int(time.time() * 1000)).rjust(14, "0")[-14:], "created": "2000-01-01 00:00:00.000Z"}, mem["token"])
own = r if st == 200 else {}
g.check("P9 create with chosen created date does not backdate", st != 200 or not own.get("created", "").startswith("2000"), own.get("created"))
if st == 200:
    note(f"members may choose the record id of their request ({own.get('id')}) - harmless, PB default")
st, _ = call("PATCH", f"{RQ}/{own.get('id', 'x')}", {"resolution": "self"}, mem["token"])
g.rejected("P10 member PATCH own request", st)
st, _ = call("DELETE", f"{RQ}/{own.get('id', 'x')}", token=mem["token"])
g.rejected("P11 member DELETE own request", st)
st, _ = call("POST", "/api/batch", {"requests": [{"method": "DELETE", "url": f"{RQ}/{own.get('id', 'x')}"}]}, mem["token"])
st2, _ = call("GET", f"{RQ}/{own.get('id', 'x')}", token=admin)
g.check("P12 /api/batch DELETE own request refused", st2 == 200, f"batch {st} after {st2}")

st, _ = call("GET", O + "/supporters", token=admin)
g.check("P13 superuser token on office route -> 401 (not office)", st == 401, st)
forged = mem["token"].rsplit(".", 1)[0] + ".AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
st, _ = call("GET", O + "/roster", token=forged)
g.check("P14 forged signature on member token -> 401", st == 401, st)
st, _ = call("GET", O + "/roster", token="Bearer " + mem["token"])
g.check("P15 member token with Bearer prefix still 403", st in (401, 403), st)
tmp = users.make("atktmpoff")
call("PATCH", f"{U}/{tmp['id']}", {"office_admin": True}, admin)
st_a, _ = call("GET", O + "/roster/summary", token=tmp["token"])
call("PATCH", f"{U}/{tmp['id']}", {"office_admin": False}, admin)
st_b, _ = call("GET", O + "/roster/summary", token=tmp["token"])
g.check("P16 office flag removed -> old token refused (403)", st_a == 200 and st_b == 403, f"{st_a} -> {st_b}")
st, _ = call("POST", f"{O}/members/{mem['id']}/supporter", {"supporter": True}, mem["token"])
g.check("P17 member calls supporterSet on self -> 403", st == 403, st)
st, ss = call("GET", "/api/collections/_superusers/records?perPage=1", token=admin)
su_id = (ss.get("items") or [{}])[0].get("id", "zzzzzzzzzzzzzzz")
st, _ = call("POST", f"{O}/members/{su_id}/supporter", {"supporter": True}, off["token"])
g.check("P18 supporterSet on a superuser id -> 404", st == 404, st)
for bad in ("..%2f..%2fusers", "AAAAAAAAAAAAAAA", "aaaaaaaaaaaaaa", "aaaaaaaaaaaaaaa%00", "' OR 1=1 --"):
    st, _ = call("POST", f"{O}/members/{q(bad)}/supporter", {"supporter": True}, off["token"])
    g.check(f"P19 supporterSet malformed id {bad!r} -> 404/400/307", st in (404, 400, 307), st)
st, _ = call("POST", f"{O}/members/{off['id']}/supporter", {"supporter": True}, off["token"])
if st == 200:
    note("an office admin can grant supporter to themselves (no four-eyes; it is audited)")
    call("POST", f"{O}/members/{off['id']}/supporter", {"supporter": False}, off["token"])

# ================================================================ 2. data exposure
mem_email = email_of("atkmem")
rows = [{"name": "VT atkmem", "email": mem_email, "programme": "M.Sc. Attack", "grad_year": 2019, "city": "Maastricht"},
        {"name": "VT atkmem2", "programme": "", "grad_year": ""},
        {"name": "Sample Atk One", "email": f"one{S}@uni.example"}]
st, imp = call("POST", O + "/roster/import", {"rows": rows, "batch": BATCHES[0]}, off["token"])
g.check("D0 import as office works (setup)", st == 200 and imp.get("members") == 1, imp)
g.check("D1 import response has no email/hash", st == 200 and "@example.test" not in json.dumps(imp) and "email_hash" not in json.dumps(imp), imp)
rr = roster_rows(BATCHES[0])
rid = rr[0]["id"] if rr else "aaaaaaaaaaaaaaa"
for who, tok in (("anonymous", None), ("member", spy["token"]), ("office", off["token"])):
    st, r = call("GET", ROSTER, token=tok)
    g.check(f"D2 {who} list alumni_roster -> refused/empty", st in (403, 404) or (st == 200 and r.get("totalItems") == 0), st)
    st, r = call("GET", f"{ROSTER}/{rid}", token=tok)
    g.check(f"D3 {who} view alumni_roster/{{id}} -> refused", st in (403, 404), st)
h = hashlib.sha256(mem_email.lower().encode()).hexdigest()
for label, flt in (("status", 'alumni_roster_via_member.status = "member"'),
                   ("email_hash", f'alumni_roster_via_member.email_hash = "{h}"'),
                   ("name", 'alumni_roster_via_member.name ~ "atkmem"'),
                   ("batch", f'alumni_roster_via_member.batch = "{BATCHES[0]}"')):
    st, r = call("GET", U + "?perPage=50&filter=" + q(flt), token=spy["token"])
    hit = st == 200 and any(x.get("id") == mem["id"] for x in r.get("items", []))
    g.check(f"D4 member filters users by alumni_roster_via_member.{label} -> no oracle", not hit, f"{st} total={r.get('totalItems')}")
st, r = call("GET", U + "?perPage=50&expand=alumni_roster_via_member&filter=" + q(f'id = "{mem["id"]}"'), token=spy["token"])
g.check("D5 member expand alumni_roster_via_member -> nothing", "alumni_roster_via_member" not in json.dumps(r), st)
st, r = call("GET", U + "?perPage=50&sort=" + q("alumni_roster_via_member.status"), token=spy["token"])
g.check("D6 member sort users by roster field refused or harmless", st in (200, 400, 403), st)

# supporter_requests back-relation oracle (mem has an open request `own`)
for label, flt in (("status", 'supporter_requests_via_user.status = "open"'),
                   ("message", 'supporter_requests_via_user.message ~ "own"')):
    st, r = call("GET", U + "?perPage=50&filter=" + q(flt), token=spy["token"])
    hit = st == 200 and any(x.get("id") == mem["id"] for x in r.get("items", []))
    g.check(f"D7 member filters users by supporter_requests_via_user.{label} -> no oracle", not hit, f"{st} total={r.get('totalItems')}")
st, r = call("GET", RQ + "?filter=" + q(f'user = "{mem["id"]}"'), token=spy["token"])
g.check("D8 member lists another's request by filter -> 0", st == 200 and r.get("totalItems") == 0, r.get("totalItems"))
st, r = call("GET", f"{RQ}/{own.get('id', 'x')}", token=spy["token"])
g.check("D9 member views another's request by id -> 404", st == 404, st)
st, r = call("GET", RQ + "?expand=user&filter=" + q("user.office_admin = true"), token=mem["token"])
g.check("D10 expand on own request returns no email", "@example.test" not in json.dumps(r), st)

# realtime: member subscribes to alumni_roster, office imports
sse = Sse(spy["token"], ["alumni_roster/*", "alumni_roster", "supporter_requests/*"])
ready = sse.wait_ready()
call("POST", O + "/roster/import", {"rows": [{"name": f"Realtime Probe {S}"}], "batch": BATCHES[0]}, off["token"])
call("POST", RQ, {"user": mem2["id"], "message": "rt"}, mem2["token"])
time.sleep(1.5)
leaked = [ev for ev in sse.events if "alumni_roster" in ev[0] or "supporter_requests" in ev[0]]
g.check("D11 realtime: a member gets no alumni_roster / other's request events", ready and not leaked, f"ready={ready} ev={leaked[:2]}")
sse.close()

st, au = call("GET", AUDIT + "?perPage=200&sort=-created&filter=" + q(f'note ~ "office:{off["id"]}"'), token=admin)
g.check("D12 audit notes hold no e-mail and no hash", st == 200 and "@" not in json.dumps([x["note"] for x in au.get("items", [])]) and h not in json.dumps(au), st)

# office e-mail oracle (by design? office never sees emails, but can test one)
st, imp = call("POST", O + "/roster/import", {"rows": [{"name": "Oracle Probe", "email": email_of("atkmem2")}], "batch": BATCHES[0]}, off["token"])
if st == 200 and imp.get("members") == 1:
    note("office e-mail oracle: importing {name, email} answers members:1 and the roster shows member_id -> an office admin "
         "can test whether any address belongs to a member (emails are otherwise never shown to the office)")
st, r = call("GET", U + "?perPage=50&filter=" + q("office_admin = true"), token=spy["token"])
if st == 200 and any(x["id"] == off["id"] for x in r.get("items", [])):
    note("any member can list who is office_admin (and who is supporter) through /api/collections/users")

# ================================================================ 3. injection / input
inj = [{"name": {"a": 1}}, {"name": ["Arr", "Name"]}, {"name": 12345}, {"name": True},
       {"name": "​​"}, {"name": "‮evil‬"}, {"name": "Proto", "__proto__": {"status": "member", "member": mem["id"]}},
       {"name": "Ctor", "constructor": {"prototype": {"x": 1}}},
       {"name": "Formula", "city": "=cmd|' /C calc'!A0", "programme": "+SUM(1)"},
       {"name": "Year bool", "grad_year": True}, {"name": "Year float", "grad_year": 2018.0},
       {"name": "Year obj", "grad_year": {"valueOf": 2018}}]
st, imp = call("POST", O + "/roster/import", {"rows": inj, "batch": BATCHES[2]}, off["token"])
g.check("I0 hostile rows never crash the import (no 500)", st in (200, 400), f"{st} {imp}")
stored = {x["name"]: x for x in roster_rows(BATCHES[2])}
g.check("I1 object as name is refused, not stored as '[object Object]'", "[object Object]" not in stored, list(stored))
g.check("I2 array as name is refused, not stored as 'Arr,Name'", "Arr,Name" not in stored, list(stored))
g.check("I3 zero-width-only name is refused", "​​" not in stored, list(stored))
g.check("I4 __proto__ key cannot set status/member", stored.get("Proto", {}).get("status") in (None, "new"), stored.get("Proto"))
if "‮evil‬" in stored:
    note("RTL override characters are kept in roster names (display spoofing in the console; esc() does not strip them)")
if "12345" in stored or "true" in stored:
    note("numbers/booleans are accepted as names (stringified)")
fm = stored.get("Formula", {})
if fm.get("city", "").startswith("="):
    note("CSV formula payloads are stored raw; there is no roster export today, so nothing delivers them (re-check if one is added)")

for qv in ("%", "_", "' OR '1'='1", "\") OR 1=1 --", "x" * 5000, "\u0000"):
    st, r = call("GET", O + "/roster?q=" + q(qv), token=off["token"])
    g.check(f"I5 roster q={qv[:12]!r} -> no 500 and no match-all", st in (200, 400) and (st != 200 or r.get("totalItems", 0) == 0
            or qv in ("%", "_")), f"{st} total={r.get('totalItems')}")
st, r = call("GET", O + "/roster?q=%25", token=off["token"])
g.check("I6 q=% is literal (not LIKE wildcard)", st == 200 and all("%" in (x["name"] + x["programme"] + x["city"]) for x in r.get("items", [])), r.get("totalItems"))
for pp in ("perPage=100000", "page=-5", "page=abc&perPage=abc", "page=99999999999999999999", "status=ALL"):
    st, r = call("GET", O + "/roster?" + pp, token=off["token"])
    g.check(f"I7 roster {pp} -> 200/400 and perPage <= 50", st in (200, 400) and (st != 200 or r.get("perPage", 0) <= 50), st)
st, r = call("GET", O + "/supporter-requests?status=" + q("open' OR 1=1 --"), token=off["token"])
g.check("I8 supporter-requests bad status -> 400", st == 400, st)
for pid in ("..%2f..%2fusers", "aaaaaaaaaaaaaaa%2fremove", "%2e%2e", "AAAAAAAAAAAAAAA"):
    st, _ = call("POST", f"{O}/roster/{pid}/remove", {}, off["token"])
    g.check(f"I9 roster remove id {pid!r} -> 404/400/307", st in (404, 400, 307), st)
big = {"rows": [{"name": "Big", "city": "c" * 2_000_000}], "batch": BATCHES[2]}
st, _ = call("POST", O + "/roster/import", big, off["token"])
g.check("I10 2 MB city field -> 400/413 (no 500, not stored)", st in (400, 413) or (st == 200 and "Big" not in {x["name"] for x in roster_rows(BATCHES[2])}), st)
st, r = call("POST", O + "/roster/import", {"rows": [{"name": "B" * 121}], "batch": "<script>alert(1)</script>" * 10}, off["token"])
g.check("I11 name > 120 refused", st == 200 and r.get("invalid") == 1, r)
st, r = call("POST", RQ, {"user": mem2["id"], "message": "m" * 5000}, mem2["token"])
g.check("I12 5000-char request message is cut or refused (and mem2 already has one open -> refused)", st in (400, 403), st)
st, _ = call("POST", f"{O}/supporter-requests/{own.get('id', 'x')}/decide", {"decision": "grant", "resolution": "r" * 301}, off["token"])
g.check("I13 decide resolution 301 chars -> 400", st == 400, st)
st, _ = call("POST", f"{O}/supporter-requests/{own.get('id', 'x')}/decide", {"decision": ["grant"], "resolution": "x"}, off["token"])
g.check("I14 decide decision as array -> 400", st == 400, st)
st, _ = call("POST", f"{O}/members/{mem2['id']}/supporter", {"supporter": 1}, off["token"])
g.check("I15 supporterSet supporter=1 (number) -> 400", st == 400, st)
st, _ = call("POST", f"{O}/roster/import", {"rows": [{"name": "x"}] * 501}, off["token"])
g.check("I16 501 rows -> 400", st == 400, st)

# ================================================================ 4. concurrency
race_rows = [{"name": f"Race Person {i}", "email": f"race{i}_{S}@uni.example"} for i in range(15)] + \
            [{"name": f"Race NoMail {i}", "programme": "LLM", "grad_year": 2020} for i in range(5)]
with ThreadPoolExecutor(6) as ex:
    res = list(ex.map(lambda i: call("POST", O + "/roster/import", {"rows": race_rows, "batch": BATCHES[1]}, off["token"]), range(6)))
added = sum(r.get("added", 0) for s, r in res if s == 200)
stored = roster_rows(BATCHES[1])
g.check("C1 6 parallel imports of the same 20 rows store each person once", len(stored) == 20, f"added={added} stored={len(stored)} codes={[s for s, _ in res]}")

# request create vs direct grant
bad_state = 0
for t in range(6):
    u = users.make(f"atkrace{t}")
    with ThreadPoolExecutor(2) as ex:
        f1 = ex.submit(call, "POST", RQ, {"user": u["id"], "message": "race"}, u["token"])
        f2 = ex.submit(call, "POST", f"{O}/members/{u['id']}/supporter", {"supporter": True}, off["token"])
        f1.result(), f2.result()
    st, cu = call("GET", f"{U}/{u['id']}", token=admin)
    st, lr = call("GET", RQ + "?filter=" + q(f'user = "{u["id"]}" && status = "open"'), token=admin)
    if cu.get("supporter") and lr.get("totalItems", 0) > 0:
        bad_state += 1
g.check("C2 parallel create-request vs direct grant never leaves a supporter with an open request", bad_state == 0, f"{bad_state}/6 trials")

u = users.make("atkbatch")
st, r = call("POST", "/api/batch", {"requests": [{"method": "POST", "url": RQ, "body": {"user": u["id"], "message": "a"}},
                                                  {"method": "POST", "url": RQ, "body": {"user": u["id"], "message": "b"}}]}, u["token"])
st2, lr = call("GET", RQ + "?filter=" + q(f'user = "{u["id"]}" && status = "open"'), token=admin)
g.check("C3 /api/batch with two creates -> at most one open request", lr.get("totalItems", 0) <= 1, f"batch {st} open={lr.get('totalItems')}")

# decide vs revoke in parallel: invariant = at most one open request, no 500
u = users.make("atkdec")
st, rq = call("POST", RQ, {"user": u["id"], "message": "dec"}, u["token"])
with ThreadPoolExecutor(8) as ex:
    fs = [ex.submit(call, "POST", f"{O}/supporter-requests/{rq.get('id')}/decide", {"decision": "grant", "resolution": "ok"}, off["token"]) for _ in range(4)]
    fs += [ex.submit(call, "POST", f"{O}/members/{u['id']}/supporter", {"supporter": False}, off["token"]) for _ in range(4)]
    codes = [f.result()[0] for f in fs]
g.check("C4 parallel decide/revoke -> no 500", 500 not in codes, codes)
st, x = call("GET", f"{RQ}/{rq.get('id')}", token=admin)
g.check("C5 request left closed (not open) after the race", x.get("status") in ("granted", "declined"), x.get("status"))

# rate limit: 40 rapid office calls
with ThreadPoolExecutor(10) as ex:
    codes = list(ex.map(lambda i: call("GET", O + "/roster/summary", token=off["token"])[0], range(40)))
if 429 not in codes:
    note("no rate limit on office routes (40 parallel calls all answered); UC_RATE_LIMITS is off by default")

# ================================================================ 5. logic
u = users.make("atkagain")
st, r1 = call("POST", RQ, {"user": u["id"], "message": "first"}, u["token"])
call("POST", f"{O}/supporter-requests/{r1.get('id')}/decide", {"decision": "decline", "resolution": "not now"}, off["token"])
st, r2 = call("POST", RQ, {"user": u["id"], "message": "second"}, u["token"])
g.check("L1 after a decline the member may ask again (one open)", st == 200 and r2.get("status") == "open", st)
st, _ = call("POST", f"{O}/supporter-requests/{r1.get('id')}/decide", {"decision": "grant"}, off["token"])
g.check("L2 the declined request cannot be re-decided -> 409", st == 409, st)

u = users.make("atkgone")
users.made.remove(u["id"])
st, rg = call("POST", RQ, {"user": u["id"], "message": "bye"}, u["token"])
call("DELETE", f"{U}/{u['id']}", token=admin)
st, _ = call("POST", f"{O}/supporter-requests/{rg.get('id')}/decide", {"decision": "grant"}, off["token"])
g.check("L3 grant for a deleted member -> 404 (request cascaded), never 500", st in (404, 409), st)
st, _ = call("POST", f"{O}/members/{u['id']}/supporter", {"supporter": True}, off["token"])
g.check("L4 supporterSet on a deleted member -> 404", st == 404, st)

u = users.make("atkrevoke")
st, rv = call("POST", RQ, {"user": u["id"], "message": "rv"}, u["token"])
st, _ = call("POST", f"{O}/members/{u['id']}/supporter", {"supporter": False}, off["token"])
st, x = call("GET", f"{RQ}/{rv.get('id')}", token=admin)
g.check("L5 revoke on a non-supporter closes the open request as declined", x.get("status") == "declined", x.get("status"))

# dedup normalisation
dd = [{"name": "Dedup Person", "email": f"  Dedup_{S}@Uni.Example  "},
      {"name": "dedup   person", "email": f"dedup_{S}@uni.example"},
      {"name": "Spaced  Name", "programme": "MBA", "grad_year": 2010},
      {"name": "spaced name", "programme": " mba ", "grad_year": "2010"}]
st, r = call("POST", O + "/roster/import", {"rows": dd, "batch": BATCHES[2]}, off["token"])
g.check("L6 dedup ignores case/whitespace in e-mail and name", st == 200 and r.get("added") == 2 and r.get("duplicates") == 2, r)
st, r = call("POST", O + "/roster/import", {"rows": [{"name": "Dedup Person", "email": f"dedup_{S}+x@uni.example"},
                                                       {"name": "Dedup Person", "programme": "", "grad_year": ""}], "batch": BATCHES[2]}, off["token"])
if st == 200 and r.get("added", 0) > 0:
    note(f"dedup is exact on the address: plus-tag / name-only rows of the same person are added again (added={r.get('added')})")

# member joins after the import: does the roster row follow?
late_email = email_of("atklate")
call("POST", O + "/roster/import", {"rows": [{"name": "VT atklate", "email": late_email}], "batch": BATCHES[3]}, off["token"])
late = users.make("atklate")
row = (roster_rows(BATCHES[3]) or [{}])[0]
if row.get("status") != "member":
    note("a graduate who joins after the import stays 'new' in the roster (coverage only updates on re-import, which dedups the row away)")
users.made.remove(late["id"])
call("DELETE", f"{U}/{late['id']}", token=admin)

# member deleted: roster row still says member?
st, rl = call("GET", O + "/roster?q=" + q("VT atkmem") + "&status=member", token=off["token"])
g.check("L7 roster member lookup works before deletion (setup)", st == 200 and rl.get("totalItems", 0) >= 1, rl.get("totalItems"))

# ================================================================ cleanup
made = []
for b in BATCHES:
    for x in roster_rows(b):
        made.append(f"{ROSTER}/{x['id']}")
for b in ("<script>alert(1)</script>" * 10,):
    pass
st, raw = call("GET", ROSTER + "?perPage=500&filter=" + q(f'name ~ "{S}" || name = "Oracle Probe" || name = "B"'), token=admin)
for x in raw.get("items", []) if st == 200 else []:
    made.append(f"{ROSTER}/{x['id']}")
users.cleanup(made)
g.done()
