# humanizer

英文を、その文章を書いた人らしい表現に整える [blader 氏の Humanizer Skill](https://github.com/blader/humanizer) を、APM の Git 依存として導入する aggregator パッケージです。

Skill 本体はこのリポジトリにコピーしません。正本は upstream リポジトリの `SKILL.md` です。`doc-driven-dev` への依存はありません。

## インストール

マーケットプレイス経由:

```bash
apm marketplace add scarecrow173/apm-packages
apm install humanizer@apm-packages
```

または、利用するプロジェクトの `apm.yml` に直接指定:

```yaml
dependencies:
  apm:
    - scarecrow173/apm-packages/packages/humanizer#main
```

登録後は `apm install` を実行します。APM は upstream の Skill を対象ランタイムの Skill ディレクトリ（APM 0.33.0 の `agent-skills` ターゲットでは `.agents/skills/humanizer/`）に展開します。

## 依存関係と更新

このパッケージの `apm.yml` には、次の Git URL 依存を宣言しています。upstream リポジトリには plugin packaging 用の asset も含まれるため、consumer には Skill 本体だけが入るように `skills/humanizer` を参照します。

```yaml
dependencies:
  apm:
    - git: https://github.com/blader/humanizer.git
      path: skills/humanizer
      alias: humanizer
```

APM のロックファイルは解決したコミットを固定します。**upstream の変更は再インストールだけでは必ずしも取り込まれません。** 最新の参照を取り込む際は、利用側プロジェクトで次を実行します。

```bash
apm update
```

CI など非対話環境では `apm update --yes` を使えます。定期的に更新したいプロジェクトは自身の CI で実行してください。このパッケージ独自の upstream 複製・同期ジョブはありません。

## 出典とライセンス

- 原著者: [blader](https://github.com/blader)
- 正本: [blader/humanizer](https://github.com/blader/humanizer)
- upstream Skill のライセンス: [MIT](https://github.com/blader/humanizer/blob/main/LICENSE)
- この aggregator のマニフェスト: MIT

upstream Skill はインストール時に直接取得されます。更新履歴と内容は upstream リポジトリを参照してください。
