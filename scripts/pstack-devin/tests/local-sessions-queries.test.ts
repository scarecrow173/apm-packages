import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "./helpers.js";
import { createFixtureDatabase } from "./fixtures/local-sessions/make-db.mjs";
import {
  addMessage,
  addSession,
  addSubagentHead,
  addToolCall,
  createQueryFixtureDatabase,
} from "./fixtures/local-sessions/query-fixture.mjs";

const CLI = path.join(
  __dirname,
  "../../../packages/pstack-devin/overlay/scripts/local-sessions.mjs",
);

const SECRET = "fixture-secret-token-9f8e7d6c5b4a";
const GITHUB_TOKEN = "ghp_1234567890abcdefghijklmn";
const OPENAI_TOKEN = "sk-1234567890abcdefghijklmn";
const AWS_KEY = "AKIA1234567890ABCD";
const JSON_TOKEN = "json-token-value-12345";
const JSON_PASSWORD = "json-password-value-12345";

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function sha256File(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function runCli(
  args: string[],
  opts: { cwd?: string } = {},
): {
  status: number | null;
  stdout: string;
  stderr: string;
  json: any;
} {
  const res = spawnSync(process.execPath, [CLI, ...args], {
    cwd: opts.cwd,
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

function assertEnvelope(json: any, command: string): void {
  assert.equal(json.schemaVersion, 1);
  assert.equal(json.source, "local-sessions-db");
  assert.equal(json.command, command);
  assert.equal(typeof json.status, "string");
  assert.equal(typeof json.complete, "boolean");
  assert.equal(typeof json.capabilities, "object");
  assert.equal(typeof json.data, "object");
  assert.ok(Array.isArray(json.warnings));
}

function assertSuccess(res: { status: number | null; stderr: string }): void {
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stderr, "");
}

function warningWith(json: any, prefix: string): boolean {
  return json.warnings.some((warning: string) => warning.startsWith(prefix));
}

function makeWorkspace(root: string): {
  workspace: string;
  parent: string;
  sibling: string;
  child: string;
} {
  const parent = path.join(root, "parent");
  const workspace = path.join(parent, "work space");
  const sibling = path.join(parent, "sibling");
  const child = path.join(workspace, "child");
  for (const dir of [workspace, sibling, child]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return { workspace, parent, sibling, child };
}

function addVisibleSession(db: any, workspace: string, overrides: any = {}): void {
  const now = nowSeconds();
  addSession(db, {
    id: "session-visible",
    workingDirectory: workspace,
    createdAt: now - 100,
    lastActivityAt: now - 10,
    title: "visible session",
    ...overrides,
  });
}

function collectStrings(value: any, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const entry of value) collectStrings(entry, out);
  else if (value !== null && typeof value === "object") {
    for (const entry of Object.values(value)) collectStrings(entry, out);
  }
  return out;
}

test("list returns stable recent in-scope sessions and excludes hidden, sibling, descendant, ancestor, and old rows", () => {
  const root = tmpdir();
  const { workspace, parent, sibling, child } = makeWorkspace(root);
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addSession(db, { id: "s-b", workingDirectory: workspace, createdAt: now - 100, lastActivityAt: now - 10, title: "tie b", model: "model-b" });
  addSession(db, { id: "s-a", workingDirectory: workspace, createdAt: now - 90, lastActivityAt: now - 10, title: "tie a", model: "model-a" });
  addSession(db, { id: "s-z", workingDirectory: workspace, createdAt: now - 80, lastActivityAt: now - 20, title: "older" });
  addSession(db, { id: "hidden", workingDirectory: workspace, createdAt: now, lastActivityAt: now, title: "hidden", hidden: 1 });
  addSession(db, { id: "sibling", workingDirectory: sibling, createdAt: now, lastActivityAt: now, title: "sibling" });
  addSession(db, { id: "child", workingDirectory: child, createdAt: now, lastActivityAt: now, title: "child" });
  addSession(db, { id: "ancestor", workingDirectory: parent, createdAt: now, lastActivityAt: now, title: "ancestor" });
  addSession(db, { id: "old", workingDirectory: workspace, createdAt: now - 20 * 86400, lastActivityAt: now - 8 * 86400, title: "old" });
  db.close();
  const before = sha256File(dbFile);

  const res = runCli(["list", "--db", dbFile, "--workspace", workspace, "--days", "7", "--limit", "10"]);
  assertSuccess(res);
  assertEnvelope(res.json, "list");
  assert.equal(res.json.status, "ok");
  assert.equal(res.json.complete, true);
  assert.deepEqual(
    res.json.data.items.map((item: any) => item.sessionId),
    ["s-a", "s-b", "s-z"],
  );
  assert.deepEqual(res.json.data.items[0], {
    sessionId: "s-a",
    title: "tie a",
    createdAt: now - 90,
    lastActivityAt: now - 10,
    model: "model-a",
  });
  assert.equal(sha256File(dbFile), before, "list mutated the fixture DB");

  const withParents = runCli(["list", "--db", dbFile, "--workspace", workspace, "--include-parent-workspaces", "--limit", "10"]);
  assertSuccess(withParents);
  assert.ok(withParents.json.data.items.some((item: any) => item.sessionId === "ancestor"));
  assert.ok(!withParents.json.data.items.some((item: any) => item.sessionId === "child"));
});

test("list reports limit truncation and the candidate session cap as partial results", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  for (let i = 0; i < 101; i++) {
    addSession(db, {
      id: `s-${String(i).padStart(3, "0")}`,
      workingDirectory: workspace,
      createdAt: now - 1000,
      lastActivityAt: now - i,
      title: `session ${i}`,
    });
  }
  db.close();

  const res = runCli(["list", "--db", dbFile, "--workspace", workspace, "--limit", "100"]);
  assertSuccess(res);
  assert.equal(res.json.complete, false);
  assert.equal(res.json.data.items.length, 100);
  assert.ok(warningWith(res.json, "candidate-session-cap"));

  const limited = runCli(["list", "--db", dbFile, "--workspace", workspace, "--limit", "2"]);
  assertSuccess(limited);
  assert.equal(limited.json.complete, false);
  assert.equal(limited.json.data.items.length, 2);
  assert.ok(warningWith(limited.json, "result-limit"));
});

test("search treats quotes, percent, underscore, SQL-like text, and Unicode as literal case-insensitive data", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "search-hit", mainChainId: 4 });
  addMessage(db, { sessionId: "search-hit", nodeId: 1, createdAt: now - 5, role: "user", content: "prefix \"quotes\" %_ SQL-like OR 1=1 suffix 猫" });
  addMessage(db, { sessionId: "search-hit", nodeId: 2, parentNodeId: 1, createdAt: now - 4, role: "assistant", content: "CaseSensitive ALPHA body" });
  addMessage(db, { sessionId: "search-hit", nodeId: 3, parentNodeId: 2, createdAt: now - 3, role: "system", content: "\"quotes\" %_ SQL-like in a system prompt" });
  addMessage(db, { sessionId: "search-hit", nodeId: 4, parentNodeId: 3, createdAt: now - 2, role: "tool", content: "\"quotes\" %_ SQL-like in a tool result" });
  addVisibleSession(db, workspace, { id: "search-decoy", title: "decoy \"quotes\" xxy SQL-like", lastActivityAt: now - 1 });
  db.close();

  const query = "\"quotes\" %_ SQL-like";
  const res = runCli(["search", "--db", dbFile, "--workspace", workspace, "--query", query, "--limit", "10"]);
  assertSuccess(res);
  assertEnvelope(res.json, "search");
  assert.equal(res.json.complete, true);
  assert.equal(res.json.data.items.length, 1);
  assert.equal(res.json.data.items[0].sessionId, "search-hit");
  assert.equal(res.json.data.items[0].nodeId, 1);
  assert.equal(res.json.data.items[0].role, "user");
  assert.ok(res.json.data.items[0].snippet.includes("%_"));
  assert.ok(!res.stderr.includes(query), "diagnostics echo the query");
  assert.ok(!JSON.stringify(res.json.data).includes("system prompt"));
  assert.ok(!JSON.stringify(res.json.data).includes("tool result"));

  const unicode = runCli(["search", "--db", dbFile, "--workspace", workspace, "--query", "猫"]);
  assertSuccess(unicode);
  assert.equal(unicode.json.data.items.length, 1);
  assert.ok(unicode.json.data.items[0].snippet.includes("猫"));

  const caseInsensitive = runCli(["search", "--db", dbFile, "--workspace", workspace, "--query", "alpha"]);
  assertSuccess(caseInsensitive);
  assert.equal(caseInsensitive.json.data.items.length, 1);
  assert.equal(caseInsensitive.json.data.items[0].role, "assistant");
});

