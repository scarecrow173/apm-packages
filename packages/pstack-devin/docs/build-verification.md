# Build verification log — generated `devin-plugin/` (issues `#213`/`#214`)

## Host-qualified control lane fallback overlay (2026-12-09)

This change updates the control-cli/control-ui adapter contract and vocabulary so UI and interactive terminal verification prefer usable Orca host lanes, fall back to Devin/native or existing WSL lanes, and otherwise report unsupported or unverified. It also refreshes the runtime matrix and local probe evidence. The upstream pin did not move. The regenerated tree remains 644 files at upstream tree `345e9e6a7408d5ef3c5467b141ca678be1854231`.

Validation passed:

- `pnpm --dir scripts/pstack-devin run build`: PASS, 644 files, upstream tree `345e9e6a7408d5ef3c5467b141ca678be1854231`.
- `PSTACK_DEVIN_CHECK_PRECOMMIT=1 pnpm --dir scripts/pstack-devin run verify`: PASS. Pre-commit-mode `check-generated` PASS with the same 644 files and tree; safety scan 0 findings; compat audit 641 files, 841 findings, 0 unknowns; link check 0 broken and 0 unresolved; role registry 0 unknown and 0 dead; L3 and marketplace checks passed; 237/237 tests passed.
- Real host-qualified probes passed for the Orca embedded browser, Orca terminal, and existing WSL tmux fallback. Evidence and boundaries are recorded in `docs/local-control-ui-verification.md` and `docs/local-control-cli-verification.md`; these passes are not pure Devin browser or native Windows PTY evidence.

## Eager upstream blob prefetch (2026-12-09)

Issue `#292` changes maintainer build tooling only. It does not change
`overlay/`, `upstream.yml`, `apm.yml`, or the generated file set. The build
previously read a blobless partial clone through `cat-file --batch`; each
missing blob could start another lazy fetch. On Windows this produced nested
`git fetch` processes and intermittent stuck builds.

`prefetchBlobs` now fetches the unique blob IDs in the scanned upstream
inventory in batches before `catFileBlobs` reads them. The regression test
uses a 105-file filtered fixture clone and proves every blob is readable with
lazy fetch disabled. Validation for this change:

- `pnpm --dir scripts/pstack-devin exec tsx --test tests/build.test.ts tests/git.test.ts`: 11/11 tests passed.
- `pnpm --dir scripts/pstack-devin run build`: PASS, 644 files, upstream tree `345e9e6a7408d5ef3c5467b141ca678be1854231`, using the direct upstream fetch path.
- `pnpm --dir scripts/pstack-devin run verify`: PASS. `check-generated` PASS with the same 644 files and tree; safety scan 0 findings; compat audit 0 unknowns; role registry 0 unknown and 0 dead; L3 and marketplace checks passed; 237/237 tests passed.

## Final integration documentation (2026-12-09)

Issue `#283` changes maintainer/user documentation and one package-structure contract test only. It does not change `overlay/`, `upstream.yml`, `apm.yml`, or the generated file set. A build was still rerun as the final regeneration gate. The tree remains 644 files at upstream tree `345e9e6a7408d5ef3c5467b141ca678be1854231`: 629 upstream files, 14 overlay additions, and generated `provenance.json`. The upstream pin did not move.

Validation passed:

- `pnpm --dir scripts/pstack-devin run build`: 644 files, upstream tree `345e9e6a7408d5ef3c5467b141ca678be1854231`.
- `pnpm --dir scripts/pstack-devin run check-generated`: PASS, same 644 files and tree.
- `pnpm --dir scripts/pstack-devin run verify`: PASS. `check-generated` PASS; safety scan 644 files, 0 findings; compat audit 0 unknowns; link check 0 broken and 0 unresolved; role registry 0 unknown and 0 dead; L3 pack match; marketplace checks clean; 230/230 tests passed.
- `pnpm --dir scripts/pstack-devin run lint:md`: 47 files, 0 issues.
- `.devin/skills/verify-pstack-devin/scripts/doctor.mjs`: exit 0; the verification-skill feature map needed no update because `#283` added no maintainer-facing package script.

