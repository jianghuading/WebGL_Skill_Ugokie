import test from 'node:test';
import assert from 'node:assert/strict';
import { Chain } from '../src/physics.ts';
import { deformPoint, liveOpacity, makePose } from '../src/deform.ts';
import { gridIndices } from '../src/renderer.ts';
import { LOOP, NEUTRAL, RANGES, type Params, type Rig, type RigPart } from '../src/types.ts';
import { ACTIONS, Blink, EXPRESSIONS, FADE, idle } from '../src/motion.ts';
import { japaneseSpeech, speechAt } from '../src/speech.ts';
import { layout, renderSheet } from '../src/sheet.ts';
import { checkRig, Puppet, retry } from '../src/puppet.ts';

const part = (id: string, role: RigPart['role'], rect: RigPart['rect'], more: Partial<RigPart> = {}): RigPart =>
  ({ id, role, rect, file: `${id}.png`, ...more });
const rig: Rig = {
  version: 1, name: 't', canvas: [900, 1200],
  anchors: {
    head: { center: [450, 330], radius: [150, 175] }, chin: [450, 500], neck: [450, 570], hips: [450, 1100],
    eyes: { L: { center: [515, 370], half: [38, 32] }, R: { center: [385, 370], half: [38, 32] } },
    mouth: { center: [450, 450], half: [28, 8] },
  },
  parts: [
    part('back', 'back_hair', [260, 130, 380, 760], { chain: 'back' }),
    part('body', 'body', [280, 470, 340, 730]),
    part('face', 'face', [310, 190, 280, 315]),
    part('bangs', 'hair_front', [285, 130, 330, 230], { chain: 'front' }),
    part('side', 'hair_side', [560, 260, 70, 480], { side: 'L', chain: 'back' }),
    part('white', 'eye_white', [475, 336, 80, 68], { side: 'L' }),
    part('lash', 'lash_upper', [470, 325, 90, 40], { side: 'L' }),
  ],
  physics: {
    back: { segments: [{ hz: 1.2, damping: 0.35 }, { hz: 1, damping: 0.3 }], inertia: 0.35, gravity: 0.8 },
    front: { segments: [{ hz: 2.2, damping: 0.4 }], inertia: 0.2, gravity: 0.4 },
  },
};
const pose = (p: Partial<Params>): Params => ({ ...NEUTRAL, ...p });

test('the neutral pose leaves every flat vertex where it was drawn, up to the bulge offset', () => {
  for (const p of rig.parts) {
    const [x, y, w, h] = p.rect;
    for (const [px, py] of [[x, y], [x + w / 2, y + h / 2], [x + w, y + h]]) {
      const at = deformPoint(rig, p, NEUTRAL, makePose(NEUTRAL), undefined, px, py);
      assert.ok(Math.hypot(at[0] - px, at[1] - py) < 1e-6, `${p.id} moved`);
    }
  }
});

test('no mesh cell folds over anywhere in the pose range', () => {
  for (const headX of [-30, 0, 30]) for (const headY of [-30, 0, 30]) for (const headZ of [-30, 0, 30]) for (const bodyZ of [-10, 10]) {
    const p = pose({ headX, headY, headZ, bodyZ });
    for (const item of rig.parts) {
      const cols = 14, rows = 22, [x, y, w, h] = item.rect;
      const pts: number[][] = [];
      for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
        pts.push(deformPoint(rig, item, p, makePose(p), undefined, x + (w * c) / cols, y + (h * r) / rows));
      }
      const { triangles } = gridIndices(cols, rows);
      for (let i = 0; i < triangles.length; i += 3) {
        const [a, b, c] = [pts[triangles[i]], pts[triangles[i + 1]], pts[triangles[i + 2]]];
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        assert.ok(area > 0, `${item.id} folds at ${headX},${headY},${headZ},${bodyZ}`);
      }
    }
  }
});

