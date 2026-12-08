# Local history schema evidence

This reference records the sanitized evidence behind the issue `#280` local sessions probe and the issue `#281` query commands. It contains schema and aggregate metadata only. It does not contain absolute user paths, session titles, message contents, secrets, or raw database rows. The database file path is intentionally omitted.

## Evidence context

- Date: 2026-12-08.
- Platform: Windows, `win32`.
- Devin CLI: `3000.16.16` (`37875ab7ce1e`).
- Node: `v24.22.1`; `node:sqlite` was present.
- Access mode: read-only SQLite connection, `PRAGMA query_only = ON`, and a 1000 ms busy timeout.
- Observed journal mode: `wal`, with existing `-wal` and `-shm` files. The probe refuses a WAL database when either sidecar is absent rather than creating it, reports `unavailable`, does not copy the database, and does not change the journal mode. SQLite requires writable shared-memory control state for live WAL reads; a read-only reader can update existing `-shm` coordination bytes even though it cannot write database content or the WAL.
- Live probe result: `status: "ok"`, with `sessions`, `messageNodes`, `subagentHeads`, and `toolCallState` available.
- Live query smoke evidence, recorded only as counts and fixed warning names: `list` returned one visible session with four ambiguous-workspace exclusions; `search` returned five bounded items with node, result, row-input, and ambiguous-workspace partial warnings; `get` returned five visible message items; `events` used `tool_call_state` but returned zero items because 2000 inspected rows had unproven time evidence; `subagents` returned five bounded items. Every command exited 0, had empty stderr, stayed below the envelope and string caps, and copied no title, snippet, identifier, path, or payload into this document.
- No message or tool payload columns were selected for this document. Timestamp checks used bounded aggregate queries.

macOS and Linux path resolution is implemented from the contract but was not live-probed in this run. The Linux database location remains unverified.

## Probe schema profile

The probe requires only the `sessions` columns needed for identity, workspace scope, time ordering, titles, and hidden-session exclusion. Extra columns do not fail the probe. Missing required columns or incompatible SQLite type affinities fail closed with `schema-unknown`.

Required `sessions` columns:

| Column | Expected SQLite affinity |
| --- | --- |
| `id` | `TEXT` |
| `working_directory` | `TEXT` |
| `created_at` | `INTEGER` |
| `last_activity_at` | `INTEGER` |
| `title` | `TEXT` |
| `hidden` | `INTEGER` |

Capability tables are not fatal when absent or mismatched. The probe marks only that capability unavailable.

| Capability | Table | Required columns |
| --- | --- | --- |
| `messageNodes` | `message_nodes` | `session_id`, `node_id`, `parent_node_id`, `chat_message`, `created_at` |
| `subagentHeads` | `subagent_heads` | `session_id`, `agent_id`, `chain_node_id`, `updated_at` |
| `toolCallState` | `tool_call_state` | `session_id`, `tool_call_id`, `tool_call_json`, `tool_call_update_json`, `source_node_ids` |

Schema detection uses fixed table names in `sqlite_master` and `PRAGMA table_info`. It never interpolates a user-supplied schema, table, column, or index name into SQL. Probe output reports only normalized SQLite affinity categories; database-controlled declared-type text is not copied into the envelope.

## Observed Windows schema

### `sessions`

| Column | Declared type | Nullability and key evidence |
| --- | --- | --- |
| `id` | `TEXT` | Primary key |
| `working_directory` | `TEXT` | Not null |
| `backend_type` | `TEXT` | Not null |
| `model` | `TEXT` | Not null |
| `agent_mode` | `TEXT` | Not null |
| `created_at` | `INTEGER` | Not null |
| `last_activity_at` | `INTEGER` | Not null |
| `title` | `TEXT` | Nullable |
| `main_chain_id` | `INTEGER` | Nullable |
| `shell_last_seen_index` | `INTEGER` | Nullable, default `0` |
| `cogs_json` | `TEXT` | Nullable |
| `workspace_dirs` | `TEXT` | Nullable |
| `hidden` | `INTEGER` | Not null, default `0` |
| `metadata` | `TEXT` | Nullable |

### `message_nodes`

| Column | Declared type | Nullability and key evidence |
| --- | --- | --- |
| `row_id` | `INTEGER` | Primary key, autoincrement |
| `session_id` | `TEXT` | Not null |
| `node_id` | `INTEGER` | Not null |
| `parent_node_id` | `INTEGER` | Nullable |
| `chat_message` | `TEXT` | Not null |
| `created_at` | `INTEGER` | Not null |
| `metadata` | `TEXT` | Nullable |

