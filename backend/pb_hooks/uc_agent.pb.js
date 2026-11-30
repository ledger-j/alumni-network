/// <reference path="../pb_data/types.d.ts" />
// UniCircle admin agent API (contract: docs/social/CONTRACT.md "Agent API"; guide: docs/agent-api.md).
// One admin key in the server env (UC_AGENT_KEY, 32+ characters, Jean sets it in /opt/unicircle/.env):
//   Authorization: Bearer <UC_AGENT_KEY>
// Key unset/short -> 501, wrong or missing -> 401 (constant-time compare). Every keyed call, refused ones
// included, writes one agent_audit row. Announcements are posted as UC_AGENT_AUTHOR (user id or email).
// PocketBase runs each handler in an isolated VM, so all logic lives in the module uc_agent_lib.js.
// Rate limit label: /api/uc/agent/ (backend/init_schema.py, UC_RATE_LIMITS=1).

routerAdd("GET", "/api/uc/agent/stats", (e) => require(`${__hooks}/uc_agent_lib.js`).handle(e, "stats"));
routerAdd("GET", "/api/uc/agent/members", (e) => require(`${__hooks}/uc_agent_lib.js`).handle(e, "members"));
routerAdd("GET", "/api/uc/agent/posts", (e) => require(`${__hooks}/uc_agent_lib.js`).handle(e, "posts"));
routerAdd("POST", "/api/uc/agent/posts/{id}/hide", (e) => require(`${__hooks}/uc_agent_lib.js`).handle(e, "hide"));
routerAdd("POST", "/api/uc/agent/posts/{id}/unhide", (e) => require(`${__hooks}/uc_agent_lib.js`).handle(e, "unhide"));
routerAdd("GET", "/api/uc/agent/reports", (e) => require(`${__hooks}/uc_agent_lib.js`).handle(e, "reports"));
routerAdd("POST", "/api/uc/agent/reports/{id}/resolve", (e) => require(`${__hooks}/uc_agent_lib.js`).handle(e, "resolve"));
routerAdd("POST", "/api/uc/agent/announcements", (e) => require(`${__hooks}/uc_agent_lib.js`).handle(e, "announce"));
routerAdd("GET", "/api/uc/agent/audit", (e) => require(`${__hooks}/uc_agent_lib.js`).handle(e, "audit"));

// Public: the OpenAPI 3.1 spec (same document as docs/agent-api.openapi.json). Not audited: it carries no data.
routerAdd("GET", "/api/uc/agent/openapi.json", (e) => require(`${__hooks}/uc_agent_lib.js`).openapi(e));
