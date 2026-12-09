# Devin Local control-cli adapter

This file is the Devin Local execution contract for pstack steps that invoke `control-cli` or make CLI/TUI behavior claims. It is not a new control-cli skill, adds no runtime or APM dependency, and creates no same-name skill. Do not build a custom PTY manager or require headless Devin.

## Precedence and availability

1. Prefer a repo-native harness when one exists. Use this contract to choose the terminal lane that runs and inspects that harness; do not replace a checked-in harness with a parallel one.
2. If a real upstream `control-cli` skill is visible, such as an APM `claude_skill` deployment under `.agents/skills/`, follow its harness loop, but this Devin mapping takes precedence over its tmux and PTY examples.
3. With Devin Plugin alone, the upstream skill is absent. Apply this contract directly. The absence of the skill is not, by itself, proof that the CLI is unverifiable.
4. If neither live execution nor interactive input is available, say exactly what is unsupported or unverified. Never present static tests, a missing tool, a permission denial, or a timeout as a live run.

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

## Interactive terminal lane selection

Use the first interactive lane that the current host can really use. Record the lane as host-qualified evidence; an Orca or WSL lane is not a pure Devin capability. Parent and subagent availability are separate facts.

1. **Orca terminal.** Use this lane first when the session is running under Orca and the Orca CLI is usable. Prefer the executable named by `ORCA_CLI_COMMAND`; otherwise resolve the Orca executable according to the local `orca-cli` guidance. Confirm the lane with a read-only command such as `orca status --json` or `orca terminal list --json` before creating anything.
2. **Devin native TTY.** When Orca is absent or cannot create a terminal, use `exec` with `tty: true` only where the local schema exposes `tty` and the platform accepts it. On Windows, the recorded probe rejects this lane before launch; re-probe rather than assuming support.
3. **WSL tmux.** On Windows, when Orca is unavailable and native `tty: true` is unsupported, use an existing WSL distribution with existing `tmux` through `wsl.exe`. Do not install WSL, tmux, a distribution, or a PTY package for the probe.
4. **Unsupported.** If no lane can start the command, accept input, and expose fresh output, report interactive verification unsupported. Name every missing lane and blocker.

## Orca terminal operating contract

When the Orca terminal lane is available:

1. Create an agent-owned terminal with `orca terminal create`, a distinctive title, and the command under test. Record the returned handle, host platform, and whether the surface is visible or background.
2. Read the initial frame with `orca terminal read --screen` before input. `--screen` is required whenever the result depends on the rendered terminal rather than stacked scrollback fragments.
3. Send one action with `orca terminal send`. Literal text needs no `--enter` unless the command expects Enter. For control bytes, write exact bytes through the invoking shell rather than a literal representation; for example, an Up arrow is the three bytes `ESC [ A`.
4. After each action, read the screen again and assert one expected state transition before the next action. Use bounded `orca terminal wait` only for a concrete exit or idle condition; do not use a fixed sleep as the primary synchronization mechanism.
5. Exit through the command's normal quit path and capture the exit evidence in the screen or scrollback. When `orca terminal create --command` types the command into a shell, the terminal may remain open at the shell prompt after the command exits; do not mistake the still-running shell for the command under test.
6. Run `orca terminal close` only for the terminal handle this run created. Never close or send input to a pre-existing user terminal, and never use terminal input to answer another agent's prompt.

The Orca CLI surface is host/version dependent. Use its installed help or `orca skills get orca-cli` output for exact flags when they differ from this contract. Do not treat the presence of `ORCA_CLI_COMMAND` alone as proof that terminal creation works; prove it with a create/read/send/read cycle.

## Devin native TTY operating contract

The current Devin schema surface is:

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

## WSL tmux operating contract

Use this lane only when WSL and tmux already exist. It is a host-qualified fallback, not a Windows native PTY pass.

1. Probe with read-only commands such as `wsl.exe --status` and `wsl.exe tmux -V`. Record the distribution, tmux version, and whether the repo is visible through its WSL mount path.
2. Create a uniquely named tmux session with `wsl.exe tmux new-session -d -s <session> -- <command>`. Run Linux commands in the WSL filesystem where possible. A Windows executable may be used through WSL interop only when that interop is itself part of the probe evidence; pass Windows executables Windows-shaped paths such as `G:/repo/file`, because a Linux-shaped `/mnt/g/...` argument can be reinterpreted as a Windows relative path.
3. Capture the initial screen with `wsl.exe tmux capture-pane -pt <session>`.
4. Send one input with `wsl.exe tmux send-keys -t <session> ...`, then capture a fresh screen and assert the expected state transition.
5. Exit through the command's normal quit path. Confirm the session ended or capture the command's normal exit evidence.
6. Remove only the tmux session this run created with `wsl.exe tmux kill-session -t <session>` when it remains. Never kill a pre-existing user session.

## Windows TTY constraint

The current Windows Devin Local probe rejects `exec` with `tty: true` immediately:

```text
Interactive PTY shells are not supported on Windows. Use non-interactive mode instead (set tty: false).
```

That evidence makes the native Windows Devin TTY lane unsupported in that session. It does not make interactive verification impossible when Orca terminal or WSL tmux is available and passes the create/read/send/read cycle. A non-interactive background shell is not a proven substitute when `write_to_process` fails. If every lane is unavailable, verify only the non-interactive lanes and mark the TUI lane unsupported or unverified with the exact blocker.
