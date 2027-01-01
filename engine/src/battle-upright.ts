/**
 * 二本足で戦う人の動作。刃物はいつも手前の手（N）にあり、手は地面に着かない。
 *
 * 手足の角度は絶対角なので、絵の中でどう構えていても同じ動きになる。素手なら同じ軌道で殴る。
 */
import type { Body } from './battle.ts';
import { arm, ARMS, pulse, bump, near, pace, stretch, under, whirl, type Burst, type Key, type Move, type Pose } from './battle-motion.ts';
import { lerp } from './math.ts';

/** 半身で腰を落とし、刃を前へ向ける。 */
export const UPRIGHT_READY: Pose = {
  y: -0.07, lean: 7, arch: 4, head: 0, tail: 4, draw: 1,
  ...near(-34, 44, 56, 84), ...arm('F', 34, 98, 104),
};
const far = (upper: number, lower: number, hand: number): Pose => arm('F', upper, lower, hand);
/** 両足を、腰の真下から見た位置に置く。 */
const feet = (body: Body, front: number, back: number, more: Pose = {}): Pose => {
  const m = under(body);
  return { foot_front_x: m.foot_front + front, foot_back_x: m.foot_back + back, ...more };
};

const idle: Move = {
  seconds: 3.2, loop: true, hits: [], keys: [],
  also: (t, s) => {
    const T = 3.2, breath = pulse(2, t, T);
    s.y += 0.012 * breath - 0.006;
    s.x += 0.014 * pulse(1, t, T);
    s.arch += 2.4 * breath;
    s.lean += 1.2 * pulse(2, t, T, 0.1);
    s.head += 1.5 * pulse(2, t, T, 0.2);
    s.d_upper_N = 3 * pulse(2, t, T, 0.12);
    s.d_lower_N = 5 * pulse(2, t, T, 0.05);
    // 刃先は止まらず、小さな円を描き続ける。
    s.d_weapon_N = 9 * pulse(1, t, T, 0.1) + 4 * pulse(2, t, T);
    s.d_upper_F = 3 * pulse(2, t, T, -0.05);
    s.d_lower_F = -5 * pulse(2, t, T, -0.12);
    s.tail += 9 * pulse(1, t, T);
    s.tail_curl += 14 * pulse(1, t, T, -0.2);
    s.wind = 0.14;
    s.eyes = t > 2.3 && t < 2.4 ? 0 : 1;
  },
};

const walk = (body: Body): Move => {
  const m = under(body), T = 0.9;
  return {
    seconds: T, loop: true, hits: [], keys: [],
    also: (t, s) => {
      const p = t / T, o = { stride: 0.34, lift: 0.13, duty: 0.6, bend: 40 }, swing = pulse(1, t, T, 0.25);
      pace(s, 'foot_front', p, { ...o, mid: m.foot_front });
      pace(s, 'foot_back', p - 0.5, { ...o, mid: m.foot_back });
      s.y = -0.045 + 0.022 * pulse(2, t, T, 0.05);
      s.lean = 8 + 1.5 * pulse(2, t, T, 0.3);
      s.arch = -2;
      s.head = 1.5 * pulse(2, t, T, 0.2);
      const mine = (body.front.foot === 'N' ? -1 : 1) * swing;
      Object.assign(s, near(-14 + 24 * mine, 16 + 30 * mine, 24 + 30 * mine), far(4 - 28 * mine, 34 - 34 * mine, 40 - 34 * mine));
      s.weapon_N = 66 + 22 * mine;
      s.tail_curl = 14 * pulse(1, t, T, -0.2);
      s.wind = 0.28;
    },
  };
};

