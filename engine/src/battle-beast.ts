/**
 * 四つんばいで戦う獣の動作。譜面の書き方は battle-motion.ts、数値の意味は battle.ts の Stance。
 *
 * どの攻撃も小さな見せ場にする：深い溜め → 2～4 コマの一撃 → 止め → 大きな余韻 → 決めの姿。
 */
import type { Body } from './battle.ts';
import { arm, ARMS, pulse, bump, near, pace, stretch, under, whirl, type Burst, type Key, type Move, type Pose } from './battle-motion.ts';
import { lerp, smooth } from './math.ts';

/** 低く構えて、いつでも飛び出せる。 */
export const BEAST_READY: Pose = { x: -0.02, y: -0.08, lean: 3, arch: 9, head: -5, tail: 12, tail_curl: 8 };

const armed = (body: Body): boolean => body.has.has('weapon_sheathed') && body.has.has('weapon_N') && !!body.bones.weapon_N && !!body.bones.upper_N;

const idle: Move = {
  seconds: 3.2, loop: true, hits: [],
  keys: [
    [0, { hand_N_a: 0, d_hand_N: 0 }], [1.05, { hand_N_a: 0, d_hand_N: 0 }],
    [1.2, { hand_N_a: -16, d_hand_N: 10 }, 'smooth'], [1.32, { hand_N_a: 6, d_hand_N: -8 }, 'smooth'], [1.5, { hand_N_a: 0, d_hand_N: 0 }, 'smooth'],
    [0, { head: -5 }], [1.6, { head: -1 }], [2.4, { head: -8 }],
  ],
  also: (t, s) => {
    const T = 3.2;
    s.roll = 0.024 * pulse(1, t, T);
    s.x += 0.03 * pulse(1, t, T);
    s.y += 0.014 * pulse(2, t, T);
    s.lean += 1.8 * pulse(1, t, T);
    s.arch += 3 * pulse(2, t, T);
    s.tail += 13 * pulse(1, t, T) + 3 * pulse(3, t, T);
    s.tail_curl += 24 * (pulse(1, t, T, -0.17) - pulse(1, 0, T, -0.17));
    s.wind = 0.12 * bump(0, T, t);
    s.eyes = t > 2.5 && t < 2.6 ? 0 : 1;
  },
};

const walk = (body: Body): Move => {
  const mid = under(body), T = 0.9;
  return {
    seconds: T, loop: true, hits: [], keys: [],
    also: (t, s) => {
      const p = t / T, o = { stride: 0.2, lift: 0.1, duty: 0.62 };
      // 後ろ手前 → 前手前 → 後ろ奥 → 前奥 の四拍子。
      pace(s, 'foot_back', p, { ...o, mid: mid.foot_back });
      pace(s, 'hand_back', p - 0.25, { ...o, mid: mid.hand_back + 0.08, lift: 0.13, bend: 34 });
      pace(s, 'foot_front', p - 0.5, { ...o, mid: mid.foot_front });
      pace(s, 'hand_front', p - 0.75, { ...o, mid: mid.hand_front + 0.08, lift: 0.13, bend: 34 });
      s.y = -0.12 + 0.018 * pulse(2, t, T, 0.15);
      s.roll = 0.045 * pulse(1, t, T, -0.5);
      s.lean = 4 + 2.5 * pulse(2, t, T, 0.35);
      s.arch = 8 + 4 * pulse(2, t, T);
      s.head = -4 + 1.5 * pulse(2, t, T, 0.3);
      s.tail = 4 + 9 * pulse(1, t, T);
      s.tail_curl = 6 + 20 * pulse(1, t, T, -0.2);
      s.wind = 0.22;
    },
  };
};

const run = (body: Body): Move => {
  const m = under(body), T = 16 / 30;
  const legs = (p: number, apart = 0.07): Pose => ({ foot_front_x: m.foot_front + p, foot_back_x: m.foot_back + p - apart });
  const arms = (p: number, apart = 0.08): Pose => ({ hand_front_x: m.hand_front + p, hand_back_x: m.hand_back + p - apart });
  return {
    seconds: T, loop: true, hits: [],
    // 0 で両足が体の下に着き、蹴って伸びきり（0.2）、両手で着いて（0.3）、背を丸めて集まる（0.43）。
    keys: [
      [0, { ...legs(0.42), foot_front_y: 0, foot_back_y: 0, foot_front_a: 8, foot_back_a: 8 }],
      [0.12, { ...legs(-0.42), foot_front_y: 0, foot_back_y: 0, foot_front_a: -38, foot_back_a: -38 }],
      [0.2, { ...legs(-0.84), foot_front_y: 0.34, foot_back_y: 0.38, foot_front_a: -84, foot_back_a: -90 }],
      [0.33, { ...legs(-0.24), foot_front_y: 0.4, foot_back_y: 0.42, foot_front_a: -60, foot_back_a: -60 }],
      [0.45, { ...legs(0.42), foot_front_y: 0.2, foot_back_y: 0.18, foot_front_a: 0, foot_back_a: 0 }],
      [0, { ...arms(0.12), hand_front_y: 0.34, hand_back_y: 0.3, hand_front_a: -70, hand_back_a: -70 }],
      [0.1, { ...arms(0.6), hand_front_y: 0.5, hand_back_y: 0.44, hand_front_a: 0, hand_back_a: 0 }],
      [0.19, { ...arms(0.78), hand_front_y: 0.34, hand_back_y: 0.28, hand_front_a: 30, hand_back_a: 30 }],
      [0.28, { ...arms(0.4), hand_front_y: 0, hand_back_y: 0, hand_front_a: 0, hand_back_a: 0 }],
      [0.4, { ...arms(-0.36), hand_front_y: 0, hand_back_y: 0.02, hand_front_a: -34, hand_back_a: -40 }],
      [0.47, { ...arms(-0.3), hand_front_y: 0.2, hand_back_y: 0.2, hand_front_a: -70, hand_back_a: -72 }],
      [0, { y: -0.1, arch: 32, lean: 2, tail: 18, tail_curl: -10 }],
      [0.1, { y: 0, arch: 2, lean: -10, tail: 6 }],
      [0.2, { y: 0.14, arch: -24, lean: 0, tail: -6, tail_curl: 16 }],
      [0.3, { y: -0.03, arch: -4, lean: 11, tail: 4 }],
      [0.42, { y: 0, arch: 36, lean: 10, tail: 24, tail_curl: 4 }],
      [0, { x: -0.08 }], [0.2, { x: 0.1 }], [0.42, { x: 0 }],
    ],
    also: (t, s) => { s.wind = 1.05 + 0.2 * pulse(1, t, T); s.head = -2 + 2 * pulse(1, t, T); },
    bursts: [{ at: 0.05, kind: 'dust', on: 'foot_back', size: 0.8, x: -0.1 }, { at: 0.3, kind: 'dust', on: 'hand_front', size: 0.6, x: -0.05 }],
  };
};

