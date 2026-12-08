import {
  explainQueryPlan,
  planUsesIndexedSearch,
  sessionMatchesWorkspace,
  tableColumnNames,
} from "./db.mjs";
import { redactText } from "./redact.mjs";

export const DEFAULT_DAYS = 7;
export const MIN_DAYS = 1;
export const MAX_DAYS = 30;
export const DEFAULT_LIMIT = 20;
export const MIN_LIMIT = 1;
export const MAX_LIMIT = 100;
export const CANDIDATE_SESSION_CAP = 100;
export const NODE_INSPECTION_CAP = 2000;
export const ROW_INPUT_CAP_BYTES = 256 * 1024;

const SECONDS_PER_DAY = 86_400;

function makeContext({
  db,
  schema,
  workspacePath,
  includeParentWorkspaces,
  workspaceSource,
  days,
  limit,
  nowSeconds,
}) {
  return {
    db,
    schema,
    workspacePath,
    includeParentWorkspaces,
    workspaceSource,
    days,
    limit,
    nowSeconds,
    cutoffSeconds: nowSeconds - days * SECONDS_PER_DAY,
    complete: true,
    warnings: [...schema.warnings],
    skipCounts: new Map(),
  };
}

function warnOnce(ctx, warning) {
  if (!ctx.warnings.includes(warning)) ctx.warnings.push(warning);
}

function fail(ctx, warning) {
  ctx.complete = false;
  warnOnce(ctx, warning);
}

function skipped(ctx, kind, count = 1) {
  ctx.complete = false;
  ctx.skipCounts.set(kind, (ctx.skipCounts.get(kind) ?? 0) + count);
}

function finish(ctx, data) {
  for (const [kind, count] of [...ctx.skipCounts.entries()].sort()) {
    ctx.warnings.push(`${kind}:${count}`);
  }
  return { complete: ctx.complete, data, warnings: ctx.warnings };
}

function tableHasRows(db, table) {
  return db.prepare(`SELECT 1 AS present FROM "${table}" LIMIT 1`).get() !== undefined;
}

function timeUnitVerified(ctx, table, column) {
  const key = `${table}.${column}`;
  if (ctx.schema.timeUnits[key] === "integer-seconds") return true;
  if (!tableHasRows(ctx.db, table)) return true;
  fail(ctx, `time-unit-unverified:${key}`);
  return false;
}

function ensureIndexedPlan(ctx, table, sql, params, requiredConstraints = ["session_id"]) {
  const plan = explainQueryPlan(ctx.db, sql, params);
  if (planUsesIndexedSearch(plan, table, requiredConstraints)) return true;
  fail(ctx, `query-plan-unbounded:${table}`);
  return false;
}

function sessionColumns(db) {
  return tableColumnNames(db, "sessions");
}

function boundedTextSql(column, alias = column) {
  return `coalesce(length(CAST(${column} AS BLOB)), 0) AS ${alias}_bytes,
    CASE
      WHEN length(CAST(${column} AS BLOB)) <= ${ROW_INPUT_CAP_BYTES} THEN ${column}
      ELSE NULL
    END AS ${alias}`;
}

function nullBoundedTextSql(alias) {
  return `0 AS ${alias}_bytes, NULL AS ${alias}`;
}

function sessionSelect(columns) {
  const model = columns.has("model")
    ? boundedTextSql("model")
    : nullBoundedTextSql("model");
  const mainChainId = columns.has("main_chain_id")
    ? "main_chain_id"
    : "NULL AS main_chain_id";
  const workspaceDirs = columns.has("workspace_dirs")
    ? boundedTextSql("workspace_dirs")
    : nullBoundedTextSql("workspace_dirs");
  return `SELECT id,
    ${boundedTextSql("working_directory")},
    created_at, last_activity_at,
    ${boundedTextSql("title")},
    ${model}, ${mainChainId}, ${workspaceDirs}
    FROM sessions`;
}

