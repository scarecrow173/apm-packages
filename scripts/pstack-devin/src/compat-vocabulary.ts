export type TokenClass =
  | "supported"            // maps to a real Devin tool/param
  | "alternative"          // mapped to a documented workaround
  | "skip"                 // intentionally not performed; must be said aloud
  | "error"                // required by the workflow but impossible on Devin — stop, don't pretend
  | "unavailable-external" // external skill not installable on Devin (cursor-team-kit)
  | "devin-only";          // our own overlay additions — never flagged

export interface VocabEntry {
  pattern: RegExp;   // matched case-insensitively per line
  label: string;     // stable identifier asserted by devin.md contract test
  cls: TokenClass;
  note: string;      // one-line rationale surfaced in audit output
}

export const VOCABULARY: VocabEntry[] = [
  // --- Tool names (upstream skill bodies use Cursor names) ---
  { pattern: /\bTask\b(?!\s*force)/i, label: "tool:Task", cls: "supported", note: "→ run_subagent" },
  { pattern: /AskQuestion|AskUserQuestion/i, label: "tool:AskQuestion", cls: "supported", note: "→ ask_user_question (parent only)" },
  { pattern: /TodoWrite/i, label: "tool:TodoWrite", cls: "supported", note: "→ todo_write" },
  { pattern: /subagent_type/i, label: "field:subagent_type", cls: "supported", note: "→ run_subagent profile" },
  { pattern: /generalPurpose/i, label: "value:generalPurpose", cls: "supported", note: "→ subagent_general" },
  { pattern: /readonly/i, label: "field:readonly", cls: "supported", note: "true→subagent_explore, false→subagent_general" },
  { pattern: /run_in_background/i, label: "field:run_in_background", cls: "supported", note: "→ is_background" },
  { pattern: /\bread_subagent\b/i, label: "tool:read_subagent", cls: "supported", note: "→ read_subagent" },
  { pattern: /\bagent_id\b/i, label: "field:agent_id", cls: "supported", note: "→ read_subagent agent_id / resume" },
  { pattern: /\bresume\b/i, label: "field:resume", cls: "supported", note: "→ run_subagent resume param" },
  { pattern: /file_attachments/i, label: "field:file_attachments", cls: "alternative", note: "list paths inline in task brief" },
  { pattern: /environment:\s*["']?cloud/i, label: "field:environment:cloud", cls: "error", note: "no Devin cloud subagent for local plugins" },
  { pattern: /environment:\s*["']?local/i, label: "field:environment:local", cls: "supported", note: "omit — default" },
  { pattern: /cloud_base_branch/i, label: "field:cloud_base_branch", cls: "alternative", note: "instruct worker to check out branch" },
  // --- Cursor-only features ---
  { pattern: /Automations?\b|update_state|webhook|routine wakeup/i, label: "feature:automations", cls: "skip", note: "Cursor-only; state it and skip" },
  { pattern: /Bugbot/i, label: "feature:bugbot", cls: "alternative", note: "forge-cmd triage when check exists; skip setup/wait" },
  { pattern: /SendToUser/i, label: "feature:sendtouser", cls: "error", note: "secrets must not transit the agent — refuse" },
  { pattern: /cloud (agent|VM|dashboard|machine)|environment:\s*"cloud"/i, label: "feature:cloud-agent", cls: "error", note: "no equivalent; error when mandatory, skip when optional" },
  // --- External skills (cursor-team-kit — not Devin-installable) ---
  { pattern: /\bdeslop\b/i, label: "extskill:deslop", cls: "unavailable-external", note: "cursor-team-kit; fallback = plain-words pass" },
  { pattern: /control-cli/i, label: "extskill:control-cli", cls: "unavailable-external", note: "cursor-team-kit; invoke it when visible, otherwise use the Orca terminal, Devin exec/write_to_process/get_output, or WSL tmux contract" },
  { pattern: /control-ui/i, label: "extskill:control-ui", cls: "unavailable-external", note: "cursor-team-kit; Devin lane = Orca embedded browser, then browser_tab, then existing repo browser automation, else report unsupported or unverified" },
  // --- Host-mediated control lanes introduced by the overlay ---
  { pattern: /orca terminal|orca-terminal/i, label: "host:orca-terminal", cls: "alternative", note: "host-qualified Orca terminal lane; preferred when ORCA_CLI_COMMAND or the resolved Orca CLI is usable" },
  { pattern: /wsl tmux|wsl-tmux/i, label: "host:wsl-tmux", cls: "alternative", note: "host-qualified Windows fallback through existing WSL tmux; never install it for a probe" },
  { pattern: /orca embedded browser|orca-browser/i, label: "host:orca-browser", cls: "alternative", note: "host-qualified Orca embedded browser lane; preferred when ORCA_CLI_COMMAND or the resolved Orca CLI is usable" },
  // --- Devin-local control surfaces introduced by the overlay ---
  { pattern: /browser_tab/i, label: "devin-only:browser-tab", cls: "devin-only", note: "conditional Devin Desktop browser-control surface; probe the live schema before use" },
  { pattern: /testing_agent/i, label: "devin-only:testing-agent", cls: "devin-only", note: "optional only when locally available; never required for Local control-ui" },
  { pattern: /computer-use/i, label: "devin-only:computer-use", cls: "devin-only", note: "GUI-control skill, not a browser_tab substitute for accessibility or DOM evidence" },
  // --- Paths/settings ---
  { pattern: /agent-transcripts|~\/\.cursor\/projects/i, label: "path:cursor-transcripts", cls: "alternative", note: "→ bounded local-sessions SQLite adapter; raw/full transcript audit stays partial or unverified" },
  { pattern: /~?\.?\/\.cursor\/|~\/\.cursor/i, label: "path:.cursor", cls: "alternative", note: "map to Devin equivalents per paths table" },
  { pattern: /\.cursor-plugin/i, label: "path:.cursor-plugin", cls: "alternative", note: "→ .devin-plugin/plugin.json" },
  { pattern: /~\/\.claude|\.claude-plugin|CLAUDE\.md|AskUserQuestion|isolation:\s*"worktree"|pstack-models\.md/i, label: "devin-only:claude-adapter", cls: "devin-only", note: "claude-code.md adapter content — not ours to adapt" },
  // --- Added from real-tree audit (upstream usages the seed missed) ---
  { pattern: /\bGrep\b/i, label: "tool:Grep", cls: "supported", note: "→ grep (docs/harness/claude-code.md:13, skills/reflect/references/*-reviewer.md)" },
  { pattern: /\bGlob\b/i, label: "tool:Glob", cls: "supported", note: "→ find_file_by_name (docs/harness/claude-code.md:13)" },
  { pattern: /\bBash\b/i, label: "tool:Bash", cls: "supported", note: "→ exec (docs/harness/claude-code.md:13,21)" },
  { pattern: /\bShell\b/, label: "tool:Shell", cls: "supported", note: "→ exec (skills/reflect/references/*-reviewer.md 'Shell, Grep, MCP')" },
  { pattern: /`Read`/, label: "tool:Read", cls: "supported", note: "→ read (claude-code.md:12, reflect reviewers transcript checks)" },
  { pattern: /`Agent`/, label: "tool:Agent", cls: "devin-only", note: "Claude-side tool name in claude-code.md — adapter target, not ours" },
  { pattern: /`Skill`/, label: "tool:Skill", cls: "devin-only", note: "Claude-side tool name in claude-code.md — adapter target, not ours" },
  { pattern: /["'`]general-purpose["'`]/, label: "value:general-purpose", cls: "devin-only", note: "Claude subagent_type value in claude-code.md — not Devin-facing" },
  { pattern: /["'`]Explore["'`]/, label: "value:Explore", cls: "devin-only", note: "Claude subagent_type value in claude-code.md — not Devin-facing" },
  { pattern: /\bis_background\b/i, label: "field:is_background", cls: "supported", note: "→ is_background runtime param; invalid in profile frontmatter" },
  { pattern: /\bMCPs?\b/i, label: "feature:mcp", cls: "alternative", note: "MCP availability is env-dependent on Devin; parent performs lookups or the step says so" },
  { pattern: /custom modes?/i, label: "feature:custom-mode", cls: "skip", note: "Cursor-only feature (README.md:106, docs/guide/01-setup.md)" },
  { pattern: /\/loop\b/i, label: "feature:loop", cls: "skip", note: "Cursor /loop command (README.md:108, poteto-help/references/prompting.md)" },
  { pattern: /\/plugin\s+(marketplace|install|update)|claude plugin update/i, label: "feature:plugin-install", cls: "alternative", note: "Cursor/Claude plugin CLI — Devin install path differs (README.md:24-28)" },
  { pattern: /api2\.cursor\.sh/i, label: "feature:cursor-api", cls: "skip", note: "Cursor automations backend endpoint (claude-code.md:64, make-bot-ui/SKILL.md:39)" },
  { pattern: /\b\/?pstack:/i, label: "name:pstack-prefix", cls: "supported", note: "same /pstack:<name> and pstack:<agent> namespacing on Devin" },
  { pattern: /\bclaude-(?:opus|sonnet|haiku|fable)[\w*-]*|\bclaude-\*/i, label: "value:claude-slug", cls: "supported", note: "→ model: on the spawning profile, or inherit-parent" },
  { pattern: /\bgemini-[\w*-]+/i, label: "value:gemini-slug", cls: "alternative", note: "non-Devin slug → pstack-inherit profile; say the slug could not be pinned" },
  { pattern: /inherit-parent/i, label: "value:inherit-parent", cls: "supported", note: "→ pstack-inherit profile / parent model" },
  { pattern: /\bAGENTS\.md\b/i, label: "path:agents-md", cls: "supported", note: "generic instructions file — Devin reads AGENTS.md natively" },
  // --- Backticked CamelCase prose identifiers — not harness tool names ---
  { pattern: /\bReturnType\b/, label: "prose:return-type", cls: "devin-only", note: "TS utility type in a type-level table (skills/typescript-best-practices/SKILL.md:26, references/patterns.md:303)" },
  { pattern: /\bNoDeadlock\b/, label: "prose:no-deadlock", cls: "devin-only", note: "TLA+ predicate name (skills/statechart/SKILL.md:27 and scripts/test/corpus/*/report.md)" },
  { pattern: /\bPeleError\b/, label: "prose:pele-error", cls: "devin-only", note: "pele renderer error class (skills/statechart/references/render.md:3)" },
  { pattern: /\b(?:UserId|OrderId)\b/, label: "prose:branded-ids", cls: "devin-only", note: "branded-type examples (skills/principle-type-system-discipline/SKILL.md:11)" },
  { pattern: /\bDerivedData\b/, label: "prose:derived-data", cls: "devin-only", note: "Xcode cache directory name (skills/poteto-mode/playbooks/worktree-cleanup.md:8)" },
  { pattern: /\b(?:BranchFold|CustomAxiom|EquationArms|ErrorTactic|InlineSubproof|NativeDecide|TermMode|WithSorry)\b/, label: "prose:lean-corpus-names", cls: "devin-only", note: "Lean fixture module/type identifiers in generated corpus reports (skills/statechart/scripts/test/lean-corpus/*/report.md)" },
];
