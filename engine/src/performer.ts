/**
 * 格闘キャラクターの上演：動作の時刻 → 構え → 揺れ → 描く三角形の束。
 *
 * WebGL を使わないので、画面（fighter.ts）と書き出し（bake.mjs）が同じ計算を通り、同じ絵になる。
 */
import type { Rig, Vec2 } from './types.ts';
import { deg, lerp, smooth } from './math.ts';
import { Chain } from './physics.ts';
import {
  layered, placed, prepare, pull, shown, skin, solve, spinBy, STATIONS, tipOf,
  type Body, type Mask, type Mesh, type Piece, type Posed, type Stance,
} from './battle.ts';
import { compile, mixStance, ready, type Burst, type Compiled, type Move, type Pose } from './battle-motion.ts';
import { BEAST, BEAST_READY } from './battle-beast.ts';
import { UPRIGHT, UPRIGHT_READY } from './battle-upright.ts';
import { Glow, parseColour, type Batch, type Colour, type Trace } from './effects.ts';

/** 揺れと軌跡を計算する細かさ（毎秒）。一振りが 2 コマで終わっても、弧がなめらかになる。 */
const STEPS = 240;
const TRAIL = 0.13;
/** 残像：何秒前の姿を、どの濃さで。 */
const GHOSTS: [number, number][] = [[0.13, 0.13], [0.088, 0.22], [0.045, 0.34]];
/** 布の種類ごとの、風で流れる角度、はためき、慣性、曲がりの上限。 */
const CLOTH: Record<string, { wind: number; flap: number; lag: number; limit: number; phase: number }> = {
  tail: { wind: 0.22, flap: 0.05, lag: 0.55, limit: 1.5, phase: 0 },
  hair_back: { wind: 0.8, flap: 0.1, lag: 0.3, limit: 0.95, phase: 1.1 },
  cape: { wind: 0.8, flap: 0.13, lag: 0.25, limit: 0.9, phase: 2 },
  skirt: { wind: 0.5, flap: 0.09, lag: 0.2, limit: 0.75, phase: 3.2 },
};
const SPARE = { segments: [{ hz: 1.5, damping: 0.4 }, { hz: 1.3, damping: 0.35 }], inertia: 0.16, gravity: 0.5 };

/** 速い一振りは点の間が開くので、曲線で埋めて弧の角をなくす。 */
function rounded(points: Trace[], gap: number): Trace[] {
  const out: Trace[] = [];
  points.forEach((b, i) => {
    const a = points[Math.max(0, i - 1)], c = points[i + 1], d = points[Math.min(points.length - 1, i + 2)];
    out.push(b);
    if (!c) return;
    const n = Math.min(5, Math.floor(Math.hypot(c.at[0] - b.at[0], c.at[1] - b.at[1]) / gap));
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1), curve = (p: Vec2, q: Vec2, r: Vec2, s: Vec2): Vec2 => [0, 1].map((j) =>
        0.5 * (2 * q[j] + (r[j] - p[j]) * t + (2 * p[j] - 5 * q[j] + 4 * r[j] - s[j]) * t * t + (3 * q[j] - p[j] - 3 * r[j] + s[j]) * t ** 3)) as Vec2;
      const mid = b.inner && c.inner ? curve(a.inner!, b.inner, c.inner, d.inner!) : undefined;
      out.push({ at: curve(a.at, b.at, c.at, d.at), inner: mid, age: lerp(b.age, c.age, t), alpha: lerp(b.alpha, c.alpha, t) });
    }
  });
  return out;
}

