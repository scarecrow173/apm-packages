import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export const BUSY_TIMEOUT_MS = 1000;
export const INTEGER_SECONDS_MIN = 946_684_800;
export const INTEGER_SECONDS_MAX = 4_102_444_800;

export function makeEnvelope({
  command = "probe",
  status,
  complete = false,
  capabilities = {},
  data = {},
  warnings = [],
}) {
  return {
    schemaVersion: 1,
    source: "local-sessions-db",
    command,
    status,
    complete,
    capabilities,
    data,
    warnings,
  };
}

export function exitCodeForStatus(status) {
  if (status === "ok") return 0;
  if (status === "invalid") return 2;
  if (
    status === "missing" || status === "unavailable" ||
    status === "schema-unknown" || status === "denied" || status === "busy"
  ) {
    return 3;
  }
  return 1;
}

const REQUIRED_SESSION_COLUMNS = Object.freeze({
  id: "TEXT",
  working_directory: "TEXT",
  created_at: "INTEGER",
  last_activity_at: "INTEGER",
  title: "TEXT",
  hidden: "INTEGER",
});

const TABLE_SPECS = Object.freeze([
  Object.freeze({
    table: "sessions",
    capability: "sessions",
    required: true,
    columns: REQUIRED_SESSION_COLUMNS,
  }),
  Object.freeze({
    table: "message_nodes",
    capability: "messageNodes",
    required: false,
    columns: Object.freeze({
      session_id: "TEXT",
      node_id: "INTEGER",
      parent_node_id: "INTEGER",
      chat_message: "TEXT",
      created_at: "INTEGER",
    }),
  }),
  Object.freeze({
    table: "subagent_heads",
    capability: "subagentHeads",
    required: false,
    columns: Object.freeze({
      session_id: "TEXT",
      agent_id: "TEXT",
      chain_node_id: "INTEGER",
      updated_at: "INTEGER",
    }),
  }),
  Object.freeze({
    table: "tool_call_state",
    capability: "toolCallState",
    required: false,
    columns: Object.freeze({
      session_id: "TEXT",
      tool_call_id: "TEXT",
      tool_call_json: "TEXT",
      tool_call_update_json: "TEXT",
      source_node_ids: "TEXT",
    }),
  }),
]);

const TIME_COLUMNS = Object.freeze([
  Object.freeze({ table: "sessions", column: "created_at" }),
  Object.freeze({ table: "sessions", column: "last_activity_at" }),
  Object.freeze({ table: "message_nodes", column: "created_at" }),
  Object.freeze({ table: "subagent_heads", column: "updated_at" }),
]);

function pathApiForPlatform(platform) {
  return platform === "win32" ? path.win32 : path.posix;
}

export function resolveDatabasePath({
  explicitPath,
  platform = process.platform,
  env = process.env,
  homedir = os.homedir(),
  cwd = process.cwd(),
} = {}) {
  const api = pathApiForPlatform(platform);
  if (explicitPath !== undefined) {
    if (
      typeof explicitPath !== "string" || explicitPath.length === 0 ||
      explicitPath.includes("\0") || explicitPath === ":memory:" ||
      explicitPath.startsWith("file:")
    ) {
      return { status: "invalid", reason: "invalid-explicit-path" };
    }
    return {
      status: "ok",
      source: "explicit",
      path: api.resolve(cwd, explicitPath),
    };
  }

  if (platform === "win32") {
    const appData = env.APPDATA;
    if (typeof appData !== "string" || appData.length === 0) {
      return { status: "missing", reason: "appdata-missing" };
    }
    return {
      status: "ok",
      source: "default",
      path: api.join(appData, "devin", "cli", "sessions.db"),
    };
  }

  if (platform === "darwin" || platform === "linux") {
    if (typeof homedir !== "string" || homedir.length === 0) {
      return { status: "missing", reason: "home-missing" };
    }
    return {
      status: "ok",
      source: "default",
      path: api.join(homedir, ".local", "share", "devin", "cli", "sessions.db"),
    };
  }

  return { status: "unavailable", reason: "unsupported-platform" };
}

function loadSqlite() {
  try {
    return require("node:sqlite");
  } catch {
    const error = new Error("node:sqlite unavailable");
    error.localSessionsStatus = "unavailable";
    error.localSessionsReason = "node-sqlite-unavailable";
    throw error;
  }
}