function rowToSession(row) {
  return {
    id: row.id,
    workingDirectory: row.working_directory,
    workspaceDirs: row.workspace_dirs,
    createdAt: row.created_at,
    lastActivityAt: row.last_activity_at,
    title: row.title,
    model: row.model,
    mainChainId: row.main_chain_id,
    workingDirectoryCapped: row.working_directory_bytes > ROW_INPUT_CAP_BYTES,
    workspaceDirsCapped: row.workspace_dirs_bytes > ROW_INPUT_CAP_BYTES,
  };
}

function sessionInScope(ctx, session) {
  if (session.workingDirectoryCapped || session.workspaceDirsCapped) return false;
  const match = sessionMatchesWorkspace(
    {
      workingDirectory: session.workingDirectory,
      workspaceDirs: session.workspaceDirs,
    },
    ctx.workspacePath,
    { includeParentWorkspaces: ctx.includeParentWorkspaces },
  );
  if (!match.inScope && match.reason === "ambiguous-workspace") {
    skipped(ctx, "ambiguous-workspace");
  }
  return match.inScope;
}

function noteSessionInputCaps(ctx, rows) {
  for (const row of rows) {
    if (
      row.title_bytes > ROW_INPUT_CAP_BYTES ||
      row.working_directory_bytes > ROW_INPUT_CAP_BYTES ||
      row.workspace_dirs_bytes > ROW_INPUT_CAP_BYTES ||
      row.model_bytes > ROW_INPUT_CAP_BYTES
    ) {
      skipped(ctx, "row-input-cap");
    }
  }
}

function readCandidateSessions(ctx) {
  if (!timeUnitVerified(ctx, "sessions", "last_activity_at")) return [];
  const columns = sessionColumns(ctx.db);
  const sql = `${sessionSelect(columns)}
    WHERE last_activity_at >= ? AND hidden = 0
    ORDER BY last_activity_at DESC, id ASC
    LIMIT ?`;
  const rows = ctx.db.prepare(sql)
    .all(ctx.cutoffSeconds, CANDIDATE_SESSION_CAP + 1);
  noteSessionInputCaps(ctx, rows);
  if (rows.length > CANDIDATE_SESSION_CAP) {
    fail(ctx, "candidate-session-cap");
    rows.length = CANDIDATE_SESSION_CAP;
  }
  return rows.map(rowToSession).filter((session) => sessionInScope(ctx, session));
}

function readVisibleSession(ctx, sessionId) {
  if (!timeUnitVerified(ctx, "sessions", "last_activity_at")) return null;
  const columns = sessionColumns(ctx.db);
  const sql = `${sessionSelect(columns)}
    WHERE id = ? AND hidden = 0 AND last_activity_at >= ?
    LIMIT 1`;
  const row = ctx.db.prepare(sql).get(sessionId, ctx.cutoffSeconds);
  if (row === undefined) return null;
  noteSessionInputCaps(ctx, [row]);
  const session = rowToSession(row);
  return sessionInScope(ctx, session) ? session : null;
}

function baseData(ctx) {
  return {
    scope: {
      workspaceSource: ctx.workspaceSource,
      includeParentWorkspaces: ctx.includeParentWorkspaces,
    },
    window: {
      days: ctx.days,
      cutoff: ctx.cutoffSeconds,
    },
    limit: ctx.limit,
  };
}

function listCommand(ctx) {
  const sessions = readCandidateSessions(ctx);
  const items = [];
  for (const session of sessions) {
    if (items.length >= ctx.limit) {
      fail(ctx, "result-limit");
      break;
    }
    const item = {
      sessionId: session.id,
      title: session.title,
      createdAt: session.createdAt,
      lastActivityAt: session.lastActivityAt,
    };
    if (typeof session.model === "string" && session.model.length > 0) {
      item.model = session.model;
    }
    items.push(item);
  }
  return finish(ctx, { ...baseData(ctx), items });
}

const MESSAGE_SELECT = `SELECT node_id, parent_node_id, created_at,
  length(CAST(chat_message AS BLOB)) AS input_bytes,
  CASE
    WHEN length(CAST(chat_message AS BLOB)) <= ? THEN chat_message
    ELSE NULL
  END AS chat_message
  FROM message_nodes`;

const MESSAGE_SCAN_SQL = `${MESSAGE_SELECT}
  WHERE session_id = ? AND created_at >= ?
  ORDER BY node_id ASC
  LIMIT ?`;