test("search reads only text content blocks and does not treat thinking or tool payloads as body evidence", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "content-blocks" });
  addMessage(db, {
    sessionId: "content-blocks",
    nodeId: 1,
    createdAt: now - 1,
    role: "assistant",
    content: [
      { type: "text", text: "visible needle" },
      { type: "thinking", text: `thinking ${SECRET}` },
      { type: "tool_result", text: `tool payload ${SECRET}` },
    ],
  });
  db.close();

  const hit = runCli(["search", "--db", dbFile, "--workspace", workspace, "--query", "needle"]);
  assertSuccess(hit);
  assert.equal(hit.json.data.items.length, 1);
  assert.ok(hit.json.data.items[0].snippet.includes("visible needle"));
  assert.ok(!hit.stdout.includes("thinking"));
  assert.ok(!hit.stdout.includes("tool payload"));

  const secretSearch = runCli(["search", "--db", dbFile, "--workspace", workspace, "--query", SECRET]);
  assertSuccess(secretSearch);
  assert.deepEqual(secretSearch.json.data.items, []);
});

test("search finds title matches without a node identity and truncates by limit as a partial result", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  for (let i = 0; i < 3; i++) {
    addVisibleSession(db, workspace, {
      id: `title-${i}`,
      title: `Needle Title ${i}`,
      lastActivityAt: now - i,
    });
  }
  db.close();

  const res = runCli(["search", "--db", dbFile, "--workspace", workspace, "--query", "needle title", "--limit", "2"]);
  assertSuccess(res);
  assert.equal(res.json.complete, false);
  assert.equal(res.json.data.items.length, 2);
  assert.ok(warningWith(res.json, "result-limit"));
  assert.equal("nodeId" in res.json.data.items[0], false);
  assert.ok(res.json.data.items[0].snippet.toLowerCase().includes("needle title"));
});

