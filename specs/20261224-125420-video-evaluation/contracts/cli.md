# Contract: スクリプト

どちらも Node.js 22.18 以降で動き、結果の JSON を UTF-8 で標準出力に、説明を標準エラーに出す。成功は0、それ以外は1。

## analyze-video.mts

```powershell
node <スキル>/scripts/analyze-video.mts --video <動画> --player <1|2> [--from <秒>] [--to <秒>]
node <スキル>/scripts/analyze-video.mts --video <動画> --shots <秒,秒,...> --out <フォルダ>
```

| 引数 | 内容 |
|---|---|
| `--player` | 本人が PLAYER1 と PLAYER2 のどちらか。省略時は推測せず、失敗にする |
| `--from` `--to` | 評価する範囲。1本に複数の試合があるときに使う |
| `--shots` | 指定した時刻の前後4コマを1枚に並べた画像を作る。1回12枚まで |
| `--out` | 画像の置き場所。保管庫の外の一時フォルダ |

```json
{
  "video": { "seconds": 99.8, "width": 1920, "height": 1080, "fps": 60 },
  "coverage": { "read": 0.99, "unreadable": [] },
  "scenes": [
    { "id": "s01", "time": 65.0, "kind": "punish", "result": "late",
      "advantage": 13, "wait": 10, "startup": 7, "late": 4, "unknown": [] }
  ]
}
```

| `kind` | `result` | 意味 |
|---|---|---|
| `punish` | `in-time` `late` `none` | 有利な間に届く反撃を出した、遅れた、出さなかった |
| `antiair` | `hit` `no-hit` `none` | 相手の空中の間に出した攻撃の後に相手が行動不能になった、ならなかった、攻撃を出さなかった |
| `wakeup` | `self` `opponent` | 起き上がったのが本人か相手か |

`antiair` は `selfStun`（本人がその後に行動不能になったか）も返す。`wakeup` は、起き上がりを0とした攻める側の持続の始まりと終わりを `attackStart` と `attackEnd`、起き上がった側が最初に出した攻撃までのフレーム数を `wait`、本人がその攻防で行動不能になったかを `selfStun` で返す。

動画は読み取り専用で開く。次の場合は `error` に理由を入れて失敗する: `ffmpeg-not-found`、`video-not-found`、`meter-not-found`、`unsupported-video`、`player-required`、`invalid-argument`。

## save-video.mts

```powershell
node <スキル>/scripts/save-video.mts --vault <保管庫> --video <動画> --date <YYYY-MM-DD> --opponent <キャラ>
```

1. `キャラ設定.md` がある保管庫で、`動画` フォルダが Git の対象から外れていることを確かめる。外れていなければ `not-ignored` で失敗し、何もコピーしない。設定は変えない。
2. 空き容量を確かめてコピーし、大きさが同じことを確かめる。元の動画は変えない。同じ中身の動画が既にあれば、それを使う。
3. `{ "saved": "動画/…", "reused": false, "totalBytes": 0, "overLimit": false, "oldest": [] }` を返す。10GB を超えたら `oldest` に古い順の名前と大きさを入れる。消す機能は持たない。

失敗の理由は `not-a-vault`、`video-not-found`、`not-ignored`、`git-failed`、`no-space`、`invalid-argument`。
