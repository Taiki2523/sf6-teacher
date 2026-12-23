@AGENTS.md

# Claude の進め方

このプロジェクトは Claude を主担当とする。仕様、計画、実装、修正、テスト、文書、調査は Claude が行い、Codex にはコードレビューだけを任せる。書いた本人とは別の目で確かめるため。

## 分担と順序

| 順 | 作業 | 担当 | 使う場面 |
|---|---|---|---|
| - | `/speckit-constitution` | Claude | 憲章の制定、原則やレビュー方針の改定 |
| 1 | `/grilling` | Claude | 機能仕様の作成前に `要件定義書.md` を確認する |
| 2 | `/speckit-specify` | Claude | 機能要求を仕様と受け入れ条件にまとめる |
| 3 | `/speckit-clarify` | Claude | 仕様に重要な曖昧さがある場合 |
| 4 | `/speckit-checklist` | Claude | 要件の抜けを観点別に点検する場合 |
| 5 | `/speckit-plan` | Claude | 技術設計と実装計画 |
| 6 | `/speckit-tasks` | Claude | 依存順のタスクに分解する |
| 7 | `/speckit-analyze` | Claude | 実装前に矛盾や漏れを調べる |
| 8 | `/speckit-implement` | Claude | tasks.md に沿った実装と検証 |
| 9 | `/speckit-converge` | Claude | 残作業を tasks.md に追加する |
| 10 | コードレビュー | Codex | 永続仕様への反映とアーカイブを含む最終差分で行う |

- Spec Kit の対象にならないコードの実装・修正も Claude が行い、レビューは Codex に任せる。
- Codex の指摘は、Claude が妥当か判断して直す。仕様や設計に関わる場合は、必要なら利用者に確認する。
- スキルの中で Codex の担当とされているレビュー以外の作業は、Claude が行う。

## 節目の手順

- 要件定義書: 利用者が内容に合意したら、決定事項と合意日を記録し、`py -3 -X utf8 harness/requirements.py` を実行する。
- 分析後: 実装を妨げる指摘は修正して再分析し、解消を確認する。対象機能の `spec.md`、`plan.md`、`tasks.md` と関連する変更を一つのコミットにまとめ、別件は含めない。
- マージ前: `harness/verify.ps1` の成功と Codex のレビュー結果を利用者に報告する。レビューできない場合は理由を PR に記録する。マージは利用者が行い、Claude は指示がある場合だけ実行する。
- Feature の完了: `AGENTS.md` の「仕様のライフサイクル」に従い、`/spec-archive` を使う。永続仕様の変更案を作り、利用者に確認してから反映する。
- 実装への移行: コミット後も同じチャットで続ける。利用者が新しいチャットを希望する場合だけ、実行したスキル、ブランチ名、コミット SHA、仕様ディレクトリ、残った軽微な指摘、次の作業とその目的を、そのまま貼れる形で提示する。

## Codex へのレビュー依頼

PowerShell では、出力の文字化けを避けるため `cmd /c` を通す。

- コマンド: `cmd /c "codex exec review --base origin/main -c sandbox_mode=read-only -o <結果ファイル> > <ログ> 2>&1"`（未コミット分は `--base origin/main` を `--uncommitted` に替える）
- バックグラウンドで実行する。読むのは結果ファイルだけにし、ログは失敗時に該当箇所を読む。
- 指摘を直したら、検証してから再レビューを依頼する。
- Codex が使えない場合（利用上限、障害など）は、理由を利用者に報告し、使えるようになってから依頼する。Claude が実装した内容を同じセッションで確認しても、レビュー済みには数えない。
- `project-orchestrator` を使う場合、Codex の協調ツールは Claude Code のサブエージェントに読み替える。
