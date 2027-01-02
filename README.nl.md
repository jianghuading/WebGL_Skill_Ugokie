<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">Eén illustratie wordt een personage dat vanzelf beweegt.</p>

<p align="center">
  <a href="https://github.com/jianghuading/WebGL_Skill_Ugokie/actions/workflows/tests.yml"><img alt="tests" src="https://github.com/jianghuading/WebGL_Skill_Ugokie/actions/workflows/tests.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-e5383b"></a>
  <a href="COMMERCIAL.md"><img alt="Commercial license" src="https://img.shields.io/badge/closed_source-paid_license-f6b94d"></a>
  <a href="requirements.txt"><img alt="Python 3.9+" src="https://img.shields.io/badge/python-3.9%2B-3776ab"></a>
  <a href="engine/src"><img alt="WebGL2, no dependencies" src="https://img.shields.io/badge/engine-WebGL2%2C_0_dependencies-4c9a2a"></a>
</p>

<p align="center">
  <a href="README.md">English</a> |
  <a href="README.zh-CN.md">简体中文</a> |
  <a href="README.zh-TW.md">繁體中文</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.de.md">Deutsch</a><br>
  <a href="README.fr.md">Français</a> |
  <a href="README.es.md">Español</a> |
  <a href="README.it.md">Italiano</a> |
  <b>Nederlands</b> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="docs/dialogue.webp" width="980" alt="Enjaku zwaait in de schemering naast de golfvorm van haar stem"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>Bekijk met geluid</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="examples/enjaku-chan/README.md">Scène starten</a> &nbsp;·&nbsp;
  <a href="docs/formats.md#japanese-dialogue">Japanse lipsynchronisatie</a>
</p>

Ugokie (動き絵, ‘bewegend beeld’) maakt van één personage-illustratie een personage in **Live2D-stijl** voor websites en games. Een beeldmodel splitst de tekening in transparante lagen, Python herstelt en rigt ze, en een kleine WebGL2-engine brengt ze tot leven. Te gebruiken als skill in Codex, Gemini CLI, Antigravity, OpenCode, Claude Code en andere AI-agents, of los.

## Functies

- **Japanse lipsynchronisatie** · Kies voor elke zin een gebaar en een gezichtsuitdrukking. De kana bepalen de mondstand bij klinkers en de mond sluit tijdens pauzes in de opname.
- **Beweegt vanzelf**: ademen, knipperen, zwierend haar en stof, en om de paar seconden een nieuwe actie.
- **Kies het lagenmodel**: Nano Banana 3, Seedream 5.5, Qwen-Image-Layered, Ideogram Layerize of een PSD uit See-through.
- **Getekende uitdrukkingen**: gesloten ogen, lachende ogen en de open mond kunnen in de stijl van het origineel worden getekend.
- **Klaar voor games**: live in PixiJS, Phaser en Three.js; transparante spritesheets voor Godot en Unity.
- **Attent**: rust buiten beeld en staat stil voor mensen die minder beweging willen.

<details>
<summary>Van één illustratie naar 44 lagen</summary>

<p align="center"><img src="docs/hero.webp" width="900" alt="Eén afbeelding wordt 44 lagen en daarna een personage dat vanzelf zwaait en buigt"></p>

</details>

## Uitproberen

Geen API-sleutel nodig, alleen Python 3.9 of nieuwer.

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

Open daarna <http://127.0.0.1:8765/studio/>

## Installeren als agent-skill

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

Maak in die map `.venv` aan zoals hierboven en vraag je agent:

> Gebruik de ugokie-skill om dit personage op mijn website tot leven te brengen.

DeepSeek en andere modellen werken ook: kies ze als model in een van deze tools.

## Je eigen tekening gebruiken