/** 前を沈めて尾を立て、後ろ足に体重を集める。すべての攻撃の頭。 */
const coil = (at: number, hold: number, deep = 1): Key[] => [
  [at, { x: -0.2 * deep, y: -0.21 * deep, lean: 10 * deep, arch: 20 * deep, head: -12, tail: 46 * deep, tail_curl: 30 }, 'out'],
  [hold, { x: -0.26 * deep, y: -0.25 * deep, lean: 12 * deep, arch: 26 * deep, head: -14, tail: 54 * deep }, 'linear'],
];
/** 手前の手が柄をつかみ、at で抜く。それまで刃は鞘の中にある。 */
const reach = (from: number, at: number): Key[] => [
  [from, { plant_N: 1, grab: 0, hand_N: null }, 'linear'],
  [Math.min(at - 0.03, from + 0.13), { plant_N: 0, grab: 1, hand_N: 205 }, 'smooth'],
  [at - 0.01, { draw: 0 }, 'hold'], [at, { draw: 1 }, 'hold'],
  [at - 0.005, { grab: 1, ...near(-34, 160, 205, -72), trail_N: 0 }, 'linear'],
];
/** 刃を鞘へ運び、at で納める。納刀の瞬間に柄が光る。 */
const sheathe = (at: number, slow: number): Key[] => [
  [at - slow, { grab: 0 }, 'linear'], [at, { grab: 1, hand_N: 205, weapon_N: 288 }, 'smooth'],
  [at - 0.01, { draw: 1 }, 'hold'], [at, { draw: 0 }, 'hold'], [at + 0.04, { grab: 1, hand_N: 205 }, 'linear'],
];

/** 居合い。低く飛び込みながら柄に手をかけ、すれ違いざまに抜き放つ。 */
const quickdraw: Move = {
  seconds: 1, loop: false, hits: [0.42], needs: ARMS, stops: [[0.42, 0.1]],
  keys: [
    ...coil(0.15, 0.3), ...reach(0.12, 0.36),
    // 飛び出し：3 コマで脚の長さ 0.8 を詰める。
    [0.41, { x: 0.5, y: -0.2, lean: 6, arch: -14, head: -8, tail: -6, tail_curl: -20 }, 'in'],
    [0.3, { ghost: 0, wind: 0.2 }, 'linear'], [0.35, { ghost: 1, wind: 1.3 }, 'linear'],
    [0.3, { foot_back_x: 0, foot_back_a: -6, foot_front_x: -0.1, hand_F_x: -0.02 }, 'smooth'],
    [0.35, { foot_back_x: 0, foot_back_y: 0, foot_back_a: -45, foot_front_y: 0.1, hand_F_y: 0.14 }, 'out'],
    [0.42, { foot_back_x: 0.2, foot_back_y: 0.04, foot_back_a: -62, foot_front_x: 0.62, foot_front_y: 0, hand_F_x: 0.74, hand_F_y: 0 }, 'in'],
    // 抜刀：後ろ下から前上へ、刃が大きな弧を描く。
    [0.365, { trail_N: 1 }, 'linear'],
    [0.42, { grab: 0, ...near(84, 98, 100, 96), over_N: 1 }, 'smooth'],
    [0.56, { ...near(168, 196, 208, 232), trail_N: 1 }, 'out'], [0.64, { trail_N: 0 }, 'linear'],
    // 余韻：三点で滑り、刃を後ろへ流して止まる。
    [0.62, { x: 0.62, y: -0.26, lean: 6, arch: 6, head: -10, tail: 34, tail_curl: 40, ghost: 0, wind: 0.5 }, 'out'],
    [0.62, { foot_back_x: 0.34, foot_back_y: 0, foot_back_a: -30, foot_front_x: 0.7, hand_F_x: 0.86 }, 'out'],
    [0.66, near(238, 262, 268, 284), 'out'], [0.72, { upper_N: 242, weapon_N: 288, x: 0.6, lean: 7 }, 'linear'],
    // 血振り、そして納刀。
    [0.75, { weapon_N: 334, d_hand_N: 12 }, 'snap'], [0.79, { weapon_N: 280, d_hand_N: 0 }, 'out'],
    [0.79, { x: 0.52, y: -0.2, foot_back_x: 0.34, foot_front_x: 0.7, hand_F_x: 0.84, upper_N: 242, lower_N: 262, over_N: 1 }, 'smooth'],
    [0.87, { upper_N: 326, lower_N: 340, over_N: 0 }, 'smooth'], ...sheathe(0.87, 0.08),
    [0.9, { plant_N: 0, hand_N_y: 0.05, foot_back_y: 0.06, foot_front_y: 0.06, hand_F_y: 0.05, x: 0.28 }, 'smooth'],
  ],
  bursts: [
    { at: 0.33, kind: 'dust', on: 'foot_back', size: 1.3, x: -0.1 }, { at: 0.36, kind: 'ring', on: 'foot_back', size: 0.7 },
    { at: 0.42, kind: 'spark', on: 'weapon_N', size: 1.1, angle: -30 }, { at: 0.42, kind: 'slash', on: 'weapon_N', size: 1.9, angle: 20, x: -0.1 },
    { at: 0.55, kind: 'dust', on: 'foot_front', size: 1 }, { at: 0.6, kind: 'dust', on: 'hand_F', size: 0.7 },
  ],
};

