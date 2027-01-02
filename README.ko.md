<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">일러스트 한 장이 스스로 움직이는 캐릭터가 됩니다.</p>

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
  <b>한국어</b> |
  <a href="README.de.md">Deutsch</a><br>
  <a href="README.fr.md">Français</a> |
  <a href="README.es.md">Español</a> |
  <a href="README.it.md">Italiano</a> |
  <a href="README.nl.md">Nederlands</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="docs/dialogue.webp" width="980" alt="해 질 무렵 손을 흔들며 말하는 엔자쿠와 일본어 대사의 음성 파형"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>소리와 함께 보기</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="examples/enjaku-chan/README.md">대화 데모 실행</a> &nbsp;·&nbsp;
  <a href="docs/formats.md#japanese-dialogue">일본어 립싱크</a>
</p>

Ugokie(動き絵, “움직이는 그림”)는 캐릭터 일러스트 한 장을 웹사이트와 게임에서 쓰는 **Live2D 스타일** 캐릭터로 바꿉니다. 이미지 모델이 그림을 투명 레이어로 나누고, Python이 보정과 리깅을 하며, 작은 WebGL2 엔진이 움직임을 만듭니다. Codex, Gemini CLI, Antigravity, OpenCode, Claude Code 같은 AI 에이전트의 스킬로도, 단독으로도 쓸 수 있습니다.

## 특징

- **일본어 립싱크** · 대사마다 동작과 표정을 지정할 수 있습니다. 가나에 따라 모음의 입 모양을 정하고 녹음이 잠시 멈추면 입을 닫습니다.
- **스스로 움직임**: 숨쉬기, 눈 깜빡임, 머리카락과 옷자락의 흔들림, 그리고 몇 초마다 새로운 동작.
- **레이어 분리 모델 선택**: Nano Banana 3, Seedream 5.5, Qwen-Image-Layered, Ideogram Layerize 또는 See-through의 PSD.
- **따로 그린 표정**: 감은 눈, 웃는 눈, 벌린 입을 원화의 화풍으로 그릴 수 있습니다.
- **게임에서 바로 사용**: PixiJS, Phaser, Three.js에서 실시간으로 재생하고, Godot와 Unity용 투명 스프라이트 시트를 내보냅니다.
- **보는 사람을 배려**: 화면 밖에서는 쉬고, ‘동작 줄이기’를 켠 사람에게는 멈춘 모습을 보여 줍니다.

<details>
<summary>일러스트 한 장에서 레이어 44개로</summary>

<p align="center"><img src="docs/hero.webp" width="900" alt="그림 한 장이 44개의 레이어로 나뉘고, 스스로 손을 흔들고 인사하는 캐릭터가 됩니다"></p>

</details>

## 사용해 보기

API 키는 필요 없습니다. Python 3.9 이상만 있으면 됩니다.

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

다음 주소를 엽니다: <http://127.0.0.1:8765/studio/>

## AI 에이전트 스킬로 설치

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

그 폴더에서 위와 같이 `.venv`를 만든 다음 사용하는 에이전트에 요청하세요.

> ugokie 스킬로 이 캐릭터를 내 웹사이트에서 움직이게 해 줘.

DeepSeek 같은 다른 모델도 위 도구 중 하나에서 모델로 선택하면 쓸 수 있습니다.

## 내 그림 사용하기

```bash
export ATLASCLOUD_API_KEY=...   # -p grsai-nb3: GRSAI_API_KEY
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

외부 서비스의 유료 호출이며, 그림은 선택한 서비스로 업로드됩니다. 완료된 호출은 캐시됩니다.

이미 레이어가 있다면 모델이 필요 없습니다.

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## 페이지에 넣기

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

폴더를 HTTP로 제공하세요. `--single`로 내보낸 파일은 더블 클릭으로 열 수 있습니다.

## 문서

영어 문서이며 일본어 설명이 함께 있습니다.

| | |
|---|---|
| [SKILL.md](SKILL.md) | 전체 작업 과정 |
| [docs/formats.md](docs/formats.md) | 내보내기 형식, 모든 호출, 게임 엔진별 코드 |
| [docs/providers.md](docs/providers.md) | 모델, 키, 가격 |
| [docs/poses.md](docs/poses.md) | 팔 포즈용 프롬프트 |
| [docs/fixing.md](docs/fixing.md) | 이상하게 보일 때 고치는 방법 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 개발과 풀 리퀘스트 |

## 한계

- 정면 그림 한 장이므로 머리는 최대 약 30도까지 돌아갑니다.
- 실험적 기능: `atlas-nb3`, `grsai-nb3`와 `grsai-isolate` 이외의 레이어 분리 모델, Godot와 Unity에서의 스프라이트 시트.

## 라이선스

- **오픈 소스는 무료.** [AGPL-3.0](LICENSE): 작품을 배포하거나 네트워크로 사용자에게 제공하면 전체 소스 코드를 같은 라이선스로 공개해야 합니다.
- **비공개 소스는 유료.** 소스를 공개하지 않는 제품, 게임, 앱, 웹사이트에는 [상용 라이선스](COMMERCIAL.md)가 필요합니다.
- **캐릭터 그림은 포함되지 않습니다.** 여기에 나오는 캐릭터 Enjaku-chan(焰雀酱)은 재사용할 수 없습니다. [안내](examples/enjaku-chan/LICENSE.md)를 확인하세요. 자신의 그림으로 만든 결과물은 본인의 것입니다.
- [릴라](examples/lila/LICENSE.md)와 관련 자료는 예제 실행 및 감상 전용이며 상업적 사용과 다른 작품에서의 재사용은 금지됩니다.

## EnjakuAi와 함께 사용하기

<p align="center"><a href="https://www.enjakuai.com"><img src="docs/enjakuai.webp" width="900" alt="EnjakuAi: www.enjakuai.com"></a></p>

[**EnjakuAi**](https://www.enjakuai.com)는 Ugokie 제작자가 만든 AI 창작 플랫폼입니다. 채팅, 이미지, 동영상, 롤플레이를 계정 하나와 키 하나로 사용할 수 있습니다. 위의 Enjaku-chan이 마스코트입니다.

- **배경 제거**: Ugokie가 배경을 지울 때는 항상 EnjakuAi를 사용합니다.
- **캐릭터 그림 생성**: EnjakuAi 앱의 Agent나 사용 중인 AI 에이전트의 MCP 서버로 그림을 만든 뒤 Ugokie로 움직이게 할 수 있습니다.

레이어 분리와 표정 그리기에는 [docs/providers.md](docs/providers.md)에 있는 서비스를 사용합니다.

<details>
<summary>AI 에이전트에 MCP 서버 추가</summary>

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

<p align="center">제작: <b>Suzatei</b>, <b>Claude</b>, <b>OpenAI Codex</b>. Live2D에서 영감을 받았습니다.</p>

<p align="center"><sub>독립 프로젝트이며 Live2D Inc.와 관련이 없고 승인을 받지도 않았습니다. “Live2D”는 해당 회사의 상표입니다. Ugokie는 자체 형식을 사용하며 Cubism <code>.moc3</code> 파일을 읽거나 쓰지 않습니다.</sub></p>
