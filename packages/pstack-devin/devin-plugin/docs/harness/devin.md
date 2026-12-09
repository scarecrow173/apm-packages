# pstack in Devin

pstack skills use Cursor names. In Devin, read this file once per session, then map each Cursor name in a skill with the tables below. `<pstack>` means the folder that holds `skills/` and `docs/`. If a Cursor field has no row, drop it and say so. Never pass a field or value the tool schema rejects.

When running on Devin, this file is the adapter of record. Where docs/harness/claude-code.md and this file disagree, this file wins — Devin never reads .claude paths or CLAUDE.md. (Devin still imports `~/.claude/CLAUDE.md` as a global instructions file; that import is not a pstack adapter and carries no Cursor-name mappings.)

Do not run pstack skills, spawn pstack subagents, or apply these mappings unless the user invoked a pstack skill or /pstack:<name> command.

## Tools

| Cursor | Devin |
| --- | --- |
| `Task` | `run_subagent` |
| `AskQuestion` | `ask_user_question` — parent only; Devin withholds it from subagents, so a subagent that needs an answer returns the question text to the parent instead. |
| `TodoWrite` | `todo_write` |
| `Grep`, `Glob` | `grep`, `find_file_by_name`, or `exec` with `rg` |
| `Bash`, `Shell` | `exec`. For CLI/TUI verification, follow `docs/harness/devin/control-cli.md`: use non-interactive `exec` for stdout/stderr/exit code. For interactive sessions prefer the host-qualified `orca-terminal` lane when Orca is usable, then native `exec` with `tty: true` plus `shell_id`, `write_to_process`, and `get_output` where supported, then existing `wsl-tmux` on Windows, and otherwise report the lane unsupported. |
| `Read` | `read` |
| Browser UI verification in `control-ui` | Follow `docs/harness/devin/control-ui.md`. Prefer the host-qualified `orca-browser` lane when Orca is usable, then probe `browser_tab` separately in the current parent or subagent, use existing repo browser automation only when it is already installed, and otherwise report the UI claim unsupported or unverified. |
| Run another pstack skill (`/name` or "the **name** skill") | Invoke it with the `skill` tool when it is cataloged. Otherwise `read` `<pstack>/skills/<name>/SKILL.md` and follow it. When you tell the user to type it, write `/pstack:<name>` — the `/pstack:` prefix (`pstack-prefix`) namespaces every pstack skill and `pstack:<agent>` profile on Devin. |
| MCP server lookups | MCP availability is environment-dependent on Devin. When a step needs one and none is connected, the parent performs the lookup itself or skips the step with a line — say which (alternative). |

If `run_subagent` is absent — `subagents_enabled: false` in config, or org policy sets subagents to None — pstack delegation cannot run. Say so; never emulate a subagent with a plain reply.

## Subagent fields

Cursor `Task` fields map onto `run_subagent` params or the spawned profile.

| Cursor | Devin |
| --- | --- |
| `subagent_type: generalPurpose` | `profile: "subagent_general"`. It inherits the parent model unless the profile's `model` or `agent.subagent_model` config says otherwise. |
| `subagent_type: poteto-agent`, `subagent_type: comment-sicko` | `profile: "pstack:poteto-agent"`, `profile: "pstack:comment-sicko"` |
| `readonly: true` | `profile: "subagent_explore"`. It is a hard read-only — stronger than Claude's Explore, which kept `Bash`. It has web search but no arbitrary URL fetch and no edit tools. |
| `readonly: false` | `profile: "subagent_general"` |
| `run_in_background: true` | `is_background: true` — a `run_subagent` runtime param. `is_background` is not a Devin profile frontmatter field; never write it into `agents/*.md`. |
| Task result collection | `read_subagent` with the exact `agent_id`; use finite `block=true` waits. Full spawn, profile, foreground/background, collection, and resume contract: [docs/harness/devin/subagents.md](devin/subagents.md). |
| `resume` | `resume` param — pass the previous `agent_id` only for the same task whose in-agent state is costly to move. |
| `environment: "local"` | Omit — local is the default and the only place plugin subagents run. |
| `environment: "cloud"` | ERROR. Plugin subagents load in local Devin agents only — the CLI and Devin Desktop — not in cloud Devin sessions, so no cloud run can load a `pstack:*` profile. Stop and report; never silently substitute a local run when the workflow requires cloud isolation. |
| `cloud_base_branch: <b>` | Tell the worker to check out `<b>` first (alternative). |
| `file_attachments` | List the paths in the task brief (alternative). |
| Max depth / nesting | The profile's `max-nesting` frontmatter bounds nested spawns — `pstack:poteto-agent` ships `max-nesting: 3`. |

## Routing