/** 刃物のない獣：前転しながら飛びかかり、両爪で上から裂く。 */
const pounce: Move = {
  seconds: 1, loop: false, hits: [0.42], needs: ARMS, stops: [[0.42, 0.1]],
  keys: [
    ...coil(0.13, 0.2),
    [0.2, { foot_front_x: 0, foot_front_y: 0, foot_back_x: 0, foot_back_y: 0, foot_back_a: -8, ghost: 0, wind: 0.2, spin: 0 }, 'smooth'],
    [0.2, { plant_N: 1, plant_F: 1 }, 'linear'], [0.27, { plant_N: 0, plant_F: 0 }, 'linear'],
    [0.27, { ghost: 1, wind: 1 }, 'linear'],
    [0.31, { x: 0.24, y: 0.5, foot_front_x: 0.3, foot_front_y: 0.72, foot_back_x: 0.5, foot_back_y: 0.72, foot_back_a: -40, arch: 40, lean: 0, tail: 20 }, 'rise'],
    [0.31, { ...near(40, 120, 130), ...arm('F', 60, 130, 140) }, 'smooth'],
    [0.41, { spin: -360 }, 'linear'],
    [0.37, { ...near(168, 188, 190), ...arm('F', 176, 200, 200), trail_N: 0.2 }, 'smooth'],
    [0.42, { x: 0.5, y: -0.13, lean: 14, arch: 4, head: -4, tail: 40, foot_front_x: 0.6, foot_front_y: 0, foot_back_x: 0.52, foot_back_y: 0, foot_back_a: -20 }, 'fall'],
    [0.42, { ...near(64, 72, 60), ...arm('F', 40, 52, 44), trail_N: 1, trail_F: 0.8, over_N: 1 }, 'in'],
    [0.54, { ...near(-28, 4, 20), ...arm('F', 30, 40, 36), trail_N: 1 }, 'out'], [0.62, { trail_N: 0, trail_F: 0, ghost: 0 }, 'linear'],
    [0.62, { x: 0.66, y: -0.22, lean: 9, arch: 16, head: -14, tail: 52, tail_curl: 44, wind: 0.4, foot_front_x: 0.7, foot_back_x: 0.5, foot_back_a: -30 }, 'out'],
    [0.62, { plant_F: 1, hand_F_x: 0.84, hand_N_x: 0.6, hand_N_y: 0 }, 'out'],
    [0.74, { x: 0.62, y: -0.23, plant_N: 0, upper_N: -46, lower_N: -10, over_N: 0, foot_front_x: 0.7, foot_back_x: 0.5, hand_F_x: 0.84, lean: 9, mouth: 1 }, 'linear'],
    [0.86, { x: 0.34, y: -0.1, foot_front_y: 0.07, foot_back_y: 0.07, hand_F_y: 0.05, plant_N: 1, mouth: 0 }, 'smooth'],
  ],
  bursts: [
    { at: 0.21, kind: 'dust', on: 'foot_back', size: 1.3 }, { at: 0.42, kind: 'spark', on: 'hand_N', size: 1.2 },
    { at: 0.42, kind: 'slash', on: 'hand_N', size: 1.6, angle: -58 }, { at: 0.44, kind: 'dust', on: 'foot_front', size: 1.3 }, { at: 0.56, kind: 'dust', on: 'hand_F', size: 0.8 },
  ],
};

/** 逆手の二段。立ち上がりざまに斬り上げ、尾ごと回って、上から突き立てる。 */
const twinfang = (knife: boolean): Move => ({
  seconds: 1.05, loop: false, hits: [0.3, 0.42], needs: ARMS, stops: [[0.42, 0.09]],
  keys: [
    ...coil(0.1, 0.17, 0.8), ...(knife ? reach(0.03, 0.24) : [[0.12, { plant_N: 1 }, 'linear'], [0.2, { plant_N: 0, ...near(-60, -30, -20) }, 'smooth']] as Key[]),
    [0.17, { ghost: 0, wind: 0.1, plant_F: 1, foot_front_x: 0, foot_back_x: 0, foot_front_y: 0, foot_back_y: 0 }, 'linear'],
    [0.22, { ghost: 1, plant_F: 0, ...arm('F', 60, 110, 110) }, 'linear'],
    // 後ろ足で立ち上がり、胸を反らして斬り上げる。
    [0.3, { x: 0.22, y: 0.2, lean: -52, arch: -22, head: -8, tail: -30, tail_curl: -30, wind: 0.8 }, 'out'],
    [0.3, { foot_back_x: 0.1, foot_back_y: 0, foot_back_a: -40, foot_front_x: 0.26, foot_front_y: 0.24, foot_front_a: -20 }, 'out'],
    [0.24, { trail_N: 1 }, 'linear'],
    [0.3, { grab: 0, ...near(118, 132, 136, knife ? 40 : undefined), over_N: 1, ...arm('F', -30, 30, 40) }, 'in'],
    // 回る：尾が一周ぶん遅れてしなる。
    ...whirl(0.302, 0),
    [0.31, { trail_tail: 0 }, 'linear'], [0.33, { trail_tail: 1 }, 'linear'],
    [0.36, { x: 0.36, y: 0.5, lean: -30, arch: 10, tail: -10, tail_curl: 50, foot_front_x: 0.5, foot_front_y: 0.62, foot_back_x: 0.62, foot_back_y: 0.56, foot_back_a: -50 }, 'rise'],
    [0.375, near(186, 214, 220, knife ? 150 : undefined), 'smooth'],
    // 着地と同時に打ち下ろす。
    [0.42, { x: 0.52, y: -0.12, lean: 12, arch: 22, head: 0, tail: 58, tail_curl: 40, foot_front_x: 0.66, foot_front_y: 0, foot_front_a: 0, foot_back_x: 0.42, foot_back_y: 0, foot_back_a: -20 }, 'fall'],
    [0.42, { ...near(74, 64, 60, knife ? 52 : undefined), ...arm('F', -70, -40, -30), trail_F: 0 }, 'in'],
    [0.53, { ...near(8, 44, 40, knife ? 70 : undefined), trail_N: 1, trail_tail: 0.8 }, 'out'], [0.55, { trail_N: 0 }, 'linear'], [0.6, { trail_tail: 0, ghost: 0 }, 'linear'],
    [0.62, { x: 0.58, y: -0.24, lean: 8, arch: 22, head: -16, tail: 40, tail_curl: 10, wind: 0.3, plant_F: 1, hand_F_x: 0.8 }, 'out'],
    [0.62, { foot_front_x: 0.72, foot_back_x: 0.44, foot_back_a: -26, ...near(-58, 10, 20, knife ? 264 : undefined) }, 'out'],
    [0.74, { x: 0.56, y: -0.25, hand_F_x: 0.8, foot_front_x: 0.72, foot_back_x: 0.44, upper_N: -62, lower_N: 4, over_N: 0, plant_N: 0 }, 'linear'],
    ...(knife ? sheathe(0.86, 0.12) : []),
    [0.92, { x: 0.24, y: -0.1, foot_front_y: 0.06, foot_back_y: 0.06, hand_F_y: 0.04, plant_N: knife ? 0 : 1 }, 'smooth'],
  ],
  bursts: [
    { at: 0.18, kind: 'dust', on: 'foot_back', size: 1.2 }, { at: 0.3, kind: 'slash', on: knife ? 'weapon_N' : 'hand_N', size: 1.5, angle: 62 },
    { at: 0.3, kind: 'spark', on: 'hand_N', size: 0.8, angle: 20 }, { at: 0.42, kind: 'slash', on: 'hand_N', size: 1.7, angle: -52 },
    { at: 0.42, kind: 'spark', on: knife ? 'weapon_N' : 'hand_N', size: 1.2 }, { at: 0.43, kind: 'dust', on: 'foot_front', size: 1.3 }, { at: 0.43, kind: 'ring', on: 'ground', size: 0.8, x: 0.2 },
  ],
});

