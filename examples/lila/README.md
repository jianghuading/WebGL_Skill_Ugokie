# Lila

[![Lila performing the same attack in two outfits](preview.webp)](https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/examples/lila/lila-60.mp4)

**[Watch all 18 actions](https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/examples/lila/lila-60.mp4)** · 57 seconds · 720p60 · silent · 18 chapters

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

## What to inspect

Select **04 · Dagger thrust**, press **B** and click the gold **0.42** marker. Step across impact with the arrow keys. Watch the dagger follow the hand as the elbow extends. Press **H** to compare outfits without changing the pose.

The two outfits share sampled motion. Each pose uses 35 tracked points, with a grip and blade tip added for dagger attacks. The viewer renders the same baked meshes used for Godot playback. It shows the character in isolation, without battlefield movement, enemy reactions or camera effects.

| Video | Clips |
| --- | --- |
| 00:00 | Standing idle, walk, run |
| 00:08 | Low stance, crawl, pounce |
| 00:17 | Thrust, aerial double strike, finishing combo |
| 00:28 | Spellcast, chant |
| 00:33 | Hit reaction, stun |
| 00:39 | Three knockdowns |
| 00:49 | Seated rest, curled sleep |

The `art/` folder holds two texture atlases, portraits and accessories. Each motion in `clips/` pairs compressed frame geometry with JSON offsets, joints and attachment tracks. These files support playback. The editable Godot project and source illustrations are outside this example.
