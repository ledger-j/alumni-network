/// <reference path="../pb_data/types.d.ts" />
// UniCircle social layer hooks (lane B1). Contract: docs/social/CONTRACT.md, section "Hook behaviour".
// API rules in backend/init_schema.py cover ownership and server-owned fields (likes, comments_count,
// hidden, tags, notifications); these hooks do what rules cannot: counters, hashtags, notifications,
// block checks, report thresholds and the classmates route. Gate: backend/verify_social.py.
// Each handler requires uc_lib.js itself (PocketBase runs handlers in isolated contexts).

// ---------------------------------------------------------------- posts: hashtags (every save, also server saves)
onRecordCreate((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  e.record.set("tags", lib.extractTags(e.record.getString("title") + " " + e.record.getString("text")));
  e.next();
}, "posts");

onRecordUpdate((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  e.record.set("tags", lib.extractTags(e.record.getString("title") + " " + e.record.getString("text")));
  e.next();
}, "posts");

// ---------------------------------------------------------------- likes
onRecordCreateRequest((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const me = lib.member(e);
  if (me) {
    let post;
    try { post = e.app.findRecordById("posts", e.record.getString("post")); } catch (_) { throw new BadRequestError("Unknown post."); }
    if (post.getBool("hidden") && post.getString("author") !== me.id) throw new BadRequestError("Unknown post.");
    if (lib.isBlocked(e.app, post.getString("author"), me.id)) throw new ForbiddenError("You cannot react to this post.");
  }
  e.next();
}, "post_likes");

onRecordAfterCreateSuccess((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const postId = e.record.getString("post"), actor = e.record.getString("user");
  try { lib.recountPost(e.app, postId); } catch (err) { console.log("[social] like recount: " + err); }
  try {
    const post = e.app.findRecordById("posts", postId);
    lib.notify(e.app, { user: post.getString("author"), actor: actor, kind: "like", post: postId, dedupe: true,
      text: lib.displayName(e.app, actor) + " liked your post", link: "#feed?post=" + postId });
  } catch (_) { /* post gone */ }
  e.next();
}, "post_likes");

onRecordAfterDeleteSuccess((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  try { lib.recountPost(e.app, e.record.getString("post")); } catch (err) { console.log("[social] unlike recount: " + err); }
  e.next();
}, "post_likes");

// ---------------------------------------------------------------- comments
onRecordCreateRequest((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const me = lib.member(e);
  let post;
  try { post = e.app.findRecordById("posts", e.record.getString("post")); } catch (_) { throw new BadRequestError("Unknown post."); }
  if (me) {
    if (post.getBool("hidden") && post.getString("author") !== me.id) throw new BadRequestError("Unknown post.");
    if (lib.isBlocked(e.app, post.getString("author"), me.id)) throw new ForbiddenError("You cannot comment on this post.");
  }
  // One-level replies: the parent must be on the same post; a reply to a reply hangs under its root.
  const parentId = e.record.getString("parent");
  if (parentId) {
    let parent;
    try { parent = e.app.findRecordById("comments", parentId); } catch (_) { throw new BadRequestError("Unknown comment."); }
    if (parent.getString("post") !== post.id) throw new BadRequestError("The reply must be on the same post.");
    if (parent.getString("parent")) e.record.set("parent", parent.getString("parent"));
  }
  e.next();
}, "comments");

onRecordAfterCreateSuccess((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const postId = e.record.getString("post"), actor = e.record.getString("author");
  try { lib.recountPost(e.app, postId); } catch (err) { console.log("[social] comment recount: " + err); }
  try {
    const post = e.app.findRecordById("posts", postId);
    const postAuthor = post.getString("author");
    const name = lib.displayName(e.app, actor);
    const link = "#feed?post=" + postId;
    let parentAuthor = "";
    const parentId = e.record.getString("parent");
    if (parentId) {
      try { parentAuthor = e.app.findRecordById("comments", parentId).getString("author"); } catch (_) { /* gone */ }
    }
    if (parentAuthor) lib.notify(e.app, { user: parentAuthor, actor: actor, kind: "reply", post: postId, link: link,
      text: name + " replied to your comment" });
    // The post author hears about it once: as the reply above when they wrote the parent, else as a comment.
    if (postAuthor !== parentAuthor) lib.notify(e.app, { user: postAuthor, actor: actor, kind: "comment", post: postId,
      link: link, text: name + " commented on your post" });
  } catch (_) { /* post gone */ }
  e.next();
}, "comments");

onRecordAfterUpdateSuccess((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  try { lib.recountPost(e.app, e.record.getString("post")); } catch (err) { console.log("[social] comment recount: " + err); }
  e.next();
}, "comments");

onRecordAfterDeleteSuccess((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  try { lib.recountPost(e.app, e.record.getString("post")); } catch (err) { console.log("[social] comment recount: " + err); }
  e.next();
}, "comments");

// ---------------------------------------------------------------- follows
onRecordCreateRequest((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const me = lib.member(e);
  if (me) {
    const other = e.record.getString("following");
    if (other === me.id) throw new BadRequestError("You cannot follow yourself.");
    if (lib.isBlocked(e.app, other, me.id) || lib.isBlocked(e.app, me.id, other)) throw new ForbiddenError("You cannot follow this member.");
  }
  e.next();
}, "follows");

onRecordAfterCreateSuccess((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const actor = e.record.getString("follower");
  lib.notify(e.app, { user: e.record.getString("following"), actor: actor, kind: "follow", dedupe: true,
    text: lib.displayName(e.app, actor) + " started following you", link: "#profile?id=" + actor });
  e.next();
}, "follows");