/** 必殺：消えて、斬り結び、宙を回って落ち、ゆっくり納める。最後の鍔鳴りで一度だけ光る。 */
const finisher = (knife: boolean): Move => {
  /** 乱れ斬りの 1 打。振りかぶりは前の打の余韻が兼ねる。 */
  const cut = (at: number, x: number, y: number, lean: number, from: Pose, to: Pose, more: Pose = {}): Key[] => [
    [at - 0.055, from, 'out'], [at, { ...to, x, y, lean, foot_front_x: x + 0.12, foot_front_y: Math.max(0, y), foot_back_x: x - 0.06, foot_back_y: Math.max(0, y * 0.8), foot_back_a: -34, ...more }, 'in'],
  ];
  const w = (angle: number) => (knife ? angle : undefined);
  const slash = (at: number, angle: number, size = 1.8, x = 0.12): Burst => ({ at, kind: 'slash', on: 'torso', size, angle, x: x + 0.2, y: -0.05 });
  return {
    seconds: 2.4, loop: false, hits: [0.47, 0.59, 0.71, 0.83, 0.95, 1.54], needs: ARMS, stops: [[1.54, 0.16]],
    keys: [
      // 沈む。毛が逆立ち、尾が震える。
      ...coil(0.2, 0.36, 1.1), [0.36, { wind: 0.7 }, 'in'],
      ...(knife ? reach(0.2, 0.42) : [[0.3, { plant_N: 1 }, 'linear'], [0.4, { plant_N: 0, ...near(-70, -20, 0) }, 'smooth']] as Key[]),
      // 消える。残像だけが前へ走る。
      [0.36, { ghost: 0, fade: 1, foot_back_x: 0, foot_front_x: 0, hand_F_x: 0, plant_F: 1 }, 'linear'],
      [0.38, { ghost: 1.4, fade: 0.25, plant_F: 0 }, 'linear'], [0.365, { x: -0.28 }, 'linear'], [0.435, { x: 0.42, foot_back_x: 0.3, foot_front_x: 0.5, y: -0.16 }, 'linear'], [0.43, { fade: 0.25 }, 'linear'], [0.45, { fade: 1, wind: 1 }, 'linear'],
      [0.36, arm('F', 10, 30, 30), 'linear'],
      ...cut(0.47, 0.5, 0.02, -34, { grab: knife ? 1 : 0, trail_N: 1 }, { grab: 0, ...near(120, 130, 134, w(140)), ...arm('F', -40, 10, 20), over_N: 1, arch: -14, head: -8, tail: -20 }),
      ...cut(0.59, 0.34, 0.16, -8, near(178, 200, 206, w(214)), { ...near(30, 34, 36, w(24)), ...arm('F', 80, 120, 130), arch: 16, head: 2, tail: 40 }),
      ...cut(0.71, 0.6, 0.06, -30, { trail_F: 1, trail_N: 0.4, ...arm('F', 150, 190, 200) }, { ...arm('F', 34, 50, 40), ...near(-40, -10, 0, w(-40)), arch: 6, head: -4, tail: -10 }),
      ...whirl(0.725, 0),
      ...cut(0.83, 0.42, 0.24, -20, { trail_F: 0, trail_N: 1, trail_tail: 1, ...near(-60, -40, -30, w(-80)) }, { ...near(92, 96, 98, w(100)), ...arm('F', -30, 20, 30), arch: -10, tail: -34, tail_curl: 40 }),
      ...cut(0.95, 0.56, 0.02, 4, { ...near(170, 200, 210, w(220)), ...arm('F', 160, 190, 200), trail_F: 0.8 }, { ...near(24, 30, 30, w(30)), ...arm('F', 40, 46, 40), arch: 24, head: -2, tail: 44, tail_curl: 10 }),
      [1, { trail_F: 0, trail_tail: 0, trail_N: 0.4 }, 'linear'],
      // 踏み切り。高く跳び、前へ 1 回転。
      [1.08, { x: 0.36, y: -0.22, lean: 16, arch: 26, head: -14, ghost: 0.6, foot_front_x: 0.5, foot_front_y: 0, foot_back_x: 0.32, foot_back_y: 0, foot_back_a: -10, wind: 0.3, tail: 50 }, 'out'],
      [1.08, { ...near(-50, -20, -10, w(-40)), ...arm('F', -40, 0, 10), trail_N: 0 }, 'out'], [1.14, { spin: 0, ghost: 0.8 }, 'linear'],
      [1.34, { x: 0.46, y: 1.02, lean: -20, arch: 34, head: 0, foot_front_x: 0.56, foot_front_y: 1.3, foot_back_x: 0.74, foot_back_y: 1.28, foot_back_a: -50, wind: 0.9, tail: 0, tail_curl: 40 }, 'rise'],
      [1.34, { ...near(196, 224, 232, w(236)), ...arm('F', 186, 210, 216), ghost: 1.2, trail_N: 0.3 }, 'smooth'],
      [1.47, { spin: -360 }, 'smooth'], [1.46, { ...near(190, 214, 222, w(224)), trail_N: 1, trail_F: knife ? 0 : 0.2 }, 'linear'],
      // 落ちる。重さのすべてを刃に乗せて、地面を割る。
      [1.54, { x: 0.58, y: -0.18, lean: 8, arch: 26, head: 2, tail: 64, tail_curl: 60, foot_front_x: 0.62, foot_front_y: 0, foot_back_x: 0.44, foot_back_y: 0, foot_back_a: -24, trail_F: knife ? 0 : 1 }, 'fall'],
      [1.54, { ...near(58, 44, 36, w(24)), ...(knife ? arm('F', -70, -40, -30) : arm('F', 70, 50, 40)) }, 'in'],
      [1.68, { trail_N: 0, trail_F: 0, ghost: 0, wind: 0.6 }, 'linear'],
      [1.78, { x: 0.58, y: -0.2, lean: 9, arch: 28, head: 6, tail: 40, tail_curl: 20, foot_front_x: 0.62, foot_back_x: 0.44, upper_N: 56, lower_N: 42, hand_N: 34 }, 'smooth'],
      ...(knife ? [
        // 刃を払って、鞘の口に背を滑らせ、ゆっくり納める。
        [1.82, { weapon_N: 22, plant_F: 0, upper_F: -70 }, 'linear'], [1.9, { ...near(110, 124, 130, 158), trail_N: 0.7, plant_F: 1, hand_F_x: 0.78, hand_F_y: 0 }, 'out'],
        [1.95, { head: -16, x: 0.52, y: -0.2, lean: 2, arch: 12, trail_N: 0, wind: 0.2, over_N: 1 }, 'smooth'],
        [2.02, { ...near(-20, 60, 120, 210), over_N: 0, tail: 30 }, 'smooth'], [2.02, { weapon_N: 250 }, 'linear'],
        ...sheathe(2.16, 0.16), [2.16, { eyes: 1, x: 0.4, hand_F_x: 0.78, foot_front_x: 0.6, foot_back_x: 0.4 }, 'smooth'],
        [2.17, { tail: 20, tail_curl: -10 }, 'smooth'], [2.24, { tail: 56, tail_curl: 60 }, 'snap'],
        [2.28, { plant_N: 0, foot_front_y: 0.05, foot_back_y: 0.05, x: 0.2 }, 'smooth'],
      ] as Key[] : [
        [1.92, { x: 0.54, y: -0.16, lean: -6, arch: 10, head: -20, mouth: 1, plant_N: 0, plant_F: 0, ...near(-40, 20, 40), ...arm('F', 60, 110, 120), over_N: 0, tail: 44 }, 'over'],
        [2.08, { x: 0.52, mouth: 1, head: -18, upper_N: -44, foot_front_x: 0.62, foot_back_x: 0.44, plant_N: 0, plant_F: 0 }, 'linear'],
        [2.1, { tail: 40, tail_curl: 0 }, 'linear'], [2.17, { tail: 62, tail_curl: 70 }, 'snap'],
        [2.24, { x: 0.24, mouth: 0, plant_N: 1, plant_F: 1, foot_front_y: 0.06, foot_back_y: 0.06 }, 'smooth'],
      ] as Key[]),
    ],
    also: (t, s) => {
      const shiver = smooth((t - 0.12) / 0.2) * (t < 0.37 ? 1 : 0);
      s.x += 0.006 * shiver * Math.cos(2 * Math.PI * 15 * t);
      s.tail_curl += 9 * shiver * Math.cos(2 * Math.PI * 15 * t);
    },
    bursts: [
      { at: 0.3, kind: 'glint', on: 'head', size: 0.8, x: 0.22, y: -0.3 }, { at: 0.37, kind: 'ring', on: 'foot_back', size: 0.9 }, { at: 0.37, kind: 'dust', on: 'foot_back', size: 1.5 },
      slash(0.47, 38), slash(0.59, -42, 1.9), slash(0.71, 12, 2), slash(0.83, -20, 2), slash(0.95, 56, 1.9), slash(0.95, -56, 1.9),
      { at: 0.47, kind: 'spark', on: 'hand_N' }, { at: 0.71, kind: 'spark', on: 'hand_F', size: 0.9 }, { at: 0.95, kind: 'spark', on: 'hand_N', size: 1.2 },
      { at: 1.13, kind: 'dust', on: 'foot_back', size: 1.5 }, { at: 1.13, kind: 'ring', on: 'ground', size: 0.8 },
      { at: 1.54, kind: 'flash', on: knife ? 'weapon_N' : 'hand_N', size: 1.3 }, { at: 1.54, kind: 'ring', on: 'hand_N', size: 1.7 }, { at: 1.54, kind: 'spark', on: 'hand_N', size: 1.9 },
      { at: 1.54, kind: 'slash', on: 'hand_N', size: 2.2, angle: -72, y: 0.4 }, { at: 1.55, kind: 'dust', on: 'hand_N', size: 2, x: 0.15 }, { at: 1.56, kind: 'dust', on: 'foot_back', size: 1.6 },
      { at: 1.62, kind: 'ring', on: 'hand_N', size: 2.2 },
      ...(knife ? [{ at: 2.16, kind: 'flash', on: 'grip', size: 0.8 }] as Burst[] : []),
    ],
  };
};

