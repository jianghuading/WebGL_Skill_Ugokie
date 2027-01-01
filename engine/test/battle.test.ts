import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chain } from '../src/physics.ts';
import { bodyPoint, deformPoint, makePose } from '../src/deform.ts';
import { NEUTRAL, type Rig, type RigPart, type Vec2 } from '../src/types.ts';
import { kind, lowest, prepare, shown, skin, solve, type Body, type Mask, type Posed, type Stance } from '../src/battle.ts';
import { compile, warp, type Move } from '../src/battle-motion.ts';
import { Performer } from '../src/performer.ts';
import { drawSheet, SHEET } from '../src/effects.ts';
import { Fighter } from '../src/fighter.ts';
import { Puppet } from '../src/puppet.ts';

// 2 枚の立ち絵と同じ比率の、線と丸だけの体。関節は絵のピクセルを半分にした値。
type Joints = Record<string, Vec2>;
const BEAST: Joints = {
  neck: [770, 705], waist: [1190, 745], hips: [1350, 800], crown: [600, 290], shoulder_N: [965, 760], elbow_N: [950, 1050], wrist_N: [835, 1310], fingers_N: [752, 1520],
  shoulder_F: [700, 800], elbow_F: [625, 1050], wrist_F: [450, 1300], fingers_F: [340, 1470], hip_N: [1395, 805], knee_N: [1420, 1185], ankle_N: [1815, 1310], toe_N: [1745, 1480],
  hip_F: [1305, 795], knee_F: [870, 1040], ankle_F: [1190, 1300], toe_F: [1015, 1430], root: [1440, 650], tip: [1950, 480],
};
const UPRIGHT: Joints = {
  neck: [925, 530], waist: [955, 880], hips: [970, 1010], crown: [915, 185], shoulder_N: [1115, 640], elbow_N: [1195, 850], wrist_N: [1150, 975], fingers_N: [1108, 1090],
  shoulder_F: [830, 645], elbow_F: [775, 835], wrist_F: [625, 920], fingers_F: [485, 990], hip_N: [1060, 1010], knee_N: [1210, 1450], ankle_N: [1305, 1725], toe_N: [1312, 1845],
  hip_F: [880, 1010], knee_F: [735, 1430], ankle_F: [700, 1690], toe_F: [520, 1795], root: [1140, 990], tip: [1540, 985], grip_N: [1130, 1045], point_N: [770, 1205],
};
/** 刃物を握った手前の腕。待機とは別の絵なので、関節も別。 */
const DRAWN: Joints = { shoulder_N: [965, 760], elbow_N: [1105, 1010], wrist_N: [860, 1150], fingers_N: [770, 1200], grip_N: [805, 1180], point_N: [560, 980] };

