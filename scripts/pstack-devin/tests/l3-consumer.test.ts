import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  evidenceSection,
  prepareScratchDir,
  redactPathText,
  scratchBases,
} from "../src/l3-consumer.js";
import { tmpdir } from "./helpers.js";

test("redactPathText replaces child paths before their parents", () => {
  const root = tmpdir();
  const scratch = path.join(root, "scratch");
  const input = `install ran in ${scratch} under ${root}`;
  const out = redactPathText(input, [
    { token: "<worktree>", path: root },
    { token: "<scratch>", path: scratch },
  ]);
  assert.equal(out, "install ran in <scratch> under <worktree>");
});

test("redactPathText covers Windows slash spellings", { skip: process.platform !== "win32" }, () => {
  const root = tmpdir();
  const scratch = path.join(root, "scratch");
  const windows = path.resolve(scratch);
  const forward = windows.split("\\").join("/");
  const escaped = windows.split("\\").join("\\\\");
  const out = redactPathText(`${windows}\n${forward}\n${escaped}`, [
    { token: "<scratch>", path: scratch },
  ]);
  assert.equal(out, "<scratch>\n<scratch>\n<scratch>");
});

test("evidenceSection redacts output and does not print local absolute paths", () => {
  const root = tmpdir();
  const scratch = path.join(root, "scratch");
  const pkg = path.join(root, "package");
  const apm = path.join(root, "apm.exe");
  const section = evidenceSection({
    scratch,
    source: "path",
    exitCode: 0,
    deployed: [".agents/skills/setup-pstack-devin/SKILL.md"],
    vendored: 10,
    lockfile: true,
    output: `resolved ${pkg}\ninstalled in ${scratch}\napm ${apm}`,
  }, [
    { token: "<scratch>", path: scratch },
    { token: "<package>", path: pkg },
    { token: "<mise-apm>", path: apm },
  ]);
  for (const raw of [scratch, pkg, apm]) {
    assert.equal(section.includes(raw), false, raw);
  }
  assert.match(section, /`<mise-apm>`/);
  assert.match(section, /in scratch `<scratch>`/);
  assert.match(section, /resolved <package>/);
  assert.match(section, /installed in <scratch>/);
});

test("scratchBases prefers a short drive-root base only on Windows", () => {
  const root = tmpdir();
  const bases = scratchBases(root);
  if (process.platform === "win32") {
    assert.equal(bases.length, 2);
    assert.equal(path.parse(bases[0]).root, path.parse(root).root);
    assert.equal(path.basename(bases[0]), "pstack-tmp");
  } else {
    assert.deepEqual(bases, [os.tmpdir()]);
  }
});

test("redactPathText covers paths hard-wrapped across lines", () => {
  const pkg = path.join(tmpdir(), "package");
  const split = Math.floor(pkg.length / 2);
  const crlf = String.fromCharCode(13, 10);
  const wrapped = pkg.slice(0, split) + crlf + pkg.slice(split);
  const out = redactPathText(wrapped, [{ token: "<package>", path: pkg }]);
  assert.equal(out, "<package>");
});

test("prepareScratchDir accepts empty directories and rejects occupied ones", () => {
  const root = tmpdir();
  const fresh = path.join(root, "fresh");
  prepareScratchDir(fresh);
  assert.equal(fs.statSync(fresh).isDirectory(), true);
  prepareScratchDir(fresh);
  fs.writeFileSync(path.join(fresh, "apm.yml"), "name: existing" + String.fromCharCode(10));
  assert.throws(() => prepareScratchDir(fresh), /absent or empty/);
});
