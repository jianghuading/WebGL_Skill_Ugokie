<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">Uma ilustração vira um personagem que se move sozinho.</p>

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
  <a href="README.nl.md">Nederlands</a> |
  <b>Português</b> |
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="docs/dialogue.webp" width="980" alt="Enjaku acena ao anoitecer ao lado da forma de onda da sua voz"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>Ver com som</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="examples/enjaku-chan/README.md">Executar a cena</a> &nbsp;·&nbsp;
  <a href="docs/formats.md#japanese-dialogue">Sincronização labial em japonês</a>
</p>

Ugokie (動き絵, “imagem em movimento”) transforma uma única ilustração em um personagem no **estilo Live2D** para sites e jogos. Um modelo de imagem separa o desenho em camadas transparentes, o Python as repara e cria o rig, e um pequeno motor WebGL2 lhes dá vida. Use como skill no Codex, Gemini CLI, Antigravity, OpenCode, Claude Code e outros agentes de IA, ou sozinho.

## Recursos

- **Sincronização labial em japonês** · Escolha o gesto e a expressão de cada fala. Os kana orientam a forma dos lábios e a boca se fecha nas pausas da gravação.
- **Move-se sozinho**: respiração, piscar de olhos, cabelo e tecido balançando e uma nova ação a cada poucos segundos.
- **Escolha o modelo de camadas**: Nano Banana 3, Seedream 5.5, Qwen-Image-Layered, Ideogram Layerize ou um PSD do See-through.
- **Expressões desenhadas**: olhos fechados, olhos sorridentes e boca aberta podem ser desenhados no estilo original.
- **Pronto para jogos**: ao vivo no PixiJS, Phaser e Three.js; folhas de sprites transparentes para Godot e Unity.
- **Atencioso**: descansa fora da tela e fica parado para quem prefere menos movimento.

<details>
<summary>De uma ilustração a 44 camadas</summary>

<p align="center"><img src="docs/hero.webp" width="900" alt="Uma imagem vira 44 camadas e depois um personagem que acena e se curva sozinho"></p>

</details>

## Experimente

Não precisa de chave de API, apenas Python 3.9 ou mais recente.

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

Depois abra <http://127.0.0.1:8765/studio/>

## Instalar como skill de agente

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

Crie `.venv` nessa pasta como acima e peça ao seu agente:

> Use a skill ugokie para dar vida a este personagem no meu site.

DeepSeek e outros modelos também funcionam: escolha-os como modelo em uma dessas ferramentas.

## Use seu próprio desenho

```bash
export ATLASCLOUD_API_KEY=...   # -p grsai-nb3: GRSAI_API_KEY
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

São chamadas pagas a serviços de terceiros, e sua imagem é enviada ao serviço escolhido. As chamadas concluídas ficam em cache.

Já tem camadas? Então nenhum modelo é necessário:

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## Coloque em uma página

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

Sirva a pasta por HTTP. Uma exportação com `--single` abre com um clique duplo.

## Documentação

Em inglês, com notas em japonês.

| | |
|---|---|
| [SKILL.md](SKILL.md) | Todo o processo |
| [docs/formats.md](docs/formats.md) | Formatos de exportação, todas as chamadas e código para cada motor de jogo |
| [docs/providers.md](docs/providers.md) | Modelos, chaves e preços |
| [docs/poses.md](docs/poses.md) | Prompts para poses dos braços |
| [docs/fixing.md](docs/fixing.md) | O que fazer quando algo parece errado |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Desenvolvimento e pull requests |

## Limites

- Apenas uma vista frontal: a cabeça gira no máximo cerca de 30 graus.
- Experimental: modelos de camadas diferentes de `atlas-nb3`, `grsai-nb3` e `grsai-isolate`, e folhas de sprites no Godot e no Unity.

## Licença

- **Código aberto: grátis.** [AGPL-3.0](LICENSE): se você distribuir sua obra ou oferecê-la a usuários por uma rede, publique o código-fonte completo sob a mesma licença.
- **Código fechado: pago.** Produtos, jogos, aplicativos e sites que mantêm o código privado precisam de uma [licença comercial](COMMERCIAL.md).
- **Os desenhos não estão incluídos.** Enjaku-chan, a personagem mostrada aqui, não pode ser reutilizada: veja [o aviso](examples/enjaku-chan/LICENSE.md). O que você cria com seus próprios desenhos é seu.
- [Lila](examples/lila/LICENSE.md) e seus materiais são exclusivos da demonstração. É proibido o uso comercial ou em outras obras.

## Junto com o EnjakuAi

<p align="center"><a href="https://www.enjakuai.com"><img src="docs/enjakuai.webp" width="900" alt="EnjakuAi: www.enjakuai.com"></a></p>

O [**EnjakuAi**](https://www.enjakuai.com) é um estúdio de IA do autor do Ugokie: chat, imagens, vídeo e RPG com uma única conta e uma única chave. Enjaku-chan, a personagem acima, é a mascote.

- **Recorte**: quando o Ugokie precisa remover um fundo, quem faz isso é o EnjakuAi.
- **Desenho do personagem**: gere a ilustração com o Agent do aplicativo EnjakuAi, ou pelo seu agente de IA com o servidor MCP, e dê vida a ela com o Ugokie.

A separação em camadas e as expressões desenhadas usam os serviços listados em [docs/providers.md](docs/providers.md).

<details>
<summary>Adicionar o servidor MCP ao seu agente de IA</summary>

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

<p align="center">Criado por <b>Suzatei</b>, <b>Claude</b> e <b>OpenAI Codex</b>. Inspirado no Live2D.</p>

<p align="center"><sub>Projeto independente, sem vínculo com a Live2D Inc. nem aprovação dela. “Live2D” é marca da empresa. O Ugokie usa um formato próprio e não lê nem grava arquivos <code>.moc3</code> do Cubism.</sub></p>
