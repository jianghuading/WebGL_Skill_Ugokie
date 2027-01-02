<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../docs/logo-dark.svg">
    <img src="../../docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">Aus einer Illustration wird eine Figur, die sich von selbst bewegt.</p>

<p align="center">
  <a href="https://github.com/jianghuading/WebGL_Skill_Ugokie/actions/workflows/tests.yml"><img alt="tests" src="https://github.com/jianghuading/WebGL_Skill_Ugokie/actions/workflows/tests.yml/badge.svg"></a>
  <a href="../../LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-e5383b"></a>
  <a href="../../requirements.txt"><img alt="Python 3.9+" src="https://img.shields.io/badge/python-3.9%2B-3776ab"></a>
  <a href="../../engine/src"><img alt="WebGL2, no dependencies" src="https://img.shields.io/badge/engine-WebGL2%2C_0_dependencies-4c9a2a"></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> |
  <a href="README.zh-CN.md">简体中文</a> |
  <a href="README.zh-TW.md">繁體中文</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <b>Deutsch</b><br>
  <a href="README.fr.md">Français</a> |
  <a href="README.es.md">Español</a> |
  <a href="README.it.md">Italiano</a> |
  <a href="README.nl.md">Nederlands</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="../../docs/dialogue.webp" width="980" alt="Enjaku winkt und spricht in der Abenddämmerung. Links läuft die Wellenform ihrer Stimme."></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>Mit Ton ansehen</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="../../examples/enjaku-chan/README.md">Szene starten</a> &nbsp;·&nbsp;
  <a href="../../docs/formats.md#japanese-dialogue">Japanische Lippensynchronisation</a>
</p>

Ugokie (動き絵, „bewegtes Bild“) macht aus einer einzigen Charakterillustration eine Figur im **Live2D-Stil** für Websites und Spiele. Ein Bildmodell zerlegt das Bild in transparente Ebenen, Python bessert sie aus und riggt sie, und eine kleine WebGL2-Engine erweckt sie zum Leben. Nutzbar als Skill in Codex, Gemini CLI, Antigravity, OpenCode, Claude Code und anderen KI-Agenten oder eigenständig.

## Funktionen

- **Japanische Lippensynchronisation** · Für jede Zeile lassen sich Gestik und Mimik einzeln festlegen. Kana bestimmen die Mundform, in Sprechpausen schließt sich der Mund.
- **Bewegt sich von selbst**: Atmen, Blinzeln, schwingende Haare und Stoffe und alle paar Sekunden eine neue Aktion.
- **Gezeichnete Mimik**: Geschlossene Augen, lächelnde Augen und der offene Mund können im Stil des Originals gezeichnet werden.
- **Bereit für Spiele**: live in PixiJS, Phaser und Three.js; transparente Sprite-Sheets für Godot und Unity.
- **Rücksichtsvoll**: pausiert außerhalb des Bildschirms und steht still, wenn jemand reduzierte Bewegung bevorzugt.

<details>
<summary>Von einer Illustration zu 44 Ebenen</summary>

<p align="center"><img src="../../docs/hero.webp" width="900" alt="Aus einem Bild werden 44 Ebenen und dann eine Figur, die von selbst winkt und sich verbeugt"></p>

</details>

## Ausprobieren

Python 3.9+

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

Danach öffnen: <http://127.0.0.1:8765/studio/>

## Als Agent-Skill installieren

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

Lege in diesem Ordner wie oben `.venv` an und bitte dann deinen Agenten:

> Erwecke diese Figur mit dem ugokie-Skill für meine Website zum Leben.

## Eigene Bilder verwenden

```bash
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

Ugokie lädt das Bild zur Ebenentrennung mit Nano Banana 3 zu EnjakuAI hoch und speichert die Ergebnisse lokal.

Du hast schon Ebenen? Dann brauchst du kein Modell:

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## In eine Seite einbauen

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

Stelle den Ordner über HTTP bereit. Ein Export mit `--single` lässt sich per Doppelklick öffnen.

## Dokumentation

Auf Englisch mit japanischen Anmerkungen.

| | |
|---|---|
| [SKILL.md](../../SKILL.md) | Der gesamte Ablauf |
| [docs/formats.md](../../docs/formats.md) | Exportformate, alle Aufrufe und Code für jede Spiele-Engine |
| [docs/poses.md](../../docs/poses.md) | Prompts für Armhaltungen |
| [docs/fixing.md](../../docs/fixing.md) | Was tun, wenn etwas falsch aussieht |
| [CONTRIBUTING.md](../../CONTRIBUTING.md) | Entwicklung und Pull Requests |

## Grenzen

- Nur eine Vorderansicht: Der Kopf dreht sich höchstens um etwa 30 Grad.

## Lizenz

- **Open Source** [AGPL-3.0](../../LICENSE): Wer sein Werk weitergibt oder Nutzern über ein Netzwerk bereitstellt, muss den vollständigen Quellcode unter derselben Lizenz veröffentlichen.
- **Closed Source** Produkte, Spiele, Apps und Websites mit nicht offenem Quellcode brauchen eine [kommerzielle Lizenz](../../COMMERCIAL.md).
- **Die Bilder sind nicht enthalten.** Die hier gezeigte Figur Enjaku-chan darf nicht weiterverwendet werden: siehe [Hinweis](../../examples/enjaku-chan/LICENSE.md). Was du aus deinen eigenen Bildern machst, gehört dir.
- [Lila](../../examples/lila/LICENSE.md) und ihre Materialien sind nur für die Demo bestimmt. Kommerzielle Nutzung und Wiederverwendung in anderen Werken sind untersagt.

<p align="center">Von <b>Suzatei</b>, <b>Claude</b> und <b>OpenAI Codex</b>. Inspiriert von Live2D.</p>

<p align="center"><sub>Unabhängiges Projekt, nicht mit Live2D Inc. verbunden oder von ihr unterstützt. „Live2D“ ist deren Marke. Ugokie nutzt ein eigenes Format und liest oder schreibt keine Cubism-Dateien (<code>.moc3</code>).</sub></p>