/** 前のめりの全力疾走。刃は後ろへ流し、奥の腕だけを振る。 */
const run = (body: Body): Move => {
  const m = under(body), T = 16 / 30;
  return {
    seconds: T, loop: true, hits: [], keys: [],
    also: (t, s) => {
      const p = t / T, o = { stride: 0.52, lift: 0.46, duty: 0.34, bend: 84 }, swing = pulse(1, t, T, 0.29);
      pace(s, 'foot_front', p, { ...o, mid: m.foot_front - 0.06 });
      pace(s, 'foot_back', p - 0.5, { ...o, mid: m.foot_back - 0.06 });
      // 蹴った後の一瞬は、どちらの足も地面にない。
      s.y = 0.03 + 0.085 * pulse(2, t, T, -0.44);
      s.x = 0.05;
      s.lean = 30 + 3 * pulse(2, t, T, 0.1);
      s.arch = 6 + 5 * pulse(2, t, T, 0.3);
      s.head = 5;
      const mine = (body.front.foot === 'N' ? -1 : 1) * swing;
      Object.assign(s, near(-62 + 12 * mine, -44 + 16 * mine, -40 + 14 * mine), far(10 - 62 * mine, 92 - 50 * mine, 98 - 50 * mine));
      s.weapon_N = -78 + 12 * mine;
      s.tail = -8;
      s.wind = 1.1 + 0.15 * pulse(2, t, T);
    },
    bursts: [{ at: 0.02, kind: 'dust', on: 'ground', size: 0.7, x: -0.1 }, { at: 0.02 + T / 2, kind: 'dust', on: 'ground', size: 0.7, x: -0.1 }],
  };
};

/** 後ろ足に乗って、刃を背の側へ引き絞る。すべての攻撃の頭。 */
const coil = (at: number, hold: number, deep = 1): Key[] => [
  [at, { x: -0.16 * deep, y: -0.2 * deep, lean: 16 * deep, arch: 18 * deep, head: -8, ...near(-76, -30, -20, 214), ...far(66, 92, 96) }, 'out'],
  [hold, { x: -0.2 * deep, y: -0.24 * deep, lean: 20 * deep, arch: 22 * deep, upper_N: -86, lower_N: -42, weapon_N: 206 }, 'linear'],
];

/** 跳び込みざま、回りながら真上から斬り下ろす。 */
const attack1 = (body: Body): Move => ({
  seconds: 1, loop: false, hits: [0.42], needs: ARMS, stops: [[0.42, 0.1]],
  keys: [
    ...coil(0.13, 0.21),
    [0.21, { foot_front_x: 0, foot_back_x: 0, foot_front_y: 0, foot_back_y: 0, foot_back_a: 0, ghost: 0, wind: 0.1 }, 'linear'], [0.25, { ghost: 1, wind: 1 }, 'linear'],
    [0.33, { x: 0.26, y: 0.42, lean: 6, arch: -10, ...feet(body, 0.42, 0.02, { foot_front_y: 0.62, foot_back_y: 0.44, foot_front_a: -10, foot_back_a: -60 }) }, 'rise'],
    ...whirl(0.24, 0),
    [0.3, { ...near(100, 140, 150, 190), ...far(20, 90, 100) }, 'smooth'], [0.365, { ...near(186, 220, 230, 262), trail_N: 0 }, 'smooth'], [0.375, { trail_N: 1 }, 'linear'],
    [0.42, { x: 0.52, y: -0.24, lean: 30, arch: 20, head: 4, ...feet(body, 0.92, 0.12, { foot_front_y: 0, foot_back_y: 0, foot_front_a: 0, foot_back_a: -36 }) }, 'fall'],
    [0.42, { ...near(66, 58, 54, 56), ...far(-40, 10, 20), over_N: 1 }, 'in'],
    [0.55, { ...near(-6, 10, 10, -24), ...far(-70, -30, -20) }, 'out'], [0.6, { trail_N: 1, ghost: 0.6 }, 'linear'], [0.66, { trail_N: 0, ghost: 0 }, 'linear'],
    [0.64, { x: 0.6, y: -0.3, lean: 34, arch: 26, head: -14, wind: 0.4 }, 'out'], [0.76, { x: 0.58, y: -0.29, lean: 33, upper_N: -12, weapon_N: -30, over_N: 1 }, 'linear'],
    [0.8, { ...feet(body, 0.92, 0.12, { foot_back_a: -36 }), over_N: 0 }, 'linear'],
    [0.86, { x: 0.36, foot_front_y: 0.1, ...near(-40, 30, 50, 130) }, 'smooth'],
  ],
  bursts: [
    { at: 0.22, kind: 'dust', on: 'foot_back', size: 1.2 }, { at: 0.42, kind: 'spark', on: 'weapon_N', size: 1.2 }, { at: 0.42, kind: 'slash', on: 'weapon_N', size: 1.8, angle: -58, x: -0.05, y: 0.15 },
    { at: 0.43, kind: 'dust', on: 'foot_front', size: 1.4 }, { at: 0.43, kind: 'ring', on: 'foot_front', size: 0.8 },
  ],
});

