# L3 distribution verification — evidence log (issue `#216`)

Reproduction contract: every recorded command below was run on the
recorded date and platform. Re-run blocks verbatim to reproduce;
divergence means APM behavior drifted and
`scripts/pstack-devin/src/l3-dist.ts` (`EXPECTED_PACK_MANIFESTS`,
`COMPILE_NA_PHRASE`) plus this log must be re-verified together — never
blanket-passed.

## 1. Environment

- date: 2026-11-17
- platform: windows, git-bash
- worktree: `.worktrees/pstack-devin-216` (branch `feat/pstack-devin-issue-216`)
- apm: `Agent Package Manager (APM) CLI version 0.33.0`
  (`"github:microsoft/apm" = "0.33.0"` in `mise.toml`)
- redaction tokens: `<worktree>` is the absolute worktree root; `<package>`
  is the absolute `packages/pstack-devin` root inside it

## 2. `apm pack --dry-run` — observed behavior

```bash
cd packages/pstack-devin
mise exec -- apm pack --dry-run
```

Output (apm's hard line-wraps rejoined and paths redacted — apm emits real
CRLF breaks mid-path at ~80 columns even when piped; the absolute prefix
is worktree-specific):

```text
[i] Would write plugin manifest to <package>\.github\plugin\plugin.json
[i] Would write plugin manifest to <package>\.claude-plugin\plugin.json
```

Byte-level line breaks as apm emits them (`cat -A`; paths redacted):

```text
[i] Would write plugin manifest to ^M$
<package>\.gi^M$
thub\plugin\plugin.json^M$
[i] Would write plugin manifest to ^M$
<package>\.cl^M$
aude-plugin\plugin.json^M$
```

- exit: `0`
- observed manifest set: `.github/plugin/plugin.json`,
  `.claude-plugin/plugin.json` — both under the **package root**
  (gitignored `apm pack` side-effects, per `.gitignore`)
- interpretation: the manifest's `targets:` block makes `apm pack` emit
  ecosystem plugin manifests for the `.apm/` skill. `devin-plugin/` is a
  generated, git-tracked build output that `apm pack` does not consume —
  the two product trees stay separate, which `l3-dist.ts` also asserts
  structurally.

`tsx src/l3-dist.ts` fails as `pack: drift` when the observed set differs.

## 3. `apm compile --validate` — recorded N/A

```bash
cd packages/pstack-devin
mise exec -- apm compile --validate
```

Output (verbatim):

```text
[x] No instruction files found in .apm/ directory
[i]  To add instructions, create files like:
[i]    .apm/instructions/coding-standards.instructions.md
[i]    .apm/agents/backend-engineer.agent.md
```

- exit: `1`
- interpretation: `compile --validate` counts instruction/agent
  primitives only. This package ships a skill
  (`.apm/skills/setup-pstack-devin/`), so the documented result is N/A —
  the same outcome the repo's other skills-only packages get
  (`packages/pstack-devin/AGENTS.md` "Validation").

Post-install variant (recorded 2026-11-17, first `apply:update` run):
once `apm install` has created `apm_modules/`, apm 0.33.0 treats the
directory as a valid APM context and the same command exits `0`:

```text
[*] Validating APM context...
[*] All primitives validated successfully!
[i] Validated 0 primitives:
[i]   * 0 chatmodes
[i]   * 0 instructions
[i]   * 0 contexts
```

Zero primitives of every instruction-shaped kind is the same N/A, not a
pass of real instruction content. `l3-dist.ts` passes on either shape —
non-zero exit plus the `No instruction files found` phrase, or exit 0
with `Validated 0 primitives` and `0 instructions`; any other result is
`compile: unexpected` and means APM or the package's primitive set
changed.

## 4. Consumer probes

Manual, never part of `verify:l3`/`verify` — the probe spawns the real
`apm` binary and writes a scratch consumer (and reaches the network for
the `--ref` git form):

```bash
# path: source — installs the working tree into a scratch consumer
mise exec -- pnpm --dir scripts/pstack-devin run probe:consumer

# git: source — network; installs `packages/pstack-devin` at a ref
mise exec -- tsx scripts/pstack-devin/src/l3-consumer.ts --ref <40-hex sha>
```

