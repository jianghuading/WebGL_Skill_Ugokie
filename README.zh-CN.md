<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">让一张立绘开口说话，随台词变换动作和表情。</p>

<p align="center">
  <a href="https://github.com/jianghuading/WebGL_Skill_Ugokie/actions/workflows/tests.yml"><img alt="tests" src="https://github.com/jianghuading/WebGL_Skill_Ugokie/actions/workflows/tests.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-e5383b"></a>
  <a href="COMMERCIAL.md"><img alt="Commercial license" src="https://img.shields.io/badge/closed_source-paid_license-f6b94d"></a>
  <a href="requirements.txt"><img alt="Python 3.9+" src="https://img.shields.io/badge/python-3.9%2B-3776ab"></a>
  <a href="engine/src"><img alt="WebGL2, no dependencies" src="https://img.shields.io/badge/engine-WebGL2%2C_0_dependencies-4c9a2a"></a>
</p>

<p align="center">
  <a href="README.md">English</a> |
  <b>简体中文</b> |
  <a href="README.zh-TW.md">繁體中文</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.de.md">Deutsch</a><br>
  <a href="README.fr.md">Français</a> |
  <a href="README.es.md">Español</a> |
  <a href="README.it.md">Italiano</a> |
  <a href="README.nl.md">Nederlands</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a>
</p>

<h2 align="center">莉拉 · 同一套动作，两套服装</h2>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/examples/lila/lila-60.mp4"><img src="examples/lila/preview.webp" width="832" alt="莉拉原装与圣诞装同步展示奔跑、刺击和连斩"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/examples/lila/lila-60.mp4"><b>观看全部 18 个动作</b></a> &nbsp; · &nbsp;
  <a href="examples/lila/README.md">运行交互检视台</a> &nbsp; · &nbsp;
  <a href="docs/battle.md">查看制作流程</a><br>
  <sub>720p · 60 FPS · 57 秒 · 无声</sub>
</p>

在检视台选择「突进刺击」，按 **B** 显示骨骼，点击 **0.42 秒** 的命中标记。用方向键逐帧观察刀柄怎样跟随手腕，再按 **H** 切换服装，对照同一帧的袖口和毛领。

> **示例角色禁止商用。** [莉拉](examples/lila/LICENSE.md)和[焰雀酱](examples/enjaku-chan/LICENSE.md)仅供查看和运行示例，不得用于其他作品。开源授权和商业授权均不包含角色及其素材。用自己的画做出的内容归你。

<h2 align="center">焰雀酱 · 对白与口型</h2>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="docs/dialogue.webp" width="980" alt="焰雀酱在黄昏中挥手说话，左侧波形随日语台词推进"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>观看有声演示</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="examples/enjaku-chan/README.md">运行互动示例</a> &nbsp;·&nbsp;
  <a href="docs/formats.md#japanese-dialogue">日语口型</a>
</p>

Ugokie（動き絵，意思是“会动的画”）把一张角色立绘变成 **Live2D 风格**的角色，用在网站和游戏里。图像模型把画拆成透明图层，Python 负责修补和绑定，再由一个小巧的 WebGL2 引擎让角色动起来。可以当作 skill 装进 Codex、Gemini CLI、Antigravity、OpenCode、Claude Code 等 AI 助手，也可以单独使用。

## 特点

- **日语口型** · 每句台词都能单独指定动作和表情。引擎根据假名估算五种元音的口型，在录音停顿时闭嘴。
- **自己会动**：呼吸、眨眼、头发和衣摆飘动，每隔几秒换一个动作。
- **拆层模型可选**：Nano Banana 3、Seedream 5.5、Qwen-Image-Layered、Ideogram Layerize，或 See-through 导出的 PSD。
- **表情单独绘制**：闭眼、笑眼和张嘴可以按原画的风格画出来。
- **可以直接用在游戏里**：在 PixiJS、Phaser、Three.js 里实时播放；为 Godot 和 Unity 导出透明序列帧图。
- **体贴访客**：不在画面里时自动休息；访客设置了“减弱动态效果”时保持静止。

<details>
<summary>一张立绘如何拆成 44 个图层</summary>

<p align="center"><img src="docs/hero.webp" width="900" alt="一张图拆成 44 个图层，再变成会自己挥手、鞠躬的角色"></p>

</details>

## 试一试

不需要 API Key，只要 Python 3.9 或更新版本。

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