- One hands-on delegate, when the session has `sidekick` (a Fusion plan): use `sidekick` for it.
- Every fan-out — Arena arms, Swarm workers, independent reviewers, poteto-mode delegates: one `run_subagent` per entry, on the profile and model the step names.
- Never reduce the reviewer or arm count, and never collapse distinct models into one, to fit a perceived limit. If a count or model cannot be honored, report it — do not silently shrink it.

## Models

| Cursor | Devin |
| --- | --- |
| `claude-<family>-<version>-<effort>[-fast]`, such as `claude-opus-5-5-xhigh` | `model:` on the spawning custom profile, or `inherit-parent`. Devin slugs come from `devin models list`; `run_subagent` takes no model param, so a model is pinned by the profile you spawn. |
| `gemini-*` or another non-Devin slug | Use the generated unpinned `pstack-inherit` or `pstack-inherit-ro` profile so the subagent inherits the parent model, and say the requested slug could not be pinned. |
| `auto`, `inherit-parent` | Spawn the generated unpinned `pstack-inherit` or `pstack-inherit-ro` profile when setup-pstack wrote it. `run_subagent` has no model param, so never pass one. If the profile is absent, report the missing profile instead of inventing it. |
| `fusion-*` as a subagent model slug | Drop it — Fusion is a lead + `sidekick` pair, not a subagent model. See Routing. |
| `~/.cursor/rules/pstack-models.mdc` | `~/.devin/rules/pstack-models.md` with `trigger: always_on` frontmatter. Devin loads each `~/.devin/rules/*.md` rule per its `trigger` frontmatter, and `always_on` puts the role lines in every session's context; if they are not there, `read` the file. Written by setup-pstack — `#215`. |
| Per-role model diversity (arena runners, panels, per-arm models) | `model:`-pinned custom profiles in `agents/` under your Devin config root (`~/.config/devin/` or `%APPDATA%\devin\`) — setup-pstack writes one `pstack-M` profile per detected slug plus a read-only `pstack-M-ro` variant. Spawn `profile: "pstack-M"` so each fan-out entry keeps its own model. |

`agent.subagent_model` in config is the user-level lever that sets the default model for every subagent.

## setup-pstack

Devin loads every `.md` file in `~/.devin/rules/` per its `trigger` frontmatter, so `setup-pstack` writes its rule there with `trigger: always_on`. Follow its steps with these changes:

- Detect. `devin models list` prints the model families and slugs this session can use — that is the detected set. `inherit-parent` and `auto` are always valid aliases.
- Defaults. Map each default slug with the rows above: write a real Devin slug for each role, or `inherit-parent`.
- Write. Write `~/.devin/rules/pstack-models.md` with `trigger: always_on` frontmatter, then the comment lines, the `# budget` line, and one line per role. Overwrite the whole file. Never put the role lines in `~/.devin/global_rules.md` or project `AGENTS.md`.
- Profiles. For each real slug the rule names, write a `model:`-pinned profile in `agents/` under your Devin config root (`~/.config/devin/` or `%APPDATA%\devin\`): a `pstack-M` profile and a read-only `pstack-M-ro` variant with `allowed-tools` restricted. Fan-out steps spawn these profiles so each entry keeps its own model.

## Paths

| Cursor | Devin |
| --- | --- |
| `~/.cursor/plugins/` | The Devin plugins directory under the config root — `~/.config/devin/cli/plugins/` (Linux/macOS) or `%APPDATA%\devin\cli\plugins\` (Windows). When a search finds nothing there, also check `~/.local/share/devin/cli/plugins/` before reporting failure. |
| `.cursor-plugin/plugin.json` | `.devin-plugin/plugin.json`. When several manifests exist, Devin prefers `.devin-plugin/` over `.claude-plugin/` and root `plugin.json`. |
| `.cursor/skills/` | `.devin/skills/` (project). |
| `~/.cursor/skills/` | Global rules and skills live under the `~/.devin` home root — `~/.devin/rules/` is confirmed; a dedicated global skills dir is `[unverified]`, so prefer project `.devin/skills/`. |
| `.cursor/rules/*.mdc`, always-applied rules | `~/.devin/rules/<name>.md` with `trigger` frontmatter (`always_on`, `manual`, `model_decision`, `agent`, `glob`), or the project's `AGENTS.md` (`agents-md`) — Devin reads `AGENTS.md` natively. |
| `https://github.com/cursor/plugins/blob/main/pstack/<path>` | `<pstack>/<path>` when that file exists. The plugin ships the skills, `docs/guide/`, and `README.md`. Read the local copy and never fetch it. Give the user the URL when they need a link. |
| Transcripts in `~/.cursor/projects/<slug>/agent-transcripts/` | Devin has no compatible JSONL transcript glob. After pstack opt-in, use the bounded SQLite substitution in [docs/harness/devin/session-history.md](devin/session-history.md). Treat raw-transcript or full-audit requirements that reader cannot prove as partial or unverified, and never glob the home directory or another workspace. |

## Local session history

The detailed workflow substitution contract is [docs/harness/devin/session-history.md](devin/session-history.md).

`scripts/local-sessions.mjs` is a Devin-only helper for the local sessions database. It does not map a Cursor tool and does not run unless a pstack workflow invokes it.

```bash
node <pstack>/scripts/local-sessions.mjs probe [--db FILE] [--workspace DIR] [--include-parent-workspaces]
```

- `probe` uses `node:sqlite` in read-only mode. It never creates a missing database, writes to the database, copies it, attaches another database, loads an extension, or changes the journal mode. For a WAL database it requires existing `-wal` and `-shm` state and reports `unavailable` rather than creating those sidecars.
- stdout is one JSON envelope. stderr carries only sanitized diagnostics. Do not add row content, secrets, absolute database paths, or absolute workspace paths to either stream.
- Without `--db`, Windows uses `%APPDATA%\devin\cli\sessions.db`; macOS and Linux use `~/.local/share/devin/cli/sessions.db`. Missing `%APPDATA%` is `missing`, not a home search.
- `sessions` is required. `message_nodes`, `subagent_heads`, and `tool_call_state` shape capabilities. A missing optional capability is unavailable, not fatal.
- Workspace matching is mandatory for history commands. There is no all-workspace search. Parent workspaces stay excluded unless `--include-parent-workspaces` is explicit. Descendant working directories are unverified in the current evidence, so the helper fails closed and excludes them.

## Cursor-only features

Devin has no Cursor Automations, Bugbot, Cursor cloud agents, Cursor custom modes, or Cursor plugin CLI. When a step needs one, put one line in your reply, `Skipped on Devin: <step>. <reason>.`, then go on to the next step. Do not stop, ask, or retry — unless the row is marked ERROR, where you stop and report instead. When a later step needs what a skipped step made, such as a URL or a key, leave a placeholder and name it in the line.

| Cursor | Devin |
| --- | --- |
| Cursor Automations: routines, `update_state` routine calls, routine wakeups | Skip with the line. |
| `api2.cursor.sh` webhooks | Skip with the line — it is the `cursor-api` backend, and nothing on Devin answers it. |
| `SendToUser` secret requests | ERROR — secrets never transit the agent. Refuse; do not relay, store, or type them. |
| Bugbot | Bugbot comments on a GitHub PR are ordinary review threads, so triage them with the forge command the step gives (alternative). Skip a step that starts, waits for, or configures Bugbot when the PR has no Bugbot check or comment. |
| Cursor cloud agents (`cloud-agent`), the cloud dashboard, a cloud VM | ERROR when the workflow requires the cloud resource itself; skip with the line when optional. For `environment: "cloud"` on a spawn, see Subagent fields — always ERROR on Devin. |
| Cursor custom modes (`custom-mode`), `/loop` | Skip with the line. |
| Cursor `plugin-install` commands: `/add-plugin`, `/plugin marketplace`, `claude plugin update` | `devin plugins install owner/repo#sub/dir` installs a Devin plugin from a repo subfolder (alternative). |

## External skills

The pstack-devin APM package ships `/deslop`, `control-cli`, and `control-ui` as `claude_skill` dependencies into `.agents/skills/`. `cursor-team-kit` ships only a `.cursor-plugin/` manifest, so it is not installable as a Devin plugin. When a real skill is available, invoke it. Otherwise use the fallback in its row and say the skill was substituted. This is `unavailable-external` for the plugin-only route, not a license to bundle the skills into this tree. See `docs/devin-adapter-decisions.md` in the pstack-devin package.

| Cursor | Devin |
| --- | --- |
| `/deslop` | If a real `deslop` skill is available, invoke it — the pstack-devin APM package ships it as a `claude_skill` dependency into `.agents/skills/` (unavailable-external otherwise). Fallback: remove narrating comments, unsupported guards, dead compatibility paths, and unrelated edits, and say the skill was substituted. |
| `control-cli` | If a real `control-cli` skill is visible — for example the APM `claude_skill` deployment under `.agents/skills/` — invoke it, but execute its verification loop through `docs/harness/devin/control-cli.md`; that Devin mapping takes precedence over tmux/custom-PTY examples. With Devin Plugin alone the skill is absent, so apply the same contract directly. Prefer `orca-terminal` when Orca is usable, then the Devin `exec`/`write_to_process`/`get_output` lane where supported, then existing `wsl-tmux` on Windows; otherwise report the interactive lane unsupported. No same-name skill is added. |
| `control-ui` | Follow `docs/harness/devin/control-ui.md`. Prefer `orca-browser` when Orca is usable, then use `browser_tab` when the current agent exposes and permits it, then existing repo browser automation when the repo already has it, and otherwise report the UI verification unsupported or unverified. Do not install a browser dependency. `computer-use` alone is not a substitute. |