test("get follows the real main chain in root-to-head order, omits branch duplicates, and redacts message snippets", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "chain", mainChainId: 4 });
  addMessage(db, { sessionId: "chain", nodeId: 0, createdAt: now - 10, role: "system", content: "system prompt must not be output" });
  addMessage(db, { sessionId: "chain", nodeId: 1, parentNodeId: 0, createdAt: now - 9, role: "user", content: `first user message token=${SECRET}` });
  addMessage(db, { sessionId: "chain", nodeId: 2, parentNodeId: 1, createdAt: now - 8, role: "assistant", content: "assistant answer" });
  addMessage(db, { sessionId: "chain", nodeId: 3, parentNodeId: 1, createdAt: now - 7, role: "user", content: "assistant answer duplicate branch" });
  addMessage(db, { sessionId: "chain", nodeId: 4, parentNodeId: 2, createdAt: now - 6, role: "user", content: "final user message" });
  db.close();

  const res = runCli(["get", "--db", dbFile, "--workspace", workspace, "--session-id", "chain"]);
  assertSuccess(res);
  assertEnvelope(res.json, "get");
  assert.equal(res.json.complete, true);
  assert.deepEqual(res.json.data.items.map((item: any) => item.id), [0, 1, 2, 4]);
  assert.deepEqual(res.json.data.items.map((item: any) => item.role), ["system", "user", "assistant", "user"]);
  assert.equal(res.json.data.items[0].sanitizedSnippet, "");
  assert.equal(res.json.data.items[1].timestamp, now - 9);
  assert.ok(res.json.data.items[1].sanitizedSnippet.includes("first user message"));
  assert.ok(!res.stdout.includes(SECRET));
  assert.ok(!res.stdout.includes("system prompt must not be output"));
  assert.ok(!res.stdout.includes("duplicate branch"));
});

test("explicit session ids cannot cross hidden, scope, parent, descendant, or time-window boundaries", () => {
  const root = tmpdir();
  const { workspace, parent, sibling, child } = makeWorkspace(root);
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  for (const [id, dir, hidden, last] of [
    ["hidden", workspace, 1, now],
    ["sibling", sibling, 0, now],
    ["ancestor", parent, 0, now],
    ["child", child, 0, now],
    ["old", workspace, 0, now - 8 * 86400],
  ] as const) {
    addSession(db, { id, workingDirectory: dir, createdAt: now - 100, lastActivityAt: last, hidden, mainChainId: 1 });
    addMessage(db, { sessionId: id, nodeId: 1, createdAt: now - 1, role: "user", content: `visible-${id}` });
  }
  db.close();

  for (const id of ["hidden", "sibling", "ancestor", "child", "old", "missing-or-unproven"]) {
    for (const command of ["get", "events", "subagents"] as const) {
      const res = runCli([command, "--db", dbFile, "--workspace", workspace, "--session-id", id]);
      assertSuccess(res);
      assert.equal(res.json.status, "ok");
      assert.equal(res.json.complete, true);
      assert.deepEqual(res.json.data.items, []);
      assert.equal(res.json.data.visible, false);
    }
  }

  const parentAllowed = runCli(["get", "--db", dbFile, "--workspace", workspace, "--include-parent-workspaces", "--session-id", "ancestor"]);
  assertSuccess(parentAllowed);
  assert.equal(parentAllowed.json.data.visible, true);
  assert.equal(parentAllowed.json.data.items.length, 1);
  const childStillExcluded = runCli(["get", "--db", dbFile, "--workspace", workspace, "--include-parent-workspaces", "--session-id", "child"]);
  assertSuccess(childStillExcluded);
  assert.equal(childStillExcluded.json.data.visible, false);
});

test("query commands consume workspace_dirs and malformed workspace data fails closed with warnings", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  const sibling = path.join(root, "sibling");
  fs.mkdirSync(workspace, { recursive: true });
  fs.mkdirSync(sibling, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  const rows = [
    ["empty-array", "[]"],
    ["exact-array", JSON.stringify([workspace])],
    ["empty-string", ""],
    ["invalid-json", "not json"],
    ["mixed-outside", JSON.stringify([workspace, sibling])],
  ] as const;
  rows.forEach(([id, workspaceDirs], index) => {
    addSession(db, {
      id,
      workingDirectory: workspace,
      workspaceDirs,
      createdAt: now - 100,
      lastActivityAt: now - index,
      title: id,
    });
  });
  db.close();

  const list = runCli(["list", "--db", dbFile, "--workspace", workspace, "--limit", "10"]);
  assertSuccess(list);
  assert.equal(list.json.complete, false);
  assert.deepEqual(
    list.json.data.items.map((item: any) => item.sessionId),
    ["empty-array", "exact-array"],
  );
  assert.ok(warningWith(list.json, "ambiguous-workspace"));

  for (const id of ["empty-string", "invalid-json"]) {
    const res = runCli(["get", "--db", dbFile, "--workspace", workspace, "--session-id", id]);
    assertSuccess(res);
    assert.equal(res.json.data.visible, false);
    assert.equal(res.json.complete, false);
    assert.ok(warningWith(res.json, "ambiguous-workspace"));
  }

  const mixed = runCli(["get", "--db", dbFile, "--workspace", workspace, "--session-id", "mixed-outside"]);
  assertSuccess(mixed);
  assert.equal(mixed.json.data.visible, false);
  assert.equal(mixed.json.complete, true);
});