/** 後ろ足で立って天を仰ぎ、両手で大地を打つ。 */
const cast: Move = {
  seconds: 1.4, loop: false, hits: [0.67], needs: ARMS, stops: [[0.67, 0.1]],
  keys: [
    [0.12, { y: -0.18, lean: 8, arch: 18, head: -4, x: -0.06 }, 'out'], [0.12, { plant_N: 1, plant_F: 1 }, 'linear'], [0.2, { plant_N: 0, plant_F: 0 }, 'linear'],
    [0.34, { x: -0.06, y: 0.12, lean: -64, arch: -16, head: -26, tail: -44, tail_curl: -10, foot_front_x: 0.02, foot_back_x: 0.16, wind: 0.3 }, 'out'],
    [0.34, { ...near(128, 160, 168), ...arm('F', 140, 168, 174), over_N: 0 }, 'out'],
    [0.56, { y: 0.17, lean: -72, arch: -26, head: -34, ...near(156, 196, 204), ...arm('F', 164, 200, 206), eyes: 0, wind: 0.6 }, 'smooth'],
    [0.6, { eyes: 1, ghost: 0, mouth: 0, trail_N: 0, trail_F: 0 }, 'hold'], [0.62, { ghost: 1, mouth: 1, trail_N: 1, trail_F: 1 }, 'linear'],
    [0.67, { x: 0.12, y: -0.18, lean: 8, arch: 26, head: -6, tail: 56, tail_curl: 40, foot_front_x: 0.1, foot_back_x: 0.06, foot_back_a: -30, wind: 1 }, 'in'],
    [0.67, { ...near(44, 30, 30), ...arm('F', 52, 36, 34), plant_N: 1, plant_F: 1, hand_N_x: 0.3, hand_F_x: 0.26 }, 'in'],
    [0.76, { trail_N: 0, trail_F: 0, ghost: 0 }, 'linear'],
    [0.98, { x: 0.1, y: -0.2, lean: 9, arch: 28, head: -10, tail: 48, mouth: 1, wind: 0.8, foot_front_x: 0.1, foot_back_x: 0.06, hand_N_x: 0.3, hand_F_x: 0.26 }, 'out'],
    [1.04, { mouth: 0 }, 'hold'], [1.2, { hand_N_y: 0.05, hand_F_y: 0.04 }, 'smooth'],
  ],
  bursts: [
    { at: 0.36, kind: 'glint', on: 'hand_N', size: 0.9 }, { at: 0.5, kind: 'flash', on: 'hand_N', size: 0.6 },
    { at: 0.66, kind: 'flash', on: 'hand_N', size: 1.3 }, { at: 0.66, kind: 'ring', on: 'hand_N', size: 1.5 }, { at: 0.66, kind: 'spark', on: 'hand_N', size: 1.7 }, { at: 0.66, kind: 'spark', on: 'hand_F', size: 1.4 },
    { at: 0.68, kind: 'dust', on: 'hand_N', size: 1.8 }, { at: 0.76, kind: 'ring', on: 'hand_N', size: 2.2 },
  ],
};

