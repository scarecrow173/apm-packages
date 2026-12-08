# Local history integration verification — issue `#282`

Date: 2026-12-08. Upstream pin: `ecaecf2a4bcdf75d2e0ebfcd3a20dcdbcb2320a8`.

This record covers the overlay contract that connects history-dependent upstream
workflows to the bounded Devin Local history reader. It does not claim raw
transcript equivalence. The adapter contract lives in
`devin-plugin/docs/harness/devin/session-history.md` after regeneration.

## Current-pin transcript reference inventory

Search root: generated `devin-plugin/` at the pinned upstream tree. The search
covered `skills/`, `playbooks`, `references/`, and user docs for
`agent-transcripts`, `~/.cursor/projects`, and transcript-specific uses.

| Reference | Disposition |
| --- | --- |
| `docs/harness/claude-code.md:57` | Claude-adapter-only path mapping. It is not the Devin adapter of record, but the inventory records it because it names transcript paths. |
| `devin-plugin/README.md` `/automate-me` description | User-facing summary of automate-me transcript mining. Covered by the automate-me row; no separate behavior. |
| `skills/automate-me/SKILL.md:3` frontmatter | Activation description transcript reference. Covered by the automate-me row; no additional evidence requirement. |
| `skills/reflect/SKILL.md:3` frontmatter | Activation description transcript reference. Covered by the reflect row; no additional evidence requirement. |
| `skills/recall/SKILL.md:17-23` | Partially adaptable. Use `list`, `search`, then selected `get`; verify current PR/issue/git state separately. Search misses do not prove absence. |
| `skills/automate-me/SKILL.md:31-33` | Partially adaptable. Use minimum in-scope `list`/`search`/`get` evidence, never raw transcripts in subagents, and require user approval before edits. |
| `skills/poteto-mode/playbooks/session-pickup.md:5` | Partially adaptable. Use `list` plus selected `get`; carry state forward without starting or resuming the old session. |
| `skills/reflect/SKILL.md:13` | Partially adaptable. Prefer the visible current conversation; use `get` only for a known in-scope active session and mark incomplete input partial. |
| `skills/poteto-mode/playbooks/eval.md:22` | Partial. `events` and `subagents` provide bounded evidence, but cannot prove complete transcript adherence or blinding. |
| `skills/no-prose/SKILL.md:40,46` | Present in this pin. Same partial boundary as eval; zero-contamination certification is unavailable without a sanitized full export. |
| `skills/show-me-your-work/SKILL.md:57-72` | Partial. Bounded events/subagents can support an audit, but complete transcript matching is unverified. |
| `skills/poteto-mode/playbooks/worktree-cleanup.md:3-5` and `skills/poteto-mode/scripts/worktree-audit.sh:72-116` | Transcript-scan portion unsupported. The upstream script reads Cursor JSONL files; absence of that evidence must not authorize deletion. |
| `skills/create-verification-skill/SKILL.md:20` | Generic terminal transcript wording, not a Cursor JSONL transcript dependency. No mapping required. |
| `docs/guide/07-overnight.md` and `docs/guide/09-make-it-yours.md` | Informational references to the same workflow behavior. No separate adapter row required beyond the underlying skills. |

No transcript-dependent upstream file was edited. The overlay adds a Devin-only
adapter document and changes the adapter-of-record path row.

## Fixture validation in this Devin Local session

A synthetic SQLite fixture was built through the repository fixture helpers in
the actual Windows Devin Local session. It contained one in-scope session with
a topic-bearing user message, an assistant decision message, a `run_subagent`
call/result correlation, one completed read event, and one subagent head. The
validation copied only counts and envelope metadata.

| Command path | Result |
| --- | --- |
| recall/list | exit 0, stderr 0 bytes, `status: ok`, `complete: true`, 1 item |
| recall/search | exit 0, stderr 0 bytes, `status: ok`, `complete: true`, 2 items |
| session-pickup/get | exit 0, stderr 0 bytes, `status: ok`, `complete: true`, 2 items |
| eval/events | exit 0, stderr 0 bytes, `status: ok`, `complete: true`, 1 item |
| eval/subagents | exit 0, stderr 0 bytes, `status: ok`, `complete: true`, 1 item |

Interpretation: the fixture proves the adapter command sequence can support
recall, session pickup, automate-me evidence gathering, and the eval evidence
probe. It does not prove a complete eval, complete reflect input, or raw
no-prose audit; those remain partial by contract.

## Real Windows database smoke validation

The same commands were run against the real default Windows Devin database for
workspace `G:/repositry/apm-packages`. No session identifier, title, snippet,
path, payload, or row content was copied into this record. Only counts and
envelope metadata were retained.

| Command | Result |
| --- | --- |
| `list` | exit 0, stderr 0 bytes, valid envelope, `status: ok`, `complete: false`, 1 item, 2 warnings |
| `search` | exit 0, stderr 0 bytes, valid envelope, `status: ok`, `complete: false`, 5 items, 4 warnings |
| `get` | exit 0, stderr 0 bytes, valid envelope, `status: ok`, `complete: false`, 5 items, 1 warning |
| `events` | exit 0, stderr 0 bytes, valid envelope, `status: ok`, `complete: false`, 0 items, 2 warnings |
| `subagents` | exit 0, stderr 0 bytes, valid envelope, `status: ok`, `complete: false`, 5 items, 3 warnings |

The live warnings are the required behavior, not hidden failures: the adapter
must surface partial, capped, or ambiguous evidence. No cross-workspace search,
permission bypass, raw transcript export, or home-directory glob was used.

## Failure-boundary evidence

Existing query tests cover empty databases, missing optional tables, schema
mismatch, invalid arguments, row input caps, redaction, workspace scoping, and
permission/error envelopes. The adapter contract requires history-only
degradation when the database, Node SQLite support, schema, or permissions are
unavailable.

## Deterministic validation at the integrated head

Validated after rebasing onto the merged `#281` head:

- `build`: 644 generated files, upstream tree `345e9e6a7408d5ef3c5467b141ca678be1854231`.
- `verify`: pass. `check-generated` reported the same 644 files and tree; safety scan 644 files, 0 findings; compat audit 641 files, 819 findings, 0 unknowns; link check 0 broken and 0 unresolved; role registry 0 unknown and 0 dead; L3 pack match; 228/228 tests passed.
- `lint:md`: 0 issues.

## Remaining partial or unavailable claims

- `eval` and `no-prose` cannot certify complete transcript adherence, every
  file open, zero contamination, or blinding from this bounded reader.
- `reflect` cannot claim a whole-transcript read unless the visible current
  conversation already supplies that evidence or the user provides a sanitized
  export.
- `show-me-your-work` transcript audit remains partial for the same reason.
- `worktree-cleanup` cannot use the upstream transcript scan's newest-chat
  evidence on Devin.
- macOS/Linux runtime behavior remains unverified in this Windows session.
