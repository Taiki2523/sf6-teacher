# Implementation Plan: 対戦動画からの行動の評価

**Branch**: `feat/video-evaluation` | **Date**: 2026-12-24 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/20261224-125420-video-evaluation/spec.md`

## Summary

録画のフレームメーターを ffmpeg と Node.js で読み取り、対空、確定反撃、起き上がりと起き攻めの候補を AI なしで求める。AI は候補の一覧と必要な画像だけを見て判定する。本人が確認した判定を練習記録に残し、保管庫の `動画` フォルダのコピーへリンクする。方式の根拠は [research.md](research.md) に置く。

## Technical Context

**Language/Version**: TypeScript（`.mts`、変換なしで実行）、Node.js 22.18 以降

**Primary Dependencies**: ffmpeg と ffprobe（利用者が導入）。開発用に `typescript` と `@types/node`

**Storage**: 保管庫の Markdown と `動画` フォルダ。画像は保管庫の外の一時フォルダ

**Testing**: `node --test` と `tsc --noEmit`。合成した画素を使う

**Target Platform**: Windows 10 以降、Windows PowerShell 5.1

**Project Type**: Claude と Codex 用のスキル

**Performance Goals**: 約100秒の動画を2分以内に読み取る（Linux の試作で23秒以内）

**Constraints**: AI に渡す画像は既定で12枚以下。コマの画像をファイルに残さず、順に処理する

**Scale/Scope**: 1回に1試合。画面比 16:9、毎秒60コマ、メーターは標準の位置

## Constitution Check

| 原則 | 判定 | 理由 |
|---|---|---|
| I. 全キャラ共通 | 適合 | 技名をスクリプトに入れない。本人の技は `キャラ設定.md` と保管庫のフレーム表で確かめる |
| II. Windows だけで完結 | 適合 | Node.js と Windows 版 ffmpeg だけを使う。新しい `.ps1` は作らない |
| III. 利用者のデータを守る | 適合 | 元の動画を変えず、作成済みの `.gitignore` は了承を得て変える。消す機能を持たない |
| IV. 両方で使える | 適合 | 動画を直接読む機能に頼らない。`version` を上げる |
| V. 検証を正直に扱う | 適合 | 未確認の点を research.md と quickstart.md に示した |

技術上の制約の「Node.js 18 以降」は、サポートの終了と TypeScript の採用に合わせ、憲章 1.1.0 で「22.18 以降」に改定する。

設計後の再確認: 違反なし。

## Project Structure

### Documentation (this feature)

```text
specs/20261224-125420-video-evaluation/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/cli.md
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

```text
skills/sf6-coach/
├── SKILL.md                       # 動画を渡されたときの入口を加える
├── references/動画の評価.md        # 判定の基準、画像の見方、記録と保存の手順
├── references/技術別診断.md        # 対空の回数の決まりに、動画で数えた分の例外を加える
├── references/成長評価.md          # 動画からの推定の扱いを加える
└── scripts/
    ├── analyze-video.mts          # 読み取り、候補、画像の切り出し
    └── save-video.mts             # 確認とコピー
skills/sf6-setup/assets/vault/_gitignore  # /動画/ を加える
tests/video.test.mts               # 読み取り、候補、保存
tsconfig.json、package-lock.json    # 型の検査（配布物には含めない）
harness/checks                     # テストと型の検査を登録する
.github/workflows/verify.yml       # Node.js の版の固定と npm ci
README.md、CHANGELOG.md、package.json、docs/development.md  # Node.js の前提も更新する
docs/specs/                        # 完了時に、本人の確認後に反映する
```

**Structure Decision**: 新しいスキルを作らず `sf6-coach` に加える。評価の後の記録、次の練習の提案、Git への保存が `sf6-coach` の役割で、分けると手順が重複するため。

## 実装の順序

1. Node.js の前提の更新と、型の検査の準備
2. メーターの読み取りと、色の意味の確定。ここで数値が合わなければ、先へ進まず方式を見直す
3. 候補の抽出と画像の切り出し
4. 評価の手順書と `sf6-coach` の入口（User Story 1）
5. 確認後の記録（User Story 2）
6. 動画の保存とリンク（User Story 3）
7. README、更新履歴、版、実機での確認
