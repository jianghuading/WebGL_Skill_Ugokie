<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">Una ilustración se convierte en un personaje que se mueve solo.</p>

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
  <b>Español</b> |
  <a href="README.it.md">Italiano</a> |
  <a href="README.nl.md">Nederlands</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="docs/dialogue.webp" width="980" alt="Enjaku saluda al atardecer junto a la onda de su voz en japonés"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>Ver con sonido</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="examples/enjaku-chan/README.md">Ejecutar la escena</a> &nbsp;·&nbsp;
  <a href="docs/formats.md#japanese-dialogue">Sincronización labial en japonés</a>
</p>

Ugokie (動き絵, «imagen en movimiento») convierte una sola ilustración en un personaje de **estilo Live2D** para sitios web y juegos. Un modelo de imagen separa el dibujo en capas transparentes, Python las repara y crea el rig, y un pequeño motor WebGL2 les da vida. Se usa como skill en Codex, Gemini CLI, Antigravity, OpenCode, Claude Code y otros agentes de IA, o por separado.

## Características

- **Sincronización labial en japonés** · Elige el gesto y la expresión de cada frase. Los kana guían la forma de las vocales y la boca se cierra en las pausas de la grabación.
- **Se mueve solo**: respiración, parpadeo, pelo y ropa que ondean, y una acción nueva cada pocos segundos.
- **Elige el modelo de capas**: Nano Banana 3, Seedream 5.5, Qwen-Image-Layered, Ideogram Layerize o un PSD de See-through.
- **Expresiones dibujadas**: los ojos cerrados, los ojos sonrientes y la boca abierta se pueden dibujar en el estilo original.
- **Listo para juegos**: en vivo en PixiJS, Phaser y Three.js; hojas de sprites transparentes para Godot y Unity.
- **Considerado**: descansa fuera de la pantalla y se queda quieto para quien prefiere menos movimiento.

<details>
<summary>De una ilustración a 44 capas</summary>

<p align="center"><img src="docs/hero.webp" width="900" alt="Una imagen se convierte en 44 capas y luego en un personaje que saluda y se inclina solo"></p>

</details>

## Pruébalo

No hace falta clave de API, solo Python 3.9 o posterior.

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

Después abre <http://127.0.0.1:8765/studio/>

## Instalar como skill de agente

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

Crea `.venv` en esa carpeta como arriba y pídele a tu agente:

> Usa el skill ugokie para dar vida a este personaje en mi sitio web.

DeepSeek y otros modelos también sirven: elígelos como modelo dentro de una de estas herramientas.

## Usa tu propio dibujo

```bash
export ATLASCLOUD_API_KEY=...   # -p grsai-nb3: GRSAI_API_KEY
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

Son llamadas de pago a servicios de terceros, y tu imagen se sube al que elijas. Las llamadas terminadas quedan en caché.

¿Ya tienes capas? Entonces no hace falta ningún modelo:

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## Ponlo en una página

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

Sirve la carpeta por HTTP. Una exportación con `--single` se abre con doble clic.

## Documentación

En inglés, con notas en japonés.

| | |
|---|---|
| [SKILL.md](SKILL.md) | Todo el proceso |
| [docs/formats.md](docs/formats.md) | Formatos de exportación, todas las llamadas y código para cada motor de juego |
| [docs/providers.md](docs/providers.md) | Modelos, claves y precios |
| [docs/poses.md](docs/poses.md) | Prompts para las poses de los brazos |
| [docs/fixing.md](docs/fixing.md) | Qué hacer cuando algo se ve mal |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Desarrollo y pull requests |

## Límites

- Una sola vista frontal: la cabeza gira unos 30 grados como máximo.
- Experimental: los modelos de capas distintos de `atlas-nb3`, `grsai-nb3` y `grsai-isolate`, y las hojas de sprites en Godot y Unity.

## Licencia

- **Código abierto: gratis.** [AGPL-3.0](LICENSE): si distribuyes tu obra o la ofreces a usuarios a través de una red, publica su código fuente completo con la misma licencia.
- **Código cerrado: de pago.** Los productos, juegos, aplicaciones y sitios que mantienen su código privado necesitan una [licencia comercial](COMMERCIAL.md).
- **Los dibujos no están incluidos.** Enjaku-chan, el personaje que aparece aquí, no se puede reutilizar: consulta [el aviso](examples/enjaku-chan/LICENSE.md). Lo que hagas con tus propios dibujos es tuyo.
- [Lila](examples/lila/LICENSE.md) y sus recursos son solo para la demostración. Se prohíbe su uso comercial o en otras obras.

## Junto con EnjakuAi

<p align="center"><a href="https://www.enjakuai.com"><img src="docs/enjakuai.webp" width="900" alt="EnjakuAi: www.enjakuai.com"></a></p>

[**EnjakuAi**](https://www.enjakuai.com) es un estudio de IA del autor de Ugokie: chat, imágenes, vídeo y juego de rol con una sola cuenta y una sola clave. Enjaku-chan, el personaje de arriba, es su mascota.

- **Recortes**: cuando Ugokie tiene que quitar un fondo, lo hace EnjakuAi.
- **Dibujo del personaje**: genera la ilustración con el Agent de la aplicación EnjakuAi, o desde tu agente de IA con su servidor MCP, y dale vida con Ugokie.

La separación en capas y las expresiones dibujadas usan los servicios de [docs/providers.md](docs/providers.md).

<details>
<summary>Añadir el servidor MCP a tu agente de IA</summary>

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

<p align="center">Creado por <b>Suzatei</b>, <b>Claude</b> y <b>OpenAI Codex</b>. Inspirado en Live2D.</p>

<p align="center"><sub>Proyecto independiente, sin relación con Live2D Inc. ni aprobación de su parte. «Live2D» es su marca. Ugokie usa su propio formato y no lee ni escribe archivos <code>.moc3</code> de Cubism.</sub></p>
