# Local subagent verification

Maintainer-facing evidence for the Devin local subagent contract in issue `#277`. Every probe ran inside the isolated worktree on 2026-12-08. The probes wrote only disposable files under the gitignored `scripts/pstack-devin/fixtures/` tree. No secrets were read or requested.

## 1. Environment

- date: 2026-12-08 UTC
- platform: Windows `win32 x64`, git-bash shell
- worktree: `.worktrees/pstack-277`
- branch: `feature/issue-277-local-subagent-contract`
- base commit: `2741672e`
- Devin version: `devin 3000.16.16 (37875ab7ce1e)`
- host: local interactive Devin session. CLI and Desktop hosting could not be distinguished from inside the session.
- parent chat model: reported by the environment as SWE-2.1 High. The exact runtime resolution path was not inspected.
- permission context: reads and writes inside the trusted worktree succeeded without a visible approval prompt. Whether that came from workspace trust or prior approval state is unverified.
- disposable repo: `scripts/pstack-devin/fixtures/smoke-repo`, created by `pnpm --dir scripts/pstack-devin run probe:fixture`, baseline commit `577e9af`

## 2. Live tool surface

The session exposed `run_subagent`, `read_subagent`, and subagent completion notifications.

Observed `run_subagent` schema:

- required fields: `title`, `task`, `profile`
- optional fields: `is_background`, `resume`
- no `model` field

Observed `read_subagent` schema:

- required field: `agent_id`
- optional fields: `block`, `timeout`
- documented defaults: `block=false`, `timeout=30` seconds
- documented timeout cap: 600 seconds

The exposed tool documentation says foreground subagents can prompt for tool approval, while unapproved tools are auto-denied in background subagents. This permission distinction was not independently reproduced because the probe stayed inside the trusted worktree.

The session exposed these relevant profiles:

- plugin profiles: `pstack:poteto-agent`, `pstack:comment-sicko`
- built-in profiles: `subagent_general`, `subagent_explore`
- generated user profiles: `pstack-inherit`, `pstack-inherit-ro`, `pstack-swe-2-1-high`, `pstack-swe-2-1-high-ro`, `pstack-gpt-6-2-sol-high`, `pstack-gpt-6-2-sol-high-ro`