Before `#292`, direct upstream fetches were unreliable in this Windows environment. The `#283` final build/check used Git's per-command `url.<cache>.insteadOf` rewrite to the already pinned local object cache at the same upstream commit. The generated output was then verified by `check-generated`; no generated file was hand-edited. The eager prefetch section above supersedes that transport workaround for current builds.

## Local history adapter overlay (2026-12-08)

Issues `#282` and its review hardening add the Devin session-history adapter contract and correct history evidence boundaries. The regenerated tree has 644 files at upstream tree `345e9e6a7408d5ef3c5467b141ca678be1854231`: 629 upstream files, 14 overlay additions, and generated `provenance.json`. The upstream pin did not move.

Validation after rebasing onto the merged `#281` head passed: `build` and `check-generated` reported the same 644 files and tree; safety scan 644 files, 0 findings; compat audit 641 files, 819 findings, 0 unknowns; link check 0 broken and 0 unresolved; role registry 0 unknown and 0 dead; L3 pack match; 228/228 tests passed; `lint:md` reported 0 issues. Review hardening then added regression coverage for chain-window truncation and removed unproven subagent model evidence; the final focused query suite passed 25/25 before regeneration.

## Local history query overlay (2026-12-08)

Issue `#281` adds the query and redaction overlay modules and refreshes the local sessions entrypoint, database helper, tests, and schema evidence. Review hardening added regression coverage for source-node caps, subagent argument forms, oversized event payloads, and old spawn correlation. The regenerated tree has 643 files at upstream tree `345e9e6a7408d5ef3c5467b141ca678be1854231`: 629 upstream files, 13 overlay additions, and generated `provenance.json`. The upstream pin did not move.

Direct upstream fetches again stalled in this Windows environment. Validation reused the exact pinned commit object store already fetched locally, populated missing content-addressed blobs from the byte-pinned `apm_modules` copy, redirected the upstream URL to a temporary empty local remote only for the fetch step, and used a temporary git template whose `objects/info/alternates` pointed at that object store. The produced tree hash and file count were checked by `check-generated`. No pin, upstream configuration, or generated file was hand-edited.

Validation from the worktree root passed:

- `pnpm --dir scripts/pstack-devin run build`: 643 files, upstream tree `345e9e6a7408d5ef3c5467b141ca678be1854231`.
- `pnpm --dir scripts/pstack-devin run verify`: pass. `check-generated` reported the same 643 files and tree; safety scan 643 files, 0 findings; compat audit 640 files, 805 findings, 0 unknowns; link check 0 broken and 0 unresolved; role registry 0 unknown and 0 dead; L3 pack match; marketplace checks clean; 226/226 tests passed.
- `pnpm --dir scripts/pstack-devin run lint:md`: 45 files, 0 issues.

The generated query commands were smoke-run once against the real Windows Devin database through the CLI. Recorded evidence is limited to exit codes, fixed warning names, counts, envelope sizes, and stderr emptiness. All five commands exited 0 with empty stderr and sanitized envelopes. `list` returned one visible in-scope session; `search`, `get`, and `subagents` returned bounded partial evidence; `events` returned no events because the inspected rows lacked proven in-window time evidence. No title, snippet, identifier, row content, secret, or absolute path was copied.

## Local sessions probe overlay (2026-12-08)

Issue `#280` adds two overlay scripts for the read-only local sessions probe
and refreshes `docs/harness/devin.md`. The regenerated tree has 638 files at
upstream tree `345e9e6a7408d5ef3c5467b141ca678be1854231`: 629 upstream files,
8 overlay additions, and generated `provenance.json`. The upstream pin did not
move.

