<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">1 枚の立ち絵が、動いて、話して、表情を変える。</p>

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
  <b>日本語</b> |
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
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="docs/dialogue.webp" width="980" alt="夕暮れに手を振って話すエンジャクと、セリフに合わせて進む音声波形"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>音声付きで見る</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="examples/enjaku-chan/README.md#日本語">会話デモを動かす</a> &nbsp;·&nbsp;
  <a href="docs/formats.md#japanese-dialogue">日本語の口パク</a>
</p>

Ugokie（動き絵・うごきえ）は、1 枚の立ち絵を、ウェブサイトやゲームで動く **Live2D 風**のキャラクターにします。画像モデルが絵を透明レイヤーに分け、Python が補修とリグ付けを行い、小さな WebGL2 エンジンが動かします。Codex、Gemini CLI、Antigravity、OpenCode、Claude Code などの AI エージェントのスキルとしても、単体でも使えます。

## 特長

- **日本語の口パク** · セリフごとにしぐさと表情を選べます。読み仮名から母音の口形を決め、音声の途切れに合わせて口を閉じます。
- **ひとりでに動く**：呼吸、まばたき、髪と布の揺れ。数秒ごとに新しい動作をします。
- **レイヤー分けモデルを選べる**：Nano Banana 3、Seedream 5.5、Qwen-Image-Layered、Ideogram Layerize、または See-through の PSD。
- **表情は専用の絵**：閉じた目、笑った目、開いた口を、元の画風で描けます。
- **ゲームでも使える**：PixiJS・Phaser・Three.js ではリアルタイムに動作。Godot・Unity 用には透明スプライトシートを書き出せます。
- **見る人への配慮**：画面の外では休み、「視差効果を減らす」を選んだ人には静止した姿を見せます。

<details>
<summary>1 枚の立ち絵から 44 枚のレイヤーへ</summary>

<p align="center"><img src="docs/hero.webp" width="900" alt="1 枚の絵が 44 枚のレイヤーになり、ひとりでに手を振り、おじぎをするキャラクターになる"></p>

</details>

## 試す

API キーは不要です。Python 3.9 以上が必要です。

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

[日本語のスタジオ](http://127.0.0.1:8765/studio/?lang=ja)を開きます。

[「灯りの約束」](http://127.0.0.1:8765/examples/enjaku-chan/avg.html?lang=ja)で「自動」を選ぶと、全 7 行のセリフが流れます。「アップ」でまばたきや口の動きを確認できます。セリフの間は BGM が小さくなります。

オフライン版は `node examples/enjaku-chan/build-avg.mjs` で作成できます。`out/enjaku-avg.html` をブラウザーで開いてください。[操作方法と音声クレジット](examples/enjaku-chan/README.md#日本語)

## AI エージェントのスキルとして入れる

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

そのフォルダーで上と同じように `.venv` を作り、使っているエージェントに頼みます。

> ugokie スキルを使って、このキャラクターをサイト用に動くようにして。

DeepSeek などのモデルも、上のツールでモデルとして選べば使えます。

## 自分の絵を使う

```bash
export ATLASCLOUD_API_KEY=...   # -p grsai-nb3: GRSAI_API_KEY
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

これは外部サービスの有料呼び出しで、絵は選んだサービスにアップロードされます。終わった分はキャッシュされます。

すでにレイヤーがあれば、モデルは不要です。

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## ページに置く

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

フォルダーは HTTP で配信してください。`--single` で書き出したファイルはダブルクリックで開けます。

## ドキュメント

英語に日本語の注釈付きです。

| | |
|---|---|
| [SKILL.md](SKILL.md) | 全体の手順 |
| [docs/formats.md](docs/formats.md) | 書き出し形式、すべての操作、各ゲームエンジン用のコード |
| [docs/providers.md](docs/providers.md) | モデル、キー、価格 |
| [docs/poses.md](docs/poses.md) | 腕のポーズの指示文 |
| [docs/fixing.md](docs/fixing.md) | 見た目がおかしいときの直し方 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 開発とプルリクエスト |

## 制限

- 正面の絵 1 枚なので、頭の回転は最大 30 度ほどです。
- 実験的な機能：`atlas-nb3`、`grsai-nb3`、`grsai-isolate` 以外のレイヤー分けモデル、Godot と Unity でのスプライトシート。

## ライセンス

- **オープンソースなら無料。** [AGPL-3.0](LICENSE)：作品を配布するとき、またはネットワーク越しに利用者へ提供するときは、ソースコード全体を同じライセンスで公開してください。
- **ソースを公開しない場合は有料。** 製品・ゲーム・アプリ・ウェブサイトに組み込むには[商用ライセンス](COMMERCIAL.md)が必要です。
- **キャラクターの絵は対象外。** ここに登場する「焰雀酱」は再利用できません。[画像の権利について](examples/enjaku-chan/LICENSE.md)をご覧ください。自分の絵から作ったものはあなたのものです。
- [リラ](examples/lila/LICENSE.md)とその素材はデモの閲覧・実行専用です。商用利用および他作品への転用は禁止です。

## EnjakuAi と一緒に使う

<p align="center"><a href="https://www.enjakuai.com"><img src="docs/enjakuai.webp" width="900" alt="EnjakuAi: www.enjakuai.com"></a></p>

[**EnjakuAi**](https://www.enjakuai.com) は、Ugokie の作者が開発する AI 制作プラットフォームです。チャット、画像、動画、ロールプレイを、1 つのアカウントと 1 つのキーで使えます。上の「焰雀酱」はそのマスコットです。

- **切り抜き**：Ugokie が背景を取り除くときは、すべて EnjakuAi を使います。
- **立ち絵の生成**：EnjakuAi アプリの Agent、またはお使いの AI エージェントから MCP サーバー経由で絵を生成し、Ugokie で動かせます。

レイヤー分けと表情の描画には、[docs/providers.md](docs/providers.md) にあるサービスを使います。

<details>
<summary>MCP サーバーを AI エージェントに追加</summary>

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

<p align="center">作者：<b>Suzatei</b>、<b>Claude</b>、<b>OpenAI Codex</b>。Live2D から着想を得ました。</p>

<p align="center"><sub>独立したプロジェクトで、株式会社 Live2D とは関係がなく、同社の承認も受けていません。「Live2D」は同社の商標です。独自の形式を使い、Cubism の <code>.moc3</code> は読み書きしません。</sub></p>