The scratch consumer lives outside the repository, so `mise exec` cannot
resolve repo tools there; the script resolves the pinned binary once via
`mise which apm` and invokes it directly (same pattern as
`verification-apm-0.33.0.md`).

Windows caveat (`#212`): the vendored
`apm_modules/_local/<name>/devin-plugin/...` paths can exceed `MAX_PATH`
on consumers without long-path support. The probe therefore prefers a short
scratch root on the repository drive. A consumer project nested under a long
path can still hit the same platform limit; that limit is environmental, not a
package defect.

Each run appends a dated section below.

## Consumer probe — 2026-11-17 (path source)

- platform: win32
- apm: `<mise-apm>` (resolved via `mise which apm`)
- source: `path:` dependency on the working tree
- command: `apm install` in scratch `<scratch>`
- exit: 0
- lockfile written: yes
- vendored under `apm_modules/`: 580 files
- deployed primitives (outside `apm_modules/`):

```text
.agents/skills/setup-pstack-devin/SKILL.md
.agents/skills/setup-pstack-devin/scripts/roles.json
.agents/skills/setup-pstack-devin/scripts/setup.mjs
```

Output (redacted tail):

```text
[>] Installing dependencies from apm.yml...
[>] Resolving
<package>...
[i] Targets: codex  (source: apm.yml)
  [+]
<package>
(local)
  |-- 1 skill(s) integrated -> .agents/skills/
[i] Added apm_modules/ to .gitignore
  [i] Skipped inactive experimental resolver for target 'copilot-cowork' during
lockfile reconciliation.
  [i] Skipped inactive experimental resolver for target 'copilot-app' during
lockfile reconciliation.
[*] Installed 1 APM dependency in 1.6s.
```

## Consumer probe — 2026-12-09 (path source, exit 1)

- platform: win32
- apm: `<mise-apm>` (resolved via `mise which apm`)
- source: `path:` dependency on the working tree
- command: `apm install` in scratch `<scratch>`
- exit: 1
- lockfile written: no
- vendored under `apm_modules/`: 0 files
- deployed primitives (outside `apm_modules/`):

```text
(none)
```

Output (redacted tail):

```text
[>] Installing dependencies from apm.yml...
[>] Resolving
<worktree>/packages/pstack-devin...
[i] Targets: codex  (source: apm.yml)
  [x] 1 package failed:
    +-
<worktree>/packages/pstack-devin --
Failed to download dependency _local/pstack-devin: [WinError 206]
ファイル名または拡張子が長すぎます。:
'<scratch>\\apm_modules
\\.apm-resolution-staging\\06cac29aadfa\\replacements\\15cc399c9f37744b\\apm_mo
dules\\cursor\\plugins\\harness\\pstack\\claude-code\\skills\\create-verificati
on-skill\\references\\feature-map-example'
[x] Installation failed with 1 error(s) in 0.2s. No install transaction changes
were committed.
```

## Consumer probe — 2026-12-09 (path source, exit 0)

- platform: win32
- apm: `<mise-apm>` (resolved via `mise which apm`)
- source: `path:` dependency on the working tree
- command: `apm install` in scratch `<scratch>`
- exit: 0
- lockfile written: yes
- vendored under `apm_modules/`: 1346 files
- deployed primitives (outside `apm_modules/`):

```text
.agents/skills/control-cli/SKILL.md
.agents/skills/control-ui/SKILL.md
.agents/skills/deslop/SKILL.md
.agents/skills/setup-pstack-devin/SKILL.md
.agents/skills/setup-pstack-devin/scripts/roles.json
.agents/skills/setup-pstack-devin/scripts/setup.mjs
```

Output (redacted tail):