Direct upstream fetches stalled in this Windows environment, so validation used
a temporary sparse mirror of the exact pinned commit. A per-process
`url.insteadOf` rewrite served that mirror, and a temporary git template added
`objects/info/alternates` so fresh `fetch.git` directories could read the
already fetched SHA-addressed objects without lazy network backfill. No pin,
upstream configuration, or generated file was hand-edited.

Validation from the worktree root passed:

- `pnpm --dir scripts/pstack-devin run build`: 638 files, upstream tree
  `345e9e6a7408d5ef3c5467b141ca678be1854231`.
- `pnpm --dir scripts/pstack-devin run check-generated`: pass, same file count
  and tree.
- `pnpm --dir scripts/pstack-devin run verify`: pass. Safety scan 638 files,
  0 findings; compat audit 635 files, 732 findings, 0 unknowns; link check 0
  broken and 0 unresolved; role registry 0 unknown and 0 dead; L3 pack match;
  marketplace checks clean; 195/195 tests passed.
- `pnpm --dir scripts/pstack-devin run lint:md`: 39 files, 0 issues.

The final generated probe was run once against the real Windows Devin database.
It returned `status: "ok"`, `complete: true`, all four capabilities available,
and integer-second evidence for the four supported timestamp columns. The run
copied no row content or absolute paths. The live database used WAL with existing
`-wal` and `-shm` state. As documented in `local-history-schema.md`, SQLite can
update existing shared-memory coordination bytes for a read-only WAL reader;
the probe refuses inactive WAL state rather than creating missing sidecars.

## Local subagent contract (2026-12-08)

Issue `#277` added the overlay addition `docs/harness/devin/subagents.md`
and linked it from `docs/harness/devin.md`. The contract covers exact
`run_subagent`/`read_subagent` fields, explicit profiles, foreground versus
background collection, same-task resume, isolated parallel writes, and
failure handling. The upstream pin stayed
`ecaecf2a4bcdf75d2e0ebfcd3a20dcdbcb2320a8`; the upstream tree stayed
`345e9e6a7408d5ef3c5467b141ca678be1854231`.

After rebasing onto the merged `#280` local-sessions base, the regenerated
tree has 639 files: 629 upstream files, 9 overlay additions, and generated
`provenance.json`. Validation used the local bare object cache as a
transport-only Git rewrite because repeated filtered fetches were slow and
flaky. Pre-commit-mode `verify` passed on the integrated working tree:
`check-generated` passed with 639 files, safety scan reported 0 findings,
compat audit scanned 636 files with 774 findings and 0 unknowns, role
registry reported 0 unknown and 0 dead, L3 passed, and 197/197 tests
passed. Live local probes are recorded in
`docs/local-subagent-verification.md`.

## Devin Local control-cli adapter (2026-12-08, issue `#278`)

The overlay added `docs/harness/devin/control-cli.md` and updated the
harness adapter index. After rebasing onto the merged `#280`/`#277` base,
the build regenerated 640 files at upstream tree
`345e9e6a7408d5ef3c5467b141ca678be1854231`: 629 upstream files, 10 overlay
additions, and generated `provenance.json`. The two allowlisted overwrite
payloads remain unchanged. Pre-commit-mode `verify` passed on the integrated
working tree: `check-generated` passed with 640 files, safety scan reported
0 findings, compat audit scanned 637 files with 782 findings and 0 unknowns,
L3 passed, and 199/199 tests passed. Live probe limits are recorded in
`docs/local-control-cli-verification.md`.

## Devin Local control-ui adapter (2026-12-08, issue `#279`)

The overlay added `docs/harness/devin/control-ui.md` and updated the
harness adapter index. After rebasing onto the merged `#280`/`#277`/`#278`
base, the build regenerated 641 files at upstream tree
`345e9e6a7408d5ef3c5467b141ca678be1854231`: 629 upstream files, 11 overlay
additions, and generated `provenance.json`. Pre-commit-mode `verify` passed
on the integrated working tree: `check-generated` passed with 641 files,
safety scan reported 0 findings, compat audit scanned 638 files with 805
findings and 0 unknowns, L3 passed, and 202/202 tests passed. Live probe
limits are recorded in `docs/local-control-ui-verification.md`.

