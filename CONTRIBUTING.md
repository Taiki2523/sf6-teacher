# 変更に参加するには

不具合の報告や提案は [Issue](https://github.com/Taiki2523/sf6-teacher/issues) に、変更は PR で送ってください。大きな変更は、作り始める前に Issue で相談してください。

脆弱性は Issue に書かず、[脆弱性の報告](SECURITY.md)に従ってください。

## 準備

開発と検証には Windows が必要です。WSL と Git Bash は使いません。必要なソフトと、手元の版の入れ方は[開発者向けの手順](docs/development.md)にあります。

## PR を送るまで

1. リポジトリを fork し、`main` から作業ブランチを作ります。名前は `fix/setup-path` のように `type/topic` とします。
2. 変更します。守ることは[開発者向けの手順](docs/development.md)の「直すとき」にあります。
3. Windows PowerShell で次の検証を実行し、成功を確かめます。

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File harness/verify.ps1 -Mode ci
   ```

   `-Mode ci` を省くと、このリポジトリの保護設定なども調べるため、fork では失敗します。
4. コミットの件名は `fix: 保存先の確認を直す` のように `type: summary` とします。
5. `main` に向けて PR を作り、テンプレートの項目を埋めます。

type には `feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`build`、`ci`、`chore`、`revert` を使います。

認証情報、個人情報、本人の対戦記録、公式サイトから取り込んだフレームデータは入れないでください。

## 承認とマージ

- `verify (Windows)` の成功が必要です。外部からの PR では、所有者が許可するまで実行が始まらないことがあります。
- 所有者（@Taiki2523）が内容を確認し、承認してマージします。
- 所有者自身の PR は、ほかの人の承認なしでマージできます。検証の成功は同じく必要です。

送られた変更は、このリポジトリの [MIT ライセンス](LICENSE)で公開されます。