Windows PowerShell 用户可以在仓库根目录运行以下命令。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m ugokie serve
```

打开 <http://127.0.0.1:8765/studio/>。工作室默认使用英文，也可以切换到[日文](http://127.0.0.1:8765/studio/?lang=ja)或[简体中文](http://127.0.0.1:8765/studio/?lang=zh)。

打开[焰雀酱的对话《灯りの約束》](http://127.0.0.1:8765/examples/enjaku-chan/avg.html)，点击「Auto」连播七句台词。「Close-up」可以近看眨眼和口型，「日本語」切换为纯日文。说话时音乐会自动降低，可在「Audio → Music」调节。

在仓库根目录运行 `node examples/enjaku-chan/build-avg.mjs` 可生成能双击打开的 `out/enjaku-avg.html`。修改引擎后先运行 `node --no-warnings engine/build.mjs`。接入网页游戏请看[日语口型接口](docs/formats.md#japanese-dialogue)。

在「游戏序列帧图」里选择动作、单帧高度和帧率，即可预览总帧数和图集尺寸。若超过 8192 × 8192 像素，请降低高度或帧率。导出时可以取消。浏览器若只保存了一个文件，可用导出按钮下方的 PNG 和 JSON 链接分别下载。

## 安装为 AI 助手的 skill

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

在那个文件夹里按上面的方法创建 `.venv`，然后对你的 AI 助手说：

> 用 ugokie skill 让这个角色在我的网站上动起来。

DeepSeek 等其他模型也能用：在上面任意一个工具里把它选为模型即可。

## 使用自己的画

```bash
export ATLASCLOUD_API_KEY=...   # -p grsai-nb3: GRSAI_API_KEY
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

这些是第三方服务的付费调用，你的图片会上传到你选择的服务。已完成的调用会缓存。

已经有图层？那就不需要模型：

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## 放到网页上

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

请通过 HTTP 访问这个文件夹。用 `--single` 导出的文件可以直接双击打开。

## 文档

文档为英文，附日文说明。

| | |
|---|---|
| [SKILL.md](SKILL.md) | 完整流程 |
| [docs/formats.md](docs/formats.md) | 导出格式、全部接口，以及各游戏引擎的代码 |
| [docs/providers.md](docs/providers.md) | 模型、密钥和价格 |
| [docs/poses.md](docs/poses.md) | 手臂姿势的提示词 |
| [docs/fixing.md](docs/fixing.md) | 画面不对时怎么修 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 参与开发和提交 PR |

## 限制

- 只有一张正面图，头部最多转动约 30 度。
- 实验性功能：`atlas-nb3`、`grsai-nb3` 和 `grsai-isolate` 以外的拆层模型，以及在 Godot 和 Unity 里使用序列帧图。

## 许可证

- **开源使用：免费。** [AGPL-3.0](LICENSE)：发布作品，或通过网络提供给用户使用时，必须用同样的许可证公开完整源代码。
- **闭源使用：付费。** 不公开源代码的产品、游戏、App 和网站需要[商业授权](COMMERCIAL.md)。
- **示例角色禁止商用。** [莉拉](examples/lila/LICENSE.md)和[焰雀酱](examples/enjaku-chan/LICENSE.md)仅供查看和运行示例，不得用于其他作品。开源授权和商业授权均不包含角色及其素材。用自己的画做出的内容归你。

## 搭配 EnjakuAi 使用

<p align="center"><a href="https://www.enjakuai.com"><img src="docs/enjakuai.webp" width="900" alt="EnjakuAi: www.enjakuai.com"></a></p>

[**EnjakuAi**](https://www.enjakuai.com) 是 Ugokie 作者开发的 AI 创作平台：对话、生图、视频、角色扮演，一个账号、一个密钥就能全部使用。上面的焰雀酱就是它的形象角色。

- **抠图**：Ugokie 需要去掉背景时，用的都是 EnjakuAi。
- **生成立绘**：可以用 EnjakuAi App 里的 Agent，或在你的 AI 助手里通过它的 MCP 生成角色图，再交给 Ugokie 动起来。

拆图层和绘制表情使用 [docs/providers.md](docs/providers.md) 里列出的服务。

<details>
<summary>把 MCP 添加到你的 AI 助手</summary>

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

<p align="center">作者：<b>Suzatei</b>、<b>Claude</b>、<b>OpenAI Codex</b>。灵感来自 Live2D。</p>

<p align="center"><sub>本项目独立开发，与 Live2D 公司无关，也未获其认可。“Live2D”是该公司的商标。Ugokie 使用自己的格式，不读取也不生成 Cubism 的 <code>.moc3</code> 文件。</sub></p>
