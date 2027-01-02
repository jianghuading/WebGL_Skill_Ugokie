<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../docs/logo-dark.svg">
    <img src="../../docs/logo-light.svg" alt="Ugokie" width="380">
  </picture>
</p>

<p align="center">Une illustration devient un personnage qui bouge tout seul.</p>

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
  <b>Français</b> |
  <a href="README.es.md">Español</a> |
  <a href="README.it.md">Italiano</a> |
  <a href="README.nl.md">Nederlands</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><img src="../../docs/dialogue.webp" width="980" alt="Enjaku salue de la main au crépuscule. La forme d’onde suit sa voix."></a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/jianghuading/WebGL_Skill_Ugokie/main/docs/enjaku-dusk.mp4"><b>Voir avec le son</b> (MP4 · 26 s)</a> &nbsp;·&nbsp;
  <a href="../../examples/enjaku-chan/README.md">Lancer la scène</a> &nbsp;·&nbsp;
  <a href="../../docs/formats.md#japanese-dialogue">Synchronisation labiale en japonais</a>
</p>

Ugokie (動き絵, « image qui bouge ») transforme une seule illustration de personnage en personnage de **style Live2D** pour les sites web et les jeux. Un modèle d’image découpe le dessin en calques transparents, Python les répare et les articule, et un petit moteur WebGL2 leur donne vie. Utilisable comme skill dans Codex, Gemini CLI, Antigravity, OpenCode, Claude Code et d’autres agents IA, ou seul.

## Fonctionnalités

- **Synchronisation labiale en japonais** · Choisissez le geste et l’expression de chaque réplique. Les kana guident la forme des lèvres et les silences de la piste audio ferment la bouche.
- **Bouge tout seul**: respiration, clignements, cheveux et tissus qui ondulent, et une nouvelle action toutes les quelques secondes.
- **Expressions dessinées**: yeux fermés, yeux rieurs et bouche ouverte peuvent être dessinés dans le style de l’original.
- **Prêt pour les jeux**: en direct dans PixiJS, Phaser et Three.js ; planches de sprites transparentes pour Godot et Unity.
- **Attentionné**: se repose hors de l’écran et reste immobile pour les personnes qui préfèrent moins d’animations.

<details>
<summary>D’une illustration à 44 calques</summary>

<p align="center"><img src="../../docs/hero.webp" width="900" alt="Une image devient 44 calques, puis un personnage qui salue et s’incline tout seul"></p>

</details>

## Essayer

Python 3.9+

```bash
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git
cd WebGL_Skill_Ugokie
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m ugokie serve
```

Ouvrez ensuite <http://127.0.0.1:8765/studio/>

## Installer comme skill d’agent

```bash
# Codex, Gemini CLI, Antigravity, OpenCode
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.agents/skills/ugokie

# Claude Code
git clone https://github.com/jianghuading/WebGL_Skill_Ugokie.git ~/.claude/skills/ugokie
```

Créez `.venv` dans ce dossier comme ci-dessus, puis demandez à votre agent :

> Utilise le skill ugokie pour donner vie à ce personnage sur mon site.

## Utiliser votre propre dessin

```bash
.venv/bin/python -m ugokie split art.png -o out/hero --cloth --pose idle=idle.png --pose wave=wave.png --raised wave=R
.venv/bin/python -m ugokie export out/hero/rig.json -o out/web
```

Ugokie envoie le dessin à EnjakuAI pour séparer les calques avec Nano Banana 3 et conserve les résultats en local.

Vous avez déjà des calques ? Aucun modèle n’est nécessaire :

```bash
.venv/bin/python -m ugokie import-folder my-layers -o out/character
.venv/bin/python -m ugokie import-psd character.psd -o out/character
```

## L’ajouter à une page

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
```

```js
document.querySelector('ugokie-character').puppet.play('wave');
```

Servez le dossier en HTTP. Un export avec `--single` s’ouvre d’un double-clic.

## Documentation

En anglais, avec des notes en japonais.

| | |
|---|---|
| [SKILL.md](../../SKILL.md) | Tout le processus |
| [docs/formats.md](../../docs/formats.md) | Formats d’export, tous les appels et le code pour chaque moteur de jeu |
| [docs/poses.md](../../docs/poses.md) | Prompts pour les poses des bras |
| [docs/fixing.md](../../docs/fixing.md) | Que faire quand quelque chose cloche |
| [CONTRIBUTING.md](../../CONTRIBUTING.md) | Développement et pull requests |

## Limites

- Une seule vue de face : la tête tourne d’environ 30 degrés au maximum.

## Licence

- **Open source** [AGPL-3.0](../../LICENSE) : si vous distribuez votre œuvre ou la proposez à des utilisateurs via un réseau, publiez son code source complet sous la même licence.
- **Code fermé** Les produits, jeux, applications et sites dont le code reste privé ont besoin d’une [licence commerciale](../../COMMERCIAL.md).
- **Les dessins ne sont pas inclus.** Enjaku-chan, le personnage présenté ici, ne peut pas être réutilisé : voir [la notice](../../examples/enjaku-chan/LICENSE.md). Ce que vous créez à partir de vos dessins vous appartient.
- [Lila](../../examples/lila/LICENSE.md) et ses ressources sont réservées à la démonstration. Toute utilisation commerciale ou dans une autre œuvre est interdite.

<p align="center">Créé par <b>Suzatei</b>, <b>Claude</b> et <b>OpenAI Codex</b>. Inspiré par Live2D.</p>

<p align="center"><sub>Projet indépendant, sans lien avec Live2D Inc. ni approbation de sa part. « Live2D » est sa marque. Ugokie utilise son propre format et ne lit ni n’écrit les fichiers Cubism <code>.moc3</code>.</sub></p>