test('the neck stays attached to the chin in every pose', () => {
  const body = rig.parts[1], face = rig.parts[2];
  for (const headZ of [-30, 0, 30]) for (const headX of [-30, 30]) for (const bodyZ of [-10, 10]) {
    const p = pose({ headZ, headX, bodyZ });
    const chin = deformPoint(rig, face, p, makePose(p), undefined, 450, 500);
    const neck = deformPoint(rig, body, p, makePose(p), undefined, 450, 500);
    assert.ok(Math.hypot(chin[0] - neck[0], chin[1] - neck[1]) < 45, `gap at ${headX},${headZ},${bodyZ}`);
  }
});

test('turning right moves the nose side right and the back hair left', () => {
  const p = pose({ headX: 30 });
  const front = deformPoint(rig, rig.parts[2], p, makePose(p), undefined, 450, 330);
  const back = deformPoint(rig, rig.parts[0], p, makePose(p), undefined, 300, 200);
  assert.ok(front[0] > 470);
  assert.ok(back[0] < front[0]);
});

test('a shut eye brings the upper lash to the lower rim and flattens the white', () => {
  const p = pose({ eyeL: 0 });
  const lash = deformPoint(rig, rig.parts[6], p, makePose(p), undefined, 515, 338);
  assert.ok(lash[1] > 380);
  const top = deformPoint(rig, rig.parts[5], p, makePose(p), undefined, 515, 338);
  const bottom = deformPoint(rig, rig.parts[5], p, makePose(p), undefined, 515, 404);
  assert.ok(bottom[1] - top[1] < 20 && bottom[1] >= top[1]);
});

test('a chain lags, overshoots, then comes to rest', () => {
  const chain = new Chain(rig.physics.back);
  let min = 0, max = 0;
  for (let i = 0; i < 600; i++) {
    chain.update(Math.min(1, i / 12), 0, 1 / 60);
    min = Math.min(min, chain.angles[0]);
    max = Math.max(max, chain.angles[0]);
  }
  assert.ok(min < -0.02 && max > 0.02, `${min} ${max}`);
  assert.ok(Math.abs(chain.angles[1]) < 1e-3);
});

test('the swing does not depend on the frame rate', () => {
  const run = (fps: number) => {
    const chain = new Chain({ ...rig.physics.front, inertia: 0 });
    for (let i = 0; i < fps; i++) chain.update(0, 0.4, 1 / fps);
    return chain.angles[0];
  };
  assert.ok(Math.abs(run(30) - run(120)) < 0.01);
});

test('gravity brings hanging hair closer to vertical when the head tilts', () => {
  const lock = rig.parts[4];
  for (const headZ of [-30, 30]) {
    const p = pose({ headZ });
    const chain = new Chain(rig.physics.back);
    for (let i = 0; i < 900; i++) chain.update(0, makePose(p).sinZ, 1 / 60);
    const drift = (c?: Chain) => {
      const root = deformPoint(rig, lock, p, makePose(p), c, 595, 260);
      const tip = deformPoint(rig, lock, p, makePose(p), c, 595, 740);
      return Math.abs(tip[0] - root[0]);
    };
    assert.ok(drift(chain) < drift() * 0.6, `${headZ}: ${drift(chain)} vs ${drift()}`);
  }
  assert.equal(new Chain(rig.physics.back).offset(0, 100), 0);
});

test('a bad frame time cannot poison the simulation', () => {
  const chain = new Chain(rig.physics.back);
  for (const dt of [0, -1, NaN, 5]) chain.update(3, 0, dt);
  assert.ok(chain.angles.every(Number.isFinite));
});

test('blinks close fully and open again', () => {
  const blink = new Blink(() => 0.5);
  const seen: number[] = [];
  for (let i = 0; i < 600; i++) seen.push(blink.update(1 / 60));
  assert.equal(Math.min(...seen), 0);
  assert.ok(seen.filter((v) => v === 1).length > 450);
});

