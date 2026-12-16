# basic-dev-foundation

`basic-dev-foundation` は、AI 支援開発で使う Git workflow 管理と基礎的な technical writing support をまとめる APM aggregator です。

この package は dependency-first です。独自の local skill、agent、prompt、MCP server は追加せず、Git 操作と基礎 package を束ねます。

## 対象範囲

この package は、AI 支援開発で使う Git workflow の基本要素を対象にします。conventional commit、branch naming、commit message、repository history understanding が主な範囲です。あわせて、日本語 technical writing と英語 prose humanizing の基礎的な writing skill を含みます。

## Dependencies

正本は [apm.yml](./apm.yml) です。現在の dependencies は以下です。

- `../japanese-tech-writing`
- `../humanizer`
- `microsoft/apm/packages/apm-guide`
- `github/awesome-copilot/skills/git-commit`
- `github/awesome-copilot/skills/conventional-branch`
- `github/awesome-copilot/skills/commit-message-storyteller`
- `github/awesome-copilot/skills/repo-story-time`
- `github/awesome-copilot/skills/editorconfig`

2 つの repo-local writing package は relative sibling path として宣言しています。APM はこの monorepo 内では local path として解決し、remote consumer から使われる場合は同じ remote repository と ref の package へ展開します。

## 関連 Package

その他の開発需要については、以下を参照してください。

- `github-automation` — CI/CD と PR ダッシュボード
- `visualization` — 図解とドキュメント視覚化
- `security-governance` — セキュリティレビューとガバナンス
- `agent-intelligence` — AI 評価と文脈理解

## Maintenance

この package は、基礎的な Git workflow と writing workflow に絞って保守してください。意見の強い process workflow、重い methodology bundle、team 固有の practice は `recommended-dev-suite` またはそれぞれの package に分けます。
