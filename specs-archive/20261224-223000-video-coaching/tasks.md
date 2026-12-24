# Tasks: 動画の評価を練習と対策につなげる

**Input**: [spec.md](spec.md)、[plan.md](plan.md)

## Phase 1: Setup

- [x] T001 スクリプトと手順書を `skills/sf6-video/` に移し、`agents/openai.yaml`、テスト、README、文書の参照を直す per FR-018
- [x] T002 `tests/install.test.js` のスキルの一覧に `sf6-video` を加える

## Phase 2: User Story 2 - 地上戦も含めて、負けた原因を知る (P1)

- [x] T003 [US2] `analyze-video.mts` でメーターと体力バーを1回で読み、`damage` と `unreadableLife` を求める per FR-004
- [x] T004 [US2] `pokes` を求める per FR-005、FR-006
- [x] T005 [US2] `tests/video.test.mts` に、体力の減り、回復、読めない区間、触れた・空振り・反撃された、の確認を加える
- [x] T006 [US2] 手元の3試合で SC-001 と SC-002 を確かめる。満たさなければ先へ進まない
- [x] T007 [US2] `references/判定の基準.md` に、地上戦の見方、画像20枚の配分、推定の書き方を加える per FR-007〜FR-009

## Phase 3: User Story 1 - 試合の情報を確かめてから評価する (P1)

- [x] T008 [US1] `SKILL.md` に必須の入力と聞き方を書く per FR-001〜FR-003

## Phase 4: User Story 3 - 決まった形の結果を受け取る (P2)

- [x] T009 [US3] `SKILL.md` に結果の形と、直す点の5項目を書く per FR-010〜FR-012

## Phase 5: User Story 4 - 結果が対策と課題に反映される (P2)

- [x] T010 [US4] `references/結果の反映.md` に、反映先ごとの条件と書き方、動画の保存、コミットのまとめ方を書く per FR-013〜FR-017
- [x] T011 [US4] `sf6-coach` の `SKILL.md` と `成長評価.md` を、新しい入口と反映先に合わせる

## Phase 6: Polish

- [x] T012 `tests/content.test.js`、`README.md`、`CHANGELOG.md`、`version` を直す
- [x] T016 [US4] `save-video.mts` に短い動画の切り出しを加え、記録の形と前の記録の直し方を書く per FR-019
- [x] T017 [US2] `attacks` で、途中から色が変わる技（アーマー、弾無敵）も数え、テストを加える per FR-005
- [x] T018 [US2] `neutral` と `--walk` を加え、歩きと間合いの見方を手順書に書く per FR-006〜FR-008
- [x] T019 [US3] [US4] 結果と記録のまとめを、結論と負けた形から始め、書いた場面のすべてに短い動画を付ける per FR-010、FR-019
- [x] T020 [US4] `save-video.mts` で試合ごとのフォルダに保存し、直下の動画を `--tidy` で移す per FR-020
- [x] T021 [US1] 試合の日と分析したいところを、選択肢と自由入力の質問で聞く手順にする per FR-001、FR-002
- [x] T022 [US2] 残りわずかで白く光る体力バーを読み、倒した後の演出を減りに数えず、`rounds` で勝者を返す per FR-004、FR-021
- [x] T023 [US3] 複数の試合を1回で評価するときの結果の分け方を書く per FR-010
- [x] T013 Windows の CI で検証する
- [x] T014 実機の会話で SC-003〜SC-005 を確かめる（Claude Code で4試合。Codex の会話は未実施）
- [x] T015 永続仕様に反映し、アーカイブする（利用者の確認後）

## Dependencies

T001 → T002〜T007 → T008〜T010 → T011 → Phase 6。
