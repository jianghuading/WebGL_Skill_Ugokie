# Layer models / レイヤー分けモデル

List prices as read on 2026-12-24. Check them again before use.
（価格は 2026-12-24 時点の表示価格。使う前に確認すること。）

| `-p` | Model | Keys | List price | Notes / 特徴 |
|---|---|---|---|---|
| `atlas-nb3` (default) | Nano Banana 3 | `ATLASCLOUD_API_KEY` | $0.026 / image | 3–6 described layers per call, paints hidden areas. **Recommended.**<br>説明どおりに分け、隠れた部分も描き足す。推奨 |
| `grsai-nb3` | Nano Banana 3 on Grsai | `GRSAI_API_KEY` | 1,400 credits / call | Splits the figure in two calls and mends the result against your picture (below).<br>全身を 2 回に分けて頼み、元絵と見比べて直す |
| `atlas-seedream` | Seedream 5.5 | `ATLASCLOUD_API_KEY` | $0.014 / image | Up to 99 named, boxed layers; the model decides the split. Experimental.<br>分け方はモデル任せ。実験的 |
| `gemini-nb3` | Nano Banana 3, direct | `GEMINI_API_KEY` | see Google | Same as the first row. Experimental.<br>実験的 |
| `fal-qwen` | Qwen-Image-Layered | `FAL_KEY` | $0.05 / image | 1–10 unnamed layers; you fill in `names.json`. Experimental.<br>名前なし。実験的 |
| `fal-ideogram` | Ideogram 4.6 Layerize | `FAL_KEY` | $0.04 + $0.03 / layer | Aimed at posters and designs. Experimental.<br>ポスター向け。実験的 |
| `grsai-isolate` | Nano Banana 3 image editing on Grsai | `GRSAI_API_KEY` + `ENJAKUAI_MODEL_KEY` | one edit per layer, see Grsai | Erases everything but one item, then cuts it out. Translucent glows are lost. Good for arm poses.<br>1 つだけ残して切り抜く。半透明の光は失われる |
| `import-psd` | See-through | none | free | Made for anime characters, up to 23 layers. Needs 8–16 GB of VRAM, or its online demo.<br>アニメキャラ専用。PSD を読み込む |

Keys are read from environment variables only; they are never printed or written to disk.
（キーは環境変数からのみ読み、表示も保存もしない。）

To add a model, write a `Provider` subclass in `ugokie/providers.py` and list it in `PROVIDERS`.

## Two calls for the figure / 全身を 2 回に分ける

> 日本語：`grsai-nb3` は、奥（背景・後ろ髪・腕のない体）と手前（腕・頭・飾り）を別々に頼む。どちらにも「残り全部」の層を置くので、袖が体に残ったり、腰に穴が開いたりしにくい。2 回は同時に走り、別々にキャッシュされる。

Asked for every layer at once, `grsai-nb3` tends to leave sleeves in the body and a hole at the waist. It is therefore asked twice, for what lies behind (background, back hair, a body without arms) and for what lies in front (arms, head, headwear). Each call also has a layer for everything left over, which is thrown away. The two run at the same time and are cached separately, so a failed one is the only one paid for again.

`ugokie/mend.py` then compares the stacked layers with your picture. It removes strands of hair that you did not draw, opens a neck that covers the collar, puts back cloth and patterns that were lost, trims what was painted too large, and matches the tone of each layer. It adds only pixels from your own picture. `split.json` shows the share of visibly wrong pixels before and after under `mend`. This needs a transparent or plain background; on a painted one it is skipped.

`grsai-nb3` sometimes returns the right layers in the wrong order, or one of them twice. `ugokie/order.py` recognises them by stacking them every possible way and keeping the one closest to your picture. The result is under `layers` in `split.json`; a `names.json` in the raw folder overrides it.

## Number of calls / 呼び出し回数

| What | Calls |
|---|---|
| Figure, head, eyes / 全身・頭・目 | 3 (`grsai-nb3`: 4) |
| `--cloth` | 1 |
| Each `--pose` / ポーズごと | 1 |
| `--expressions` (Grsai) | 3 |

Nano Banana 3 takes 1–5 minutes per call. An empty balance answers HTTP 402. Finished layers stay in the cache: top up and rerun the same command. Switching to another `-p` pays for every pass again, because the cache belongs to one model.
（残高不足は HTTP 402。終わった分はキャッシュに残るので、チャージして同じコマンドを再実行する。モデルを変えると全部払い直しになる。）