type Tube = [Vec2, Vec2, number];
function figure(style: 'beast' | 'upright', more: { knife?: boolean; mirror?: boolean; without?: RegExp } = {}): { rig: Rig; masks: Map<string, Mask> } {
  const beast = style === 'beast', { knife = beast, mirror = false, without } = more, wide = beast ? 1106 : 966;
  const half = (joints: Joints): Joints => Object.fromEntries(Object.entries(joints).map(([k, [x, y]]) => [k, [mirror ? wide - x / 2 : x / 2, y / 2]]));
  const j = half(beast ? BEAST : UPRIGHT), d = half(DRAWN);
  const bone = (at: Vec2, tip: Vec2, parent: string | null) => ({ at, tip, parent });
  const bones: Record<string, ReturnType<typeof bone>> = { hips: bone(j.hips, j.waist, null), torso: bone(j.waist, j.neck, 'hips'), head: bone(j.neck, j.crown, 'torso') };
  for (const n of 'NF') Object.assign(bones, {
    [`upper_${n}`]: bone(j[`shoulder_${n}`], j[`elbow_${n}`], 'torso'), [`lower_${n}`]: bone(j[`elbow_${n}`], j[`wrist_${n}`], `upper_${n}`), [`hand_${n}`]: bone(j[`wrist_${n}`], j[`fingers_${n}`], `lower_${n}`),
    [`thigh_${n}`]: bone(j[`hip_${n}`], j[`knee_${n}`], 'hips'), [`shin_${n}`]: bone(j[`knee_${n}`], j[`ankle_${n}`], `thigh_${n}`), [`foot_${n}`]: bone(j[`ankle_${n}`], j[`toe_${n}`], `shin_${n}`),
  });
  if (!beast) bones.weapon_N = bone(j.grip_N, j.point_N, 'hand_N');
  const mid = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const arm = (n: string, k = j): Tube[] => [[k[`shoulder_${n}`], k[`elbow_${n}`], 34], [k[`elbow_${n}`], k[`wrist_${n}`], 24], [k[`wrist_${n}`], k[`fingers_${n}`], 16]];
  const leg = (n: string): Tube[] => [[j[`hip_${n}`], j[`knee_${n}`], 44], [j[`knee_${n}`], j[`ankle_${n}`], 30], [j[`ankle_${n}`], j[`toe_${n}`], 18]];
  const down = (p: Vec2, y: number): Vec2 => [p[0], p[1] + y], face = mid(j.neck, j.crown, 0.55), belt = mid(j.waist, j.hips, 0.4);
  const limb = (n: string) => [`upper_${n}`, `lower_${n}`, `hand_${n}`], step = (n: string) => [`thigh_${n}`, `shin_${n}`, `foot_${n}`];
  const shapes: Record<string, [Tube[], string[]]> = {
    tail: [[[j.root, j.tip, 34]], ['hips']], hair_back: [[[face, down(j.neck, 60), 50]], ['head']], arm_F: [arm('F'), limb('F')], leg_F: [leg('F'), step('F')], leg_N: [leg('N'), step('N')],
    skirt: [[[mid(j.hip_N, j.hip_F, 0.5), down(mid(j.hip_N, j.hip_F, 0.5), beast ? 90 : 190), 80]], ['hips']], torso: [[[j.hips, j.waist, 70], [j.waist, j.neck, 80]], ['hips', 'torso']],
    weapon_sheathed: [[[belt, down(belt, -20), 12]], ['hips', 'torso']], weapon_N: [[beast ? [d.grip_N, d.point_N, 8] : [j.grip_N, j.point_N, 8]], ['weapon_N']],
    'arm_N@draw': [arm('N', d), limb('N')], arm_N: [arm('N'), limb('N')], cape: [[[j.neck, down(mid(j.neck, j.waist, 0.4), 40), 70]], ['torso']],
    head: [[[face, face, 100]], ['head']], eyes_shut: [[[face, face, 30]], ['head']], mouth_open: [[[down(face, 40), down(face, 40), 12]], ['head']],
  };
  if (!knife && beast) for (const id of ['weapon_sheathed', 'weapon_N', 'arm_N@draw']) delete shapes[id];
  if (!beast) for (const id of ['weapon_sheathed', 'arm_N@draw']) delete shapes[id];

  const parts: RigPart[] = [], masks = new Map<string, Mask>();
  for (const [id, [tubes, names]] of Object.entries(shapes)) {
    if (without?.test(id)) continue;
    const edge = (i: 0 | 1, s: 1 | -1) => s * Math.max(...tubes.flatMap(([a, b, r]) => [s * a[i] + r, s * b[i] + r])) + s * 2;
    const x = Math.floor(edge(0, -1)), y = Math.floor(edge(1, -1)), w = Math.ceil(edge(0, 1)) - x, h = Math.ceil(edge(1, 1)) - y;
    const cols = Math.ceil(w / 4), rows = Math.ceil(h / 4), data = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const p: Vec2 = [x + ((c + 0.5) * w) / cols, y + ((r + 0.5) * h) / rows];
      data[r * cols + c] = Number(tubes.some(([a, b, size]) => {
        const v = [b[0] - a[0], b[1] - a[1]], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1)));
        return Math.hypot(p[0] - a[0] - v[0] * t, p[1] - a[1] - v[1] * t) < size;
      }));
    }
    const part: RigPart = { id, role: kind(id).split('_')[0] as RigPart['role'], file: `${id}.png`, rect: [x, y, w, h], bones: names };
    if (['tail', 'hair_back', 'cape', 'skirt'].includes(id)) part.chain = 'cloth';
    if (id === 'tail') [part.pivot, part.tip] = [j.root, j.tip];
    if (beast && (id === 'arm_N@draw' || id === 'weapon_N')) part.rest = {
      upper_N: { at: d.shoulder_N, tip: d.elbow_N }, lower_N: { at: d.elbow_N, tip: d.wrist_N }, hand_N: { at: d.wrist_N, tip: d.fingers_N }, weapon_N: { at: d.grip_N, tip: d.point_N },
    };
    parts.push(part);
    masks.set(id, { cols, rows, data });
  }
  if (without) for (const name of Object.keys(bones)) if (without.test(name)) delete bones[name];
  const feet = [j.toe_N[0], j.toe_F[0], ...(beast ? [j.fingers_N[0], j.fingers_F[0]] : [])];
  return { masks, rig: {
    version: 1, name: style, canvas: [wide, beast ? 830 : 966], parts,
    anchors: { head: { center: face, radius: [100, 100] }, chin: j.neck, neck: j.neck, hips: j.hips, eyes: {}, mouth: { center: face, half: [10, 4] } },
    physics: { cloth: { segments: [{ hz: 1.5, damping: 0.36 }, { hz: 1.3, damping: 0.32 }], inertia: 0.18, gravity: 0.45 } },
    skeleton: { style, facing: mirror ? 'right' : 'left', ground: (beast ? 1500 : 1862) / 2, origin: (Math.min(...feet) + Math.max(...feet)) / 2, bones },
  } as Rig };
}
const show = (style: 'beast' | 'upright', more: Parameters<typeof figure>[1] = {}): Performer => {
  const { rig, masks } = figure(style, more);
  return new Performer(rig, masks);
};
const CAST = [['beast', show('beast')], ['claw', show('beast', { knife: false })], ['upright', show('upright')]] as const;
const TABLE: Record<string, [boolean, number, number?]> = {
  idle: [true, 3.2], walk: [true, 0.9], run: [true, 16 / 30], attack1: [false, 1, 0.42], attack2: [false, 1, 0.42], superattack: [false, 2.4], cast: [false, 1.4, 0.67], sing: [true, 2.6],
  hurt: [false, 0.6], stun: [true, 1.6], death: [false, 1.5], death1: [false, 1.6], death2: [false, 1.8], zzz: [true, 3.2], zzzzz: [true, 4],
};
/** 今の姿の全頂点（光を除く）。 */
const figureOf = (p: Performer): Float32Array => {
  const list = p.frame().filter((b) => b.id !== 'fx' && b.rgba[0] === 1);
  return Float32Array.from(list.flatMap((b) => [...b.xy]));
};
const reachOf = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  assert.equal(a.length, b.length);
  let far = 0;
  for (let i = 0; i < a.length; i++) far = Math.max(far, Math.abs(a[i] - b[i]));
  return far;
};