test("get reports missing heads, cross-session node references, null heads, and cycles without inventing a transcript", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "missing-head", mainChainId: 99 });
  addVisibleSession(db, workspace, { id: "other", mainChainId: 99 });
  addMessage(db, { sessionId: "other", nodeId: 99, createdAt: now - 1, role: "user", content: "other session node" });
  addVisibleSession(db, workspace, { id: "null-head", mainChainId: null });
  addVisibleSession(db, workspace, { id: "cycle", mainChainId: 1 });
  addMessage(db, { sessionId: "cycle", nodeId: 1, parentNodeId: 2, createdAt: now - 2, role: "user", content: "cycle one" });
  addMessage(db, { sessionId: "cycle", nodeId: 2, parentNodeId: 1, createdAt: now - 1, role: "assistant", content: "cycle two" });
  db.close();

  const missing = runCli(["get", "--db", dbFile, "--workspace", workspace, "--session-id", "missing-head"]);
  assertSuccess(missing);
  assert.equal(missing.json.complete, false);
  assert.ok(warningWith(missing.json, "main-chain-missing"));
  assert.ok(!missing.stdout.includes("other session node"));

  const nullHead = runCli(["get", "--db", dbFile, "--workspace", workspace, "--session-id", "null-head"]);
  assertSuccess(nullHead);
  assert.equal(nullHead.json.complete, false);
  assert.ok(warningWith(nullHead.json, "main-head-unknown"));

  const cycle = runCli(["get", "--db", dbFile, "--workspace", workspace, "--session-id", "cycle"]);
  assertSuccess(cycle);
  assert.equal(cycle.json.complete, false);
  assert.ok(warningWith(cycle.json, "main-chain-cycle"));
});

test("message decoding skips invalid JSON, unknown roles, and huge rows with warnings while preserving valid partial evidence", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  const huge = `huge-${"x".repeat(270 * 1024)}`;
  addVisibleSession(db, workspace, { id: "corrupt", mainChainId: 5 });
  addMessage(db, { sessionId: "corrupt", nodeId: 1, createdAt: now - 5, role: "user", content: "valid before" });
  addMessage(db, { sessionId: "corrupt", nodeId: 2, parentNodeId: 1, createdAt: now - 4, role: "user", chatMessage: "not json" });
  addMessage(db, { sessionId: "corrupt", nodeId: 3, parentNodeId: 2, createdAt: now - 3, role: "user", chatMessage: JSON.stringify({ role: "mystery", content: "unknown role body" }) });
  addMessage(db, { sessionId: "corrupt", nodeId: 4, parentNodeId: 3, createdAt: now - 2, role: "user", content: huge });
  addMessage(db, { sessionId: "corrupt", nodeId: 5, parentNodeId: 4, createdAt: now - 1, role: "assistant", content: "valid after" });
  db.close();

  const res = runCli(["get", "--db", dbFile, "--workspace", workspace, "--session-id", "corrupt"]);
  assertSuccess(res);
  assert.equal(res.json.complete, false);
  assert.deepEqual(res.json.data.items.map((item: any) => item.id), [1, 5]);
  assert.ok(warningWith(res.json, "invalid-json"));
  assert.ok(warningWith(res.json, "unknown-role"));
  assert.ok(warningWith(res.json, "row-input-cap"));
  assert.ok(!res.stdout.includes(huge.slice(0, 100)));
  assert.ok(!res.stdout.includes("unknown role body"));
});

