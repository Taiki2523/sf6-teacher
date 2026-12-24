## 変更の内容と理由

<!-- 何を、なぜ変えたか。関連する Issue があれば番号を書く。 -->

## 検証

<!-- 実行したコマンドと結果。実行できなかったものは理由を書く。 -->

- [ ] `powershell -NoProfile -ExecutionPolicy Bypass -File harness/verify.ps1 -Mode ci` が成功した

## 確認

- [ ] 認証情報、個人情報、本人の対戦記録、フレームデータを含まない
- [ ] 振る舞いが変わる場合は、`docs/specs/` を更新した
- [ ] `skills/` を変えた場合は、`package.json` の `version` を上げた

<!-- 脆弱性の詳細はここに書かず、SECURITY.md の方法で報告してください。 -->
