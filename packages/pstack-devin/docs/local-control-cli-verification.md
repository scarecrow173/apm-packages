# Local control-cli verification evidence

Evidence for issue `#278` and the 2026-12-09 Orca/WSL follow-up. Paths are relative to the isolated worktree and user-specific temp paths are omitted. The fixture output contains no secrets.

Current verdict: non-interactive CLI verification is **PASS**; interactive TUI verification is **PASS in the host-qualified Orca terminal lane** and **PASS in the host-qualified WSL tmux fallback lane**. Native Windows Devin `tty: true` remains unsupported in the recorded session. Neither host-qualified lane is a pure Devin PTY pass.

## Current Orca terminal lane evidence — 2026-12-09

Environment: Windows `win32 x64`, Orca app `1.4.295`, Devin CLI `devin 3000.16.16 (37875ab7ce1e)`, Node `v24.22.1`, Orca-hosted Devin Local session in the repository worktree.

| Probe | Evidence | Result |
| --- | --- | --- |
| Orca lane discovery | `ORCA_CLI_COMMAND` pointed at the installed Orca executable. `orca status --json` returned a connected runtime with `appVersion` `1.4.295`. Initial `orca terminal list --json` returned no terminals. | Orca terminal lane available for an agent-owned terminal. |
| Terminal creation | `orca terminal create --title pstack-tui-probe --shell cmd.exe --command "mise exec -- node scripts/pstack-devin/tests/fixtures/local-control-cli/tui-fixture.mjs" --json` returned a live terminal handle on host platform `win32`. | PASS. |
| Initial screen | `orca terminal read --screen --json` showed `fixture-ready count=0` and `keys: <UP> increments, q quits`. | PASS. |
| Control-byte input | A literal `$'\x1b[A'` attempt wrote 7 bytes and did not change state, so it was rejected as evidence. Sending the actual three bytes `ESC [ A`, produced with `printf '\033[A'`, reported `bytesWritten: 3`; the next screen contained `count=1`. | PASS after using exact bytes. |
| Normal quit | Sending `q` reported `bytesWritten: 1`. A following screen contained `fixture-exit reason=quit count=1` and then the cmd shell prompt. | PASS for the fixture's normal quit path. |
| Terminal lifetime | `orca terminal wait --for exit` timed out because `terminal create --command` had typed the fixture command into cmd.exe and the shell remained open after the fixture exited. | Not a fixture failure; shell lifetime is not command lifetime in this create mode. |
| Cleanup | `orca terminal close --terminal <handle> --json` returned `ptyKilled: true`. | PASS; only the agent-created terminal was closed. |

## Current WSL tmux fallback evidence — 2026-12-09

Environment: Ubuntu 24.04.4 LTS inside WSL, tmux `3.4`, Windows Node `v24.22.1` executed through WSL interop.

| Probe | Evidence | Result |
| --- | --- | --- |
| Environment discovery | `wsl.exe -e bash -lc 'tmux -V; . /etc/os-release; ...'` reported tmux `3.4` and Ubuntu `24.04.4 LTS`. | Existing WSL tmux lane available; nothing was installed. |
| Linux-shaped path negative control | Passing `/mnt/g/.../tui-fixture.mjs` to Windows Node made it resolve `G:\mnt\g\...` and exit with `MODULE_NOT_FOUND`. | Path-boundary evidence; not counted as a TUI failure. |
| Windows interop startup | A tmux session started Windows Node with the Windows-shaped path `G:/repositry/apm-packages/scripts/pstack-devin/tests/fixtures/local-control-cli/tui-fixture.mjs`. Initial `capture-pane` showed `fixture-ready count=0` and `keys: <UP> increments, q quits`. | PASS. |
| Key input | `wsl.exe tmux send-keys -t pstack-wsl-probe Up` produced `count=1` in the next capture. | PASS. |
| Normal quit | `wsl.exe tmux send-keys -t pstack-wsl-probe q` ended the tmux session. A wrapped probe kept the pane alive long enough to capture `fixture-exit reason=quit count=1`. | PASS. |
| Cleanup | Probe tmux sessions were removed when still present. | PASS; no pre-existing user tmux session was touched. |

## Historical environment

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
| Orca terminal initial screen, control-byte input, state transition, normal fixture exit | PASS (host-qualified) | 2026-12-09 Orca terminal probe above. |
| WSL tmux initial screen, key input, state transition, normal fixture exit | PASS (host-qualified fallback) | 2026-12-09 WSL tmux probe above. |
| Native Windows Devin TTY initial screen, input, state transition, normal exit in one `shell_id` | NOT SUPPORTED in the recorded session | `tty: true` was rejected before launch. |
| `write_to_process` as a non-TTY fallback | FAIL | Both `bytes_input` and `text_input` returned the recorded write failure. |
| Devin Desktop terminal capability | NOT VERIFIED / NOT APPLICABLE | Devin Desktop does not expose an ACP terminal surface to the agent; this is not a substitute lane. |

Contract interpretation chosen: the adapter prefers Orca terminal when Orca is usable, keeps the schema-supported native TTY flow for platforms where `tty: true` is accepted, uses existing WSL tmux as a Windows host-qualified fallback when native TTY is unsupported, and reports interactive verification unsupported when no lane can complete the create/read/send/read cycle. Host-qualified passes must not be relabeled as pure Devin PTY support.