const MESSAGE_NODE_SQL = `${MESSAGE_SELECT}
  WHERE session_id = ? AND node_id = ?
  LIMIT 1`;

function messageCapability(ctx) {
  if (ctx.schema.capabilities.messageNodes !== "available") {
    fail(ctx, "capability-unavailable:messageNodes");
    return false;
  }
  return timeUnitVerified(ctx, "message_nodes", "created_at");
}

function ensureMessageScanPlan(ctx) {
  return ensureIndexedPlan(ctx, "message_nodes", MESSAGE_SCAN_SQL, [
    ROW_INPUT_CAP_BYTES,
    "session-for-plan",
    ctx.cutoffSeconds,
    NODE_INSPECTION_CAP + 1,
  ]);
}

function ensureMessageNodePlan(ctx) {
  return ensureIndexedPlan(ctx, "message_nodes", MESSAGE_NODE_SQL, [
    ROW_INPUT_CAP_BYTES,
    "session-for-plan",
    0,
  ], ["session_id", "node_id"]);
}

function readMessageWindow(ctx, sessionId) {
  if (!ensureMessageScanPlan(ctx)) return null;
  const rows = ctx.db.prepare(MESSAGE_SCAN_SQL).all(
    ROW_INPUT_CAP_BYTES,
    sessionId,
    ctx.cutoffSeconds,
    NODE_INSPECTION_CAP + 1,
  );
  if (rows.length > NODE_INSPECTION_CAP) {
    fail(ctx, "node-inspection-cap");
    rows.length = NODE_INSPECTION_CAP;
  }
  return rows;
}

const MESSAGE_CORRELATION_SCAN_SQL = `${MESSAGE_SELECT}
  WHERE session_id = ?
  ORDER BY node_id ASC
  LIMIT ?`;

function readCorrelationWindow(ctx, sessionId) {
  if (!ensureIndexedPlan(ctx, "message_nodes", MESSAGE_CORRELATION_SCAN_SQL, [
    ROW_INPUT_CAP_BYTES,
    "session-for-plan",
    NODE_INSPECTION_CAP + 1,
  ])) return null;
  const rows = ctx.db.prepare(MESSAGE_CORRELATION_SCAN_SQL).all(
    ROW_INPUT_CAP_BYTES,
    sessionId,
    NODE_INSPECTION_CAP + 1,
  );
  if (rows.length > NODE_INSPECTION_CAP) {
    fail(ctx, "node-inspection-cap");
    rows.length = NODE_INSPECTION_CAP;
  }
  return rows;
}

function parseJsonObject(text) {
  if (typeof text !== "string" || text.length === 0) return null;
  try {
    const value = JSON.parse(text);
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? value
      : null;
  } catch {
    return null;
  }
}

function decodeMessageRow(ctx, row) {
  if (row.input_bytes > ROW_INPUT_CAP_BYTES || row.chat_message === null) {
    skipped(ctx, "row-input-cap");
    return null;
  }
  const message = parseJsonObject(row.chat_message);
  if (message === null) {
    skipped(ctx, "invalid-json");
    return null;
  }
  if (typeof message.role !== "string") {
    skipped(ctx, "invalid-json");
    return null;
  }
  if (!["system", "user", "assistant", "tool"].includes(message.role)) {
    skipped(ctx, "unknown-role");
    return null;
  }
  return message;
}

function messageText(message) {
  const content = message.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const parts = [];
    for (const entry of content) {
      if (typeof entry === "string") parts.push(entry);
      else if (
        entry !== null && typeof entry === "object" &&
        typeof entry.text === "string" &&
        (entry.type === undefined || entry.type === "text")
      ) {
        parts.push(entry.text);
      }
    }
    return parts.join("\n");
  }
  if (typeof message.text === "string") return message.text;
  return "";
}

function compactText(text) {
  return text.replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim();
}

function literalIndex(text, query) {
  return text.toLowerCase().indexOf(query.toLowerCase());
}

function unicodeSlice(text, start, end) {
  return Array.from(text).slice(start, end).join("");
}

function codePointIndex(text, utf16Index) {
  return Array.from(text.slice(0, utf16Index)).length;
}

