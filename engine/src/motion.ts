/** キャラクターが自分ですること：表情、まばたき、待機ループ、動作。 */
import { LOOP, type Params } from './types.ts';
import { ramp, smooth } from './math.ts';

export type Expression = 'neutral' | 'happy' | 'smile' | 'surprised' | 'sad' | 'angry' | 'sleepy' | 'wink';

export const EXPRESSIONS: Readonly<Record<Expression, Partial<Params>>> = Object.freeze({
  neutral: {},
  smile: { eyeL: 0.91, eyeR: 0.91, mouthForm: 0.82, browY: 0.2 },
  happy: { smileEyes: 1, eyeL: 0.05, eyeR: 0.05, mouthForm: 1, mouthOpen: 0.45, browY: 0.35 },
  surprised: { eyeL: 1.15, eyeR: 1.15, browY: 0.9, mouthOpen: 0.6, mouthForm: -0.7 },
  sad: { eyeL: 0.72, eyeR: 0.72, browAngle: -0.8, browY: 0.1, mouthForm: -0.8, headY: -7 },
  angry: { eyeL: 0.76, eyeR: 0.76, browAngle: 0.85, browY: -0.44, mouthForm: -0.88 },
  sleepy: { eyeL: 0.3, eyeR: 0.3, browY: -0.15, headZ: 7, headY: -6 },
  wink: { eyeL: 0, smileEyes: 1, mouthForm: 0.9, headZ: -6, browY: 0.2 },
});

/** まぶたの開き具合の倍率。速く閉じ、ゆっくり開き、間隔は不規則。 */
export class Blink {
  private wait = 2;
  private t = -1;
  private readonly random: () => number;
  constructor(random: () => number = Math.random) { this.random = random; }

  update(dt: number): number {
    if (this.t < 0) {
      this.wait -= dt;
      if (this.wait > 0) return 1;
      this.t = 0;
    }
    this.t += dt;
    const shut = 0.07, hold = 0.04, open = 0.15;
    if (this.t < shut) return 1 - smooth(this.t / shut);
    if (this.t < shut + hold) return 0;
    const back = (this.t - shut - hold) / open;
    if (back < 1) return smooth(back);
    this.t = -1;
    // 6 回に 1 回は二度まばたき。
    this.wait = this.random() < 1 / 6 ? 0.12 : 1.8 + this.random() * 3.4;
    return 1;
  }
}

/** ループのある時点でのまぶたの開き。1 LOOP に 2 回。乱数を使えない書き出し用。 */
export function blinkAt(time: number): number {
  const t = ((time % LOOP) + LOOP) % LOOP;
  const one = (at: number) => 1 - ramp(at, at + 0.07, t) * (1 - ramp(at + 0.11, at + 0.26, t));
  return Math.min(one(2.3), one(6.1));
}

/** 待機ループ。どの項も 1 LOOP で整数回繰り返すので、継ぎ目なくつながる。 */
export function idle(time: number): Partial<Params> {
  const wave = (cycles: number, shift = 0) => Math.sin(2 * Math.PI * ((time / LOOP) * cycles + shift));
  return {
    headX: 3.2 * wave(1, 0.1) + 1.2 * wave(2, 0.4),
    headY: 1.6 * wave(1, 0.35) + 0.9 * wave(2, 0.15),
    headZ: 2.6 * wave(1) + 0.8 * wave(3, 0.2),
    bodyX: 1.7 * wave(1, -0.06),
    bodyZ: 0.7 * wave(1, -0.12),
    breath: 0.5 + 0.5 * wave(2, -0.25),
    lift: 0.5 + 0.5 * wave(2),
  };
}

export interface Action {
  /** 必要な腕のポーズ。省略時はリグの最初のポーズ。 */
  pose?: string;
  seconds: number;
  /** 時刻 `t` に待機ループへ足す値。両端で必ず 0 に戻ること。 */
  move(t: number): Partial<Params>;
  /** 時刻 `t` の表情：0 は待機、1 は指定した表情。 */
  face?: { is: Expression; amount(t: number): number };
}

/** `from` のあと 1 に上がり、`to` までに 0 へ戻る。 */
const hold = (from: number, to: number, rise: number, fall: number) => (t: number) =>
  ramp(from, from + rise, t) * (1 - ramp(to - fall, to, t));
const beat = (hz: number, t: number, shift = 0) => Math.sin(2 * Math.PI * (hz * t + shift));

