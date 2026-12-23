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

## 3. まっさらなユーザー環境での通し確認（作者が行う）

SC-001、SC-003、SC-004、SC-005、SC-006 を確かめる。AI ツールへのログインが必要なため、作者の操作が要る。

1. Windows に確認用のローカルユーザーを作り、サインインする。
2. README だけを見て、必要なものをそろえる。ここまでは時間に含めない。
3. 時間を計り、導入コマンドを実行する。マージ前は、README のコマンドのままだと `main` の古い版が入るため、`github:Taiki2523/sf6-teacher` の直後に `#feat/public-install` を付ける。README も作業ブランチのものを読む。非公開の間は、GitHub へのログインが必要になる。
4. Claude で、作者の担当以外のキャラの保管庫を作る。Obsidian で開き、リンク切れと一覧の表示を確かめる。
5. 「今日何しよう」と話しかけ、HTML が出ることを確かめる。結果を報告し、記録と次の課題が更新されることを確かめる。「今週の振り返り」も試す。
6. 保管庫をコミットし、導入コマンドの再実行と取り外しの後に、`git status --short` が空であることを確かめる。
7. 別のキャラで、4 と 5 を Codex でも行う。
8. [README の契約](contracts/readme.md)の「困ったとき」の症状を1つずつ起こし、README だけで解決できるか確かめる。

期待: 3 が10分以内に終わる。迷った箇所があれば README を直し、その箇所をやり直す。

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

点検の後に加わったコミットと PR も含めて「4. 公開前の点検」をもう一度行い、問題がないことを確かめる。その後、作者の承認を得て、公開への切り替え、`main` の保護、`harness/verify.ps1` の再実行、別の PC での最終確認を行う。
