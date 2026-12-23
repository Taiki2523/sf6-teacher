# Tasks: ほかの人が導入して使い始められるようにする

**Input**: Design documents from `/specs/20261223-213238-public-install/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: research.md の R9 で自動テストを採用したので、テストのタスクを含む。

**Organization**: ユーザーストーリーごとにまとめる。README は1つのファイルを順に書き足すため、README のタスクは並列にしない。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 別のファイルを扱い、未完了のタスクに依存しないので、並列に進められる
- **[Story]**: 対応するユーザーストーリー（US1〜US4）
- **（作者）**: 作者の操作が必要なタスク。**（Claude）**: Git 操作やネットワークを使うため Claude が行うタスク。印のないものは Codex が行う

---

## Phase 1: Setup

**Purpose**: テストの置き場と、実行の入口を用意する

- [X] T001 `node:test` を使うテスト用の補助関数を `tests/helpers.js` に作る。OS の一時フォルダの下に、名前に日本語と空白を含むフォルダを作る関数、終了後に消す関数、`bin/install.js` を `--home` 付きで実行して終了コードと出力を返す関数を含める。本物のホームフォルダには書き込まない

---

## Phase 2: Foundational

**Purpose**: 今の導入スクリプトの守るべき動作を、直す前に固定する

- [X] T002 今の `bin/install.js` で合格する回帰テストを `tests/install.test.js` に書く。data-model.md の「状態と、導入コマンドの動作」の6状態について、導入、取り外し、`--force` の結果と終了コードを確かめる。開発用リンクがある状態で導入や取り外しをしても、リンク先のファイルが残ることを含める。目印の形式は、data-model.md の `導入済みスキル.package`、`導入済みスキル.version`、`導入済みスキル.digest` に従うことを確かめる
- [X] T003 `harness/checks` に、`tests/` のテストを実行する `shared:` の行を1つ加える。Node.js の版によって `node --test` のフォルダ指定の扱いが違うため、ファイルを明示して実行する。`powershell -NoProfile -ExecutionPolicy Bypass -File harness/verify.ps1` で PASS を確かめる

**Checkpoint**: 今の動作がテストで守られ、導入スクリプトを直せる

---

## Phase 3: User Story 1 - README だけで導入する (Priority: P1) 🎯 MVP

**Goal**: 前提ソフトをそろえ、コマンド1つで Claude と Codex の両方にスキルを入れられる

**Independent Test**: 空のホームフォルダに導入し、6か所にスキルが入り、次にすることが日本語で表示される

### Tests for User Story 1

- [X] T004 [US1] `contracts/installer-cli.md` のうち、まだ実装していない動作のテストを `tests/install.test.js` に加え、失敗することを確かめる。対象は、置き換えの途中で失敗したときに前の版が残ること、`.git` のない場所からの `--link` が何も変えずに終了コード 1 になること、Windows 以外では何も変えずに終了コード 1 になること、飛ばしたときと成功したときの表示。導入先の横に置いた保管庫に見立てたフォルダが、導入、更新、取り外しの前後で変わらないことも確かめる

### Implementation for User Story 1

- [X] T005 [US1] `bin/install.js` を、`contracts/installer-cli.md` と data-model.md の「置き換えの順序」に従って直し、T002 と T004 のテストを合格させる。目印の `導入済みスキル.package`、`導入済みスキル.version`、`導入済みスキル.digest`（data-model.md）の形式は変えない
- [X] T006 [US1] `package.json` の `version` を `1.0.0` にし、`"license": "MIT"` を加え、`files` に `CHANGELOG.md` を加える。`name` と `bin` は変えない
- [X] T007 [US1] 今の `README.md` の「直すとき」と「開発環境」、`--link` を使う開発用の導入方法を、新しい `docs/development.md` に移す。パスはリポジトリのルートからの相対パスで書く。`harness/checks` の「検証コマンドの記載」の検査対象を、`README.md` から `docs/development.md` に変える（`AGENTS.md` の検査は残す）
- [X] T008 [US1] `README.md` を `contracts/readme.md` に従って書き直す。このタスクでは、節の順序の1〜3、6、9（できること、必要なもの、入れる、更新する・外す、開発者向け文書へのリンク）を書く。導入コマンドは `contracts/installer-cli.md` のとおりにする
- [X] T009 [US1] `tests/content.test.js` を作り、次を確かめる。README の導入コマンドが `contracts/installer-cli.md` の文字列と同じこと。README に、必要なソフトの用途、入手先、確認方法があること。README に `node bin/install.js`、`--link`、`<` と `>` で囲んだ置き換え指定がないこと。テストから `specs/` のファイルを読まず、期待する文字列はテストに書く

**Checkpoint**: コマンド1つで導入、更新、取り外しができる

---

## Phase 4: User Story 2 - 最初の保管庫を作り、練習を始める (Priority: P1)

**Goal**: 保管庫を1つも持たない利用者が、自分のキャラで始められる

**Independent Test**: ほかの保管庫を指定せずに保管庫を作り、`{{` の残りとリンク切れがない

### Tests for User Story 2

- [X] T010 [P] [US2] `tests/vault.test.js` を作る。`skills/sf6-setup/scripts/new-vault.ps1` に `git_from` を指定しないデータを渡し、日本語と空白を含む一時フォルダに保管庫を作る。`{{` が残っていないこと（`テンプレート/` を除く）、`[[ ]]` と `![[ ]]` のリンク先がすべてあること、`.gitignore` があることを確かめる。リンクの見出しと `.base` のビュー名も、あることを確かめる
- [X] T011 [US2] `tests/content.test.js` に、利用者に届くファイル（`README.md`、`CHANGELOG.md`、`skills/` の全テキスト）に、`10_Obsidian` と、Windows のユーザーフォルダの具体的なパス（`C:\Users\` の後に名前が続くもの）がないことを確かめるテストを加える。作者のユーザー名そのものは、テストにも書かない。`skills/` には、`キャラ育成` フォルダへの案内がないことも確かめる。「キャラ育成保管庫」のような一般の言葉と、前の案内文を引用する `CHANGELOG.md` は、この確認の対象にしない

### Implementation for User Story 2

- [X] T012 [P] [US2] `skills/sf6-setup/SKILL.md` を research.md の R5 に従って直す。例のパスを一般的なものに変えて例だと示す。既存の保管庫がない人には `%USERPROFILE%\SF6育成\<キャラ名>育成` を提案し、確認してから作る。Git の作成者名が未設定なら、最初のコミットの前に名前とメールアドレスを聞き、その保管庫だけに設定する。この情報は記録用で、公開されないことを伝える
- [X] T013 [P] [US2] `skills/sf6-setup/assets/vault/AGENTS.md` の「スキル」の節を直す。スキルの入手元を `https://github.com/Taiki2523/sf6-teacher` とし、見つからないときは README の「入れる」を案内する。ほかの節は変えない
- [X] T014 [P] [US2] `skills/sf6-setup/assets/vault/docs/Obsidian運用メモ.md` の `キャラ育成` フォルダへの案内2か所を、リポジトリの URL の案内に直す。入れたスキルを直接編集すると、更新のときに飛ばされることも書く
- [X] T015 [US2] `README.md` に、`contracts/readme.md` の節4と5（最初の保管庫を作る、毎日の使い方）を加える。Claude と Codex のそれぞれで、スキルを呼び出す言い方の例を示す

**Checkpoint**: 導入から最初の「今日のタスク」までを README でたどれる

---

## Phase 5: User Story 3 - 困ったときに自分で解決する (Priority: P2)

**Goal**: 画面の言葉か症状から、README だけで対処できる

**Independent Test**: `contracts/readme.md` の「困ったとき」の全症状に、README の項目と実行できる対処がある

- [X] T016 [US3] `README.md` に、`contracts/readme.md` の節7（困ったとき）を加え、表の8つの症状すべてに対処を書く。対処のコマンドは書き換えずに実行できるようにし、`--force` を使うと自分の編集が失われることを先に伝える
- [X] T017 [US3] `tests/content.test.js` に、README の「困ったとき」に8つの症状の見出しがあること、`bin/install.js` が表示する「飛ばしました」と README の言葉が一致することを確かめるテストを加える

**Checkpoint**: 想定した症状を利用者が自分で解決できる

---

## Phase 6: User Story 4 - 安心して公開する (Priority: P2)

**Goal**: 利用条件が分かり、作者が公開の可否を判断できる

**Independent Test**: 利用条件の文書がそろい、点検の結果が `audit.md` に記録されている

- [X] T018 [P] [US4] `LICENSE` を作り、MIT ライセンスの全文を `Copyright (c) 2026 Taiki2523` で書く
- [X] T019 [P] [US4] `skills/sf6-task/references/DESIGN-LICENSE.txt` を作り、元資料の VoltAgent/awesome-design-md の LICENSE の全文を、配布元の表記のまま書く。`skills/sf6-task/references/DESIGN.md` の出典の行から参照する。全文を配布元で確かめられない場合は、推測で書かずに報告する
- [X] T020 [US4] `CHANGELOG.md` を作り、`1.0.0` の項目を書く。data-model.md の `更新履歴の項目.版`、`更新履歴の項目.日付`、`更新履歴の項目.変更点`、`更新履歴の項目.作成済みの保管庫に必要な作業` に従う。必要な作業には、T013 と T014 で直した案内文の置き換え方を、任意の作業として書く
- [X] T021 [US4] `README.md` に、`contracts/readme.md` の節8（利用条件）を加え、`LICENSE`、`CHANGELOG.md`、`skills/sf6-task/references/DESIGN-LICENSE.txt` へリンクする。全体を通して読み、節の順序と言葉をそろえる
- [X] T022 [US4] `tests/content.test.js` に、README の節が `contracts/readme.md` の順に並ぶこと、README の相対リンクの先があること、`package.json` の版の項目が `CHANGELOG.md` にあり、作成済みの保管庫に必要な作業の欄があること、`LICENSE` と `DESIGN-LICENSE.txt` に許諾文があることを確かめるテストを加える
- [X] T023 [US4] `harness/public_audit.py` を、research.md の R8 に従って作る。標準ライブラリだけを使い、全 ref の blob、パス、コミットの作者とメッセージ、`gh` で取得した PR の本文を調べる。見つけた値は表示せず、種類、コミット、パス、行だけを出す。検出があれば終了コード 1、PR を取得できない場合も未確認として 0 以外で終わる。判定の関数のテストを `tests/test_public_audit.py` に書き、`harness/checks` に `shared:` で登録する

**Checkpoint**: 公開の判断に必要な材料を作る準備ができる

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 通しの確認と、公開前の点検

- [X] T024 FR-021 を確かめる。`skills/` の差分が T012〜T014 と T019 の範囲だけで、`sf6-coach` の全ファイル、`skills/sf6-task/SKILL.md`、`skills/sf6-task/scripts/`、`skills/sf6-task/assets/`、`skills/sf6-setup/scripts/` に変更がないことを `git diff --stat origin/main -- skills` で確かめて報告する
- [X] T025 （Claude）作業ブランチを push し、`specs/20261223-213238-public-install/quickstart.md` の「2. GitHub からの導入」を npm 10、11、12 で行う
- [X] T026 （作者と Claude）`specs/20261223-213238-public-install/quickstart.md` の「3. 通し確認」を行う。迷った箇所は `README.md` を直し、その箇所をやり直す
- [X] T027 （Claude）PR を作った後、作者の承認を得て Gitleaks を導入し、`specs/20261223-213238-public-install/quickstart.md` の「4. 公開前の点検」を行う。調べた先頭のコミットを含め、結果を `specs/20261223-213238-public-install/audit.md` に、data-model.md の `点検の記録.日付と対象`、`点検の記録.方法`、`点検の記録.結果` に従って記録する。問題があれば公開の作業を止め、作者に報告する

---

## Phase 8: 通し確認で見つかった改善

**Goal**: コンボが分からない人も始められ、Claude と Codex のどちらで作った保管庫も両方で使える

**Independent Test**: FR-022〜FR-025 を、一時フォルダの保管庫での会話と Git の操作で確かめる

- [X] T028 [P] [US2] `skills/sf6-coach/references/コンボ候補の調べ方.md` を research.md の R10 に従って作る。`skills/sf6-coach/SKILL.md` から参照し、「おすすめのコンボを調べて」などの頼みで使うよう `description` と本文に短く加える
- [X] T029 [US2] `skills/sf6-setup/SKILL.md` の「4. キャラに合わせる」で、コンボの登録方法を FR-022 の3つから選んでもらうように直し、調べる場合は T028 の手順を参照する。どれを選んでも保管庫の作成は止めない
- [X] T030 [P] [US2] research.md の R11 に従い、`skills/sf6-coach/references/Git保存手順.md` に持ち主の違いで止まったときの手順を加える。`skills/sf6-setup/SKILL.md` の仕上げからも参照し、Codex で作った場合に利用者へ伝える1行を加える
- [X] T031 [US3] `README.md` と `CHANGELOG.md` を、`contracts/readme.md` の更新（コンボの頼み方、`dubious ownership` の症状）に合わせる。README の1行は書き換えずに貼れる形にする
- [X] T032 [US3] `tests/content.test.js` に、T028〜T031 の参照先があること、README の「困ったとき」に9つの症状があることを加える。README の1行を、一時フォルダの Git 設定（`GIT_CONFIG_GLOBAL`）で実行し、そのフォルダだけが登録されることも確かめる。利用者の実際の Git 設定は変えない
- [X] T033 [US3] 会話の試験で見つかった点を直す。持ち主の違いは Codex だけを使う場合も起きるので、`README.md`、`CHANGELOG.md`、`skills/sf6-setup/SKILL.md`、`skills/sf6-coach/references/Git保存手順.md` の案内を Claude に限らない書き方にする（research.md の R11、`contracts/readme.md`）。`skills/sf6-coach/references/コンボ候補の調べ方.md` に、出典にない項目は空欄にすることを加える。`tests/content.test.js` の見出しも合わせる

**Checkpoint**: Claude と Codex のどちらからでも、迷わずに始めて記録を続けられる

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 → Phase 2 → Phase 3 の順に進める。
- Phase 4 は、README の土台を作る T008 と、`tests/content.test.js` を作る T009 の後に進める。
- Phase 5 は、導入スクリプトの表示が決まる T005 と、README の T015 の後に進める。
- Phase 6 のうち、T018、T019 は Phase 2 の後、T023 は T007 の後ならいつでも進められる。T020 は T006、T013、T014 の後、T021 は T016 と T018〜T020 の後、T022 は T021 の後に進める。
- Phase 7 は、Phase 3〜6 の後に進める。順序は T024、T025、Phase 8、T026、T027 とする。
- T024 の変更禁止範囲は、その時点の確認に使う。Phase 8 では T028〜T030 に挙げたファイルだけを追加で変える。

### User Story Dependencies

- **US1**: ほかのストーリーに依存しない。
- **US2**: 保管庫の部分（T010、T012〜T014）は US1 と独立して進められる。README の部分は US1 の後。
- **US3**: US1 の表示と README に依存する。
- **US4**: ライセンスと点検用のスクリプトは独立して進められる。README と更新履歴の部分は US1〜US3 の後。

### Parallel Opportunities

- T010、T012、T013、T014 は別のファイルなので並列に進められる。
- T018、T019 は、Phase 3〜5 と並列に進められる。T023 は `harness/checks` を変えるので、T007 の後に進める。

## Parallel Example: User Story 2

```text
T010 tests/vault.test.js
T012 skills/sf6-setup/SKILL.md
T013 skills/sf6-setup/assets/vault/AGENTS.md
T014 skills/sf6-setup/assets/vault/docs/Obsidian運用メモ.md
```

## Implementation Strategy

1. **MVP**: Phase 1〜3 で、コマンド1つの導入と、その README を完成させる。
2. **使い始め**: Phase 4 で、最初の保管庫の作成までをつなぐ。1 と 2 で P1 がそろう。
3. **公開の準備**: Phase 5 と 6 で、困ったときの対処と利用条件をそろえる。
4. **確認**: Phase 7 で、実際の環境で確かめる。

各 Phase の終わりに `powershell -NoProfile -ExecutionPolicy Bypass -File harness/verify.ps1` を実行する。Codex のサンドボックスではネットワークを使う検査が失敗し得るので、Codex は追加したテストを直接実行し、全体の検証は Claude が行う。

全タスクの完了後に、`docs/specs/` への反映、アーカイブ、別セッションのレビューを、`AGENTS.md` の「仕様のライフサイクル」に従って同じ PR で行う。
