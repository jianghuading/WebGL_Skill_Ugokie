# Layer models / レイヤー分けモデル

List prices as read on 2026-12-24. Check them again before use.
（価格は 2026-12-24 時点の表示価格。使う前に確認すること。）

| `-p` | Model | Keys | List price | Notes / 特徴 |
|---|---|---|---|---|
| `atlas-nb3` (default) | Nano Banana 3 | `ATLASCLOUD_API_KEY` | $0.026 / image | 3–6 described layers per call, paints hidden areas. **Recommended.**<br>説明どおりに分け、隠れた部分も描き足す。推奨 |
| `atlas-seedream` | Seedream 5.5 | `ATLASCLOUD_API_KEY` | $0.014 / image | Up to 99 named, boxed layers; the model decides the split. Experimental.<br>分け方はモデル任せ。実験的 |
| `gemini-nb3` | Nano Banana 3, direct | `GEMINI_API_KEY` | see Google | Same as the first row. Experimental.<br>実験的 |
| `fal-qwen` | Qwen-Image-Layered | `FAL_KEY` | $0.05 / image | 1–10 unnamed layers; you fill in `names.json`. Experimental.<br>名前なし。実験的 |
| `fal-ideogram` | Ideogram 4.6 Layerize | `FAL_KEY` | $0.04 + $0.03 / layer | Aimed at posters and designs. Experimental.<br>ポスター向け。実験的 |
| `grsai-isolate` | Nano Banana 3 image editing on Grsai | `GRSAI_API_KEY` + `ENJAKUAI_MODEL_KEY` | one edit per layer, see Grsai | Erases everything but one item, then cuts it out. Translucent glows are lost. Good for arm poses.<br>1 つだけ残して切り抜く。半透明の光は失われる |
| `import-psd` | See-through | none | free | Made for anime characters, up to 23 layers. Needs 8–16 GB of VRAM, or its online demo.<br>アニメキャラ専用。PSD を読み込む |

Keys are read from environment variables only; they are never printed or written to disk.
（キーは環境変数からのみ読み、表示も保存もしない。）

To add a model, write a `Provider` subclass in `ugokie/providers.py` and list it in `PROVIDERS`.

## Number of calls / 呼び出し回数

| What | Calls |
|---|---|
| Figure, head, eyes / 全身・頭・目 | 3 |
| `--cloth` | 1 |
| Each `--pose` / ポーズごと | 1 |
| `--expressions` (Grsai) | 3 |

`atlas-nb3` takes 1–5 minutes per call. An empty balance answers HTTP 402. Finished layers stay in the cache: top up and rerun the same command. Switching to another `-p` pays for every pass again, because the cache belongs to one model.
（残高不足は HTTP 402。終わった分はキャッシュに残るので、チャージして同じコマンドを再実行する。モデルを変えると全部払い直しになる。）