test('expressions only use known parameters inside their range', () => {
  for (const [name, values] of Object.entries(EXPRESSIONS)) for (const [key, v] of Object.entries(values)) {
    const range = RANGES[key as keyof Params];
    assert.ok(range && v! >= range[0] && v! <= range[1], `${name}.${key}`);
  }
});

test('broken rigs are refused with the part name', () => {
  checkRig(rig);
  assert.throws(() => checkRig({ ...rig, parts: [rig.parts[0], rig.parts[0]] }), /duplicate part "back"/);
  assert.throws(() => checkRig({ ...rig, physics: {} }), /unknown chain/);
});

test('the resting loop and the breeze repeat after LOOP seconds', () => {
  for (const t of [0, 1.3, 5.2]) {
    const a = idle(t), b = idle(t + LOOP);
    for (const key in a) assert.ok(Math.abs(a[key as keyof Params]! - b[key as keyof Params]!) < 1e-9, key);
  }
  const spec = { segments: [{ hz: 1, damping: 0.4 }], inertia: 0, gravity: 0, breeze: 0.05, ripple: { size: 0.1, waves: 1, speed: 3 } };
  const at = (seconds: number) => {
    const chain = new Chain(spec);
    chain.seek(seconds);
    for (let i = 0; i < 600; i++) chain.update(0, 0, 1 / 60);
    return [chain.angles[0], chain.ripple(0.7)];
  };
  const [a, b] = [at(1), at(1 + LOOP)];
  assert.ok(Math.abs(a[0] - b[0]) < 1e-3 && Math.abs(a[1] - b[1]) < 1e-6);
  assert.ok(Math.abs(a[0]) + Math.abs(a[1]) > 1e-3, 'nothing moved');
});

test('every action starts and ends at rest, moves in between, and never aims the eyes', () => {
  for (const [name, action] of Object.entries(ACTIONS)) {
    let most = 0;
    for (let i = 0; i <= 100; i++) {
      const move = action.move((action.seconds * i) / 100);
      for (const [key, value] of Object.entries(move)) {
        assert.ok(key in RANGES, `${name}: ${key}`);
        assert.ok(!key.startsWith('gaze'), `${name} moves the gaze`);
        most = Math.max(most, Math.abs(value));
        if (i === 0 || i === 100) assert.ok(Math.abs(value) < 1e-6, `${name}: ${key} jumps`);
      }
    }
    assert.ok(most > 0.3, `${name} does not move`);
    assert.ok((action.face?.amount(action.seconds) ?? 0) < 1e-6, `${name}: the face does not come back`);
  }
});

test('a pose change reverses without losing opacity or snapping to an obsolete pose', () => {
  const { puppet } = testPuppet(['idle', 'wave', 'hold']);
  puppet.renderer.opacity = 0.8;
  puppet.play('wave');
  puppet.tick(FADE.seconds * 0.4);
  assert.equal(puppet.renderer.pose, 'wave');
  assert.ok(Math.abs(puppet.renderer.armProgress - 0.4) < 1e-7);
  puppet.play('hold');
  puppet.tick(FADE.seconds * 0.1);
  assert.ok(Math.abs(puppet.renderer.armProgress - 0.3) < 1e-7);
  puppet.play('wave');
  puppet.tick(FADE.seconds * 0.1);
  assert.ok(Math.abs(puppet.renderer.armProgress - 0.4) < 1e-7);
  puppet.play('hold');
  for (let i = 0; i < 45; i++) {
    puppet.tick(1 / 60);
    assert.equal(puppet.renderer.opacity, 0.8);
  }
  assert.equal(puppet.renderer.pose, 'hold');
  assert.equal(puppet.renderer.armProgress, 1);
  puppet.stopAction();
  puppet.tick(FADE.seconds);
  assert.equal(puppet.renderer.pose, 'idle');
});

test('the far eye retains most of its width at full yaw', () => {
  const eye = rig.parts[5];
  const p = pose({ headX: 30 });
  const xs = [477, 553].map(x => deformPoint(rig, eye, p, makePose(p), undefined, x, 370)[0]);
  assert.ok(xs[1] - xs[0] > 76 * 0.73);
});