const waving = hold(0, 3.7, 0.4, 0.45);
const bowing = hold(0.1, 2.9, 0.7, 0.8);
const laughing = hold(0, 2.7, 0.3, 0.5);
const winking = hold(0, 2.3, 0.35, 0.55);
const tilting = hold(0, 3, 0.55, 0.7);
const holding = hold(0, 4.4, 0.6, 0.6);
const speaking = hold(0, 3.4, 0.4, 0.55);
const joyful = hold(0, 2.8, 0.36, 0.7);
const protesting = hold(0, 3.2, 0.32, 0.55);

export const ACTIONS: Record<string, Action> = {
  talk: {
    seconds: 3.4,
    move: (t) => {
      const w = speaking(t);
      return { headX: 6 * w, headY: w * (2 - 6 * Math.max(0, beat(0.8, t, -0.3))),
        headZ: -3 * w, bodyX: 1.3 * w, bodyZ: -0.7 * w };
    },
  },
  delight: {
    seconds: 2.8,
    move: (t) => {
      const w = joyful(t);
      return { headZ: 8 * w, headX: -6 * w, headY: 5 * w, bodyZ: 1.7 * w,
        hop: w * Math.max(0, beat(1.35, t, -0.15)) * Math.exp(-t * 0.85) };
    },
    face: { is: 'smile', amount: joyful },
  },
  protest: {
    seconds: 3.2,
    move: (t) => {
      const w = protesting(t);
      return { headX: w * (-12 + 14 * beat(1.12, t) * Math.exp(-1.4 * t)),
        headY: w * (5 - 11 * Math.exp(-((t - 0.42) ** 2) / 0.03)), bodyZ: -1.6 * w, bodyX: -2.4 * w };
    },
    face: { is: 'angry', amount: protesting },
  },
  wave: {
    pose: 'wave', seconds: 3.8,
    move: (t) => {
      const w = waving(t);
      return { forearm: w * beat(1.45, t), hand: w * beat(1.45, t, -0.13), headZ: -7 * w, headX: -9 * w,
        bodyX: -2.4 * w, bodyZ: -1.2 * w, mouthOpen: 0.18 * w * (0.5 - 0.5 * beat(1.45, t)) };
    },
    face: { is: 'happy', amount: hold(0.7, 3.1, 0.15, 0.2) },
  },
  bow: {
    seconds: 3.1,
    move: (t) => { const w = bowing(t); return { bow: w, headY: -24 * w }; },
    face: { is: 'happy', amount: (t) => 0.999 * hold(0.35, 2.6, 0.16, 0.22)(t) },
  },
  laugh: {
    seconds: 2.8,
    move: (t) => {
      const w = laughing(t), b = Math.abs(beat(0.9, t));
      return { hop: w * b, headZ: 5 * w * beat(0.9, t, 0.1), headY: 5 * w, mouthOpen: 0.35 * w * b };
    },
    face: { is: 'happy', amount: hold(0.05, 2.55, 0.15, 0.22) },
  },
  wink: {
    seconds: 2.4,
    move: (t) => { const w = winking(t); return { headX: 9 * w, bodyX: 1.8 * w, headZ: 12 * w }; },
    face: { is: 'wink', amount: hold(0.4, 1.75, 0.09, 0.16) },
  },
  tilt: {
    seconds: 3.1,
    move: (t) => { const w = tilting(t); return { headZ: -15 * w, headX: 8 * w, headY: 4 * w, bodyX: 1.6 * w, browY: 0.5 * w, mouthForm: 0.8 * w }; },
  },
  hold: {
    pose: 'hold', seconds: 4.6,
    move: (t) => { const w = holding(t); return { headY: -9 * w, lift: 0.8 * w * (0.5 - 0.5 * beat(0.45, t, 0.25)), mouthForm: 0.7 * w }; },
    face: { is: 'happy', amount: hold(2.3, 4, 0.2, 0.25) },
  },
};

/** 腕を動かす秒数。従来の全身フェード関数は外部プレーヤーとの互換用。 */
export const FADE = { seconds: 0.34, out: 0.45 };
export function fadeOpacity(t: number): number {
  const q = t / FADE.seconds;
  if (q <= 0 || q >= 1) return 1;
  return smooth(q < FADE.out ? 1 - q / FADE.out : (q - FADE.out) / (1 - FADE.out));
}