test("events returns only whitelisted tool evidence and never raw arguments, output, secrets, or absolute paths", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "events", mainChainId: 10 });
  addMessage(db, { sessionId: "events", nodeId: 10, createdAt: now - 20, role: "assistant", content: "tool use" });
  addMessage(db, { sessionId: "events", nodeId: 11, createdAt: now - 19, role: "assistant", content: "second tool use" });
  addMessage(db, { sessionId: "events", nodeId: 12, createdAt: now - 8 * 86400, role: "assistant", content: "old tool use" });
  const initial = JSON.stringify({
    toolCallId: "call-1",
    kind: "read",
    title: `read secret ${SECRET}`,
    rawInput: { file_path: path.join(workspace, "inside.txt"), password: SECRET },
    locations: [{ path: path.join(workspace, "inside.txt") }],
    _meta: { "cognition.ai/inferenceToolName": "read" },
  });
  const update = JSON.stringify({
    toolCallId: "call-1",
    status: "completed",
    content: [{ type: "text", content: { type: "text", text: `secret output ${SECRET}` } }],
  });
  addToolCall(db, {
    sessionId: "events",
    toolCallId: "call-1",
    toolCallJson: initial,
    toolCallUpdateJson: update,
    sourceNodeIds: "[10]",
  });
  addToolCall(db, {
    sessionId: "events",
    toolCallId: "call-2",
    toolCallJson: "not json",
    toolCallUpdateJson: JSON.stringify({ toolCallId: "call-2", status: "failed" }),
    sourceNodeIds: "[11]",
  });
  addToolCall(db, {
    sessionId: "events",
    toolCallId: "call-3",
    toolCallJson: JSON.stringify({ toolCallId: "call-3", status: "completed" }),
    sourceNodeIds: "not json",
  });
  addToolCall(db, {
    sessionId: "events",
    toolCallId: "call-4",
    toolCallJson: JSON.stringify({ toolCallId: "call-4", status: "completed" }),
    sourceNodeIds: "[12]",
  });
  db.close();

  const res = runCli(["events", "--db", dbFile, "--workspace", workspace, "--session-id", "events"]);
  assertSuccess(res);
  assertEnvelope(res.json, "events");
  assert.equal(res.json.data.evidence, "tool_call_state");
  assert.equal(res.json.complete, false);
  assert.equal(res.json.data.items.length, 2);
  assert.deepEqual(res.json.data.items[0], {
    callId: "call-1",
    toolName: "read",
    timestamp: now - 20,
    state: "completed",
  });
  assert.deepEqual(res.json.data.items[1], {
    callId: "call-2",
    toolName: "unknown",
    timestamp: now - 19,
    state: "failed",
  });
  assert.ok(!res.json.data.items.some((item: any) => item.callId === "call-3"));
  assert.ok(!res.json.data.items.some((item: any) => item.callId === "call-4"));
  assert.ok(warningWith(res.json, "invalid-json"));
  assert.ok(warningWith(res.json, "event-time-unproven"));
  assert.ok(!res.stdout.includes(SECRET));
  assert.ok(!res.stdout.includes("rawInput"));
  assert.ok(!res.stdout.includes("secret output"));
  assert.ok(!res.stdout.includes(root), "event output leaks an absolute path");
});

test("subagents reads head fields, correlates profile only through measured run_subagent agent metadata, and otherwise reports unknown", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "subs", mainChainId: 2 });
  addMessage(db, {
    sessionId: "subs",
    nodeId: 1,
    createdAt: now - 5,
    role: "assistant",
    content: "spawning",
    toolCalls: [{
      id: "run-call-1",
      name: "run_subagent",
      index: 0,
      kind: "function",
      arguments: { profile: "pstack:poteto-agent", task: `task ${SECRET}`, title: "fixture" },
    }],
  });
  addMessage(db, {
    sessionId: "subs",
    nodeId: 2,
    parentNodeId: 1,
    createdAt: now - 4,
    role: "tool",
    content: "run accepted",
    toolCallId: "run-call-1",
    extensions: { "subagent/agent_id": "agent-correlated" },
  });
  addSubagentHead(db, { sessionId: "subs", agentId: "agent-correlated", chainNodeId: 2, updatedAt: now - 3 });
  addSubagentHead(db, { sessionId: "subs", agentId: "agent-unknown", chainNodeId: 99, updatedAt: now - 2 });
  db.close();

  const res = runCli(["subagents", "--db", dbFile, "--workspace", workspace, "--session-id", "subs"]);
  assertSuccess(res);
  assertEnvelope(res.json, "subagents");
  assert.equal(res.json.data.evidence, "subagent_heads");
  assert.equal(res.json.data.items.length, 2);
  const correlated = res.json.data.items.find((item: any) => item.agentId === "agent-correlated");
  const unknown = res.json.data.items.find((item: any) => item.agentId === "agent-unknown");
  assert.equal(correlated.chainNodeId, 2);
  assert.equal(correlated.updatedAt, now - 3);
  assert.equal(correlated.profile, "pstack:poteto-agent");
  assert.equal(correlated.model, "unknown");
  assert.equal(unknown.profile, "unknown");
  assert.equal(unknown.model, "unknown");
  assert.notEqual(correlated.profile, correlated.agentId);
  assert.ok(!res.stdout.includes(SECRET));
});

test("events caps source-node correlation lookups and reports excess IDs", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "events-cap", mainChainId: 10 });
  addMessage(db, { sessionId: "events-cap", nodeId: 10, createdAt: now - 20, role: "assistant", content: "late timestamp" });
  addMessage(db, { sessionId: "events-cap", nodeId: 11, createdAt: now - 19, role: "assistant", content: "later timestamp" });
  addToolCall(db, {
    sessionId: "events-cap",
    toolCallId: "call-capped",
    toolCallJson: JSON.stringify({ toolCallId: "call-capped", status: "completed" }),
    sourceNodeIds: JSON.stringify([100, 101, 102, 103, 104, 105, 106, 107, 10, 11]),
  });
  db.close();

  const res = runCli(["events", "--db", dbFile, "--workspace", workspace, "--session-id", "events-cap"]);
  assertSuccess(res);
  assert.equal(res.json.complete, false);
  assert.deepEqual(res.json.data.items, []);
  assert.ok(warningWith(res.json, "source-node-cap:2"));
  assert.ok(warningWith(res.json, "event-time-unproven"));
});

