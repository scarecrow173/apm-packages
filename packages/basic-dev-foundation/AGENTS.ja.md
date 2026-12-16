# AGENTS.ja.md

このファイルは、`packages/basic-dev-foundation` 配下で作業する agent 向けのガイドです。

## Package Role

`basic-dev-foundation` は、基礎的な Git workflow と technical writing support をまとめる dependency-only aggregator です。[apm.yml](./apm.yml) を正本として扱ってください。

対象は、Git workflow の基本と baseline writing support に絞ります。conventional commit、branch naming、commit messaging、repository history understanding、日本語 technical writing、英語 prose humanizing が主な範囲です。

## 関連 Package

この package は、専門化された aggregator family の一部です。

- `github-automation` — CI/CD と PR 運用
- `visualization` — 図解とドキュメント視覚化ツール
- `security-governance` — セキュリティレビューとガバナンス
- `agent-intelligence` — AI 能力と評価

## Editing Rules

- `README.md` と `README.ja.md` の意味と構造を同期する。
- `AGENTS.md` と `AGENTS.ja.md` の意味と構造を同期する。
- この directory に実体がない local skill、agent、prompt、instruction、MCP server は説明しない。
- `apm.yml` の dependencies を変更した場合は、同じ変更で両方の README も更新する。
- この package は基礎的な Git workflow と writing workflow に絞って保つ。

## Monorepo sibling dependencies

`../japanese-tech-writing` と `../humanizer` の参照は意図的です。APM 0.33.0 では、relative sibling path が local path install と remote virtual-subdirectory consumer の両方で機能する実用的な形式です。`git: parent` は local path dependency から継承できず、full remote ref では unreleased の sibling changes を拾えません。`apm pack` はこの package を単体で pack する場合に local path dependency を拒否します。dependency form を変える前に、この packaging 制約を考慮してください。

## Validation

この package は dependency-only package です。documentation だけを変更した後は、利用できる場合にこの directory で以下を実行します。

```powershell
apm compile --dry-run
```

`apm compile --validate` は install 済みまたは local の APM content を必要とします。この package が `apm.yml` と documentation files だけの状態であれば、local `.apm/` content がないことを package bug と扱わず、validation は対象外として報告してください。
