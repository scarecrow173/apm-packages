---
id: "SPEC-03511zkIMO084wf7ChTry1"
type: "spec"
status: "proposed"
lifecycle: "draft"
title: "docs corpus を Document Registry 3 完備状態に整備"
created: "2026-11-20"
updated: "2026-11-20"
owners: []
relations:
  source:
    - "docs/knowledge/apm-packages-repository-architecture.md"
  changes:
    added: []
    modified: []
    deleted: []
    renamed: []
    moved: []
    generated: []
  supersedes: []
---

# docs corpus を Document Registry 3 完備状態に整備

## What Should Be Built

`docs/` コーパスを Document Registry 3 の構造要件を満たす完備状態にする。
具体的には required file `docs/designs/overview.md`（グローバル設計
マップ）を実質的な内容で作成し、未作成の durable 型ディレクトリと
index を正規ツールで補完して、`doc_status.js lint` の構造系
blocking finding を 0 にする。

## Why Now

`docs/.doc-driven-dev/schema.json` で Document Registry 3 が宣言済み
だが、コーパスは scaffold 直後で required file が欠けており、
`doc_status.js lint` が `missing-overview`（error）と複数の
`missing-index`（warning）を報告している。doc-driven-dev-graph の
design ノードは overview 前提で動作するため、このギャップを残すと
後続の全設計フローが gate に阻まれる。

## Users and Value

このリポジトリで doc-driven-dev を運用するエージェントとメンテナ。
設計作業の開始ゲート（overview 存在 + approved design 要件）が
正常に評価され、lint がコーパス構造を正として報告できる状態になる。

## Scope

### In Scope

- `docs/designs/overview.md` の作成（システム全体の設計マップとして
  実質的な内容。`KNOW-035115C5pHmJrioPNtzTUy` のアーキテクチャ記録を
  入力とする）
- 未作成の durable 型ディレクトリ（`docs/brainstorm/`）の scaffold
- 各 durable 型ディレクトリの `README.md` index 実体化
  （`doc_maintenance.js index apply`）

### Out of Scope

- 既存パッケージ・実装コードへの変更
- spec / ADR / knowledge 以外の型の新規コンテンツ執筆
- Execution Store（`.apm/state/`）内の状態変更

## Requirements

- `overview.md` は front matter（Registry 3 契約: id / type / status /
  lifecycle / title / created / updated / owners / relations）を持ち、
  `type: "design"` で作成すること。
- `overview.md` はグローバル設計マップの役割として、本リポジトリの
  3 層構造・配布モデル・主要サブシステム（pstack-devin パイプライン、
  doc-driven-dev）を概観する内容であること。
- index の実体化は正規ツール（`scaffold_docs.js` または
  `doc_maintenance.js index apply`）で行い、生成ファイルを手編集
  しないこと。

## Acceptance Criteria

- [ ] `docs/designs/overview.md` が存在し、`doc_status.js` の front
      matter チェックを通過する
- [ ] `doc_status.js lint` に `missing-overview` error が出力されない
- [ ] 全 durable 型ディレクトリ（ideas / brainstorm / discovery /
      specs / designs / adr / knowledge / verification）に index が
      存在し、`missing-index` finding が出力されない
- [ ] `route_graph.js --focus <artifact>` が `bootstrap` ゲートを
      pass として評価する

## Deferred Design Concerns

- <!-- concern | reason | re-engagement trigger | risk if ignored -->

## Sources and Relations

- `docs/knowledge/apm-packages-repository-architecture.md` — リポジトリ
  構造の一次記録（overview.md 執筆の根拠資料）
- `doc_status.js lint` レポート（missing-overview error / missing-index
  warnings）
- `packages/doc-driven-dev/AGENTS.md` — design ノードの overview-first
  契約
