# Local control-ui verification — issue `#279`

Maintainer-facing evidence for the Devin Local control-ui adapter contract. The current verdict for real UI verification is **PASS in the host-qualified Orca embedded browser lane**. This is not a pure Devin `browser_tab` pass: `browser_tab` remains unverified in the Orca-hosted CLI session used here.

## Current Orca lane evidence — 2026-12-09

Environment:

- OS: Windows `win32 x64`.
- Devin CLI: `devin 3000.16.16 (37875ab7ce1e)`.
- Node: `v24.22.1`.
- Orca app: `1.4.295`.
- Session context: Orca-hosted Devin Local session in the repository worktree.
- Fixture: `scripts/pstack-devin/tests/fixtures/local-control-ui/serve.mjs`.

| Probe | Evidence | Result |
| --- | --- | --- |
| Orca lane discovery | `ORCA_CLI_COMMAND` pointed at the installed Orca executable. `orca status --json` returned a connected runtime with `appVersion` `1.4.295`. Initial `orca tab list --json` returned no tabs. | Orca embedded browser lane available for an agent-owned tab. |
| Fixture startup | The fixture server printed `fixture listening http://127.0.0.1:53275/`. | Local disposable fixture running. |
| Agent-owned tab | `orca tab create --url http://127.0.0.1:53275/ --json` returned a new `browserPageId`. | PASS; no pre-existing user tab was used. |
| Initial accessibility structure | `orca snapshot --page <id> --interactive` showed the fixture heading, `Save draft` button, `Name` textbox, and `Submit name` button. | PASS; targets were chosen from fresh accessibility structure. |
| Button action | `orca click --element @e4` returned settled page effects containing `Saved` and `Visual state: saved`. | PASS; real click plus fresh post-action observation. |
| Empty-input validation | `orca click --element @e7` with an empty name returned an alert containing `Name is required`. | PASS. |
| Input and submit | `orca fill --element @e6 --value OrcaProbe` showed the textbox value; a following submit click returned `Hello, OrcaProbe`. | PASS. |
| Narrow layout | `orca viewport --width 390 --height 844` was applied. Snapshot evidence contained `Narrow layout`; `orca eval` returned `innerWidth` 390, `document.body.dataset.layout` as `narrow`, and the media query as true. | PASS. |
| Visual evidence | `orca screenshot` captured the final narrow-layout state. A sanitized copy is `scripts/pstack-devin/fixtures/evidence/20261209-orca-control-lanes/control-ui-orca-final.png` in the local gitignored evidence tree. | PASS for the fixture's visual-state claim. |
| Cleanup | `orca tab close --page <id> --json` returned `closed: true`; only the agent-opened tab was closed. The fixture server was then stopped. | PASS. |

One `orca exec --command "read"` call returned `browser_error: Browser not launched` while snapshot and action commands were working. That call was not needed for the verdict and was not counted as a lane failure. A fixed `orca wait --text "Narrow layout"` immediately after the viewport change also timed out, but the following snapshot and eval did observe the narrow state; the verdict uses those direct observations, not the timed-out wait. The passing evidence came from snapshot, click, fill, viewport, eval, screenshot, and close operations.

## Contract interpretations confirmed by the Orca probe

- The Orca lane is host-qualified evidence. It proves UI verification is possible in an Orca-hosted Devin Local session; it does not prove that pure Devin CLI exposes browser control.
- `ORCA_CLI_COMMAND` is a discovery hint, not proof. The lane passed because create/snapshot/action/snapshot/close cycles succeeded.
- A fresh post-action accessibility observation is UI evidence. Static HTML, HTTP 200, and fixture startup remain non-evidence for a UI PASS.
- Orca snapshot refs are ephemeral and page-scoped. They must not be reused across navigation or tab switches.
- `orca viewport` plus a fresh snapshot is valid narrow-layout evidence when the observed state changes.
- `computer-use` remains non-substitutive for semantic accessibility or DOM evidence.

## Historical blocked probe — 2026-12-08

The original issue `#279` probe correctly produced **blocked/unverified** for the lanes it examined:

| Probe | Historical evidence | Historical result |
| --- | --- | --- |
| Parent tool exposure | The parent-reported inventory had no `browser_tab` tool. | `browser_tab` unavailable in the parent. |
| Subagent tool exposure | The delegate had no `browser_tab` or browser-control namespace. | `browser_tab` unavailable in the subagent. |
| Desktop installation | `%LOCALAPPDATA%\Programs\Devin\Devin.exe` existed. | Installation presence only; not tool availability. |
| Browser-control documentation | Devin Desktop documentation described browser tab control for Desktop-hosted Local sessions. | Documentation context only; no live schema. |
| Repo browser harness search | No existing Playwright, Cypress, Puppeteer, Selenium, Electron, or browser harness was found. | No permissible repo automation lane. |
| Fixture smoke probe | HTTP 200 and expected markup were observed. | Smoke evidence only, not UI verification. |

That probe did not run the required real UI sequence. Its blocked verdict remains valid for pure `browser_tab` and repo-automation lanes in that environment, but it is superseded for the current Orca-hosted lane by the 2026-12-09 PASS above.

## Deterministic verification

The deterministic fixture test still proves only that the fixture serves deterministic markup and does not depend on external resources. It is not browser evidence. Current full-suite results are recorded in `docs/build-verification.md` after regeneration.

## Unverified items

- Exact Devin Desktop `browser_tab` schema actions, parameters, return values, and `BrowserTab(*)` permission errors.
- Whether a Devin Desktop-hosted session exposes `browser_tab` to parent and subagent contexts.
- Pure Devin CLI browser control without Orca or another host browser surface.
- macOS and Linux behavior.
- Orca browser behavior for server-hosted pages, popup windows, downloads, print blocking, and authenticated sites. These were outside the disposable fixture claim.
