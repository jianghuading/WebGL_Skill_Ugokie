<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">Turn one illustration into a character that moves, speaks and reacts.</p>

<p align="center">
  <a href="https://github.com/jianghuading/WebGL_Skill_Ugokie/actions/workflows/tests.yml"><img alt="tests" src="https://github.com/jianghuading/WebGL_Skill_Ugokie/actions/workflows/tests.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-e5383b"></a>
  <a href="requirements.txt"><img alt="Python 3.9+" src="https://img.shields.io/badge/python-3.9%2B-3776ab"></a>
  <a href="engine/src"><img alt="WebGL2, no dependencies" src="https://img.shields.io/badge/engine-WebGL2%2C_0_dependencies-4c9a2a"></a>
</p>

<p align="center">
  <b>English</b> |
  <a href="docs/i18n/README.zh-CN.md">Chinese (Simplified)</a> |
  <a href="docs/i18n/README.zh-TW.md">Chinese (Traditional)</a> |
  <a href="docs/i18n/README.ja.md">日本語</a> |
  <a href="docs/i18n/README.ko.md">한국어</a> |
  <a href="docs/i18n/README.de.md">Deutsch</a><br>
  <a href="docs/i18n/README.fr.md">Français</a> |
  <a href="docs/i18n/README.es.md">Español</a> |
  <a href="docs/i18n/README.it.md">Italiano</a> |
  <a href="docs/i18n/README.nl.md">Nederlands</a> |
  <a href="docs/i18n/README.pt.md">Português</a> |
  <a href="docs/i18n/README.ru.md">Русский</a>
</p>

<h2 align="center">Lila · Standing combat</h2>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/examples/lila/standing-60.mp4"><img src="examples/lila/preview.webp" width="960" alt="Lila in her original and Noël outfits performing a dagger thrust, a rising cross and a charged slash"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/examples/lila/standing-60.mp4"><b>Watch the 60 FPS reel</b></a> &nbsp; · &nbsp;
  <a href="examples/lila/README.md#run-the-viewer"><b>Run the viewer</b></a> &nbsp; · &nbsp;
  <a href="docs/combat.md#standing-combat-batches">Check a combat rig</a><br>
  <sub>10 standing moves &nbsp; / &nbsp; 39 joints &nbsp; / &nbsp; 2 outfits &nbsp; / &nbsp; 1 shared rig</sub>
</p>

Try **02 · Needle thrust** in the [motion inspector](examples/lila/README.md#inspect-the-grip). Click **0.42 s** and press **B** to see the wrist, grip and blade tip. Press **H** to switch outfits without moving the playhead.

> **Demo characters cannot be used commercially.** [Lila](examples/lila/LICENSE.md) and [Enjaku-chan](examples/enjaku-chan/LICENSE.md) are for viewing and running the examples only. Neither code license permits reuse of the characters or their assets. Your own artwork remains yours.

<h2 align="center">Enjaku-chan · Voice and expression</h2>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="docs/dialogue.webp" width="980" alt="Enjaku waves and speaks at dusk, with a waveform from her Japanese voice track"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>Watch with sound</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="examples/enjaku-chan/README.md">Run the scene</a> &nbsp;·&nbsp;
  <a href="docs/formats.md#japanese-dialogue">Japanese lip sync</a>
</p>

Ugokie builds a 2D rig from transparent layers. Preview it in WebGL2, embed it on a website, or export it for a game.

## Features

- **Japanese lip sync** · Give each line its own gesture and expression. Kana shape the vowels, and the recording tells the mouth when to close.
- **Motion** · The character breathes and blinks, hair and fabric sway, and the face stays visible when the arms change poses.
- **Expressions** · Draw closed eyes, smiling eyes and an open mouth in the style of your illustration.
- **Game engines** · Animate in PixiJS, Phaser or Three.js. Export transparent sprite sheets for Godot and Unity.
- **Web component** · Animation pauses off screen and respects the visitor’s reduced motion setting.

<details>
<summary>From one illustration to 44 layers</summary>

<p align="center"><img src="docs/hero.webp" width="900" alt="One picture becomes 44 layers, and then a character that waves and bows by herself"></p>

</details>

## Try it

Run the studio locally with Python 3.9 or newer.

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

Then open <http://127.0.0.1:8765/studio/>

Open [A Promise at Dusk](http://127.0.0.1:8765/examples/enjaku-chan/avg.html) and select **Auto** to hear all seven lines. Choose **Close-up** to watch Enjaku’s eyes and lips, or **日本語** to hide the English translation. The music softens when she speaks.

To make a single offline HTML file, run `node examples/enjaku-chan/build-avg.mjs` and open `out/enjaku-avg.html`. See the [scene guide](examples/enjaku-chan) for controls and audio credits.

## Install as an agent skill

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

Create the virtual environment in that folder, then try this prompt.

> Use the ugokie skill to bring this character to life for my website.

## Use your own art

The split command uploads your art to [EnjakuAI](https://www.enjakuai.com) and caches the results locally. Nano Banana 3 separates the layers by default. Use `-p enjakuai-isolate` to edit parts individually. EnjakuAI also handles expressions and background removal.

```bash
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

Import existing PNG layers or a PSD locally with either command.

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## Put it on a page

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

Serve the folder over HTTP. An export with `--single` opens with a double click.

## Documentation

| Guide | Topics |
|---|---|
| [SKILL.md](SKILL.md) | Art, rigging and animation |
| [docs/formats.md](docs/formats.md) | Export formats and game engine integration |
| [docs/poses.md](docs/poses.md) | Prompts for arm poses |
| [docs/fixing.md](docs/fixing.md) | What to do when something looks wrong |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Development and pull requests |

With one front view, head rotation is limited to about 30 degrees. Sprite sheet export for Godot and Unity is experimental.

## License

- Publish the complete source under [AGPL-3.0](LICENSE) when distributing the software or running it for users over a network.
- Closed-source products require a [commercial license](COMMERCIAL.md).

<p align="center">Made by <b>Suzatei</b>, <b>Claude</b>, and <b>OpenAI Codex</b>. Inspired by Live2D.</p>

<p align="center"><sub>Independent project, not affiliated with or endorsed by Live2D Inc. “Live2D” is their trademark. Ugokie uses its own format and does not read or write Cubism <code>.moc3</code> files.</sub></p>