test('dialogue separates the voice, face and gesture and closes the mouth in silence', () => {
  const { puppet } = testPuppet(['idle', 'wave']);
  puppet.actionFaces = puppet.autoAction = puppet.autoBlink = false;
  puppet.expression = 'angry';
  puppet.play('wave');
  puppet.speech = speechAt(japaneseSpeech('う'), 0.08);
  for (let i = 0; i < 100; i++) puppet.tick(1 / 60);
  assert.equal(puppet.action, 'wave');
  assert.ok(puppet.now.mouthWidth < -0.7 && puppet.now.mouthOpen > 0.25);
  assert.ok(puppet.now.browAngle > 0.7 && puppet.now.eyeL > 0.7);
  puppet.expression = 'happy';
  puppet.speech = speechAt([], 0);
  for (let i = 0; i < 30; i++) puppet.tick(1 / 60);
  assert.ok(puppet.now.eyeL < 0.1 && puppet.now.mouthOpen < 0.01);
});

test('Japanese readings distinguish five vowels, digraphs, stops and long vowels', () => {
  const vowels = japaneseSpeech('アイウエオ');
  assert.deepEqual(vowels.map(c => c.vowel), ['a', 'i', 'u', 'e', 'o']);
  assert.ok(vowels[1].mouthWidth > 0 && vowels[2].mouthWidth < 0);
  const cues = japaneseSpeech('きょう、ちょっとまって', 3);
  assert.deepEqual(cues.map(c => c.vowel), ['o', 'u', 'rest', 'o', 'rest', 'o', 'a', 'rest', 'e']);
  assert.ok(Math.abs(cues.at(-1)!.end - 3) < 1e-6);
  const long = japaneseSpeech('ｺｰﾋｰ');
  assert.deepEqual(long.map(c => c.vowel), ['o', 'i']);
  assert.ok(long[0].end > vowels[0].end);
  assert.throws(() => japaneseSpeech('今日'), /kana/);
  assert.equal(speechAt(cues, -1).mouthOpen, 0);
  assert.equal(speechAt(cues, 4).mouthOpen, 0);
  assert.equal(speechAt(japaneseSpeech('ま'), 0.01).mouthOpen, 0);
});

test('audio clock closes lips during leading, internal and trailing silences', () => {
  const pcm = new Float32Array(1000);
  pcm.fill(0.25, 100, 400);
  pcm.fill(-0.35, 600, 900);
  const track = japaneseSpeech('い、う', 1, pcm);
  for (const t of [0, 0.45, 0.5, 0.91, 1]) assert.equal(speechAt(track, t).mouthOpen, 0);
  assert.ok(speechAt(track, 0.2).mouthWidth > 0);
  assert.ok(speechAt(track, 0.7).mouthWidth < 0);
  assert.deepEqual(japaneseSpeech('あ', 1, new Float32Array(200)), []);
});

test('a waving forearm keeps its elbow and length; sleeve and ribbon with one root move as one', () => {
  const arm = part('forearm_R', 'forearm', [100, 300, 120, 260], { side: 'R', pivot: [190, 540], tip: [150, 400], pose: ['wave'] });
  const p = pose({ forearm: 1, hand: 1 });
  const elbow = deformPoint(rig, arm, p, makePose(p), undefined, 190, 540);
  assert.ok(Math.hypot(elbow[0] - 190, elbow[1] - 540) < 2);
  const wrist = deformPoint(rig, arm, p, makePose(p), undefined, 150, 400);
  assert.ok(Math.abs(Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]) - Math.hypot(40, 140)) < 3);
  assert.ok(Math.hypot(wrist[0] - 150, wrist[1] - 400) > 10);

  const chain = new Chain({ segments: [{ hz: 1, damping: 0.4 }], inertia: 0.1, gravity: 0, breeze: 0.1, ripple: { size: 0.1, waves: 1, speed: 3 } });
  for (let i = 0; i < 100; i++) chain.update(0, 0, 1 / 60);
  const sleeve = part('sleeve_R', 'cloth', [200, 600, 200, 300], { pivot: [300, 600], reach: 500 });
  const ribbon = part('ribbon_R', 'cloth', [150, 700, 200, 400], { pivot: [250, 600], reach: 500 });
  const [a, b] = [sleeve, ribbon].map((q) => deformPoint(rig, q, NEUTRAL, makePose(NEUTRAL), chain, 280, 800));
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9);
  assert.ok(Math.abs(a[0] - 280) > 1);
});