## Lean 4 statechart update (2026-12-08)

`apply:update ecaecf2a4bcdf75d2e0ebfcd3a20dcdbcb2320a8` updated upstream
pstack from `0.15.46` to `0.15.51`. The update report was a simple update
after adapter review classified two non-API shapes: generated Lean fixture
module names are prose identifiers, and Mermaid `class` lines are diagram
syntax rather than a pstack role. `check-generated` matched all 636 files
at upstream tree `345e9e6a7408d5ef3c5467b141ca678be1854231` — 629 upstream
files, 6 overlay additions, and the generated `provenance.json`. The two
allowlisted overwrites remain `agents/poteto-agent.md` and
`skills/setup-pstack/SKILL.md`; neither overwrite payload changed.

The apply pipeline's full `verify` passed: 178/178 tests, safety scan 0
findings, compat audit 633 files with 731 findings and 0 unknowns, link
check 0 broken and 0 unresolved, role registry 0 unknown and 0 dead, and
L3 distribution pack match. Upstream adds the `no-prose` and `reframe`
skills and extends `statechart` with Lean 4 proof audit/chart output.
Manual Devin CLI re-verification remains required and was not run.

## Windows statechart update (2026-12-01)

`apply:update 0b46ec399d55f2829e88822998f53b84944837d3` updated upstream
pstack from `0.15.43` to `0.15.46`. The build used a local Git mirror
fetched from `cursor/plugins` at both exact commits. `check-generated`
matched all 546 files at upstream tree `981f85d5c2c31bfdf2171b83ec518958e1584d8e`.
All 176 package tests passed; the compatibility audit found no unknowns,
the link check found no broken or unresolved links, and the pack check matched.

The update report flagged one overwrite: `skills/setup-pstack/SKILL.md`.
The Devin delegation entry stays in place. The adapter now uses the new
Gemini Neon panel defaults and budget rules; no user model settings were rewritten.

On native Windows, PowerShell invoked the installed plugin's `statechart.ts`
with Node 24.22.1, Java 11 and TLC 1.7.4 (`JAVA` and `TLA2TOOLS` set).
The `Counter` model exited 0; `FirstRule` exited 1 and named the violations.
Both `report.md` and `chart.mmd` matched the shipped corpus, and neither
`tlc.out` contained raw TLC message markers. Use a **new** `--out` path:
renaming over an existing empty directory still fails with `EPERM` on Windows.
This tests the installed CLI entry point, not a paid Devin prompt or
first-run Java/TLC provisioning.

## Historical build (0.15.43)

Reproduction contract: every command in the historical log was run on the recorded date and
platform from the repository root on branch `feat/pstack-team-kit-deps`
(the earlier `#214` log ran against worktree `.worktrees/pstack-devin-214`
at pin `bf0c7cd80abdbf7fe47b634978a7d1b4071f71a7`). Re-run blocks verbatim
from the repository root to reproduce; divergence means the generated tree
is stale and must be rebuilt. (`#213` recorded the same blocks against
`.worktrees/pstack-devin-213`; the tree shape then was 549 files with no
exercised overwrite.)

Note on this run: GitHub rate-limited anonymous `git fetch` (HTTP 429), so
the upstream objects were reconstructed from the GitHub REST API into a
local bare mirror — every commit/tree/blob object sha-verified byte-exact —
and served to the build over `git://localhost` via a per-process
`url.insteadOf` override. The produced tree sha is identical to what a
direct GitHub fetch yields; the pin and object integrity checks are
unchanged.

## 1. Environment

- date: 2026-11-19
- platform: windows, git-bash (`core.fileMode=false` — executable bits are
  carried by the git index via `git update-index --chmod=+x`, not by the
  filesystem)