test("subagents correlates object and JSON-string function arguments", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "subs-args", mainChainId: 10 });
  const variants = [
    ["run-object", "agent-object", { name: "run_subagent", arguments: { profile: "pstack:poteto-agent", model: "model-a" } }],
    ["run-fn-object", "agent-fn-object", { function: { name: "run_subagent", arguments: { profile: "pstack-inherit", model: "model-b" } } }],
    ["run-fn-string", "agent-fn-string", { function: { name: "run_subagent", arguments: JSON.stringify({ profile: "pstack-inherit-ro", model: "model-c" }) } }],
    ["run-string", "agent-string", { name: "run_subagent", arguments: JSON.stringify({ profile: "subagent_explore", model: "model-d" }) }],
  ] as const;
  variants.forEach(([callId, agentId, call]: any, index) => {
    addMessage(db, {
      sessionId: "subs-args",
      nodeId: 10 + index * 2,
      createdAt: now - 10 + index,
      role: "assistant",
      content: "spawn",
      toolCalls: [{ id: callId, ...call }],
    });
    addMessage(db, {
      sessionId: "subs-args",
      nodeId: 11 + index * 2,
      parentNodeId: 10 + index * 2,
      createdAt: now - 9 + index,
      role: "tool",
      content: "accepted",
      toolCallId: callId,
      extensions: { "subagent/agent_id": agentId },
    });
    addSubagentHead(db, { sessionId: "subs-args", agentId, chainNodeId: 11 + index * 2, updatedAt: now - index });
  });
  db.close();

  const res = runCli(["subagents", "--db", dbFile, "--workspace", workspace, "--session-id", "subs-args"]);
  assertSuccess(res);
  const byId = new Map(res.json.data.items.map((item: any) => [item.agentId, item]));
  assert.equal(byId.get("agent-object").profile, "pstack:poteto-agent");
  assert.equal(byId.get("agent-object").model, "unknown");
  assert.equal(byId.get("agent-fn-object").profile, "pstack-inherit");
  assert.equal(byId.get("agent-fn-object").model, "unknown");
  assert.equal(byId.get("agent-fn-string").profile, "pstack-inherit-ro");
  assert.equal(byId.get("agent-fn-string").model, "unknown");
  assert.equal(byId.get("agent-string").profile, "subagent_explore");
  assert.equal(byId.get("agent-string").model, "unknown");
});

test("events reports row-input-cap when an oversized payload is suppressed", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "events-large", mainChainId: 10 });
  addMessage(db, { sessionId: "events-large", nodeId: 10, createdAt: now - 20, role: "assistant", content: "tool use" });
  addToolCall(db, {
    sessionId: "events-large",
    toolCallId: "call-large",
    toolCallJson: JSON.stringify({ toolCallId: "call-large" }),
    toolCallUpdateJson: JSON.stringify({ toolCallId: "call-large", status: "completed", content: `x${"y".repeat(270 * 1024)}` }),
    sourceNodeIds: "[10]",
  });
  db.close();

  const res = runCli(["events", "--db", dbFile, "--workspace", workspace, "--session-id", "events-large"]);
  assertSuccess(res);
  assert.equal(res.json.complete, false);
  assert.equal(res.json.data.items.length, 1);
  assert.equal(res.json.data.items[0].state, "unknown");
  assert.ok(warningWith(res.json, "row-input-cap"));
});

test("subagents correlates spawns older than the output time window when head activity is current", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "subs-old-spawn", mainChainId: 3 });
  addMessage(db, {
    sessionId: "subs-old-spawn",
    nodeId: 1,
    createdAt: now - 2 * 86400,
    role: "assistant",
    content: "spawning",
    toolCalls: [{ id: "old-run", name: "run_subagent", arguments: { profile: "pstack:poteto-agent", model: "model-old" } }],
  });
  addMessage(db, {
    sessionId: "subs-old-spawn",
    nodeId: 2,
    parentNodeId: 1,
    createdAt: now - 2 * 86400 + 1,
    role: "tool",
    content: "accepted",
    toolCallId: "old-run",
    extensions: { "subagent/agent_id": "agent-old-spawn" },
  });
  addSubagentHead(db, { sessionId: "subs-old-spawn", agentId: "agent-old-spawn", chainNodeId: 2, updatedAt: now - 60 });
  db.close();

  const res = runCli(["subagents", "--db", dbFile, "--workspace", workspace, "--session-id", "subs-old-spawn", "--days", "1"]);
  assertSuccess(res);
  assert.equal(res.json.data.items.length, 1);
  assert.equal(res.json.data.items[0].profile, "pstack:poteto-agent");
  assert.equal(res.json.data.items[0].model, "unknown");
});

