# Local history schema evidence

This reference records the sanitized evidence behind the issue `#280` local sessions probe. It contains schema and aggregate metadata only. It does not contain absolute user paths, session titles, message contents, secrets, or raw database rows. The database file path is intentionally omitted.

## Evidence context

- Date: 2026-12-08.
- Platform: Windows, `win32`.
- Devin CLI: `3000.16.16` (`37875ab7ce1e`).
- Node: `v24.22.1`; `node:sqlite` was present.
- Access mode: read-only SQLite connection, `PRAGMA query_only = ON`, and a 1000 ms busy timeout.
- Observed journal mode: `wal`, with existing `-wal` and `-shm` files. The probe refuses a WAL database when either sidecar is absent rather than creating it, reports `unavailable`, does not copy the database, and does not change the journal mode. SQLite requires writable shared-memory control state for live WAL reads; a read-only reader can update existing `-shm` coordination bytes even though it cannot write database content or the WAL.
- Live probe result: `status: "ok"`, with `sessions`, `messageNodes`, `subagentHeads`, and `toolCallState` available.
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
| `toolCallState` | `tool_call_state` | `session_id`, `tool_call_id`, `tool_call_json`, `tool_call_update_json` |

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
7. Fail closed when a workspace token is relative, malformed, ambiguous, or part of a mixed workspace set outside the selected scope.
8. Provide no all-workspace search mode.

This is deliberately stricter than path containment. A later issue can relax descendant handling only after aggregate evidence shows what `working_directory` and `workspace_dirs` mean.

## Error-contract interpretation

A non-database SQLite file (`SQLITE_NOTADB`) or corrupted database (`SQLITE_CORRUPT`) returns `status: "invalid"` and exit code 2 because the supplied `--db` input is not a valid database file. Missing files, unavailable databases, unknown schemas, denial, and busy databases return exit code 3. Unexpected SQLite or internal failures return `status: "error"` and exit code 1.

Permission denial is classified from operating-system errors where the platform exposes them. The fixture suite covers that classification by injection; this run did not reproduce a real operating-system denial on Windows.
