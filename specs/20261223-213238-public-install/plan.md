# Implementation Plan: ほかの人が導入して使い始められるようにする

**Branch**: `feat/public-install` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/20261223-213238-public-install/spec.md`

## Summary

GitHub から `npx` の1コマンドで3つのスキルを導入できるようにし、README を利用者向けに書き直す。導入スクリプトは今の `bin/install.js` を使い、失敗時の復元と案内の表示を加える。スキルと保管庫のひな形から作者の環境に依存する記述をなくす。ライセンスと更新履歴を加え、公開してよいかを判断できる点検の手段と記録を用意する。

## Technical Context

**Language/Version**: JavaScript（CommonJS、Node.js 18 以降）、Windows PowerShell 5.1、Python 3.9 以上（開発用の点検だけ）、Markdown

**Primary Dependencies**: 実行時の依存パッケージはなし。導入に npm の `npx` と Git を使う

**Storage**: ファイルだけ。`<ホーム>/.claude/skills` と `<ホーム>/.agents/skills`

**Testing**: `node:test`、`harness/verify.ps1`、quickstart.md の手動確認

**Target Platform**: Windows

**Project Type**: スキル集と、その導入用 CLI

**Performance Goals**: 前提ソフトがそろった状態から、10分以内に導入を終えられる

**Constraints**: 1コマンド、書き換え0か所。npm 10、11、12 で動く。`.ps1` は ASCII だけ。利用者の保管庫を変更しない

**Scale/Scope**: スキル3つ、導入先2か所、利用者向け文書2つ（README、更新履歴）

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 設計前 | 設計後 | 根拠 |
|---|---|---|---|
| I. 全キャラ共通を保つ | 適合 | 適合 | ひな形の変更は案内文だけ。例には特定のキャラのルールや記録を入れない |
| II. Windows だけで完結する | 適合 | 適合 | 利用者と開発者の手順は PowerShell で動く。`.ps1` は変更しない見込み |
| III. 利用者のデータを守る | 適合 | 適合 | 置き換えの条件を保ち、失敗時の復元を加える。保管庫には触れない |
| IV. Claude と Codex の両方で使える | 適合 | 適合 | 両方の置き場に入れ、両方で通し確認を行う。版を `1.0.0` に上げる |
| V. 検証の結果を正直に扱う | 適合 | 適合 | 自動で確かめられない項目は手動の手順に分け、未実施なら理由を記録する |
| 技術上の制約: Node.js 18 以降 | 適合 | 適合 | npm 10、11、12 で導入コマンドの動作を確認し、下限を変えずに済む |

違反はない。

## Project Structure

### Documentation (this feature)

```text
specs/20261223-213238-public-install/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── installer-cli.md
│   └── readme.md
├── checklists/
│   └── requirements.md
├── audit.md             # 公開前の点検で作る
└── tasks.md             # $speckit-tasks で作る
```

### Source Code (repository root)

```text
README.md                          # 利用者向けに書き直す
LICENSE                            # 新規: MIT
CHANGELOG.md                       # 新規
package.json                       # 版、license、files
bin/install.js                     # 復元、--link の制限、Windows の確認、案内の表示
docs/development.md                # 新規: README から移す開発者向けの説明
skills/
├── sf6-setup/
│   ├── SKILL.md                   # 例のパス、最初の保管庫の作成先
│   └── assets/vault/
│       ├── AGENTS.md              # スキルが見つからないときの案内
│       └── docs/Obsidian運用メモ.md # 見た目の変更と、スキルの場所の案内
└── sf6-task/references/
    └── DESIGN-LICENSE.txt         # 新規: 元資料の許諾文
tests/                             # 新規
├── install.test.js
├── content.test.js
└── vault.test.js
harness/
├── checks                         # テストの登録、検証コマンドの記載先の変更
└── public_audit.py                # 新規: 公開前の点検
```

**Structure Decision**: 今の構成を保ち、利用者向けの文書をルートに、開発者向けの説明を `docs/` に置く。`tests/` は `package.json` の `files` に含めず、利用者には配らない。

## 実装の順序と注意

1. テストを先に書き、今の `bin/install.js` の守るべき動作（編集済みを飛ばす、リンク先に触れない）を固定する。
2. `bin/install.js` を直す。目印のファイルの形式は変えない。変えると、導入済みの環境で「別のスキル」と判定される。
3. スキルとひな形の文を直す。動作に関わる手順は変えない（FR-021）。
4. README、開発者向け文書、ライセンス、更新履歴を書く。
5. 点検用のスクリプトを書き、点検の結果を記録する。
6. quickstart.md の手順で確かめる。通し確認は作者の今の環境で行い、スキルを入れたことのない環境での確認は、マージ後の別の PC で行う。

`docs/specs/` への反映とアーカイブは、`AGENTS.md` の「仕様のライフサイクル」に従い、同じ PR で行う。

## Complexity Tracking

違反がないため、記載しない。
