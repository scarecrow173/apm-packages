import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const FIXTURE_UNIX_SECONDS = 1_700_000_000;
export const FIXTURE_SECRET_SENTINEL = "fixture-message-content-must-not-leak";

/** Create a synthetic local-sessions database in `file`. The generated file
 *  is test output only; tests always place it in a temporary directory. */
export function createFixtureDatabase(file, options = {}) {
  const {
    variant = "full",
    rows = true,
    timestamp = FIXTURE_UNIX_SECONDS,
    workingDirectory = "",
  } = options;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    if (variant === "empty") return file;

    if (variant !== "missing-sessions") {
      db.exec(`CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        working_directory TEXT NOT NULL,
        backend_type TEXT NOT NULL,
        model TEXT NOT NULL,
        agent_mode TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_activity_at INTEGER NOT NULL,
        title TEXT,
        main_chain_id INTEGER,
        shell_last_seen_index INTEGER DEFAULT 0,
        cogs_json TEXT,
        workspace_dirs TEXT,
        hidden INTEGER NOT NULL DEFAULT 0,
        metadata TEXT
      )`);
    }

    if (variant === "full" || variant === "missing-sessions") {
      db.exec(`CREATE TABLE message_nodes (
        row_id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        node_id INTEGER NOT NULL,
        parent_node_id INTEGER,
        chat_message TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        metadata TEXT,
        UNIQUE(session_id, node_id)
      )`);
      db.exec(`CREATE TABLE subagent_heads (
        session_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        chain_node_id INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (session_id, agent_id)
      )`);
      db.exec(`CREATE TABLE tool_call_state (
        session_id TEXT NOT NULL,
        tool_call_id TEXT NOT NULL,
        tool_call_json TEXT,
        tool_call_update_json TEXT,
        source_node_ids TEXT,
        PRIMARY KEY (session_id, tool_call_id)
      )`);
    }

    if (!rows) return file;

    if (variant !== "missing-sessions") {
      db.prepare(
        `INSERT INTO sessions (
          id, working_directory, backend_type, model, agent_mode,
          created_at, last_activity_at, title, main_chain_id,
          workspace_dirs, hidden, metadata
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL)`,
      ).run(
        "session-1",
        workingDirectory,
        "local",
        "fixture-model",
        "agent",
        timestamp,
        timestamp + 10,
        "fixture title",
        1,
        null,
      );
    }

    if (variant === "full" || variant === "missing-sessions") {
      db.prepare(
        `INSERT INTO message_nodes (
          session_id, node_id, parent_node_id, chat_message, created_at, metadata
        ) VALUES (?, ?, NULL, ?, ?, NULL)`,
      ).run("session-1", 1, FIXTURE_SECRET_SENTINEL, timestamp + 1);
      db.prepare(
        `INSERT INTO subagent_heads (
          session_id, agent_id, chain_node_id, updated_at
        ) VALUES (?, ?, ?, ?)`,
      ).run("session-1", "agent-1", 1, timestamp + 2);
      db.prepare(
        `INSERT INTO tool_call_state (
          session_id, tool_call_id, tool_call_json,
          tool_call_update_json, source_node_ids
        ) VALUES (?, ?, ?, ?, ?)`,
      ).run("session-1", "tool-1", "{}", "{}", "[1]");
    }
    return file;
  } finally {
    db.close();
  }
}