/** 地を這う突きから、伸び上がる斬り上げ。 */
const attack2 = (body: Body): Move => ({
  seconds: 1, loop: false, hits: [0.3, 0.42], needs: ARMS, stops: [[0.42, 0.1]],
  keys: [
    [0.12, { x: -0.18, y: -0.26, lean: 24, arch: 16, head: -8, ...near(-80, -8, 40, 90), ...far(70, 88, 92) }, 'out'], [0.2, { x: -0.22, y: -0.28, upper_N: -86, lower_N: -14 }, 'linear'],
    [0.2, { foot_front_x: 0, foot_back_x: 0, foot_front_y: 0, foot_front_a: 0, ghost: 0, wind: 0.1 }, 'linear'], [0.24, { ghost: 1, wind: 1, trail_N: 0.4 }, 'linear'],
    // 突き：腕と刃が一直線になる。
    [0.3, { x: 0.38, y: -0.36, lean: 44, arch: -4, head: -4, ...near(86, 90, 90, 90), ...far(-70, -50, -40), over_N: 1, ...feet(body, 0.86, -0.12, { foot_front_a: 0, foot_back_a: -44 }) }, 'in'],
    [0.35, { ...near(30, 44, 40, 30), x: 0.42, trail_N: 1 }, 'out'],
    [0.42, { x: 0.52, y: 0.1, lean: -4, arch: -18, head: -8, ...near(120, 132, 136, 140), ...far(-30, 20, 30), ...feet(body, 0.7, 0.3, { foot_front_y: 0.16, foot_back_y: 0, foot_front_a: -20, foot_back_a: -58 }) }, 'in'],
    [0.56, { x: 0.58, y: 0.16, lean: -12, arch: -24, ...near(178, 206, 214, 236), ...feet(body, 0.72, 0.34, { foot_front_y: 0.24, foot_back_y: 0.06, foot_back_a: -66 }) }, 'out'],
    [0.62, { trail_N: 0, ghost: 0 }, 'linear'],
    [0.72, { x: 0.52, y: -0.2, lean: 14, arch: 14, head: -4, wind: 0.2, ...feet(body, 0.78, 0.18, { foot_front_y: 0, foot_back_y: 0, foot_front_a: 0, foot_back_a: -20 }) }, 'fall'],
    [0.74, { ...near(70, 120, 126, 40), over_N: 1 }, 'out'], [0.8, { ...near(40, 70, 70, 20), over_N: 0, x: 0.5 }, 'out'],
    [0.88, { x: 0.24, foot_front_y: 0.1 }, 'smooth'],
  ],
  bursts: [
    { at: 0.21, kind: 'dust', on: 'foot_back', size: 1.3 }, { at: 0.3, kind: 'spark', on: 'weapon_N', size: 0.9, angle: -80 }, { at: 0.3, kind: 'slash', on: 'weapon_N', size: 1.6, angle: 0, x: -0.2 },
    { at: 0.42, kind: 'slash', on: 'weapon_N', size: 1.8, angle: 58, y: -0.2 }, { at: 0.42, kind: 'spark', on: 'weapon_N', size: 1.2, angle: 10 }, { at: 0.72, kind: 'dust', on: 'foot_front' },
  ],
});