- package manager: pnpm via `mise exec --`

## 2. Build

```bash
mise exec -- pnpm --dir scripts/pstack-devin run build
```

Output (verbatim; the absolute path prefix is machine-specific):

```text
$ tsx src/cli.ts build
built G:\repositry\apm-packages\packages\pstack-devin\devin-plugin: 544 files, upstream tree 9f63e68efd0e0de310d8164d7d43b00c549a839f
```

Both `overlay.yml` `allow_overwrite` entries are now exercised —
`agents/poteto-agent.md` (the Devin-native profile, `#214`) and
`skills/setup-pstack/SKILL.md` (the Devin delegation entry, `#215`) — so
the earlier "entry unused" warning no longer appears.

## 3. Provenance

`devin-plugin/provenance.json` summary (schema
`pstack-devin/provenance@1`, written by `scripts/pstack-devin build`):

| Field | Value |
| --- | --- |
| `upstream.repo` / `upstream.path` | `cursor/plugins` / `harness/pstack/claude-code` |
| `upstream.commit` | `b4a4f6151b8e77f8d71045f09f553a733cf0ed37` |
| `upstream.tree_sha` | `9f63e68efd0e0de310d8164d7d43b00c549a839f` |
| `upstream.version` | `0.15.43` |
| `upstream.file_count` | 537 |
| `executables` | 5 paths (see §6) |
| `overlay.additions` | `.devin-plugin/plugin.json`, `AGENTS.md`, `docs/harness/devin.md`, `skills/setup-pstack-devin/` (3 files) |
| `overlay.overwrites` | `agents/poteto-agent.md`, `skills/setup-pstack/SKILL.md` |

The provenance record carries no timestamps: identical inputs produce an
identical file, so it is itself part of the byte-stability contract.

Note: the `additions[].sha256` values are hashes of the overlay SOURCE
bytes as read from the worktree. An earlier provenance recorded the CRLF
hash of `.devin-plugin/plugin.json` (the overlay file then had CRLF on
disk); `.gitattributes` `eol=lf` normalization means the LF hash is the
steady state, and the current record matches the committed blob bytes.

## 4. Committed tree size

```bash
find packages/pstack-devin/devin-plugin -type f | wc -l
# -> 544
```

544 = 537 upstream files + 6 overlay additions (`.devin-plugin/plugin.json`,
`AGENTS.md`, `docs/harness/devin.md`, plus the three
`skills/setup-pstack-devin/` files) + 1 generated `provenance.json`.
The two overwrites replace upstream paths, so they do not change the count.

## 5. Determinism — `check-generated` is the second build

```bash
mise exec -- pnpm --dir scripts/pstack-devin run check-generated
```

Output (verbatim, pre-commit mode — see below):

```text
$ tsx src/cli.ts check
check-generated PASS: 544 files, upstream tree 9f63e68efd0e0de310d8164d7d43b00c549a839f
```

`check` performs a full rebuild into `packages/pstack-devin/build/check-out`
— that internal rebuild **is** the second build of the double-build
determinism proof. It then compares the fresh tree against the committed
`devin-plugin/` by path-set equality plus per-file sha256 (see
`scripts/pstack-devin/src/check.ts` `diffTrees`). PASS means the committed
tree is byte-identical to a clean rebuild: output is a pure function of the
pin (`upstream.yml`), the overlay inputs (`overlay/` + `overlay.yml`), and
the builder. The temp rebuild is deleted on every path, so no second copy
remains in the worktree.

Beyond the byte compare, `check` also stages the generated tree, restores
exec bits in the index, and requires `git diff --cached --exit-code` to be
clean — so PASS additionally proves the committed output is in sync with
what the pipeline produces. Because that gate compares the staged tree
against HEAD, `check-generated` only passes once the rebuilt tree has been
committed; run it after committing regenerated output. The one exception
is the apply-update pipeline itself, which runs `check` in pre-commit
mode (`check --pre-commit` / `PSTACK_DEVIN_CHECK_PRECOMMIT=1`): the
regenerated tree legitimately differs from HEAD until the run's single
atomic commit lands, so the vs-HEAD gate is skipped while the byte
compare and exec-bit gate still apply.

