import {
  checkDatabaseFile,
  classifyDatabaseError,
  exitCodeForStatus,
  inspectSchema,
  makeEnvelope,
  openReadOnlyDatabase,
  probeDatabase,
  reasonForDatabaseStatus,
  resolveDatabasePath,
  resolveExistingDirectory,
} from "./local-sessions/db.mjs";
import {
  DEFAULT_DAYS,
  DEFAULT_LIMIT,
  MAX_DAYS,
  MAX_LIMIT,
  MIN_DAYS,
  MIN_LIMIT,
  executeQueryCommand,
} from "./local-sessions/queries.mjs";
import { finalizeEnvelope } from "./local-sessions/redact.mjs";

const COMMANDS = new Set(["probe", "list", "search", "get", "events", "subagents"]);
const USAGE = "usage: local-sessions.mjs <probe|list|search|get|events|subagents> [--db FILE] [--workspace DIR] [--include-parent-workspaces] [--days N] [--limit N] [--query TEXT] [--session-id ID]";

function envelope(command, status, options = {}) {
  return makeEnvelope({ command, status, ...options });
}

function boundedInteger(value, min, max) {
  if (!/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max
    ? parsed
    : undefined;
}

function parseArgs(argv) {
  if (argv.length === 0 || !COMMANDS.has(argv[0])) return null;
  const command = argv[0];
  const parsed = {
    command,
    db: undefined,
    workspace: undefined,
    includeParentWorkspaces: false,
    days: DEFAULT_DAYS,
    limit: DEFAULT_LIMIT,
    query: undefined,
    sessionId: undefined,
    sawDays: false,
    sawLimit: false,
  };
  const seen = new Set();

  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--include-parent-workspaces") {
      if (seen.has(arg)) return null;
      seen.add(arg);
      parsed.includeParentWorkspaces = true;
      continue;
    }
    if (!["--db", "--workspace", "--days", "--limit", "--query", "--session-id"].includes(arg)) {
      return null;
    }
    if (seen.has(arg) || i + 1 >= argv.length) return null;
    seen.add(arg);
    const value = argv[i + 1];
    i++;
    if (value.includes("\0")) return null;
    if (arg === "--db") parsed.db = value;
    else if (arg === "--workspace") parsed.workspace = value;
    else if (arg === "--query") parsed.query = value;
    else if (arg === "--session-id") parsed.sessionId = value;
    else if (arg === "--days") {
      parsed.sawDays = true;
      parsed.days = boundedInteger(value, MIN_DAYS, MAX_DAYS);
    } else if (arg === "--limit") {
      parsed.sawLimit = true;
      parsed.limit = boundedInteger(value, MIN_LIMIT, MAX_LIMIT);
    }
  }

  if (parsed.days === undefined || parsed.limit === undefined) return null;
  if (parsed.workspace !== undefined && parsed.workspace.length === 0) return null;
  if (parsed.query !== undefined && parsed.query.length === 0) return null;
  if (parsed.sessionId !== undefined && parsed.sessionId.length === 0) return null;

  if (command === "probe") {
    if (
      parsed.sawDays || parsed.sawLimit || parsed.query !== undefined ||
      parsed.sessionId !== undefined
    ) return null;
    return parsed;
  }
  if (command === "search") {
    return parsed.query !== undefined && parsed.sessionId === undefined
      ? parsed
      : null;
  }
  if (["get", "events", "subagents"].includes(command)) {
    return parsed.sessionId !== undefined && parsed.query === undefined
      ? parsed
      : null;
  }
  if (command === "list") {
    return parsed.query === undefined && parsed.sessionId === undefined
      ? parsed
      : null;
  }
  return null;
}

function emit(result, workspaceRoot) {
  const out = finalizeEnvelope(result.envelope, { workspaceRoot });
  process.stdout.write(`${JSON.stringify(out)}\n`);
  if (result.diagnostic !== undefined) {
    process.stderr.write(`${result.diagnostic}\n`);
  }
  process.exitCode = result.exitCode;
}

function failure(command, status, reason, diagnostic, warnings = []) {
  return {
    envelope: envelope(command, status, {
      complete: false,
      capabilities: {},
      data: { reason },
      warnings,
    }),
    exitCode: exitCodeForStatus(status),
    diagnostic,
  };
}