function snippetAround(text, query) {
  const compact = compactText(text);
  const index = literalIndex(compact, query);
  if (index < 0) return compact;
  const before = 160;
  const after = 320;
  const matchStart = codePointIndex(compact, index);
  const matchEnd = codePointIndex(compact, index + query.length);
  const totalChars = Array.from(compact).length;
  const start = Math.max(0, matchStart - before);
  const end = Math.min(totalChars, matchEnd + after);
  return `${start > 0 ? "…" : ""}${unicodeSlice(compact, start, end)}${end < totalChars ? "…" : ""}`;
}

function snippetStart(text) {
  const compact = compactText(text);
  const chars = Array.from(compact);
  return chars.length > 320 ? `${chars.slice(0, 320).join("")}…` : compact;
}

function addLimitedItem(ctx, items, item) {
  if (items.length >= ctx.limit) {
    fail(ctx, "result-limit");
    return false;
  }
  items.push(item);
  return true;
}

function searchCommand(ctx, query) {
  const sessions = readCandidateSessions(ctx);
  const items = [];
  const messagesAvailable = messageCapability(ctx);
  let stop = false;

  for (const session of sessions) {
    if (stop) break;
    if (typeof session.title === "string" && literalIndex(session.title, query) >= 0) {
      if (!addLimitedItem(ctx, items, {
        sessionId: session.id,
        snippet: snippetAround(redactText(session.title, { workspaceRoot: ctx.workspacePath, maxChars: Infinity }), query),
      })) {
        stop = true;
        continue;
      }
    }

    if (!messagesAvailable) continue;
    const rows = readMessageWindow(ctx, session.id);
    if (rows === null) {
      stop = true;
      continue;
    }
    for (const row of rows) {
      const message = decodeMessageRow(ctx, row);
      if (message === null) continue;
      if (message.role !== "user" && message.role !== "assistant") continue;
      const body = messageText(message);
      if (body.length === 0 || literalIndex(body, query) < 0) continue;
      if (!addLimitedItem(ctx, items, {
        sessionId: session.id,
        nodeId: row.node_id,
        role: message.role,
        timestamp: row.created_at,
        snippet: snippetAround(redactText(body, { workspaceRoot: ctx.workspacePath, maxChars: Infinity }), query),
      })) {
        stop = true;
        break;
      }
    }
  }

  return finish(ctx, { ...baseData(ctx), items });
}

function visibleSessionCommand(ctx, sessionId, run) {
  const session = readVisibleSession(ctx, sessionId);
  if (session === null) {
    return finish(ctx, {
      ...baseData(ctx),
      sessionId,
      visible: false,
      evidence: "unsupported",
      items: [],
    });
  }
  return run(session);
}

function getCommand(ctx, sessionId) {
  return visibleSessionCommand(ctx, sessionId, (session) => {
    if (!messageCapability(ctx) || !ensureMessageNodePlan(ctx)) {
      return finish(ctx, {
        ...baseData(ctx),
        sessionId,
        visible: true,
        evidence: "unsupported",
        items: [],
      });
    }

    if (!Number.isInteger(session.mainChainId)) {
      fail(ctx, "main-head-unknown");
      return finish(ctx, {
        ...baseData(ctx),
        sessionId,
        visible: true,
        evidence: "message_nodes",
        items: [],
      });
    }

    const statement = ctx.db.prepare(MESSAGE_NODE_SQL);
    const chain = [];
    const seen = new Set();
    let current = session.mainChainId;
    let broken = false;
    while (current !== null) {
      if (seen.has(current)) {
        fail(ctx, "main-chain-cycle");
        broken = true;
        break;
      }
      if (chain.length >= NODE_INSPECTION_CAP) {
        fail(ctx, "node-inspection-cap");
        broken = true;
        break;
      }
      seen.add(current);
      const row = statement.get(ROW_INPUT_CAP_BYTES, sessionId, current);
      if (row === undefined) {
        fail(ctx, "main-chain-missing");
        broken = true;
        break;
      }
      chain.push(row);
      if (row.parent_node_id === null) {
        current = null;
      } else if (Number.isInteger(row.parent_node_id)) {
        current = row.parent_node_id;
      } else {
        fail(ctx, "main-chain-missing");
        broken = true;
        break;
      }
    }

    const items = [];
    if (!broken || chain.length > 0) {
      for (const row of [...chain].reverse()) {
        if (row.created_at < ctx.cutoffSeconds) {
          skipped(ctx, "chain-window-truncated");
          continue;
        }
        const message = decodeMessageRow(ctx, row);
        if (message === null) continue;
        if (items.length >= ctx.limit) {
          fail(ctx, "result-limit");
          break;
        }
        const body = messageText(message);
        items.push({
          id: row.node_id,
          role: message.role,
          timestamp: row.created_at,
          sanitizedSnippet: message.role === "user" || message.role === "assistant"
            ? snippetStart(redactText(body, { workspaceRoot: ctx.workspacePath, maxChars: Infinity }))
            : "",
        });
      }
    }

    return finish(ctx, {
      ...baseData(ctx),
      sessionId,
      visible: true,
      evidence: "message_nodes",
      items,
    });
  });
}

