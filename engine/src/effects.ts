/**
 * 格闘動作の光：軌跡、火花、土ぼこり、眠りの Z、めまいの星。
 *
 * 絵は 128 x 128 のアルファだけの板 1 枚にすべて描いてあり、色は頂点で付ける。加算合成は使わず、
 * 白い芯と色の縁を重ねて光って見せる。どの出力先でも、ふつうのアルファ合成だけで同じ絵になる。
 */
import type { Vec2 } from './types.ts';
import { clamp, deg, lerp, smooth } from './math.ts';

export type Colour = readonly [number, number, number];
export const SHEET = 128;
/** 板の中の位置：x、y、幅、高さ。 */
const PATCH = {
  glow: [0, 0, 48, 48], glint: [48, 0, 48, 48], claw: [96, 0, 32, 32], blade: [96, 32, 32, 32],
  puff: [0, 48, 48, 48], ring: [48, 48, 48, 48], slash: [64, 96, 64, 16], solid: [96, 64, 32, 32],
  zed: [0, 96, 32, 32], star: [32, 96, 32, 32],
} as const;
type Patch = keyof typeof PATCH;

const WHITE: Colour = [1, 1, 1];
const DUST: Colour = [0.8, 0.76, 0.7];
const mixed = (a: Colour, b: Colour, t: number): Colour => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** 毎回同じになる乱数。同じ動作は必ず同じ絵になる。 */
const noise = (i: number): number => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

/** 線分までの距離。Z と星の形を描く。 */
const segment = (x: number, y: number, a: Vec2, b: Vec2): number => {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
};
const SHAPES: Record<Patch, (x: number, y: number) => number> = { // x, y は -1..1
  glow: (x, y) => Math.max(0, 1 - Math.hypot(x, y)) ** 2,
  glint: (x, y) => {
    const r = Math.hypot(x, y);
    return Math.max(0, 1 - r) * Math.min(1, 0.012 / (x * x * y * y * 40 + 0.004 + r * r * 0.02) + Math.max(0, 1 - r * 3));
  },
  // 帯の断面。claw は両側へ、blade は外の刃先（上端）から内側へ薄れる。
  claw: (_, y) => Math.max(0, 1 - Math.abs(y)) ** 1.3,
  blade: (_, y) => { const v = (y + 1) / 2; return Math.min(1, v / 0.07) * Math.max(0, 1 - v) ** 1.7; },
  puff: (x, y) => {
    let a = 0;
    for (let i = 0; i < 7; i++) {
      const at = i * 0.9, r = i ? 0.36 : 0;
      a = Math.max(a, smooth((0.52 - 0.12 * noise(i) - Math.hypot(x - Math.cos(at) * r, y - Math.sin(at) * r)) / 0.34));
    }
    return a * smooth((1 - Math.hypot(x, y)) * 4);
  },
  ring: (x, y) => { const r = Math.hypot(x, y); return Math.max(0, 1 - Math.abs(r - 0.78) / (r > 0.78 ? 0.18 : 0.42)) ** 1.6; },
  slash: (x, y) => { const w = Math.max(0, 1 - x * x) ** 1.2; return w > 0 ? Math.max(0, 1 - Math.abs(y) / Math.max(0.04, w)) ** 0.8 * Math.min(1, w * 3) : 0; },
  solid: () => 1,
  zed: (x, y) => {
    const d = Math.min(segment(x, y, [-0.55, -0.6], [0.55, -0.6]), segment(x, y, [0.55, -0.6], [-0.55, 0.6]), segment(x, y, [-0.55, 0.6], [0.55, 0.6]));
    return clamp((0.2 - d) / 0.1, 0, 1);
  },
  star: (x, y) => {
    const a = Math.atan2(x, -y), fold = Math.abs(((a / (2 * Math.PI)) * 5 + 10.5) % 1 - 0.5) * 2;
    return clamp((lerp(0.9, 0.38, fold) - Math.hypot(x, y)) / 0.12, 0, 1);
  },
};