/** 遠吠え。腰を落として胸を張り、喉を空へ伸ばす。 */
const sing = (body: Body): Move => {
  const m = under(body), T = 2.6;
  return {
    seconds: T, loop: true, hits: [], needs: ARMS, keys: [],
    also: (t, s) => {
      const swell = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / T);
      Object.assign(s, { x: -0.16, y: -0.3 + 0.014 * swell, lean: -50 - 5 * swell, arch: -14 - 8 * swell, head: -46 - 9 * swell, tail: 10 + 18 * swell, tail_curl: 26 + 14 * pulse(1, t, T, -0.2) });
      Object.assign(s, { hand_front_x: m.hand_front - 0.13, hand_back_x: m.hand_back - 0.2, foot_front_x: m.foot_front + 0.08, foot_back_x: m.foot_back - 0.12, eyes: 0, mouth: 1, wind: 0.32 + 0.3 * swell });
      s.head += 0.7 * pulse(13, t, T) * swell; // 声の震え
      s.roll = 0.012 * pulse(1, t, T);
    },
  };
};

const hurt: Move = {
  seconds: 0.6, loop: false, hits: [],
  keys: [
    [0.06, { x: -0.3, y: -0.02, lean: -30, arch: -20, head: -30, tail: -30, tail_curl: -40, wind: -0.9, eyes: 0, mouth: 1 }, 'snap'],
    [0.06, { foot_front_x: -0.08, foot_front_y: 0.1, foot_back_x: -0.06, hand_F_x: 0, hand_F_y: 0.1, plant_N: 0, ...near(70, 120, 150) }, 'snap'],
    // 爪で地面を掻いて踏みとどまる。
    [0.22, { x: -0.38, y: -0.18, lean: 4, arch: 24, head: -2, tail: 40, tail_curl: 30, wind: 0.1, foot_front_x: -0.28, foot_front_y: 0, foot_back_x: -0.24, hand_F_x: -0.24, hand_F_y: 0 }, 'out'],
    [0.22, { plant_N: 1, hand_N_x: -0.12, hand_N_y: 0, eyes: 1 }, 'smooth'],
    [0.36, { x: -0.36, y: -0.2, lean: 9, arch: 22, head: -14, mouth: 1, hand_F_x: -0.32, hand_N_x: -0.26, foot_front_x: -0.3, foot_back_x: -0.28 }, 'out'], [0.46, { mouth: 0 }, 'hold'],
    [0.48, { foot_front_y: 0.05, foot_back_y: 0.05, hand_N_y: 0.04, hand_F_y: 0.04 }, 'smooth'],
  ],
  bursts: [{ at: 0, kind: 'spark', on: 'torso', size: 1.2, angle: 60 }, { at: 0.16, kind: 'dust', on: 'hand_F', size: 0.9 }, { at: 0.2, kind: 'dust', on: 'foot_back', size: 1 }],
};