function parsePayload(ctx, text, inputBytes) {
  if (inputBytes > ROW_INPUT_CAP_BYTES) {
    skipped(ctx, "row-input-cap");
    return null;
  }
  if (text === null || text === undefined) return null;
  const value = parseJsonObject(text);
  if (value === null) {
    skipped(ctx, "invalid-json");
    return null;
  }
  return value;
}

function nestedString(value, path) {
  let current = value;
  for (const key of path) {
    if (current === null || typeof current !== "object") return undefined;
    current = current[key];
  }
  return typeof current === "string" && current.length > 0 ? current : undefined;
}

function toolNameFrom(initial, update) {
  for (const value of [update, initial]) {
    const direct = nestedString(value, ["_meta", "cognition.ai/inferenceToolName"]) ??
      nestedString(value, ["_meta", "cognition.ai", "ai/inferenceToolName"]) ??
      nestedString(value, ["name"]) ??
      nestedString(value, ["toolName"]) ??
      nestedString(value, ["tool_name"]) ??
      nestedString(value, ["function", "name"]);
    if (direct !== undefined) return direct;
  }
  return "unknown";
}

const TOOL_ROWS_SQL = `SELECT tool_call_id,
  coalesce(length(CAST(tool_call_json AS BLOB)), 0) AS initial_bytes,
  coalesce(length(CAST(tool_call_update_json AS BLOB)), 0) AS update_bytes,
  coalesce(length(CAST(source_node_ids AS BLOB)), 0) AS source_bytes,
  CASE
    WHEN length(CAST(tool_call_json AS BLOB)) <= ? THEN tool_call_json
    ELSE NULL
  END AS tool_call_json,
  CASE
    WHEN length(CAST(tool_call_update_json AS BLOB)) <= ? THEN tool_call_update_json
    ELSE NULL
  END AS tool_call_update_json,
  CASE
    WHEN length(CAST(source_node_ids AS BLOB)) <= ? THEN source_node_ids
    ELSE NULL
  END AS source_node_ids
  FROM tool_call_state
  WHERE session_id = ?
  ORDER BY tool_call_id ASC
  LIMIT ?`;

function toolPlan(ctx) {
  return ensureIndexedPlan(ctx, "tool_call_state", TOOL_ROWS_SQL, [
    ROW_INPUT_CAP_BYTES,
    ROW_INPUT_CAP_BYTES,
    ROW_INPUT_CAP_BYTES,
    "session-for-plan",
    NODE_INSPECTION_CAP + 1,
  ]);
}

function sourceNodeIds(ctx, row) {
  if (row.source_bytes > ROW_INPUT_CAP_BYTES) {
    skipped(ctx, "row-input-cap");
    return [];
  }
  if (row.source_node_ids === null || row.source_node_ids === undefined) return [];
  try {
    const value = JSON.parse(row.source_node_ids);
    if (!Array.isArray(value)) {
      skipped(ctx, "invalid-json");
      return [];
    }
    const ids = value.filter((entry) => Number.isInteger(entry));
    if (ids.length > 8) {
      skipped(ctx, "source-node-cap", ids.length - 8);
      return ids.slice(0, 8);
    }
    return ids;
  } catch {
    skipped(ctx, "invalid-json");
    return [];
  }
}

