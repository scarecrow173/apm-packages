import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "./helpers.js";
import {
  createFixtureDatabase,
  FIXTURE_SECRET_SENTINEL,
  FIXTURE_UNIX_SECONDS,
} from "./fixtures/local-sessions/make-db.mjs";

const CLI = path.join(
  __dirname,
  "../../../packages/pstack-devin/overlay/scripts/local-sessions.mjs",
);
const DB_MODULE_URL = new URL(
  "../../../packages/pstack-devin/overlay/scripts/local-sessions/db.mjs",
  import.meta.url,
).href;

async function dbm(): Promise<any> {
  return import(DB_MODULE_URL);
}

function sha256File(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function runProbe(
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): {
  status: number | null;
  stdout: string;
  stderr: string;
  json: any;
} {
  const res = spawnSync(process.execPath, [CLI, ...args], {
    cwd: opts.cwd,
    env: opts.env === undefined ? process.env : { ...process.env, ...opts.env },
    encoding: "utf8",
  });
  assert.equal(res.error, undefined);
  const trimmed = res.stdout.trimEnd();
  assert.equal(
    trimmed.split("\n").length,
    1,
    `stdout must be exactly one JSON line, got: ${res.stdout}`,
  );
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    json: JSON.parse(trimmed),
  };
}

function assertEnvelopeBase(json: any, command = "probe"): void {
  assert.equal(json.schemaVersion, 1);
  assert.equal(json.source, "local-sessions-db");
  assert.equal(json.command, command);
  assert.equal(typeof json.status, "string");
  assert.equal(typeof json.complete, "boolean");
  assert.equal(typeof json.capabilities, "object");
  assert.equal(typeof json.data, "object");
  assert.ok(Array.isArray(json.warnings));
}

test("probe reports the full schema without row content or absolute paths", () => {
  const root = tmpdir();
  const workspace = path.join(root, "work space-あ");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "db with space", "sessions-あ.db");
  createFixtureDatabase(dbFile, { workingDirectory: workspace });
  const before = sha256File(dbFile);

  const res = runProbe(["probe", "--db", dbFile, "--workspace", workspace], {
    cwd: workspace,
  });
  assert.equal(res.status, 0, res.stderr);
  assertEnvelopeBase(res.json);
  assert.equal(res.json.status, "ok");
  assert.equal(res.json.complete, true);
  assert.equal(res.json.capabilities.sessions, "available");
  assert.equal(res.json.capabilities.messageNodes, "available");
  assert.equal(res.json.capabilities.subagentHeads, "available");
  assert.equal(res.json.capabilities.toolCallState, "available");
  assert.equal(
    res.json.data.schema.timeUnits["sessions.created_at"],
    "integer-seconds",
  );
  assert.equal(
    res.json.data.schema.timeUnits["message_nodes.created_at"],
    "integer-seconds",
  );
  assert.equal(
    res.json.data.schema.timeUnits["subagent_heads.updated_at"],
    "integer-seconds",
  );
  assert.equal(res.json.data.scope.includeParentWorkspaces, false);
  assert.ok(!res.stdout.includes(root), "stdout leaks an absolute path");
  assert.ok(!res.stderr.includes(root), "stderr leaks an absolute path");
  assert.ok(!res.stdout.includes(FIXTURE_SECRET_SENTINEL));
  assert.ok(!res.stderr.includes(FIXTURE_SECRET_SENTINEL));
  assert.equal(sha256File(dbFile), before, "probe mutated the fixture DB");
});

test("probe keeps optional table absence non-fatal and reports unavailable capabilities", () => {
  const root = tmpdir();
  const dbFile = path.join(root, "sessions.db");
  createFixtureDatabase(dbFile, { variant: "required-only" });

  const res = runProbe(["probe", "--db", dbFile, "--workspace", root]);
  assert.equal(res.status, 0, res.stderr);
  assertEnvelopeBase(res.json);
  assert.equal(res.json.status, "ok");
  assert.equal(res.json.complete, true);
  assert.equal(res.json.capabilities.sessions, "available");
  assert.equal(res.json.capabilities.messageNodes, "unavailable");
  assert.equal(res.json.capabilities.subagentHeads, "unavailable");
  assert.equal(res.json.capabilities.toolCallState, "unavailable");
  assert.ok(
    res.json.warnings.includes("optional-capability-unavailable:messageNodes"),
  );
});