const stun: Move = {
  seconds: 1.6, loop: true, hits: [], keys: [],
  also: (t, s) => {
    const T = 1.6, shake = pulse(11, t, T);
    s.x = -0.02 + 0.06 * pulse(1, t, T);
    s.y = -0.17 + 0.025 * pulse(2, t, T, 0.1) + 0.005 * shake;
    s.roll = 0.05 * pulse(1, t, T, -0.1) + 0.006 * shake;
    s.lean = 10 + 4 * pulse(1, t, T, 0.2);
    s.arch = 16 + 4 * pulse(2, t, T);
    s.head = 16 + 13 * pulse(1, t, T, -0.2) + 3 * pulse(2, t, T);
    s.tail = -28 + 6 * pulse(1, t, T, -0.3);
    s.tail_curl = -10 + 10 * pulse(1, t, T, -0.45);
    s.eyes = 0;
    s.stars = 1;
  },
};

/** 仰向けに倒れた姿：立ち上がらせてから後ろへ 90 度回す。脚は伸ばし、片ひざだけ少し立てる。 */
const supine = (body: Body, x: number, limp = 1): Pose => {
  const { front } = body;
  const [fx, fy] = stretch(body, front.foot, lerp(0.72, 0.93, limp), lerp(0.24, 0.05, limp));
  const [bx, by] = stretch(body, front.foot === 'N' ? 'F' : 'N', lerp(0.66, 0.995, limp), lerp(0.14, 0, limp));
  return {
    lean: -80, arch: 4, head: -14, floor: 1, eyes: 0, plant_N: 0, plant_F: 0, tail: -34, tail_curl: 10,
    x, foot_front_x: x + fx, foot_front_y: fy, foot_front_a: 0, foot_back_x: x + bx, foot_back_y: by, foot_back_a: 0,
  };
};
const death = (body: Body): Move => ({
  seconds: 1.5, loop: false, stay: true, hits: [], needs: ARMS,
  keys: [
    [0, { floor: 0.001, air: 0, spin: 0, wind: 0 }], [0.05, { x: -0.1, lean: -34, arch: -24, head: -36, mouth: 1, eyes: 0, wind: -0.9, tail: -30, plant_N: 1, plant_F: 1 }, 'snap'],
    [0.12, { floor: 1, plant_N: 0, plant_F: 0, ...near(100, 130, 150), ...arm('F', 120, 150, 160) }, 'linear'],
    // 後ろ向きに宙を舞い、1 回転と少しで背中から落ちる。
    [0.34, { air: 0.62, x: -0.28, foot_front_x: -0.1, foot_back_x: 0.2, foot_front_y: 0.2, foot_back_y: 0.2 }, 'rise'], [0.34, { arch: 26, lean: -40 }, 'smooth'],
    [0.62, { air: 0 }, 'fall'], [0.62, { spin: 448, ...supine(body, -0.42, 0) }, 'linear'], [0.62, { ...near(70, 90, 96), ...arm('F', 100, 120, 126) }, 'smooth'],
    [0.63, { ghost: 1 }, 'linear'], [0.74, { ghost: 0 }, 'linear'],
    [0.76, { air: 0.17, spin: 458, x: -0.46, ...near(110, 130, 140) }, 'rise'], [0.9, { air: 0, spin: 450 }, 'fall'],
    [0.98, { air: 0.03 }, 'rise'], [1.05, { air: 0, mouth: 0 }, 'fall'],
    [1.02, { ...near(4, 10, 16), ...arm('F', 190, 200, 200), head: -8, wind: 0 }, 'fall'], [1.06, supine(body, -0.48), 'fall'],
    [1.12, { upper_N: 12 }, 'rise'], [1.2, { upper_N: -2, lower_N: 0, hand_N: 4 }, 'fall'], [1.35, { tail: -40, tail_curl: 0 }, 'smooth'],
  ],
  bursts: [{ at: 0, kind: 'flash', on: 'torso', size: 0.9 }, { at: 0.02, kind: 'spark', on: 'torso', size: 1.6, angle: 60 },
    { at: 0.62, kind: 'dust', on: 'middle', size: 2 }, { at: 0.62, kind: 'ring', on: 'middle', size: 1.1 }, { at: 0.9, kind: 'dust', on: 'middle', size: 1.2 }],
});

