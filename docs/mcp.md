# MCP server

JustForms can offer its forms and submissions as tools to an AI agent platform over the
[Model Context Protocol](https://modelcontextprotocol.io) (Streamable HTTP). The platform's
assistant can then list, read, create, edit and publish forms and count or read submissions
for the person using it, with that person's own access. Off by default. Design notes:
[DESIGN.md §12.7](DESIGN.md#127-mcp-server).

## How it works

- **Endpoint**: `POST /mcp` on the API container (port 8000), e.g.
  `http://justforms-backend.forms.svc:8000/mcp` in Kubernetes. It is outside `/api`, so the web
  container (nginx) never proxies it and it is not on the public address. Requests that carry a
  forwarding header (`X-Forwarded-For`, `Forwarded`, ...) are answered 404, and requests with an
  `Origin` header (browsers) 403.
- **Transport**: one JSON-RPC message per POST, answered as `application/json`; no server-sent
  stream and no session. Methods: `initialize`, `ping`, `tools/list`, `tools/call`. Protocol
  revisions 2025-03-26 to 2026-07-28.
- **Client auth**: `Authorization: Bearer <JUSTFORMS_MCP_TOKEN>`, compared in constant time.
  One token for one client (the agent platform). Without it: 401.
- **The person**: every `tools/call` names the person it is for in
  `JUSTFORMS_MCP_USER_HEADER` (default `X-MCP-User`): their email, matched to an existing
  JustForms account case-insensitively. A call that names nobody, or someone without an
  account, does nothing and says so. `tools/list` needs no person. Accounts are never created
  here: people sign in to JustForms once first.
- **Trust**: the person header is asserted by the client under the shared token, not proven
  by JustForms. Give the token only to a platform that signs its users in itself and names them
  truthfully, keep `/mcp` reachable by that platform alone (a network policy;
  `networkPolicy.mcp.from` in the Helm chart), and keep the token in your secret store.
- **Permissions**: each tool runs with the person's roles exactly as in the studio
  (organisation admin, creator, member; form owner, editor, submissions viewer). Forms they
  can't open are "not found". Editing and publishing need the editor role; turning off
  Sensitive on a published question still needs an owner; creating forms needs the creator or
  admin role.
- **Scopes**: `JUSTFORMS_MCP_SCOPES` limits what the client may do at all: `read` (default) or
  `read,write`. Tools outside the scopes are not listed and refused.
- **Submissions and AI**: tool results go to the platform's AI model, so submissions follow
  the same rule as "Ask your submissions": counts always (`query_submissions`; small groups
  merged and free text only counted as answered/unanswered while reading is off), answers
  (`read_answers`, `list_submissions`) only on forms whose owner turned on **Settings > AI >
  Allow AI to read answers**. Respondents' text is labelled as untrusted data. Files,
  signatures, IP addresses and user agents never go.
- **Audit**: every tool call is in the audit log as `mcp.tool_call` (tool, scope, outcome, the
  form; for reads the question keys and number of submissions read, never the answers).
  Creating and publishing also write `form.create` / `form.publish` with `via: mcp`. Sensitive
  answers listed through `list_submissions` add a "read sensitive answers through an AI
  assistant" entry to each submission's activity. Edits are one draft-history entry (one Undo
  in the studio), marked as made by an AI.
- **Limits**: 600 tool calls an hour per person (`JUSTFORMS_RATE_LIMITS=mcp_call=N/seconds`),
  results of at most about 30,000 characters (long forms come back as an outline), 10 s per
  database query.

## Tools

| Tool | Scope | Approval hint | What it does |
|---|---|---|---|
| `whoami` | read | read | The person, their organisations and roles, the allowed scopes |
| `list_forms` | read | read | Forms the person can open: id, title, status, role, links, submission counts; filter by title words or status |
| `get_form` | read | read | One form's document (draft for editors with `draftRevision`, live version for viewers), or an outline when long |
| `describe_submissions` | read | read | Number of submissions and the queryable questions across published versions; whether AI may read answers |
| `query_submissions` | read | read | Counts, groups and aggregates with conditions (the "Ask your submissions" query language) |
| `read_answers` | read | read | Textual answers of matching submissions (only when the form allows AI to read answers) |
| `list_submissions` | read | read | A table of chosen answers for matching submissions (same condition) |
| `create_form` | write | edit | An empty draft owned by the person |
| `edit_form` | write | edit | Operations on the draft (add/update/move/remove questions and pages, options, logic, settings), all or nothing |
| `publish_form` | write | execute | Publish the draft as a new live version |

The approval hint is in each tool's `annotations` (`readOnlyHint`, `destructiveHint`); the
platform decides what to confirm with the person. JustForms still refuses whatever the person
may not do. Tool names, descriptions and schemas change only on purpose, so platforms that pin
them (approve a hash) keep working across releases unless the changelog says otherwise.

## Setting it up

1. Generate a long random token and store it in your secret store, readable by both
   JustForms (`JUSTFORMS_MCP_TOKEN`) and the agent platform.
2. Turn it on. Helm:

   ```yaml
   mcp:
     enabled: true
     scopes: [read, write]
     userHeader: X-Agent-User      # the header your platform sends
     existingSecret: justforms     # holds JUSTFORMS_MCP_TOKEN
   networkPolicy:
     mcp:
       from:
         - namespaceSelector:
             matchLabels: {kubernetes.io/metadata.name: agent-platform}
           podSelector:
             matchLabels: {app.kubernetes.io/name: agent-platform}
   ```

   Docker Compose: set `JUSTFORMS_MCP_TOKEN`, `JUSTFORMS_MCP_USER_HEADER` and
   `JUSTFORMS_MCP_SCOPES` on the `backend` service and let the platform reach it on the compose
   network (`http://backend:8000/mcp`); don't publish the port.
3. Register the server in the platform: URL above, the token as bearer credential, the person
   header on tool calls. Approve the tools you want offered.
4. Check: `initialize` without the token answers 401; with it, `tools/list` lists the tools.
