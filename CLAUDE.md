@AGENTS.md

# Claude の進め方

このプロジェクトは Claude を主担当とする。判断や設計は Claude が行い、手順が決まった作業と実装・レビューは Codex に任せる。目的は Claude のトークン節約。

## 分担と順序

| 順 | 作業 | 担当 | 使う場面 |
|---|---|---|---|
| - | `/speckit-constitution` | Claude | 憲章の制定、原則やレビュー方針の改定 |
| 1 | `/grilling` | Claude | 機能仕様の作成前に `要件定義書.md` を確認する |
| 2 | `/speckit-specify` | Claude | 機能要求を仕様と受け入れ条件にまとめる |
| 3 | `/speckit-clarify` | Claude | 仕様に重要な曖昧さがある場合 |
| 4 | `/speckit-checklist` | Claude | 要件の抜けを観点別に点検する場合 |
| 5 | `/speckit-plan` | Claude | 技術設計と実装計画 |
| 6 | `$speckit-tasks` | Codex | 依存順のタスクに分解する |
| 7 | `$speckit-analyze` | Codex | 実装前に矛盾や漏れを調べる |
| 8 | `$speckit-implement` | Codex | tasks.md に沿った実装と検証 |
| 9 | コードレビュー | Codex | 実装とは別のセッションで行う |
| 10 | `$speckit-converge` | Codex | 残作業を tasks.md に追加する |

- 対話、Git 操作、`harness/verify.ps1` の実行、結果の確認は Claude が行う。
- Spec Kit の対象にならないコードの実装・修正とレビューも Codex に任せる。
- Codex の指摘や質問が仕様や設計に関わる場合は、Claude が判断し、必要なら利用者に確認する。

## 調査の分担

- Codex: コードの広い調査（影響範囲、原因の切り分け）と、大量の資料の収集・照合
- Claude: 数ファイルの確認や1〜2回の検索で済む調査、出典の信頼性の判断、技術選定、plan の結論
- Codex には結論と根拠（ファイルの行、出典 URL）だけを短く報告させる。Claude は判断に影響する根拠だけを確認する。

## 節目の手順

- 要件定義書: 利用者が内容に合意したら、決定事項と合意日を記録し、`py -3 -X utf8 harness/requirements.py` を実行する。
- 分析後: 実装を妨げる指摘は修正して再分析し、解消を確認する。対象機能の `spec.md`、`plan.md`、`tasks.md` と関連する変更を一つのコミットにまとめ、別件は含めない。
- マージ前: `harness/verify.ps1` の成功と Codex のレビュー結果を利用者に報告する。レビューできない場合は理由を PR に記録する。マージは利用者が行い、Claude は指示がある場合だけ実行する。
- Feature の完了: `AGENTS.md` の「仕様のライフサイクル」に従い、`/spec-archive` を使う。永続仕様の変更案は Codex に作らせ、矛盾の判断、利用者への確認、アーカイブの Git 操作は Claude が行う。
- 実装への移行: コミット後も同じチャットで続ける。実装は Codex かサブエージェントに任せ、結果だけを受け取る。利用者が新しいチャットを希望する場合だけ、実行したスキル、ブランチ名、コミット SHA、仕様ディレクトリ、残った軽微な指摘、次の作業とその目的を、そのまま貼れる形で提示する。

## Codex への依頼

PowerShell では `<` で入力を渡せないため、`cmd /c` を通す。

- 実装と文書作業: `cmd /c "codex exec -s workspace-write -o <結果ファイル> - < <依頼ファイル> > <ログ> 2>&1"`
- 調査: `cmd /c "codex exec -s read-only -o <結果ファイル> - < <依頼ファイル> > <ログ> 2>&1"`（Web 調査は `-c web_search=live` を加える）
- レビュー: `cmd /c "codex exec review --base origin/main -c sandbox_mode=read-only -o <結果ファイル> > <ログ> 2>&1"`（未コミット分は `--base origin/main` を `--uncommitted` に替える）
- ビルドやテストのキャッシュがサンドボックス外にある場合は、`-c shell_environment_policy.set.<変数名>=%TEMP%\<ディレクトリ>` で書き込める場所を指定する。
- 依頼には使うスキル、目的、仕様ディレクトリまたは対象パス、完了条件、検証コマンドを書き、ファイル内容は貼らない。
- 長い処理はバックグラウンドで実行する。読むのは結果ファイルだけにし、ログは失敗時に該当箇所を読む。
- 実装結果は `git status --short`（新規ファイル）、`git diff --stat` と検証結果で確認し、差分全体を読み直さない。
- Codex が使えない場合（利用上限、障害など）は、Claude が代わりに作業してよい。代行した作業と理由を利用者に報告する。Claude が実装した内容を同じセッションで確認しても、レビュー済みには数えない。
- `project-orchestrator` を使う場合、Codex の協調ツールは Claude Code のサブエージェントに読み替える。
