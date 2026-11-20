---
id: "ADR-03511AdF84LF4Z94i98Y9W"
type: "adr"
status: "proposed"
lifecycle: "draft"
title: "docs corpus 整備: overview/index の作成方式"
created: "2026-11-20"
updated: "2026-11-20"
owners: []
relations:
  source:
    - "docs/specs/registry3-corpus-completeness.md"
    - "docs/knowledge/apm-packages-repository-architecture.md"
  changes:
    added: []
    modified: []
    deleted: []
    renamed: []
    moved: []
    generated: []
  decides-for:
    - "SPEC-03511zkIMO084wf7ChTry1"
    - "DESIGN-03512ezhx6zoq88JPDmasn"
  supersedes: []
metadata:
  adr:
    decision-makers: []
    consulted: []
    informed: []
---

# docs corpus 整備: overview/index の作成方式

## Context and Problem Statement

Document Registry 3 宣言済みの docs コーパスで required file
`docs/designs/overview.md` が欠け、`doc_status.js lint` が error を
報告している。`scaffold_docs.js` は durable 型ディレクトリと index
を生成するが overview.md は生成しないため、overview の中身と残ギャップ
（`docs/brainstorm/` 未作成、index 未実体化）をどう埋めるかを決める
必要がある。

## Decision Drivers

* overview.md はグローバル設計マップであり、stub では後続の全設計
  フローの参照基盤にならない
* index・ディレクトリ構造は生成物であり、手編集はドリフトを生む
* `KNOW-035115C5pHmJrioPNtzTUy`（リポジトリアーキテクチャ記録）が
  執筆根拠として既に存在する

## Considered Options

* Option A — authored overview + 正規ツールによる構造補完
* Option B — 最小 stub の overview を手書きで作成
* Option C — `scaffold_docs.js` を拡張して overview を生成させる

## Decision Outcome

Chosen option: "Option A — authored overview + 正規ツールによる構造補完",
because overview は設計マップとして実質的な内容を要求される唯一の
人間向け文書であり、知識記録が既にあるため根拠ある執筆が可能。
一方 index・ディレクトリは機械生成物であり `scaffold_docs.js` /
`doc_maintenance.js index apply` に任せるのが責務境界として正しい。

### Consequences

* Good, because overview は実質内容を持ち、index 系は生成系統を通して
  再現可能になる。
* Good, because 「生成物はツールで作る」という不変条件を最初から
  満たせる。
* Bad, because overview の内容は手執筆のためレビュー負荷が残る。

### Confirmation

`doc_status.js lint` で `missing-overview` error と `missing-index`
warning が 0 になること、`route_graph.js` が bootstrap ゲートを
pass として評価することで確認する。

## Implementation Plan

* Affected paths: `docs/designs/overview.md`、`docs/brainstorm/`、
  各 durable 型ディレクトリの `README.md`
* Patterns to follow: `docs/knowledge/` の Registry 3 front matter
  契約、`new_design.js` が要求する overview-first 構造
* Patterns to avoid: 生成 index の手編集、overview の stub 化、
  scaffold 以外の独自ディレクトリ作成
* Dependencies or configuration: `new_design.js`、`scaffold_docs.js`、
  `doc_maintenance.js index apply`

## Verification

* [ ] `node .agents/skills/doc-status/scripts/doc_status.js lint` で
      missing-overview / missing-index findings が 0
* [ ] `route_graph.js --focus <artifact>` で bootstrap ゲート pass
* [ ] `docs/designs/overview.md` が `type: "design"` の Registry 3
      front matter を持つ

## Pros and Cons of the Options

### Option A — authored overview + 正規ツールによる構造補完

* Good, because 人間が読む唯一の文書だけに執筆コストを集中できる。
* Good, because 既存の知識記録を根拠にできる。
* Bad, because 執筆とレビューの工数が発生する。

### Option B — 最小 stub の overview を手書きで作成

* Good, because lint error は即座に消える。
* Bad, because stub は設計マップとして機能せず、後続フローが実質
  情報なしの文書を前提に動く。
* Bad, because 後で必ず書き直す二度手間になる。

### Option C — `scaffold_docs.js` を拡張して overview を生成させる

* Good, because 再現可能でコーパス初期化が完全自動になる。
* Bad, because リポジトリ固有情報を scaffold が持たないため生成物は
  結局 stub になる。
* Bad, because 上流パッケージ（doc-driven-dev）のツール改修は
  本リポジトリの責務範囲外で、1 回限りの整備に対して過剰。

## More Information

- `docs/knowledge/apm-packages-repository-architecture.md` —
  overview 執筆の根拠となるアーキテクチャ記録
- `docs/specs/registry3-corpus-completeness.md` — 本決定が従う spec
