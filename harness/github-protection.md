# 公開 GitHub リポジトリの既定ブランチを保護する

既定ブランチの保護は公開リポジトリで必須です。非公開リポジトリでは手動設定は不要です。公開範囲を確認できない場合は、先に `gh` の認証と通信を確認してください。

1. GitHub で対象リポジトリを開き、**Settings → Rules → Rulesets** に進む。既定ブランチ向けのルールセットがあれば開く。新規の場合は **New ruleset → New branch ruleset** を選び、名前を入力する。
2. **Enforcement status** を **Active** にする。**Bypass list** を空にし、**Target branches** に **Include default branch** を指定する。既存の例外や対象を変更する場合は影響を確認する。
3. **Require a pull request before merging** を有効にし、必須承認数は **0** でよい（一人開発では自分の PR を承認できないため）。これで既定ブランチへの変更は PR を経由する。
4. **Create**（編集時は **Save changes**）で保存する。対象プロジェクトのルートで `py -3 -X utf8 harness/git-policy.py protection` を実行し、終了コード 0 を確認する。その後 `harness/verify.ps1` で全項目を再検証する。

設定画面が表示されない場合は、管理権限と対象リポジトリのプランを確認する。

[GitHub 公式の設定手順](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository)