/** 刃が止まる所（振り始めと折り返し）では軌跡を消す。濃いまま切れると、板の端のように見える。 */
function tapered(points: Trace[], reach: number): Trace[] {
  // 折り返しは丸く回るので、隣の点とではなく、道のりで少し離れた前後の点と比べる。
  let sum = 0;
  const way = points.map(({ at }, i) => (sum += i ? Math.hypot(at[0] - points[i - 1].at[0], at[1] - points[i - 1].at[1]) : 0));
  const stops = way.filter((w, i) => {
    if (i === way.length - 1) return true;
    const { at } = points[i], a = points[way.findIndex((v) => v >= w - reach * 0.6)].at, b = points[way.findLastIndex((v) => v <= w + reach * 0.6)].at;
    return (at[0] - a[0]) * (b[0] - at[0]) + (at[1] - a[1]) * (b[1] - at[1]) < 0;
  });
  return points.map((p, i) => ({ ...p, alpha: p.alpha * stops.reduce((k, w) => Math.min(k, smooth(Math.abs(way[i] - w) / reach)), 1) }));
}

interface Moment { time: number; posed: Posed; bends: Record<string, Float32Array>; tail?: Vec2 }
interface Swing { piece: Piece; chain: Chain; gravity: number; root?: Vec2; speed: Vec2; turn: number }

export class Performer {
  readonly body: Body;
  /** 待機の構え。 */
  readonly base: Stance;
  readonly moves = new Map<string, Compiled>();
  physics = true;
  /** 他のどの動作よりも優先する数値。 */
  override: Partial<Stance> = {};
  name = 'idle';
  /** 今の動作が始まってからの秒数。輪の動作では増え続ける。 */
  t = 0;
  private clock = 0;
  private past: Moment[] = [];
  private from: { stance: Stance; span: number; age: number } | null = null;
  private readonly swings: Swing[];
  private readonly glow: Colour;
  private readonly spots = new Map<Burst, Vec2>();
  /** 抜刀と納刀の瞬間の、握りの光。 */
  private glints: { time: number; at: Vec2 }[] = [];

  constructor(rig: Rig, masks?: Map<string, Mask>) {
    this.body = prepare(rig, masks);
    const beast = rig.skeleton!.style === 'beast';
    this.base = ready(this.body, beast ? BEAST_READY : UPRIGHT_READY);
    for (const [name, move] of Object.entries(beast ? BEAST : UPRIGHT)) {
      const made = typeof move === 'function' ? move(this.body) : move;
      if ((made.needs ?? []).every((bone) => this.body.bones[bone])) this.moves.set(name, compile(this.body, name, made, this.base));
    }
    this.glow = parseColour(rig.palette?.glow);
    this.swings = this.body.pieces.filter((p) => p.swing).map((piece) => {
      const spec = rig.physics[piece.part.chain ?? ''] ?? SPARE;
      return { piece, chain: new Chain(spec), gravity: spec.gravity, speed: [0, 0], turn: 0 };
    });
    this.start('idle');
  }

  get actions(): string[] { return [...this.moves.keys()]; }
  get move(): Compiled { return this.moves.get(this.name)!; }
  get now(): Moment { return this.past[this.past.length - 1]; }
  /** 1 回きりの動作が終わったか。 */
  get done(): boolean { return !this.move.loop && this.t >= this.move.seconds; }

  private find(name: string): Compiled {
    const move = this.moves.get(name);
    if (!move) throw new Error(`This character has no action "${name}"`);
    return move;
  }

  /** 揺れも履歴も捨てて、動作の頭から始める。 */
  start(name: string, t = 0): void {
    this.find(name);
    [this.name, this.t, this.from, this.past, this.glints] = [name, t, null, [], []];
    for (const s of this.swings) { s.chain.reset(); s.root = undefined; }
    this.sample(0);
  }

  /** 今の姿から次の動作へ移る。溜めの間だけ混ぜるので、一撃の速さは変わらない。 */
  play(name: string): void {
    const move = this.find(name);
    this.from = { stance: this.now.posed.stance, span: move.loop ? 0.16 : 0.08, age: 0 };
    this.name = name;
    this.t = 0;
  }

  step(dt: number): void {
    if (!(dt > 0)) return;
    const n = Math.max(1, Math.round(dt * STEPS));
    for (let i = 0; i < n; i++) this.sample(dt / n);
  }