/** 光の板。アルファ 0..255 を左上から 1 行ずつ。 */
export function drawSheet(): Uint8Array {
  const out = new Uint8Array(SHEET * SHEET);
  for (const [name, [x0, y0, w, h]] of Object.entries(PATCH) as [Patch, readonly [number, number, number, number]][]) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const edge = name === 'glow' || name === 'glint' || name === 'puff' || name === 'ring' || name === 'zed' || name === 'star' || name === 'slash';
      if (edge && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) continue; // となりの絵がにじみ込まない
      out[(y0 + y) * SHEET + x0 + x] = Math.round(255 * clamp(SHAPES[name](((x + 0.5) / w) * 2 - 1, ((y + 0.5) / h) * 2 - 1), 0, 1));
    }
  }
  return out;
}

/** 描く順に並ぶ、同じ絵を使う三角形の束。id が 'fx' なら光の板、他はパーツの名前。 */
export interface Batch {
  id: string;
  /** 体の座標。 */
  xy: Float32Array;
  /** その絵の中での位置、0..1、y は下向き。 */
  uv: Float32Array;
  /** 頂点ごとの色、0..1。乗算済みではない。 */
  rgba: Float32Array;
  index: Uint16Array;
}

/** 軌跡の 1 点。新しい順に並べる。 */
export interface Trace { at: Vec2; /** 刃の付け根側。 */ inner?: Vec2; age: number; alpha: number }

export class Glow {
  private readonly xy: number[] = [];
  private readonly uv: number[] = [];
  private readonly rgba: number[] = [];
  private readonly index: number[] = [];
  readonly tint: Colour;
  /** 左を向いて描くとき true。Z が鏡文字にならないようにする。 */
  private readonly mirror: boolean;
  /** 軌跡が地面の線を越えてよい深さ。 */
  private readonly depth: number;
  constructor(tint: Colour, mirror: boolean, unit: number) { this.tint = tint; this.mirror = mirror; this.depth = unit * 0.07; }

  private vertex(patch: Patch, x: number, y: number, u: number, v: number, colour: Colour, alpha: number): number {
    const [px, py, w, h] = PATCH[patch];
    this.xy.push(x, y);
    // 半ピクセル内側を読み、となりの絵を拾わない。
    this.uv.push((px + 0.5 + u * (w - 1)) / SHEET, (py + 0.5 + v * (h - 1)) / SHEET);
    this.rgba.push(...colour, clamp(alpha, 0, 1));
    return this.xy.length / 2 - 1;
  }

  /** 中心、横と縦の半径、傾き（ラジアン）。 */
  quad(patch: Patch, at: Vec2, rx: number, ry: number, turn: number, colour: Colour, alpha: number): void {
    if (alpha <= 0.004) return;
    const c = Math.cos(turn), s = Math.sin(turn);
    const [a, b, d, e] = ([[-1, 1], [1, 1], [-1, -1], [1, -1]] as const).map(([i, j]) => this.vertex(patch,
      at[0] + i * rx * c - j * ry * s, at[1] + i * rx * s + j * ry * c, (this.mirror ? 1 - i : 1 + i) / 2, (1 - j) / 2, colour, alpha));
    this.index.push(a, b, d, b, e, d);
  }

  private strip(patch: Patch, edge: [Vec2, Vec2][], colours: [Colour, Colour], alphas: number[]): void {
    let last: [number, number] | null = null;
    edge.forEach(([p, q], i) => {
      // 長い刃の弧は地面の下へ回る。切り落とすと角張るので、手前の床をなでるように浅くつぶす。
      const low = (y: number) => (y < 0 ? this.depth * (Math.exp(y / this.depth) - 1) : y);
      const now: [number, number] = [this.vertex(patch, p[0], low(p[1]), 0.5, 0, colours[0], alphas[i]), this.vertex(patch, q[0], low(q[1]), 0.5, 1, colours[1], alphas[i])];
      if (last) this.index.push(last[0], now[0], last[1], now[0], now[1], last[1]);
      last = now;
    });
  }

