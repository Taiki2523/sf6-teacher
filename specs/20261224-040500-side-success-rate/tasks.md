# Tasks: コンボ練習の成功回数を左右別に記録する

**Input**: `specs/20261224-040500-side-success-rate/` の設計文書

**Prerequisites**: plan.md、spec.md、research.md、data-model.md、contracts/task-page-and-records.md、quickstart.md

**Tests**: 仕様の SC-002 を確かめるため、画面の動作のテストを含める。

**Organization**: 利用者のストーリーごとにまとめる。

## Phase 1: Setup

- [X] T001 `package.json` の `version` を `1.1.0` に上げ、`CHANGELOG.md` に `1.1.0` の項目を加える。変更点と、作成済みの保管庫に必要な作業がないことを書く（research.md の R8）

---

## Phase 2: Foundational

- [X] T002 `tests/task-page.test.js` に、`skills/sf6-task/scripts/build-task.ps1` で HTML を作り、その中のスクリプトを簡単な画面の代わりの上で動かす土台を作る（research.md の R7）。`harness/checks` の Node.js のテストの行に加える

**Checkpoint**: 今の画面の動作をテストで確かめられる

---

## Phase 3: User Story 1 - 左右別に入力して報告する (Priority: P1) 🎯 MVP

**Goal**: コンボの成功回数を左右別に入力し、報告文にも左右別に出せる

**Independent Test**: 両側、片側だけ、空欄、誤りを入力し、報告文が `contracts/task-page-and-records.md` のとおりになる

### Tests for User Story 1

- [X] T003 [US1] `tests/task-page.test.js` に次のテストを加える。data-model.md の「組ごとの状態」のすべての行、両側とも空欄、側の名前を付けた誤りの表示とコピーの停止、開き直した後の入力の保持、更新前の入力だけがある場合と左右の入力もある場合、コンボ以外のタスクの入力欄と報告文が変わらないこと、実戦のタスクと `count_label` のないコンボに回数の欄が出ないこと

### Implementation for User Story 1

- [X] T004 [US1] `skills/sf6-task/assets/template.html` に左右の入力欄を加える。data-model.md の `タスクの入力内容.p1.tries / p1.hits`、`タスクの入力内容.p2.tries / p2.hits`、`タスクの入力内容.tries / hits` に従って保存と読み直しを行う。表示の条件は research.md の R1、報告文と誤りの文言は `contracts/task-page-and-records.md` に従う
- [X] T005 [P] [US1] `skills/sf6-task/references/DESIGN.md` の「部品」に、左右の入力欄の決まりを加える
- [X] T006 [US1] `skills/sf6-task/SKILL.md` に、`combo` と `count_label` の両方で左右の欄が出ること、苦手な側だけの練習では側を `title` と `steps` に書くこと、報告文の「未記入」は失敗ではないことを加える。`example` の例も左右別に合わせる

**Checkpoint**: 左右別の入力と報告が単独で使える

---

## Phase 4: User Story 2 - 左右別の結果を記録に残す (Priority: P1)

**Goal**: 練習記録とコンボのノートに、左右別の結果が残る

**Independent Test**: 左右別、片側だけ、向きなしの報告が、契約の形で両方に残る

- [X] T007 [US2] `skills/sf6-coach/references/左右別の記録.md` を作り、側の数え方、書き方、残す場所、「未報告」の扱い、以前の行を変えないこと、習得状況の扱いを書く。data-model.md の `左右別の結果.日付`、`左右別の結果.コンボ`、`左右別の結果.側`、`左右別の結果.回数`、`左右別の結果.条件`、`contracts/task-page-and-records.md`、spec.md の FR-007〜FR-009、FR-013 と Edge Cases に従う
- [X] T008 [US2] `skills/sf6-coach/SKILL.md` の「結果報告と成長確認」から、コンボの回数の報告で T007 の文書に従うよう参照する

**Checkpoint**: 報告から記録までがつながる

---

## Phase 5: User Story 3 - 苦手な側の練習を提案してもらう (Priority: P2)

**Goal**: 左右差があれば、苦手な側の練習が候補として示される

**Independent Test**: 条件を満たす記録だけで、苦手な側が示される

- [X] T009 [US3] `skills/sf6-coach/references/左右別の記録.md` に、苦手な側の判断（data-model.md の「苦手な側」）、提案の書き方、条件を満たさない場合の伝え方、成長の確認と週次レビューでの比べ方（FR-010〜FR-014）を加える
- [X] T010 [US3] `skills/sf6-coach/SKILL.md` の練習提案の優先順に、「実戦で繰り返し負けている原因」の次に苦手な側を加える。別のテーマを選んだ場合に一言添えることも書く。`skills/sf6-coach/references/成長評価.md` の「根拠の読み方」から T007 の文書を参照する
- [X] T011 [US3] `tests/content.test.js` に、`左右別の記録.md` が `SKILL.md` と `成長評価.md` から参照されていることと、判断の基準の数字（10回、20ポイント）があることを確かめるテストを加える

**Checkpoint**: 記録が次の練習につながる

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T012 `README.md` の「毎日の使い方」に、コンボの成功回数を左右別に入力できることを短く加える
- [X] T013 `skills/sf6-setup/` と `skills/sf6-task/scripts/` に変更がないことを `git diff --stat main -- skills` で確かめ（FR-015）、`harness/verify.ps1` を実行する
- [X] T014 `quickstart.md` の「2. 画面の確認」を行う
- [ ] T015 `quickstart.md` の「3. 会話の確認」を Claude と Codex のそれぞれで行う（SC-003、SC-004、SC-006）
- [ ] T016 （利用者）`quickstart.md` の「4. 利用者の確認」を行う（SC-001、SC-005）

---

## Dependencies & Execution Order

- Phase 1 → 2 → 3 の順に進める。T003 を先に書き、T004 の前に失敗することを確かめる。
- T006 は T004 の後。T005 は別のファイルなので並列に進められる。
- Phase 4 は Phase 3 と独立して書けるが、T015 の確認には両方が要る。
- T009 は T007 と同じファイルなので、その後に行う。T010 は T008 と同じファイルを変えるので、その後に行う。
- T011 は T007〜T010 の後に行う。
- Phase 6 は、Phase 3〜5 の後に T012 から順に行う。

## Parallel Example: User Story 1

```text
T004 skills/sf6-task/assets/template.html
T005 skills/sf6-task/references/DESIGN.md
```

## Implementation Strategy

1. **MVP**: Phase 1〜3 で、左右別の入力と報告文を完成させる。
2. **記録**: Phase 4 で、報告を保管庫に残す。
3. **提案**: Phase 5 で、次の練習につなげる。
4. **確認**: Phase 6 で、画面と会話を確かめる。

全タスクの完了後に、`docs/specs/` への反映、アーカイブ、Codex のレビューを、`AGENTS.md` の「仕様のライフサイクル」に従って同じ PR で行う。