  private sample(dt: number): void {
    this.t += dt;
    this.clock += dt;
    let stance = this.move.pose(this.t);
    if (this.from) {
      this.from.age += dt;
      if (this.from.age >= this.from.span) this.from = null;
      else stance = mixStance(this.from.stance, stance, smooth(this.from.age / this.from.span));
    }
    Object.assign(stance, this.override);
    const posed = solve(this.body, stance), bends: Moment['bends'] = {};
    let tail: Vec2 | undefined;
    for (const s of this.swings) {
      bends[s.piece.id] = this.sway(s, posed, dt);
      if (s.piece.id === 'tail') tail = tipOf(this.body, s.piece, posed, bends.tail);
    }
    const last = this.now;
    if (last && this.body.has.has('weapon_sheathed') && (last.posed.stance.draw >= 0.5) !== (stance.draw >= 0.5)) {
      this.glints = [...this.glints.slice(-3), { time: this.clock, at: this.spot(posed, 'grip') }];
    }
    this.past.push({ time: this.clock, posed, bends, tail });
    while (this.past[0].time < this.clock - 0.2) this.past.shift();
  }

  /** 布と尾の曲がり。根元の動き、重力、風から求め、付け根から先までの角度の列にする。 */
  private sway(s: Swing, posed: Posed, dt: number): Float32Array {
    const { piece, chain } = s, { axis, line } = piece.swing!, { stance } = posed;
    const bone = posed.bones[piece.bones[0]], rest = this.body.bones[piece.bones[0]];
    const arm = spinBy([line[0][0] - rest.at[0], line[0][1] - rest.at[1]], bone.turn);
    const root: Vec2 = [bone.at[0] + arm[0], bone.at[1] + arm[1]], way = spinBy(axis, bone.turn);
    const c = CLOTH[piece.id], unit = this.body.leg * 0.2;
    if (this.physics && dt > 0) {
      if (!s.root) [s.root, s.speed, s.turn] = [root, [0, 0], bone.turn];
      const speed: Vec2 = [(root[0] - s.root[0]) / dt / unit, (root[1] - s.root[1]) / dt / unit];
      const push = ((speed[0] - s.speed[0]) * -way[1] + (speed[1] - s.speed[1]) * way[0]) / dt;
      chain.swing(pull(way, axis, s.gravity, stance.wind * c.wind), push, (bone.turn - s.turn) * c.lag, dt, c.limit);
      [s.root, s.speed, s.turn] = [root, speed, bone.turn];
    }
    // はためきは輪の長さの整数分の 1 にして、継ぎ目をなくす。
    const move = this.move, hz = move.loop ? Math.max(1, Math.round(move.seconds * 4)) / move.seconds : 4.5;
    const isTail = piece.id === 'tail';
    // 尾は腰の傾きに半分だけ付いていき、釣り合いを取る。後ろを向いているので、上げる向きは時計回り。
    const lift = isTail ? -deg(stance.tail) - 0.5 * (bone.turn - deg(stance.spin)) : 0, curl = isTail ? -deg(stance.tail_curl) : 0;
    return Float32Array.from({ length: STATIONS + 1 }, (_, i) => {
      const q = i / STATIONS;
      return (this.physics ? chain.bend(q) : 0) + lift + curl * q
        + stance.wind * c.flap * q * Math.sin(2 * Math.PI * hz * this.t - 4 * q + c.phase);
    });
  }

  private get blade(): 'weapon_N' | 'hand_N' {
    const { stance } = this.now.posed;
    return this.body.bones.weapon_N && this.body.has.has('weapon_N') && shown(this.body, stance, 'weapon_N') ? 'weapon_N' : 'hand_N';
  }