function databaseUsesWal(dbPath) {
  let fd;
  try {
    fd = fs.openSync(dbPath, "r");
    const header = Buffer.alloc(20);
    const bytesRead = fs.readSync(fd, header, 0, header.length, 0);
    return bytesRead === header.length &&
      header.subarray(0, 16).toString("latin1") === "SQLite format 3\0" &&
      (header[18] === 2 || header[19] === 2);
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
      }
    }
  }
}

export function openReadOnlyDatabase(
  dbPath,
  { busyTimeoutMs = BUSY_TIMEOUT_MS } = {},
) {
  if (
    !Number.isInteger(busyTimeoutMs) || busyTimeoutMs < 0 ||
    busyTimeoutMs > BUSY_TIMEOUT_MS
  ) {
    throw new Error("busy timeout must be an integer from 0 to 1000");
  }
  if (
    databaseUsesWal(dbPath) &&
    (!fs.existsSync(`${dbPath}-wal`) || !fs.existsSync(`${dbPath}-shm`))
  ) {
    const error = new Error("WAL shared state unavailable");
    error.localSessionsStatus = "unavailable";
    error.localSessionsReason = "wal-shared-state-unavailable";
    throw error;
  }
  const { DatabaseSync } = loadSqlite();
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    db.exec("PRAGMA query_only = ON");
    db.exec(`PRAGMA busy_timeout = ${busyTimeoutMs}`);
    return db;
  } catch (error) {
    try {
      db.close();
    } catch {
    }
    throw error;
  }
}

export function classifyDatabaseError(error) {
  if (error == null || typeof error !== "object") return "error";
  if (error.localSessionsStatus !== undefined) return error.localSessionsStatus;
  if (error.code === "EACCES" || error.code === "EPERM") return "denied";
  if (error.code === "ENOENT" || error.code === "ENOTDIR") return "missing";
  const primaryErrcode = typeof error.errcode === "number"
    ? error.errcode & 0xff
    : undefined;
  if (primaryErrcode === 5 || primaryErrcode === 6) return "busy";
  if (primaryErrcode === 26 || primaryErrcode === 11) return "invalid";
  if (primaryErrcode === 14) return "unavailable";
  return "error";
}

function sqliteAffinity(declaredType) {
  const type = String(declaredType ?? "").toUpperCase();
  if (type.includes("INT")) return "INTEGER";
  if (
    type.includes("CHAR") || type.includes("CLOB") || type.includes("TEXT")
  ) {
    return "TEXT";
  }
  if (type.includes("BLOB") || type === "") return "BLOB";
  if (
    type.includes("REAL") || type.includes("FLOA") || type.includes("DOUB")
  ) {
    return "REAL";
  }
  return "NUMERIC";
}

function quoteIdentifier(name) {
  return `"${name.replaceAll('"', '""')}"`;
}

export function tableColumnNames(db, table) {
  if (!/^[a-z_][a-z0-9_]*$/.test(table)) {
    throw new Error("unsupported fixed table name");
  }
  return new Set(
    db.prepare(`PRAGMA table_info(${quoteIdentifier(table)})`)
      .all()
      .map((row) => row.name),
  );
}

export function explainQueryPlan(db, sql, params = []) {
  return db.prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .all(...params)
    .map((row) => String(row.detail ?? ""));
}

export function planUsesIndexedSearch(
  planDetails,
  table,
  requiredConstraints = [],
) {
  const scanPrefix = `SCAN ${table}`.toUpperCase();
  const searchPrefix = `SEARCH ${table}`.toUpperCase();
  let hasSearch = false;
  for (const detail of planDetails) {
    const normalized = detail.toUpperCase();
    if (normalized.startsWith(scanPrefix)) return false;
    if (normalized.startsWith(searchPrefix)) {
      hasSearch = true;
      for (const column of requiredConstraints) {
        if (!normalized.includes(`${column}=?`.toUpperCase())) return false;
      }
    }
  }
  return hasSearch;
}

export function checkDatabaseFile(dbPath) {
  try {
    const stat = fs.statSync(dbPath);
    if (!stat.isFile()) {
      return { status: "invalid", reason: "not-a-file" };
    }
    fs.accessSync(dbPath, fs.constants.R_OK);
    return { status: "ok" };
  } catch (error) {
    const status = classifyDatabaseError(error);
    if (status === "missing") {
      return { status, reason: "database-not-found" };
    }
    if (status === "denied") {
      return { status, reason: "database-access-denied" };
    }
    return { status: "unavailable", reason: "database-stat-failed" };
  }
}

