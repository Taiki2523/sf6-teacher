# Quickstart: 動作の確認手順

コマンドは、リポジトリのルートで PowerShell から実行する。

## 1. 自動の確認

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File harness/verify.ps1
```

期待: すべて PASS、終了コード 0。導入、文書、ひな形のテストを含む。

## 2. GitHub からの導入（一時フォルダ）

作業ブランチを push した後に行う。今使っているスキルには触れない。

```powershell
npx.cmd --yes --allow-git=root github:Taiki2523/sf6-teacher#feat/public-install --home "$env:TEMP\sf6 導入試験"
```

期待: 6か所に入り、次にすることが表示される。もう一度実行しても成功する。npm 10、11、12 のそれぞれで確かめる。

## 3. 通し確認

SC-001、SC-004、SC-005、SC-006 と、SC-003 のうち既存の環境で確かめられる部分を確認する。確認用の Windows ユーザーは作らない（2026-12-24 に作者と決定）。スキルを入れたことのない環境での確認は「5. マージ後」で行う。

1. 作者が、作業ブランチの README を見て導入する。マージ前は、README のコマンドのままだと `main` の古い版が入るため、次のコマンドを使う。

   ```powershell
   npx.cmd --yes --allow-git=root github:Taiki2523/sf6-teacher#feat/public-install
   ```

2. 作者が Claude で、担当以外のキャラの保管庫を作る。Obsidian で開き、リンク切れと一覧の表示を確かめる。
3. 「今日何しよう」、結果の報告、「今週の振り返り」を順に試し、HTML、記録、次の課題ができることを確かめる。
4. 別のキャラで、2 と 3 を Codex でも行う。Claude が一時フォルダで代わりに試してもよい。
5. 導入、再実行、取り外しの前後で、保管庫のファイルが変わらないことを確かめる。
6. [README の契約](contracts/readme.md)の「困ったとき」の症状を、一時フォルダで安全に起こせる範囲で起こし、README の対処で直るか確かめる。

期待: README を開いてから10分以内にスキルを使える。迷った箇所があれば README を直し、その箇所をやり直す。

## 4. 公開前の点検

Gitleaks の導入は、作者の承認を得てから行う。次の順に実行し、どれかが終了コード 0 以外なら、そこで止めて公開しない。

1. すべてのブランチ、タグ、PR の履歴を取得する。

   ```powershell
   git fetch --prune --tags origin "+refs/heads/*:refs/remotes/origin/*" "+refs/pull/*/head:refs/remotes/pull/*"
   ```

2. 個人情報と記録を調べる。同時に、ファイル以外の文章（コミットとタグのメッセージ、PR と Issue の文章）を一時ファイルに書き出す。取得できない対象があれば終了コード 2 になり、一時ファイルは作られない。前回の一時ファイルが残っている場合も止まるので、消してからやり直す。

   ```powershell
   py -3 -X utf8 harness/public_audit.py --export-text "$env:TEMP\sf6-audit\text.txt"
   ```

3. 全履歴のファイルに認証情報がないか調べる。マージのときだけに加わった変更も含める。

   ```powershell
   gitleaks git --log-opts="--all --diff-merges=separate" --redact .
   ```

4. 2 で書き出した文章に認証情報がないか調べる。確かめたら `%TEMP%\sf6-audit` を消す。

   ```powershell
   gitleaks dir --redact "$env:TEMP\sf6-audit"
   ```

期待: 2〜4 のすべてで、未解決の問題が0件。結果を `audit.md` に記録する。問題があれば公開の作業を止め、作者に報告する。

## 5. マージ後（この機能の範囲外）

点検の後に加わったコミットと PR も含めて「4. 公開前の点検」をもう一度行い、問題がないことを確かめる。その後、作者の承認を得て、公開への切り替え、`main` の保護、`harness/verify.ps1` の再実行、別の PC での最終確認を行う。最終確認では、必要なソフトをそろえる手順、初回の保存先の提案と Git の名前の質問、README を開いてから10分以内に使えること（SC-001、SC-003）を、Claude と Codex のそれぞれで確かめる。
