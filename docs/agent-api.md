# UniCircle admin agent API

An HTTP API on `https://api.unicircle.eu/api/uc/agent/*` that lets an AI assistant help run the network:
the weekly numbers ("Friday view"), member lookup, post moderation, the report queue, announcements and
the audit log. Claude connects through a small MCP server, ChatGPT through a custom GPT Action, Gemini
through function calling. All three use the same OpenAPI spec and the same admin key.

| Piece | File |
|---|---|
| Routes (PocketBase hook) | `backend/pb_hooks/uc_agent.pb.js` + `backend/pb_hooks/uc_agent_lib.js` |
| Spec (OpenAPI 3.1) | `docs/agent-api.openapi.json`, also served publicly at `GET /api/uc/agent/openapi.json` |
| Claude MCP server | `tools/uc-agent-mcp.mjs` (Node 18+, no dependencies) |
| Gate | `backend/verify_agent.py` |
| Contract | `docs/social/CONTRACT.md`, section "Agent API" |

## Routes

| Method + path | Does |
|---|---|
| GET `/api/uc/agent/stats` | members total, new 7d, active 7d (posted, commented, liked or messaged), posts 7d, comments 7d, mentorships closed 30d, open reports, open jobs |
| GET `/api/uc/agent/members?q=&programme=&grad_year=&tutorial_group=&page=&perPage=` | public profile fields only |
| GET `/api/uc/agent/posts?q=&tag=&hidden=&page=&perPage=` | text cut to 500 characters |
| POST `/api/uc/agent/posts/{id}/hide` and `/unhide` | body `{note}` optional (kept in the audit log) |
| GET `/api/uc/agent/reports?status=open` | `open` (default), `actioned`, `dismissed`, `all`; oldest first |
| POST `/api/uc/agent/reports/{id}/resolve` | `{status: "actioned" or "dismissed", resolution}`; `actioned` hides the reported post, comment or job; a resolved report answers 409 |
| POST `/api/uc/agent/announcements` | `{title, text}`; a feed post with `kind = "announcement"` by the `UC_AGENT_AUTHOR` account |
| GET `/api/uc/agent/audit?page=` | the last calls, newest first |
| GET `/api/uc/agent/openapi.json` | public, the spec |

Lists: `page` from 1, `perPage` 1 to 50 (default 20). Answers never contain emails, phone numbers, tester
secrets or tokens: every item is built field by field on the server.

## Switching it on (Jean's step)

The API is off until the server has a key. Off means every keyed route answers **501**.

**Why it is Jean's step:** it puts a secret into the server config, which only Jean does.

- **Where:** the LMS box (via DeploymentHub), file `/opt/unicircle/.env`, the PocketBase container environment.
- `UC_AGENT_KEY`: at least 32 random characters. Generate one on the server, for example
  `openssl rand -hex 32`, and paste it into `.env` as `UC_AGENT_KEY=<value>`. Never into git or chat.
- `UC_AGENT_AUTHOR`: the member account that announcements are posted as, by user id or email
  (e.g. the UniCircle team account). Unset or unknown: only the announcements route answers 501.
- Restart the PocketBase container so it reads the new env. Check: `curl -s https://api.unicircle.eu/api/uc/agent/stats`
  must now answer **401** (not 501), and `.../openapi.json` answers 200.
- Optional rate limit: `UC_RATE_LIMITS=1 python3 init_schema.py` adds the label `/api/uc/agent/` (120 calls a minute per IP).

## Connect Claude (MCP)

Claude Desktop: Settings, Developer, Edit Config (`claude_desktop_config.json`), add:

```json
{
  "mcpServers": {
    "unicircle-agent": {
      "command": "node",
      "args": ["C:/path/to/repo/tools/uc-agent-mcp.mjs"],
      "env": { "UC_API": "https://api.unicircle.eu", "UC_AGENT_KEY": "<paste the key here yourself>" }
    }
  }
}
```

Claude Code (PowerShell, from the repo root; the key goes in as an env var you type yourself):

```powershell
claude mcp add unicircle-agent --scope user -e UC_API=https://api.unicircle.eu -e UC_AGENT_KEY=<key> -- node "$PWD\tools\uc-agent-mcp.mjs"
```