test('the drawn stance reproduces the picture, whichever way the fighter faces', () => {
  for (const style of ['beast', 'upright'] as const) for (const mirror of [false, true]) {
    const { rig, masks } = figure(style, { mirror }), body = prepare(rig, masks), posed = solve(body, body.drawn);
    for (const piece of body.pieces) {
      // 握った腕と刃物は別の絵から来るので、待機の絵とは重ならない。
      if (piece.part.rest) continue;
      assert.ok(reachOf(skin(body, piece, piece.mesh, posed), piece.mesh.rest) < 0.01, `${style} ${piece.id}`);
    }
  }
  const left = show('beast').body, right = show('beast', { mirror: true }).body;
  for (const name of Object.keys(left.bones)) for (const i of [0, 1]) assert.ok(Math.abs(left.bones[name].at[i] - right.bones[name].at[i]) < 1e-6, name);
});

test('planted hands and feet stay where they are while the body moves', () => {
  for (const [name, { body }] of CAST) {
    for (const more of [{ x: 0.06, y: -0.12 }, { y: -0.1, lean: 8, arch: 14 }, { x: -0.05, y: -0.08, lean: -6, roll: 0.03 }] as Partial<Stance>[]) {
      const posed = solve(body, { ...body.drawn, ...more });
      for (const n of 'NF') for (const what of name === 'upright' ? ['foot'] : ['foot', 'hand']) {
        const { at, tip } = posed.bones[`${what}_${n}`], rest = body.bones[`${what}_${n}`];
        assert.ok(Math.hypot(tip[0] - rest.tip[0], tip[1] - rest.tip[1]) < 0.01 * body.leg, `${name} ${what}_${n} ${JSON.stringify(more)}`);
        assert.ok(Math.hypot(at[0] - rest.at[0], at[1] - rest.at[1]) < 0.01 * body.leg);
      }
    }
  }
});

