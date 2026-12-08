---
id: "DESIGN-OVERVIEW"
type: "design"
status: "draft"
lifecycle: "draft"
title: "apm-packages 全体設計マップ"
created: "2026-11-20"
updated: "2026-11-20"
owners: []
relations:
  source:
    - "docs/knowledge/apm-packages-repository-architecture.md"
    - "docs/specs/registry3-corpus-completeness.md"
    - "docs/adr/docs-corpus-overview-index.md"
  changes:
    added: []
    modified: []
    deleted: []
    renamed: []
    moved: []
    generated: []
  realizes:
    - "SPEC-03511zkIMO084wf7ChTry1"
  supersedes: []
---

# apm-packages 全体設計マップ

この overview は `apm-packages` リポジトリのグローバル設計マップ。
詳細設計文書を作成する前に必ずここを読み、対象サブシステムの責務境界と
単一権威の配置を確認する。実装・契約の一次記録は
`docs/knowledge/apm-packages-repository-architecture.md`
（`KNOW-035115C5pHmJrioPNtzTUy`）を参照。

## Context

APM（Agent Package Manager）エコシステム向けのパッケージ群を
モノレポで開発・配布する。消費者（複数のエージェントハーネス）は
`apm install` 経由で primitive（skills / agents / prompts /
instructions / hooks）を取得するため、リポジトリ内の変更は「配布物
契約」の変更である。

## Scope

### In Scope

- `packages/<name>/` 配布単位の設計境界
- `scripts/<name>/` ビルドワークスペースと generated 出力の責務分離
- ルート `apm.yml` の marketplace / targets / devDependencies 宣言構造
- `pstack-devin` の byte-pinned upstream 配布パイプライン
- `doc-driven-dev` のグラフ駆動ドキュメント基盤

### Out of Scope

- 各パッケージ内部の skill ロジック詳細（各パッケージの AGENTS.md /
  個別設計文書が正本）
- apm CLI 自体の設計（上流 `github:microsoft/apm` の責務）
- 消費側リポジトリ（code-knowledge 等）の運用設計

## Components and Boundaries

| コンポーネント | 責務 | 単一権威 |
| --- | --- | --- |
| ルート `apm.yml` | marketplace 宣言・targets・dogfooding devDependencies | ファイル自体 |
| `packages/<name>/apm.yml` | パッケージ契約（name/version/targets/deps） | 各 manifest |
| `packages/<name>/.apm/` | shipped primitives（SKILL.md・references・graphs は authored） | 各 skill |
| `scripts/<name>/src/` | 実行時 TypeScript ソース | ワークスペース |
| `packages/<name>/.apm/**/scripts/*.js` | 配布 JS（生成物、手編集禁止） | ビルド出力 |
| `packages/pstack-devin/upstream.yml` | 上流 pin の唯一権威 | `upstream.commit` |
| `packages/pstack-devin/overlay.yml` | 上流置換の許可リスト | `allow_overwrite:` |
| `packages/pstack-devin/devin-plugin/` | git-tracked 生成プラグインツリー | ビルド + provenance |
| `.worktreeinclude` / `.gitignore` | 生成資産の worktree 伝播契約 | 相互同期が必須 |

## Data and Control Flow

1. **消費フロー**: 消費者 `apm.yml` → `apm install` →
   `apm_modules/` ストア → ターゲット別デプロイ
   （`.agents/` `.claude/` `.codex/` `.cursor/` `.github/` 等、
   すべて gitignored）。
2. **パッケージ開発フロー**: `scripts/<name>/src` で TS 編集 →
   `pnpm --dir scripts/<name> build|test` → 配布 JS を
   `packages/<name>/.apm/` へ再生成 → `apm install` で消費側反映。
3. **pstack-devin 更新フロー**: upstream watch workflow →
   `apply:update <sha>`（pin refs + lockfile + devin-plugin 再生成 +
   verify を atomic に 1 commit）→ review PR。main 直 push /
   silent retry なし。
4. **ドキュメントフロー**: `doc-driven-dev-graph` が Graph Definition
   を権威として durable Markdown → Graph State → route → delegate を
   駆動。plan/task は Execution Store（`.apm/state/`、Git 管理外）。

## Non-Functional Constraints

- 生成物（`devin-plugin/`、`apm.lock.yaml`、配布ディレクトリ）は
  手編集禁止。変更は生成元へ戻す。
- `provenance.json` に時間依存値を入れない（byte-identical 再現性）。
- README/AGENTS は `.ja` 兄弟版と同一変更内で同期。
- mise pin（node/pnpm/python/uv/apm）経由のみでツール実行
  （`mise exec --`）、`minimum_release_age = 7d` の供給網遅延窓。

## Risks and Trade-offs

- 生成物と authored の境界が多い → 誤った手編集は drift 検知
  （journal / provenance / check-generated）で捕捉される設計。
- pstack-devin の byte-pin は上流変更追従を遅らせる代わりに完全な
  再現性と監査可能性を得ている（週次 watch が追従責務）。
- dogfooding（ルート devDependencies が全ローカルパッケージ）により
  破壊的変更は即座に自身へ影響する → 各パッケージ AGENTS の検証
  コマンドが防御線。

## Deferred Design Concerns

- 各パッケージの個別詳細設計文書（現在 overview のみ）— 必要時に
  `new_design.js` で作成し、この一覧に index 経由で到達可能にする。

## Verification Notes

- [x] `doc_status.js lint` で `missing-overview` / `missing-index`
      finding が出力されないこと
- [ ] 新規パッケージ追加時に marketplace ブロック・`.worktreeinclude`・
      `.gitignore` の整合を目視確認すること
