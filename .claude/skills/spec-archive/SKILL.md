---
name: spec-archive
description: 完了した Feature を永続仕様に反映してアーカイブする。中止した Feature の記録にも使う。
---

`docs/specs/README.md` があるプロジェクトで使う。Claude と Codex の分担は `CLAUDE.md` に従う。

1. 移動先に同名の Feature があれば、作業を止めて報告する。完了として扱う場合は、`tasks.md` にタスクがあり全件完了していること、`speckit-converge` で残作業がないこと、今後も使うファイルを Feature の外へ移したことを確認する。条件を満たさなければ作業を止める。
2. 完了した Feature は、Codex が反映先の領域を選び、永続仕様の変更案と既存の記述との矛盾をまとめる。Claude は仕様の判断と反映内容を利用者に確認し、確認後に永続仕様と領域一覧を更新する。由来には Feature 名を文字列で記載する。仕様が変わらなければ「反映なし」と理由を記録する。中止した Feature は、`spec.md` の先頭に中止理由を1行書き、永続仕様への反映を省く。
3. `New-Item -ItemType Directory -Force specs-archive` を実行し、`git mv specs/<Feature> specs-archive/<Feature>` で名前を保って移動する。追跡ファイルがなければ `Move-Item` で移し、`git add specs-archive/<Feature>` を実行する。
4. 現役のコード、テスト、文書からの参照を直す。`.specify/feature.json` が対象を指していれば削除する。
5. `py -3 -X utf8 harness/spec-lifecycle.py` を実行する。反映とアーカイブを実装と同じ PR に含め、最終差分で `harness/verify.ps1` の成功と別セッションの AI レビューを確認する。