```text
[>] Installing dependencies from apm.yml...
[>] Resolving <package>...
[>] Resolving plugins-control-ui...
[>] Resolving plugins-deslop...
[>] Resolving plugins-control-cli...
[i] Targets: codex  (source: apm.yml)
  [+] <package> (local)
  [+]
github.com/cursor/plugins/cursor-team-kit/skills/control-cli#ecaecf2a4bcdf75d2e
0ebfcd3a20dcdbcb2320a8 #ecaecf2a4bcdf75d2e0ebfcd3a20dcdbcb2320a8 @ecaecf2a
  [+]
github.com/cursor/plugins/cursor-team-kit/skills/control-ui#ecaecf2a4bcdf75d2e0
ebfcd3a20dcdbcb2320a8 #ecaecf2a4bcdf75d2e0ebfcd3a20dcdbcb2320a8 @ecaecf2a
  [+]
github.com/cursor/plugins/cursor-team-kit/skills/deslop#ecaecf2a4bcdf75d2e0ebfc
d3a20dcdbcb2320a8 #ecaecf2a4bcdf75d2e0ebfcd3a20dcdbcb2320a8 @ecaecf2a
  |-- 1 skill(s) integrated -> .agents/skills/
  |-- Skill integrated -> .agents/skills/
  |-- Skill integrated -> .agents/skills/
  |-- Skill integrated -> .agents/skills/
[i] Added apm_modules/ to .gitignore
  [i] Skipped inactive experimental resolver for target 'copilot-cowork' during
lockfile reconciliation.
  [i] Skipped inactive experimental resolver for target 'copilot-app' during
lockfile reconciliation.
[*] Installed 4 APM dependencies in 2.3s.
```

## Consumer probe — 2026-12-09 (git source, exit 0)

- platform: win32
- apm: `<mise-apm>` (resolved via `mise which apm`)
- source: `git:` <https://github.com/scarecrow173/apm-packages.git> (network)
- command: `apm install` in scratch `<scratch>`
- exit: 0
- lockfile written: yes
- vendored under `apm_modules/`: 696 files
- deployed primitives (outside `apm_modules/`):

```text
.agents/skills/control-cli/SKILL.md
.agents/skills/control-ui/SKILL.md
.agents/skills/deslop/SKILL.md
.agents/skills/setup-pstack-devin/SKILL.md
.agents/skills/setup-pstack-devin/scripts/roles.json
.agents/skills/setup-pstack-devin/scripts/setup.mjs
```

Output (redacted tail):

```text
[>] Installing dependencies from apm.yml...
[>] Resolving apm-packages-pstack-devin...
[>] Resolving plugins-deslop...
[>] Resolving plugins-control-ui...
[>] Resolving plugins-control-cli...
[i] Targets: codex  (source: apm.yml)
  [+]
github.com/scarecrow173/apm-packages/packages/pstack-devin#7e381755e07e41107e78
ed6194ba338ea2df876c #7e381755e07e41107e78ed6194ba338ea2df876c @7e381755
  [+]
github.com/cursor/plugins/cursor-team-kit/skills/control-cli#ecaecf2a4bcdf75d2e
0ebfcd3a20dcdbcb2320a8 #ecaecf2a4bcdf75d2e0ebfcd3a20dcdbcb2320a8 @ecaecf2a
  [+]
github.com/cursor/plugins/cursor-team-kit/skills/control-ui#ecaecf2a4bcdf75d2e0
ebfcd3a20dcdbcb2320a8 #ecaecf2a4bcdf75d2e0ebfcd3a20dcdbcb2320a8 @ecaecf2a
  [+]
github.com/cursor/plugins/cursor-team-kit/skills/deslop#ecaecf2a4bcdf75d2e0ebfc
d3a20dcdbcb2320a8 #ecaecf2a4bcdf75d2e0ebfcd3a20dcdbcb2320a8 @ecaecf2a
  |-- 1 skill(s) integrated -> .agents/skills/
  |-- Skill integrated -> .agents/skills/
  |-- Skill integrated -> .agents/skills/
  |-- Skill integrated -> .agents/skills/
[i] Added apm_modules/ to .gitignore
  [i] Skipped inactive experimental resolver for target 'copilot-cowork' during
lockfile reconciliation.
  [i] Skipped inactive experimental resolver for target 'copilot-app' during
lockfile reconciliation.
[*] Installed 4 APM dependencies in 1.3s.
```
