/// <reference path="../pb_data/types.d.ts" />
// Alumni-office console (M7): the same moderation and numbers as the agent API, for a signed-in member
// whose server-owned flag `users.office_admin` is true (set by a superuser only; NO_SERVER in init_schema.py).
// Every call, refused ones included, is written to agent_audit with the note prefix "office:<user id>".
// Handlers live in uc_agent_lib.js (shared with uc_agent.pb.js). The page is js/pages/office.js (#office).

routerAdd("GET", "/api/uc/office/stats", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "stats"));
routerAdd("GET", "/api/uc/office/breakdown", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "breakdown"));
routerAdd("GET", "/api/uc/office/members", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "members"));
routerAdd("GET", "/api/uc/office/members.csv", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "csv"));
routerAdd("GET", "/api/uc/office/posts", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "posts"));
routerAdd("POST", "/api/uc/office/posts/{id}/hide", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "hide"));
routerAdd("POST", "/api/uc/office/posts/{id}/unhide", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "unhide"));
routerAdd("GET", "/api/uc/office/reports", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "reports"));
routerAdd("POST", "/api/uc/office/reports/{id}/resolve", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "resolve"));
routerAdd("POST", "/api/uc/office/announcements", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "officeAnnounce"));