test('the action list, lengths and hits follow the contract', () => {
  for (const [who, p] of CAST) {
    assert.deepEqual([...p.actions].sort(), Object.keys(TABLE).sort(), who);
    for (const [name, [loop, seconds, hit]] of Object.entries(TABLE)) {
      const move = p.moves.get(name)!;
      assert.equal(move.loop, loop, `${who} ${name}`);
      assert.ok(Math.abs(move.seconds - seconds) <= 0.1, `${who} ${name}`);
      assert.ok(move.hits.every((t, i) => t > (move.hits[i - 1] ?? 0) && t < move.seconds), `${who} ${name}: hits in order, inside the action`);
      if (hit) assert.equal(move.hits.at(-1), hit);
      if (/attack|cast/.test(name)) assert.ok(move.hits.length); else assert.equal(move.hits.length, 0);
    }
  }
});

test('bones keep their length and stay joined in every frame', () => {
  for (const [who, p] of CAST) for (const name of p.actions) for (const i of p.take(name, 30)) {
    const { bones } = p.now.posed;
    for (const [id, { at, tip }] of Object.entries(bones)) {
      assert.ok(Math.abs(Math.hypot(tip[0] - at[0], tip[1] - at[1]) - p.body.bones[id].length) < 1e-6 * p.body.leg, `${who} ${name} ${i} ${id}`);
      const parent = /^(lower|shin|foot|hand)/.test(id) && bones[p.body.bones[id].parent!];
      if (parent) assert.ok(Math.hypot(parent.tip[0] - at[0], parent.tip[1] - at[1]) < 1e-6 * p.body.leg, `${who} ${name} ${i} ${id} came loose`);
    }
  }
});

test('loops close without a seam, cloth and tail included', () => {
  for (const [who, p] of CAST) for (const name of p.actions.filter((n) => p.moves.get(n)!.loop)) {
    const n = p.length(name, 30);
    let first: Float32Array | undefined, last: Float32Array | undefined, step = 0;
    for (const i of p.take(name, 30, n + 1)) {
      const now = figureOf(p);
      if (i === 0) first = now;
      if (i === 1) step = reachOf(now, first!);
      last = now;
    }
    assert.ok(reachOf(last!, first!) < 0.012 * p.body.leg + step * 0.05, `${who} ${name}: ${reachOf(last!, first!) / p.body.leg}`);
  }
});

test('the fallen end at rest on the ground line, not above and not below it', () => {
  for (const [who, p] of CAST) for (const name of ['death', 'death1', 'death2']) {
    let last: Float32Array | undefined, before: Float32Array | undefined;
    for (const _ of p.take(name, 30)) [before, last] = [last, figureOf(p)];
    const { body } = p, posed = p.now.posed, low = lowest(body, posed) / body.leg;
    assert.ok(Math.abs(low) < 0.01, `${who} ${name}: lowest point at ${low}`);
    for (const id of ['head', 'hips']) assert.ok(posed.bones[id].at[1] < 0.42 * body.leg, `${who} ${name}: ${id} lies at ${posed.bones[id].at[1] / body.leg}`);
    assert.ok(Math.abs(posed.middle[0]) < 1.2 * body.leg, `${who} ${name}: stays near its place`);
    assert.ok(reachOf(last!, before!) < 0.06 * body.leg, `${who} ${name}: has come to rest`);
  }
});

test('nothing solid sinks into the ground, and one-shots come back to the stance', () => {
  for (const [who, p] of CAST) for (const name of p.actions) {
    const { body } = p, drawn = Math.min(0, lowest(body, solve(body, body.drawn)));
    for (const i of p.take(name, 30)) {
      // 前転の途中は、手足が地面すれすれを通る。
      const slack = Math.abs(p.now.posed.stance.spin % 360) > 1 ? 0.2 : 0.09;
      assert.ok(lowest(body, p.now.posed) > drawn - slack * body.leg, `${who} ${name} ${i}: ${lowest(body, p.now.posed) / body.leg}`);
    }
    const move = p.moves.get(name)!;
    if (move.loop || move.stay) continue;
    const end = solve(body, move.pose(move.seconds)).bones, home = solve(body, p.base).bones;
    for (const id of Object.keys(home)) assert.ok(Math.hypot(end[id].tip[0] - home[id].tip[0], end[id].tip[1] - home[id].tip[1]) < 1e-6 * body.leg, `${who} ${name} ${id}`);
  }
});

