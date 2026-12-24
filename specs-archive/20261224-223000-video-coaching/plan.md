# Implementation Plan: 動画の評価を練習と対策につなげる

**Branch**: `feat/video-coaching` | **Date**: 2026-12-24 | **Spec**: [spec.md](spec.md)

## Summary

`sf6-coach` にある動画の評価を、専用のスキル `sf6-video` に移す。同じスクリプトで体力バーも読み、体力の減りと地上の技の結果を候補に加える。手順書に、必須の入力、決まった形の結果、反映先を加える。

## Technical Context

**Language/Version**: TypeScript（`.mts`、変換なし）、Node.js 22.18 以降

**Primary Dependencies**: 今と同じ ffmpeg と ffprobe。追加なし

**Testing**: `node --test`、`tsc`。合成した画素と、手元の録画3試合

**Target Platform**: Windows 10 以降、Windows PowerShell 5.1

**Performance Goals**: 約100秒の動画を2分以内に読む。動画を読む回数は1回のまま

**Constraints**: 画像は1試合20枚と、歩きの一覧5枚以下

## 調査で分かったこと

- 体力バーは 1920x1080 の画面で、1P が x 170〜865、2P が x 1055〜1750、y 64〜96 にある。飛んだキャラが途中を隠し、背景に似た色が出るので、位置ごとの決まった色と比べ、最も外側に残る部分を端とする。隠れた一瞬を減ったと読まないよう、後の1.5秒の値と合わせて決める。
- 体力バーとメーターを1回の ffmpeg で読むには、2つの範囲を切り出して縦に並べる。
- 発生の前が動ける状態で、相手がやられ中でも空中でもない技を、地上の技とする。持続の間に相手が行動不能になれば「触れた」、触れずに自分が行動不能になれば「反撃された」とする。
- ガードとヒットはメーターの色では分けられない。直後に相手の体力が減ればヒット、減らなければ「触れた」のままにする。ガードでも体力が減ることがあるので、小さな減りではヒットとしない。

## Constitution Check

| 原則 | 判定 | 理由 |
|---|---|---|
| I. 全キャラ共通 | 適合 | 技名とキャラ固有の内容をスキルに入れない |
| II. Windows だけで完結 | 適合 | 新しい道具を加えない |
| III. 利用者のデータを守る | 適合 | 確認の前に何も変えず、前の記録も自動で変えない |
| IV. 両方で使える | 適合 | `agents/openai.yaml` も用意し、`version` を上げる |
| V. 検証を正直に扱う | 適合 | 実機で確かめていない項目を残さず示す |

## Project Structure

```text
skills/sf6-video/
├── SKILL.md                    # 入力、評価、結果の形、反映
├── agents/openai.yaml
├── references/判定の基準.md     # 候補の読み方と画像の見方
├── references/結果の反映.md     # 反映先ごとの書き方、動画の保存
└── scripts/analyze-video.mts、save-video.mts   # sf6-coach から移す
skills/sf6-coach/SKILL.md       # 動画の依頼を sf6-video へ送る
```

**Structure Decision**: 前回は手順の重複を避けて `sf6-coach` に入れた。今回は入力と結果の形が増え、呼び出しやすさも求められたので分ける。Git の保存、成長評価、技術別診断は `sf6-coach` の文書へリンクし、複製しない。

## 契約の変更

`analyze-video.mts` の結果に次を加える。既存の `scenes` は変えない。

| 項目 | 内容 |
|---|---|
| `rounds` | `end`、`winner`（`self` か `opponent`）。体力がなくなって終わったラウンドだけ |
| `damage` | `time`、`player`（`self` か `opponent`）、`lost`（最大体力に対する%）、`left`（残り%）。続けて減った分は1件にまとめる |
| `pokes` | `time`、`player`、`startup`、`result`（`touch`、`whiff`、`punished`） |
| `neutral` | 連続技とダウンを除いた立ち回りの区間（始まりと終わりの秒） |
| `coverage.unreadableLife` | 両者の体力を読めなかった区間 |

`--shots` は1回20枚までにする。`--walk <始まり-終わり,…>` は、2秒ごとに立ち位置4コマと本人の入力履歴を並べた一覧を、最大5枚（60秒）作り、`sheets` に `file` と `blocks`（各組の始まりの秒）を返す。`save-video.mts` に `--clips <秒,秒>` を加え、場面の2秒前から4秒後までを `<動画名>_<分>m<秒>s.mp4` に切り出す。保存先は `動画/<動画名>/` とする。`--tidy` は直下の動画を同じ形に移し、`moved` と `skipped` を返す。