  /** 印を出す場所。骨の名前なら先端。 */
  private spot(posed: Posed, on: string): Vec2 {
    if (on === 'ground') return placed(posed, [posed.bones.hips.at[0], 0]);
    if (on === 'middle') return posed.middle;
    if (on === 'grip') return placed(posed, (posed.bones.weapon_N ?? posed.bones.hand_N ?? posed.bones.torso).at);
    const { front } = this.body, m = /^(hand|foot)_(front|back)$/.exec(on);
    const name = m ? `${m[1]}_${(front[m[1] as 'hand'] === 'N') === (m[2] === 'front') ? 'N' : 'F'}` : on;
    return placed(posed, (posed.bones[name] ?? posed.bones[name.replace('weapon', 'hand')] ?? posed.bones.torso).tip);
  }

  private trace(side: 'N' | 'F' | 'tail'): Trace[] {
    const out: Trace[] = [], { leg } = this.body;
    // 縦の軸で回るときは、手前と奥の差を高さに変えて、軌跡を平らな線ではなく輪にする。
    const orbit = (posed: Posed, p: Vec2): Vec2 => {
      const [x, y] = placed(posed, p);
      return [x, y + (p[0] - posed.middle[0]) * 0.2 * Math.sin(deg(posed.stance.turn))];
    };
    const tool = side === 'N' ? this.blade : side === 'F' ? 'hand_F' : 'tail';
    for (let i = this.past.length - 1; i >= 0; i--) {
      const { posed, time, tail } = this.past[i], s = posed.stance, age = this.clock - time;
      const alpha = side === 'N' ? s.trail_N : side === 'F' ? s.trail_F : s.trail_tail;
      const bone = posed.bones[tool], tip = side === 'tail' ? tail : bone?.tip;
      // 途中で切れたら、前の一振りとはつながない。
      if (age > TRAIL || !tip || (alpha <= 0.02 && out.length)) break;
      if (tool === 'weapon_N' && !shown(this.body, s, 'weapon_N')) break;
      // 刃の軌跡は、刃そのものより外へも内へも広げる。短いナイフでも大きな三日月になる。
      const cut = tool === 'weapon_N', reach = (k: number): Vec2 => orbit(posed, [lerp(bone.at[0], tip[0], k), lerp(bone.at[1], tip[1], k)]);
      // 広げる量には上限を置く。長い刃は、それだけで十分に大きい。
      const at = cut ? reach(1 + Math.min(0.3, (0.12 * leg) / this.body.bones.weapon_N.length)) : orbit(posed, tip), last = out[out.length - 1];
      if (last && i > 0 && Math.hypot(at[0] - last.at[0], at[1] - last.at[1]) < leg * (cut ? 0.02 : 0.05)) continue;
      out.push({ at, age, alpha, inner: cut ? reach(-0.1) : undefined });
    }
    // 爪は 3 本 2 重に描くので、点を粗くして頂点を抑える。
    return tool === 'weapon_N' ? tapered(rounded(out, leg * 0.09), leg * 0.45) : rounded(out, leg * 0.15);
  }

