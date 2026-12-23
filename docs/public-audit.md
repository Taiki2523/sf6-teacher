# 公開前の点検手順

リポジトリのルートで Windows PowerShell を開く。GitHub CLI でログインし、Gitleaks の導入は作者の承認を得てから行う。各コマンドの直後に、赤いエラーが出ていないことと `$LASTEXITCODE` が 0 であることを確認する。どちらかを満たさなければそこで止め、作者に報告する。コマンドが見つからない場合、`$LASTEXITCODE` は前の値のまま変わらないので、終了コードだけで判断しない。

## ツールを確かめる

```powershell
Get-Command git, py, gh, gitleaks -ErrorAction Stop | Select-Object Name, Source
```

4つすべてが表示されなければ、足りないものを入れて PowerShell を開き直す。

## 公開対象をそろえる

全ブランチ、タグ、PR の履歴を取得する。

```powershell
git fetch --prune --tags origin "+refs/heads/*:refs/remotes/origin/*" "+refs/pull/*/head:refs/remotes/pull/*"
```

公開するファイルが点検対象のコミットにすべて含まれることを確認する。未コミットの変更は履歴の点検に含まれない。

## 個人情報、本人の記録、フレームデータを調べる

ひな形の外では、保管庫の記録用フォルダ内の全ファイルと育成プロフィール、キャラ設定、今日のタスクも点検する。ブランチやタグなどの ref 名も調べ、全履歴のファイルパス（重複を除く）とともに点検用に書き出す。リポジトリ外の専用フォルダを使い、前回の一時ファイルが残っていれば中身の出所を確認して片付ける。

```powershell
py -3 -X utf8 harness/public_audit.py --export-text "$env:TEMP\sf6-audit\text.txt"
```

終了コードは検出なしが 0、検出ありが 1、取得漏れや書き出し失敗などは 2。未確認の対象があれば書き出さない。

## 認証情報を調べる

マージ時だけの変更を含む全履歴を調べる。Git の置き換え機能（`git replace`）を使っていても、元の内容を調べる。

```powershell
try { $env:GIT_NO_REPLACE_OBJECTS = '1'; gitleaks git --log-opts="--all --diff-merges=separate" --redact . } finally { Remove-Item Env:GIT_NO_REPLACE_OBJECTS }
```

コミット、タグ、PR、Issue などから書き出した文章も調べる。

```powershell
gitleaks dir --redact "$env:TEMP\sf6-audit"
```

Gitleaks は、どちらも最後に `no leaks found` と表示されたことを確かめる。

## 結果を残す

点検用の一時ファイルは中断時も含めて使用後に片付ける。日付、各ブランチやタグ、PR の先頭コミット、対象件数、方法、結果、公開の可否を記録する。検出した値は残さない。公開前に対象が変わったら再点検する。