The schema has a unique constraint on `(session_id, node_id)`. The `parent_node_id` column supports chain reconstruction, but this probe does not assume the chain shape beyond the observed columns.

### `subagent_heads`

| Column | Declared type | Nullability and key evidence |
| --- | --- | --- |
| `session_id` | `TEXT` | Not null, part of primary key |
| `agent_id` | `TEXT` | Not null, part of primary key |
| `chain_node_id` | `INTEGER` | Not null |
| `updated_at` | `INTEGER` | Not null |

### `tool_call_state`

| Column | Declared type | Nullability and key evidence |
| --- | --- | --- |
| `session_id` | `TEXT` | Not null, part of primary key |
| `tool_call_id` | `TEXT` | Not null, part of primary key |
| `tool_call_json` | `TEXT` | Nullable |
| `tool_call_update_json` | `TEXT` | Nullable |
| `source_node_ids` | `TEXT` | Nullable |

The JSON columns can carry sensitive tool data. The probe checks only their presence and type. It does not read them.

## Observed indexes

| Table | Index evidence |
| --- | --- |
| `sessions` | Primary-key index on `id`; nonunique indexes on `hidden` and `last_activity_at` |
| `message_nodes` | Unique index on `(session_id, node_id)`; nonunique index on `session_id` |
| `subagent_heads` | Primary-key index on `(session_id, agent_id)` |
| `tool_call_state` | Primary-key index on `(session_id, tool_call_id)` |

Other schema objects observed but outside the probe contract are `app_state`, `live_row_times`, `message_search` and its FTS shadow tables, `prompt_history`, `refinery_schema_history`, `rendered_commits`, and `session_window_tools`. The probe does not query them.

## Time-unit evidence

The probe checks each supported timestamp column with an aggregate over at most 100 non-null values. The aggregate checks that every sampled value has SQLite type `integer` and falls between 946684800 and 4102444800. That range covers Unix seconds from 2000-01-01 through 2100-01-01 and excludes millisecond or microsecond magnitudes. No timestamp values are copied into the probe output or this document.

The bounded sample verified `integer-seconds` for:

- `sessions.created_at`
- `sessions.last_activity_at`
- `message_nodes.created_at`
- `subagent_heads.updated_at`

This evidence validates the observed representation. It is not a proof that every future row uses the same unit. Empty tables and out-of-range samples produce no time-unit entry.

## Workspace evidence and scope policy

A bounded aggregate sample of the 1000 most recent `sessions` rows by `last_activity_at` found `workspace_dirs` present as valid JSON arrays in all sampled rows. Every sampled array was empty. The sample therefore gave no evidence about multiple workspace roots or about the meaning of descendant working directories. No workspace path value was copied.

The scope helper uses this conservative policy:

1. Resolve the CLI workspace and each existing session workspace token through `realpath` before lexical `.`/`..` comparison. Treat resolution failure as no match. Never collapse `link/..` before resolution because symlink semantics can make that a different path.
2. Normalize Windows drive and UNC paths case-insensitively. Normalize posix paths case-sensitively.
3. Compare path boundaries with the platform separator. `C:/repo` and `C:/repo2` are distinct.
4. Accept exact workspace matches.
5. Exclude ancestor workspaces unless the caller passes `--include-parent-workspaces`.
6. Exclude descendant working directories until real workspace semantics are verified.
7. Fail closed when a workspace token is relative, malformed, ambiguous, or part of a mixed workspace set outside the selected scope. `workspace_dirs` is either null or a JSON array of nonempty strings. A valid empty array means only that no additional roots are recorded; it does not erase `working_directory`. An empty string, invalid JSON, a non-array, or an empty entry is malformed, excludes the session, and adds an `ambiguous-workspace` count rather than silently looking absent.
8. Provide no all-workspace search mode. Explicit `--workspace ""` is invalid rather than another spelling of the current directory.

This is deliberately stricter than path containment. A later issue can relax descendant handling only after aggregate evidence shows what `working_directory` and `workspace_dirs` mean.

## Query command contract

Issue `#281` adds five read-only commands to the same envelope and exit-code contract as `probe`: `list`, `search`, `get`, `events`, and `subagents`. Every command requires workspace scoping. The workspace defaults to the current directory, `--workspace DIR` selects another existing directory, and `--include-parent-workspaces` admits only the ancestor relationship described above. There is still no all-workspace mode.

Common query parameters:

| Parameter | Default | Accepted range or form |
| --- | --- | --- |
| `--days` | 7 | Integer 1 through 30 |
| `--limit` | 20 | Integer 1 through 100 |
| `--db` | Platform default | Existing SQLite file |
| `--query` | None | Required nonempty literal for `search` |
| `--session-id` | None | Required nonempty ID for `get`, `events`, and `subagents` |

