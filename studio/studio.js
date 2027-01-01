import { Puppet, EXPRESSIONS, MicMeter, clips, layout, renderSheet } from '../engine/dist/index.js';
import { say, translatePage } from './words.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), message = $('message');
translatePage();
$('language').value = document.documentElement.lang.split('-')[0];
$('language').onchange = () => {
  const url = new URL(location.href);
  url.searchParams.set('lang', $('language').value);
  location.assign(url);
};
const press = (group, chosen) => group.forEach((b) => b.setAttribute('aria-pressed', String(b === chosen)));

function setupExport(puppet, rig) {
  const choices = clips(puppet);
  const fields = [$('clip'), $('size'), $('fps')];
  const button = $('export'), cancel = $('cancel'), progress = $('progress'), status = $('export-status');
  let twin, job;
  for (const clip of choices) $('clip').append(new Option(say(clip.name), clip.name));
  const settings = () => ({
    clip: choices.find((c) => c.name === $('clip').value),
    height: Number($('size').value), fps: Number($('fps').value),
  });
  const preview = () => {
    const { clip, height, fps } = settings();
    try {
      const { count, w, h, cols, rows } = layout(clip, puppet.extent, height, fps);
      $('sheet-info').textContent = `${count} ${say('frames')} · ${cols * w} × ${rows * h} px`;
      button.disabled = false;
    } catch {
      $('sheet-info').textContent = say('tooLarge');
      button.disabled = true;
    }
  };
  const clearDownloads = () => {
    for (const link of [$('png'), $('json')]) {
      if (link.href) URL.revokeObjectURL(link.href);
      link.removeAttribute('href');
    }
    $('downloads').hidden = true;
    status.textContent = '';
  };
  for (const field of fields) field.addEventListener('change', () => { clearDownloads(); preview(); });
  preview();
  cancel.addEventListener('click', () => job?.abort());
  button.addEventListener('click', async () => {
    const { clip, height, fps } = settings();
    clearDownloads();
    job = new AbortController();
    const { signal } = job;
    for (const control of [...fields, button]) control.disabled = true;
    cancel.hidden = progress.hidden = false;
    progress.removeAttribute('value');
    status.textContent = say('exporting');
    try {
      // プレビューは動かしたまま、書き出し専用の WebGL コンテキストを使い回す。
      twin ??= await Puppet.load(document.createElement('canvas'), rig);
      twin.view.zoom = 0.94;
      const { image, data } = await renderSheet(twin, clip, { height, fps, signal,
        onProgress(done, total) {
          progress.max = total;
          progress.value = done;
          status.textContent = `${say('exporting')} ${done} / ${total}`;
        },
      });
      const save = (link, blob, name) => {
        link.href = URL.createObjectURL(blob);
        link.download = name;
        link.click();
      };
      save($('png'), image, data.meta.image);
      save($('json'), new Blob([JSON.stringify(data)], { type: 'application/json' }), data.meta.image.replace(/\.png$/, '.json'));
      $('downloads').hidden = false;
      status.textContent = say('saved');
    } catch (error) {
      status.textContent = signal.aborted ? say('cancelled') : say('exportFailed') + error.message;
    } finally {
      job = undefined;
      cancel.hidden = progress.hidden = true;
      for (const control of fields) control.disabled = false;
      preview();
    }
  });
}

