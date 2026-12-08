# Local control-ui verification — issue `#279`

Maintainer-facing evidence for the Devin Local control-ui adapter contract. The verdict for real UI verification in this environment is **blocked/unverified**, not PASS.

## Environment

- Probe date: 2026-12-08 UTC.
- OS: Microsoft Windows `10.0.26300.9974`.
- Devin CLI: `devin 3000.16.16 (37875ab7ce1e)`.
- Node: `v24.22.1`.
- Worktree: `.worktrees/pstack-279` on branch `feature/issue-279-control-ui-adapter`.
- Session context: Devin Local parent session with one delegate subagent. No Cloud session or `testing_agent` lane was used.

## Live probes

| Probe | Evidence | Result |
| --- | --- | --- |
| Parent tool exposure | The parent-supplied environment observation for this run reported no `browser_tab` tool. It reported `computer-use` only as a GUI-control skill, plus shell and file tools. | `browser_tab` unavailable in the parent by parent-reported inventory. This is environment evidence, not a UI PASS. |
| Subagent tool exposure | This delegate's exposed tool namespace contained shell, file, search, MCP, and subagent tools. It contained no `browser_tab` tool and no browser-control namespace. MCP server inventory returned only `mise` and `serena`. | `browser_tab` unavailable in the subagent. No parent/subagent difference was observed, but neither side had a positive control. |
| Desktop installation | `%LOCALAPPDATA%\Programs\Devin\Devin.exe` exists. | Devin Desktop is installed, but this CLI delegate still had no `browser_tab` lane. Installation presence is not tool availability. |
| Browser-control documentation | `https://docs.devin.ai/desktop/browser` was fetched. It says Devin Desktop 3.15 or later can let Local sessions drive Browser tabs, subject to the `BrowserTab(*)` permission rule. It describes capabilities such as listing tabs, navigation, accessibility inspection, screenshots, input, JavaScript, dialogs, and closing agent-opened tabs. | Documentation context only. It does not expose a live schema in this session, so the adapter does not hard-code schema action names. |
| Repo browser harness search | `grep -RIn --exclude-dir=.git --exclude-dir=apm_modules --exclude-dir=.agents --exclude-dir=.claude --exclude-dir=node_modules --include='package.json' --include='pnpm-lock.yaml' --include='package-lock.json' --include='yarn.lock' -E 'playwright\|cypress\|puppeteer\|selenium\|electron' .` produced no matches. A file search for Playwright, Cypress, Puppeteer, and browser harness names produced no matches. The only e2e names were `scripts/doc-driven-dev/tests/e2e/...`, which are repository-fixture runner tests rather than browser automation. | No permissible existing repo browser automation lane exists in this worktree. |
| External `control-ui` skill file | After `mise exec -- apm install` in `packages/pstack-devin`, `packages/pstack-devin/.agents/skills/control-ui/SKILL.md` existed with sha256 `410cae25bdb1e5d2323b126abc5047b0213be7fdb0195710213fa8de8a751871`. | The APM dependency file exists for new consumer sessions. This session started before that install and this delegate has no skill invocation surface for it, so it was not live-invoked. |
| Fixture server smoke probe | `node scripts/pstack-devin/tests/fixtures/local-control-ui/serve.mjs --port 0` printed `fixture listening http://127.0.0.1:59975/`; `curl` returned `http_status=200`; the response contained `data-testid="save-button"`, `data-testid="name-input"`, `data-testid="error-message"`, and `data-testid="visual-state"`. The server was stopped. | HTTP and markup smoke evidence only. No browser drove the fixture, so this is not UI verification. |

## Blocked verification

The required real UI sequence was not run:

1. Open the fixture in a `browser_tab` tab owned by the agent.
2. Inspect the accessibility structure.
3. Activate **Save draft** and observe `Saving` then `Saved` plus the visual state change.
4. Submit an empty name and observe `Name is required`.
5. Submit a nonempty name and observe the greeting.
6. Capture visual evidence for a visual claim.
7. Check the narrow layout state.
8. Close only the agent-opened tab and stop only the fixture server.

The blocker is tool availability, not a failed assertion. `browser_tab` is absent in both observed agent contexts. No existing repo browser automation lane exists. The contract therefore marks UI verification unverified instead of treating the HTTP probe, code inspection, or fixture test as a PASS.

## Contract interpretations

