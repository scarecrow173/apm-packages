import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { load } from "js-yaml";
import test from "node:test";

const repoRoot = path.resolve(__dirname, "../../..");
const pkgRoot = path.join(repoRoot, "packages", "pstack-devin");

const upstream = load(
  fs.readFileSync(path.join(pkgRoot, "upstream.yml"), "utf8"),
) as { upstream: { repo: string; path: string; commit: string } };

const manifest = load(
  fs.readFileSync(path.join(pkgRoot, "apm.yml"), "utf8"),
) as Record<string, unknown>;

const COMMIT_RE = /^[0-9a-f]{40}$/;

test("required package files exist", () => {
  for (const rel of [
    "apm.yml",
    "upstream.yml",
    "README.md",
    "README.ja.md",
    "AGENTS.md",
    "AGENTS.ja.md",
    ".gitignore",
    ".markdownlint-cli2.jsonc",
    ".apm/skills/setup-pstack-devin/SKILL.md",
    ".apm/skills/setup-pstack-devin/scripts/setup.mjs",
    ".apm/skills/setup-pstack-devin/scripts/roles.json",
    "docs/verification-apm-0.33.0.md",
    "docs/upstream-source-decision.md",
    "apm.lock.yaml",
  ]) {
    assert.ok(fs.existsSync(path.join(pkgRoot, rel)), `missing: ${rel}`);
  }
});

test("upstream.yml pins a full 40-hex commit for cursor/plugins", () => {
  assert.equal(upstream.upstream.repo, "cursor/plugins");
  assert.equal(upstream.upstream.path, "harness/pstack/claude-code");
  assert.match(upstream.upstream.commit, COMMIT_RE);
});

test("manifest carries the upstream pin only as a copilot-scoped devDependency", () => {
  assert.equal(manifest.name, "pstack-devin");
  const deps = ((manifest.dependencies as { apm?: string[] } | undefined)
    ?.apm ?? []) as string[];
  assert.ok(
    deps.every(
      (d) =>
        !d
          .split("#")[0]
          .endsWith(`/${upstream.upstream.path}`),
    ),
    "upstream tree must not ship via `dependencies:`",
  );
  for (const d of deps) {
    assert.equal(
      d.split("#")[1],
      upstream.upstream.commit,
      `dependency ${d} must pin to the upstream commit`,
    );
  }
  const dev = (manifest.devDependencies as { apm: unknown[] }).apm;
  assert.equal(dev.length, 1);
  const dep = dev[0] as Record<string, unknown>;
  assert.equal(dep.git, "https://github.com/cursor/plugins.git");
  assert.equal(dep.path, "harness/pstack/claude-code");
  assert.equal(dep.ref, upstream.upstream.commit);
  assert.deepEqual(dep.targets, ["copilot"]);
  assert.ok(
    (manifest.targets as string[]).includes("copilot"),
    "manifest targets must include copilot for the devDep pin to resolve",
  );
});

test("migration and distribution docs use the pinned upstream plugin version", () => {
  const upstreamPlugin = JSON.parse(
    fs.readFileSync(path.join(pkgRoot, "devin-plugin", "plugin.json"), "utf8"),
  ) as { version: string };
  const distributionPlugin = JSON.parse(
    fs.readFileSync(
      path.join(pkgRoot, "devin-plugin", ".devin-plugin", "plugin.json"),
      "utf8",
    ),
  ) as { version: string };
  const upstreamVersion = `\`${upstreamPlugin.version}\``;
  const distributionVersion = `\`${distributionPlugin.version}\``;
  for (const rel of [
    "docs/migration.md",
    "docs/migration.ja.md",
    "docs/distribution-verification.md",
  ]) {
    const doc = fs.readFileSync(path.join(pkgRoot, rel), "utf8");
    const versions = new Set(
      [...doc.matchAll(/`\d+\.\d+\.\d+`/g)].map((match) => match[0]),
    );
    assert.ok(
      versions.delete(distributionVersion),
      `${rel} must identify ${distributionVersion}`,
    );
    assert.deepEqual(
      [...versions],
      [upstreamVersion],
      `${rel} must not retain a stale upstream plugin version`,
    );
    const versionRow = doc
      .split("\n")
      .find((line) => line.startsWith("| `version:` |"));
    assert.ok(versionRow, `${rel} must keep the version provenance row`);
    const cells = versionRow.split("|").map((cell) => cell.trim());
    assert.equal(cells[2], distributionVersion);
    assert.ok(
      cells[3].includes(upstreamVersion),
      `${rel} version row must name the pinned upstream plugin version`,
    );
  }
});

test("lockfile attests the same commit as upstream.yml", () => {
  const lock = load(
    fs.readFileSync(path.join(pkgRoot, "apm.lock.yaml"), "utf8"),
  ) as {
    dependencies: Array<Record<string, unknown>>;
    deployments?: unknown[];
  };
  for (const e of lock.dependencies) {
    assert.equal(
      e.resolved_commit,
      upstream.upstream.commit,
      `every lock entry must attest the upstream commit, got ${e.name}`,
    );
  }
  const devEntries = lock.dependencies.filter((e) => e.is_dev === true);
  assert.equal(devEntries.length, 1);
  const entry = devEntries[0];
  assert.equal(entry.package_type, "agent_plugin");
  assert.deepEqual(entry.target_subset, ["copilot"]);
  assert.ok(
    typeof entry.content_hash === "string" &&
      entry.content_hash.startsWith("sha256:"),
    "lockfile must attest content_hash",
  );
  // `apm install` records deployments of this package's own `.apm`
  // primitive and of the declared cursor-team-kit skill dependencies
  // into `.claude/` and `.agents/` (gitignored side-effects) — legitimate
  // local bookkeeping. What the contract forbids is a deployment of the
  // UPSTREAM tree: any path outside the local skill's and the three
  // declared deps' deployment roots means upstream content shipped as
  // installed files rather than the built devin-plugin tree.
  const deployments = (lock.deployments ?? []) as Array<{
    value?: unknown;
  }>;
  const foreign = deployments.filter(
    (d) =>
      typeof d.value !== "string" ||
      !/^\.(claude|agents)\/skills\/(setup-pstack-devin|deslop|control-cli|control-ui)(?:\/|$)/.test(
        d.value,
      ),
  );
  assert.deepEqual(
    foreign,
    [],
    "lockfile deployments must cover only the local .apm skill and the " +
      "three declared cursor-team-kit deps — the upstream tree is built, not installed",
  );
});