/** 必殺：気を溜め、踏み込んで乱れ斬り、跳び上がって一回転、渾身の一撃、そして決めの姿。 */
const superattack = (body: Body): Move => {
  const step = (at: number, x: number, y: number, lean: number, wind: Pose, to: Pose, more: Pose = {}): Key[] => [
    [at - 0.055, wind, 'out'], [at, { ...to, x, y, lean, ...feet(body, x + 0.34, x - 0.32, { foot_front_y: Math.max(0, y), foot_back_y: Math.max(0, y * 0.7), foot_back_a: -40 }), ...more }, 'in'],
  ];
  const slash = (at: number, angle: number, size = 1.9): Burst => ({ at, kind: 'slash', on: 'torso', size, angle, x: 0.4, y: -0.1 });
  return {
    seconds: 2.4, loop: false, hits: [0.47, 0.59, 0.71, 0.83, 0.95, 1.54], needs: ARMS, stops: [[1.54, 0.16]],
    keys: [
      ...coil(0.18, 0.36, 1.15), [0.36, { wind: 0.8 }, 'in'],
      [0.36, { ghost: 0, fade: 1, foot_front_x: 0, foot_back_x: 0, foot_front_y: 0, foot_back_y: 0, foot_back_a: 0, trail_N: 0 }, 'linear'],
      [0.38, { ghost: 1.4, fade: 0.25 }, 'linear'], [0.43, { fade: 0.25, x: 0.36 }, 'linear'], [0.45, { fade: 1, wind: 1, trail_N: 1 }, 'linear'],
      ...step(0.47, 0.4, -0.18, 26, near(-80, -50, -40, -60), { ...near(96, 108, 110, 116), ...far(-50, 0, 10), over_N: 1, arch: -6, head: 0 }),
      ...step(0.59, 0.32, -0.06, 8, near(170, 196, 204, 224), { ...near(24, 32, 34, 24), ...far(60, 110, 116), arch: 16 }),
      ...step(0.71, 0.5, 0.05, -6, near(-50, -20, -10, -30), { ...near(138, 150, 154, 160), ...far(-60, -20, -10), arch: -18, head: -8 }),
      ...whirl(0.725, 0),
      ...step(0.83, 0.38, -0.14, 20, near(150, 170, 180, 200), { ...near(82, 88, 90, 90), ...far(-70, -30, -20), arch: 4, head: 0 }),
      ...step(0.95, 0.52, -0.2, 30, near(180, 210, 220, 240), { ...near(20, 26, 26, 10), ...far(40, 90, 100), arch: 22 }),
      [1, { trail_N: 0.4 }, 'linear'],
      [1.1, { x: 0.3, y: -0.32, lean: 30, arch: 28, ghost: 0.6, wind: 0.3, trail_N: 0, ...near(-70, -40, -30, -60), ...far(-40, 0, 10), ...feet(body, 0.5, 0.06, { foot_front_y: 0, foot_back_y: 0, foot_back_a: -20 }) }, 'out'],
      [1.14, { spin: 0, ghost: 0.8 }, 'linear'],
      [1.34, { x: 0.42, y: 0.9, lean: 14, arch: 40, head: 10, ...feet(body, 0.74, 0.5, { foot_front_y: 1.3, foot_back_y: 1.16, foot_front_a: -20, foot_back_a: -60 }), wind: 0.8 }, 'rise'],
      [1.34, { ...near(190, 214, 222, 250), ...far(180, 206, 214), ghost: 1.2, trail_N: 0.4 }, 'smooth'], [1.47, { spin: -360 }, 'smooth'], [1.47, { trail_N: 1, upper_N: 192, lower_N: 220, weapon_N: 256 }, 'linear'],
      [1.54, { x: 0.52, y: -0.36, lean: 40, arch: 26, head: 8, ...feet(body, 0.98, 0.1, { foot_front_y: 0, foot_back_y: 0, foot_front_a: 0, foot_back_a: -50 }) }, 'fall'],
      [1.54, { ...near(58, 50, 46, 44), ...far(-60, -30, -20) }, 'in'], [1.7, { trail_N: 0, ghost: 0, wind: 0.6 }, 'linear'],
      [1.82, { x: 0.52, y: -0.37, lean: 41, arch: 28, upper_N: 56, lower_N: 48, weapon_N: 42, ...feet(body, 0.98, 0.1, { foot_back_a: -50 }) }, 'linear'],
      // 決め：立ち上がって刃を払い、横に構えて止まる。
      [1.96, { x: 0.36, y: -0.02, lean: -6, arch: -8, head: -4, ...near(118, 140, 146, 176), ...far(-30, 10, 20), ...feet(body, 0.52, 0.08, { foot_front_y: 0, foot_back_y: 0, foot_back_a: 0 }), trail_N: 0.5 }, 'over'],
      [2.04, { ...near(-26, -10, -6, -34), trail_N: 0.7, over_N: 1 }, 'snap'], [2.1, { trail_N: 0 }, 'linear'],
      [2.24, { x: 0.34, y: -0.02, lean: -6, wind: 0.5, over_N: 0, ...near(-26, -10, -6, -34), ...feet(body, 0.5, 0.08) }, 'linear'],
    ],
    also: (t, s) => { if (t > 0.1 && t < 0.37) s.x += 0.006 * Math.cos(2 * Math.PI * 15 * t); },
    bursts: [
      { at: 0.16, kind: 'glint', on: 'weapon_N', size: 0.9 }, { at: 0.26, kind: 'flash', on: 'weapon_N', size: 0.7 }, { at: 0.2, kind: 'ring', on: 'ground', size: 0.9 }, { at: 0.37, kind: 'dust', on: 'foot_back', size: 1.5 },
      slash(0.47, 14), slash(0.59, -48), slash(0.71, 60), slash(0.83, -4, 2.1), slash(0.95, -56, 2), slash(0.95, 40, 2),
      { at: 0.47, kind: 'spark', on: 'weapon_N' }, { at: 0.71, kind: 'spark', on: 'weapon_N' }, { at: 0.95, kind: 'spark', on: 'weapon_N', size: 1.2 },
      { at: 1.14, kind: 'dust', on: 'foot_back', size: 1.5 }, { at: 1.14, kind: 'ring', on: 'ground', size: 0.8, x: 0.3 },
      { at: 1.54, kind: 'flash', on: 'weapon_N', size: 1.3 }, { at: 1.54, kind: 'ring', on: 'weapon_N', size: 1.7 }, { at: 1.54, kind: 'spark', on: 'weapon_N', size: 1.9 }, { at: 1.54, kind: 'slash', on: 'weapon_N', size: 2.2, angle: -74, y: 0.4 },
      { at: 1.55, kind: 'dust', on: 'weapon_N', size: 2 }, { at: 1.56, kind: 'dust', on: 'foot_front', size: 1.5 }, { at: 1.62, kind: 'ring', on: 'weapon_N', size: 2.2 }, { at: 2.03, kind: 'glint', on: 'weapon_N', size: 1 },
    ],
  };
};