The time window uses Unix seconds and `last_activity_at` for session visibility. Message rows also honor the window for `search` and `get` output. `events` has no timestamp column in `tool_call_state`; it derives timestamps only from demonstrated in-session `source_node_ids` references. An event without that time evidence is omitted with an `event-time-unproven` warning because its position inside the window cannot be proven. `subagents` filters `subagent_heads.updated_at` by the window.

Shared limits:

| Limit | Value | Partial-result signal |
| --- | ---: | --- |
| Candidate sessions inspected | 100 | `candidate-session-cap` |
| Returned items | `--limit` | `result-limit` |
| Message-like rows inspected per session | 2000 | `node-inspection-cap` |
| Input bytes per selected text or JSON field | 256 KiB | `row-input-cap:<count>` |
| Event source node IDs correlated per row | 8 | `source-node-cap:<count>` |
| Output characters per string | 512 | Unicode-safe clipping |
| Serialized stdout envelope | 64 KiB | `output-json-cap` |

A command that reaches a cap returns stable truncated output with `complete: false` and a warning. An empty `items` array means only that no visible evidence was returned. It does not prove that a session, message, event, or subagent does not exist. For an explicit session ID, `data.visible: false` means the row is missing, hidden, outside the workspace scope, or outside the time window. The command intentionally does not distinguish those cases.

### `list`

`list` returns `data.items` in `last_activity_at DESC, id ASC` order. Each item has `sessionId`, `title`, `createdAt`, `lastActivityAt`, and optional `model`. Hidden rows, out-of-scope rows, descendant rows, and out-of-window rows are omitted. The candidate query is:

```sql
SELECT id, working_directory, created_at, last_activity_at,
       title, model, main_chain_id, workspace_dirs
FROM sessions
WHERE last_activity_at >= ? AND hidden = 0
ORDER BY last_activity_at DESC, id ASC
LIMIT 101;
```

The implementation selects only the columns needed for scope, ordering, identity, title, model, and chain evidence. The title length is checked in SQL before retrieval. Workspace values remain inside the process and are never copied to stdout or stderr.

### `search`

`search --query TEXT` is a nonempty literal, case-insensitive search. The text is never a regular expression or SQL pattern. `%`, `_`, quotes, SQL keywords, and Unicode are data. The query is not echoed in warnings or stderr.

Sessions are bounded and ordered before message inspection. A session title can produce an item with only `sessionId` and `snippet`. A user or assistant message can produce `sessionId`, `nodeId`, `role`, `timestamp`, and `snippet`. Snippets are compacted surrounding text, not raw messages. System messages, tool messages, tool arguments, tool results, thinking blocks, and raw JSON are not searched as output evidence.

Message scans use this shape, constrained by session and time and bounded at 2001 rows so row 2001 proves truncation:

```sql
SELECT node_id, parent_node_id, created_at,
       length(CAST(chat_message AS BLOB)) AS input_bytes,
       CASE
         WHEN length(CAST(chat_message AS BLOB)) <= ? THEN chat_message
         ELSE NULL
       END AS chat_message
FROM message_nodes
WHERE session_id = ? AND created_at >= ?
ORDER BY node_id ASC
LIMIT ?;
```

### `get`

`get --session-id ID` first applies the same hidden, time, and workspace checks as the other commands. It then follows `sessions.main_chain_id` through `message_nodes.parent_node_id` only inside the same `session_id`. Walking starts at the recorded head and reverses the result for root-to-head output. The chain query is:

```sql
SELECT node_id, parent_node_id, created_at,
       length(CAST(chat_message AS BLOB)) AS input_bytes,
       CASE
         WHEN length(CAST(chat_message AS BLOB)) <= ? THEN chat_message
         ELSE NULL
       END AS chat_message
FROM message_nodes
WHERE session_id = ? AND node_id = ?
LIMIT 1;
```

The observed Windows rows use `main_chain_id` as a leaf-like head. A bounded structural sample found the referenced node present in the same session and found zero children for that node. Multiple root nodes can exist, so node ID order alone is not a valid transcript order. The command never treats all nodes as a canonical transcript. Sibling branches are excluded because only the parent chain is followed. A repeated node is a cycle, not a duplicate to traverse again.

`get` returns `(id, role, timestamp, sanitizedSnippet)` in chain order. User and assistant text receives a bounded sanitized snippet. System and tool entries keep their chain position with an empty snippet because their content is outside the output policy. Unknown roles, invalid JSON, and rows over the input cap are omitted with counted warnings. `main-head-unknown`, `main-chain-missing`, `main-chain-cycle`, `chain-window-truncated`, and `node-inspection-cap` all make the result partial with `complete: false`.