  /** この瞬間の絵。奥から手前へ描く順。`mirror` は左向きに描くとき true。 */
  frame(mirror = true, hidden?: ReadonlySet<string>): Batch[] {
    const { body, now } = this, { posed, bends } = now, s = posed.stance, { leg } = body;
    const back = new Glow(this.glow, mirror, leg), front = new Glow(this.glow, mirror, leg), out: Batch[] = [];
    const add = (piece: Piece, mesh: Mesh, at: Moment, colour: Colour, alpha: number) => {
      if (hidden?.has(piece.id) || alpha <= 0.004) return;
      const rgba = new Float32Array(mesh.count * 4);
      for (let i = 0; i < rgba.length; i += 4) rgba.set([...colour, alpha], i);
      out.push({ id: piece.id, xy: skin(body, piece, mesh, at.posed, at.bends[piece.id]), uv: mesh.uv, rgba, index: mesh.index });
    };

    if (s.ghost > 0.02) for (const [ago, strength] of GHOSTS) {
      const old = this.past.find((m) => m.time >= this.clock - ago - 1e-6);
      if (!old || this.clock - old.time < ago * 0.8) continue;
      const moved = Math.max(...Object.keys(posed.bones).map((k) => Math.hypot(posed.bones[k].tip[0] - old.posed.bones[k].tip[0], posed.bones[k].tip[1] - old.posed.bones[k].tip[1])));
      const tint: Colour = [0.35 + 0.6 * this.glow[0], 0.35 + 0.6 * this.glow[1], 0.35 + 0.6 * this.glow[2]];
      const alpha = strength * Math.min(1, s.ghost) * smooth(moved / leg * 5 - 0.4) * old.posed.stance.fade;
      for (const piece of layered(body, old.posed.stance)) if (!/^(eyes|mouth)/.test(piece.id)) add(piece, piece.ghost, old, tint, alpha);
    }

    back.ribbons(this.trace('tail'), TRAIL, 1, 0, leg * 0.05);
    back.ribbons(this.trace('F'), TRAIL, 3, leg * 0.085, leg * 0.036);
    const mine = this.trace('N');
    if (this.blade === 'weapon_N') front.crescent(mine, TRAIL);
    else front.ribbons(mine, TRAIL, 3, leg * 0.085, leg * 0.036);

    const { move } = this;
    (move.bursts ?? []).forEach((b, i) => {
      const time = move.loop ? this.t % move.seconds : this.t;
      let age = time - b.at;
      if (age < 0 && move.loop && this.t >= move.seconds) age += move.seconds;
      if (age < 0 || age > 0.6) return;
      if (!this.spots.has(b)) this.spots.set(b, this.spot(solve(body, move.pose(b.at)), b.on));
      const p = this.spots.get(b)!, low = b.kind === 'dust' || b.kind === 'ring';
      const at: Vec2 = [p[0] + (b.x ?? 0) * leg, (low ? 0 : p[1]) + (b.y ?? 0) * leg];
      (low ? back : front).burst(b.kind, at, age, leg, b.size ?? 1, b.angle ?? 0, i + 1);
    });
    for (const g of this.glints) front.burst('glint', g.at, this.clock - g.time, leg, 0.8, 20, 5);
    const crown = placed(posed, posed.bones.head.tip), turn = move.loop ? (this.t / move.seconds) % 1 : (this.t / 1.6) % 1;
    if (s.stars > 0.02) front.stars([crown[0], crown[1] + leg * 0.05], leg, turn, s.stars);
    if (s.zzz > 0.02) front.sleep(crown, leg, turn, s.zzz);

    if (!back.empty) out.push(back.batch(s.fade));
    for (const piece of layered(body, s)) add(piece, piece.mesh, now, [1, 1, 1], (piece.part.opacity ?? 1) * s.fade);
    if (!front.empty) out.push(front.batch(s.fade));
    return out;
  }

  /** 書き出し用に、動作を頭から 1 コマずつ進める。輪は揺れが落ち着くまで何周か助走し、最後のコマが最初へつながる。 */
  *take(name: string, fps: number, count = this.length(name, fps)): Generator<number> {
    const move = this.find(name), lead = move.loop ? move : this.find('idle');
    this.start(lead.name);
    for (let left = Math.max(2, Math.ceil(4 / lead.seconds)) * Math.round(lead.seconds * STEPS); left > 0; left--) this.sample(1 / STEPS);
    // 輪は 2 周目から写す。前の周の土ぼこりが、頭のコマにも残っているように。
    this.t = move.loop ? move.seconds : 0;
    this.name = name;
    this.sample(0);
    for (let i = 0; i < count; i++) {
      if (i) this.step(1 / fps);
      yield i;
    }
  }

  /** 書き出すコマ数。輪は最後のコマが頭と重ならず、他は終わりの姿まで含む。 */
  length(name: string, fps: number): number {
    const { loop, seconds } = this.find(name);
    return Math.max(1, Math.round(seconds * fps) + (loop ? 0 : 1));
  }
}

export type { Batch, Body, Mask, Move, Pose, Stance };
