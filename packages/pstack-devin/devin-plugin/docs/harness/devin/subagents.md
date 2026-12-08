# Devin local subagents

This reference defines how pstack spawns, collects, resumes, and isolates local subagents on Devin. Use it with `docs/harness/devin.md`. The live tool schema in the current session is the authority. If this file and the schema disagree, follow the schema and report the drift.

## Tool surface

`run_subagent` requires `task`, `title`, and `profile`, and accepts optional `is_background` and `resume` fields. It takes no model parameter. Do not pass `model`, and do not invent a profile to carry a model that the current session does not expose.

`read_subagent` accepts `agent_id`, `block`, and `timeout`. In the verified schema, `block` defaults to `false`, `timeout` defaults to 30 seconds, and the cap is 600 seconds. Use `block=true` with a finite timeout when you need to wait. Never use an unlimited poll loop.

An `agent_id` identifies one spawned agent instance. It is not a profile name. Store the exact `agent_id` returned by `run_subagent`, and use it only with `read_subagent` or `resume`.

## Choose the profile

Spawn only a profile exposed in the current session. When a required profile is absent, report the missing profile instead of substituting a similar one.

| Work | Profile |
| --- | --- |
| A direct `poteto-mode` delegate | `pstack:poteto-agent`, unless a model role resolves to a generated profile below. |
| The comment-deletion reviewer | `pstack:comment-sicko`. |
| General write-capable work outside the poteto contract | `subagent_general`. |
| Hard read-only exploration | `subagent_explore`. |
| A role resolved to `inherit-parent` or `auto` | `pstack-inherit` for write work or `pstack-inherit-ro` for read-only fan-out, when setup-pstack generated it. |
| A role resolved to a real model slug | The generated `pstack-<slug>` profile for write work or `pstack-<slug>-ro` for read-only fan-out. |

Plugin profiles use the `pstack:` namespace. Generated user profiles such as `pstack-inherit` do not. Keep that difference exact.

A generated `-ro` profile declares read-only intent through `allowed-tools`. For a hard read-only boundary, use `subagent_explore`.

Model diversity is part of the workflow contract. Spawn one subagent per panel entry, reviewer, or arm on its assigned profile. Never reduce the count, collapse distinct models into one profile, or silently replace a missing model.

## Write the brief

For a poteto worker, the first line of `task` is exactly:

```text
Read <absolute-path-to-poteto-mode-folder>/worker.md before anything else.
```

Every worker brief states:

- the goal and the done predicate.
- the repo and ref, or the exact worktree path.
- allowed and forbidden write scope.
- the output file or output destination.
- required verification commands.
- the required result format.
- the absolute paths of every required `SKILL.md` and `worker.md`.
- whether the worker may write, or is read-only.

Do not inline large files when a path is enough. The parent owns `ask_user_question`. A subagent that needs user input returns the question to the parent because `ask_user_question` is parent only.

`pstack:poteto-agent` keeps `max-nesting: 3`. Do not work around the nesting bound by flattening a workflow into unnamed `subagent_general` workers.

## Choose foreground or background

Omitting `is_background` runs the worker in the foreground. Set the field explicitly rather than relying on that tool default. Use foreground when the parent needs the result before continuing, when the work may need a new permission approval, or when `read_subagent` is unavailable.

Use `is_background: true` for independent parallel work, routine pstack fan-out whose permissions are already sufficient, and read-only work. The live tool contract says a foreground subagent can prompt for tool approval, while unapproved tools are auto-denied in a background subagent. Do not ask for broader permissions to make background execution easier. If approval is denied or unavailable, report the denial and do not count the work as complete.

Run independent background workers in parallel when their outputs are isolated. Run foreground workers sequentially when foreground behavior is required.

## Collect the result

A foreground `run_subagent` can return the final result directly. When it does, do not require an extra `read_subagent` call.

For a background worker:

1. Store the exact `agent_id` returned by `run_subagent`.
2. Continue unrelated parent work until a completion notification arrives, or call `read_subagent` with `block=true` and a finite `timeout`.
3. Treat a timeout, permission denial, tool failure, unknown state, or missing result as incomplete. You must never treat any of them as success.
4. When the terminal result arrives, read the claimed files and diff yourself. Rerun or inspect the verification before using the result.

If `read_subagent` is absent, use foreground spawns for work whose result you must collect. A background worker whose result cannot be collected is unfinished. SQLite session storage is evidence for after-the-fact inspection. It is not a replacement for `read_subagent`, completion notifications, or the subagent control flow.

## Resume or start fresh

Start a fresh worker for a new task, an independent review, a retry, or the next queue item.

Use `resume` only for the same task when state inside that worker is costly to move, such as its checkout, uncommitted changes, or a process it still runs. Pass the exact prior `agent_id` as `resume`. Treat cross-session resume as unverified unless the current session proves it.

If `resume` fails, report the failure and spawn a fresh worker with the original brief, later directives, and the prior worker report. Do not resume a worker merely to save prompt text.

## Isolate parallel writes

Read-only workers may share one checkout.

Parallel writers need separate worktrees or independent output paths. Two workers must never write the same file. If the parent cannot create worktrees or independent output destinations, do not run the writers in parallel. State the reason and run them serially or not at all.

## Failure handling

| Condition | Required handling |
| --- | --- |
| invalid profile | Report the exact rejected profile. Do not substitute another profile unless the workflow already names that fallback. |
| missing profile | Report which required profile is absent. Do not invent `pstack-*` names. A missing profile key is not a valid schema call because the live schema requires `profile`; choose the correct profile explicitly instead of relying on a default. |
| permission denial | Report the denied action and keep the task incomplete unless the worker finished the done predicate without it. |
| spawn or tool failure | Report the error. Do not infer success from silence. |
| timeout or non-terminal state | Keep the worker open, continue other work, or wait again with a finite timeout. Never mark it done. |
| unverified behavior | Mark it unverified. Do not turn an unprobed schema detail into a fact. |

## Examples

Read-only background exploration:

```text
run_subagent({
  profile: "subagent_explore",
  is_background: true,
  title: "Trace adapter ownership",
  task: "Read G:/repo/worktree/packages/pstack-devin/devin-plugin/skills/poteto-mode/worker.md before anything else.\nGoal: identify the owning adapter files. Done predicate: return file paths and one-line reasons. Read-only. Do not edit files."
})
```

Collect it:

```text
read_subagent({
  agent_id: "<exact id returned by run_subagent>",
  block: true,
  timeout: 30
})
```

Resume the same worker when its uncommitted state matters:

```text
run_subagent({
  profile: "subagent_general",
  resume: "<exact prior agent_id>",
  title: "Continue adapter fix",
  task: "Continue the same task. Apply the correction in the same worktree, rerun the named test, and report files changed plus the exact result."
})
```