test('sprite sheets stay within the texture limit and hold every frame', () => {
  const s = layout({ name: 'idle', seconds: 8, loop: true }, [1024, 1536], 512, 12);
  assert.ok(s.count === 96 && s.cols * s.rows >= 96 && s.cols * s.w <= 8192 && s.rows * s.h <= 8192);
  const small = layout({ name: 'wave', seconds: 3.8, loop: false }, [1024, 1536], 512, 12);
  assert.ok(small.cols * small.w <= 4096 && small.rows * small.h <= 4096);
  assert.throws(() => layout({ name: 'idle', seconds: 8, loop: true }, [1024, 1536], 2048, 60), /do not fit/);
});

test('a wide frame cannot overflow, and narrow frames can use the last available column', () => {
  const clip = { name: 'test', seconds: 1, loop: false };
  assert.deepEqual(layout(clip, [110, 510], 510, 9, 1000), { count: 9, w: 110, h: 510, cols: 9, rows: 1 });
  assert.throws(() => layout(clip, [3, 1], 400, 1, 1000), /do not fit/);
  for (const value of [0, -1, NaN, Infinity, 0.01]) {
    assert.throws(() => layout(clip, rig.canvas, value, 12));
    assert.throws(() => layout(clip, rig.canvas, 512, value));
  }
});

// WebGL の代わりに、描画の直前のパラメーターと毛束の角度を調べる。
function testPuppet(poses?: string[]) {
  const gl = new Proxy({}, { get: () => () => ({}) });
  const canvas = { getContext: () => gl } as unknown as HTMLCanvasElement;
  const puppet = new Puppet(canvas, { ...rig, poses }, new Map(rig.parts.map((p) => [p.id, canvas])));
  let snapshot: object = {};
  puppet.renderer.render = (params, chains) => {
    snapshot = { ...params, angles: [...chains.values()].map((c) => [...c.angles]) };
  };
  return { puppet, snapshot: () => snapshot };
}

test('sequential export matches seeking each frame, including physics and fractional step times', () => {
  const sequence = testPuppet(), reference = testPuppet();
  for (const name of ['laugh', null]) {
    for (const i of sequence.puppet.poseFrames(name, 24, 8)) {
      reference.puppet.pose(name, name ? i / 8 : 0, name ? 0 : i / 8);
      assert.deepEqual(sequence.snapshot(), reference.snapshot(), `${name} frame ${i}`);
    }
  }
});

test('invalid frame times leave the puppet ready for the next tick', () => {
  const { puppet } = testPuppet(), reference = testPuppet().puppet;
  assert.throws(() => puppet.pose(null, Infinity), RangeError);
  assert.throws(() => puppet.poseFrames('wave', 5, 0).next(), RangeError);
  for (const dt of [NaN, Infinity, -1]) puppet.tick(dt);
  puppet.tick(1 / 60);
  reference.tick(1 / 60);
  assert.deepEqual(puppet.now, reference.now);
});

