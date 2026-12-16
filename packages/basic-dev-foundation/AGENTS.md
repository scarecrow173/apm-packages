# AGENTS.md

This file guides agents working under `packages/basic-dev-foundation`.

## Package Role

`basic-dev-foundation` is a dependency-only aggregator for foundational Git workflow and technical writing support. Treat [apm.yml](./apm.yml) as the source of truth.

It should stay focused on Git essentials and baseline writing support: conventional commits, branch naming, commit messaging, repository history understanding, Japanese technical writing, and English prose humanizing.

## Related Packages

This package is part of a family of specialized aggregators split from the original monolithic basic-dev-foundation:
- `github-automation` — CI/CD and PR operations
- `visualization` — Diagram and documentation tools
- `security-governance` — Security review and governance
- `agent-intelligence` — AI capabilities and evaluation

## Editing Rules

- Keep `README.md` and `README.ja.md` synchronized in meaning and structure.
- Keep `AGENTS.md` and `AGENTS.ja.md` synchronized in meaning and structure.
- Do not describe local skills, agents, prompts, instructions, or MCP servers unless they actually exist in this directory.
- When changing dependencies in `apm.yml`, update both READMEs in the same change.
- Keep this package focused on foundational Git and writing workflows.

## Monorepo sibling dependencies

The `../japanese-tech-writing` and `../humanizer` references are intentional. With APM 0.33.0, relative sibling paths are the practical form that works both for local path installs and remote virtual-subdirectory consumers: `git: parent` cannot inherit from a local path dependency, and full remote refs would not pick up unreleased sibling changes. `apm pack` rejects local path dependencies when packing this package standalone; treat that as a packaging limitation to consider before changing the dependency form.

## Validation

This is a dependency-only package. After documentation-only edits, run this command from this directory when available:

```powershell
apm compile --dry-run
```

`apm compile --validate` requires installed or local APM content. If this package still has only `apm.yml` and documentation files, report that validation is not applicable instead of treating the missing local `.apm/` content as a package bug.