## 6. Executable bits

`core.fileMode=false` on Windows, so modes live in the index:

```bash
git ls-files -s -- packages/pstack-devin/devin-plugin | grep '^100755'
```

```text
100755 99807d577c3b006cfe6ee9e149cf2914bfd4afd6 0  packages/pstack-devin/devin-plugin/skills/poteto-mode/scripts/watch-pr/watch-pr
100755 47e08919d7b08c32923a7bdaaa70b17ca708f5f6 0  packages/pstack-devin/devin-plugin/skills/poteto-mode/scripts/worktree-audit.sh
100755 052e53b7e1090579eaec1d3d59f7a1cd2f2e452a 0  packages/pstack-devin/devin-plugin/skills/show-me-your-work/scripts/log.sh
100755 7d3aeb8c219bf20aea4cbc321892fca9cbd582f1 0  packages/pstack-devin/devin-plugin/skills/statechart/scripts/statechart
100755 b6634ad7ac998851cbce400bf5a52b37ee96ea80 0  packages/pstack-devin/devin-plugin/skills/statechart/scripts/test/java.ts
```

(The stage field `0` and the path are TAB-separated in real output; the tab
is rendered as spaces above.)

Five `100755` index entries, exactly matching `provenance.executables`
(`check-plan.mjs` lost its upstream exec bit since the previous pin).
`check` enforces this set equality and fails on any drift.

## 7. Compatibility audit (`#214`)

```bash
mise exec -- pnpm --dir scripts/pstack-devin run audit:compat
```

Output (summary line, verbatim):

```text
compat audit: 541 files scanned, 505 findings, 0 unknowns
```

541 = the 537 upstream files plus the generated `docs/harness/devin.md`
and the three `skills/setup-pstack-devin/` files (the scanner skips only
`.devin-plugin/`, `AGENTS.md`, and `provenance.json`). Every finding
resolves to a vocabulary row and zero unknowns means no unclassified
harness-API-shaped text exists in the tree — including the adapter doc's
own Devin-side tool names, which are lowercase and intentionally never
flagged. Per-class counts and the mapping rationale live in
`docs/devin-adapter-decisions.md`.

## 8. Acceptance mapping (issue `#213`)

| Acceptance criterion | Evidence |
| --- | --- |
| Snapshot + overlay + provenance in one pipeline | `build` produces all three in one run (§2); tests in `scripts/pstack-devin/tests/` |
| Allowlist enforcement + fixture tamper detection | `overlay.test.ts`, `check.test.ts` — `pnpm --dir scripts/pstack-devin test` |
| All 537 upstream files + assets present | `provenance.upstream.file_count: 537` (§3); committed tree 544 files (§4) |
| Previous artifact survives a failed build | atomic swap in `src/build.ts` (`keepPrev`), exercised by `build.test.ts` |
| Byte-stability | `check-generated` internal rebuild + sha256 compare PASS (§5) |
| `build` / `check-generated` entries with `git diff --exit-code` gate | `scripts/pstack-devin/package.json` scripts; cached-diff gate in `src/check.ts` (§5) |

## 9. Regeneration

```bash
mise exec -- pnpm --dir scripts/pstack-devin run build            # regenerate devin-plugin/
mise exec -- pnpm --dir scripts/pstack-devin run check-generated  # verify committed tree == fresh rebuild
mise exec -- pnpm --dir scripts/pstack-devin run audit:compat     # classify every harness-API reference
```

Never edit `devin-plugin/` by hand. Overlay changes go in
`packages/pstack-devin/overlay/` (additions) and `overlay.yml`
(overwrite allowlist), then rebuild and commit the regenerated tree.