// ---------------------------------------------------------------- notifications for the existing doors
onRecordAfterCreateSuccess((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const actor = e.record.getString("sender");
  // one unread "message" notification per sender is enough (the inbox shows the rest)
  lib.notify(e.app, { user: e.record.getString("recipient"), actor: actor, kind: "message", dedupe: true,
    text: lib.displayName(e.app, actor) + " sent you a message", link: "#network?chat=" + actor });
  e.next();
}, "messages");

onRecordAfterCreateSuccess((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const actor = e.record.getString("mentee");
  const what = e.record.getString("kind") === "tutoring" ? "tutoring" : "mentoring";
  lib.notify(e.app, { user: e.record.getString("mentor"), actor: actor, kind: "mentorship",
    text: lib.displayName(e.app, actor) + " asked you for " + what, link: "#mentoring?request=" + e.record.id });
  e.next();
}, "mentorships");

onRecordAfterCreateSuccess((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const actor = e.record.getString("from");
  lib.notify(e.app, { user: e.record.getString("to"), actor: actor, kind: "collab",
    text: lib.displayName(e.app, actor) + " sent you a collaboration request", link: "#network?collab=" + e.record.id });
  e.next();
}, "collab_requests");

onRecordAfterCreateSuccess((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const actor = e.record.getString("user");
  try {
    const ev = e.app.findRecordById("events", e.record.getString("event"));
    lib.notify(e.app, { user: ev.getString("host"), actor: actor, kind: "rsvp",
      text: (lib.displayName(e.app, actor) + " is going to " + ev.getString("title")).slice(0, 200), link: "#events?id=" + ev.id });
  } catch (_) { /* event gone */ }
  e.next();
}, "rsvps");

// ---------------------------------------------------------------- reports: 3 distinct open reporters hide the item
onRecordCreateRequest((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const me = lib.member(e);
  const targets = ["post", "comment", "job", "target_user"].filter((f) => e.record.getString(f));
  if (targets.length !== 1) throw new BadRequestError("Report exactly one item: a post, a comment, a job or a member.");
  const field = targets[0], id = e.record.getString(field);
  if (me) {
    if (field === "target_user" && id === me.id) throw new BadRequestError("You cannot report yourself.");
    if (lib.exists(e.app, "reports", "reporter = {:r} && " + field + " = {:id} && (status = 'open' || status = '')", { r: me.id, id: id })) {
      throw new BadRequestError("You already reported this.");
    }
  }
  e.record.set("status", "open");
  e.next();
}, "reports");

onRecordAfterCreateSuccess((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const field = ["post", "comment", "job"].filter((f) => e.record.getString(f))[0];
  if (field) {
    const id = e.record.getString(field);
    try {
      if (lib.openReporters(e.app, field, id) >= lib.REPORT_HIDE_AT) {
        const coll = field === "post" ? "posts" : field === "comment" ? "comments" : "jobs";
        const item = e.app.findRecordById(coll, id);
        if (!item.getBool("hidden")) {
          item.set("hidden", true);
          e.app.save(item);
          console.log("[reports] hid " + coll + "/" + id + " after " + lib.REPORT_HIDE_AT + " reports");
          if (field === "comment") lib.recountPost(e.app, item.getString("post"));
        }
      }
    } catch (err) { console.log("[reports] threshold check failed: " + err); }
  }
  e.next();
}, "reports");

// ---------------------------------------------------------------- classmates at an event (M1 cohort hook)
// Members going (rsvps) who share programme + grad_year, or tutorial_group, with the caller.
// Counts for everyone; names only for supporters (M6), others get [].
// Non-supporters: a count below 3 is reported as 0 with `few: true` (attack 2026-11-30: cohort fields are
// self-declared, so copying one member's unique tutorial group would otherwise reveal that member's RSVP).
routerAdd("GET", "/api/uc/events/{id}/classmates", (e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const meId = e.auth.id;
  let ev;
  try { ev = e.app.findRecordById("events", e.request.pathValue("id")); } catch (_) { throw new NotFoundError("Unknown event."); }
  if (ev.getBool("hidden")) throw new NotFoundError("Unknown event.");
  const me = e.app.findRecordById("users", meId);
  const norm = (s) => String(s || "").trim().toLowerCase();
  const myTut = norm(me.getString("tutorial_group")), myProg = norm(me.getString("programme")), myYear = me.getInt("grad_year");
  const out = { same_tutorial: 0, same_programme_year: 0, names: [] };
  const supporter = me.getBool("supporter");
  if (!myTut && !(myProg && myYear)) return e.json(200, out);
  const going = e.app.findRecordsByFilter("rsvps", "event = {:e} && user != {:me}", "created", 2000, 0, { e: ev.id, me: meId });
  going.forEach((r) => {
    let u;
    try { u = e.app.findRecordById("users", r.getString("user")); } catch (_) { return; }
    if (lib.isBlocked(e.app, u.id, meId) || lib.isBlocked(e.app, meId, u.id)) return;
    const tut = !!myTut && norm(u.getString("tutorial_group")) === myTut;
    const py = !!myProg && !!myYear && norm(u.getString("programme")) === myProg && u.getInt("grad_year") === myYear;
    if (tut) out.same_tutorial++;
    if (py) out.same_programme_year++;
    if ((tut || py) && supporter && out.names.length < 50) out.names.push(lib.displayName(e.app, u.id));
  });
  if (!supporter) {
    const K = 3;
    out.few = (out.same_tutorial > 0 && out.same_tutorial < K) || (out.same_programme_year > 0 && out.same_programme_year < K);
    if (out.same_tutorial < K) out.same_tutorial = 0;
    if (out.same_programme_year < K) out.same_programme_year = 0;
  }
  return e.json(200, out);
}, $apis.requireAuth("users"));
