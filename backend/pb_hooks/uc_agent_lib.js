// UniCircle admin agent API: shared code (CommonJS, loaded with require(`${__hooks}/uc_agent_lib.js`)).
// Routes live in uc_agent.pb.js; the contract is docs/social/CONTRACT.md ("Agent API"), the client spec is
// docs/agent-api.openapi.json (embedded below as SPEC, served at GET /api/uc/agent/openapi.json).
//  - Auth: "Authorization: Bearer <UC_AGENT_KEY>". Key unset or < 32 chars -> 501. Wrong/missing -> 401.
//    The compare runs over fixed-length SHA-256 digests with no early exit (constant time).
//  - Every call, refused ones included, writes ONE agent_audit row (method, path, status, ip, agent, note).
//  - Output is built field by field: never emails, phone numbers, tester_secret or tokens.
//  - Lists: page >= 1, perPage 1..50 (default 20).

const MIN_KEY = 32;
const PER_PAGE_MAX = 50;
const EXPORT_MAX = 20000;   // office CSV export cap (rows)

function cut(s, n) { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n) : s; }
function pbTime(ms) { return new Date(ms).toISOString().replace("T", " "); }   // PB datetime text format
function err(status, message) { return { status: status, message: message, data: {} }; }

// Set by handleOffice for the duration of one (synchronous) request: audit rows then name the office member.
let ACTOR = "";

function audit(e, status, note) {
  try {
    const rec = new Record($app.findCollectionByNameOrId("agent_audit"));
    rec.set("method", cut(e.request.method, 8));
    rec.set("path", cut(e.request.url.path, 200));
    rec.set("status", status);
    rec.set("ip", cut(e.realIP() || "", 64));
    rec.set("agent", cut(e.request.header.get("User-Agent") || "", 120));
    rec.set("note", cut((ACTOR ? "office:" + ACTOR + " " : "") + (note || ""), 300));
    $app.save(rec);
  } catch (x) {
    console.log("uc_agent: audit write failed: " + x);
  }
}

function send(e, status, body, note) {
  audit(e, status, note);
  return e.json(status, body);
}