test("probe fails closed when the required sessions schema is absent", () => {
  const root = tmpdir();
  const dbFile = path.join(root, "sessions.db");
  createFixtureDatabase(dbFile, { variant: "missing-sessions" });

  const res = runProbe(["probe", "--db", dbFile, "--workspace", root]);
  assert.equal(res.status, 3);
  assertEnvelopeBase(res.json);
  assert.equal(res.json.status, "schema-unknown");
  assert.equal(res.json.complete, false);
  assert.equal(res.json.capabilities.sessions, "unavailable");
  assert.equal(res.json.data.reason, "required-schema-mismatch");
});

test("probe fails closed on a required column type mismatch", () => {
  const root = tmpdir();
  const dbFile = path.join(root, "sessions.db");
  const db = new DatabaseSync(dbFile);
  db.exec(`CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    working_directory TEXT NOT NULL,
    created_at "${root} database-supplied type" NOT NULL,
    last_activity_at INTEGER NOT NULL,
    title TEXT,
    hidden INTEGER NOT NULL DEFAULT 0
  )`);
  db.close();

  const res = runProbe(["probe", "--db", dbFile, "--workspace", root]);
  assert.equal(res.status, 3);
  assert.equal(res.json.status, "schema-unknown");
  assert.equal(res.json.capabilities.sessions, "unavailable");
  assert.deepEqual(
    res.json.data.schema.tables.sessions.typeMismatches.map((m: any) => m.column),
    ["created_at"],
  );
  assert.equal(
    "declaredType" in res.json.data.schema.tables.sessions.typeMismatches[0],
    false,
  );
  assert.ok(!res.stdout.includes(root), "stdout leaks a declared type path");
});

test("probe rejects a corrupt database as invalid without creating or rewriting it", () => {
  const root = tmpdir();
  const dbFile = path.join(root, "corrupt.db");
  fs.writeFileSync(dbFile, "not a sqlite database");
  const before = sha256File(dbFile);

  const res = runProbe(["probe", "--db", dbFile, "--workspace", root]);
  assert.equal(res.status, 2);
  assertEnvelopeBase(res.json);
  assert.equal(res.json.status, "invalid");
  assert.equal(res.json.data.reason, "not-a-database");
  assert.equal(sha256File(dbFile), before);
});

test("probe reports a missing database and never creates it", () => {
  const root = tmpdir();
  const dbFile = path.join(root, "missing.db");

  const res = runProbe(["probe", "--db", dbFile, "--workspace", root]);
  assert.equal(res.status, 3);
  assertEnvelopeBase(res.json);
  assert.equal(res.json.status, "missing");
  assert.equal(res.json.data.reason, "database-not-found");
  assert.equal(fs.existsSync(dbFile), false);
  assert.ok(!res.stdout.includes(dbFile), "stdout leaks the missing DB path");
  assert.ok(!res.stderr.includes(dbFile), "stderr leaks the missing DB path");
});

test("probe can read active WAL state when both sidecars already exist", () => {
  const root = tmpdir();
  const dbFile = path.join(root, "sessions.db");
  createFixtureDatabase(dbFile, { workingDirectory: root });
  const writer = new DatabaseSync(dbFile);
  writer.exec("PRAGMA journal_mode = WAL");
  writer.exec("INSERT INTO sessions (id, working_directory, backend_type, model, agent_mode, created_at, last_activity_at, hidden) VALUES ('wal-live', '/', 'x', 'x', 'x', 1, 1, 0)");
  try {
    assert.equal(fs.existsSync(`${dbFile}-wal`), true);
    assert.equal(fs.existsSync(`${dbFile}-shm`), true);
    const res = runProbe(["probe", "--db", dbFile, "--workspace", root]);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.json.status, "ok");
  } finally {
    writer.close();
  }
});

test("probe refuses inactive WAL state rather than creating sidecar files", () => {
  const root = tmpdir();
  const dbFile = path.join(root, "sessions.db");
  const writer = new DatabaseSync(dbFile);
  writer.exec("PRAGMA journal_mode = WAL");
  writer.exec("CREATE TABLE sessions (id TEXT PRIMARY KEY)");
  writer.close();
  assert.equal(fs.existsSync(`${dbFile}-wal`), false);
  assert.equal(fs.existsSync(`${dbFile}-shm`), false);

  const res = runProbe(["probe", "--db", dbFile, "--workspace", root]);
  assert.equal(res.status, 3);
  assertEnvelopeBase(res.json);
  assert.equal(res.json.status, "unavailable");
  assert.equal(res.json.data.reason, "wal-shared-state-unavailable");
  assert.equal(fs.existsSync(`${dbFile}-wal`), false);
  assert.equal(fs.existsSync(`${dbFile}-shm`), false);
});

