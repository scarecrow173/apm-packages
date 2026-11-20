---
id: "KNOW-035115C5pHmJrioPNtzTUy"
type: "knowledge"
status: "confirmed"
lifecycle: "draft"
title: "apm-packages リポジトリアーキテクチャ"
created: "2026-11-20"
updated: "2026-11-20"
knowledge_kind: "architecture"
owners: []
relations:
  source:
    - "apm.yml"
    - "packages/pstack-devin/apm.yml"
    - "packages/pstack-devin/upstream.yml"
    - "packages/pstack-devin/AGENTS.md"
    - "packages/doc-driven-dev/AGENTS.md"
    - "packages/recommended-dev-suite/apm.yml"
    - ".worktreeinclude"
    - ".github/workflows/pstack-devin-upstream.yml"
    - "mise.toml"
  changes:
    added: []
    modified: []
    deleted: []
    renamed: []
    moved: []
    generated: []
  informs: []
  explains: []
  supersedes: []
---

# apm-packages リポジトリアーキテクチャ

## Summary

`apm-packages` は APM パッケージのモノレポ型 marketplace index であり、
`packages/<name>/` 配布単位、`scripts/<name>/` TypeScript ビルド
ワークスペース、ルート `apm.yml` の marketplace 宣言の 3 層で構成される。
消費者は `apm install` で各ハーネス向けディレクトリへ primitive を
デプロイし、生成物はすべて Git 管理外になる。

## Details

### 3 層構造

1. **`packages/<name>/` — 配布単位（13 パッケージ）**
   - `apm.yml` が唯一の契約面: name / version / targets /
     dependencies / devDependencies / scripts。
   - `.apm/` 配下に shipped primitive（`skills/`、`agents/`、
     `prompts/`、`instructions/`、`hooks/`）を置く。primitive を持たない
     aggregator（`basic-dev-foundation`、`recommended-dev-suite`）は
     dependency-only bundle で、外部 repo の skill を ref pin で束ねる。
   - `README.md`/`README.ja.md`、`AGENTS.md`/`AGENTS.ja.md` は
     構造と意味を同期させるルール（リポジトリ規約 §2）。
   - 外部依存を持つパッケージは `apm.lock.yaml` を同階層に持ち、
     `apm install` でのみ再生成する（手編集禁止）。

2. **`scripts/<name>/` — ビルド/テスト ワークスペース（5 つ）**
   - `doc-driven-dev`（build + test + lint:md）、
     `pstack-devin`（TS CLI ツールチェーン）、
     `github-issue-handoff` / `review-protocol`（test + lint:md）、
     `steer-enterprise-web-research`（build + test）。
   - ルートに `package.json` / `pnpm-workspace.yaml` は存在せず、
     各ディレクトリは独立した pnpm プロジェクト。実行は
     `pnpm --dir scripts/<name> <script>`。
   - 所有境界: 実行時 TypeScript ソースを `scripts/<name>/src/` で
     編集し、パッケージ build が `packages/<name>/.apm/skills/*/scripts/`
     の配布 JS を再生成する。生成 JS の手編集は禁止。SKILL.md・
     references・graph YAML など public contract の配布物は
     `packages/` 側で直接編集する。

3. **ルート `apm.yml` — consumer manifest + marketplace 宣言**
   - `targets`: codex / copilot / cursor / claude / windsurf /
     agent-skills の 6 harness。
   - `devDependencies.apm`: 全 13 ローカルパッケージを `./packages/*`
     で自己消費（dogfooding）。加えてローカル MCP サーバとして
     `mise`（stdio, `MISE_EXPERIMENTAL=1`）と `serena` を宣言。
   - `marketplace`: owner（scarecrow173）、`versioning.strategy:
     lockstep`、カテゴリ付き 13 パッケージエントリ、出力先として
     `.claude-plugin/marketplace.json`（claude）と
     `.agents/plugins/marketplace.json`（codex）。

### デプロイ/消費モデル

- `apm install` は primitive をターゲット別ディレクトリへ展開する:
  `.agents/`、`.claude/`、`.codex/`、`.cursor/`、`.github/`、
  `.windsurf/`、`.mcp.json` など。これらは `.gitignore` の
  "apm install generated deployment outputs" ブロックで管理外。
- `apm_modules/` はインストールストア（依存の実体）。
- `.worktreeinclude` は上記 gitignored 資産を新規 git worktree へ
  コピーする宣言リストであり、`.gitignore` ブロックと同期させる。
  資産のない worktree では `mise install` → `apm install` で再生成。
- `mise` がツールチェーンを pin（`mise.toml` + `mise.lock`）:
  node 24.22.1 / pnpm 11.28.7 / python / uv / apm 0.33.0 /
  serena-agent。`minimum_release_age = "7d"` と
  `UV_EXCLUDE_NEWER = "1 week"` がサプライチェーン遅延窓。
  mise shim は PATH から除外されているため、管理下コマンドは
  `mise exec -- <command>` で実行する。

