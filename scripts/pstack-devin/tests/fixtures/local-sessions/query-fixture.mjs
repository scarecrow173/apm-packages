import { DatabaseSync } from "node:sqlite";
import { createFixtureDatabase } from "./make-db.mjs";

export function createQueryFixtureDatabase(file) {
  createFixtureDatabase(file, { rows: false });
  const db = new DatabaseSync(file);
  return db;
}

export function addSession(db, {
  id,
  workingDirectory,
  createdAt,
  lastActivityAt,
  title = null,
  model = "fixture-model",
  mainChainId = null,
  hidden = 0,
  workspaceDirs = null,
}) {
  db.prepare(
    `INSERT INTO sessions (
      id, working_directory, backend_type, model, agent_mode,
      created_at, last_activity_at, title, main_chain_id,
      workspace_dirs, hidden, metadata
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
  ).run(
    id,
    workingDirectory,
    "local",
    model,
    "agent",
    createdAt,
    lastActivityAt,
    title,
    mainChainId,
    workspaceDirs,
    hidden,
  );
}

export function messageJson({ role, content, toolCalls, toolCallId, extensions }) {
  const message = {
    role,
    content,
    message_id: "fixture-message",
    metadata: {
      created_at: new Date(1_700_000_000_000).toISOString(),
      finish_reason: null,
      is_user_input: role === "user" ? true : null,
      metrics: null,
      num_tokens: null,
      request_id: null,
      telemetry: { operation: "fixture", source: "fixture" },
    },
  };
  if (toolCalls !== undefined) message.tool_calls = toolCalls;
  if (toolCallId !== undefined) message.tool_call_id = toolCallId;
  if (extensions !== undefined) message.metadata.extensions = extensions;
  return JSON.stringify(message);
}

export function addMessage(db, {
  sessionId,
  nodeId,
  parentNodeId = null,
  createdAt,
  role,
  content = "",
  chatMessage,
  toolCalls,
  toolCallId,
  extensions,
}) {
  db.prepare(
    `INSERT INTO message_nodes (
      session_id, node_id, parent_node_id, chat_message, created_at, metadata
    ) VALUES (?, ?, ?, ?, ?, NULL)`,
  ).run(
    sessionId,
    nodeId,
    parentNodeId,
    chatMessage ?? messageJson({ role, content, toolCalls, toolCallId, extensions }),
    createdAt,
  );
}

export function addToolCall(db, {
  sessionId,
  toolCallId,
  toolCallJson = null,
  toolCallUpdateJson = null,
  sourceNodeIds = null,
}) {
  db.prepare(
    `INSERT INTO tool_call_state (
      session_id, tool_call_id, tool_call_json,
      tool_call_update_json, source_node_ids
    ) VALUES (?, ?, ?, ?, ?)`,
  ).run(sessionId, toolCallId, toolCallJson, toolCallUpdateJson, sourceNodeIds);
}

export function addSubagentHead(db, {
  sessionId,
  agentId,
  chainNodeId,
  updatedAt,
}) {
  db.prepare(
    `INSERT INTO subagent_heads (
      session_id, agent_id, chain_node_id, updated_at
    ) VALUES (?, ?, ?, ?)`,
  ).run(sessionId, agentId, chainNodeId, updatedAt);
}
