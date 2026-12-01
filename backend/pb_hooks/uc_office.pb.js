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

// Supporters (M6): requests from members, grant/decline, the list of supporters, direct grant/revoke.
routerAdd("GET", "/api/uc/office/supporter-requests", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "supporterRequests"));
routerAdd("POST", "/api/uc/office/supporter-requests/{id}/decide", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "supporterDecide"));
routerAdd("GET", "/api/uc/office/supporters", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "supporters"));
routerAdd("POST", "/api/uc/office/members/{id}/supporter", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "supporterSet"));

// Alumni roster (M7): import the office's graduate list (no emails stored), see coverage, duplicates, matches.
routerAdd("POST", "/api/uc/office/roster/import", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "rosterImport"));
routerAdd("GET", "/api/uc/office/roster", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "roster"));
routerAdd("GET", "/api/uc/office/roster/summary", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "rosterSummary"));
routerAdd("POST", "/api/uc/office/roster/{id}/remove", (e) => require(`${__hooks}/uc_agent_lib.js`).handleOffice(e, "rosterRemove"));
