# 開発者向けの手順

リポジトリのルートで Windows PowerShell を開く。Node.js 22.18 以降を使う。初回と依存を更新したときは `npm.cmd ci --ignore-scripts` を実行する。型の検査だけに使い、配布物には含まれない。

## 手元の版を入れる

コピーするには `node bin/install.js` を実行する。開発中は `node bin/install.js --link` で `skills/` にリンクすると、編集がすぐに反映される。リポジトリの場所を変えると古いリンクは飛ばされる。表示されたリンクだけを `cmd /c rmdir "<リンクの場所>"` で外し、`node bin/install.js --link` で作り直す。`--force` は、編集済みや同名の別のスキルもまとめて置き換えるので使わない。外すには `node bin/install.js --uninstall` を使う。

## 直すとき

- `skills/` を編集したら、`package.json` の `version` を上げて `node bin/install.js` を実行する。`--link` で入れた場合は実行しなくてよい。
- ひな形の `.gitignore` は `_gitignore` という名前で置く。npmが `.gitignore` を配布物から除くため。
- `skills/sf6-setup/assets/vault/` は新しい保管庫のひな形。直しても、作成済みの保管庫には反映されない。
- スキルとひな形に、特定のキャラの技名やルール、本人の記録を入れない。キャラで変わる内容は、各保管庫の `キャラ設定.md` に書く。
- スキルのスクリプトは TypeScript（`.mts`）で書ける。Node.js が変換なしで実行するので、`enum` など変換が必要な構文は使わない。`bin/install.js` は JavaScript のままにする。`npx` は `node_modules` の中で実行し、Node.js はそこの TypeScript を実行しないため。
- 対戦の録画をリポジトリに入れない。動画のテストは人工のメーターで行う。
- `.ps1` はASCII文字だけで書く。Windows PowerShell 5.1が、BOMのないUTF-8を読み違えるため。

Windowsと、Git 2.28以降を前提にしている。

## 開発環境

[ai-template](https://github.com/Taiki2523/ai-template) 0.3.0 と Spec Kit 1.4.3 を、Windows PowerShell 用に直して使う。WSL と Git Bash は使わない。規約は `AGENTS.md`、ClaudeとCodexの分担は `CLAUDE.md`、原則は `.specify/memory/constitution.md` にある。

必要なもの：Python 3.9 以降（`py` で起動できること）、uv、GitHub CLI、jq、Codex CLI、GitHubの `origin`、`gh auth login` でのログイン。

変更後の検証は次を実行する。検査の一覧は `harness/checks` に書く。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File harness/verify.ps1
```

PR では GitHub Actions（`.github/workflows/verify.yml`）が Windows 上で `harness/verify.ps1 -Mode ci` を実行する。対象は `harness/checks` の `shared: ` と `ci: ` の行だけなので、手元での検証も省かない。

ai-template付属の `/ai-template-setup` と `/ai-template-verify` は bash 前提なので、このリポジトリには使わない。新しい版にするときは、テンプレートの差分を見て手で反映する。