/** 裏返った三角形の、絵全体に占める面積の割合。 */
function folded(body: Body, posed: Posed, bends: Record<string, Float32Array>): number {
  let bad = 0, all = 0;
  for (const piece of body.pieces) {
    if (!shown(body, posed.stance, piece.id)) continue;
    const { mesh } = piece, xy = skin(body, piece, mesh, posed, bends[piece.id]);
    const area = (p: Float32Array, k: number) => {
      const [a, b, c] = [mesh.index[k] * 2, mesh.index[k + 1] * 2, mesh.index[k + 2] * 2];
      return (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (p[b + 1] - p[a + 1]);
    };
    for (let k = 0; k < mesh.index.length; k += 3) {
      const was = area(mesh.rest, k), now = area(xy, k);
      all += Math.abs(was);
      if (was * now < 0) bad += Math.min(Math.abs(was), Math.abs(now));
    }
  }
  return bad / all;
}
test('no triangle folds over badly in ordinary actions', () => {
  for (const [who, p] of CAST) for (const name of p.actions) for (const i of p.take(name, 30)) {
    if (Math.cos((p.now.posed.stance.turn * Math.PI) / 180) <= 0) continue; // 裏を向いている間は、全部が裏返る
    const share = folded(p.body, p.now.posed, p.now.bends);
    assert.ok(share < 0.035, `${who} ${name} frame ${i}: ${share}`);
  }
});

test('vertices stay in budget', () => {
  for (const [who, p] of CAST) for (const name of p.actions) for (const i of p.take(name, 30)) {
    const batches = p.frame(), count = (list: typeof batches) => list.reduce((n, b) => n + b.xy.length / 2, 0);
    assert.ok(count(batches.filter((b) => b.id !== 'fx' && b.rgba[0] === 1)) <= 700, `${who} ${name} ${i}`);
    assert.ok(count(batches) <= 2500, `${who} ${name} ${i}: ${count(batches)}`);
    for (const b of batches) assert.ok(b.xy.every(Number.isFinite) && b.rgba.every((v) => v >= 0 && v <= 1) && b.index.every((k) => k < b.xy.length / 2), `${who} ${name} ${i} ${b.id}`);
  }
});

test('the knife leaves the sheath and strikes within three frames, and is back at the end', () => {
  const p = CAST[0][1], out = () => p.now.posed.stance.draw >= 0.5;
  for (const [name, first] of [['attack1', 0.42], ['attack2', 0.3], ['superattack', 0.47]] as const) {
    const ids = new Set(p.actions);
    let drawn = -1, sheathed = -1;
    for (const i of p.take(name, 60)) {
      if (out() && drawn < 0) drawn = i / 60;
      if (!out() && drawn >= 0 && sheathed < 0) sheathed = i / 60;
      const parts = new Set(p.frame().filter((b) => b.rgba[0] === 1).map((b) => b.id));
      assert.equal(parts.has('weapon_N'), out());
      assert.equal(parts.has('arm_N@draw'), out());
      assert.equal(parts.has('weapon_sheathed'), !out());
      assert.equal(parts.has('arm_N'), !out());
    }
    assert.ok(ids.has(name) && drawn > 0 && first - drawn <= 0.1 && first >= drawn, `${name}: drawn at ${drawn}`);
    assert.ok(sheathed > first && sheathed < p.moves.get(name)!.seconds, `${name}: sheathed at ${sheathed}`);
  }
  for (const name of ['idle', 'walk', 'run', 'cast', 'sing', 'hurt', 'stun', 'death', 'zzz']) for (const _ of p.take(name, 15)) assert.equal(out(), false, name);
});

test('fewer layers or bones mean fewer actions, never an error', () => {
  const all = Object.keys(TABLE).length;
  const bare = show('beast', { without: /^(arm|upper|lower|hand|weapon|tail|hair|cape|skirt|eyes|mouth)/ });
  assert.deepEqual(new Set(bare.actions).isSubsetOf(new Set(Object.keys(TABLE))), true);
  for (const name of ['idle', 'walk', 'run']) assert.ok(bare.actions.includes(name), name);
  for (const name of ['attack1', 'attack2', 'superattack']) assert.ok(!bare.actions.includes(name), name);
  assert.ok(show('upright', { without: /^(arm_F|upper_F|lower_F|hand_F)/ }).actions.length < all);
  // 刃物の絵が片方しかなければ、爪で戦う。
  for (const without of [/^weapon_sheathed/, /^weapon_N/, /@draw/, /^tail/, /^(eyes|mouth)/]) {
    const p = show('beast', { without });
    assert.equal(p.actions.length, all, String(without));
    for (const name of p.actions) for (const _ of p.take(name, 10)) p.frame();
  }
  for (const name of bare.actions) for (const _ of bare.take(name, 10)) bare.frame();
  const { rig } = figure('beast');
  assert.doesNotThrow(() => new Performer({ ...rig, physics: {} }), 'no masks and no chains');
  assert.throws(() => prepare({ ...rig, skeleton: undefined }), /no skeleton/);
});

test('sparse keys: untouched numbers keep the stance, null is the drawn angle, hit stops give the time back', () => {
  const { body, base } = CAST[0][1];
  const move: Move = { seconds: 1, loop: false, hits: [0.5], stops: [[0.5, 0.1]], keys: [[0.5, { x: 1 }, 'linear'], [0.75, { upper_N: null, foot_N_x: 0.3 }, 'linear']] };
  const made = compile(body, 'test', move, base);
  assert.deepEqual(made.pose(0), base);
  assert.equal(made.pose(0.25).lean, base.lean);
  assert.ok(Math.abs(made.pose(0.25).x - (base.x + 1) / 2) < 1e-9);
  assert.equal(made.pose(0.9).draw, base.draw);
  assert.equal(made.pose(1).x, base.x);
  const front = body.front.foot === 'N' ? 'foot_front_x' : 'foot_back_x';
  assert.ok(Math.max(...[0.8, 0.85, 0.9].map((t) => made.pose(t)[front])) > base[front]);
  assert.ok(warp(0.59, 1, [[0.5, 0.1]]) - 0.5 < 0.01);
  for (const t of [0.2, 0.8, 1]) assert.ok(Math.abs(warp(t, 1, [[0.5, 0.1]]) - t) < 1e-9);
  for (let t = 0, last = 0; t <= 1; t += 1 / 240) { const now = warp(t, 1, [[0.5, 0.1]]); assert.ok(now >= last); last = now; }
});

test('changing actions never jumps, and an attack loses nothing to the cross-fade', () => {
  const p = show('beast'), jump = () => { const was = p.now.posed.bones.head.tip; p.step(1 / 240); const is = p.now.posed.bones.head.tip; return Math.hypot(is[0] - was[0], is[1] - was[1]) / p.body.leg; };
  p.start('run');
  p.step(0.3);
  p.play('attack1');
  assert.ok(jump() < 0.05);
  p.step(0.42 - 1 / 240);
  const fresh = p.moves.get('attack1')!.pose(p.t);
  for (const key of ['x', 'upper_N', 'weapon_N', 'lean'] as const) assert.ok(Math.abs(p.now.posed.stance[key] - fresh[key]) < 1e-6, key);
  p.play('idle');
  assert.ok(jump() < 0.05);
  p.step(1);
  assert.equal(p.now.posed.stance.draw, 0);
});

// WebGL の代わり。描く命令は受け流し、数だけ見る。
function stage(rig: Rig) {
  let draws = 0;
  const gl = new Proxy({ drawElements() { draws++; } }, { get: (target, key) => Reflect.get(target, key) ?? (() => ({})) });
  const canvas = { getContext: () => gl, clientWidth: 400, clientHeight: 300 } as unknown as HTMLCanvasElement;
  const fighter = new Fighter(canvas, rig, new Map(rig.parts.map((p) => [p.id, canvas])), () => 0);
  const log: (string | null)[] = [];
  fighter.onAction = (name) => log.push(name);
  return { fighter, log, draws: () => draws };
}

test('a fighter answers the same calls as a puppet', () => {
  const { fighter, log, draws } = stage(figure('beast').rig), run = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) fighter.tick(1 / 60); };
  assert.equal(Puppet.fighter, Fighter);
  assert.deepEqual([fighter.actions.length, fighter.action, fighter.clips.length], [14, null, 15]);
  fighter.step(1 / 60);
  assert.ok(draws() >= 10);
  fighter.rest = [1e9, 1e9];
  fighter.play('attack1');
  run(0.5);
  assert.equal(fighter.action, 'attack1');
  run(0.6);
  assert.equal(fighter.action, null);
  fighter.play('walk');
  run(5);
  assert.equal(fighter.action, 'walk', 'a loop goes on until something else is played');
  fighter.play('death1');
  run(5);
  assert.equal(fighter.action, 'death1', 'the fallen stay down');
  fighter.stopAction();
  assert.deepEqual(log, ['attack1', null, 'walk', 'death1', null]);
  assert.throws(() => fighter.play('wave'), /has no action "wave"/);

  fighter.next();
  assert.ok(fighter.performer.move.hits.length, 'next() picks an attack');
  fighter.autoAction = false;
  fighter.rest = [0, 0];
  fighter.stopAction();
  run(1);
  assert.equal(fighter.action, null);
  fighter.autoAction = true;
  run(0.1);
  assert.ok(fighter.action);

  for (const dt of [NaN, Infinity, -1]) fighter.tick(dt);
  assert.throws(() => fighter.pose(null, Infinity), RangeError);
  assert.throws(() => fighter.poseFrames('run', 5, 0).next(), RangeError);
  fighter.mode = 'manual';
  Object.assign(fighter.manual, fighter.neutral, { lean: 500, nonsense: 3 });
  fighter.tick(1 / 60);
  assert.equal((fighter.now as unknown as Stance).lean, fighter.ranges.lean[1]);
  assert.ok(!('hand_front_x' in stage(figure('beast', { without: /^(arm|upper|lower|hand)/ }).rig).fighter.ranges));
});