  /** 刃の軌跡：外側が切っ先の道、内側へ薄れる三日月。古いほど細く、薄い。 */
  crescent(points: Trace[], life: number): void {
    if (points.length < 2) return;
    const old = points.map((p) => clamp(p.age / life, 0, 1));
    const inner = (i: number, share: number): Vec2 => {
      const { at, inner: root = at } = points[i], k = share * (1 - old[i] ** 1.5);
      return [lerp(at[0], root[0], k), lerp(at[1], root[1], k)];
    };
    const alpha = points.map((p, i) => p.alpha * (1 - old[i]) ** 0.7);
    this.strip('blade', points.map((p, i) => [p.at, inner(i, 1)]), [mixed(this.tint, WHITE, 0.35), this.tint], alpha.map((a) => a * 0.85));
    this.strip('blade', points.map((p, i) => [p.at, inner(i, 0.3)]), [WHITE, WHITE], alpha);
  }

  /** 爪と尾の軌跡：道に沿う細い帯を、道と直角に並べる。 */
  ribbons(points: Trace[], life: number, count: number, gap: number, width: number): void {
    if (points.length < 2) return;
    const side = points.map((_, i): Vec2 => {
      const a = points[Math.max(0, i - 1)].at, b = points[Math.min(points.length - 1, i + 1)].at;
      const dx = a[0] - b[0], dy = a[1] - b[1], size = Math.hypot(dx, dy) || 1;
      return [-dy / size, dx / size];
    });
    for (let k = 0; k < count; k++) {
      const off = (k - (count - 1) / 2) * gap, reach = 1 - 0.18 * Math.abs(k - (count - 1) / 2);
      const old = points.map((p) => clamp(p.age / (life * reach), 0, 1));
      const edge = (thick: number) => points.map((p, i): [Vec2, Vec2] => {
        // 3 本は手もとで寄り、先へ行くほど開く。先端も古い端も細い。
        const w = thick * Math.min(1, (p.age / life) * 5 + 0.35) * (1 - old[i]) ** 0.8, o = off * (0.75 + 0.25 * old[i]);
        const c: Vec2 = [p.at[0] + side[i][0] * o, p.at[1] + side[i][1] * o];
        return [[c[0] + side[i][0] * w, c[1] + side[i][1] * w], [c[0] - side[i][0] * w, c[1] - side[i][1] * w]];
      });
      const alpha = points.map((p, i) => p.alpha * (1 - old[i]) ** 0.6);
      this.strip('claw', edge(width), [this.tint, this.tint], alpha.map((a) => a * 0.8));
      this.strip('claw', edge(width * 0.42), [WHITE, WHITE], alpha);
    }
  }