/** うつぶせ。folded は脚を体の下にたたむ深さで、0 なら後ろへ投げ出す。 */
const prone = (body: Body, x: number, folded: number): Pose => {
  const m = under(body);
  return {
    floor: 1, x, y: lerp(-0.56, -0.5, folded), lean: lerp(21, 6, folded), arch: -2, eyes: 0, foot_front_x: x + m.foot_front - lerp(0.88, 0.2, folded), foot_back_x: x + m.foot_back - lerp(0.72, 0.1, folded),
    foot_front_y: 0, foot_back_y: 0, foot_front_a: lerp(-74, -20, folded), foot_back_a: lerp(-74, -20, folded),
  };
};
/** 腕が一本ずつ崩れ、胸から沈む。尾が最後に落ちる。 */
const death1 = (body: Body): Move => ({
  seconds: 1.6, loop: false, stay: true, hits: [], needs: ARMS,
  keys: [
    [0, { floor: 0.001 }], [0.08, { x: -0.1, y: -0.02, lean: -12, arch: 26, head: 14, mouth: 1, eyes: 0, wind: -0.4 }, 'snap'],
    [0.3, { x: -0.04, y: -0.14, head: -10, arch: 14, lean: 4, eyes: 1, wind: 0 }, 'smooth'],
    // 手前の腕が折れる。
    [0.36, { plant_N: 1 }, 'linear'], [0.5, { plant_N: 0, ...near(-20, 74, 88), y: -0.2, lean: 12, roll: -0.05, head: 6, arch: 10 }, 'fall'],
    [0.7, { y: -0.17, lean: 8, head: -6, x: 0.02, plant_F: 1, mouth: 0 }, 'smooth'], [0.72, { eyes: 1, foot_front_x: 0, foot_back_x: 0, foot_front_a: 0, foot_back_a: 0 }, 'hold'],
    // 奥の腕も崩れて、胸から落ちる。
    [0.92, { ...prone(body, 0.12, 0.5), plant_F: 0, ...arm('F', 74, 86, 92), ...near(-50, -76, -84), lean: 16, head: 20 }, 'fall'], [0.92, { air: 0 }, 'linear'],
    [1.0, { air: 0.05, lean: 12 }, 'rise'], [1.08, { air: 0 }, 'fall'],
    [1.24, { ...prone(body, 0.14, 0), head: 8, roll: 0, ...arm('F', 80, 90, 92), ...near(-66, -84, -88) }, 'smooth'],
    [0.92, { tail: 40, tail_curl: 30 }, 'smooth'], [1.15, { tail: 30, tail_curl: 40 }, 'smooth'], [1.48, { tail: -26, tail_curl: -12 }, 'fall'],
  ],
  bursts: [{ at: 0, kind: 'spark', on: 'torso', size: 1.2, angle: 60 }, { at: 0.92, kind: 'dust', on: 'middle', size: 1.8, x: 0.2 }, { at: 1.46, kind: 'dust', on: 'hips', size: 0.6, x: -0.5 }],
});

/** もう一度立とうとして頭を上げ、力尽きて横ざまに転がる。 */
const death2 = (body: Body): Move => ({
  seconds: 1.8, loop: false, stay: true, hits: [], needs: ARMS,
  keys: [
    [0, { floor: 0.001, spin: 0 }], [0.07, { x: -0.14, lean: -20, arch: -14, head: -26, eyes: 0, mouth: 1, wind: -0.6 }, 'snap'],
    [0.32, { x: -0.1, y: -0.34, lean: 14, arch: 20, head: 18, tail: -20, mouth: 0, wind: 0 }, 'fall'], [0.34, { eyes: 0 }, 'hold'],
    // 震えながら、最後にもう一度。
    [0.5, { y: -0.34, lean: 14 }, 'linear'], [0.52, { eyes: 1 }, 'hold'],
    [0.86, { x: -0.06, y: -0.12, lean: -16, arch: -8, head: -34, mouth: 1, tail: 24, tail_curl: 20 }, 'smooth'],
    [0.98, { y: -0.11, lean: -18, head: -36, floor: 0.001, plant_N: 1, plant_F: 1, foot_front_x: 0, foot_back_x: 0, foot_front_y: 0, foot_back_y: 0 }, 'linear'], [1, { eyes: 0 }, 'hold'],
    [1.12, { plant_N: 0, plant_F: 0, ...near(60, 80, 90), ...arm('F', 90, 100, 110), floor: 1, spin: 10 }, 'linear'],
    [1.4, { ...supine(body, -0.24, 0.3), spin: 84, mouth: 0, lean: -72, arch: 24, ...near(30, 50, 60), ...arm('F', 90, 120, 130) }, 'fall'],
    [1.48, { air: 0.05, spin: 94 }, 'rise'], [1.56, { air: 0, spin: 89 }, 'fall'],
    [1.62, { ...near(-6, 24, 30), ...arm('F', 150, 188, 196), head: -2 }, 'fall'], [1.68, { ...supine(body, -0.26, 0.75), lean: -76, arch: 12, head: -2 }, 'fall'],
  ],
  also: (t, s) => { const effort = bump(0.44, 1.04, t); s.y += 0.007 * effort * Math.cos(2 * Math.PI * 15 * t); s.roll += 0.02 * effort * Math.sin(t * 21); },
  bursts: [{ at: 0, kind: 'spark', on: 'torso', size: 1.2, angle: 60 }, { at: 0.32, kind: 'dust', on: 'middle', size: 1 }, { at: 1.4, kind: 'dust', on: 'middle', size: 1.8 }],
});

/** 伏せて、前腕にあごを乗せる。 */
const zzz = (body: Body): Move => {
  const lying = prone(body, 0, 1), T = 3.2;
  return {
    seconds: T, loop: true, hits: [], needs: ARMS, keys: [[0, lying]],
    also: (t, s) => {
      const breath = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / T);
      Object.assign(s, { lean: 24 - 1.6 * breath, arch: 4 + 7 * breath, head: 12 - 2 * breath, plant_front: 0, plant_back: 0, zzz: 1, wind: 0 });
      Object.assign(s, near(30, 88, 92), arm('F', 48, 90, 92), { tail: -30, tail_curl: 4 + 6 * pulse(1, t, T, -0.2) });
    },
  };
};

/** 背を丸めて小さくなる。尾も寄せて丸める。 */
const zzzzz = (body: Body): Move => {
  const lying = prone(body, 0, 1), T = 4;
  return {
    seconds: T, loop: true, hits: [], needs: ARMS, keys: [[0, lying]],
    also: (t, s) => {
      const breath = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / T);
      Object.assign(s, { lean: 14, arch: 44 + 8 * breath, head: 44 - 3 * breath, plant_front: 0, plant_back: 0, zzz: 1 });
      Object.assign(s, near(-24, 84, 92), arm('F', 0, 88, 92), { tail: -34, tail_curl: 74 - 8 * breath });
    },
  };
};

export const BEAST: Record<string, Move | ((body: Body) => Move)> = {
  idle, walk, run,
  attack1: (body) => (armed(body) ? quickdraw : pounce),
  attack2: (body) => twinfang(armed(body)),
  superattack: (body) => finisher(armed(body)),
  cast, sing, hurt, stun, death, death1, death2, zzz, zzzzz,
};