function inspectTable(db, spec, presentTables) {
  if (!presentTables.has(spec.table)) {
    return {
      present: false,
      status: "missing",
      missingColumns: Object.keys(spec.columns),
      typeMismatches: [],
    };
  }
  const rows = db.prepare(
    `PRAGMA table_info(${quoteIdentifier(spec.table)})`,
  ).all();
  const actual = new Map(rows.map((row) => [row.name, row]));
  const missingColumns = [];
  const typeMismatches = [];
  for (const [column, expectedAffinity] of Object.entries(spec.columns)) {
    const row = actual.get(column);
    if (row === undefined) {
      missingColumns.push(column);
      continue;
    }
    const actualAffinity = sqliteAffinity(row.type);
    if (actualAffinity !== expectedAffinity) {
      typeMismatches.push({
        column,
        expectedAffinity,
        actualAffinity,
      });
    }
  }
  return {
    present: true,
    status: missingColumns.length === 0 && typeMismatches.length === 0
      ? "available"
      : "schema-mismatch",
    missingColumns,
    typeMismatches,
  };
}

function verifyIntegerSeconds(db, table, column) {
  const quotedTable = quoteIdentifier(table);
  const quotedColumn = quoteIdentifier(column);
  const row = db.prepare(
    `SELECT count(*) AS sampleCount,
       coalesce(sum(CASE
         WHEN typeof(${quotedColumn}) = 'integer'
           AND ${quotedColumn} BETWEEN ? AND ? THEN 0
         ELSE 1
       END), 0) AS invalidCount
     FROM (
       SELECT ${quotedColumn}
       FROM ${quotedTable}
       WHERE ${quotedColumn} IS NOT NULL
       LIMIT 100
     )`,
  ).get(INTEGER_SECONDS_MIN, INTEGER_SECONDS_MAX);
  return row.sampleCount > 0 && row.invalidCount === 0;
}

export function inspectSchema(db) {
  const names = db.prepare(
    `SELECT name FROM sqlite_master
     WHERE type = 'table'
       AND name IN ('sessions', 'message_nodes', 'subagent_heads', 'tool_call_state')`,
  ).all().map((row) => row.name);
  const presentTables = new Set(names);
  const tables = {};
  const capabilities = {};
  const warnings = [];
  let requiredOk = true;

  for (const spec of TABLE_SPECS) {
    const table = inspectTable(db, spec, presentTables);
    tables[spec.table] = table;
    const available = table.status === "available";
    capabilities[spec.capability] = available ? "available" : "unavailable";
    if (spec.required) {
      requiredOk = available;
    } else if (!available) {
      warnings.push(`optional-capability-unavailable:${spec.capability}`);
    }
  }

  const availableTables = new Set(
    TABLE_SPECS.filter((spec) => tables[spec.table].status === "available")
      .map((spec) => spec.table),
  );
  const timeUnits = {};
  for (const spec of TIME_COLUMNS) {
    if (!availableTables.has(spec.table)) continue;
    if (verifyIntegerSeconds(db, spec.table, spec.column)) {
      timeUnits[`${spec.table}.${spec.column}`] = "integer-seconds";
    }
  }

  return { requiredOk, tables, capabilities, timeUnits, warnings };
}

function unavailableCapabilities() {
  return {
    sessions: "unavailable",
    messageNodes: "unavailable",
    subagentHeads: "unavailable",
    toolCallState: "unavailable",
  };
}

function failureResult(status, reason) {
  return {
    status,
    complete: false,
    capabilities: unavailableCapabilities(),
    data: { reason },
    warnings: [],
  };
}

export function reasonForDatabaseStatus(status) {
  switch (status) {
    case "missing": return "database-not-found";
    case "denied": return "database-access-denied";
    case "busy": return "database-busy";
    case "invalid": return "not-a-database";
    case "unavailable": return "database-unavailable";
    default: return "unexpected-error";
  }
}