  /** 一度きりの印。`age` は始まってからの秒数、`unit` は脚の長さ。true なら体の後ろに描くもの。 */
  burst(kind: string, at: Vec2, age: number, unit: number, size: number, angle: number, seed: number): void {
    const r = unit * size;
    if (kind === 'spark') {
      if (age > 0.26) return;
      const q = age / 0.26, core = Math.max(0, 1 - age / 0.09);
      this.quad('glow', at, r * 0.34 * (0.7 + q), r * 0.34 * (0.7 + q), 0, this.tint, core);
      this.quad('glint', at, r * 0.42, r * 0.42, seed, WHITE, core);
      for (let i = 0; i < 9; i++) {
        const way = deg(90 + angle) + (noise(seed * 9 + i) - 0.5) * 2.9, fast = r * (1.1 + 1.6 * noise(seed * 7 + i + 40));
        const go = fast * (1 - (1 - q) ** 2) * 0.3, drop = 1.5 * r * age * age * 4;
        const tail = r * (0.05 + 0.13 * (1 - q)) * (0.6 + noise(seed + i));
        this.quad('glow', [at[0] + Math.cos(way) * go, at[1] + Math.sin(way) * go - drop], tail, r * 0.022 * (1.4 - q), way, mixed(WHITE, this.tint, q), 1 - q * q);
      }
    } else if (kind === 'dust') {
      if (age > 0.5) return;
      const q = age / 0.5;
      for (let i = 0; i < 5; i++) {
        const way = (i / 4 - 0.5) * 2 + (noise(seed + i) - 0.5) * 0.5, big = r * lerp(0.07, 0.19, 1 - (1 - q) ** 2) * (0.7 + 0.6 * noise(seed * 3 + i));
        this.quad('puff', [at[0] + way * r * 0.42 * (1 - (1 - q) ** 3), at[1] + big * 0.6 + r * 0.12 * q * (1.2 - Math.abs(way))], big, big, way * 2 + q, DUST, 0.42 * (1 - q) ** 1.3);
      }
    } else if (kind === 'glint') {
      if (age > 0.14) return;
      const k = Math.sin(Math.min(1, (age + 0.02) / 0.14) * Math.PI);
      this.quad('glow', at, r * 0.2, r * 0.2, 0, this.tint, k);
      this.quad('glint', at, r * 0.42 * (0.5 + k / 2), r * 0.42 * (0.5 + k / 2), deg(angle) + age * 3, WHITE, k);
    } else if (kind === 'flash') {
      if (age > 0.16) return;
      const q = age / 0.16;
      this.quad('glow', at, r * lerp(0.5, 1, q), r * lerp(0.5, 1, q), 0, mixed(this.tint, WHITE, 0.4), (1 - q) ** 1.2);
      this.quad('glint', at, r * lerp(0.7, 1.1, q), r * lerp(0.7, 1.1, q), 0, WHITE, 1 - q);
    } else if (kind === 'ring') {
      if (age > 0.34) return;
      const q = age / 0.34, wide = r * lerp(0.18, 0.95, 1 - (1 - q) ** 3);
      this.quad('ring', at, wide, wide * 0.2, 0, this.tint, 0.9 * (1 - q) ** 1.2);
      this.quad('ring', at, wide * 0.8, wide * 0.14, 0, WHITE, 0.8 * (1 - q) ** 2);
    } else if (kind === 'slash') {
      if (age > 0.15) return;
      // 2 コマで伸びきり、細くなって消える。
      const q = age / 0.15, long = r * 0.8 * (1 - (1 - Math.min(1, q * 2 + 0.35)) ** 3), thick = r * 0.038 * (1 - q) ** 1.1 + r * 0.003;
      this.quad('slash', at, long, thick * 2, deg(angle), this.tint, 0.85 * (1 - q * q));
      this.quad('slash', at, long * 0.94, thick * 0.6, deg(angle), WHITE, 1 - q * q);
    }
  }

  /** 頭の上を回る星。turn は 0..1 で 1 周。 */
  stars(at: Vec2, unit: number, turn: number, amount: number): void {
    for (let i = 0; i < 4; i++) {
      const a = 2 * Math.PI * (turn + i / 4), near = 0.5 - 0.5 * Math.sin(a);
      const size = unit * lerp(0.04, 0.066, near);
      this.quad('star', [at[0] + Math.cos(a) * unit * 0.25, at[1] + Math.sin(a) * unit * 0.07], size, size, a * 0.6, [1, 0.88, 0.42], amount * lerp(0.55, 1, near));
    }
  }

  /** 立ちのぼる Z。turn は 0..1 で 1 周し、輪の継ぎ目でつながる。 */
  sleep(at: Vec2, unit: number, turn: number, amount: number): void {
    for (let i = 0; i < 3; i++) {
      const q = (turn + i / 3) % 1, size = unit * lerp(0.045, 0.1, q);
      const p: Vec2 = [at[0] - unit * (0.05 + 0.3 * q - 0.04 * Math.sin(q * 9)), at[1] + unit * (0.06 + 0.52 * q)];
      this.quad('zed', p, size, size, -0.2 + 0.25 * Math.sin(q * 7), mixed(this.tint, WHITE, 0.5), amount * Math.min(1, q * 6, (1 - q) * 3));
    }
  }

  get empty(): boolean { return this.index.length === 0; }

  batch(fade: number): Batch {
    const rgba = new Float32Array(this.rgba);
    if (fade < 1) for (let i = 3; i < rgba.length; i += 4) rgba[i] *= fade;
    return { id: 'fx', xy: new Float32Array(this.xy), uv: new Float32Array(this.uv), rgba, index: new Uint16Array(this.index) };
  }
}

/** '#dcebff' → 0..1。読めなければ青白い月の光。 */
export function parseColour(text?: string): Colour {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text ?? '');
  return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : [0.74, 0.87, 1];
}
