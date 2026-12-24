# Fixing what you see / 見た目の直し方

> 日本語：まず `out/name/raw/<pass>/<hash>/` の生レイヤーを見る。ほとんどの問題はそこで分かる。有料の呼び出しより後の処理は、何度やり直しても無料。

Look at the raw layers in `out/name/raw/<pass>/<hash>/` first: most problems are visible there. Everything after the paid calls reruns for free.

| Symptom | Cause and fix | 症状（日本語） |
|---|---|---|
| A layer is empty, or a feature landed in the wrong layer | Rename through `names.json` in that raw folder (`{"0": "background", ...}`, null drops a layer), or edit that slot's sentence in `PASSES` (`ugokie/split.py`) and rerun. A changed sentence makes that pass a new paid call. | レイヤーが空、または部品が別のレイヤーにある |
| One pass came out badly | Move its raw folder aside and rerun. Only that pass is paid again; later passes also repeat if their crop shifts. | 1 回分だけ出来が悪い |
| With `grsai-nb3`: a strand is missing, or cloth came back in the wrong layer | Compare `raw/figure-under/` and `raw/figure-over/` with the result. The distances are in `_trim_hair`, `_put_back` and `_correct` in `ugokie/mend.py`, in hundredths of the head height. | `grsai-nb3` で、毛束が消えた、または布が別の層に戻った |
| A face-shaped hole or bright patch behind a turned head | `fill_behind_face` closes real holes. A bright patch means the model painted front hair into `back_hair`: redo the figure pass. | 振り向くと後ろ髪に顔型の穴や明るい部分がある |
| Something held in front of the chest is behind the hair, or a shoulder is in front of it | `lift_hands` in `ugokie/parts.py`. It only runs when the hands meet in the middle; such arms follow the torso and have no lift slider. | 持ち物が髪の後ろ、または肩が持ち物の前に出る |
| A feature has a visible skin-coloured edge | `drop_skin`: raise its two distances. | 部品の縁に肌色が見える |
| Eyebrows in a different colour from the drawing | `match_colour` needs some brow that no hair covers. With none, recolour the raw layer. | 眉の色が元絵と違う |
| Eye whites, iris or lashes do not line up | The eyes pass reports `unverified` in `split.json` when there was too little texture to register. Compare with `compare-*.jpg`; if shifted, redo the eyes pass. | 白目・瞳・まつ毛がずれている |
| Closed eyes or open mouth look crude | They were painted, not drawn. Run again with `--expressions`; finished layers come from the cache. | 閉じた目や開いた口が雑に見える |
| Doubled jaw line, or a wrong drawing, during a smile | The drawings are in `raw/expressions/`: delete the bad one and run again. | 笑うとあごの線が二重になる |
| Neck, chin, hips or mouth bend in the wrong place | Correct that point under `anchors` in `rig.json` (canvas pixels). Rerunning the import overwrites it. | 首・あご・腰・口の曲がる位置が違う |
| A dark gap between cuff and forearm | The whole arm must exist as `hands_back@pose` under the sleeve. Without a pose picture (`--pose`), it is not made. | 袖口と前腕の間に暗い隙間 |
| Background shows through between sleeve and ribbon | They must share a chain, pivot and `reach` (`drape_L/R` in `ugokie/rig.py`); separate chains tear them apart. | 袖とリボンの間に背景が見える |
| A sleeve drags a second ribbon or hem along | `without` in `ugokie/cloth.py` (`without_scraps` when the ribbon is part of the body) compares lines and colours with the ribbons and rear skirt; loosen its 34. | 袖が別のリボンや裾まで引っ張る |
| A hand has scraps of sleeve on it, or is nibbled | `as_drawn`: its 20 is the colour distance between skin and cloth. | 手に袖の切れ端が付く、または手が欠ける |
| The figure jumps when the pose changes | The pose drawing moved. Measure head and feet against the source; more than 1 px means drawing it again. | ポーズが変わると体がずれる |
| A prop in the hand bends like cloth | Run again with `--stiff-arms`; the calls come from the cache. | 手に持った物が布のように曲がる |
| Cloth sways too much or too little | `breeze` (whole piece) and `ripple` (waves along it) under `physics` in `rig.json`. The defaults are `FREE_CLOTH` and `CHAINS` in `ugokie/rig.py`. | 布の揺れが強すぎる・弱すぎる |
| The front hem does not move | It needs `--cloth`, and a skirt at least 1.2 times as wide as the legs: `_split_hem` in `ugokie/cloth.py`. | 前の裾が動かない |
| Hair swings too much, too little or too fast | `physics` in `rig.json`: `hz` speed, `damping` how soon it stops, `inertia` how far it lags, `gravity` how upright it hangs. | 髪の揺れが強すぎる・弱すぎる・速すぎる |
| Turning goes too far for this drawing | Lower `RANGES.headX` in `engine/src/types.ts` and rebuild. One front view holds up to about 30 degrees. | 頭の回転が大きすぎる |