```bash
export ATLASCLOUD_API_KEY=...   # -p grsai-nb3: GRSAI_API_KEY
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

Dit zijn betaalde aanroepen naar diensten van derden; je afbeelding wordt geüpload naar de dienst die je kiest. Voltooide aanroepen worden bewaard in de cache.

Heb je al lagen? Dan is er geen model nodig:

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## Op een pagina zetten

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

Bied de map aan via HTTP. Een export met `--single` opent met een dubbelklik.

## Documentatie

In het Engels, met Japanse notities.

| | |
|---|---|
| [SKILL.md](SKILL.md) | Het hele proces |
| [docs/formats.md](docs/formats.md) | Exportformaten, alle aanroepen en code voor elke game-engine |
| [docs/providers.md](docs/providers.md) | Modellen, sleutels en prijzen |
| [docs/poses.md](docs/poses.md) | Prompts voor armhoudingen |
| [docs/fixing.md](docs/fixing.md) | Wat te doen als iets er verkeerd uitziet |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Ontwikkeling en pull requests |

## Beperkingen

- Eén vooraanzicht: het hoofd draait hooguit ongeveer 30 graden.
- Experimenteel: andere lagenmodellen dan `atlas-nb3`, `grsai-nb3` en `grsai-isolate`, en spritesheets in Godot en Unity.

## Licentie

- **Open source: gratis.** [AGPL-3.0](LICENSE): als je je werk verspreidt of via een netwerk aan gebruikers aanbiedt, publiceer dan de volledige broncode onder dezelfde licentie.
- **Gesloten broncode: betaald.** Producten, games, apps en websites die hun broncode privé houden, hebben een [commerciële licentie](COMMERCIAL.md) nodig.
- **De tekeningen horen er niet bij.** Enjaku-chan, het personage dat je hier ziet, mag niet worden hergebruikt: zie [de toelichting](examples/enjaku-chan/LICENSE.md). Wat je van je eigen tekeningen maakt, is van jou.
- [Lila](examples/lila/LICENSE.md) en haar materiaal zijn alleen voor de demo. Commercieel gebruik en hergebruik in ander werk zijn verboden.

## Samen met EnjakuAi

<p align="center"><a href="https://www.enjakuai.com"><img src="docs/enjakuai.webp" width="900" alt="EnjakuAi: www.enjakuai.com"></a></p>

[**EnjakuAi**](https://www.enjakuai.com) is een AI-studio van de maker van Ugokie: chat, beelden, video en rollenspel met één account en één sleutel. Enjaku-chan, het personage hierboven, is de mascotte.

- **Vrijstaand maken**: als Ugokie een achtergrond moet verwijderen, doet EnjakuAi dat.
- **Personage tekenen**: genereer de illustratie met de Agent in de EnjakuAi-app, of vanuit je AI-agent via de MCP-server, en breng haar tot leven met Ugokie.

Het splitsen in lagen en de getekende uitdrukkingen gebruiken de diensten in [docs/providers.md](docs/providers.md).

<details>
<summary>De MCP-server aan je AI-agent toevoegen</summary>

```bash
curl -fsSL https://www.enjakuai.com/dl/install.sh | bash -s -- --mcp

# Codex
codex mcp add enjakuai --env ENJAKUAI_MODEL_KEY=sk-... -- enjakuai-mcp
# Gemini CLI
gemini mcp add -s user -e ENJAKUAI_MODEL_KEY=sk-... enjakuai enjakuai-mcp
# Antigravity
agy mcp add -e ENJAKUAI_MODEL_KEY=sk-... enjakuai -- enjakuai-mcp
# OpenCode
opencode mcp add enjakuai --global --env ENJAKUAI_MODEL_KEY=sk-... -- enjakuai-mcp
# Claude Code
claude mcp add enjakuai --scope user -e ENJAKUAI_MODEL_KEY=sk-... -- enjakuai-mcp
```

</details>

<p align="center">Gemaakt door <b>Suzatei</b>, <b>Claude</b> en <b>OpenAI Codex</b>. Geïnspireerd door Live2D.</p>

<p align="center"><sub>Onafhankelijk project, niet verbonden aan of goedgekeurd door Live2D Inc. ‘Live2D’ is hun handelsmerk. Ugokie gebruikt een eigen formaat en leest of schrijft geen Cubism-bestanden (<code>.moc3</code>).</sub></p>
