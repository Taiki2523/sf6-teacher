# キャラ育成（SF6共通スキル）

ストリートファイター6の育成保管庫（Obsidian）で使う、全キャラ共通のAIスキル。ClaudeとCodexの両方で使う。記録やキャラ固有の設定は、キャラごとの保管庫に置く。

| スキル | 役割 |
|---|---|
| `sf6-setup` | 新しいキャラの保管庫を作る |
| `sf6-coach` | 練習提案、結果の記録、成長確認、週次レビュー |
| `sf6-task` | 今日の練習メニューをHTMLにする |

## 入れる

Node.js 18以降が必要。次の2つを順に実行する。

```powershell
npm.cmd install -g E:\10_Obsidian\キャラ育成
```

```powershell
sf6-skills.cmd
```

`.cmd` を付けるのは、PowerShellの既定の設定では `npm` や `sf6-skills` だけだとスクリプトの実行がブロックされるため。

`~/.claude/skills` と `~/.agents/skills`（Codex）に3つのスキルをコピーする。新しいセッションから使える。

| コマンド | 動作 |
|---|---|
| `sf6-skills` | 入れる。もう一度実行すると今の内容に更新する |
| `sf6-skills --link` | コピーの代わりにリンクを作る。`skills/` の編集がすぐ反映される、開発用の入れ方。フォルダ名や場所を変えたら実行し直す |
| `sf6-skills --uninstall` | 外す |
| `--force` を付ける | 入れた後に編集されたスキルや、同じ名前の別のスキルも置き換える |

このフォルダはスキルの本体で、キャラの保管庫ではない。保管庫は、`キャミィ育成` のように別のフォルダに作る。

## 直すとき

- `skills/` を編集したら、`package.json` の `version` を上げて `sf6-skills` を実行する。`--link` で入れた場合は実行しなくてよい。
- ひな形の `.gitignore` は `_gitignore` という名前で置く。npmが `.gitignore` を配布物から除くため。
- `skills/sf6-setup/assets/vault/` は新しい保管庫のひな形。直しても、作成済みの保管庫には反映されない。
- スキルとひな形に、特定のキャラの技名やルール、本人の記録を入れない。キャラで変わる内容は、各保管庫の `キャラ設定.md` に書く。
- `.ps1` はASCII文字だけで書く。Windows PowerShell 5.1が、BOMのないUTF-8を読み違えるため。

Windowsと、Git 2.28以降を前提にしている。

## 開発環境

[ai-template](https://github.com/Taiki2523/ai-template) 0.3.0 と Spec Kit 1.4.3 を、Windows PowerShell 用に直して使う。WSL と Git Bash は使わない。規約は `AGENTS.md`、ClaudeとCodexの分担は `CLAUDE.md`、原則は `.specify/memory/constitution.md` にある。

必要なもの：Python 3（`py` で起動できること）、uv、GitHub CLI、jq、Codex CLI、GitHubの `origin`、`gh auth login` でのログイン。

変更後の検証は次を実行する。検査の一覧は `harness/checks` に書く。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File harness/verify.ps1
```

ai-template付属の `/ai-template-setup` と `/ai-template-verify` は bash 前提なので、このリポジトリには使わない。新しい版にするときは、テンプレートの差分を見て手で反映する。