/** 胸の前に集めて、奥の手で押し出す。 */
const cast = (body: Body): Move => ({
  seconds: 1.4, loop: false, hits: [0.67], needs: ARMS, stops: [[0.67, 0.08]],
  keys: [
    [0.2, { x: -0.06, y: -0.14, lean: 0, arch: -6, head: -4, ...far(30, 130, 150), ...near(-50, 10, 20, 60), wind: 0.2 }, 'out'],
    [0.54, { x: -0.16, y: -0.2, lean: -8, arch: 14, head: 6, eyes: 1, ...far(-24, 118, 140), ...near(-66, -10, 0, 40), wind: 0.8, foot_front_x: 0, foot_back_x: 0, foot_back_a: 0 }, 'smooth'],
    [0.6, { eyes: 0 }, 'hold'], [0.64, { eyes: 1, mouth: 0 }, 'hold'], [0.66, { mouth: 1 }, 'hold'],
    [0.67, { x: 0.22, y: -0.22, lean: 22, arch: -6, head: -2, ...far(88, 90, 128), ...near(-80, -60, -50, -70), wind: 1.2, ...feet(body, 0.62, -0.28, { foot_back_a: -26 }) }, 'in'],
    [0.94, { x: 0.18, y: -0.21, lean: 18, upper_F: 86, lower_F: 90, hand_F: 130, wind: 0.8, ...feet(body, 0.62, -0.28, { foot_back_a: -26 }) }, 'out'], [1, { mouth: 0 }, 'hold'],
    [1.2, { foot_front_y: 0.06 }, 'smooth'],
  ],
  also: (t, s) => { if (t > 0.24 && t < 0.62) s.d_hand_F = 5 * Math.cos(2 * Math.PI * 15 * t); },
  bursts: [
    { at: 0.24, kind: 'glint', on: 'hand_F', size: 0.8 }, { at: 0.36, kind: 'glint', on: 'hand_F', size: 1.1, angle: 30 }, { at: 0.48, kind: 'flash', on: 'hand_F', size: 0.7 },
    { at: 0.66, kind: 'flash', on: 'hand_F', size: 1.5 }, { at: 0.66, kind: 'spark', on: 'hand_F', size: 1.8, angle: -80 }, { at: 0.67, kind: 'ring', on: 'ground', size: 1.4, x: 0.2 }, { at: 0.68, kind: 'dust', on: 'foot_back', size: 1.2 },
  ],
});