test("get marks chains truncated by the time window as partial", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "windowed-chain", mainChainId: 2, lastActivityAt: now - 10 });
  addMessage(db, { sessionId: "windowed-chain", nodeId: 1, createdAt: now - 2 * 86400, role: "user", content: "old decision" });
  addMessage(db, { sessionId: "windowed-chain", nodeId: 2, parentNodeId: 1, createdAt: now - 20, role: "assistant", content: "recent reply" });
  db.close();

  const res = runCli(["get", "--db", dbFile, "--workspace", workspace, "--session-id", "windowed-chain", "--days", "1"]);
  assertSuccess(res);
  assert.equal(res.json.complete, false);
  assert.deepEqual(res.json.data.items.map((item: any) => item.id), [2]);
  assert.ok(warningWith(res.json, "chain-window-truncated"));
});

test("missing optional tables produce empty unknown evidence rather than a database error", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  createFixtureDatabase(dbFile, { variant: "required-only", rows: false });
  const db = new DatabaseSync(dbFile);
  addVisibleSession(db, workspace, { id: "required-only" });
  db.close();

  for (const command of ["get", "events", "subagents"] as const) {
    const res = runCli([command, "--db", dbFile, "--workspace", workspace, "--session-id", "required-only"]);
    assertSuccess(res);
    assert.equal(res.json.status, "ok");
    assert.equal(res.json.complete, false);
    assert.deepEqual(res.json.data.items, []);
    assert.equal(res.json.data.evidence, "unsupported");
  }
});

test("events treats a tool_call_state schema without source evidence as unavailable instead of throwing", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  createFixtureDatabase(dbFile, { variant: "required-only", rows: false });
  const db = new DatabaseSync(dbFile);
  db.exec(`CREATE TABLE tool_call_state (
    session_id TEXT NOT NULL,
    tool_call_id TEXT NOT NULL,
    tool_call_json TEXT,
    tool_call_update_json TEXT,
    PRIMARY KEY (session_id, tool_call_id)
  )`);
  addVisibleSession(db, workspace, { id: "partial-tool-schema" });
  db.close();

  const res = runCli(["events", "--db", dbFile, "--workspace", workspace, "--session-id", "partial-tool-schema"]);
  assertSuccess(res);
  assert.equal(res.json.status, "ok");
  assert.equal(res.json.capabilities.toolCallState, "unavailable");
  assert.equal(res.json.complete, false);
  assert.equal(res.json.data.evidence, "unsupported");
  assert.deepEqual(res.json.data.items, []);
});

