/// <reference path="../pb_data/types.d.ts" />
// Supporter requests (M6). A member asks to become a supporter; the alumni office grants or declines it in the
// console (routes in uc_office.pb.js, handlers in uc_agent_lib.js). Payment is manual (an invoice from the office),
// never in the app. Rules (init_schema.py): members create and read only their own; status and resolution are
// server-owned. Here: members only, not when already a supporter, at most one open request (also a partial
// UNIQUE index, so two parallel creates cannot both pass), status forced to "open".

onRecordCreateRequest((e) => {
  const lib = require(`${__hooks}/uc_lib.js`);
  const me = lib.member(e);
  if (!me) throw new ForbiddenError("Members only.");
  if (me.getBool("supporter")) throw new BadRequestError("You are already a supporter. Thank you!");
  if (lib.exists(e.app, "supporter_requests", "user = {:u} && status = 'open'", { u: me.id })) {
    throw new BadRequestError("Your request is already with the alumni office.");
  }
  const msg = String(e.record.getString("message") || "").trim();
  e.record.set("message", msg.slice(0, 500));
  e.record.set("status", "open");
  e.record.set("resolution", "");
  e.next();
}, "supporter_requests");