/** 詠唱。両手を掲げ、目を閉じて唱える。 */
const sing = (body: Body): Move => {
  const T = 2.6, stand = feet(body, 0.12, -0.12);
  return {
    seconds: T, loop: true, hits: [], needs: ARMS, keys: [[0, stand]],
    also: (t, s) => {
      const swell = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / T);
      Object.assign(s, { x: 0, y: -0.02 + 0.02 * swell, lean: -7 - 3 * swell, arch: -8 - 5 * swell, head: -16 - 6 * swell, eyes: 0, wind: 0.45 + 0.25 * swell });
      Object.assign(s, near(96 + 12 * swell, 142 + 10 * swell, 150, 186 + 5 * pulse(2, t, T)), far(108 + 14 * swell, 150 + 10 * swell, 158 + 6 * swell));
      s.mouth = Math.sin(2 * Math.PI * 5 * t / T) > -0.2 ? 1 : 0;
      s.tail = 6 + 6 * pulse(1, t, T);
    },
    bursts: [{ at: 0.3, kind: 'glint', on: 'hand_F', size: 0.8 }, { at: 0.95, kind: 'glint', on: 'weapon_N', size: 0.8 }, { at: 1.6, kind: 'glint', on: 'hand_F', size: 0.9, angle: 40 }, { at: 2.2, kind: 'glint', on: 'weapon_N', size: 0.7, angle: 40 }],
  };
};

const hurt: Move = {
  seconds: 0.6, loop: false, hits: [], needs: ARMS, stops: [[0.04, 0.05]],
  keys: [
    [0, { eyes: 0, mouth: 1, wind: 0 }, 'hold'],
    [0.045, { x: -0.18, y: -0.05, lean: -22, arch: -20, head: -20, ...near(-10, 60, 80, 40), ...far(96, 130, 150), foot_front_a: 12, foot_front_y: 0.03, wind: -0.8 }, 'snap'],
    [0.2, { x: -0.3, y: -0.16, lean: -6, arch: 12, head: 8, foot_back_x: -0.14, foot_front_x: -0.12, foot_front_y: 0, foot_front_a: 0, wind: 0.2 }, 'out'],
    [0.24, { mouth: 0, eyes: 1 }, 'hold'], [0.32, { x: -0.27, y: -0.17, lean: 12, arch: 18, head: 0, ...near(-50, 24, 40, 80), ...far(40, 96, 104) }, 'smooth'],
    [0.46, { foot_front_y: 0.05, foot_front_x: -0.08 }, 'smooth'],
  ],
  bursts: [{ at: 0, kind: 'flash', on: 'torso', size: 0.8 }, { at: 0.01, kind: 'spark', on: 'torso', size: 1.3, angle: 60 }, { at: 0.12, kind: 'dust', on: 'foot_back', size: 0.8 }],
};

const stun: Move = {
  seconds: 1.6, loop: true, hits: [], needs: ARMS, keys: [],
  also: (t, s) => {
    const T = 1.6, sway = pulse(1, t, T), late = pulse(1, t, T, -0.14);
    Object.assign(s, { x: 0.05 * sway, y: -0.12 + 0.02 * pulse(2, t, T), lean: 14 + 9 * sway, arch: 20 - 4 * late, head: 22 - 10 * late, eyes: 0, stars: 1, tail: -30 + 5 * late, wind: 0 });
    Object.assign(s, near(6 + 10 * late, 12 + 16 * late, 12 + 18 * late, 26 + 12 * late), far(12 + 12 * late, 20 + 18 * late, 20 + 20 * late));
  },
};