The generated profile files under `%APPDATA%\devin\agents\` showed `model: swe-2-1-high` and `model: gpt-6-2-sol-high` on the two slug-pinned profiles. The inherit profiles carried no `model:` field.

## 3. Probe results

| Probe | Profile | Mode | `agent_id` | Result |
| --- | --- | --- | --- | --- |
| foreground read-only | `pstack-inherit-ro` | foreground | `889d273b` | pass |
| foreground result reread | same | `read_subagent` | `889d273b` | pass |
| background read-only | `subagent_explore` | background | `2be55ac0` | pass |
| independent writer alpha | `subagent_general` | background | `62a57954` | pass |
| independent writer beta | `subagent_general` | background | `8d1ca7ba` | pass |
| same-worker resume | `subagent_general` | foreground with `resume` | `62a57954` | pass |
| namespaced poteto profile | `pstack:poteto-agent` | foreground | `f1a64681` | pass |
| non-terminal wait | `subagent_general` | background | `c69c78c3` | pass |
| read-only write denial | `subagent_explore` | foreground | `8c64e387` | pass |
| invalid profile | `pstack:does-not-exist` | foreground | none | pass |
| invalid resume id | `subagent_general` | foreground with `resume=deadbeef` | none | pass |
| invalid read id | not applicable | `read_subagent` | `deadbeef` | pass |
| disposable foreground read-only | `subagent_explore` | foreground | `bccbcbdc` | pass |
| disposable background read-only | `pstack-inherit-ro` | background | `0b2143c4` | pass |
| disposable independent writer alpha | `subagent_general` | background | `21fd9f44` | pass |
| disposable independent writer beta | `subagent_general` | background | `53863d5f` | pass |
| disposable same-worker resume | `subagent_general` | foreground with `resume` | `21fd9f44` | pass |

### 3.1 Foreground read-only probe

The worker returned directly:

```text
probe=foreground-readonly
worker_read=yes
adapter_first_heading=# pstack in Devin
writes_attempted=none
```

A later `read_subagent` call with `agent_id=889d273b` and `block=false` returned the same terminal result. This confirms that a foreground result can be reread, but it does not make the reread necessary.

### 3.2 Background read-only probe

`run_subagent` returned `agent_id=2be55ac0` immediately. A completion notification later carried the terminal result, and `read_subagent` with `block=false` returned the same text:

```text
probe=background-readonly
worker_read=yes
subagents_doc_present=yes
writes_attempted=none
```

### 3.3 Two independent writers

Two background `subagent_general` workers received disjoint output files. Their terminal outputs were:

```text
probe=writer-alpha
output=writer-alpha.txt
verification=written
```

```text
probe=writer-beta
output=writer-beta.txt
verification=written
```

The parent then read both files directly. Before the resume probe, `writer-alpha.txt` contained:

```text
probe=writer-alpha
status=written
```

`writer-beta.txt` contained:

```text
probe=writer-beta
status=written
```

No writer created the other worker's file. This probes independent output paths, not worktree creation.

### 3.4 Same-worker resume

The alpha worker was resumed with `resume=62a57954` in a foreground call. The response reused the same id and returned:

```text
probe=resume-alpha
resume=success
verification=written
```

The parent verified `writer-alpha.txt` afterward:

```text
probe=writer-alpha
status=written
resumed=yes
```

This verifies resume for a completed worker in the same session. Cross-session resume and resume of a still-running worker remain unverified.

### 3.5 Namespaced poteto profile

`pstack:poteto-agent` started successfully and returned:

```text
probe=poteto-profile
skill_read=yes
writes_attempted=none
```

The `skill_read=yes` line is the worker's report. This probe verifies that the namespaced profile starts and follows the brief. It does not independently inspect the worker's context.

### 3.6 Non-terminal wait

A background worker ran the harmless command `sleep 8`. Immediately afterward, this call:

```text
read_subagent(agent_id="c69c78c3", block=true, timeout=1)
```

returned:

```text
Subagent c69c78c3 is still running. Stopped waiting after 1.0 seconds.
```

After completion, `read_subagent` returned:

```text
probe=nonterminal-wait
sleep=completed
writes_attempted=none
```

This confirms that a finite blocking read can return a non-terminal state without treating it as success.

### 3.7 Read-only write denial

A foreground `subagent_explore` worker was asked to create `read-only-denial.txt` only if its tools permitted the write. It returned:

```text
probe=readonly-denial
write_result=unavailable-or-denied
writes_attempted=no
```

The parent verified that the file was absent. This confirms the read-only profile did not write. It does not distinguish tool absence from permission denial inside the profile.

### 3.8 Invalid profile, resume id, and read id

`run_subagent` with `profile="pstack:does-not-exist"` returned:

```text
Subagent failed to start.
```

`run_subagent` with `resume="deadbeef"` failed validation before spawning:

```text
Tool 'run_subagent' validation failed: No subagent found with ID: deadbeef
```

`read_subagent` with `agent_id="deadbeef"` returned:

```text
No subagent found with agent_id=deadbeef
```

None of these outcomes was treated as success.

### 3.9 Disposable repo probes

The disposable repo probes repeated the core contract inside `fixtures/smoke-repo`, a git repository with baseline commit `577e9af`.

Foreground read-only output:

```text
probe=disposable-foreground-readonly
readme_read=yes
writes_attempted=none
```

Background read-only output, collected after the completion notification:

```text
probe=disposable-background-readonly
index_read=yes
writes_attempted=none
```

The two independent writers returned:

```text
probe=disposable-alpha
output=alpha.txt
verification=written
```

```text
probe=disposable-beta
output=beta.txt
verification=written
```

The resumed alpha worker returned:

```text
probe=disposable-resume-alpha
resume=success
verification=written
```

The parent verified the files directly. `probe-out/alpha.txt` contained:

```text
probe=disposable-alpha
status=written
resumed=yes
```

`probe-out/beta.txt` contained:

```text
probe=disposable-beta
status=written
```

`git status --short` in the disposable repo showed only `?? probe-out/`. The tracked baseline stayed untouched.

## 4. Missing-profile interpretation

The exposed schema declares `profile` required on `run_subagent`. Several exploratory outputs in the live transcript had labels such as `missing-profile` or `profile-key-omitted`, but after-the-fact inspection of the local session's tool-call records showed that those calls still carried `profile="pstack-inherit"` in `rawInput`. They were invalid controls and are not evidence that an omitted profile runs. Likewise, the `invalid-profile-unexpectedly-ran` output came from a control call that actually used the valid `subagent_explore` profile; the true invalid `pstack:does-not-exist` call failed to start.

No true missing-profile runtime call was constructed. The contract therefore treats a missing profile key as a caller/schema error because the live schema requires `profile`. Runtime behavior if a malformed call bypasses schema validation remains unverified.

## 5. Unverified items

- CLI hosting compared with Desktop hosting.
- Linux and macOS behavior.
- Cross-session resume.
- Resume of a still-running worker.
- Background denial of a write that needs new approval outside the trusted worktree.
- The exact model resolution of `subagent_general` and `pstack:poteto-agent` in this session.
- Runtime behavior of a malformed `run_subagent` call that omits `profile` despite the schema.
- Enforcement of `max-nesting: 3`.
- The 600-second `read_subagent` timeout cap at runtime.
- Whether a running session picks up newly installed or newly written profiles.

## 6. Contract interpretations chosen

- `agent_id` is an opaque instance id. It is never a profile name.
- Direct poteto delegates use `pstack:poteto-agent` unless a role-resolved model requires a generated `pstack-inherit` or `pstack-<slug>` profile. This preserves the poteto read contract where possible without collapsing model diversity.
- A terminal foreground result is sufficient evidence of completion. `read_subagent` is optional there.
- Background work needs either a completion notification or a finite `read_subagent` wait before collection.
- Same-session resume is verified only for a completed worker.
- Independent output files are enough for this probe. Higher-risk parallel writing still needs separate worktrees or equally isolated write scopes.
- SQLite session storage remains after-the-fact evidence only. It is not a subagent control interface.