test('hidden clip sources still deform, invisible layers only upload in mesh view', () => {
  let uploads = 0, draws = 0;
  const gl = new Proxy({
    bufferSubData() { uploads++; },
    drawElements() { draws++; },
  }, { get: (target, key) => Reflect.get(target, key) ?? (() => ({})) });
  const canvas = { getContext: () => gl } as unknown as HTMLCanvasElement;
  const parts = [
    part('white', 'eye_white', [475, 336, 80, 68], { side: 'L', swap: true }),
    part('iris', 'iris', [485, 336, 60, 60], { side: 'L', swap: true, clip: 'white' }),
    part('closed', 'lash_shut', [475, 350, 80, 25], { side: 'L' }),
  ];
  const puppet = new Puppet(canvas, { ...rig, parts }, new Map(parts.map((p) => [p.id, canvas])));
  puppet.renderer.fixed = [100, 150];
  puppet.renderer.hidden.add('white');
  puppet.draw();
  assert.deepEqual([uploads, draws], [2, 2]);
  uploads = draws = 0;
  puppet.now.eyeL = 0;
  puppet.draw();
  assert.deepEqual([uploads, draws], [1, 1]);
  uploads = draws = 0;
  puppet.renderer.wireframe = true;
  puppet.draw();
  assert.deepEqual([uploads, draws], [2, 3]);
});

test('cancelling an export restores the fixed size and releases the sheet canvas', async () => {
  const { puppet } = testPuppet();
  const abort = new AbortController(), progress: number[] = [];
  const sheet = { width: 0, getContext: () => ({ drawImage() {} }) };
  const before = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => sheet } });
  try {
    puppet.renderer.fixed = [32, 48];
    await assert.rejects(renderSheet(puppet, { name: 'idle', seconds: 1, loop: true }, {
      height: 128, fps: 12, signal: abort.signal, onProgress(done, total) {
        assert.equal(total, 12);
        progress.push(done);
        if (done === 3) abort.abort();
      },
    }), { name: 'AbortError' });
    assert.deepEqual(progress, [1, 2, 3]);
    assert.deepEqual(puppet.renderer.fixed, [32, 48]);
    assert.equal(sheet.width, 0);
  } finally {
    if (before) Object.defineProperty(globalThis, 'document', before);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('a closing eye shows exactly one drawing at any moment', () => {
  const open = part('lash_upper_L', 'lash_upper', [470, 325, 90, 40], { side: 'L', swap: true });
  const lower = part('lash_lower_L', 'lash_lower', [470, 380, 90, 20], { side: 'L', swap: true });
  const shut = part('lash_shut_L', 'lash_shut', [470, 360, 90, 20], { side: 'L' });
  const smile = part('lash_smile_L', 'lash_smile', [470, 350, 90, 20], { side: 'L' });
  for (let e = 0; e <= 1; e += 0.02) for (const smileEyes of [0, 0.3, 0.6, 1]) {
    const p = pose({ eyeL: e, smileEyes });
    const seen = [open, shut, smile].map((q) => liveOpacity(q, p));
    assert.deepEqual([...seen].sort(), [0, 0, 1], `at ${e}, smile ${smileEyes}: ${seen}`);
    assert.equal(liveOpacity(lower, p), seen[0]);
  }
  assert.equal(liveOpacity(shut, pose({ eyeL: 0 })), 1);
  assert.equal(liveOpacity(smile, pose({ eyeL: 0, smileEyes: 1 })), 1);
});

test('the lip line and the open mouth are never both there', () => {
  const line = part('mouth_line', 'mouth_line', [480, 440, 40, 8]);
  const inside = part('mouth_inside', 'mouth_inside', [480, 440, 40, 30]);
  for (let m = 0; m <= 1; m += 0.02) {
    assert.equal(liveOpacity(line, pose({ mouthOpen: m })) + liveOpacity(inside, pose({ mouthOpen: m })), 1);
  }
});

test('a dropped connection is retried, a lasting failure is reported', async () => {
  let calls = 0;
  assert.equal(await retry(async () => { if (++calls < 3) throw new Error('reset'); return 'ok'; }, [1, 1, 1]), 'ok');
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(retry(async () => { calls++; throw new Error('gone'); }, [1, 1]), /gone/);
  assert.equal(calls, 3);
});