/** 仰向け。立った姿を後ろへ 90 度倒し、脚を伸ばす。 */
const supine = (body: Body, x: number, limp = 1): Pose => {
  const { front } = body, back = front.foot === 'N' ? 'F' : 'N';
  const [fx, fy] = stretch(body, front.foot, lerp(0.8, 0.94, limp), lerp(0.3, 0.12, limp), -20), [bx, by] = stretch(body, back, lerp(0.8, 0.995, limp), lerp(0.16, 0, limp), -30);
  return { x, lean: lerp(6, -2, limp), arch: 2, head: -10, floor: 1, eyes: 0, tail: -30, foot_front_x: x + fx, foot_front_y: fy, foot_front_a: -20, foot_back_x: x + bx, foot_back_y: by, foot_back_a: -30 };
};
const death = (body: Body): Move => ({
  seconds: 1.5, loop: false, stay: true, hits: [], needs: ARMS,
  keys: [
    [0, { floor: 0.001, air: 0, spin: 0, wind: 0 }], [0.05, { x: -0.1, lean: -26, arch: -24, head: -28, mouth: 1, eyes: 0, wind: -0.8, ...near(20, 80, 100, 60), ...far(100, 140, 160) }, 'snap'],
    [0.12, { floor: 1 }, 'linear'],
    [0.34, { air: 0.42, x: -0.26 }, 'rise'], [0.34, { arch: 20, lean: 10, ...near(110, 120, 130, 110), ...far(120, 130, 140) }, 'smooth'],
    [0.6, { air: 0 }, 'fall'], [0.6, { spin: 84, ...supine(body, -0.4, 0) }, 'smooth'],
    [0.72, { air: 0.13, spin: 97 }, 'rise'], [0.84, { air: 0, spin: 90 }, 'fall'], [0.9, { air: 0.025 }, 'rise'], [0.96, { air: 0, mouth: 0 }, 'fall'],
    [0.98, { ...near(-10, 4, 8, 0), ...far(170, 178, 180), ...supine(body, -0.44), wind: 0 }, 'fall'], [1.06, { upper_N: 8 }, 'rise'], [1.16, { upper_N: -4, lower_N: 0, hand_N: 0 }, 'fall'],
  ],
  bursts: [{ at: 0, kind: 'flash', on: 'torso', size: 0.9 }, { at: 0.02, kind: 'spark', on: 'torso', size: 1.6, angle: 60 }, { at: 0.6, kind: 'dust', on: 'middle', size: 2 }, { at: 0.6, kind: 'ring', on: 'middle', size: 1.1 }, { at: 0.84, kind: 'dust', on: 'middle', size: 1.2 }],
});

/** 両ひざをつく。つま先は立てたまま。 */
const kneel = (body: Body, x: number, low = 0): Pose => ({ floor: 1, x, y: lerp(-0.44, -0.62, low), ...feet(body, x - 0.34 - 0.06 * low, x - 0.4 - 0.06 * low, { foot_front_y: 0, foot_back_y: 0, foot_front_a: -78, foot_back_a: -78 }) });
/** ひざから崩れ、前へ倒れ伏す。 */
const death1 = (body: Body): Move => ({
  seconds: 1.6, loop: false, stay: true, hits: [], needs: ARMS,
  keys: [
    [0, { floor: 0.001, air: 0, spin: 0 }], [0.07, { x: -0.08, lean: 26, arch: 30, head: 20, eyes: 0, mouth: 1, ...near(20, 90, 100, 80), ...far(30, 110, 120) }, 'snap'],
    [0.32, { x: -0.04, y: -0.14, lean: 12, arch: 20, head: 6 }, 'smooth'], [0.34, { eyes: 1 }, 'hold'],
    [0.54, { ...kneel(body, 0), lean: 10, arch: 10, head: 14, ...near(0, 10, 14, 30), ...far(8, 20, 24) }, 'fall'], [0.6, { lean: 16, arch: 18, head: 30, eyes: 1 }, 'out'], [0.8, { lean: 6, arch: 6, head: -6 }, 'smooth'], [0.82, { eyes: 0, mouth: 0 }, 'hold'],
    [0.86, { spin: 0, lean: 10, ...kneel(body, 0) }, 'linear'],
    // 倒れる木のように、ひざを支点に前へ。
    [1.16, { spin: -84, lean: 6, arch: -4, head: 4, x: 0.24, ...lying(body, 0.24), ...near(20, 30, 40, 20), ...far(150, 170, 174) }, 'fall'],
    [1.23, { air: 0.05 }, 'rise'], [1.31, { air: 0, spin: -88 }, 'fall'], [1.36, near(-4, 4, 6, 4), 'fall'], [1.45, { tail: -78, tail_curl: 0 }, 'fall'],
  ],
  bursts: [{ at: 0, kind: 'spark', on: 'torso', size: 1.2, angle: 60 }, { at: 0.54, kind: 'dust', on: 'ground', size: 1.2 }, { at: 1.16, kind: 'dust', on: 'middle', size: 1.8 }],
});
/** うつぶせの脚。体の延長へまっすぐ伸ばし、つま先は後ろを向く。 */
function lying(body: Body, x: number): Pose {
  const { front } = body, [fx, fy] = stretch(body, front.foot, 0.997, -0.04, -60), [bx, by] = stretch(body, front.foot === 'N' ? 'F' : 'N', 0.997, -0.1, -66);
  return { y: 0, foot_front_x: x + fx, foot_front_y: fy, foot_front_a: -60, foot_back_x: x + bx, foot_back_y: by, foot_back_a: -66 };
}

