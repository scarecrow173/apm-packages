# Devin Local control-cli adapter

This file is the Devin Local execution contract for pstack steps that invoke `control-cli` or make CLI/TUI behavior claims. It is not a new control-cli skill, adds no runtime or APM dependency, and creates no same-name skill. Do not build a custom PTY manager or require headless Devin.

## Precedence and availability

1. Prefer a repo-native harness when one exists. Use this contract to run and inspect that harness; do not replace a checked-in harness with a parallel one.
2. If a real upstream `control-cli` skill is visible, such as an APM `claude_skill` deployment under `.agents/skills/`, follow its harness loop, but this Devin mapping takes precedence over its tmux and PTY examples.
3. With Devin Plugin alone, the upstream skill is absent. Apply this contract directly with `exec`, `write_to_process`, and `get_output`. The absence of the skill is not, by itself, proof that the CLI is unverifiable.
4. If neither live execution nor interactive input is available, say exactly what is unverified. Never present static tests, a missing tool, a permission denial, or a timeout as a live run.

## Non-interactive CLI verification

Run the real binary or entrypoint a user would run, with `exec`. A fixture or test double is acceptable only when the behavior under test is the harness itself; name it as such.

For every case, verify all three user-visible results:

- stdout
- stderr
- exit code

Cover the lanes the claim depends on, normally `--help`, a success case, missing arguments, invalid input, and an intentional non-zero exit. Do not record secrets or credentials in captured output.

`exec` reports output and an exit code, but stream separation is shell-dependent. When stdout/stderr identity matters, redirect them in the invoked shell into a fixture-owned temporary directory, print them back with labels, and print the captured exit code. Bash example:

```bash
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
"$cli" --help >"$tmp/out" 2>"$tmp/err"
code=$?
printf 'exit=%s\nstdout<<EOF\n' "$code"
cat "$tmp/out"
printf 'EOF\nstderr<<EOF\n'
cat "$tmp/err"
printf 'EOF\n'
```

Use `workdir`, `shell_flavor`, and `env` deliberately. Do not assume PowerShell, Git Bash, or Unix shells treat redirection, signals, or terminal bytes identically.

## Interactive terminal verification

Use a persistent terminal only when the local `exec` schema exposes `tty` and the platform accepts it. The current schema surface is:

| Tool | Contract |
| --- | --- |
| `exec` | Start the real command with `tty: true`. `timeout: 0` backgrounds it immediately; otherwise a still-running command is backgrounded when its timeout elapses. Keep the returned shell ID. |
| `write_to_process` | Send exactly one of `text_input` or `bytes_input` to that shell ID. `text_input` is literal text. `bytes_input` uses angle-bracket keys such as `<UP>`, `<DOWN>`, `<CR>`, `<LF>`, `<ESC>`, and `<C-c>`. |
| `get_output` | Read the same shell ID. `incremental: true` returns new output; `incremental: false` returns the full buffer. `timeout` is a maximum wait in milliseconds, capped at 280000; values below 10000 are raised to 10000. It returns early when the process exits. |

No `wait_for` parameter is exposed by the current Devin schema. Wait with bounded `get_output` timeouts and assert concrete output or state after each action. Do not use a fixed sleep as the primary synchronization mechanism.

Interactive flow:

1. Start the command with `exec` using `tty: true` and keep the returned `shell_id`.
2. Read initial output with `get_output` on the same shell_id. Assert the expected prompt or initial screen before sending input.
3. Send one action with `write_to_process`: either literal `text_input` or key bytes such as `<UP>` and `<CR>` through `bytes_input`.
4. Read the same shell_id again and assert the expected output or state transition before the next action.
5. Exit through the command's normal quit path and confirm the final exit. If the command hangs, try `<C-c>` only where the terminal supports it, then clean up the shell.
6. After the run, clean up only fixture processes and shell IDs you started, using the command's normal exit path first and `kill_shell` only for a shell ID this run created. Never kill pre-existing user processes.

Do not assume Unix signals, ANSI escape sequences, or key encoding behave identically across PowerShell, Git Bash, macOS, and Linux. Record the shell and platform with the evidence.

## Windows TTY constraint

The current Windows Devin Local probe rejects `exec` with `tty: true` immediately:

```text
Interactive PTY shells are not supported on Windows. Use non-interactive mode instead (set tty: false).
```

On that evidence, Windows interactive TUI verification is unsupported, not passed. A non-interactive background shell is not a proven substitute when `write_to_process` fails. Re-probe in the target session before claiming support; if the constraint remains, verify only the non-interactive lanes and mark the TUI lane unverified.
