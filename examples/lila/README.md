# Lila · 莉拉

[![Lila performing the same attack in two outfits](preview.webp)](https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/examples/lila/lila-60.mp4)

**[Watch all 18 actions](https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/examples/lila/lila-60.mp4)** · 57 seconds · 720p60 · silent · 18 chapters

> **Demo only. No commercial use or reuse in other works.** The [character and assets](LICENSE.md) are excluded from both code licenses.
>
> **莉拉与焰雀酱均禁止商用。** 仅供查看和运行示例，不得用于其他作品。代码商业授权不包含[角色及演示素材](LICENSE.md)。

## Run the viewer · 运行检视台

From the repository root, run the following command and open [the local viewer](http://127.0.0.1:8000/). Use a recent Chrome or Edge with WebGL2 enabled. No API key or package install is needed.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory examples/lila
```

For a portable copy, run `python examples/lila/build_offline.py` and open the generated `examples/lila/lila-offline.html` in your browser. The offline file embeds both outfits and all clips.

在仓库根目录执行上面的命令，打开[本地检视台](http://127.0.0.1:8000/)。也可以执行 `python examples/lila/build_offline.py`，双击生成的 `lila-offline.html` 离线查看。界面使用中文。

| Key | Viewer control | 操作 |
| --- | --- | --- |
| Space | Play or pause | 播放或暂停 |
| ← → | Step one frame | 逐帧 |
| ↑ ↓ | Select a clip | 切换动作 |
| H | Original, Noël or both | 原装、圣诞装、双肤对照 |
| B | Show joints | 骨骼 |
| F | Toggle attack effects | 特效 |
| M / R | Mirror / reset view | 镜像 / 复位 |

## What to inspect · 看点

Select **04 · 突进刺击**, press **B** and click the gold **0.42** marker. Step across impact with the arrow keys. Watch the dagger follow the hand as the elbow extends. Press **H** to compare outfits without changing the pose.

选择 **04 · 突进刺击**，按 **B** 打开骨骼，点击金色 **0.42** 命中标记，再用方向键查看出刀前后的手腕和刀柄。按 **H** 可在同一帧切换服装。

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

[Back to Ugokie](../../README.md) · [中文首页](../../README.zh-CN.md) · [Rigging workflow](../../docs/battle.md)