/** 斬られた勢いで回り、横ざまに崩れる。 */
const death2 = (body: Body): Move => ({
  seconds: 1.8, loop: false, stay: true, hits: [], needs: ARMS,
  keys: [
    [0, { floor: 0.001, air: 0, spin: 0 }], [0.06, { x: -0.1, lean: -18, arch: -20, head: -20, eyes: 0, mouth: 1, ...near(60, 90, 100, 110), ...far(100, 130, 150), wind: -0.6 }, 'snap'],
    [0.1, { turn: 0 }, 'linear'], [0.62, { turn: 360 }, 'out'], [0.34, { y: 0.02, ...near(80, 90, 90, 100), ...far(84, 90, 90), ...feet(body, 0.1, -0.1) }, 'smooth'],
    [0.7, { x: -0.16, y: -0.12, lean: 14, arch: 20, head: 20, ...near(10, 20, 20, 30), ...far(20, 30, 30), wind: 0, ...feet(body, 0.12, -0.2) }, 'smooth'], [0.9, { lean: -8, arch: -4, head: -16, y: -0.1, mouth: 0 }, 'smooth'],
    [0.9, { spin: 0, foot_front_y: 0, foot_back_y: 0 }, 'linear'],
    [1.24, { spin: 80, ...supine(body, -0.34, 0), ...near(40, 60, 70, 40), ...far(110, 130, 140) }, 'fall'], [1.32, { air: 0.05, spin: 94 }, 'rise'], [1.4, { air: 0, spin: 88 }, 'fall'],
    [1.5, { ...supine(body, -0.36, 0.5), arch: 14, head: 14, ...near(20, 50, 54, 40), ...far(120, 160, 170) }, 'fall'],
  ],
  bursts: [{ at: 0, kind: 'flash', on: 'torso', size: 0.9 }, { at: 0.02, kind: 'spark', on: 'torso', size: 1.6, angle: 60 }, { at: 0.3, kind: 'dust', on: 'ground', size: 0.9 }, { at: 1.24, kind: 'dust', on: 'middle', size: 1.8 }],
});

/** ひざをついて、こくりこくりと舟をこぐ。 */
const zzz = (body: Body): Move => {
  const T = 3.2, sit = kneel(body, 0.06, 1);
  return {
    seconds: T, loop: true, hits: [], needs: ARMS, keys: [[0, sit]],
    also: (t, s) => {
      const p = t / T, breath = 0.5 - 0.5 * Math.cos(2 * Math.PI * p);
      // ゆっくり沈んで、はっと戻る。
      const nod = p < 0.72 ? (p / 0.72) ** 2 : 1 - ((p - 0.72) / 0.28) ** 0.6;
      Object.assign(s, { lean: 8 + 5 * nod, arch: 14 + 6 * breath, head: 16 + 22 * nod, eyes: 0, zzz: 1, tail: -30, wind: 0 });
      Object.assign(s, near(2, 40, 44, 78), far(14, 52, 56));
    },
  };
};

/** 仰向けに寝転がって、腕を枕にする。 */
const zzzzz = (body: Body): Move => {
  const T = 4, bed = supine(body, 0, 0.5);
  return {
    seconds: T, loop: true, hits: [], needs: ARMS, keys: [[0, bed]],
    also: (t, s) => {
      const breath = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / T);
      Object.assign(s, { spin: 90, lean: 2, arch: 6 + 5 * breath, head: 2 + 3 * breath, eyes: 0, zzz: 1, wind: 0 });
      Object.assign(s, near(-8 + 5 * breath, 44 + 3 * breath, 50, 0), far(186, 318, 330));
    },
  };
};

export const UPRIGHT: Record<string, Move | ((body: Body) => Move)> = { idle, walk, run, attack1, attack2, superattack, cast, sing, hurt, stun, death, death1, death2, zzz, zzzzz };