test('a paused fighter is the same picture as the frame of its sheet', () => {
  const { fighter } = stage(figure('upright').rig), still = stage(figure('upright').rig).fighter;
  for (const i of fighter.poseFrames('attack1', 12, 12)) {
    if (i % 5) continue;
    still.pose('attack1', i / 12);
    assert.ok(reachOf(figureOf(fighter.performer), figureOf(still.performer)) < 0.01 * still.performer.body.leg, `frame ${i}`);
  }
  assert.equal([...fighter.poseFrames('run', 8, 15)].length, 8);
});

test('without a skeleton nothing has changed: vertices from before fighters existed', () => {
  const part = (id: string, role: RigPart['role'], rect: RigPart['rect'], more: Partial<RigPart> = {}): RigPart => ({ id, role, rect, file: `${id}.png`, ...more });
  const parts = [part('back', 'back_hair', [260, 130, 380, 760], { chain: 'a' }), part('skirt', 'skirt', [280, 700, 340, 400], { chain: 'b' }),
    part('tail', 'tail', [560, 600, 200, 400], { chain: 'a', pivot: [570, 700], tip: [740, 640] }), part('body', 'body', [280, 470, 340, 730])];
  const rig: Rig = { version: 1, name: 't', canvas: [900, 1200], parts, physics: {}, anchors: {
    head: { center: [450, 330], radius: [150, 175] }, chin: [450, 500], neck: [450, 570], hips: [450, 1100],
    eyes: { L: { center: [515, 370], half: [38, 32] }, R: { center: [385, 370], half: [38, 32] } }, mouth: { center: [450, 450], half: [28, 8] } } };
  const chains: Record<string, Chain> = {
    a: new Chain({ segments: [{ hz: 1.2, damping: 0.35 }, { hz: 1, damping: 0.3 }], inertia: 0.35, gravity: 0.8, breeze: 0.05, ripple: { size: 0.03, waves: 1.5, speed: 4 }, phase: 0.4 }),
    b: new Chain({ segments: [{ hz: 2.2, damping: 0.4 }], inertia: 0.2, gravity: 0.4 }),
  };
  const got: number[] = [];
  for (let i = 0; i < 120; i++) {
    const t = i / 60, p = { ...NEUTRAL, headX: 20 * Math.sin(t * 3), bodyX: Math.sin(t * 2) * 0.6, bodyZ: 5 * Math.cos(t * 4), headZ: 6 * Math.sin(t) };
    for (const chain of Object.values(chains)) chain.update(p.bodyX, p.bodyZ / 40, 1 / 60);
    if (i % 40 !== 39) continue;
    const pose = makePose(p), neck = bodyPoint(rig, pose, ...rig.anchors.neck);
    for (const q of parts) for (const [u, v] of [[0.2, 0.3], [0.8, 0.95]]) {
      const [x, y, w, h] = q.rect;
      got.push(...deformPoint(rig, q, p, pose, q.chain ? chains[q.chain] : undefined, x + w * u, y + h * v, neck, 0, 0));
    }
  }
  assert.deepEqual(got.map((v) => +v.toFixed(9)), [
    289.022961583, 363.719247557, 520.394484902, 849.347702357, 337.315943108, 824.34196389, 545.569541383, 1079.91553434, 578.314229927, 711.576618514, 710.318032689, 977.311198021,
    323.179843965, 696.40137366, 552.018469798, 1163.5, 390.628072276, 348.314966358, 571.285608537, 858.572805847, 355.987897277, 817.570293316, 555.632695999, 1080.004595799,
    614.859823327, 725.838736562, 721.091048387, 981.623723917, 365.399953858, 685.282728531, 552.009328407, 1163.5, 349.369648437, 352.879835995, 626.673321457, 852.282589457,
    346.091018286, 820.387896762, 552.76407665, 1079.996020318, 596.823729395, 719.176400628, 747.845679652, 978.383973466, 344.206008001, 689.630254754, 551.985918986, 1163.5,
  ]);
});