test("probe reports a busy database distinctly", () => {
  const root = tmpdir();
  const dbFile = path.join(root, "sessions.db");
  createFixtureDatabase(dbFile);
  const writer = new DatabaseSync(dbFile);
  writer.exec("BEGIN EXCLUSIVE");
  try {
    const res = runProbe(["probe", "--db", dbFile, "--workspace", root]);
    assert.equal(res.status, 3);
    assertEnvelopeBase(res.json);
    assert.equal(res.json.status, "busy");
    assert.equal(res.json.data.reason, "database-busy");
  } finally {
    writer.exec("ROLLBACK");
    writer.close();
  }
});

test("unverified timestamp magnitudes are not recorded as integer seconds", () => {
  const root = tmpdir();
  const dbFile = path.join(root, "sessions.db");
  createFixtureDatabase(dbFile, { timestamp: FIXTURE_UNIX_SECONDS * 1000 });

  const res = runProbe(["probe", "--db", dbFile, "--workspace", root]);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.json.status, "ok");
  assert.deepEqual(res.json.data.schema.timeUnits, {});
});

test("read-only connections reject writes and use bounded busy timeout", async () => {
  const root = tmpdir();
  const dbFile = path.join(root, "sessions.db");
  createFixtureDatabase(dbFile);
  const before = sha256File(dbFile);
  const { openReadOnlyDatabase } = await dbm();
  const db = openReadOnlyDatabase(dbFile);
  try {
    assert.equal(db.prepare("PRAGMA query_only").get().query_only, 1);
    const busy = db.prepare("PRAGMA busy_timeout").get().timeout;
    assert.ok(busy > 0 && busy <= 1000, `busy timeout out of range: ${busy}`);
    assert.throws(
      () => db.exec("INSERT INTO sessions (id, working_directory, backend_type, model, agent_mode, created_at, last_activity_at, hidden) VALUES ('x', '/', 'x', 'x', 'x', 1, 1, 0)"),
      /readonly|read-only/i,
    );
  } finally {
    db.close();
  }
  assert.equal(sha256File(dbFile), before);
});

test("database path resolution follows platform defaults and explicit --db wins", async () => {
  const { resolveDatabasePath } = await dbm();
  const winEnv = { APPDATA: "C:\\Users\\u\\AppData\\Roaming" };
  assert.deepEqual(
    resolveDatabasePath({ platform: "win32", env: winEnv }),
    {
      status: "ok",
      source: "default",
      path: "C:\\Users\\u\\AppData\\Roaming\\devin\\cli\\sessions.db",
    },
  );
  assert.deepEqual(
    resolveDatabasePath({
      platform: "win32",
      env: winEnv,
      cwd: "C:\\base",
      explicitPath: "D:\\explicit.db",
    }),
    { status: "ok", source: "explicit", path: "D:\\explicit.db" },
  );
  assert.deepEqual(resolveDatabasePath({ platform: "win32", env: {} }), {
    status: "missing",
    reason: "appdata-missing",
  });
  for (const platform of ["darwin", "linux"]) {
    assert.deepEqual(
      resolveDatabasePath({ platform, env: {}, homedir: "/home/u" }),
      {
        status: "ok",
        source: "default",
        path: "/home/u/.local/share/devin/cli/sessions.db",
      },
    );
  }
  assert.deepEqual(
    resolveDatabasePath({ platform: "freebsd", env: {}, homedir: "/home/u" }),
    { status: "unavailable", reason: "unsupported-platform" },
  );
});

test("workspace scope matching handles case, boundaries, ancestry, and UNC paths", async () => {
  const { sessionMatchesWorkspace } = await dbm();
  const win = { platform: "win32", realpath: (p: string) => p };
  assert.equal(
    sessionMatchesWorkspace(
      { workingDirectory: "C:\\Repo" },
      "c:/repo",
      win,
    ).inScope,
    true,
  );
  assert.equal(
    sessionMatchesWorkspace(
      { workingDirectory: "C:\\repo\\child" },
      "C:/repo",
      win,
    ).reason,
    "descendant-workspace-unverified",
  );
  assert.equal(
    sessionMatchesWorkspace(
      { workingDirectory: "C:\\repo2" },
      "C:/repo",
      win,
    ).inScope,
    false,
  );
  assert.equal(
    sessionMatchesWorkspace(
      { workingDirectory: "C:\\repo" },
      "C:/repo/child",
      win,
    ).reason,
    "parent-workspace-excluded",
  );
  assert.equal(
    sessionMatchesWorkspace(
      { workingDirectory: "C:\\repo" },
      "C:/repo/child",
      { ...win, includeParentWorkspaces: true },
    ).inScope,
    true,
  );
  assert.equal(
    sessionMatchesWorkspace(
      { workingDirectory: "\\\\Server\\Share\\Dir" },
      "\\\\server\\share\\dir",
      win,
    ).inScope,
    true,
  );
  assert.equal(
    sessionMatchesWorkspace(
      { workingDirectory: "/Repo" },
      "/repo",
      { platform: "linux", realpath: (p: string) => p },
    ).inScope,
    false,
  );
});