- The live tool schema is authoritative when `browser_tab` exists. Documentation capability descriptions do not authorize schema action names in the adapter contract.
- Parent and subagent availability are separate facts. A parent must not inherit a subagent probe result, and a subagent must not inherit a parent probe result.
- `computer-use` is not a `browser_tab` substitute because it does not provide accessibility-tree or DOM evidence by itself.
- Existing repo browser automation means automation already installed or committed for the project. It does not permit installing Playwright, a browser driver, or a browser dependency for this issue.
- An APM-installed `control-ui` skill file is not proof that the current session can invoke the skill. Devin loads skills at session start.
- `testing_agent` remains optional and was not required here.

## Deterministic verification

These checks ran from the worktree root unless the command says otherwise:

| Command | Result |
| --- | --- |
| `mise exec -- pnpm --dir scripts/pstack-devin exec tsx --test tests/adapter-contract.test.ts` | 10 tests passed, 0 failed. |
| `mise exec -- pnpm --dir scripts/pstack-devin test` | 181 tests passed, 0 failed. |
| `mise exec -- pnpm --dir scripts/pstack-devin run build` | `built ...\packages\pstack-devin\devin-plugin: 637 files, upstream tree 345e9e6a7408d5ef3c5467b141ca678be1854231`. |
| `PSTACK_DEVIN_CHECK_PRECOMMIT=1 mise exec -- pnpm --dir scripts/pstack-devin run check-generated` | `check-generated PASS: 637 files, upstream tree 345e9e6a7408d5ef3c5467b141ca678be1854231`. Pre-commit mode was required while the regenerated tree was intentionally uncommitted. |
| `PSTACK_DEVIN_CHECK_PRECOMMIT=1 mise exec -- pnpm --dir scripts/pstack-devin run verify` | Exit 0. Nested `check-generated` passed with the same 637-file tree; safety scan reported 0 findings; L2 reported 0 unknown compat terms, 0 broken/unresolved links, and 0 unknown/dead roles; L3 passed; 181 tests passed, 0 failed. |
| `mise exec -- pnpm --dir scripts/pstack-devin run check-generated` | Exit 0 after the generated tree was present in HEAD: `check-generated PASS: 637 files, upstream tree 345e9e6a7408d5ef3c5467b141ca678be1854231`. |
| `mise exec -- pnpm --dir scripts/pstack-devin run verify` | Exit 0. Nested `check-generated` passed with the same 637-file tree; safety scan reported 0 findings; compat audit reported 0 unknowns; link check reported 0 broken and 0 unresolved; role registry reported 0 unknown and 0 dead; L3 passed; 181 tests passed, 0 failed. |
| `mise exec -- pnpm --dir scripts/pstack-devin run lint:md` | Exit 0, 40 files linted, 0 issues. |
| `mise exec -- pnpm --dir scripts/pstack-devin run verify:l2` | Compat audit: 634 files, 754 findings, 0 unknowns. Link check: 153 files, 826 refs resolved, 0 broken, 0 unresolved. Role registry: 0 unknown, 0 dead. |
| `mise exec -- pnpm --dir scripts/pstack-devin run check:safety` | 637 files scanned, 0 findings. |
| `mise exec -- pnpm --dir scripts/pstack-devin run verify:l3` | Pack match, compile expected-na, layout 0, separation 0, marketplace checks 0. |
| `mise exec -- pnpm --dir scripts/pstack-devin exec tsc --noEmit` | Exit 2 on pre-existing `src/apply-update.ts` `is_dev` type errors at lines 359 and 360. No new type error in the files changed for this issue was reported. |

Two earlier plain `verify` probes exited 255 without a diagnostic while `check-generated` was performing its temporary rebuild. One of those probes left `build/staging` plus `build/fetch.git` behind, indicating termination during the rebuild rather than a reported contract failure. A later rerun of the exact plain command passed end to end, as recorded above, so those earlier exits are retained only as transient environment evidence.

The first contract-test run before implementation failed as intended: missing `browser_tab` in `devin.md`, missing `docs/harness/devin/control-ui.md`, the old `extskill:control-ui` vocabulary note, and missing fixture server files. That run also exposed missing worktree APM assets; `mise install` and `apm install` restored those assets before the passing runs.

## Unverified items

- Exact `browser_tab` schema actions, parameters, return values, and permission errors.
- Real browser interaction with the fixture button, input, error message, visual state, and narrow layout.
- Enterprise permission denial behavior for `BrowserTab(*)`.
- macOS and Linux behavior.
- Whether a new Devin Desktop session after `apm install` exposes either `browser_tab` or the APM-installed `control-ui` skill to the agent.