export function probeDatabase({ dbPath }) {
  const fileCheck = checkDatabaseFile(dbPath);
  if (fileCheck.status !== "ok") {
    return failureResult(fileCheck.status, fileCheck.reason);
  }

  let db;
  try {
    db = openReadOnlyDatabase(dbPath);
    const schema = inspectSchema(db);
    if (!schema.requiredOk) {
      return {
        status: "schema-unknown",
        complete: false,
        capabilities: schema.capabilities,
        data: {
          reason: "required-schema-mismatch",
          schema: {
            tables: schema.tables,
            timeUnits: schema.timeUnits,
          },
        },
        warnings: schema.warnings,
      };
    }
    return {
      status: "ok",
      complete: true,
      capabilities: schema.capabilities,
      data: {
        schema: {
          tables: schema.tables,
          timeUnits: schema.timeUnits,
        },
      },
      warnings: schema.warnings,
    };
  } catch (error) {
    const status = classifyDatabaseError(error);
    const reason = error?.localSessionsReason ?? reasonForDatabaseStatus(status);
    return failureResult(status, reason);
  } finally {
    if (db !== undefined) {
      db.close();
    }
  }
}

export function resolveExistingDirectory(
  directory,
  { cwd = process.cwd() } = {},
) {
  try {
    const absolute = path.resolve(cwd, directory ?? cwd);
    const real = typeof fs.realpathSync.native === "function"
      ? fs.realpathSync.native(absolute)
      : fs.realpathSync(absolute);
    if (!fs.statSync(real).isDirectory()) {
      return { status: "invalid", reason: "invalid-workspace" };
    }
    return { status: "ok", path: real };
  } catch (error) {
    if (error?.code === "EACCES" || error?.code === "EPERM") {
      return { status: "denied", reason: "workspace-access-denied" };
    }
    return { status: "invalid", reason: "invalid-workspace" };
  }
}

function trimTrailingSeparators(value, separator) {
  if (value === separator) return value;
  if (separator === "\\" && /^[A-Za-z]:\\$/.test(value)) return value;
  let out = value;
  while (out.length > 1 && out.endsWith(separator) && !/^[A-Za-z]:\\$/.test(out)) {
    out = out.slice(0, -1);
  }
  return out;
}

export function normalizeScopePath(input, { platform = process.platform } = {}) {
  if (
    typeof input !== "string" || input.length === 0 || input.includes("\0")
  ) {
    return { ok: false, reason: "invalid-path" };
  }
  const windows = platform === "win32";
  const api = pathApiForPlatform(platform);
  let value = input;
  if (!windows && value.startsWith("//")) {
    return { ok: false, reason: "ambiguous-path" };
  }
  if (windows) {
    if (/^\\\\\?\\UNC\\/i.test(value)) {
      value = `\\\\${value.slice(8)}`;
    } else if (/^\\\\\?\\/i.test(value)) {
      value = value.slice(4);
    }
  }
  const normalized = api.normalize(value);
  if (!api.isAbsolute(normalized)) {
    return { ok: false, reason: "relative-path" };
  }
  const separator = windows ? "\\" : "/";
  const canonical = trimTrailingSeparators(normalized, separator);
  return {
    ok: true,
    path: canonical,
    key: windows ? canonical.toLowerCase() : canonical,
  };
}

function defaultRealpath(value) {
  try {
    return typeof fs.realpathSync.native === "function"
      ? fs.realpathSync.native(value)
      : fs.realpathSync(value);
  } catch {
    return null;
  }
}

function prepareScopeInput(input, { platform }) {
  if (
    typeof input !== "string" || input.length === 0 || input.includes("\0")
  ) {
    return { ok: false, reason: "invalid-path" };
  }
  const windows = platform === "win32";
  const api = pathApiForPlatform(platform);
  let value = input;
  if (!windows && value.startsWith("//")) {
    return { ok: false, reason: "ambiguous-path" };
  }
  if (windows) {
    if (/^\\\\\?\\UNC\\/i.test(value)) {
      value = `\\\\${value.slice(8)}`;
    } else if (/^\\\\\?\\/i.test(value)) {
      value = value.slice(4);
    }
  }
  const normalized = api.normalize(value);
  if (!api.isAbsolute(normalized)) {
    return { ok: false, reason: "relative-path" };
  }
  if (
    windows && /^[\\/]/.test(normalized) && !normalized.startsWith("\\\\")
  ) {
    return { ok: false, reason: "relative-path" };
  }
  return { ok: true, path: value };
}

