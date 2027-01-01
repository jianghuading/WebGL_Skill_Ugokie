/**
 * 格闘動作の書き方。動作は「数値ごとの譜面」で、書いていない数値は待機の構えのまま動かない。
 *
 * 1 行は [秒, 構え, 緩急]。緩急は、その行へどう着くかを表す。数値ごとに別々の行を拾うので、
 * 腰が先、腕が後、尾が最後、というずらしは、行を分けて書くだけでできる。
 */
import type { Body, Stance, StanceKey } from './battle.ts';
import { LIMBS, spinBy, wrap } from './battle.ts';
import { clamp, deg, lerp, smooth } from './math.ts';

const EASES = {
  linear: (t: number) => t,
  smooth,
  /** 溜めてから加速する。 */
  in: (t: number) => t ** 3,
  /** 着いてから減速する。 */
  out: (t: number) => 1 - (1 - t) ** 3,
  /** 最初の数コマでほぼ着き、残りで伸びきる。一撃と飛び出し。 */
  snap: (t: number) => 1 - (1 - t) ** 7,
  /** 少し行き過ぎて戻る。 */
  over: (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  /** 跳ぶ、落ちる。 */
  rise: (t: number) => 1 - (1 - t) ** 2,
  fall: (t: number) => t * t,
  /** 着く瞬間に切り替える。 */
  hold: (t: number) => (t >= 1 ? 1 : 0),
};
/** flow は前後の行からなめらかな曲線を作る。歩きや走りの輪に使う。 */
export type Ease = keyof typeof EASES | 'flow';

/** 手足は前後（front, back）でも、手前と奥（N, F）でも書ける。どちらが前かは絵で決まる。 */
type Alias = `${'foot' | 'hand'}_${'N' | 'F'}_${'x' | 'y' | 'a'}` | `plant_${'N' | 'F'}`;
/** null は絵のままの角度。 */
export type Pose = Partial<Record<StanceKey | Alias, number | null>>;
export type Key = readonly [at: number, pose: Pose, ease?: Ease];

export type BurstKind = 'spark' | 'dust' | 'glint' | 'ring' | 'slash' | 'flash';
/** 一度だけ光って消える印。 */
export interface Burst {
  at: number;
  kind: BurstKind;
  /** 骨の名前なら先端、'grip' は握り、'ground' は足もとの原点。 */
  on: string;
  size?: number;
  /** slash の向き（度、0 = 水平、+ = 前上がり）。 */
  angle?: number;
  /** ずらす量（脚の長さ単位、前と上）。 */
  x?: number;
  y?: number;
}

/** 動作のデータ。seconds、loop、hits は書き出しにもそのまま載る。 */
export interface Move {
  seconds: number;
  loop: boolean;
  /** 当たる瞬間（秒）。 */
  hits: number[];
  /** この骨がすべてあるときだけ使える。 */
  needs?: string[];
  keys: Key[];
  /** 当てた瞬間に止める：[秒, 長さ]。譜面は実時間のまま書く。止めた分は、その後の動きを速めて取り戻す。 */
  stops?: [number, number][];
  /** 譜面に重ねる、呼吸や震えのような細かな動き。 */
  also?: (t: number, s: Stance) => void;
  bursts?: Burst[];
  /** 最後のコマのまま止まる。倒れる動作。 */
  stay?: boolean;
}

export interface Compiled extends Move { name: string; pose(t: number): Stance }

type Track = { at: number; to: number; ease: Ease }[];
const CREEP = 0.08;

/** 当たりで時間を止める。止まっている間も、ごくわずかに進む。 */
export function warp(t: number, seconds: number, stops: readonly [number, number][] = []): number {
  for (let i = stops.length - 1; i >= 0; i--) {
    const [at, hold] = stops[i];
    if (t < at) continue;
    const crept = at + hold * CREEP, back = Math.min(stops[i + 1]?.[0] ?? seconds, at + hold * 3);
    if (t < at + hold) return at + (t - at) * CREEP;
    if (t < back) return crept + ((t - at - hold) * (back - crept)) / (back - at - hold);
    return t;
  }
  return t;
}

const TURNS = new Set<StanceKey>(['spin', 'turn', ...LIMBS]);

function read(track: Track, t: number, loop: number): number {
  const n = track.length;
  if (n === 1) return track[0].to;
  let i = 0;
  while (i < n && track[i].at <= t) i++;
  const key = (k: number) => {
    const j = ((k % n) + n) % n;
    return { ...track[j], at: track[j].at + loop * Math.floor(k / n) };
  };
  if (!loop && i === n) return track[n - 1].to;
  if (!loop && i === 0) return track[0].to;
  const a = key(i - 1), b = key(i), span = b.at - a.at;
  if (span <= 0) return b.to;
  const q = clamp((t - a.at) / span, 0, 1);
  if (b.ease !== 'flow') return lerp(a.to, b.to, EASES[b.ease](q));
  const slope = (k: number) => {
    if (!loop && (k <= 0 || k >= n - 1)) return 0;
    const before = key(k - 1), after = key(k + 1);
    return (after.to - before.to) / Math.max(1e-6, after.at - before.at);
  };
  const p = slope(i - 1) * span, r = slope(i) * span, q2 = q * q, q3 = q2 * q;
  return (2 * q3 - 3 * q2 + 1) * a.to + (q3 - 2 * q2 + q) * p + (-2 * q3 + 3 * q2) * b.to + (q3 - q2) * r;
}

/** 前後の書き方をそろえ、null を絵の角度に置き換える。 */
function plain(body: Body, pose: Pose): [StanceKey, number][] {
  return Object.entries(pose).map(([name, value]) => {
    const m = /^(foot|hand|plant)_([NF])(_[xya])?$/.exec(name);
    const key = (m && (m[3] || m[1] === 'plant')
      ? `${m[1]}_${body.front[m[1] === 'foot' ? 'foot' : 'hand'] === m[2] ? 'front' : 'back'}${m[3] ?? ''}` : name) as StanceKey;
    return [key, value ?? body.drawn[key]];
  });
}

/** 待機の構え。すべての動作はここから始まり、倒れる動作以外はここへ戻る。 */
export const ready = (body: Body, pose: Pose): Stance => ({ ...body.drawn, ...Object.fromEntries(plain(body, pose)) });

export function compile(body: Body, name: string, move: Move, base: Stance): Compiled {
  const { seconds, loop, stops, also } = move;
  const tracks = new Map<StanceKey, Track>();
  for (const [at, pose, ease = loop ? 'flow' : 'smooth'] of move.keys) {
    for (const [key, to] of plain(body, pose)) {
      if (!tracks.has(key)) tracks.set(key, loop || at === 0 ? [] : [{ at: 0, to: base[key], ease: 'linear' }]);
      tracks.get(key)!.push({ at, to, ease });
    }
  }
  if (!loop && !move.stay) for (const [key, track] of tracks) {
    const last = track[track.length - 1];
    if (last.at >= seconds) continue;
    // 1 回転した後は、巻き戻さずにそのまま終わる。
    const back = TURNS.has(key) ? last.to - (wrap(((last.to - base[key]) * Math.PI) / 180) * 180) / Math.PI : base[key];
    track.push({ at: seconds, to: back, ease: 'smooth' });
  }
  const pose = (time: number): Stance => {
    const t = loop ? ((time % seconds) + seconds) % seconds : clamp(time, 0, seconds);
    const s = { ...base }, at = warp(t, seconds, stops);
    for (const [key, track] of tracks) s[key] = read(track, at, loop ? seconds : 0);
    also?.(t, s);
    // 奥の手の武器は、動作が指定しなければ手に付いていく。
    if (body.bones.weapon_F && !tracks.has('weapon_F')) s.weapon_F = s.hand_F + body.drawn.weapon_F - body.drawn.hand_F;
    for (const [from, hold] of stops ?? []) {
      // 止めの震え。30 コマ毎秒で 1 コマおきに左右へ振れる速さ。
      if (t >= from && t < from + hold) s.x += 0.014 * Math.cos(2 * Math.PI * 15 * (t - from)) * (1 - (t - from) / hold);
    }
    return s;
  };
  return { ...move, name, pose };
}

/** 2 つの構えの間。回る数値は近い方へ回す。動作のつなぎに使う。 */
export function mixStance(a: Stance, b: Stance, t: number): Stance {
  const out = { ...b };
  for (const key of Object.keys(b) as StanceKey[]) {
    out[key] = TURNS.has(key) ? b[key] - (wrap(((b[key] - a[key]) * Math.PI) / 180) * 180) / Math.PI * (1 - t) : lerp(a[key], b[key], t);
  }
  return out;
}

/** 0..1..0 の山と、周期の波。譜面に重ねる動きに使う。 */
export const bump = (from: number, to: number, t: number): number => (t <= from || t >= to ? 0 : Math.sin(((t - from) / (to - from)) * Math.PI));
export const pulse = (cycles: number, t: number, seconds: number, shift = 0): number => Math.sin(2 * Math.PI * ((cycles * t) / seconds + shift));

/** 腕を絶対角で動かす。plant を切り、地面から離す。 */
export const arm = (n: 'N' | 'F', upper: number, lower: number, hand: number): Pose => ({ [`upper_${n}`]: upper, [`lower_${n}`]: lower, [`hand_${n}`]: hand });
export const near = (upper: number, lower: number, hand: number, weapon?: number): Pose => ({ ...arm('N', upper, lower, hand), ...(weapon === undefined ? {} : { weapon_N: weapon }) });

/** 四肢の 1 歩：地面を後ろへ押し（duty まで）、持ち上げて前へ戻す。 */
export const pace = (s: Stance, limb: 'foot_front' | 'foot_back' | 'hand_front' | 'hand_back', phase: number, o: { mid: number; stride: number; lift: number; duty: number; bend?: number }) => {
  const p = ((phase % 1) + 1) % 1, { mid, stride, lift, duty, bend = 22 } = o;
  const q = (p - duty) / (1 - duty), up = p < duty ? 0 : Math.sin(Math.PI * q);
  s[`${limb}_x`] = mid + (p < duty ? lerp(stride, -stride, p / duty) : lerp(-stride, stride, smooth(q)));
  s[`${limb}_y`] = lift * up;
  s[`${limb}_a`] = -bend * (p < duty ? smooth((p / duty - 0.6) / 0.4) : (1 - q) ** 1.5 - 0.5 * bump(0.6, 1, q));
};
/** 描かれた手足は前後に開いているので、走るときは真下に寄せる。 */
export const under = (body: Body) => {
  const { bones, leg, front } = body;
  const mid = (hang: string, end: string) => (bones[hang] && bones[end] ? (bones[hang].at[0] - bones[end].tip[0]) / leg : 0);
  const back = front.foot === 'N' ? 'F' : 'N', hand = front.hand === 'N' ? 'F' : 'N';
  return {
    foot_front: mid(`thigh_${front.foot}`, `foot_${front.foot}`), foot_back: mid(`thigh_${back}`, `foot_${back}`),
    hand_front: mid(`upper_${front.hand}`, `hand_${front.hand}`), hand_back: mid(`upper_${hand}`, `hand_${hand}`),
  };
};

export const NEAR = ['upper_N', 'lower_N', 'hand_N'];
export const ARMS = [...NEAR, 'upper_F', 'lower_F', 'hand_F'];
/** 1 回転。30 コマ毎秒で、薄い横顔のコマが重ならない間合い。 */
export const whirl = (from: number, turns: number, sign = 1): Key[] => [
  [from, { turn: 360 * turns }, 'linear'], [from + 0.033, { turn: 360 * turns + sign * 42 }, 'linear'], [from + 0.067, { turn: 360 * turns + sign * 170 }, 'linear'],
  [from + 0.1, { turn: 360 * turns + sign * 322 }, 'linear'], [from + 0.117, { turn: 360 * (turns + sign) }, 'linear'],
];
/** 腰の真下から前へ ahead の向きに、腰から k 割の長さまで脚を伸ばす。a は足首の角度（0 以下）。倒れた姿の足のずれ [x, y]。 */
export const stretch = ({ bones, leg }: Body, n: 'N' | 'F', k: number, ahead = 0, a = 0): [number, number] => {
  const hip = bones[`thigh_${n}`], { at, tip } = bones[`foot_${n}`], far = (hip.length + bones[`shin_${n}`].length) * k;
  // 足首の角度はつま先を軸に効くので、足首が動く分を引いておく。
  const turned = spinBy([at[0] - tip[0], at[1] - tip[1]], deg(a));
  return [(hip.at[0] - tip[0] - turned[0]) / leg + ahead, (hip.at[1] - far - tip[1] - turned[1]) / leg];
};
