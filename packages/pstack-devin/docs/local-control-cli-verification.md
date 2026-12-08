# Local control-cli verification evidence

Evidence for issue `#278`. Paths are relative to the isolated worktree and user-specific temp paths are omitted. The fixture output contains no secrets.

## Environment

Measured in the live Devin Local session used for the change:

| Item | Observed value |
| --- | --- |
| Date (UTC) | 2026-12-08T09:37:02Z |
| Platform shell | `MINGW64_NT-10.0-26300 ... x86_64 Msys`, `bash` |
| Devin CLI | `devin 3000.16.16 (37875ab7ce1e)` |
| Node | `v24.22.1` via `mise exec -- node` |
| mise | `2026.11.2 windows-x64` |

The session exposed `exec` fields for `tty`, `shell_id`, and timeouts; `write_to_process` fields for exactly one of `text_input` or `bytes_input`; and `get_output` fields for `incremental` and `timeout`. That is a schema observation. The behavioral results below say what actually succeeded or failed.

## Fixture sources

Test-only fixtures, not distributed package assets:

- `scripts/pstack-devin/tests/fixtures/local-control-cli/cli-fixture.mjs`
- `scripts/pstack-devin/tests/fixtures/local-control-cli/tui-fixture.mjs`

## External-skill visibility probe

After `mise exec -- apm install --frozen` in `packages/pstack-devin`, the APM deployment path existed:

```text
apm-control-cli-present
plugin-control-cli-absent
```

The visible `.agents/skills/control-cli/SKILL.md` contained `## Harness Loop`, a `tmux` harness option, and a PTY probe option. This confirms the two distribution states the adapter must describe: an APM consumer can see the upstream skill, while the generated Devin Plugin tree does not ship a same-name skill. It is presence evidence only, not a live skill invocation.

## Non-interactive CLI probes — PASS

One `exec` call ran the real fixture entrypoint five times and separated streams with shell redirection:

```bash
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
run_case() { name=$1; shift; "$@" >"$tmp/$name.stdout" 2>"$tmp/$name.stderr"; code=$?; printf 'case=%s exit=%s\n' "$name" "$code"; printf 'stdout<<EOF\n'; cat "$tmp/$name.stdout"; printf 'EOF\nstderr<<EOF\n'; cat "$tmp/$name.stderr"; printf 'EOF\n'; }
fixture=scripts/pstack-devin/tests/fixtures/local-control-cli/cli-fixture.mjs
run_case help mise exec -- node "$fixture" --help
run_case normal mise exec -- node "$fixture" ok live
run_case missing-args mise exec -- node "$fixture"
run_case invalid-input mise exec -- node "$fixture" bogus
run_case requested-failure mise exec -- node "$fixture" fail
exit 0
```

Observed output:

```text
case=help exit=0
stdout<<EOF
usage: cli-fixture <command> [value]
commands:
  ok <value>  print a successful result
  fail        print an error and exit 7
EOF
stderr<<EOF
EOF
case=normal exit=0
stdout<<EOF
ok:live
EOF
stderr<<EOF
EOF
case=missing-args exit=2
stdout<<EOF
EOF
stderr<<EOF
error: missing command
usage: cli-fixture <command> [value]
commands:
  ok <value>  print a successful result
  fail        print an error and exit 7
EOF
case=invalid-input exit=3
stdout<<EOF
EOF
stderr<<EOF
error: unknown command: bogus
EOF
case=requested-failure exit=7
stdout<<EOF
EOF
stderr<<EOF
error: requested failure
EOF
```

The wrapper `exec` call exited 0 because the probe harness intentionally captured each fixture exit code and ended with `exit 0`. The fixture exit codes above are the verified results.

## Tool-session probes — partial

### `exec` background ID and `get_output`

A non-TTY fixture launch used `exec` with `timeout: 0` and `shell_id: pipeprobe278`. It immediately returned:

```text
Command running in background with ID: pipeprobe278
```

`get_output` with `shell_id: pipeprobe278`, `incremental: true`, and `timeout: 10000` returned the initial fixture output:

```text
fixture-ready count=0
keys: <UP> increments, q quits
```

A separate finite output probe ran:

```bash
bash -c 'echo probe-start; sleep 2; echo probe-end'
```

with `shell_id: outprobe` and `timeout: 0`. `get_output` with `incremental: true` and then with `incremental: false` each returned:

```text
probe-start
probe-end

Exit code: 0
```

These probes exercise background shell IDs, incremental reads, full-buffer reads, bounded read calls, and exit reporting for non-TTY processes. They do not measure timeout expiry boundaries or verify terminal key input.

### Windows TTY — NOT SUPPORTED in this session

This exact launch was attempted against the final fixture:

```text
exec command="mise exec -- node scripts/pstack-devin/tests/fixtures/local-control-cli/tui-fixture.mjs" tty=true timeout=0 shell_id=ttyprobe278
```

Observed result:

```text
Interactive PTY shells are not supported on Windows. Use non-interactive mode instead (set tty: false).
```

No process started. Because the TTY lane never launched, initial screen, key input, state transition, and normal exit through a TTY are all unverified on Windows.

### `write_to_process` without TTY — FAILS in this session

Against the live non-TTY `pipeprobe278` process:

```text
write_to_process shell_id=pipeprobe278 bytes_input=<UP>
```

observed:

```text
Failed to write to shell. Please try again.
```

Then:

```text
write_to_process shell_id=pipeprobe278 text_input=q
```

observed the same result:

```text
Failed to write to shell. Please try again.
```

A following `get_output` reported:

```text
No output yet (still running)
```

Only the fixture shell started by this probe was cleaned up:

```text
kill_shell pipeprobe278
Shell pipeprobe278 terminated successfully
```

No pre-existing user process was killed.

## Verdict

| Lane | Verdict | Evidence |
| --- | --- | --- |
| CLI help, success, missing args, invalid input, intentional non-zero exit | PASS | Non-interactive probes above include stdout, stderr, and fixture exit codes. |
| Non-TTY background output collection | PASS | `pipeprobe278` and `outprobe` results above. |
| Windows TTY initial screen, input, state transition, normal exit in one `shell_id` | NOT VERIFIED / NOT SUPPORTED in this session | `tty: true` was rejected before launch. |
| `write_to_process` as a non-TTY fallback | FAIL | Both `bytes_input` and `text_input` returned the recorded write failure. |
| Devin Desktop | NOT VERIFIED | This probe ran in a Devin CLI local session; no Desktop session was available to this worker. |

Contract interpretation chosen: the Devin adapter may describe the schema-supported TTY flow for platforms where `tty: true` is accepted, but Windows evidence must not mark that flow passed until a real session launches it and drives the same `shell_id` to normal exit.