function timestampForToolCall(ctx, sessionId, row) {
  if (ctx.schema.capabilities.messageNodes !== "available") return undefined;
  if (!timeUnitVerified(ctx, "message_nodes", "created_at")) return undefined;
  if (!ensureMessageNodePlan(ctx)) return undefined;
  const statement = ctx.db.prepare(
    `SELECT created_at FROM message_nodes
     WHERE session_id = ? AND node_id = ?
     LIMIT 1`,
  );
  const timestamps = [];
  for (const nodeId of sourceNodeIds(ctx, row)) {
    const found = statement.get(sessionId, nodeId);
    if (found !== undefined && Number.isInteger(found.created_at)) {
      timestamps.push(found.created_at);
    }
  }
  if (timestamps.length === 0) return undefined;
  return Math.min(...timestamps);
}

function eventsCommand(ctx, sessionId) {
  return visibleSessionCommand(ctx, sessionId, (session) => {
    if (ctx.schema.capabilities.toolCallState !== "available" || !toolPlan(ctx)) {
      fail(ctx, "capability-unavailable:toolCallState");
      return finish(ctx, {
        ...baseData(ctx),
        sessionId,
        visible: true,
        evidence: "unsupported",
        items: [],
      });
    }

    const rows = ctx.db.prepare(TOOL_ROWS_SQL).all(
      ROW_INPUT_CAP_BYTES,
      ROW_INPUT_CAP_BYTES,
      ROW_INPUT_CAP_BYTES,
      session.id,
      NODE_INSPECTION_CAP + 1,
    );
    if (rows.length > NODE_INSPECTION_CAP) {
      fail(ctx, "node-inspection-cap");
      rows.length = NODE_INSPECTION_CAP;
    }

    const items = [];
    for (const row of rows) {
      const timestamp = timestampForToolCall(ctx, session.id, row);
      if (timestamp === undefined) {
        skipped(ctx, "event-time-unproven");
        continue;
      }
      if (timestamp < ctx.cutoffSeconds) continue;
      if (items.length >= ctx.limit) {
        fail(ctx, "result-limit");
        break;
      }
      const initial = parsePayload(ctx, row.tool_call_json, row.initial_bytes);
      const update = parsePayload(ctx, row.tool_call_update_json, row.update_bytes);
      for (const payload of [initial, update]) {
        if (
          payload !== null && typeof payload.toolCallId === "string" &&
          payload.toolCallId !== row.tool_call_id
        ) {
          fail(ctx, "tool-call-id-mismatch");
        }
      }
      const item = {
        callId: row.tool_call_id,
        toolName: toolNameFrom(initial, update),
        state: nestedString(update, ["status"]) ??
          nestedString(initial, ["status"]) ?? "unknown",
      };
      item.timestamp = timestamp;
      items.push(item);
    }

    return finish(ctx, {
      ...baseData(ctx),
      sessionId,
      visible: true,
      evidence: "tool_call_state",
      items,
    });
  });
}

const SUBAGENT_ROWS_SQL = `SELECT agent_id, chain_node_id, updated_at
  FROM subagent_heads
  WHERE session_id = ? AND updated_at >= ?
  ORDER BY agent_id ASC
  LIMIT ?`;

function subagentPlan(ctx) {
  return ensureIndexedPlan(ctx, "subagent_heads", SUBAGENT_ROWS_SQL, [
    "session-for-plan",
    ctx.cutoffSeconds,
    NODE_INSPECTION_CAP + 1,
  ]);
}

function toolCallName(call) {
  if (call === null || typeof call !== "object") return undefined;
  return nestedString(call, ["name"]) ??
    nestedString(call, ["function_name"]) ??
    nestedString(call, ["function", "name"]);
}

