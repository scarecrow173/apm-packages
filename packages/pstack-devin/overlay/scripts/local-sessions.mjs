import {
  exitCodeForStatus,
  makeEnvelope,
  probeDatabase,
  resolveDatabasePath,
  resolveExistingDirectory,
} from "./local-sessions/db.mjs";

const COMMAND = "probe";
const USAGE = "usage: local-sessions.mjs probe [--db FILE] [--workspace DIR] [--include-parent-workspaces]";

function envelope(status, options = {}) {
  return makeEnvelope({ command: COMMAND, status, ...options });
}

function parseArgs(argv) {
  if (argv.length === 0 || argv[0] !== COMMAND) return null;
  const parsed = {
    db: undefined,
    workspace: undefined,
    includeParentWorkspaces: false,
  };
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--include-parent-workspaces") {
      if (parsed.includeParentWorkspaces) return null;
      parsed.includeParentWorkspaces = true;
      continue;
    }
    if (arg === "--db" || arg === "--workspace") {
      const key = arg === "--db" ? "db" : "workspace";
      if (parsed[key] !== undefined || i + 1 >= argv.length) return null;
      parsed[key] = argv[i + 1];
      i++;
      continue;
    }
    return null;
  }
  return parsed;
}

function emit(result) {
  process.stdout.write(`${JSON.stringify(result.envelope)}\n`);
  if (result.diagnostic !== undefined) {
    process.stderr.write(`${result.diagnostic}\n`);
  }
  process.exitCode = result.exitCode;
}

function failure(status, reason, diagnostic) {
  return {
    envelope: envelope(status, {
      complete: false,
      capabilities: {},
      data: { reason },
      warnings: [],
    }),
    exitCode: exitCodeForStatus(status),
    diagnostic,
  };
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed === null) {
      emit(failure("invalid", "invalid-arguments", USAGE));
      return;
    }

    const dbPath = resolveDatabasePath({ explicitPath: parsed.db });
    if (dbPath.status !== "ok") {
      emit(failure(
        dbPath.status,
        dbPath.reason,
        `local-sessions probe: ${dbPath.status}:${dbPath.reason}`,
      ));
      return;
    }

    const workspace = resolveExistingDirectory(
      parsed.workspace ?? process.cwd(),
    );
    if (workspace.status !== "ok") {
      emit(failure(
        workspace.status,
        workspace.reason,
        `local-sessions probe: ${workspace.status}:${workspace.reason}`,
      ));
      return;
    }

    const probe = probeDatabase({ dbPath: dbPath.path });
    const data = {
      ...probe.data,
      scope: {
        workspaceSource: parsed.workspace === undefined ? "cwd" : "explicit",
        includeParentWorkspaces: parsed.includeParentWorkspaces,
      },
    };
    const out = envelope(probe.status, {
      complete: probe.complete,
      capabilities: probe.capabilities,
      data,
      warnings: probe.warnings,
    });
    emit({
      envelope: out,
      exitCode: exitCodeForStatus(probe.status),
      diagnostic: probe.status === "ok"
        ? undefined
        : `local-sessions probe: ${probe.status}:${probe.data.reason}`,
    });
  } catch {
    emit(failure(
      "error",
      "unexpected-error",
      "local-sessions probe: error:unexpected-error",
    ));
  }
}

main();
