<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../docs/logo-dark.svg">
    <img src="../../docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">Одна иллюстрация превращается в персонажа, который двигается сам.</p>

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
  <a href="README.de.md">Deutsch</a><br>
  <a href="README.fr.md">Français</a> |
  <a href="README.es.md">Español</a> |
  <a href="README.it.md">Italiano</a> |
  <a href="README.nl.md">Nederlands</a> |
  <a href="README.pt.md">Português</a> |
  <b>Русский</b>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="../../docs/dialogue.webp" width="980" alt="Эндзяку машет рукой в сумерках. Слева видна звуковая волна её голоса."></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>Смотреть со звуком</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="../../examples/enjaku-chan/README.md">Запустить сцену</a> &nbsp;·&nbsp;
  <a href="../../docs/formats.md#japanese-dialogue">Синхронизация губ с японской речью</a>
</p>

Ugokie (動き絵, «движущаяся картина») превращает одну иллюстрацию в персонажа в **стиле Live2D** для сайтов и игр. Модель изображений делит рисунок на прозрачные слои, Python исправляет их и создаёт риг, а небольшой движок на WebGL2 оживляет. Работает как скилл в Codex, Gemini CLI, Antigravity, OpenCode, Claude Code и других ИИ-агентах или отдельно.

## Возможности

- **Синхронизация губ с японской речью** · Для каждой реплики можно задать жест и выражение лица. По знакам каны движок подбирает форму губ для гласных, а в паузах записи персонаж закрывает рот.
- **Двигается сам**: дыхание, моргание, колышущиеся волосы и ткань и новое действие каждые несколько секунд.
- **Нарисованная мимика**: закрытые глаза, улыбающиеся глаза и открытый рот можно нарисовать в стиле оригинала.
- **Готов для игр**: работает вживую в PixiJS, Phaser и Three.js; прозрачные спрайт-листы для Godot и Unity.
- **Внимателен к зрителю**: отдыхает за пределами экрана и стоит неподвижно, если включено уменьшение движения.

<details>
<summary>От одной иллюстрации к 44 слоям</summary>

<p align="center"><img src="../../docs/hero.webp" width="900" alt="Одна картинка становится 44 слоями, а затем персонажем, который сам машет рукой и кланяется"></p>

</details>

## Попробовать

Python 3.9+

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

Затем откройте <http://127.0.0.1:8765/studio/>

## Установить как скилл для ИИ-агента

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

Создайте в этой папке `.venv`, как показано выше, и попросите своего агента:

> Используй скилл ugokie, чтобы оживить этого персонажа на моём сайте.

## Использовать свой рисунок

```bash
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

Ugokie загружает изображение в EnjakuAI для разделения на слои с помощью Nano Banana 3 и сохраняет результат локально.

Слои уже есть? Тогда модель не нужна:

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## Разместить на странице

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

Отдавайте папку по HTTP. Экспорт с `--single` открывается двойным щелчком.

## Документация

На английском, с примечаниями на японском.

| | |
|---|---|
| [SKILL.md](../../SKILL.md) | Весь процесс |
| [docs/formats.md](../../docs/formats.md) | Форматы экспорта, все вызовы и код для каждого игрового движка |
| [docs/poses.md](../../docs/poses.md) | Промпты для поз рук |
| [docs/fixing.md](../../docs/fixing.md) | Что делать, если что-то выглядит неправильно |
| [CONTRIBUTING.md](../../CONTRIBUTING.md) | Разработка и pull request |

## Ограничения

- Только вид спереди: голова поворачивается примерно на 30 градусов, не больше.

## Лицензия

- **Открытый код** [AGPL-3.0](../../LICENSE): если вы распространяете свою работу или предоставляете её пользователям по сети, опубликуйте её полный исходный код под той же лицензией.
- **Закрытый код** Продуктам, играм, приложениям и сайтам с закрытым исходным кодом нужна [коммерческая лицензия](../../COMMERCIAL.md).
- **Рисунки не входят в лицензию.** Показанного здесь персонажа Enjaku-chan использовать нельзя: см. [уведомление](../../examples/enjaku-chan/LICENSE.md). Всё, что вы сделали из своих рисунков, принадлежит вам.
- [Лила](../../examples/lila/LICENSE.md) и связанные материалы предназначены только для демонстрации. Коммерческое использование и повторное использование в других работах запрещены.

<p align="center">Авторы: <b>Suzatei</b>, <b>Claude</b> и <b>OpenAI Codex</b>. Вдохновлено Live2D.</p>

<p align="center"><sub>Независимый проект, не связанный с Live2D Inc. и не одобренный ею. «Live2D» — товарный знак этой компании. Ugokie использует собственный формат и не читает и не создаёт файлы Cubism <code>.moc3</code>.</sub></p>