function fixedDiagnostic(command, status, reason) {
  return `local-sessions ${command}: ${status}:${reason}`;
}

function schemaUnknownResult(command, schema) {
  return {
    envelope: envelope(command, "schema-unknown", {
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
    }),
    exitCode: exitCodeForStatus("schema-unknown"),
    diagnostic: fixedDiagnostic(command, "schema-unknown", "required-schema-mismatch"),
  };
}

function runProbe(parsed) {
  const probe = probeDatabase({ dbPath: parsed.dbPath });
  const data = {
    ...probe.data,
    scope: {
      workspaceSource: parsed.workspace === undefined ? "cwd" : "explicit",
      includeParentWorkspaces: parsed.includeParentWorkspaces,
    },
  };
  return {
    envelope: envelope("probe", probe.status, {
      complete: probe.complete,
      capabilities: probe.capabilities,
      data,
      warnings: probe.warnings,
    }),
    exitCode: exitCodeForStatus(probe.status),
    diagnostic: probe.status === "ok"
      ? undefined
      : fixedDiagnostic("probe", probe.status, probe.data.reason),
  };
}

function queryErrorResult(command, error) {
  const status = classifyDatabaseError(error);
  const reason = error?.localSessionsReason ?? reasonForDatabaseStatus(status);
  return failure(command, status, reason, fixedDiagnostic(command, status, reason));
}

function runQuery(parsed) {
  const fileCheck = checkDatabaseFile(parsed.dbPath);
  if (fileCheck.status !== "ok") {
    return failure(
      parsed.command,
      fileCheck.status,
      fileCheck.reason,
      fixedDiagnostic(parsed.command, fileCheck.status, fileCheck.reason),
    );
  }

  let db;
  try {
    db = openReadOnlyDatabase(parsed.dbPath);
    const schema = inspectSchema(db);
    if (!schema.requiredOk) return schemaUnknownResult(parsed.command, schema);
    const result = executeQueryCommand({
      command: parsed.command,
      db,
      schema,
      workspacePath: parsed.workspacePath,
      includeParentWorkspaces: parsed.includeParentWorkspaces,
      workspaceSource: parsed.workspace === undefined ? "cwd" : "explicit",
      days: parsed.days,
      limit: parsed.limit,
      query: parsed.query,
      sessionId: parsed.sessionId,
    });
    return {
      envelope: envelope(parsed.command, "ok", {
        complete: result.complete,
        capabilities: schema.capabilities,
        data: result.data,
        warnings: result.warnings,
      }),
      exitCode: 0,
      diagnostic: undefined,
    };
  } catch (error) {
    return queryErrorResult(parsed.command, error);
  } finally {
    if (db !== undefined) db.close();
  }
}

function main() {
  let workspaceRoot;
  let command = "probe";
  try {
    const argv = process.argv.slice(2);
    const parsed = parseArgs(argv);
    command = COMMANDS.has(argv[0]) ? argv[0] : "probe";
    if (parsed === null) {
      emit(failure(command, "invalid", "invalid-arguments", USAGE));
      return;
    }
    command = parsed.command;

    const dbPath = resolveDatabasePath({ explicitPath: parsed.db });
    if (dbPath.status !== "ok") {
      emit(failure(
        command,
        dbPath.status,
        dbPath.reason,
        fixedDiagnostic(command, dbPath.status, dbPath.reason),
      ));
      return;
    }
    parsed.dbPath = dbPath.path;

    const workspace = resolveExistingDirectory(
      parsed.workspace ?? process.cwd(),
    );
    if (workspace.status !== "ok") {
      emit(failure(
        command,
        workspace.status,
        workspace.reason,
        fixedDiagnostic(command, workspace.status, workspace.reason),
      ));
      return;
    }
    parsed.workspacePath = workspace.path;
    workspaceRoot = workspace.path;

    emit(
      command === "probe" ? runProbe(parsed) : runQuery(parsed),
      workspaceRoot,
    );
  } catch {
    emit(failure(
      command,
      "error",
      "unexpected-error",
      fixedDiagnostic(command, "error", "unexpected-error"),
    ), workspaceRoot);
  }
}

main();
