# 共通ルール

Claude Code と Codex の両方に適用する。作業の進め方と分担は `CLAUDE.md` に置く。

- 仕様・計画・タスクは Spec Kit で管理する。脆弱性の修正は `vulnerability-response` Skill の判定に従う。
- 作業はすべて Windows 上で行う。コマンドは Windows PowerShell で実行し、WSL と Git Bash（`bash`、`sh`）は使わない。
- `.ps1` は `powershell -NoProfile -ExecutionPolicy Bypass -File <パス>` で実行する。Python は `py -3 -X utf8` で実行する（`python` と `python3` はストアへの誘導が起動するため使わない）。
- JSONをターミナルに表示するときは `jq` を使う。ファイル全体は `jq . path/to/file.json`、コマンドが返すJSONは `cmd /c "command | jq ."` で表示する（PowerShell のパイプは日本語が文字化けするため）。
- 作業ブランチは type/topic、コミット件名は type(scope): summary（scope 省略可）とする。
- 既定ブランチへの変更は直接 push せず PR を経由し、利用者本人がマージする。他者の承認は不要。
- 変更後は `powershell -NoProfile -ExecutionPolicy Bypass -File harness/verify.ps1` を実行し、失敗したチェックと終了コードを報告する。必須チェックの未実行は、理由を添えて報告する。
- アプリ固有のテストや lint を導入したら、`harness/checks` に登録する。CI でも実行する行には `shared: `（CI だけなら `ci: `）を付ける。

## 脆弱性対応

- 脆弱性や認証情報の漏洩を扱うときは `vulnerability-response` Skill に従う。Spec Kit を使うかもこの Skill で決める。
- 公開の Issue、PR、コミット、ログに、攻撃手順、悪用条件、認証情報を書かない。漏洩した認証情報は、まず失効・再発行を利用者に依頼する。

## Codex が Claude から依頼を受けた場合

- 依頼された範囲だけを変更する。コミット、push、PR 操作はしない。
- 仕様や設計の判断が必要になったら、推測で決めず、作業を止めて質問を報告する。
- `harness/verify.ps1` はネットワークが必要なため Claude が実行する。依頼で指定された検証を実行する。
- 最後の報告は、変更ファイル、検証結果、残課題に絞る。

## 仕様のライフサイクル

`docs/specs/README.md` があるプロジェクトに適用する。

- 現在の振る舞いは `docs/specs/` を読む。`specs/` は作業中の Feature、`specs-archive/` は終了した Feature の記録とする。
- `specs-archive/` は、経緯の調査か利用者の指示がある場合だけ読む。現役のコード、テスト、文書から参照しない。
- 永続仕様がコードやテストと食い違う場合は、どちらかに合わせず利用者に報告する。
- Feature は次の順で完了する。実装と同じ PR で行う。
  1. 全タスクの完了と、収束確認で残作業がないことを確認し、使い続けるファイルを Feature の外へ移す
  2. 利用者が反映内容を確認し、永続仕様を更新する（仕様が変わらない場合は理由を記録する）
  3. アーカイブする
  4. 反映とアーカイブを含む最終差分で、検証の成功と別セッションのレビューを確認する
- 中止した Feature は永続仕様に反映せず、理由を `spec.md` の先頭に書いてアーカイブする。
- アーカイブは `spec-archive` Skill の手順に従う。移動先が既にあれば中止する。追跡ファイルがなければ `Move-Item` で移し、`git add specs-archive/<Feature>` を実行する。
- タスクに分けない修正でも、振る舞いが変われば永続仕様を更新する。
- レビューでは、永続仕様の矛盾、反映漏れ、置き換えた記述の残りを確認する。