test("message queries fail closed when EXPLAIN QUERY PLAN cannot use an index for the session constraint", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = new DatabaseSync(dbFile);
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
    workspace_dirs TEXT,
    hidden INTEGER NOT NULL DEFAULT 0,
    metadata TEXT
  )`);
  db.exec(`CREATE TABLE message_nodes (
    row_id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    node_id INTEGER NOT NULL,
    parent_node_id INTEGER,
    chat_message TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    metadata TEXT
  )`);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "unindexed", mainChainId: 1 });
  addMessage(db, { sessionId: "unindexed", nodeId: 1, createdAt: now - 1, role: "user", content: "unindexed body" });
  db.close();

  const res = runCli(["search", "--db", dbFile, "--workspace", workspace, "--query", "unindexed"]);
  assertSuccess(res);
  assert.equal(res.json.complete, false);
  assert.deepEqual(res.json.data.items, []);
  assert.ok(warningWith(res.json, "query-plan-unbounded:message_nodes"));
});

test("search output stays within the 64 KiB envelope cap and every output string stays within 512 characters", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "cap-session" });
  for (let i = 0; i < 105; i++) {
    addMessage(db, {
      sessionId: "cap-session",
      nodeId: i + 1,
      createdAt: now - 1,
      role: "user",
      content: `capterm ${i} ${"猫".repeat(700)}`,
    });
  }
  db.close();

  const res = runCli(["search", "--db", dbFile, "--workspace", workspace, "--query", "capterm", "--limit", "100"]);
  assertSuccess(res);
  assert.equal(res.json.complete, false);
  assert.ok(warningWith(res.json, "result-limit"));
  assert.ok(warningWith(res.json, "output-json-cap"));
  assert.ok(Buffer.byteLength(res.stdout, "utf8") <= 64 * 1024);
  assert.ok(res.json.data.items.length < 100);
  for (const value of collectStrings(res.json)) {
    assert.ok([...value].length <= 512, `string over cap: ${value.slice(0, 80)}`);
  }
});

test("redaction covers credential key-values, known tokens, environment assignments, auth headers, and workspace path boundaries", () => {
  const root = tmpdir();
  const workspace = path.join(root, "work space");
  fs.mkdirSync(workspace, { recursive: true });
  const outside = path.join(root, "outside.txt");
  const inside = path.join(workspace, "inside.txt");
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  const secretText = [
    `Authorization: Bearer ${GITHUB_TOKEN}`,
    `api_key=${OPENAI_TOKEN}`,
    `password=${SECRET}`,
    `aws=${AWS_KEY}`,
    `MIXED_ENV=abcdef`,
    `{"token":"${JSON_TOKEN}","password":"${JSON_PASSWORD}"}`,
    `open ${inside} then ${outside}`,
  ].join("\n");
  addVisibleSession(db, workspace, { id: "redact", title: secretText, mainChainId: 1 });
  addMessage(db, { sessionId: "redact", nodeId: 1, createdAt: now - 1, role: "user", content: secretText });
  db.close();

  for (const args of [
    ["list", "--db", dbFile, "--workspace", workspace],
    ["search", "--db", dbFile, "--workspace", workspace, "--query", "Authorization"],
    ["get", "--db", dbFile, "--workspace", workspace, "--session-id", "redact"],
  ]) {
    const res = runCli(args);
    assertSuccess(res);
    for (const secret of [SECRET, GITHUB_TOKEN, OPENAI_TOKEN, AWS_KEY, JSON_TOKEN, JSON_PASSWORD, "abcdef"]) {
      assert.ok(!res.stdout.includes(secret), `${args[0]} leaked ${secret}`);
      assert.ok(!res.stderr.includes(secret), `${args[0]} stderr leaked ${secret}`);
    }
    assert.ok(!res.stdout.includes(root), `${args[0]} leaked an absolute fixture path`);
    assert.ok(!res.stdout.includes(outside), `${args[0]} leaked an outside path`);
  }

  const list = runCli(["list", "--db", dbFile, "--workspace", workspace]);
  assertSuccess(list);
  assert.ok(list.stdout.includes("inside.txt"));
  assert.ok(list.stdout.includes("[redacted-"));
});

test("get applies the item limit and search reports the per-session node inspection cap", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  const db = createQueryFixtureDatabase(dbFile);
  const now = nowSeconds();
  addVisibleSession(db, workspace, { id: "long-chain", mainChainId: 8 });
  for (let i = 0; i <= 8; i++) {
    addMessage(db, {
      sessionId: "long-chain",
      nodeId: i,
      parentNodeId: i === 0 ? null : i - 1,
      createdAt: now - 10 + i,
      role: i % 2 === 0 ? "user" : "assistant",
      content: `chain message ${i}`,
    });
  }
  addVisibleSession(db, workspace, { id: "many-nodes" });
  db.exec("BEGIN");
  try {
    for (let i = 1; i <= 2001; i++) {
      addMessage(db, {
        sessionId: "many-nodes",
        nodeId: i,
        createdAt: now - 1,
        role: "user",
        content: i === 2001 ? "needle beyond cap" : `filler ${i}`,
      });
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  db.close();

  const limited = runCli(["get", "--db", dbFile, "--workspace", workspace, "--session-id", "long-chain", "--limit", "5"]);
  assertSuccess(limited);
  assert.equal(limited.json.complete, false);
  assert.equal(limited.json.data.items.length, 5);
  assert.deepEqual(limited.json.data.items.map((item: any) => item.id), [0, 1, 2, 3, 4]);
  assert.ok(warningWith(limited.json, "result-limit"));

  const capped = runCli(["search", "--db", dbFile, "--workspace", workspace, "--query", "needle beyond cap"]);
  assertSuccess(capped);
  assert.equal(capped.json.complete, false);
  assert.deepEqual(capped.json.data.items, []);
  assert.ok(warningWith(capped.json, "node-inspection-cap"));
});

test("empty databases return empty successful evidence rather than a missing or error status", () => {
  const root = tmpdir();
  const workspace = path.join(root, "workspace");
  fs.mkdirSync(workspace, { recursive: true });
  const dbFile = path.join(root, "sessions.db");
  createFixtureDatabase(dbFile, { rows: false });

  const list = runCli(["list", "--db", dbFile, "--workspace", workspace]);
  assertSuccess(list);
  assert.equal(list.json.status, "ok");
  assert.equal(list.json.complete, true);
  assert.deepEqual(list.json.data.items, []);

  const search = runCli(["search", "--db", dbFile, "--workspace", workspace, "--query", "nothing"]);
  assertSuccess(search);
  assert.equal(search.json.status, "ok");
  assert.equal(search.json.complete, true);
  assert.deepEqual(search.json.data.items, []);

  const missing = runCli(["list", "--db", path.join(root, "missing.db"), "--workspace", workspace]);
  assert.equal(missing.status, 3);
  assert.equal(missing.json.status, "missing");
  assert.notEqual(missing.json.status, list.json.status);
});

test("invalid query command arguments return exit 2 and never echo the query text", () => {
  const secretQuery = `query-${SECRET}`;
  for (const args of [
    ["list", "--days", "0"],
    ["list", "--days", "31"],
    ["list", "--days", "1.5"],
    ["list", "--limit", "0"],
    ["list", "--limit", "101"],
    ["list", "--workspace", ""],
    ["search", "--query"],
    ["search", "--query", ""],
    ["get", "--session-id"],
    ["events", "--session-id", ""],
    ["subagents", "--session-id", ""],
  ]) {
    const res = runCli(args);
    assert.equal(res.status, 2, JSON.stringify(args));
    assert.equal(res.json.status, "invalid");
    assert.equal(res.json.data.reason, "invalid-arguments");
  }
  const missingDb = runCli(["search", "--db", path.join(secretQuery, "missing.db"), "--workspace", process.cwd(), "--query", secretQuery]);
  assert.ok(!missingDb.stdout.includes(secretQuery));
  assert.ok(!missingDb.stderr.includes(secretQuery));
});