test('the effect sheet has clean borders, and the one-file engine loads', async () => {
  const sheet = drawSheet();
  assert.equal(sheet.length, SHEET * SHEET);
  assert.ok(sheet.includes(255));
  const engine = await import('../dist/ugokie.js');
  assert.equal(engine.Puppet.fighter, engine.Fighter);
});

test('bake.mjs writes the documented file, and one line of English when it cannot', () => {
  const folder = mkdtempSync(join(tmpdir(), 'ugokie-')), ask = join(folder, 'request.json'), answer = join(folder, 'out.bin');
  const bake = (request: object) => {
    writeFileSync(ask, JSON.stringify(request));
    execFileSync(process.execPath, ['--no-warnings', fileURLToPath(new URL('../bake.mjs', import.meta.url)), ask, answer], { stdio: 'pipe' });
    return readFileSync(answer);
  };
  try {
    const { rig, masks } = figure('beast');
    const atlas = { size: [1024, 512], parts: Object.fromEntries(rig.parts.map((p, i) => [p.id, [i * 60, 0, 50, 300]])), fx: [0, 320, 128, 128] };
    const request = { rig, fps: 30, height: 280, actions: ['run', 'attack1'], atlas,
      masks: Object.fromEntries([...masks].map(([id, m]) => [id, { size: [m.cols, m.rows], data: Buffer.from(m.data).toString('base64') }])) };
    const file = bake(request), size = file.readUInt32LE(4), head = JSON.parse(file.toString('utf8', 8, 8 + size));
    assert.equal(file.toString('latin1', 0, 4), 'UGBK');
    assert.equal((8 + size) % 4, 0);
    assert.deepEqual([head.actions.run.frames.length, head.actions.attack1.frames.length], [16, 31]);
    assert.equal(Buffer.from(head.fx.alpha, 'base64').length, head.fx.size[0] * head.fx.size[1]);
    let end = 8 + size;
    for (const { frames } of Object.values(head.actions) as { frames: number[][] }[]) for (const [offset, V, I] of frames) {
      const at = 8 + size + offset;
      assert.equal(at, end);
      for (let k = 0; k < V; k++) {
        const u = file.readFloatLE(at + V * 8 + k * 8), v = file.readFloatLE(at + V * 8 + k * 8 + 4);
        assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1);
      }
      for (let k = 0; k < I; k++) assert.ok(file.readUInt16LE(at + V * 20 + k * 2) < V);
      end = at + V * 20 + Math.ceil(I / 2) * 4;
    }
    assert.equal(end, file.length);
    assert.throws(() => bake({ ...request, actions: ['wave'] }), (error: { status: number; stderr: Buffer }) => error.status === 1 && /^bake: .*no action "wave"[^\n]*\n$/.test(String(error.stderr)));
    assert.throws(() => bake({ ...request, rig: { ...rig, skeleton: undefined } }), /no skeleton/);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
