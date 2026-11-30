#!/usr/bin/env node
// UniCircle admin agent API as a stdio MCP server (zero dependencies, Node 18+).
// JSON-RPC 2.0, one message per line on stdin/stdout. Implements initialize, ping, tools/list, tools/call.
// One tool per route of /api/uc/agent/* (docs/agent-api.md, docs/agent-api.openapi.json).
// Env: UC_API (default https://api.unicircle.eu), UC_AGENT_KEY (the admin key; never logged or echoed).
// Logs go to stderr only; stdout carries protocol messages only.

import { createInterface } from "node:readline";

const API = (process.env.UC_API || "https://api.unicircle.eu").replace(/\/+$/, "");
const KEY = process.env.UC_AGENT_KEY || "";
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const log = (...a) => process.stderr.write("[uc-agent-mcp] " + a.join(" ") + "\n");

const page = { page: { type: "integer", minimum: 1, description: "Page number, starts at 1" },
  perPage: { type: "integer", minimum: 1, maximum: 50, description: "Items per page (max 50)" } };
const idArg = { id: { type: "string", pattern: "^[a-z0-9]{15}$", description: "Post id (15 characters)" } };

const TOOLS = [
  { name: "get_stats", method: "GET", path: "/stats", query: [],
    description: "Friday view of the UniCircle network: members total, new and active members (7 days), posts and comments (7 days), mentorships closed (30 days), open reports, open jobs.",
    inputSchema: { type: "object", properties: {} } },
  { name: "list_members", method: "GET", path: "/members", query: ["q", "programme", "grad_year", "tutorial_group", "page", "perPage"],
    description: "Search members by name/headline, programme, graduation year or tutorial group. Returns public profile fields only (no emails or phone numbers).",
    inputSchema: { type: "object", properties: { q: { type: "string", description: "Text in name or headline" },
      programme: { type: "string" }, grad_year: { type: "integer", minimum: 1950, maximum: 2100 },
      tutorial_group: { type: "string" }, ...page } } },
  { name: "list_posts", method: "GET", path: "/posts", query: ["q", "tag", "hidden", "page", "perPage"],
    description: "List feed posts for moderation (newest first, text cut to 500 characters). Filter by text, hashtag or hidden state.",
    inputSchema: { type: "object", properties: { q: { type: "string" }, tag: { type: "string", description: "Hashtag without #" },
      hidden: { type: "string", enum: ["", "true", "false"] }, ...page } } },
  { name: "hide_post", method: "POST", path: "/posts/{id}/hide", body: ["note"],
    description: "Hide a post from members (its author still sees it). Give a short note why; it is kept in the audit log.",
    inputSchema: { type: "object", required: ["id"], properties: { ...idArg, note: { type: "string", maxLength: 200 } } } },
  { name: "unhide_post", method: "POST", path: "/posts/{id}/unhide", body: ["note"],
    description: "Show a hidden post to members again.",
    inputSchema: { type: "object", required: ["id"], properties: { ...idArg, note: { type: "string", maxLength: 200 } } } },
  { name: "list_reports", method: "GET", path: "/reports", query: ["status", "page", "perPage"],
    description: "The moderation report queue (oldest first). status: open (default), actioned, dismissed or all.",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ["open", "actioned", "dismissed", "all"] }, ...page } } },
  { name: "resolve_report", method: "POST", path: "/reports/{id}/resolve", body: ["status", "resolution"],
    description: "Resolve an open report. actioned = the report was right and the reported post/comment/job gets hidden; dismissed = no action.",
    inputSchema: { type: "object", required: ["id", "status", "resolution"], properties: {
      id: { type: "string", pattern: "^[a-z0-9]{15}$", description: "Report id" },
      status: { type: "string", enum: ["actioned", "dismissed"] },
      resolution: { type: "string", minLength: 1, maxLength: 300, description: "Short reason" } } } },
  { name: "create_announcement", method: "POST", path: "/announcements", body: ["title", "text"],
    description: "Publish an announcement to the member feed, posted by the UniCircle team account. Visible to all members at once: confirm the wording with the human first.",
    inputSchema: { type: "object", required: ["title", "text"], properties: {
      title: { type: "string", minLength: 1, maxLength: 160 }, text: { type: "string", minLength: 1, maxLength: 5000 } } } },
  { name: "list_audit", method: "GET", path: "/audit", query: ["page", "perPage"],
    description: "The last calls made to the admin agent API (who, what, result).",
    inputSchema: { type: "object", properties: { ...page } } },
];

async function callTool(tool, args) {
  if (!KEY) return { isError: true, content: [{ type: "text", text: "UC_AGENT_KEY is not set in the MCP server environment." }] };
  args = args || {};
  let path = tool.path;
  if (path.includes("{id}")) {
    const id = String(args.id || "");
    if (!/^[a-z0-9]{15}$/.test(id)) return { isError: true, content: [{ type: "text", text: "id must be a 15-character record id." }] };
    path = path.replace("{id}", id);
  }
  const qs = new URLSearchParams();
  for (const k of tool.query || []) if (args[k] !== undefined && args[k] !== null && args[k] !== "") qs.set(k, String(args[k]));
  let body;
  if (tool.method === "POST") {
    body = {};
    for (const k of tool.body || []) if (args[k] !== undefined) body[k] = args[k];
  }
  const url = `${API}/api/uc/agent${path}${qs.toString() ? "?" + qs : ""}`;
  let res, text;
  try {
    res = await fetch(url, {
      method: tool.method,
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", "User-Agent": "uc-agent-mcp/1.0" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    text = await res.text();
  } catch (x) {
    return { isError: true, content: [{ type: "text", text: `Request failed: ${x.message}` }] };
  }
  let out = text;
  try { out = JSON.stringify(JSON.parse(text), null, 2); } catch { /* keep raw */ }
  if (KEY && out.includes(KEY)) out = out.split(KEY).join("[key]");
  return { isError: !res.ok, content: [{ type: "text", text: res.ok ? out : `HTTP ${res.status}: ${out}` }] };
}

function reply(id, result) { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n"); }
function fail(id, code, message) { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }) + "\n"); }

async function onMessage(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;
  switch (method) {
    case "initialize": {
      const asked = params && params.protocolVersion;
      return reply(id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "unicircle-agent", version: "1.0.0" },
        instructions: "Admin tools for the UniCircle alumni network. Every call is audited. Ask the human before hiding posts, resolving reports or publishing announcements.",
      });
    }
    case "ping": return reply(id, {});
    case "tools/list":
      return reply(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === (params && params.name));
      if (!tool) return fail(id, -32602, `Unknown tool: ${params && params.name}`);
      return reply(id, await callTool(tool, params.arguments));
    }
    default:
      if (!isRequest) return;                       // notifications (e.g. notifications/initialized): no answer
      return fail(id, -32601, `Method not found: ${method}`);
  }
}

const rl = createInterface({ input: process.stdin });
const pending = new Set();
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return fail(null, -32700, "Parse error"); }
  const p = onMessage(msg).catch((x) => { log("error:", x.message); if (msg.id != null) fail(msg.id, -32603, "Internal error"); });
  pending.add(p); p.finally(() => pending.delete(p));
});
rl.on("close", () => { Promise.all([...pending]).then(() => log("stdin closed, bye")); });  // exits by itself once idle
log(`ready, API ${API}, key ${KEY ? "set" : "NOT set"}`);
