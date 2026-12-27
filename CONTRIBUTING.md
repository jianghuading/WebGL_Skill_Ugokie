# Contributing / 開発に参加する

Bug reports and pull requests are welcome. For a character that looks wrong, attach `contact.jpg` and the matching `compare-*.jpg`, and only art you may share.

## Set up

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
node --no-warnings engine/build.mjs && node --test engine/test/*.test.ts   # Node 22.18+
.venv/bin/python -m unittest discover -s tests                             # no network, no keys
```

`engine/dist` is committed: run the build after every change in `engine/src`.

Code comments are in Japanese; names, messages and docs are in English.

| Step | Where | What |
|---|---|---|
| Split | `ugokie/split.py`, `providers.py`, `order.py`, `mend.py` | Three calls (figure, head, eyes), plus cloth and arm poses; layers are registered back to the source. A provider with `two_sets` gets the figure in two calls, mended against the source |
| Repair | `ugokie/parts.py`, `expressions.py` | Closes holes behind the face, removes repeated ribbons and skin, extracts drawn expressions |
| Cloth | `ugokie/cloth.py` | Frees the front hem and the sleeves below the hands, and extends the cloth behind them so that no background shows |
| Rig | `ugokie/rig.py` | Measures joints from the pixels and writes `rig.json` |
| Animate | `engine/src/` | Mesh deformation, damped-oscillator physics, soft clipping, arm transitions and Japanese lip sync |

## License of contributions

Ugokie is offered under AGPL-3.0 and under a paid [commercial license](COMMERCIAL.md). By opening a pull request you confirm that the work is yours, and you allow Suzatei to distribute it under both.

> 日本語：プルリクエストを送ることで、その内容が自分の作品であること、および AGPL-3.0 と有料の商用ライセンスの両方で配布されることに同意したものとします。
