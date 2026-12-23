# Research: ほかの人が導入して使い始められるようにする

調査日は 2026-12-23。「実測」は、一時フォルダを導入先にして手元の Windows で確かめた結果。

## R1. 1コマンドでの導入方法

**Decision**: `npx.cmd --yes --allow-git=root github:Taiki2523/sf6-teacher`

**Rationale**:

- 今の2コマンド（`npm install -g` と `sf6-skills`）が1つになり、パスの書き換えもいらない。
- 今の `bin/install.js` をそのまま使える。`npm install -g` と違い、常駐するコマンドが残らない。
- 実測: 既定ブランチの内容を導入できた。リポジトリの版を上げて同じコマンドを実行すると、新しい版に更新された。日本語と空白を含むフォルダでも成功した。
- 実測: npm 12.2.3 は Git からの取得を既定で拒否し、`EALLOWGIT` で止まる。`--allow-git=root` を付けると、npm 11.21.3 と 12.2.3 の両方で成功した。`root` は、直接指定したパッケージだけを許可し、依存先の Git 取得は許可しない。
- 実測: スクリプトの実行が制限された PowerShell では `npx` が止まり、`npx.cmd` は動いた。

**Alternatives considered**:

- `npm install -g` と `sf6-skills` の2段: コマンドが2つになり、PATH の反映でもつまずく。
- npm への公開: 要件定義で不採用と決めた。
- `irm ... | iex` で PowerShell スクリプトを直接実行: 中身を見ずに実行する形になり、版の管理も自作になる。
- ZIP: 展開と配置の手作業が残る。

**前提ソフト**: Node.js（`npx` を使うため）、Git（GitHub からの取得と保管庫の記録のため）、Obsidian、Claude Code か Codex。

- 実測: npm 10.9.11 でも同じコマンドで成功した。Node.js の下限は、憲章と `package.json` の 18 のままとする。Node.js の版は手元の 26 だけで確かめた。README では、公式サイトの LTS 版を勧める。

## R2. 導入中に失敗したときの保護

**Decision**: 入れ替えるときは、今の版を別名に退避し、新しい版を置けてから退避分を消す。置けなければ元に戻す。

**Rationale**: 通信の失敗は `bin/install.js` が動く前に起きるため、今の版に影響しない。ただし今の実装は「古い版を消す、新しい版の名前を変える」の順なので、名前の変更に失敗するとスキルが消える。ウイルス対策ソフトなどがファイルを開いていると起こり得る。

**Alternatives considered**: 今のまま再実行を案内する方法は、仕様の「前から入っていたスキルは使えるまま残る」を満たさない。

## R3. `--link` の扱い

**Decision**: `--link` は、開発用のリポジトリ（`.git` がある場所）から実行したときだけ許可する。

**Rationale**: `npx` で実行すると、本体は npm のキャッシュに置かれる。そこへリンクすると、キャッシュの整理でスキルが消える。リンクを導入済みの環境で通常の導入を行う場合は、今の実装がリンクだけを外し、元のファイルに触れない。この動作はテストで固定する。

## R4. README と開発者向け文書の分離

**Decision**: README は利用者向けだけにし、「直すとき」と「開発環境」は `docs/development.md` に移す。`harness/checks` の「README に検証コマンドがある」検査は、`docs/development.md` を見るように変える。

**Rationale**: FR-012 を満たす。検証コマンドは `AGENTS.md` にも残るので、開発時に見失わない。

**Alternatives considered**: README の末尾に残す方法は、対象の利用者が自分に必要な手順か迷う。

## R5. 作者の環境に依存する記述

**Decision**: 次の箇所を直す。

| ファイル | 今の内容 | 直し方 |
|---|---|---|
| `README.md` | `E:\10_Obsidian\...` | 全面的に書き直す |
| `skills/sf6-setup/SKILL.md` | 例の `E:\\10_Obsidian\\...` | 例だと分かる一般的なパスにする |
| `skills/sf6-setup/SKILL.md` | 作成先は既存の保管庫と同じ親フォルダ | 既存の保管庫がなければ、`%USERPROFILE%\SF6育成\<キャラ名>育成` を提案して確認する |
| ひな形の `AGENTS.md` | 外の `キャラ育成` フォルダの README を案内 | リポジトリの URL と導入コマンドを案内する |
| ひな形の `docs/Obsidian運用メモ.md` | `キャラ育成` フォルダの編集を案内（2か所） | リポジトリの URL を案内し、直接編集すると更新時に飛ばされることを書く |

**Rationale**: `git_from` は今でも省略でき、作成者名が未設定なら警告が出る。スクリプトの変更は不要で、SKILL.md の手順だけで FR-015 を満たせる。

## R6. ライセンスと第三者の制作物

**Decision**: ルートに MIT の `LICENSE`（Copyright (c) 2026 Taiki2523）を置く。`package.json` に `"license": "MIT"` を加え、`files` に `CHANGELOG.md` を加える。`skills/sf6-task/references/DESIGN.md` の元資料（VoltAgent/awesome-design-md、MIT）の許諾文は、同じフォルダの `DESIGN-LICENSE.txt` に全文を置き、README から案内する。

**Rationale**: MIT は、著作権表示と許諾文を複製物に含めることを求める。今は出典と著作権表示だけで、許諾文がない。スキルのフォルダに置けば、利用者の環境へ一緒にコピーされる。`.agents` と `.claude` の `grilling` には、すでに LICENSE がある。

## R7. 版と更新履歴

**Decision**: 公開する最初の版を `1.0.0` とし、`CHANGELOG.md` に「変更点」と「作成済みの保管庫に必要な作業」を書く。1.0.0 の作業欄には、ひな形で直した案内文（`AGENTS.md` と運用メモ）の置き換え方を任意の作業として書く。

