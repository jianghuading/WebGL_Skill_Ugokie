# Lila · Standing combat

[![Original and Noël outfits in sync during Lila’s standing combat sequence](preview.webp)](https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/examples/lila/standing-60.mp4)

**[Watch the standing combat reel](https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/examples/lila/standing-60.mp4)** · 18.2 seconds · 1440 × 720 · 60 FPS · silent

> **Demo only. No commercial use or reuse in other works.** The [character and assets](LICENSE.md) are excluded from both code licenses.

## Run the viewer

From the repository root, run the following command and open [the local viewer](http://127.0.0.1:8000/). Use a recent Chrome or Edge with WebGL2 enabled. No API key or package install is needed.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory examples/lila
```

For a portable copy, run `python examples/lila/build_offline.py` and open the generated `examples/lila/lila-offline.html` in your browser. The offline file embeds both outfits and all clips.

| Key | Viewer control |
| --- | --- |
| Space | Play or pause |
| ← → | Step one frame |
| ↑ ↓ | Select a clip |
| H | Original, Noël or both |
| B | Show joints |
| F | Toggle attack effects |
| M / R | Mirror / reset view |

## Inspect the grip

![The motion inspector at the first thrust, with both outfits, the rig visible and effects off](inspector.png)

1. Select **02 · Needle thrust** and click **0.42**. The viewer pauses on frame 27, the first sample at or after the hit.
2. Press **B** for the rig and **F** to hide the trail. Follow the elbow, wrist and orange grip marker as you step through the attack.
3. Try **08 · Dazed** to check the relaxed grip, then **09 · Sunfall** to see the weapon clear the ears during the overhead lift.

Both outfits use the same 39-joint rig for the ten standing moves. The hand closes around the handle while the wrist follows the forearm. The viewer reads the same sampled geometry as the Godot preview and draws the blade trails separately.

| Clip | Move | Duration | Hit times (s) |
| --- | --- | ---: | --- |
| 01 | Watch | 3.20 s | — |
| 02 | Needle thrust | 1.00 s | 0.42 |
| 03 | Rising cross | 1.05 s | 0.30, 0.42 |
| 04 | Knife guard | 0.90 s | — |
| 05 | Recoil | 0.60 s | — |
| 06 | Focus | 2.60 s | — |
| 07 | Moonlit seal | 1.40 s | 0.67 |
| 08 | Dazed | 1.60 s | — |
| 09 | Sunfall | 1.66 s | 1.12 |
| 10 | Sixfold fang | 2.40 s | 0.47, 0.59, 0.71, 0.83, 0.95, 1.54 |

## Earlier collection

Clips **11–28** preserve the low stance, earlier attacks, reactions, rest and map movement for comparison. [Watch the original 18-clip reel](https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/examples/lila/lila-60.mp4) · 57 seconds · 720p60.

The `art/` folder holds two texture atlases, portraits and accessories. Each motion in `clips/` pairs compressed frame geometry with JSON offsets, joints and attachment tracks. These files support playback. The editable Godot project and source illustrations are outside this example.