// 0 = ok, otherwise the refusal status
function checkKey(e) {
  const secret = $os.getenv("UC_AGENT_KEY") || "";
  if (secret.length < MIN_KEY) return 501;
  const h = String(e.request.header.get("Authorization") || "");
  const m = /^Bearer\s+(\S+)\s*$/i.exec(h);
  const given = m ? m[1] : "";
  const a = $security.sha256(given), b = $security.sha256(secret);
  let diff = given.length >= MIN_KEY ? 0 : 1;
  for (let i = 0; i < b.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0 ? 0 : 401;
}

function query(e) {
  const q = (e.requestInfo().query) || {};
  const get = (k) => { const v = q[k]; return v == null ? "" : String(v).trim(); };
  return get;
}

function paging(get) {
  let page = parseInt(get("page"), 10), per = parseInt(get("perPage"), 10);
  if (!(page >= 1)) page = 1;
  if (page > 10000) page = 10000;
  if (!(per >= 1)) per = 20;
  if (per > PER_PAGE_MAX) per = PER_PAGE_MAX;
  return { page: page, perPage: per, offset: (page - 1) * per };
}

function where(parts, params) {
  return parts.length ? $dbx.exp(parts.join(" AND "), params) : $dbx.exp("1=1");
}

function listRecords(coll, parts, params, order, pg) {
  const rows = arrayOf(new Record);
  $app.recordQuery(coll).andWhere(where(parts, params)).orderBy(order).limit(pg.perPage).offset(pg.offset).all(rows);
  const total = $app.countRecords(coll, where(parts, params));
  return { rows: rows, total: total };
}

function hasCollection(name) {
  try { $app.findCollectionByNameOrId(name); return true; } catch (_) { return false; }
}

function count(coll, sql, params) {
  if (!hasCollection(coll)) return 0;
  return $app.countRecords(coll, $dbx.exp(sql, params || {}));
}

function nameOf(cache, uid) {
  if (!uid) return "";
  if (cache[uid] !== undefined) return cache[uid];
  let n = "";
  try { n = $app.findRecordById("users", uid).getString("name"); } catch (_) { n = ""; }
  cache[uid] = n;
  return n;
}

function postOut(r, cache) {
  return {
    id: r.id,
    author_name: nameOf(cache, r.getString("author")),
    title: r.getString("title"),
    text: cut(r.getString("text"), 500),
    likes: r.getInt("likes"),
    comments_count: r.getInt("comments_count"),
    hidden: r.getBool("hidden"),
    kind: r.getString("kind"),
    created: r.getDateTime("created").string(),
  };
}

function memberOut(r) {
  return {
    id: r.id,
    name: r.getString("name"),
    headline: r.getString("headline"),
    location: r.getString("location"),
    programme: r.getString("programme"),
    grad_year: r.getInt("grad_year"),
    tutorial_group: r.getString("tutorial_group"),
    role: r.getString("role"),
    mentor: r.getBool("mentor"),
    supporter: r.getBool("supporter"),
    created: r.getDateTime("created").string(),
  };
}

const ITEM_FIELDS = [["post", "posts"], ["comment", "comments"], ["job", "jobs"], ["target_user", "users"]];

function reportItem(r) {
  for (let i = 0; i < ITEM_FIELDS.length; i++) {
    const f = ITEM_FIELDS[i][0], coll = ITEM_FIELDS[i][1];
    const id = r.getString(f);
    if (!id) continue;
    const type = f === "target_user" ? "user" : f;
    let item = null;
    try { item = $app.findRecordById(coll, id); } catch (_) { item = null; }
    let preview = "", hidden = false;
    if (item) {
      if (type === "user") preview = item.getString("name");
      else if (type === "job") preview = item.getString("title") + " - " + item.getString("company");
      else preview = item.getString("text");
      hidden = type === "user" ? false : item.getBool("hidden");
    }
    return { type: type, id: id, coll: coll, record: item, preview: cut(preview, 200), hidden: hidden };
  }
  return { type: "unknown", id: "", coll: "", record: null, preview: "", hidden: false };
}

function reportOut(r, cache, it) {
  it = it || reportItem(r);
  return {
    id: r.id,
    item_type: it.type,
    item_id: it.id,
    item_preview: it.preview,
    item_hidden: it.hidden,
    reporter_name: nameOf(cache, r.getString("reporter")),
    reason: r.getString("reason"),
    note: r.getString("note"),
    status: r.getString("status") || "open",
    resolution: r.getString("resolution"),
    created: r.getDateTime("created").string(),
  };
}

// ------------------------------------------------------------------ route handlers (after auth)
const H = {};

H.stats = function (e) {
  const now = Date.now();
  const d7 = pbTime(now - 7 * 864e5), d30 = pbTime(now - 30 * 864e5), today = pbTime(now);
  const unions = [];
  if (hasCollection("posts")) unions.push("SELECT author AS u FROM posts WHERE created >= {:d7}");
  if (hasCollection("comments")) unions.push("SELECT author AS u FROM comments WHERE created >= {:d7}");
  if (hasCollection("post_likes")) unions.push("SELECT user AS u FROM post_likes WHERE created >= {:d7}");
  if (hasCollection("messages")) unions.push("SELECT sender AS u FROM messages WHERE created >= {:d7}");
  if (hasCollection("conversation_messages")) unions.push("SELECT sender AS u FROM conversation_messages WHERE created >= {:d7}");
  let active = 0;
  if (unions.length) {
    const m = new DynamicModel({ n: 0 });
    $app.db().newQuery("SELECT COUNT(DISTINCT u) AS n FROM (" + unions.join(" UNION ") + ") WHERE u != ''")
      .bind({ d7: d7 }).one(m);
    active = m.n;
  }
  const out = {
    members_total: $app.countRecords("users"),
    members_new_7d: count("users", "created >= {:d7}", { d7: d7 }),
    members_active_7d: active,
    posts_7d: count("posts", "created >= {:d7}", { d7: d7 }),
    comments_7d: count("comments", "created >= {:d7}", { d7: d7 }),
    mentorships_closed_30d: count("mentorships", "status = 'closed' AND updated >= {:d30}", { d30: d30 }),
    reports_open: count("reports", "(status = 'open' OR status = '')"),
    jobs_open: count("jobs", "hidden = false AND (closes = '' OR closes >= {:now})", { now: today }),
    generated: today,
  };
  return send(e, 200, out, "");
};

H.members = function (e) {
  const get = query(e), pg = paging(get), parts = [], params = {};
  const q = cut(get("q"), 100);
  if (q) { parts.push("(instr(lower(name), lower({:q})) > 0 OR instr(lower(headline), lower({:q})) > 0)"); params.q = q; }
  if (get("programme")) { parts.push("programme = {:programme}"); params.programme = cut(get("programme"), 120); }
  if (get("grad_year")) {
    const y = parseInt(get("grad_year"), 10);
    if (!(y >= 1950 && y <= 2100)) return send(e, 400, err(400, "grad_year must be a year between 1950 and 2100."), "bad grad_year");
    parts.push("grad_year = {:gy}"); params.gy = y;
  }
  if (get("tutorial_group")) { parts.push("tutorial_group = {:tg}"); params.tg = cut(get("tutorial_group"), 40); }
  const res = listRecords("users", parts, params, "created DESC", pg);
  return send(e, 200, { page: pg.page, perPage: pg.perPage, totalItems: res.total, items: res.rows.map(memberOut) },
    cut("q=" + q + " programme=" + get("programme") + " grad_year=" + get("grad_year") + " tg=" + get("tutorial_group"), 300));
};

H.posts = function (e) {
  const get = query(e), pg = paging(get), parts = [], params = {};
  const q = cut(get("q"), 100);
  if (q) { parts.push("(instr(lower(text), lower({:q})) > 0 OR instr(lower(title), lower({:q})) > 0)"); params.q = q; }
  const tag = get("tag").toLowerCase().replace(/^#/, "");
  if (tag) {
    if (!/^[a-z0-9_]{2,30}$/.test(tag)) return send(e, 400, err(400, "tag must be 2-30 of a-z, 0-9, _."), "bad tag");
    parts.push("instr(tags, {:tag}) > 0"); params.tag = "," + tag + ",";
  }
  const hid = get("hidden").toLowerCase();
  if (hid === "true") parts.push("hidden = true");
  else if (hid === "false") parts.push("(hidden = false OR hidden IS NULL)");
  else if (hid) return send(e, 400, err(400, "hidden must be true, false or empty."), "bad hidden");
  const res = listRecords("posts", parts, params, "created DESC", pg);
  const cache = {};
  return send(e, 200, { page: pg.page, perPage: pg.perPage, totalItems: res.total, items: res.rows.map((r) => postOut(r, cache)) },
    cut("q=" + q + " tag=" + tag + " hidden=" + hid, 300));
};

function setHidden(e, value) {
  const id = String(e.request.pathValue("id") || "");
  let post = null;
  try { post = $app.findRecordById("posts", id); } catch (_) { post = null; }
  if (!post) return send(e, 404, err(404, "No post with this id."), "post " + cut(id, 30));
  const body = e.requestInfo().body || {};
  post.set("hidden", value);
  $app.save(post);
  return send(e, 200, postOut(post, {}), (value ? "hide " : "unhide ") + id + (body.note ? ": " + cut(body.note, 200) : ""));
}
H.hide = function (e) { return setHidden(e, true); };
H.unhide = function (e) { return setHidden(e, false); };

H.reports = function (e) {
  const get = query(e), pg = paging(get), parts = [], params = {};
  const st = (get("status") || "open").toLowerCase();
  if (st === "open") parts.push("(status = 'open' OR status = '')");
  else if (st === "actioned" || st === "dismissed") { parts.push("status = {:st}"); params.st = st; }
  else if (st !== "all") return send(e, 400, err(400, "status must be open, actioned, dismissed or all."), "bad status");
  const res = listRecords("reports", parts, params, "created ASC", pg);
  const cache = {};
  return send(e, 200, { page: pg.page, perPage: pg.perPage, totalItems: res.total, items: res.rows.map((r) => reportOut(r, cache)) },
    "status=" + st);
};

H.resolve = function (e) {
  const id = String(e.request.pathValue("id") || "");
  let rep = null;
  try { rep = $app.findRecordById("reports", id); } catch (_) { rep = null; }
  if (!rep) return send(e, 404, err(404, "No report with this id."), "report " + cut(id, 30));
  const body = e.requestInfo().body || {};
  const status = String(body.status || "");
  const resolution = String(body.resolution || "").trim();
  if (status !== "actioned" && status !== "dismissed") {
    return send(e, 400, err(400, "status must be actioned or dismissed."), "resolve " + id + ": bad status");
  }
  if (!resolution || resolution.length > 300) {
    return send(e, 400, err(400, "resolution must be 1-300 characters."), "resolve " + id + ": bad resolution");
  }
  const cur = rep.getString("status");
  if (cur && cur !== "open") return send(e, 409, err(409, "This report is already " + cur + "."), "resolve " + id + ": already " + cur);
  // Atomic claim: only the request whose UPDATE changes a still-open report wins; parallel resolves get 409.
  // (A read-then-save let 2-9 of 10 simultaneous resolves through, each with its own outcome.)
  const claim = $app.db().newQuery("UPDATE reports SET status = {:st}, resolution = {:res}, updated = {:now} WHERE id = {:id} AND (status = 'open' OR status = '' OR status IS NULL)")
    .bind({ st: status, res: resolution, now: pbTime(Date.now()), id: rep.id }).execute();
  if (claim.rowsAffected() !== 1) return send(e, 409, err(409, "This report was just resolved by someone else."), "resolve " + id + ": lost the race");
  const it = reportItem(rep);
  if (status === "actioned" && it.record && it.type !== "user") {
    it.record.set("hidden", true);
    $app.save(it.record);
    it.hidden = true;
  }
  rep = $app.findRecordById("reports", rep.id);
  return send(e, 200, reportOut(rep, {}, it), "resolve " + id + " " + status + (status === "actioned" ? " (hid " + it.type + " " + it.id + ")" : ""));
};

H.announce = function (e) {
  const who = String($os.getenv("UC_AGENT_AUTHOR") || "").trim();
  let author = null;
  if (who) {
    try {
      author = who.indexOf("@") > 0 ? $app.findAuthRecordByEmail("users", who) : $app.findRecordById("users", who);
    } catch (_) { author = null; }
  }
  if (!author) return send(e, 501, err(501, "Announcements are not switched on (UC_AGENT_AUTHOR is unset or unknown)."), "no author");
  const body = e.requestInfo().body || {};
  const title = String(body.title || "").trim(), text = String(body.text || "").trim();
  if (!title || title.length > 160) return send(e, 400, err(400, "title must be 1-160 characters."), "announce: bad title");
  if (!text || text.length > 5000) return send(e, 400, err(400, "text must be 1-5000 characters."), "announce: bad text");
  const post = new Record($app.findCollectionByNameOrId("posts"));
  post.set("author", author.id);
  post.set("title", title);
  post.set("text", text);
  post.set("kind", "announcement");
  $app.save(post);
  return send(e, 200, postOut(post, {}), "announcement " + post.id + ": " + cut(title, 120));
};

H.audit = function (e) {
  const get = query(e), pg = paging(get);
  const res = listRecords("agent_audit", [], {}, "created DESC", pg);
  const items = res.rows.map((r) => ({
    id: r.id, method: r.getString("method"), path: r.getString("path"), status: r.getInt("status"),
    ip: r.getString("ip"), agent: r.getString("agent"), note: r.getString("note"),
    created: r.getDateTime("created").string(),
  }));
  return send(e, 200, { page: pg.page, perPage: pg.perPage, totalItems: res.total, items: items }, "page=" + pg.page);
};

// ------------------------------------------------------------------ alumni-office console (M7)
// Members by programme and graduation year, plus members active in the last 30 days per programme.
H.breakdown = function (e) {
  const d30 = pbTime(Date.now() - 30 * 864e5);
  const rows = arrayOf(new DynamicModel({ programme: "", grad_year: 0, n: 0 }));
  $app.db().newQuery("SELECT programme, grad_year, COUNT(*) AS n FROM users GROUP BY programme, grad_year ORDER BY programme, grad_year").all(rows);
  const act = arrayOf(new DynamicModel({ programme: "", n: 0 }));
  const unions = [];
  if (hasCollection("posts")) unions.push("SELECT author AS u FROM posts WHERE created >= {:d30}");
  if (hasCollection("comments")) unions.push("SELECT author AS u FROM comments WHERE created >= {:d30}");
  if (hasCollection("post_likes")) unions.push("SELECT user AS u FROM post_likes WHERE created >= {:d30}");
  if (hasCollection("rsvps")) unions.push("SELECT user AS u FROM rsvps WHERE created >= {:d30}");
  if (unions.length) {
    $app.db().newQuery("SELECT users.programme AS programme, COUNT(DISTINCT users.id) AS n FROM users JOIN (" + unions.join(" UNION ")
      + ") a ON a.u = users.id GROUP BY users.programme ORDER BY n DESC").bind({ d30: d30 }).all(act);
  }
  const out = {
    by_programme_year: rows.map((r) => ({ programme: r.programme || "", grad_year: r.grad_year || 0, members: r.n })),
    active_30d_by_programme: act.map((r) => ({ programme: r.programme || "", active: r.n })),
    generated: pbTime(Date.now()),
  };
  return send(e, 200, out, "");
};

// CSV export for the alumni office: no emails, phone numbers or secrets; cells that start with = + - @
// are prefixed with ' so a spreadsheet never runs them as formulas.
function csvCell(v) {
  let s = String(v == null ? "" : v).replace(/[\r\n]+/g, " ");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
H.csv = function (e) {
  const rows = arrayOf(new Record);
  $app.recordQuery("users").orderBy("created ASC").limit(EXPORT_MAX).all(rows);
  const head = ["id", "name", "headline", "location", "programme", "grad_year", "tutorial_group", "role", "mentor", "supporter", "created"];
  const lines = [head.join(",")].concat(rows.map((r) => { const m = memberOut(r); return head.map((k) => csvCell(m[k])).join(","); }));
  audit(e, 200, "members.csv rows=" + rows.length);
  e.response.header().set("Content-Disposition", 'attachment; filename="unicircle-members.csv"');
  e.response.header().set("Cache-Control", "no-store");
  return e.blob(200, "text/csv; charset=utf-8", toBytes("﻿" + lines.join("\r\n") + "\r\n"));
};

// An office announcement is posted under the office member's own name (not the agent author).
H.officeAnnounce = function (e) {
  const body = e.requestInfo().body || {};
  const title = String(body.title || "").trim(), text = String(body.text || "").trim();
  if (!title || title.length > 160) return send(e, 400, err(400, "title must be 1-160 characters."), "announce: bad title");
  if (!text || text.length > 5000) return send(e, 400, err(400, "text must be 1-5000 characters."), "announce: bad text");
  const post = new Record($app.findCollectionByNameOrId("posts"));
  post.set("author", e.auth.id);
  post.set("title", title);
  post.set("text", text);
  post.set("kind", "announcement");
  $app.save(post);
  return send(e, 200, postOut(post, {}), "announcement " + post.id + ": " + cut(title, 120));
};

// ------------------------------------------------------------------ supporters (M6), office side
// Payment is manual (the office invoices); the console only flips the server-owned flag users.supporter.
const ID_RE = /^[a-z0-9]{15}$/;

function findUser(id) {
  if (!ID_RE.test(id)) return null;
  try { return $app.findRecordById("users", id); } catch (_) { return null; }
}

function requestOut(r, cache) {
  const u = findUser(r.getString("user"));
  return {
    id: r.id,
    user_id: r.getString("user"),
    name: u ? u.getString("name") : nameOf(cache, r.getString("user")),
    programme: u ? u.getString("programme") : "",
    grad_year: u ? u.getInt("grad_year") : 0,
    supporter: u ? u.getBool("supporter") : false,
    message: r.getString("message"),
    status: r.getString("status") || "open",
    resolution: r.getString("resolution"),
    created: r.getDateTime("created").string(),
  };
}

function tellMember(uid, granted) {
  const lib = require(`${__hooks}/uc_lib.js`);
  lib.notify($app, {
    user: uid, kind: "system", link: "#profile",
    text: granted ? "You are now a UniCircle supporter. Thank you!" : "Your supporter status has changed. Questions? Ask the alumni office.",
  });
}

H.supporterRequests = function (e) {
  const get = query(e), pg = paging(get), parts = [], params = {};
  const st = (get("status") || "open").toLowerCase();
  if (st === "open" || st === "granted" || st === "declined") { parts.push("status = {:st}"); params.st = st; }
  else if (st !== "all") return send(e, 400, err(400, "status must be open, granted, declined or all."), "bad status");
  const res = listRecords("supporter_requests", parts, params, st === "open" ? "created ASC" : "created DESC", pg);
  const cache = {};
  return send(e, 200, { page: pg.page, perPage: pg.perPage, totalItems: res.total, items: res.rows.map((r) => requestOut(r, cache)) }, "status=" + st);
};

H.supporterDecide = function (e) {
  const id = String(e.request.pathValue("id") || "");
  let rq = null;
  if (ID_RE.test(id)) { try { rq = $app.findRecordById("supporter_requests", id); } catch (_) { rq = null; } }
  if (!rq) return send(e, 404, err(404, "No request with this id."), "supporter request " + cut(id, 30));
  const body = e.requestInfo().body || {};
  // Strings only: String(["grant"]) would read as "grant" (attack 2026-12-01).
  if (typeof body.decision !== "string" || (body.resolution != null && typeof body.resolution !== "string")) {
    return send(e, 400, err(400, "decision must be grant or decline."), "decide " + id + ": bad type");
  }
  const decision = body.decision;
  const resolution = String(body.resolution || "").trim();
  if (decision !== "grant" && decision !== "decline") return send(e, 400, err(400, "decision must be grant or decline."), "decide " + id + ": bad decision");
  if (resolution.length > 300 || (decision === "decline" && !resolution)) {
    return send(e, 400, err(400, decision === "decline" ? "Give a short reason (1-300 characters)." : "resolution is at most 300 characters."), "decide " + id + ": bad resolution");
  }
  const status = decision === "grant" ? "granted" : "declined";
  // Atomic claim, as for reports: only one parallel decision on an open request wins.
  const claim = $app.db().newQuery("UPDATE supporter_requests SET status = {:st}, resolution = {:res}, updated = {:now} WHERE id = {:id} AND status = 'open'")
    .bind({ st: status, res: resolution, now: pbTime(Date.now()), id: rq.id }).execute();
  if (claim.rowsAffected() !== 1) return send(e, 409, err(409, "This request was already decided."), "decide " + id + ": not open");
  const uid = rq.getString("user");
  if (decision === "grant") {
    const u = findUser(uid);
    if (u && !u.getBool("supporter")) { u.set("supporter", true); $app.save(u); }
    tellMember(uid, true);
  } else {
    const lib = require(`${__hooks}/uc_lib.js`);
    lib.notify($app, { user: uid, kind: "system", link: "#profile", text: "The alumni office answered your supporter request: " + cut(resolution, 140) });
  }
  rq = $app.findRecordById("supporter_requests", rq.id);
  return send(e, 200, requestOut(rq, {}), "supporter request " + id + " " + status + " for " + uid);
};

H.supporters = function (e) {
  const get = query(e), pg = paging(get), parts = ["supporter = true"], params = {};
  const q = cut(get("q"), 100);
  if (q) { parts.push("instr(lower(name), lower({:q})) > 0"); params.q = q; }
  const res = listRecords("users", parts, params, "name ASC", pg);
  return send(e, 200, { page: pg.page, perPage: pg.perPage, totalItems: res.total, items: res.rows.map(memberOut) }, "q=" + q);
};

// Grant or revoke directly (e.g. after an invoice was paid, or a support year ended). Closes an open request.
H.supporterSet = function (e) {
  const id = String(e.request.pathValue("id") || "");
  const u = findUser(id);
  if (!u) return send(e, 404, err(404, "No member with this id."), "supporter set " + cut(id, 30));
  const body = e.requestInfo().body || {};
  if (typeof body.supporter !== "boolean") return send(e, 400, err(400, "supporter must be true or false."), "supporter set " + id + ": bad value");
  const note = cut(String(body.note || "").trim(), 200);
  const was = u.getBool("supporter");
  if (was !== body.supporter) { u.set("supporter", body.supporter); $app.save(u); tellMember(u.id, body.supporter); }
  $app.db().newQuery("UPDATE supporter_requests SET status = {:st}, resolution = {:res}, updated = {:now} WHERE user = {:u} AND status = 'open'")
    .bind({ st: body.supporter ? "granted" : "declined", res: body.supporter ? "Granted by the alumni office." : "Not granted.", now: pbTime(Date.now()), u: u.id }).execute();
  return send(e, 200, memberOut(u), "supporter " + (body.supporter ? "on" : "off") + " for " + u.id + (note ? ": " + note : ""));
};

// ------------------------------------------------------------------ alumni roster import (M7)
// The office's own graduate list, to see coverage and duplicates. No email is stored or returned: only a
// SHA-256 of the lower-cased address (dedup + member matching) and its domain.
const ROSTER_BATCH_MAX = 500;    // rows per import call (the page sends bigger files in chunks)
const ROSTER_TOTAL_MAX = 50000;  // rows in the roster altogether
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

// Roster cells: strings (numbers allowed, e.g. a year); format characters (zero-width, RTL override) removed,
// so a name can be neither invisible nor displayed reversed. Anything else (object, list, true) = invalid.
function cell(v) {
  if (v == null) return "";
  if (typeof v === "number" && isFinite(v)) v = String(v);
  if (typeof v !== "string") return null;
  return v.replace(/[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/g, "").replace(/\s+/g, " ").trim();
}
function norm(s) { const c = cell(s); return c == null ? "" : c; }

function rosterOut(r, cache) {
  return {
    id: r.id,
    name: r.getString("name"),
    programme: r.getString("programme"),
    grad_year: r.getInt("grad_year"),
    city: r.getString("city"),
    email_domain: r.getString("email_domain"),
    status: r.getString("status"),
    member_id: r.getString("member"),
    member_name: nameOf(cache, r.getString("member")),
    batch: r.getString("batch"),
    created: r.getDateTime("created").string(),
  };
}

H.rosterImport = function (e) {
  const body = e.requestInfo().body || {};
  const rows = body.rows;
  if (!Array.isArray(rows) || !rows.length || rows.length > ROSTER_BATCH_MAX) {
    return send(e, 400, err(400, "rows must be a list of 1-" + ROSTER_BATCH_MAX + " rows."), "roster import: bad rows");
  }
  const batch = cut(norm(body.batch), 60);
  // Member e-mail hashes, computed once per call (emails never leave this function).
  const memberByHash = {};
  const us = arrayOf(new DynamicModel({ id: "", email: "" }));
  $app.db().newQuery("SELECT id, email FROM users").all(us);
  us.forEach((u) => { if (u.email) memberByHash[$security.sha256(String(u.email).trim().toLowerCase())] = u.id; });

  const col = $app.findCollectionByNameOrId("alumni_roster");
  const out = { received: rows.length, added: 0, members: 0, possible: 0, duplicates: 0, invalid: 0, errors: [] };
  let full = -1;
  // One write transaction per call: the cap check and the dedup see every row of a parallel import
  // (attack 2026-12-01: 6 parallel imports of the same 20 rows stored 40-97). The UNIQUE index on
  // dedup_key is the second lock.
  $app.runInTransaction((tx) => {
  const have = tx.countRecords("alumni_roster");
  if (have + rows.length > ROSTER_TOTAL_MAX) { full = have; return; }
  const seen = {};
  const bad = (i, msg) => { out.invalid++; if (out.errors.length < 20) out.errors.push({ row: i + 1, message: msg }); };
  rows.forEach((raw, i) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return bad(i, "not a row");
    if (["name", "email", "programme", "city", "grad_year"].some((k) => cell(raw[k]) == null)) return bad(i, "values must be text");
    const name = norm(raw.name);
    const email = norm(raw.email).toLowerCase();
    const programme = norm(raw.programme), city = norm(raw.city);
    const gyRaw = norm(raw.grad_year);
    const gy = gyRaw === "" ? 0 : parseInt(gyRaw, 10);
    if (!name || name.length > 120) return bad(i, "name must be 1-120 characters");
    if (email && (email.length > 254 || !EMAIL_RE.test(email))) return bad(i, "email is not an address");
    if (gyRaw !== "" && !(String(gy) === gyRaw && gy >= 1950 && gy <= 2100)) return bad(i, "grad_year must be a year 1950-2100");
    if (programme.length > 120 || city.length > 80) return bad(i, "programme <= 120 and city <= 80 characters");
    const hash = email ? $security.sha256(email) : "";
    const key = hash || $security.sha256("n:" + name.toLowerCase() + "|" + programme.toLowerCase() + "|" + gy);
    if (seen[key]) { out.duplicates++; return; }
    seen[key] = 1;
    const dup = tx.countRecords("alumni_roster", $dbx.exp("dedup_key = {:k}", { k: key }))
      || (hash ? tx.countRecords("alumni_roster", $dbx.exp("email_hash = {:h}", { h: hash }))
        : tx.countRecords("alumni_roster", $dbx.exp("email_hash = '' AND lower(name) = {:n} AND lower(programme) = {:p} AND grad_year = {:g}",
          { n: name.toLowerCase(), p: programme.toLowerCase(), g: gy })));
    if (dup) { out.duplicates++; return; }
    let status = "new", member = hash ? (memberByHash[hash] || "") : "";
    if (member) status = "member";
    else {
      const m = new DynamicModel({ id: "" });
      try {
        tx.db().newQuery("SELECT id FROM users WHERE lower(name) = {:n} AND ({:g} = 0 OR grad_year = {:g}) LIMIT 1")
          .bind({ n: name.toLowerCase(), g: gy }).one(m);
        if (m.id) { status = "possible"; member = m.id; }
      } catch (_) { /* no row */ }
    }
    const r = new Record(col);
    r.set("name", name);
    r.set("email_hash", hash);
    r.set("dedup_key", key);
    r.set("email_domain", email ? cut(email.split("@")[1], 80) : "");
    r.set("programme", programme);
    r.set("grad_year", gy);
    r.set("city", city);
    r.set("status", status);
    if (member) r.set("member", member);
    r.set("batch", batch);
    r.set("imported_by", e.auth.id);
    tx.save(r);
    out.added++;
    if (status === "member") out.members++;
    if (status === "possible") out.possible++;
  });
  });
  if (full >= 0) return send(e, 400, err(400, "The roster holds at most " + ROSTER_TOTAL_MAX + " rows (now " + full + ")."), "roster import: full");
  return send(e, 200, out, "roster import batch=" + batch + " received=" + out.received + " added=" + out.added
    + " members=" + out.members + " possible=" + out.possible + " dup=" + out.duplicates + " invalid=" + out.invalid);
};

H.roster = function (e) {
  const get = query(e), pg = paging(get), parts = [], params = {};
  const st = get("status").toLowerCase();
  if (st === "new" || st === "member" || st === "possible") { parts.push("status = {:st}"); params.st = st; }
  else if (st && st !== "all") return send(e, 400, err(400, "status must be new, member, possible or all."), "bad status");
  const q = cut(get("q"), 100);
  if (q) { parts.push("(instr(lower(name), lower({:q})) > 0 OR instr(lower(programme), lower({:q})) > 0 OR instr(lower(city), lower({:q})) > 0)"); params.q = q; }
  const res = listRecords("alumni_roster", parts, params, "name ASC", pg);
  const cache = {};
  return send(e, 200, { page: pg.page, perPage: pg.perPage, totalItems: res.total, items: res.rows.map((r) => rosterOut(r, cache)) }, "status=" + st + " q=" + q);
};

H.rosterSummary = function (e) {
  const total = $app.countRecords("alumni_roster");
  const c = (s) => $app.countRecords("alumni_roster", $dbx.exp("status = {:s}", { s: s }));
  const members = c("member"), possible = c("possible");
  return send(e, 200, {
    total: total, new: c("new"), member: members, possible: possible,
    coverage_pct: total ? Math.round(1000 * members / total) / 10 : 0,
    members_total: $app.countRecords("users"),
    generated: pbTime(Date.now()),
  }, "");
};

H.rosterRemove = function (e) {
  const id = String(e.request.pathValue("id") || "");
  let r = null;
  if (ID_RE.test(id)) { try { r = $app.findRecordById("alumni_roster", id); } catch (_) { r = null; } }
  if (!r) return send(e, 404, err(404, "No roster row with this id."), "roster remove " + cut(id, 30));
  $app.delete(r);
  return send(e, 200, { id: id, removed: true }, "roster remove " + id);
};

const OFFICE_ROUTES = {
  stats: 1, members: 1, posts: 1, hide: 1, unhide: 1, reports: 1, resolve: 1, breakdown: 1, csv: 1, officeAnnounce: 1,
  supporterRequests: 1, supporterDecide: 1, supporters: 1, supporterSet: 1,
  rosterImport: 1, roster: 1, rosterSummary: 1, rosterRemove: 1,
};

// Entry point for office routes: a signed-in member with the server-owned flag office_admin.
function handleOffice(e, name) {
  const a = e.auth;
  ACTOR = a && a.id ? a.id : "anonymous";   // refusals of anonymous calls are audited as office:anonymous
  try {
    if (!a || a.collection().name !== "users") return send(e, 401, err(401, "Sign in first."), "office refused: not signed in");
    if (!a.getBool("office_admin")) return send(e, 403, err(403, "This page is for the alumni office."), "office refused: not office_admin");
    if (!OFFICE_ROUTES[name]) return send(e, 404, err(404, "Unknown."), "office unknown " + name);
    return H[name](e);
  } catch (x) {
    console.log("uc_office: " + name + " failed: " + x);
    return send(e, 500, err(500, "Something went wrong."), cut(name + " failed: " + x, 300));
  } finally {
    ACTOR = "";
  }
}

// Entry point for every keyed route: auth, then the handler; any refusal or crash is audited too.
function handle(e, name) {
  const st = checkKey(e);
  if (st === 501) return send(e, 501, err(501, "The agent API is not switched on."), "refused: no key on server");
  if (st === 401) return send(e, 401, err(401, "Missing or wrong agent key."), "refused: bad key");
  try {
    return H[name](e);
  } catch (x) {
    console.log("uc_agent: " + name + " failed: " + x);
    return send(e, 500, err(500, "Something went wrong."), cut(name + " failed: " + x, 300));
  }
}

// Embedded copy of docs/agent-api.openapi.json (the hooks dir is deployed alone). Re-sync after editing the doc;
// backend/verify_agent.py fails when the served spec differs from the file.
const SPEC = /*SPEC-BEGIN*/{"openapi":"3.1.0","info":{"title":"UniCircle admin agent API","version":"1.0.0","description":"Admin API for AI agents (Claude, ChatGPT, Gemini) that help run the UniCircle alumni network: weekly numbers, member lookup, post moderation, the report queue, announcements and the audit log. One admin key (Bearer). Never returns emails, phone numbers, tester secrets or tokens. Every call, refused ones included, is written to an audit log. Lists are paginated with at most 50 items per page."},"servers":[{"url":"https://api.unicircle.eu"}],"security":[{"bearerAuth":[]}],"paths":{"/api/uc/agent/stats":{"get":{"operationId":"getStats","summary":"Friday view: the network's key numbers for the last week","description":"Members total, new members (7 days), active members (7 days: distinct members who posted, commented, liked or sent a message), posts and comments (7 days), mentorships closed (30 days), open reports and open jobs.","responses":{"200":{"description":"Key numbers","content":{"application/json":{"schema":{"$ref":"#/components/schemas/Stats"}}}},"401":{"$ref":"#/components/responses/Unauthorized"},"501":{"$ref":"#/components/responses/NotEnabled"}}}},"/api/uc/agent/members":{"get":{"operationId":"listMembers","summary":"Search members (no emails or phone numbers)","description":"Newest first. q searches name and headline. Filters combine with AND.","parameters":[{"name":"q","in":"query","required":false,"description":"Text in name or headline","schema":{"type":"string","maxLength":100}},{"name":"programme","in":"query","required":false,"description":"Exact programme name","schema":{"type":"string","maxLength":120}},{"name":"grad_year","in":"query","required":false,"description":"Graduation year","schema":{"type":"integer","minimum":1950,"maximum":2100}},{"name":"tutorial_group","in":"query","required":false,"description":"Exact tutorial group","schema":{"type":"string","maxLength":40}},{"$ref":"#/components/parameters/page"},{"$ref":"#/components/parameters/perPage"}],"responses":{"200":{"description":"One page of members","content":{"application/json":{"schema":{"$ref":"#/components/schemas/MemberPage"}}}},"401":{"$ref":"#/components/responses/Unauthorized"},"501":{"$ref":"#/components/responses/NotEnabled"}}}},"/api/uc/agent/posts":{"get":{"operationId":"listPosts","summary":"List posts for moderation (text cut to 500 characters)","parameters":[{"name":"q","in":"query","required":false,"description":"Text in the post or its title","schema":{"type":"string","maxLength":100}},{"name":"tag","in":"query","required":false,"description":"Hashtag without #, e.g. finance","schema":{"type":"string","maxLength":30}},{"name":"hidden","in":"query","required":false,"description":"true = only hidden posts, false = only visible posts, empty = both","schema":{"type":"string","enum":["","true","false"]}},{"$ref":"#/components/parameters/page"},{"$ref":"#/components/parameters/perPage"}],"responses":{"200":{"description":"One page of posts","content":{"application/json":{"schema":{"$ref":"#/components/schemas/PostPage"}}}},"401":{"$ref":"#/components/responses/Unauthorized"},"501":{"$ref":"#/components/responses/NotEnabled"}}}},"/api/uc/agent/posts/{id}/hide":{"post":{"operationId":"hidePost","summary":"Hide a post from members (the author still sees it)","parameters":[{"$ref":"#/components/parameters/id"}],"requestBody":{"required":false,"content":{"application/json":{"schema":{"$ref":"#/components/schemas/ModerationNote"}}}},"responses":{"200":{"description":"Post after the change","content":{"application/json":{"schema":{"$ref":"#/components/schemas/Post"}}}},"401":{"$ref":"#/components/responses/Unauthorized"},"404":{"$ref":"#/components/responses/NotFound"},"501":{"$ref":"#/components/responses/NotEnabled"}}}},"/api/uc/agent/posts/{id}/unhide":{"post":{"operationId":"unhidePost","summary":"Show a hidden post to members again","parameters":[{"$ref":"#/components/parameters/id"}],"requestBody":{"required":false,"content":{"application/json":{"schema":{"$ref":"#/components/schemas/ModerationNote"}}}},"responses":{"200":{"description":"Post after the change","content":{"application/json":{"schema":{"$ref":"#/components/schemas/Post"}}}},"401":{"$ref":"#/components/responses/Unauthorized"},"404":{"$ref":"#/components/responses/NotFound"},"501":{"$ref":"#/components/responses/NotEnabled"}}}},"/api/uc/agent/reports":{"get":{"operationId":"listReports","summary":"The report queue (oldest first)","parameters":[{"name":"status","in":"query","required":false,"description":"open (default), actioned, dismissed or all","schema":{"type":"string","enum":["open","actioned","dismissed","all"]}},{"$ref":"#/components/parameters/page"},{"$ref":"#/components/parameters/perPage"}],"responses":{"200":{"description":"One page of reports","content":{"application/json":{"schema":{"$ref":"#/components/schemas/ReportPage"}}}},"401":{"$ref":"#/components/responses/Unauthorized"},"501":{"$ref":"#/components/responses/NotEnabled"}}}},"/api/uc/agent/reports/{id}/resolve":{"post":{"operationId":"resolveReport","summary":"Resolve an open report; actioned also hides the reported post, comment or job","parameters":[{"$ref":"#/components/parameters/id"}],"requestBody":{"required":true,"content":{"application/json":{"schema":{"type":"object","required":["status","resolution"],"properties":{"status":{"type":"string","enum":["actioned","dismissed"],"description":"actioned = the report was right (item gets hidden); dismissed = no action"},"resolution":{"type":"string","minLength":1,"maxLength":300,"description":"Short reason, kept with the report"}}}}}},"responses":{"200":{"description":"Report after the change","content":{"application/json":{"schema":{"$ref":"#/components/schemas/Report"}}}},"400":{"$ref":"#/components/responses/BadRequest"},"401":{"$ref":"#/components/responses/Unauthorized"},"404":{"$ref":"#/components/responses/NotFound"},"409":{"description":"The report is already resolved","content":{"application/json":{"schema":{"$ref":"#/components/schemas/Error"}}}},"501":{"$ref":"#/components/responses/NotEnabled"}}}},"/api/uc/agent/announcements":{"post":{"operationId":"createAnnouncement","summary":"Publish an announcement to the feed (posted by the UniCircle team account)","requestBody":{"required":true,"content":{"application/json":{"schema":{"type":"object","required":["title","text"],"properties":{"title":{"type":"string","minLength":1,"maxLength":160},"text":{"type":"string","minLength":1,"maxLength":5000}}}}}},"responses":{"200":{"description":"The new announcement","content":{"application/json":{"schema":{"$ref":"#/components/schemas/Post"}}}},"400":{"$ref":"#/components/responses/BadRequest"},"401":{"$ref":"#/components/responses/Unauthorized"},"501":{"$ref":"#/components/responses/NotEnabled"}}}},"/api/uc/agent/audit":{"get":{"operationId":"listAudit","summary":"Last calls of this API (newest first)","parameters":[{"$ref":"#/components/parameters/page"},{"$ref":"#/components/parameters/perPage"}],"responses":{"200":{"description":"One page of audit rows","content":{"application/json":{"schema":{"$ref":"#/components/schemas/AuditPage"}}}},"401":{"$ref":"#/components/responses/Unauthorized"},"501":{"$ref":"#/components/responses/NotEnabled"}}}},"/api/uc/agent/openapi.json":{"get":{"operationId":"getOpenApi","summary":"This specification (public, no key needed)","security":[],"responses":{"200":{"description":"OpenAPI 3.1 document","content":{"application/json":{"schema":{"type":"object"}}}}}}}},"components":{"securitySchemes":{"bearerAuth":{"type":"http","scheme":"bearer","description":"The admin key UC_AGENT_KEY"}},"parameters":{"id":{"name":"id","in":"path","required":true,"description":"Record id (15 characters)","schema":{"type":"string","pattern":"^[a-z0-9]{15}$"}},"page":{"name":"page","in":"query","required":false,"description":"Page number, starts at 1","schema":{"type":"integer","minimum":1,"default":1}},"perPage":{"name":"perPage","in":"query","required":false,"description":"Items per page, at most 50","schema":{"type":"integer","minimum":1,"maximum":50,"default":20}}},"responses":{"Unauthorized":{"description":"Missing or wrong key","content":{"application/json":{"schema":{"$ref":"#/components/schemas/Error"}}}},"NotEnabled":{"description":"The API is switched off on the server (no key, or no announcement author configured)","content":{"application/json":{"schema":{"$ref":"#/components/schemas/Error"}}}},"NotFound":{"description":"No such record","content":{"application/json":{"schema":{"$ref":"#/components/schemas/Error"}}}},"BadRequest":{"description":"Invalid input","content":{"application/json":{"schema":{"$ref":"#/components/schemas/Error"}}}}},"schemas":{"Error":{"type":"object","properties":{"status":{"type":"integer"},"message":{"type":"string"}}},"Stats":{"type":"object","properties":{"members_total":{"type":"integer"},"members_new_7d":{"type":"integer"},"members_active_7d":{"type":"integer","description":"Distinct members who posted, commented, liked or sent a message in the last 7 days"},"posts_7d":{"type":"integer"},"comments_7d":{"type":"integer"},"mentorships_closed_30d":{"type":"integer"},"reports_open":{"type":"integer"},"jobs_open":{"type":"integer"},"generated":{"type":"string","description":"UTC time of the numbers"}}},"Member":{"type":"object","properties":{"id":{"type":"string"},"name":{"type":"string"},"headline":{"type":"string"},"location":{"type":"string"},"programme":{"type":"string"},"grad_year":{"type":"integer"},"tutorial_group":{"type":"string"},"role":{"type":"string"},"mentor":{"type":"boolean"},"supporter":{"type":"boolean"},"created":{"type":"string"}}},"Post":{"type":"object","properties":{"id":{"type":"string"},"author_name":{"type":"string"},"title":{"type":"string"},"text":{"type":"string","description":"At most 500 characters"},"likes":{"type":"integer"},"comments_count":{"type":"integer"},"hidden":{"type":"boolean"},"kind":{"type":"string"},"created":{"type":"string"}}},"Report":{"type":"object","properties":{"id":{"type":"string"},"item_type":{"type":"string","enum":["post","comment","job","user","unknown"]},"item_id":{"type":"string"},"item_preview":{"type":"string","description":"First 200 characters of the reported item (or the member's name)"},"item_hidden":{"type":"boolean"},"reporter_name":{"type":"string"},"reason":{"type":"string"},"note":{"type":"string"},"status":{"type":"string"},"resolution":{"type":"string"},"created":{"type":"string"}}},"AuditRow":{"type":"object","properties":{"id":{"type":"string"},"method":{"type":"string"},"path":{"type":"string"},"status":{"type":"integer"},"ip":{"type":"string"},"agent":{"type":"string"},"note":{"type":"string"},"created":{"type":"string"}}},"ModerationNote":{"type":"object","properties":{"note":{"type":"string","maxLength":200,"description":"Why (kept in the audit log)"}}},"MemberPage":{"type":"object","properties":{"page":{"type":"integer"},"perPage":{"type":"integer"},"totalItems":{"type":"integer"},"items":{"type":"array","items":{"$ref":"#/components/schemas/Member"}}}},"PostPage":{"type":"object","properties":{"page":{"type":"integer"},"perPage":{"type":"integer"},"totalItems":{"type":"integer"},"items":{"type":"array","items":{"$ref":"#/components/schemas/Post"}}}},"ReportPage":{"type":"object","properties":{"page":{"type":"integer"},"perPage":{"type":"integer"},"totalItems":{"type":"integer"},"items":{"type":"array","items":{"$ref":"#/components/schemas/Report"}}}},"AuditPage":{"type":"object","properties":{"page":{"type":"integer"},"perPage":{"type":"integer"},"totalItems":{"type":"integer"},"items":{"type":"array","items":{"$ref":"#/components/schemas/AuditRow"}}}}}}}/*SPEC-END*/;

function openapi(e) {
  return e.json(200, SPEC);
}

module.exports = { handle: handle, handleOffice: handleOffice, openapi: openapi, SPEC: SPEC };