**Rationale**: 作者の作成済みの保管庫は自動で変えないため、同じ直しを手で行えるようにする。

## R8. 公開前の点検

**Decision**: 2つを組み合わせる。

1. 認証情報: Gitleaks で、全履歴のファイル（マージのときだけに加わった変更も含む）と、2 のスクリプトが書き出した文章を調べる。
2. このプロジェクト固有の情報: 標準ライブラリだけの `harness/public_audit.py` で、全 ref の全 blob（BOM 付きの UTF-16 も読み取る）とパス、コミットの作者、コミッター、メッセージ、注釈付きタグの作成者とメッセージ、PR と Issue の題名、本文、会話のコメント、レビューの本文、行コメントを調べる。ファイル以外の文章は `--export-text` で書き出し、Gitleaks と調べる範囲をそろえる。書き出し先に既にファイルがあれば、上書きも削除もせずに止まる。コミットではなくファイルやフォルダを直接指すタグは、Gitleaks で調べられないため「未確認」とする。

固有の情報として次を探す。値そのものは表示せず、種類、コミット、パス、行だけを出す。

- メールアドレス（GitHub の noreply、`example` の例、Co-Authored-By の noreply は除く）
- Windows のユーザーフォルダのパス
- 保管庫の記録（日付付きの練習記録と週次レビュー、`Cxx.md`、ひな形以外の技術ノート、対策メモ、`育成プロフィール.md`）
- 取り込んだフレームデータ（`フレームデータ/` の Markdown）

**Rationale**: Gitleaks は認証情報に強いが、個人の記録やフレームデータは見つけられない。PR の ref はブランチを消しても GitHub に残るため、対象に含める。Gitleaks の導入はダウンロードを伴うので、実行の前に作者の承認を得る。

**Alternatives considered**: 目視だけの点検は、履歴の全ファイルを確かめたことを示せない。

## R9. テスト

**Decision**: Node.js 標準の `node:test` を使い、`tests/` に置く。`harness/checks` に `shared:` で登録する。

- `tests/install.test.js`: 一時フォルダを `--home` に指定し、[導入コマンドの契約](contracts/installer-cli.md)を確かめる。
- `tests/content.test.js`: 利用者に届くファイルに環境固有のパスがないこと、README に必要な節と症状があること、`package.json` の版が `CHANGELOG.md` にあることを確かめる。
- `tests/vault.test.js`: `new-vault.ps1` で一時フォルダに保管庫を作り、`{{` の残りとリンク切れがないことを確かめる。

**Rationale**: 依存パッケージを増やさずに済む。Obsidian の一覧の表示と、AI との会話は自動では確かめられないため、[quickstart.md](quickstart.md) の手順で確かめる。

## R10. コンボの調べ方

**Decision**: 手順を `skills/sf6-coach/references/コンボ候補の調べ方.md` に置き、`sf6-setup` と `sf6-coach` の両方から参照する。

- 最初に示す候補は、[神ゲー攻略](https://kamigame.jp/streetfighter6/index.html)（日本語、約30キャラ、クラシックとモダンのコンボの項目あり。2026-06-10 更新を確認）、[SuperCombo Wiki](https://wiki.supercombo.gg/w/Street_Fighter_6)（英語。自動の取得は拒否されるため、内容は未確認）、ゲーム内のコンボトライアルとする。利用者が普段使うサイトも選べる。
- 選ばれたサイトから、キャラと操作タイプが合うものを、使う場面が重ならないように最大3件提案する。入力順、使う場面、ゲージ、出典、サイトの更新日か対応バージョンを示す。
- 選ばれたものだけを `combo_status: 未記入` で登録する。優先度は保管庫の `AGENTS.md` の決まりに従う。出典の URL、確認日、未確認であることを本文に残す。ダメージは条件が一致する参考値がなければ「未計測」にする。
- サイトの文章は写さず、入力順などの事実だけを使う。開けないサイトは、拒否を回避せず、利用者にレシピの文章か画面の画像を貼ってもらう。書かれていない入力や数値を補わない。

**Rationale**: 登録するコンボが分からない人は、今の手順では手で調べて登録するしかない。情報の古さや好みがあるため、参考にするサイトは利用者が決める。

**Alternatives considered**: AI が自動で選んで登録する案は、根拠と採否を利用者が確かめられないため採らない。スキルにコンボを同梱する案は、更新のたびに古くなるため採らない。

## R11. Codex が作った保管庫の持ち主

**Decision**: `git config --global --add safe.directory <保管庫の絶対パス>` で、その保管庫だけを許可する。

- 事実: Windows の Codex は、サンドボックス用の Windows ユーザー（`CodexSandboxOffline` など）で動く。作った保管庫の持ち主もそのユーザーになり、利用者のユーザーで動く Git は `detected dubious ownership` で止まる（2026-12-24 に手元で再現）。
- AI は、対象が利用者の保管庫で、持ち主が Codex のサンドボックス用ユーザーであることを確かめてから、理由と設定の内容を伝え、了承を得て実行する。持ち主がそれ以外なら、設定せずに利用者へ伝える。`*` や親フォルダは指定しない。
- Codex で作った直後は、サンドボックスの中から利用者の設定を変えられないので、Claude でも使う場合に必要な1行を利用者へ伝える。
- README の1行は、保管庫のフォルダで開いた PowerShell に貼る形にし、パスの書き換えをなくす。

**Rationale**: 影響する範囲が最も狭い。

**Alternatives considered**: 持ち主を書き換える方法は、管理者の権限が要ることがあり、Codex から書き込めなくなるおそれもあるため採らない。
