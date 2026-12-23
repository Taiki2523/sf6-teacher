# Implementation Plan: コンボ練習の成功回数を左右別に記録する

**Branch**: `feat/side-success-rate` | **Date**: 2026-12-24 | **Spec**: [spec.md](spec.md)

**Input**: `specs/20261224-040500-side-success-rate/spec.md`

## Summary

「今日のタスク」の画面で、コンボの成功回数を1P側と2P側に分けて入力し、報告文にも左右別に出す。記録の書き方、苦手な側の判断、比べ方は `sf6-coach` の参照文書1つにまとめる。保管庫のひな形とデータの形式は変えないので、作成済みの保管庫でも、スキルの更新だけで使える。

## Technical Context

**Language/Version**: HTML、CSS、JavaScript（ブラウザでそのまま動くもの）、Windows PowerShell 5.1（変更なし）、日本語の手順書（Markdown）

**Primary Dependencies**: なし

**Storage**: 入力内容はブラウザの localStorage、記録は保管庫の Markdown

**Testing**: `node:test`（Node.js 18 以降）、ブラウザでの表示の確認、Claude と Codex での会話の確認

**Target Platform**: Windows 11 のブラウザ、Claude Code、Codex

**Project Type**: AI エージェント用のスキル

**Performance Goals**: コンボ1件の左右の結果を30秒以内で入力できる

**Constraints**: オフラインで開ける1枚の HTML。更新前の入力と、作成済みの記録を失わない

**Scale/Scope**: 1日のタスクは数件。変更するスキルは `sf6-task` と `sf6-coach`

## Constitution Check

| 原則 | 判定 | 理由 |
|---|---|---|
| I. 全キャラ共通を保つ | 適合 | 側の名前と決まりは全キャラ共通。キャラの技名は例にも加えない |
| II. Windows だけで完結する | 適合 | `.ps1` は変えない。テストは Node.js と PowerShell だけで動く |
| III. 利用者のデータを守る | 適合 | 更新前の入力を残し、以前の記録を書き換えない。作成済みの保管庫を自動で変えない |
| IV. Claude と Codex の両方で使える | 適合 | 決まりを共通のスキルに置き、両方で会話を確かめる。版を 1.1.0 に上げる |
| V. 検証の結果を正直に扱う | 適合 | 自動で確かめられない会話と使い心地は、手順を分けて結果を報告する |

設計後の再確認: すべて適合。例外はない。

## Project Structure

### Documentation (this feature)

```text
specs/20261224-040500-side-success-rate/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/task-page-and-records.md
├── quickstart.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
skills/sf6-task/
├── SKILL.md                      # count_label の説明と、報告文の読み方
├── assets/template.html          # 左右の入力欄、報告文、誤りの表示
└── references/DESIGN.md          # 左右の入力欄の部品
skills/sf6-coach/
├── SKILL.md                      # 優先順に苦手な側を加え、決まりを参照する
└── references/
    ├── 左右別の記録.md           # 新規。書き方、判断、比べ方
    └── 成長評価.md               # 左右別の決まりを参照する
tests/task-page.test.js           # 新規
harness/checks                    # テストを登録する
README.md、CHANGELOG.md、package.json
```

**Structure Decision**: 今の構成を保つ。`skills/sf6-task/scripts/build-task.ps1` と `skills/sf6-setup/` は変えない。

## 設計の要点

1. 左右の欄は、タスクに `combo` と `count_label` の両方があるときに出す（R1）。
2. 回数の組（1P側、2P側、向きは未報告）を同じ部品で作り、入力、誤りの判定、報告文を組ごとに行う。コンボ以外のタスクは、今の1組と文言のまま通す（R2、R3）。
3. 記録と提案の決まりは `左右別の記録.md` を正とし、ほかの文書には書き写さない（R4〜R6）。
4. 永続仕様は、完了時に `docs/specs/` へ「練習の入力と記録」の文書として加える。

## Complexity Tracking

該当なし。
