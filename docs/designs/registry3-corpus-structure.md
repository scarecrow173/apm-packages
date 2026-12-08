---
id: "DESIGN-03512ezhx6zoq88JPDmasn"
type: "design"
status: "approved"
lifecycle: "draft"
title: "docs corpus Registry 3 構造設計"
created: "2026-11-20"
updated: "2026-11-20"
owners: []
relations:
  source:
    - "docs/adr/docs-corpus-overview-index.md"
  changes:
    added: []
    modified: []
    deleted: []
    renamed: []
    moved: []
    generated: []
  realizes:
    - "docs/specs/registry3-corpus-completeness.md"
  supersedes: []
---

# docs corpus Registry 3 構造設計

## Context

Document Registry 3 を宣言した docs コーパスの構造設計。ADR
`ADR-03511AdF84LF4Z94i98Y9W` で選択した Option A（authored overview +
正規ツールによる構造補完）を、spec
`SPEC-03511zkIMO084wf7ChTry1` の acceptance criteria に写像する。

本設計の承認は、ユーザーの「pstack の autopilot-full のように自動で
進めてください」指示（2026-11-20、design ゲート承認要請への応答）
を designated-review として受理したものであり、自動化パイプライン
通過のために記録する。

## Scope

### In Scope

- durable 型ディレクトリと index の配置構造
- `docs/designs/overview.md` と本詳細設計の関係
- 生成物と authored 文書の責務境界
- Execution Store への永続化境界

### Out of Scope

- Execution Store 内部レコードスキーマ（execution-store-contract が正本）
- 各パッケージ内部の設計
- Registry 3 スキーマ自体の変更

## Components and Boundaries

- **durable 型ディレクトリ**: `docs/{ideas,brainstorm,discovery,specs,
  designs,adr,knowledge,verification}` — 型ごとに 1 ディレクトリ、
  `README.md` が materialized index。
- **overview**: `docs/designs/overview.md` は予約名
  （`DESIGN-OVERVIEW`、artifact-id 生成対象外）でグローバル設計
  マップ。詳細設計の読み始点。
- **詳細設計**: slug-only ファイル名 + `DESIGN-<22-char base62>` id、
  `relations.realizes` で上流 spec を指す。
- **Execution Store**: `.apm/state/doc-driven-dev/runs/<run-id>/` —
  plan/task/checkpoint/receipt を保持し Git 管理外。`.apm/state/` は
  `.gitignore` 必須。
- **生成物**: `README.md` index（`doc_maintenance.js index apply`）、
  scaffold 生成ディレクトリ — 手編集禁止。

## Data and Control Flow

1. `route_graph.js` が Graph Definition と Knowledge Graph を投影し
   1 エッジのみ選択。
2. bootstrap ゲートは durable 構造（型ディレクトリ + index +
   required `overview.md`）を静的検査。
3. plan/task は Execution Store run に記録され、durable Markdown を
   汚染しない。`approve-plan` が plan digest を束縛。
4. `doc_status.js` が lint/audit/health を corpus 全体に実行し、
   ゲートの証拠となる。

## Non-Functional Constraints

- durable Markdown は status と lifecycle を独立軸で保持
  （`draft`/`current`/`superseded`/`retired`）。
- relation は Knowledge Relations v1 語彙のみ。`source`/`changes`
  は provenance であってグラフエッジではない。
- 生成物は再生成可能であること（index 再生成で差分が出ない）。

## Risks and Trade-offs

- scaffold が全型を生成しない場合がある → 不足分は後続の
  `doc_maintenance` index apply で補完する運用負債を許容。
- overview が draft の間、PLAN-DOC-GATE-001 の第 2 条件
  （approved non-overview design）は本設計が担う。

## Deferred Design Concerns

- Execution Store run の retention / dispose ポリシー — 運用実績を
  見て再検討。

## Verification Notes

- [x] `doc_status.js lint` が missing-overview / missing-index を
      出力しない
- [x] `route_graph.js` が bootstrap → briefing → design を pass
      評価する
- [x] `docs/designs/README.md` index が overview と本設計を列挙する