test("workspace scope matching fails closed on ambiguity and mixed workspaces", async () => {
  const { sessionMatchesWorkspace } = await dbm();
  const win = { platform: "win32", realpath: (p: string) => p };
  assert.equal(
    sessionMatchesWorkspace(
      { workingDirectory: "relative/path" },
      "C:/repo",
      win,
    ).reason,
    "ambiguous-workspace",
  );
  assert.equal(
    sessionMatchesWorkspace(
      { workingDirectory: "C:\\repo", workspaceDirs: "not json" },
      "C:/repo",
      win,
    ).reason,
    "ambiguous-workspace",
  );
  assert.equal(
    sessionMatchesWorkspace(
      {
        workingDirectory: "C:\\repo",
        workspaceDirs: JSON.stringify(["C:\\repo\\child", "C:\\elsewhere"]),
      },
      "C:/repo",
      win,
    ).inScope,
    false,
  );
  assert.equal(
    sessionMatchesWorkspace(
      {
        workingDirectory: "C:\\repo",
        workspaceDirs: JSON.stringify(["C:\\repo\\child"]),
      },
      "C:/repo",
      win,
    ).inScope,
    false,
  );
  assert.equal(
    sessionMatchesWorkspace(
      {
        workingDirectory: "C:\\repo",
        workspaceDirs: JSON.stringify(["C:\\repo"]),
      },
      "C:/repo",
      win,
    ).inScope,
    true,
  );
  assert.equal(
    sessionMatchesWorkspace(
      { workingDirectory: "C:\\repo", workspaceDirs: "[]" },
      "C:/repo",
      win,
    ).inScope,
    true,
  );
});

test("workspace scope matching uses real paths and fails closed when unresolvable", async () => {
  const { sessionMatchesWorkspace } = await dbm();
  const root = tmpdir();
  const missing = path.join(root, "missing");
  assert.equal(
    sessionMatchesWorkspace({ workingDirectory: root }, root).inScope,
    true,
  );
  const unresolved = sessionMatchesWorkspace(
    { workingDirectory: missing },
    root,
  );
  assert.equal(unresolved.inScope, false);
  assert.equal(unresolved.reason, "ambiguous-workspace");

  const symlinkAwareRealpath = (value: string): string => {
    const resolved = value.startsWith("/safe/link")
      ? value.replace("/safe/link", "/elsewhere")
      : value;
    return path.posix.normalize(resolved);
  };
  assert.equal(
    sessionMatchesWorkspace(
      { workingDirectory: "/safe/link/.." },
      "/safe",
      { platform: "linux", realpath: symlinkAwareRealpath },
    ).inScope,
    false,
    "lexically collapsing link/.. must not bypass symlink resolution",
  );
});

test("invalid CLI input returns the invalid envelope and exit 2", () => {
  for (const args of [
    [],
    ["unknown"],
    ["probe", "--db"],
    ["probe", "--workspace"],
    ["probe", "--unknown"],
    ["probe", "extra"],
  ]) {
    const res = runProbe(args);
    assert.equal(res.status, 2, JSON.stringify(args));
    assertEnvelopeBase(res.json);
    assert.equal(res.json.status, "invalid");
    assert.equal(res.json.complete, false);
    assert.equal(res.json.data.reason, "invalid-arguments");
  }
});

test("sqlite error classification distinguishes busy, denied, corrupt, and unavailable", async () => {
  const { classifyDatabaseError } = await dbm();
  assert.equal(classifyDatabaseError({ errcode: 5 }), "busy");
  assert.equal(classifyDatabaseError({ code: "EACCES" }), "denied");
  assert.equal(classifyDatabaseError({ code: "EPERM" }), "denied");
  assert.equal(classifyDatabaseError({ errcode: 26 }), "invalid");
  assert.equal(classifyDatabaseError({ errcode: 11 }), "invalid");
  assert.equal(classifyDatabaseError({ errcode: 14 }), "unavailable");
  assert.equal(classifyDatabaseError({ errcode: 1 }), "error");
  assert.equal(classifyDatabaseError({ code: "ERR_SQLITE_ERROR" }), "error");
});
