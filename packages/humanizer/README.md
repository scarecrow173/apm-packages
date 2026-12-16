# humanizer

An APM aggregator package that installs [blader's Humanizer Skill](https://github.com/blader/humanizer) directly from the upstream GitHub repository as a Git dependency. The Skill rewrites English prose so it sounds like the writer while preserving what the text says.

The upstream `SKILL.md` is not vendored into this repository. The package does not depend on `doc-driven-dev`.

## Installation

Via the marketplace:

```bash
apm marketplace add scarecrow173/apm-packages
apm install humanizer@apm-packages
```

Or declare the monorepo package in your project's `apm.yml`:

```yaml
dependencies:
  apm:
    - scarecrow173/apm-packages/packages/humanizer#main
```

Then run `apm install`. APM deploys the upstream Skill into the target's native skills directory (with APM 0.33.0 and the `agent-skills` target, `.agents/skills/humanizer/`).

## Upstream dependency and updates

The package's `apm.yml` declares the upstream repository as a Git dependency. It points at `skills/humanizer` so consumers receive only the upstream Skill, not the repository's plugin packaging assets:

```yaml
dependencies:
  apm:
    - git: https://github.com/blader/humanizer.git
      path: skills/humanizer
      alias: humanizer
```

APM pins a resolved Git commit in its lockfile. **A plain reinstall does not necessarily refresh the upstream commit.** To fetch current refs, run this in the consuming project:

```bash
apm update
```

Use `apm update --yes` in unattended automation. Projects requiring periodic upgrades can schedule that command in their own CI. This aggregator does not maintain a vendored copy or a custom upstream synchronization job.

## Provenance and licensing

- Upstream author: [blader](https://github.com/blader)
- Canonical source: [blader/humanizer](https://github.com/blader/humanizer)
- Upstream Skill license: [MIT](https://github.com/blader/humanizer/blob/main/LICENSE)
- This aggregator's manifest license: MIT

The upstream Skill is fetched directly on installation. For current content and history, refer to the upstream repository.