### pstack-devin パイプライン（最も制約の強いサブシステム）

上流 `cursor/plugins` の `harness/pstack/claude-code` を Devin CLI へ
byte-pinned 配布する生成パイプラインで、fork しない。

- **Pin 権威**: `packages/pstack-devin/upstream.yml` の
  `upstream.commit` が唯一の真実。`apm.yml` の devDependencies ref と
  `apm.lock.yaml` の `resolved_commit` は常にこれと一致しなければ
  ならない。pin 移動は
  `pnpm --dir scripts/pstack-devin run apply:update <sha>` か
  週次 workflow（`.github/workflows/pstack-devin-upstream.yml`、
  月曜 00:00 UTC）経由のみ。単独の pin ファイル編集は禁止。
- **Overlay**: `overlay/` が authored 差分、`overlay.yml` の
  `allow_overwrite:` だけが上流ファイル置換を許可する。それ以外の
  overlay パスは追加専用。allowlist 拡張はポリシー変更。
- **生成物**: `packages/pstack-devin/devin-plugin/` は git-tracked
  生成ツリー。`provenance.json` にタイムスタンプを入れず、同一入力→
  バイト同一出力を保証。実行ビットは Windows
  （`core.fileMode=false`）のため `git update-index --chmod=+x` で
  index へ記録し、`provenance.executables` と一致させる。
- **検証**: `pnpm --dir scripts/pstack-devin` の `test`、
  `lint:md`、`check-generated`、`audit:compat`。
- workflow は update branch + review PR のみ作成し、main push / 自動
  merge / サイレントリトライをしない（失敗は可視な red run）。
  `concurrency.cancel-in-progress: false` で apply 途中の kill を防ぐ。

### doc-driven-dev（最大パッケージ）

- `.apm/skills/` 配下に 19 skill。公開エントリポイントは
  `doc-driven-dev-graph` で、Graph Definition が唯一の実行権威
  （フェーズラベルは概念的注記）。
- 4 層: Execution Graph（`graphs/` の node/edge/condition/delegate
  宣言）、Knowledge Graph（durable Markdown の id/type/status/関係）、
  Graph State（毎ターンの投影）、Dynamic Task Graph（選択 run の
  読み取り専用投影）。
- Document Registry 3: durable 型は idea / brainstorm / discovery /
  spec / design / adr / knowledge / verification。`plan`/`task` は
  execution-bound（`.apm/state/doc-driven-dev/runs/<run-id>/` 配下の
  Git 管理外 Execution Store）。`test-spec`/`impl`/`exp` は
  migration-only legacy 形式。
- design ゲートはチェーン所有権モデル: `docs/designs/overview.md` の
  存在に加え、non-overview design が `status: approved` かつ
  `relations.realizes` → 対象 spec、さらに ADR の `decides-for` が
  その design を指す必要がある（spec だけを指す ADR では不通過）。
- 実行時ソースは `scripts/doc-driven-dev/src/skills/`（TypeScript）。
  build が配布 JS を再生成する。

### 境界と不変条件

- **生成物と authored の境界**: `devin-plugin/`、`apm.lock.yaml`、
  ターゲット配布ディレクトリ、registry/lockfile 類は生成物で
  手編集禁止。変更は生成元（overlay、apm.yml、ビルド）へ戻す。
- **言語同期**: README/AGENTS の `.ja` 兄弟版は同一変更内で同期。
- **単一権威**: upstream pin（`upstream.yml`）、パッケージ契約
  （各 `apm.yml`）、marketplace（ルート `apm.yml`）、Execution
  authority（`doc-driven-dev-graph` の Graph Definition）のように、
  各情報に正本を 1 つ持たせる設計が一貫している。
- `.github/agents/`・`.github/instructions/` は Copilot 向け
  デプロイ出力（apm install 由来）であり、reviewer 系エージェントが
  そこに配置される。

## Applies To

- ルート `apm.yml` / `apm.lock.yaml` / `mise.toml` / `.worktreeinclude`
- `packages/` 全パッケージの編集・追加作業
- `scripts/` 配下のビルド/テストワークスペース
- `.github/workflows/pstack-devin-upstream.yml` の pin 更新経路

## Source

- `apm.yml`（targets / devDependencies / marketplace ブロック）
- `packages/pstack-devin/{apm.yml,upstream.yml,AGENTS.md}` — pin 権威
  と生成物ルール
- `packages/doc-driven-dev/AGENTS.md` — 4 層と Registry 3 / Execution
  Store 契約
- `packages/recommended-dev-suite/apm.yml` — aggregator の依存束ね
- `.worktreeinclude`、`.github/workflows/pstack-devin-upstream.yml`、
  `mise.toml`、各 `scripts/<name>/package.json`
