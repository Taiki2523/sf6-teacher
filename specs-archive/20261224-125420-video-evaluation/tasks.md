# Tasks: 対戦動画からの行動の評価

**Input**: `specs/20261224-125420-video-evaluation/` の設計文書

**Prerequisites**: [plan.md](plan.md)、[spec.md](spec.md)、[research.md](research.md)、[data-model.md](data-model.md)、[contracts/cli.md](contracts/cli.md)

**Tests**: plan.md の方針に従い、合成した画素と一時フォルダで確かめる。

## Phase 1: Setup

- [x] T001 `package.json` の `engines` を 22.18 以降にし、開発用の依存、`package-lock.json`、`tsconfig.json`、`.gitignore` を整える
- [x] T002 `harness/checks` に型の検査と `tests/video.test.mts` を登録し、`.github/workflows/verify.yml` の Node.js の条件と `npm ci` を直す
- [x] T003 [P] `README.md`、`docs/development.md` の Node.js の前提を直す

## Phase 2: Foundational

- [x] T004 `skills/sf6-coach/scripts/analyze-video.mts` に色の分類、メーターの有無の確認、状態の並びの復元を作る（research.md R4、data-model.md「状態の並び」の `frame`、`p1`、`p2`、`break`）
- [x] T005 `tests/video.test.mts` で、折り返し、止まったコマ、上書きされる数字、最初に戻る場合、メーターがない場合を確かめる
- [x] T006 手元の録画で、2.5Mbps と15Mbps の読み取りが画面の数値と一致することを確かめる。合わなければ先へ進まない

## Phase 3: User Story 1 - 録画を渡して、直す点を知る (P1)

**Goal**: 候補と必要な画像から、良かった点、直す点、次の練習を返す

**Independent Test**: 判定が分かっているリプレイで、場面、時刻、判定を見比べる

- [x] T007 [US1] `skills/sf6-coach/scripts/analyze-video.mts` に候補の抽出を作る（data-model.md「候補」の `id`、`time`、`kind`、`result`、`advantage`、`wait`、`startup`、`late`、`unknown`）
- [x] T008 [US1] 同じファイルに引数、ffmpeg の探索、動画の情報、画像の切り出し、失敗の理由を作る（contracts/cli.md）
- [x] T009 [US1] `tests/video.test.mts` で候補の数値と CLI の失敗を確かめる
- [x] T010 [US1] `skills/sf6-coach/references/動画の評価.md` に、準備、送信の説明、左右の確認、判定の基準、結果の形を書く
- [x] T011 [US1] `skills/sf6-coach/SKILL.md` と `agents/openai.yaml` に入口を加える

## Phase 4: User Story 2 - 確認した判定を練習記録に残す (P2)

**Goal**: 確認した判定だけを、本人の報告と分けて残す

**Independent Test**: 一時的な保管庫で1件を訂正して保存する

- [x] T012 [US2] `skills/sf6-coach/references/動画の評価.md` に、確認、訂正、記録の形、再評価の手順を書く（data-model.md「練習記録の節」）
- [x] T013 [P] [US2] `skills/sf6-coach/references/技術別診断.md`、`成長評価.md` と `skills/sf6-setup/assets/vault/AGENTS.md` の回数の決まりをそろえる

## Phase 5: User Story 3 - 記録から動画を開いて見返す (P3)

**Goal**: 動画を安全にコピーし、記録からリンクする

**Independent Test**: 保存した記録のリンクから再生し、Git の対象に動画がないことを確かめる

- [x] T014 [US3] `skills/sf6-coach/scripts/save-video.mts` を作る（contracts/cli.md、data-model.md「保存した動画」）
- [x] T015 [US3] `tests/video.test.mts` で、対象外の確認、重複、同名、10GB の超過、元の動画が変わらないことを確かめる
- [x] T016 [US3] `skills/sf6-setup/assets/vault/_gitignore` に `/動画/` を加え、作成済みの保管庫で了承を得る手順を `動画の評価.md` に書く

## Phase 6: Polish

- [x] T017 `README.md`、`CHANGELOG.md`、`package.json` の `version`、`tests/content.test.js` を直す
- [x] T018 [P] `harness/public_audit.py` と `tests/test_public_audit.py` で `動画` フォルダを本人の記録として検出する
- [x] T019 Windows の CI で検証する
- [x] T020 [quickstart.md](quickstart.md) を実機で行い、結果を PR に記録する（4、8、9は会話では未確認。普段の利用で確かめる）

## Phase 7: Convergence

- [x] T021 `skills/sf6-coach/references/動画の評価.md` の記録の形に、動画を残した場合の時刻付きリンクを加える。実機で再生を確認できたため per US3/AC1、Assumptions「時刻を押してその場面から再生する機能」 (partial)
- [x] T022 `skills/sf6-coach/agents/openai.yaml` の説明に動画の評価を加える per T011、FR-009 (partial)
- [x] T023 `skills/sf6-coach/scripts/analyze-video.mts` の `wakeup` に `selfStun` を加え、`動画の評価.md` で全候補を結果に出す。Claude と Codex の計3回の評価で、起き上がりに反撃された同じ1場面が抜けたため per FR-008、SC-001 (partial)

## Dependencies

T001〜T003 → T004〜T006 → US1 → US2 → US3 → Phase 6。US3 のスクリプト（T014、T015）は T002 の後なら単独で進められる。

並行の例: T003 と T004、T013 と T014。

## Implementation Strategy

US1 だけで価値があるので、T011 までで一度、録画を使って判定を確かめる。