async function main() {
  const rig = new URLSearchParams(location.search).get('rig') ?? '../examples/enjaku-chan/rig.json';
  // 読み込むファイルはリグが決めるので、このサイトのものだけ受け付ける。
  if (new URL(rig, location.href).origin !== location.origin) throw new Error(say('sameSite'));
  const puppet = await Puppet.load(stage, rig);
  window.puppet = puppet; // コンソールや自動チェックで使う
  message.textContent = '';

  puppet.view.zoom = 0.94;
  // 格闘キャラクターには、表情と腕のポーズの代わりに 15 の動作がある。繰り返す動作から戻るため、待機も並べる。
  const fighter = Boolean(puppet.rig.skeleton), { ranges, neutral } = puppet;
  $('expressions').parentElement.hidden = fighter;
  const buttons = [...(fighter ? ['idle'] : []), ...puppet.actions].map((name) => {
    const b = document.createElement('button');
    b.textContent = say(name);
    b.dataset.action = name;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { setManual(false); puppet.play(name); });
    $('actions').append(b);
    return b;
  });
  puppet.onAction = (name) => press(buttons, buttons.find((b) => b.dataset.action === (name ?? 'idle')));
  if (fighter) puppet.onAction(null);

  const setManual = (on) => {
    if (on && puppet.mode !== 'manual') { Object.assign(puppet.manual, neutral); puppet.stopAction(); }
    puppet.mode = on ? 'manual' : 'auto';
    $('manual').checked = on;
  };
  $('manual').addEventListener('change', (e) => setManual(e.target.checked));
  for (const pose of puppet.rig.poses ?? []) $('pose').append(new Option(say(pose), pose));
  $('pose-row').hidden = !puppet.rig.poses;
  $('pose').addEventListener('change', (e) => { setManual(true); puppet.armPose = e.target.value; });

  const backs = [['', 'light'], ['dark', 'dark'], ['checks', 'checks']].map(([name, label]) => {
    const b = document.createElement('button');
    b.textContent = say(label);
    b.setAttribute('aria-pressed', String(!name));
    b.addEventListener('click', () => { stage.parentElement.className = name; press(backs, b); });
    $('backs').append(b);
    return b;
  });

  setupExport(puppet, rig);

  const faces = Object.keys(EXPRESSIONS).map((name) => {
    const b = document.createElement('button');
    b.textContent = say(name);
    b.setAttribute('aria-pressed', String(name === 'neutral'));
    b.addEventListener('click', () => { puppet.expression = name; press(faces, b); });
    $('expressions').append(b);
    return b;
  });

  const rows = Object.entries(ranges).map(([key, [min, max]]) => {
    const row = document.createElement('label');
    row.className = 'slider';
    const text = document.createElement('span');
    text.textContent = fighter ? key : say(key === 'bow' ? 'bowing' : key);
    const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step: (max - min) / 200 });
    input.value = neutral[key];
    const value = document.createElement('output');
    input.addEventListener('input', () => { setManual(true); puppet.manual[key] = Number(input.value); });
    input.addEventListener('dblclick', () => { puppet.manual[key] = neutral[key]; });
    row.append(text, input, value);
    $('sliders').append(row);
    return { key, input, value, digits: max > 5 ? 0 : 2 };
  });

  for (const part of [...puppet.rig.parts].reverse()) {
    const row = document.createElement('label');
    row.className = 'check';
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
    box.addEventListener('change', () => puppet.renderer.hidden[box.checked ? 'delete' : 'add'](part.id));
    row.append(box, part.id);
    $('layers').append(row);
  }

  $('physics').addEventListener('change', (e) => { puppet.physics = e.target.checked; });
  $('blink').addEventListener('change', (e) => { puppet.autoBlink = e.target.checked; });
  $('wire').addEventListener('change', (e) => { puppet.renderer.wireframe = e.target.checked; });
  $('reset').addEventListener('click', () => Object.assign(puppet.view, { zoom: 0.94, panX: 0, panY: 0 }));
  $('shot').addEventListener('click', () => {
    const a = Object.assign(document.createElement('a'), { href: stage.toDataURL('image/png'), download: `${puppet.rig.name}.png` });
    a.click();
  });

  const mic = new MicMeter();
  $('mic').addEventListener('change', async (e) => {
    try { await (e.target.checked ? mic.start() : mic.stop()); message.textContent = ''; }
    catch { e.target.checked = false; message.textContent = say('noMic'); }
  });

  // クリックで別の動作。ドラッグで移動、2 本指とホイールで拡大縮小。
  let moved = 0;
  const points = new Map();
  const local = (e) => { const b = stage.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const zoomBy = (k) => { puppet.view.zoom = Math.min(6, Math.max(0.4, puppet.view.zoom * k)); };
  stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); points.set(e.pointerId, local(e)); if (points.size === 1) moved = 0; });
  stage.addEventListener('click', () => { if (moved < 6 && puppet.mode === 'auto') puppet.next(); });
  stage.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (puppet.mode === 'auto') puppet.next(); } });
  addEventListener('pointermove', (e) => {
    const was = points.get(e.pointerId);
    if (!was) return;
    const at = local(e);
    moved += Math.hypot(at[0] - was[0], at[1] - was[1]);
    if (points.size === 2) {
      const other = [...points].find(([id]) => id !== e.pointerId)[1];
      zoomBy(Math.hypot(at[0] - other[0], at[1] - other[1]) / Math.max(1, Math.hypot(was[0] - other[0], was[1] - other[1])));
    } else if (moved >= 6) {
      puppet.view.panX += (at[0] - was[0]) / stage.clientWidth;
      puppet.view.panY += (at[1] - was[1]) / stage.clientHeight;
    }
    points.set(e.pointerId, at);
  });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => points.delete(e.pointerId));
  stage.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

  let shown = 0;
  puppet.start((dt) => {
    puppet.voice = $('mic').checked ? mic.read(dt) : 0;
    shown += dt;
    if (shown < 0.1) return;
    shown = 0;
    for (const { key, input, value, digits } of rows) {
      const v = puppet.now[key];
      if (document.activeElement !== input || puppet.mode !== 'manual') input.value = v;
      const label = (Math.abs(v) < 0.005 ? 0 : v).toFixed(digits);
      if (value.textContent !== label) value.textContent = label;
    }
  });
}

main().catch((e) => { console.error(e); message.textContent = say('loadFailed') + e.message; });
