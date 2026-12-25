# Implementation Plan: 保管庫を作る前に環境を点検する

**Date**: 2026-12-25 | **Spec**: [spec.md](spec.md)

## Summary

点検だけを行う `check-env.ps1` を `sf6-setup` に加え、手順書の最初で実行する。`new-vault.ps1` も同じ点検を使い、Git が使えなければ作成前に止める。

## Technical Context

Windows PowerShell 5.1。追加の依存はない。テストは `node --test` で、`PATH` を仮のコマンドだけにして状態を作る。

## 設計の判断

- 結果は JSON で返す。`node` と `git` は `status`（`ok`、`old`、`missing`）、`version`、`required`、`obsidian` は `status` だけを持つ。
- 不足があっても終了コードは 0 とする。不足は点検の失敗ではないため。
- Obsidian は `PATH` に入らない。ユーザー用と全員用の導入先、`obsidian://` を開くプログラムの順に探す。Codex が別の Windows ユーザーで動くと見つからないことがあるので、最後は本人に聞く。
- 必要な版は README とスクリプトの両方に書くので、テストで一致を確かめる。

## Constitution Check

| 原則 | 判定 | 理由 |
|---|---|---|
| I. 全キャラ共通 | 適合 | キャラの情報を扱わない |
| II. Windows だけで完結 | 適合 | PowerShell 5.1 と winget だけを使う。スクリプトは ASCII |
| III. 利用者のデータを守る | 適合 | 点検は何も変えず、導入は了承後だけ |
| IV. 両方で使える | 適合 | 手順は共通。`version` を上げる |
| V. 検証を正直に扱う | 適合 | 未確認の項目を PR に書く |