### `events`

`events --session-id ID` uses `tool_call_state` when that capability is available. It does not infer events when the table or index evidence is absent. The row query constrains the session, orders by `tool_call_id`, and reads at most 2001 rows because rows without proven timestamps are filtered after retrieval. JSON payloads are length-checked in SQL before retrieval. `source_node_ids` is required for capability availability because it is the only demonstrated time-evidence link; at most eight demonstrated IDs per row are correlated, with excess IDs reported through `source-node-cap:<count>`.

Only these fields are output:

| Field | Evidence rule |
| --- | --- |
| `callId` | The table key `tool_call_id` |
| `toolName` | `_meta["cognition.ai/inferenceToolName"]`, a direct name field, or `unknown` |
| `timestamp` | Earliest demonstrated in-session `source_node_ids` message timestamp; rows without it are omitted |
| `state` | Direct `status` evidence, or `unknown` |

Observed `tool_call_json` values carry `_meta.cognition.ai` metadata, `rawInput`, locations, and sometimes shell or file data. Observed `tool_call_update_json` values carry `status` and sometimes result content. Arguments, results, environment values, shell text, file content, raw JSON, and titles are not output. A mismatch between a payload `toolCallId` and the table key adds `tool-call-id-mismatch` and makes the result partial.

### `subagents`

`subagents --session-id ID` reads `agent_id`, `chain_node_id`, and `updated_at` from `subagent_heads`, ordered by `agent_id` and bounded at the smaller of `limit + 1` and 2001 rows. It never treats `agent_id` as a profile name. Items always report `profile` and `model`, using `unknown` when no measured correlation exists.

The measured correlation key is the tool result extension `metadata.extensions["subagent/agent_id"]`. A correlation is accepted only when that result's `tool_call_id` matches a `run_subagent` tool call in the same session and within the same bounded message window. Then the whitelisted `profile` can be reported from either an object-valued `arguments`/`function.arguments` field or its JSON-string equivalent. A requested `model` argument is input metadata, not evidence of the model that actually ran, so output `model` remains `unknown` without validated runtime evidence. The task, title, result body, and other call arguments remain unread by the output projection. Bounded structural probing of the live Windows database showed this extension key and matching `tool_call_id` shape. It did not copy task text or result content.

### Query-plan enforcement

Every read of `message_nodes`, `tool_call_state`, or `subagent_heads` is first prepared through `EXPLAIN QUERY PLAN` with bound parameters. The implementation accepts the plan only when SQLite reports a `SEARCH` line for the table containing the expected equality constraint, and no `SCAN` line for that table. Chain traversal requires both `session_id=?` and `node_id=?` in one indexed lookup. The accepted indexed shapes are represented by:

```text
SEARCH message_nodes USING INDEX ... (session_id=?)
SEARCH message_nodes USING COVERING INDEX ... (session_id=? AND node_id=?)
SEARCH tool_call_state USING INDEX ... (session_id=?)
SEARCH subagent_heads USING INDEX ... (session_id=?)
```

If the index evidence is absent, the command returns empty or partial output with `query-plan-unbounded:<table>` and `complete: false`. It does not fall back to a scan. This is a fail-closed guard for the large message store, not a performance hint.

### Output policy

`redact.mjs` is the single output-policy authority for the serialized envelope. It recursively sanitizes output strings, clips them without splitting Unicode code points, converts workspace paths to workspace-relative form when they are needed, replaces workspace-outside absolute paths, and fits the envelope to 64 KiB by dropping items from the stable tail. It redacts plain or JSON-quoted authorization headers, password-like key-values, API key and token key-values, uppercase environment assignments, bearer tokens, URL userinfo credentials, private-key blocks, and common GitHub, OpenAI, and AWS credential patterns.

Redaction is not a claim that every unknown secret format can be recognized. The stronger control is field selection: commands do not project system prompt content, tool arguments, tool result content, raw JSON, environment blobs, or full transcripts in the first place. Diagnostics use fixed status and reason strings. They do not include database paths, workspace paths, query text, session content, or exception messages.

## Error-contract interpretation

A non-database SQLite file (`SQLITE_NOTADB`) or corrupted database (`SQLITE_CORRUPT`) returns `status: "invalid"` and exit code 2 because the supplied `--db` input is not a valid database file. Missing files, unavailable databases, unknown schemas, denial, and busy databases return exit code 3. Unexpected SQLite or internal failures return `status: "error"` and exit code 1.

Permission denial is classified from operating-system errors where the platform exposes them. The fixture suite covers that classification by injection; this run did not reproduce a real operating-system denial on Windows.
