# Output formats and interface / 書き出し形式と組み込み

- [Formats / 形式](#formats--形式)
- [Interface / 操作](#interface--操作)
- [Web page / ウェブページ](#web-page--ウェブページ)
- [Games / ゲーム](#games--ゲーム): PixiJS, Phaser, Three.js
- [Drive it from a data table / 設定表から動かす](#drive-it-from-a-data-table--設定表から動かす)
- [Sprite sheets / スプライトシート](#sprite-sheets--スプライトシート): Godot, Unity

## Formats / 形式

| Where / 使う場所 | Format | How |
|---|---|---|
| Web page / ウェブページ | `rig.json` + `parts/*.webp` + `ugokie.js` | `ugokie export rig.json -o folder`, then `<ugokie-character>` |
| One file / 1 ファイル | `.html` | `ugokie export rig.json --single -o page.html` |
| PixiJS, Phaser, Three.js (live / リアルタイム) | the same folder, drawn to a canvas used as a texture | [Games](#games--ゲーム) |
| Godot, Unity, any engine (pre-rendered / 事前描画) | transparent `.png` sheet + `.json` frame list (JSON array format) | Studio → Sprite sheets for games |

Not supported: Live2D Cubism files (`.moc3`, `.model3.json`, `.motion3.json`). `.moc3` is made by the Cubism Editor. An engine that only plays Cubism models needs one of the rows above beside its Live2D player.

> 日本語：Cubism 形式（`.moc3` など）は書き出せない。`.moc3` を作るのは Cubism Editor。

## Interface / 操作

Everything goes through one object, the `Puppet`. On a web page it is `element.puppet`; in a game it is what `Puppet.load(canvas, 'rig.json')` returns.

> 日本語：操作はすべて `Puppet` に対して行う。ウェブページでは `element.puppet`、ゲームでは `Puppet.load()` の戻り値。

| Purpose / 目的 | Call | Notes / 補足 |
|---|---|---|
| Action / 動作 | `puppet.play('wave')` | Plays once, then returns to rest. `puppet.actions` lists available gestures. Use `talk`, `delight`, `protest`, `wave`, `bow`, `laugh`, `wink`, `tilt` or `hold`. The `wave` and `hold` gestures require matching arm poses. |
| Stop / 中断 | `puppet.stopAction()` | Back to rest now. |
| Which action / 実行中 | `puppet.action`, `puppet.onAction = (name) => …` | `null` at rest and at the end. |
| Own actions off / 自動の動作を止める | `puppet.autoAction = false` | For games: it only does what you call. Breathing, sway and blinking go on. |
| Expression / 表情 | `puppet.expression = 'happy'` | Stays until changed. `neutral` `smile` `happy` `surprised` `sad` `angry` `sleepy` `wink`. Set `puppet.actionFaces = false` to keep the scripted expression during gestures. |
| Mouth / 口 | `puppet.voice = 0.6` | 0 to 1, set every frame from the volume of the voice; 0 when silent. Microphone: `MicMeter`. |
| Blink / まばたき | `puppet.autoBlink = false` | Then close the eyes yourself with `override`. |
| One value / 個別の値 | `puppet.override.headX = 12` | Beats every other input until you `delete puppet.override.headX`. Names and ranges: `RANGES`. Eyes: `eyeL`, `eyeR`, 0 is closed. |
| Time / 時間 | `puppet.step(seconds)` | Moves and draws one frame; call it from the game loop. `puppet.start()` runs its own loop instead. |
| Texture size / 描画サイズ | `puppet.renderer.fixed = [600, 900]` | Pixels. Needed when the canvas is not on the page. Keep the ratio of `puppet.rig.canvas`. |

> 日本語：`play` は 1 回だけ再生して待機に戻る。`expression` は変えるまで続く。`voice` は毎フレーム、声の音量を入れる。ゲームでは `autoAction = false` にする。

## Japanese dialogue

Use the kana reading of a line separately from its displayed text. `japaneseSpeech(reading)` estimates timing from the morae. With a decoded mono recording, pass the duration and channel data to align openings with sound and close the mouth during pauses. Vowel timings are estimates. For exact timing, supply your own sorted `LipCue[]` in seconds. Each interval has `start`, `end`, `vowel`, `mouthOpen` (0 to 1) and `mouthWidth` (−1 for rounded lips to 1 for spread lips).

```js
import { japaneseSpeech, speechAt } from './ugokie.js';

puppet.autoAction = false;
puppet.actionFaces = false;
puppet.expression = 'angry';
puppet.play('protest');
const track = japaneseSpeech('もう！ひとりでいかないでよ。', buffer.duration, buffer.getChannelData(0));
// ゲームの更新処理。startTime は音声を再生し始めた AudioContext の時刻。
function frame(dt) {
  puppet.speech = speechAt(track, audioContext.currentTime - startTime);
  puppet.step(dt);
}
```

Outside a cue the result closes the mouth, even for a smile. Clear `puppet.speech = null` to let expressions and `voice` control the mouth again. Explicit `override` values always win. See [the sample player](../examples/enjaku-chan/avg.js) for cancellation, replay and recording import.

## Web page / ウェブページ

```html
<script type="module" src="ugokie.js"></script>
<ugokie-character id="hero" src="rig.json" label="Character name" style="height:80vh"></ugokie-character>
<button id="hello">Hello</button>

<script type="module">
  const hero = document.getElementById('hero');
  // 読み込みが終わるまで hero.puppet は null
  if (!hero.puppet) await new Promise((done) => hero.addEventListener('ready', done, { once: true }));
  document.getElementById('hello').onclick = () => hero.puppet.play('wave');
  hero.addEventListener('action', (event) => console.log(event.detail));   // 動作名、終わると null
</script>
```

Attributes: `src`, `label` (read by screen readers), `zoom` (0.94), `still` (no motion). Events: `ready`, `action`, `error`. It rests off screen and stands still for people who ask their system for less motion.

Mouth from an audio element / 音声に合わせて口を動かす：

```js
export function lipSync(puppet, audio) {            // クリックなどの操作の中で呼ぶ
  const context = new AudioContext(), meter = context.createAnalyser(), wave = new Float32Array(1024);
  meter.fftSize = 1024;
  context.createMediaElementSource(audio).connect(meter).connect(context.destination);
  const frame = () => {
    meter.getFloatTimeDomainData(wave);
    const volume = Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length);
    puppet.voice = audio.paused ? 0 : Math.min(1, volume * 6);
    requestAnimationFrame(frame);
  };
  frame();
}
```

## Games / ゲーム

The same four steps in every engine: load onto a canvas that is not on the page, set `fixed`, turn `autoAction` off, then each frame call `step` and refresh the texture. The sprite is an ordinary one, so moving, scaling, flipping, tinting and fading work as usual.

> 日本語：どのエンジンでも手順は同じ。ページに置かない canvas に読み込み、`fixed` を決め、`autoAction` を切り、毎フレーム `step` してテクスチャを更新する。

```js
import { Puppet } from './ugokie.js';

export async function loadPuppet(url, width = 600, height = 900) {
  const canvas = document.createElement('canvas');
  const puppet = await Puppet.load(canvas, url);
  puppet.renderer.fixed = [width, height];
  puppet.autoAction = false;
  puppet.step(0);                                   // 最初の 1 枚
  return { canvas, puppet };
}
```

### PixiJS

Tested with 6.5.10. For version 8, try `texture.source.update()`. （6.5.10 で確認済み。）

```js
const { canvas, puppet } = await loadPuppet('rig.json');
const texture = PIXI.Texture.from(canvas);
const sprite = new PIXI.Sprite(texture);
sprite.anchor.set(0.5, 1);                          // 足もとが基準
sprite.position.set(300, 600);
sprite.scale.set(0.6);
app.stage.addChild(sprite);
app.ticker.add(() => {
  puppet.step(app.ticker.deltaMS / 1000);
  texture.baseTexture.update();
});
```

### Phaser

Tested with 3.90.0. Phaser wants a 2D canvas, so each frame is copied. （3.90.0 で確認済み。2D canvas が必要なので毎フレーム写す。）

```js
const { canvas, puppet } = await loadPuppet('rig.json');
const texture = scene.textures.createCanvas('hero', canvas.width, canvas.height);
const sprite = scene.add.image(300, 600, 'hero').setOrigin(0.5, 1).setScale(0.6);
scene.events.on('update', (time, delta) => {
  puppet.step(delta / 1000);
  texture.context.clearRect(0, 0, canvas.width, canvas.height);
  texture.context.drawImage(canvas, 0, 0);
  texture.refresh();
});
```

### Three.js

Tested with 0.180.0. （0.180.0 で確認済み。）

```js
const { canvas, puppet } = await loadPuppet('rig.json');
const texture = new THREE.CanvasTexture(canvas);
texture.colorSpace = THREE.SRGBColorSpace;
const hero = new THREE.Mesh(
  new THREE.PlaneGeometry(2, 3),
  new THREE.MeshBasicMaterial({ map: texture, transparent: true }),
);
scene.add(hero);
function tickHero(seconds) {                        // 描画ループから呼ぶ
  puppet.step(seconds);
  texture.needsUpdate = true;
}
```

## Drive it from a data table / 設定表から動かす

Story scripts and spreadsheets usually name motions their own way, often in two layers as Live2D games do: body and face. Keep the names in the table and translate them in one place, so a script does not change when the character does.

> 日本語：シナリオや表計算の設定表では、動作に独自の名前を付けることが多い（Live2D のゲームのように、体と表情の 2 層）。名前の対応を 1 か所にまとめれば、キャラクターを替えてもシナリオは変えなくてよい。

| Layer / 層 | Name in the table / 表の名前 | Value / 値 |
|---|---|---|
| body / 体 | `stand` | `idle` |
| body / 体 | `greet` | `bow` |
| body / 体 | `wave_hand` | `wave` |
| face / 表情 | `face_normal` | `neutral` |
| face / 表情 | `face_smile` | `happy` |

```js
import { EXPRESSIONS } from './ugokie.js';

export function connect(puppet, table) {
  puppet.autoAction = false;
  return {
    body(name) {                                    // 体：1 回再生して待機に戻る
      const action = table.body[name];
      if (puppet.actions.includes(action)) puppet.play(action);
      else {
        if (action !== 'idle') console.warn(`no action for "${name}"`);
        puppet.stopAction();
      }
    },
    face(name) {                                    // 表情：次に変えるまで続く
      const face = table.face[name];
      if (!(face in EXPRESSIONS)) console.warn(`no expression for "${name}"`);
      puppet.expression = face in EXPRESSIONS ? face : 'neutral';
    },
    lip(volume) { puppet.voice = volume; },         // 口：毎フレーム 0..1
  };
}

const TABLE = {
  body: { stand: 'idle', greet: 'bow', wave_hand: 'wave' },
  face: { face_normal: 'neutral', face_smile: 'happy' },
};
```

```js
const hero = connect(puppet, TABLE);
hero.body('wave_hand');
hero.face('face_smile');
```

Beside a Live2D player, choose by the file name in the model column: `rig.json` goes to Ugokie, `.model3.json` to Live2D. Both can stand on the same PixiJS stage.

> 日本語：Live2D と併用するときは、モデル列のファイル名で分ける。`rig.json` は Ugokie、`.model3.json` は Live2D。同じ PixiJS の画面に並べられる。

## Sprite sheets / スプライトシート

For engines that cannot run JavaScript, export sheets in the studio (Sprite sheets for games). The resting loop is 8 s and seamless; each action is its own sheet. Expression, mouth and blink are baked in, so they cannot be changed while the game runs. Experimental in Godot and Unity.

> 日本語：JavaScript を動かせないエンジン用。表情・口・まばたきは絵に焼き込まれ、ゲーム中には変えられない。Godot と Unity では実験的な機能。

Studio shows the frame count and sheet dimensions before export. Lower the frame height or frame rate if either dimension exceeds 8192 pixels. You can cancel during rendering. If the browser blocks a second download, use the PNG and JSON links below the export button.

For programmatic export, use a separate stopped puppet. Rendering changes its pose and restores its previous `renderer.fixed` setting on completion or cancellation. Pass an optional `AbortSignal` and `onProgress(completed, total)` to `renderSheet`.

```js
import { Puppet, clips, layout, renderSheet } from './ugokie.js';

const actor = await Puppet.load(document.createElement('canvas'), 'rig.json');
const clip = clips(actor)[0]; // 待機ループ
const height = 512, fps = 12;
const { count, w, h, cols, rows } = layout(clip, actor.rig.canvas, height, fps);
console.log(count, cols * w, rows * h);
const controller = new AbortController();
// 中止ボタンから controller.abort() を呼ぶと AbortError になる。
const { image, data } = await renderSheet(actor, clip, {
  height, fps, signal: controller.signal,
  onProgress: (completed, total) => console.log(completed, total),
});
```
