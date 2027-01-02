<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../docs/logo-dark.svg">
    <img src="../../docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">一張立繪，變成自己會動的角色。</p>

<p align="center">
  <a href="https://github.com/jianghuading/WebGL_Skill_Ugokie/actions/workflows/tests.yml"><img alt="tests" src="https://github.com/jianghuading/WebGL_Skill_Ugokie/actions/workflows/tests.yml/badge.svg"></a>
  <a href="../../LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-e5383b"></a>
  <a href="../../requirements.txt"><img alt="Python 3.9+" src="https://img.shields.io/badge/python-3.9%2B-3776ab"></a>
  <a href="../../engine/src"><img alt="WebGL2, no dependencies" src="https://img.shields.io/badge/engine-WebGL2%2C_0_dependencies-4c9a2a"></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> |
  <a href="README.zh-CN.md">简体中文</a> |
  <b>繁體中文</b> |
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

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="../../docs/dialogue.webp" width="980" alt="焰雀醬在黃昏中揮手說話，左側波形隨日語台詞推進"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>觀看有聲示範</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="../../examples/enjaku-chan/README.md">執行互動範例</a> &nbsp;·&nbsp;
  <a href="../../docs/formats.md#japanese-dialogue">日語嘴型</a>
</p>

Ugokie（動き絵，意思是「會動的畫」）把一張角色立繪變成 **Live2D 風格**的角色，用在網站和遊戲裡。影像模型把畫拆成透明圖層，Python 負責修補和綁定，再由一個小巧的 WebGL2 引擎讓角色動起來。可以當作 skill 裝進 Codex、Gemini CLI、Antigravity、OpenCode、Claude Code 等 AI 助理，也可以單獨使用。

## 特色

- **日語嘴型** · 每句台詞都能分別指定動作和表情。引擎依假名估算母音嘴型，並在錄音停頓時閉嘴。
- **自己會動**：呼吸、眨眼、頭髮和衣襬飄動，每隔幾秒換一個動作。
- **表情單獨繪製**：閉眼、笑眼和張嘴可以依原畫的風格畫出來。
- **可以直接用在遊戲裡**：在 PixiJS、Phaser、Three.js 裡即時播放；為 Godot 和 Unity 匯出透明的序列影格圖。
- **體貼訪客**：不在畫面裡時自動休息；訪客設定了「減少動態效果」時保持靜止。

<details>
<summary>一張立繪如何拆成 44 個圖層</summary>

<p align="center"><img src="../../docs/hero.webp" width="900" alt="一張圖拆成 44 個圖層，再變成會自己揮手、鞠躬的角色"></p>

</details>

## 試試看

Python 3.9+

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

然後開啟 <http://127.0.0.1:8765/studio/>

## 安裝為 AI 助理的 skill

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

在那個資料夾裡依上面的方法建立 `.venv`，然後對你的 AI 助理說：

> 用 ugokie skill 讓這個角色在我的網站上動起來。

## 使用自己的畫

```bash
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

Ugokie 會將原圖上傳至 EnjakuAI，使用 Nano Banana 3 拆分圖層，並將結果快取至本機。表情編輯與去背也由 EnjakuAI 完成。

已經有圖層？那就不需要模型：

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## 放到網頁上

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

請透過 HTTP 存取這個資料夾。用 `--single` 匯出的檔案可以直接按兩下開啟。

## 文件

文件為英文，附日文說明。

| | |
|---|---|
| [SKILL.md](../../SKILL.md) | 完整流程 |
| [docs/formats.md](../../docs/formats.md) | 匯出格式、全部介面，以及各遊戲引擎的程式碼 |
| [docs/poses.md](../../docs/poses.md) | 手臂姿勢的提示詞 |
| [docs/fixing.md](../../docs/fixing.md) | 畫面不對時怎麼修 |
| [CONTRIBUTING.md](../../CONTRIBUTING.md) | 參與開發和提交 PR |

## 限制

- 只有一張正面圖，頭部最多轉動約 30 度。

## 授權條款

- **開源使用** [AGPL-3.0](../../LICENSE)：發布作品，或透過網路提供給使用者時，必須以同樣的授權公開完整原始碼。
- **閉源使用** 不公開原始碼的產品、遊戲、App 和網站需要[商業授權](../../COMMERCIAL.md)。
- **不包含角色圖片。** 這裡展示的角色「焰雀醬」不能拿去使用，見[圖片說明](../../examples/enjaku-chan/LICENSE.md)。用你自己的畫做出來的內容歸你。
- [莉拉](../../examples/lila/LICENSE.md)及其素材僅供執行與觀看範例，禁止商用或用於其他作品。

<p align="center">作者：<b>Suzatei</b>、<b>Claude</b>、<b>OpenAI Codex</b>。靈感來自 Live2D。</p>

<p align="center"><sub>本專案獨立開發，與 Live2D 公司無關，也未獲其認可。「Live2D」是該公司的商標。Ugokie 使用自己的格式，不讀取也不產生 Cubism 的 <code>.moc3</code> 檔案。</sub></p>