Tools: `get_stats`, `list_members`, `list_posts`, `hide_post`, `unhide_post`, `list_reports`,
`resolve_report`, `create_announcement`, `list_audit`. The MCP server sends the key only to `UC_API`,
never prints it, and masks it if an answer were to echo it.

## Connect ChatGPT (custom GPT Action)

1. ChatGPT, Explore GPTs, Create, Configure, Actions, Create new action.
2. Import from URL: `https://api.unicircle.eu/api/uc/agent/openapi.json` (or paste `docs/agent-api.openapi.json`).
3. Authentication: API Key, Auth Type **Bearer**, paste the key.
4. Privacy policy URL: the UniCircle privacy page (ChatGPT asks for one before an Action can be used).
5. Keep the GPT private (Only me). Anyone who can use the GPT can use the key.

## Connect Gemini (function calling)

The spec's `operationId`s map one to one to function declarations. Minimal Python sketch (google-genai SDK);
the key stays in an env var:

```python
import json, os, requests
from google import genai
from google.genai import types

API, KEY = "https://api.unicircle.eu", os.environ["UC_AGENT_KEY"]
spec = requests.get(f"{API}/api/uc/agent/openapi.json", timeout=20).json()
routes, decls = {}, []
for path, ops in spec["paths"].items():
    for method, op in ops.items():
        if op.get("security") == []:          # skip the public spec route
            continue
        props, req = {}, []
        for p in op.get("parameters", []):
            p = spec["components"]["parameters"][p["$ref"].split("/")[-1]] if "$ref" in p else p
            props[p["name"]] = {k: v for k, v in p["schema"].items() if k in ("type", "enum", "description")}
            if p.get("required"): req.append(p["name"])
        body = op.get("requestBody", {}).get("content", {}).get("application/json", {}).get("schema", {})
        if "$ref" in body: body = spec["components"]["schemas"][body["$ref"].split("/")[-1]]
        for k, v in body.get("properties", {}).items():
            props[k] = {kk: vv for kk, vv in v.items() if kk in ("type", "enum", "description")}
        req += body.get("required", [])
        routes[op["operationId"]] = (method.upper(), path)
        decls.append({"name": op["operationId"], "description": op["summary"],
                      "parameters": {"type": "object", "properties": props, "required": req}})

def run(name, args):
    method, path = routes[name]
    path = path.replace("{id}", args.pop("id", ""))
    r = requests.request(method, API + path, headers={"Authorization": f"Bearer {KEY}"},
                         params=args if method == "GET" else None, json=args if method == "POST" else None, timeout=20)
    return r.json()

client = genai.Client()
cfg = types.GenerateContentConfig(tools=[types.Tool(function_declarations=decls)])
resp = client.models.generate_content(model="gemini-2.5-pro", contents="Give me the Friday numbers.", config=cfg)
call = resp.candidates[0].content.parts[0].function_call
print(run(call.name, dict(call.args)))
```

## Security notes

- **One key, full admin power.** Treat it like a password: password manager, never in git, chat, screenshots or a shared GPT.
- **Rotation:** put a new value in `/opt/unicircle/.env`, restart PocketBase, update each client (MCP config, GPT Action, Gemini env).
  The old key stops working at once. Rotate when someone who had it leaves, or when it may have leaked.
- **Switch off:** remove `UC_AGENT_KEY` and restart: every route answers 501.
- **Audit:** every keyed call, refused ones too, writes one `agent_audit` row (method, path, status, IP,
  User-Agent, note). Read it with `list_audit` or in the PocketBase admin (superusers only). A burst of 401 rows
  means someone is guessing: rotate the key. The public `openapi.json` route is not audited (it carries no data).
- **Constant-time key check** (SHA-256 digests, no early exit); missing, short, wrong-case or extra-character keys
  are 401. A member's login token never opens this API.
- **Rate limit** label `/api/uc/agent/` (120 per minute per IP) when `UC_RATE_LIMITS=1` was applied.
- **Write actions** (hide, resolve, announce) are visible to members at once. The MCP server's instructions ask the
  assistant to confirm with the human first; the server does not enforce that.