function objectOrJsonObject(value) {
  if (value !== null && typeof value === "object") return value;
  if (typeof value !== "string" || Buffer.byteLength(value, "utf8") > ROW_INPUT_CAP_BYTES) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(value);
    return parsed !== null && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function toolCallArguments(call) {
  if (call === null || typeof call !== "object") return undefined;
  return objectOrJsonObject(call.arguments) ??
    objectOrJsonObject(call.function?.arguments);
}

function subagentCorrelations(ctx, sessionId) {
  const correlations = new Map();
  if (ctx.schema.capabilities.messageNodes !== "available") return correlations;
  const rows = readCorrelationWindow(ctx, sessionId);
  if (rows === null) return correlations;
  const messages = [];
  for (const row of rows) {
    if (row.input_bytes > ROW_INPUT_CAP_BYTES || row.chat_message === null) {
      skipped(ctx, "row-input-cap");
      continue;
    }
    const message = parseJsonObject(row.chat_message);
    if (message === null) {
      skipped(ctx, "invalid-json");
      continue;
    }
    messages.push(message);
  }

  const spawnCalls = new Map();
  for (const message of messages) {
    if (message.role !== "assistant" || !Array.isArray(message.tool_calls)) continue;
    for (const call of message.tool_calls) {
      if (toolCallName(call) !== "run_subagent") continue;
      const callId = nestedString(call, ["id"]) ??
        nestedString(call, ["tool_call_id"]) ??
        nestedString(call, ["call_id"]);
      if (callId === undefined) continue;
      const args = toolCallArguments(call);
      spawnCalls.set(callId, {
        profile: nestedString(args, ["profile"]),
      });
    }
  }
  for (const message of messages) {
    if (message.role !== "tool" || typeof message.tool_call_id !== "string") continue;
    const agentId = nestedString(message, [
      "metadata",
      "extensions",
      "subagent/agent_id",
    ]);
    if (agentId === undefined || correlations.has(agentId)) continue;
    const spawn = spawnCalls.get(message.tool_call_id);
    if (spawn !== undefined) correlations.set(agentId, spawn);
  }
  return correlations;
}

function subagentsCommand(ctx, sessionId) {
  return visibleSessionCommand(ctx, sessionId, (session) => {
    if (
      ctx.schema.capabilities.subagentHeads !== "available" ||
      !timeUnitVerified(ctx, "subagent_heads", "updated_at") ||
      !subagentPlan(ctx)
    ) {
      fail(ctx, "capability-unavailable:subagentHeads");
      return finish(ctx, {
        ...baseData(ctx),
        sessionId,
        visible: true,
        evidence: "unsupported",
        items: [],
      });
    }

    const rows = ctx.db.prepare(SUBAGENT_ROWS_SQL).all(
      session.id,
      ctx.cutoffSeconds,
      Math.min(NODE_INSPECTION_CAP + 1, ctx.limit + 1),
    );
    const correlations = subagentCorrelations(ctx, session.id);
    const items = [];
    for (const row of rows) {
      if (items.length >= ctx.limit) {
        fail(ctx, "result-limit");
        break;
      }
      const correlation = correlations.get(row.agent_id);
      items.push({
        agentId: row.agent_id,
        chainNodeId: row.chain_node_id,
        updatedAt: row.updated_at,
        profile: correlation?.profile ?? "unknown",
        model: correlation?.model ?? "unknown",
      });
    }

    return finish(ctx, {
      ...baseData(ctx),
      sessionId,
      visible: true,
      evidence: "subagent_heads",
      correlation: ctx.schema.capabilities.messageNodes === "available"
        ? "run-subagent-agent-id"
        : "unavailable",
      items,
    });
  });
}

export function executeQueryCommand({
  command,
  db,
  schema,
  workspacePath,
  includeParentWorkspaces,
  workspaceSource = "cwd",
  days = DEFAULT_DAYS,
  limit = DEFAULT_LIMIT,
  query,
  sessionId,
  nowSeconds = Math.floor(Date.now() / 1000),
}) {
  const ctx = makeContext({
    db,
    schema,
    workspacePath,
    includeParentWorkspaces,
    workspaceSource,
    days,
    limit,
    nowSeconds,
  });
  if (command === "list") return listCommand(ctx);
  if (command === "search") return searchCommand(ctx, query);
  if (command === "get") return getCommand(ctx, sessionId);
  if (command === "events") return eventsCommand(ctx, sessionId);
  if (command === "subagents") return subagentsCommand(ctx, sessionId);
  throw new Error("unsupported query command");
}