function resolveScopePath(input, { platform, realpath }) {
  const prepared = prepareScopeInput(input, { platform });
  if (!prepared.ok) return prepared;
  const resolver = realpath ??
    (platform === process.platform ? defaultRealpath : undefined);
  if (resolver === undefined) {
    return { ok: false, reason: "unresolvable-path" };
  }
  let resolved;
  try {
    resolved = resolver(prepared.path);
  } catch {
    return { ok: false, reason: "unresolvable-path" };
  }
  if (typeof resolved !== "string" || resolved.length === 0) {
    return { ok: false, reason: "unresolvable-path" };
  }
  return normalizeScopePath(resolved, { platform });
}

function containsPath(parentKey, childKey, platform) {
  if (parentKey === childKey) return true;
  const separator = platform === "win32" ? "\\" : "/";
  const prefix = parentKey.endsWith(separator)
    ? parentKey
    : `${parentKey}${separator}`;
  return childKey.startsWith(prefix);
}

function relationForNormalized(session, workspace, platform) {
  if (session.key === workspace.key) {
    return { relation: "exact", reason: "in-scope" };
  }
  if (containsPath(workspace.key, session.key, platform)) {
    return { relation: "descendant", reason: "descendant-workspace-unverified" };
  }
  if (containsPath(session.key, workspace.key, platform)) {
    return { relation: "ancestor", reason: "parent-workspace-excluded" };
  }
  return { relation: "outside", reason: "outside-workspace" };
}

export function classifyWorkspaceRelation(
  sessionPath,
  workspacePath,
  { platform = process.platform, realpath } = {},
) {
  const session = resolveScopePath(sessionPath, { platform, realpath });
  const workspace = resolveScopePath(workspacePath, { platform, realpath });
  if (!session.ok || !workspace.ok) {
    return { relation: "ambiguous", reason: "ambiguous-workspace" };
  }
  return relationForNormalized(session, workspace, platform);
}

function workspaceTokens(session, { platform, realpath }) {
  const rawTokens = [];
  if (typeof session?.workingDirectory === "string") {
    rawTokens.push(session.workingDirectory);
  }
  if (rawTokens.length === 0) {
    return { ok: false, reason: "ambiguous-workspace" };
  }

  const workspaceDirs = session.workspaceDirs;
  if (workspaceDirs !== undefined && workspaceDirs !== null) {
    if (typeof workspaceDirs !== "string") {
      return { ok: false, reason: "ambiguous-workspace" };
    }
    let parsed;
    try {
      parsed = JSON.parse(workspaceDirs);
    } catch {
      return { ok: false, reason: "ambiguous-workspace" };
    }
    if (
      !Array.isArray(parsed) ||
      parsed.some((entry) => typeof entry !== "string" || entry.length === 0)
    ) {
      return { ok: false, reason: "ambiguous-workspace" };
    }
    rawTokens.push(...parsed);
  }

  const keys = new Set();
  const tokens = [];
  for (const raw of rawTokens) {
    const normalized = resolveScopePath(raw, { platform, realpath });
    if (!normalized.ok) {
      return { ok: false, reason: "ambiguous-workspace" };
    }
    if (!keys.has(normalized.key)) {
      keys.add(normalized.key);
      tokens.push(normalized);
    }
  }
  return { ok: true, tokens };
}

export function sessionMatchesWorkspace(
  session,
  workspacePath,
  {
    platform = process.platform,
    includeParentWorkspaces = false,
    realpath,
  } = {},
) {
  const workspace = resolveScopePath(workspacePath, { platform, realpath });
  if (!workspace.ok) {
    return { inScope: false, reason: "ambiguous-workspace", relations: [] };
  }
  const tokens = workspaceTokens(session, { platform, realpath });
  if (!tokens.ok) {
    return { inScope: false, reason: tokens.reason, relations: [] };
  }

  const relations = [];
  for (const token of tokens.tokens) {
    const relation = relationForNormalized(token, workspace, platform);
    relations.push(relation.relation);
    const allowed = relation.relation === "exact" ||
      (includeParentWorkspaces && relation.relation === "ancestor");
    if (!allowed) {
      return {
        inScope: false,
        reason: relation.reason,
        relations,
      };
    }
  }
  return { inScope: true, reason: "in-scope", relations };
}
