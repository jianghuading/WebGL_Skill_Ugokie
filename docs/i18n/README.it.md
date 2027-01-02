<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../docs/logo-dark.svg">
    <img src="../../docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">Un’illustrazione diventa un personaggio che si muove da solo.</p>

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
  <b>Italiano</b> |
  <a href="README.nl.md">Nederlands</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="../../docs/dialogue.webp" width="980" alt="Enjaku saluta al tramonto accanto alla forma d’onda della sua voce"></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>Guarda con audio</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="../../examples/enjaku-chan/README.md">Avvia la scena</a> &nbsp;·&nbsp;
  <a href="../../docs/formats.md#japanese-dialogue">Sincronizzazione labiale in giapponese</a>
</p>

Ugokie (動き絵, «immagine in movimento») trasforma una sola illustrazione in un personaggio in **stile Live2D** per siti web e giochi. Un modello di immagini divide il disegno in livelli trasparenti, Python li ripara e crea il rig, e un piccolo motore WebGL2 li anima. Si usa come skill in Codex, Gemini CLI, Antigravity, OpenCode, Claude Code e altri agenti IA, o da solo.

## Caratteristiche

- **Sincronizzazione labiale in giapponese** · Scegli gesto ed espressione per ogni battuta. I kana guidano la forma delle labbra e la bocca si chiude nelle pause della registrazione.
- **Si muove da solo**: respiro, battito delle palpebre, capelli e stoffe che ondeggiano e una nuova azione ogni pochi secondi.
- **Espressioni disegnate**: occhi chiusi, occhi sorridenti e bocca aperta possono essere disegnati nello stile originale.
- **Pronto per i giochi**: dal vivo in PixiJS, Phaser e Three.js; sprite sheet trasparenti per Godot e Unity.
- **Rispettoso**: riposa fuori dallo schermo e resta fermo per chi preferisce meno movimento.

<details>
<summary>Da una singola illustrazione a 44 livelli</summary>

<p align="center"><img src="../../docs/hero.webp" width="900" alt="Un’immagine diventa 44 livelli e poi un personaggio che saluta e si inchina da solo"></p>

</details>

## Provalo

Python 3.9+

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

Poi apri <http://127.0.0.1:8765/studio/>

## Installare come skill per agenti

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

Crea `.venv` in quella cartella come sopra, poi chiedi al tuo agente:

> Usa la skill ugokie per dare vita a questo personaggio sul mio sito.

## Usare i propri disegni

```bash
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

Ugokie carica il disegno su EnjakuAI per separare i livelli con Nano Banana 3 e salva i risultati in locale.

Hai già i livelli? Allora non serve alcun modello:

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## Inserirlo in una pagina

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

Servi la cartella via HTTP. Un’esportazione con `--single` si apre con un doppio clic.

## Documentazione

In inglese, con note in giapponese.

| | |
|---|---|
| [SKILL.md](../../SKILL.md) | L’intero processo |
| [docs/formats.md](../../docs/formats.md) | Formati di esportazione, tutte le chiamate e il codice per ogni motore di gioco |
| [docs/poses.md](../../docs/poses.md) | Prompt per le pose delle braccia |
| [docs/fixing.md](../../docs/fixing.md) | Cosa fare quando qualcosa non va |
| [CONTRIBUTING.md](../../CONTRIBUTING.md) | Sviluppo e pull request |

## Limiti

- Una sola vista frontale: la testa ruota al massimo di circa 30 gradi.

## Licenza

- **Open source** [AGPL-3.0](../../LICENSE): se distribuisci la tua opera o la offri a utenti tramite una rete, pubblicane il codice sorgente completo con la stessa licenza.
- **Codice chiuso** Prodotti, giochi, app e siti che tengono privato il codice hanno bisogno di una [licenza commerciale](../../COMMERCIAL.md).
- **I disegni non sono inclusi.** Enjaku-chan, il personaggio mostrato qui, non può essere riutilizzato: vedi [l’avviso](../../examples/enjaku-chan/LICENSE.md). Ciò che crei dai tuoi disegni è tuo.
- [Lila](../../examples/lila/LICENSE.md) e i relativi materiali sono riservati alla demo. Sono vietati l’uso commerciale e il riutilizzo in altre opere.

<p align="center">Creato da <b>Suzatei</b>, <b>Claude</b> e <b>OpenAI Codex</b>. Ispirato a Live2D.</p>

<p align="center"><sub>Progetto indipendente, non affiliato a Live2D Inc. né approvato da essa. «Live2D» è un suo marchio. Ugokie usa un proprio formato e non legge né scrive file Cubism <code>.moc3</code>.</sub></p>
