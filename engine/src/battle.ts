/**
 * 格闘キャラクターの骨格と肉付け：構え（Stance）→ 関節 → 頂点。WebGL を使わない純粋関数。
 *
 * 計算はすべて「体の座標」で行う。原点は skeleton.origin の足もと、x は前、y は上、単位はキャンバスのピクセル。
 * 左右どちら向きの絵も同じ式で動き、向きは最後に戻す。角度は 0 が真下、90 が前、180 が真上で、増える向きは反時計回り。
 */
import type { Rig, RigPart, Vec2 } from './types.ts';
import { clamp, deg, lerp, smooth } from './math.ts';

/** 絶対角で指定する骨。null（絵のまま）と数値の間は、絵の角度から補間する。 */
export const LIMBS = ['upper_N', 'lower_N', 'hand_N', 'weapon_N', 'upper_F', 'lower_F', 'hand_F', 'weapon_F'] as const;
type Limb = typeof LIMBS[number];
type Side2 = 'front' | 'back';

/**
 * 動作が操る数値。長さの単位は脚の長さ（もも + すね + 足首の高さ）、角度は度。すべて 0（目と不透明度は 1）で絵のまま。
 *
 * - x, y: 腰の移動（前、上）。spin: 全身の回転（+ = 後ろ宙返り）。turn: 縦の軸での回転。180 で逆を向く
 * - lean: 胴の前傾。arch: 背骨の曲げ（+ = 丸める、- = 反る）。head: 画面に対するうなずき（+ = 下を向く）
 * - roll: 肩を互い違いに上下させる（+ = 手前の肩が上）
 * - floor: 1 で、全身の一番低い所が地面から air の高さに来るよう上下させる。0 で y のまま。寝た姿と転倒用
 * - tail: 尾の付け根の回転（+ = 上）。tail_curl: 先へ行くほど増える曲がり（+ = 上へ巻く）
 * - upper_N など: 絶対角。d_upper_N など: 上から足す小さな角度
 * - foot_front_x, _y, _a: 絵の中で前にある足裏の、描かれた位置からのずれ（前、上）と角度（+ = つま先が上、- = かかとが上）
 * - hand_front_x, _y, _a と plant_front: 地面に着く手。plant が 1 なら足と同じように置き、0 なら上の絶対角に従う
 * - grab: 1 で、手前の手が鞘の柄をつかむ（weapon_sheathed の中心へ、ひじを下にして届かせる）
 * - over_N: 0.5 を超えると手前の腕と武器を、マントと頭より前に描く。draw: 0.5 以上で刃物を抜いている
 * - wind: 後ろ向きの風。trail_N, trail_F, trail_tail: 爪や刃と尾の軌跡。ghost: 残像。zzz, stars: 眠りと眩暈の印
 */
export type StanceKey =
  | 'x' | 'y' | 'spin' | 'turn' | 'lean' | 'arch' | 'head' | 'roll' | 'floor' | 'air' | 'tail' | 'tail_curl' | 'wind'
  | Limb | `d_${Limb}` | `foot_${Side2}_${'x' | 'y' | 'a'}` | `hand_${Side2}_${'x' | 'y' | 'a'}` | `plant_${Side2}`
  | 'eyes' | 'mouth' | 'grab' | 'over_N' | 'draw' | 'fade' | 'trail_N' | 'trail_F' | 'trail_tail' | 'ghost' | 'zzz' | 'stars';
export type Stance = Record<StanceKey, number>;

const SIDES: Side2[] = ['front', 'back'];
const ZERO: StanceKey[] = ['x', 'y', 'spin', 'turn', 'lean', 'arch', 'head', 'roll', 'floor', 'air', 'tail', 'tail_curl', 'wind',
  ...LIMBS, ...LIMBS.map((k) => `d_${k}` as const),
  ...SIDES.flatMap((s) => [`foot_${s}_x`, `foot_${s}_y`, `foot_${s}_a`, `hand_${s}_x`, `hand_${s}_y`, `hand_${s}_a`, `plant_${s}`] as const),
  'mouth', 'grab', 'over_N', 'draw', 'trail_N', 'trail_F', 'trail_tail', 'ghost', 'zzz', 'stars'];
/** 構えのすべての数値と、絵のままの値。腕の角度は絵ごとに違うので Body.drawn で上書きする。 */
export const STILL: Readonly<Stance> = Object.freeze({ ...Object.fromEntries(ZERO.map((k) => [k, 0])), eyes: 1, fade: 1 } as Stance);

/** どこに絵があるか。part.rect を cols x rows の升に等分し、0 は完全に透明。 */
export interface Mask { cols: number; rows: number; data: Uint8Array }

interface Rest { at: Vec2; tip: Vec2; parent: string | null; angle: number; length: number }
/** 動かした後の骨。turn は絵からの回転（ラジアン）。 */
export interface Joint { at: Vec2; tip: Vec2; turn: number }
export interface Posed {
  bones: Record<string, Joint>;
  /** 全身の中心。spin と turn はここを軸にする。 */
  middle: Vec2;
  /** turn による横の縮み。負なら裏返し。 */
  squash: number;
  stance: Stance;
}

export interface Mesh {
  /** パーツの絵の中での位置、0..1。 */
  uv: Float32Array;
  index: Uint16Array;
  count: number;
  /** 絵のままの位置（体の座標）。 */
  rest: Float32Array;
  /** 頂点ごとに、2 本目以降の骨へどれだけ従うか。 */
  weights: Float32Array;
  /** 布と尾だけ：揺れの軸に沿った位置（STATIONS 単位）と、軸からのずれ。 */
  along?: Float32Array;
  /** すそだけ：後ろ 0 .. 前 1 と、脚に従う強さ。 */
  hem?: Float32Array;
}

export interface Piece {
  id: string;
  part: RigPart;
  bones: string[];
  /** この絵の中での関節と、骨の角度。 */
  joints: Vec2[];
  angles: number[];
  /** 絵が別物のとき、体に合わせる倍率。 */
  scale: number;
  mesh: Mesh;
  /** 残像用の粗い網。 */
  ghost: Mesh;
  /** 揺れの軸。 */
  swing?: { line: Vec2[]; axis: Vec2; length: number; rigid: number };
  hub?: Vec2;
}

export interface Body {
  rig: Rig;
  sign: number;
  /** 脚の長さと、立ったときの身長。 */
  leg: number;
  height: number;
  bones: Record<string, Rest>;
  /** 絵の中で一番低い骨の高さ。手前の手足は、地面の線より少し下に描かれる。 */
  sole: number;
  drawn: Stance;
  /** 前にある足と手が、手前（N）か奥（F）か。 */
  front: { foot: 'N' | 'F'; hand: 'N' | 'F' };
  pieces: Piece[];
  /** 描くパーツの名前。 */
  has: Set<string>;
  /** 鞘に入った刃物の柄。 */
  handle?: Vec2;
  /** 地面に触れうる、体の輪郭の点。 */
  outline: { piece: Piece; rest: Float32Array; weights: Float32Array; count: number }[];
}

export const STATIONS = 16;
/** 頂点の配分。曲がるものに多く、骨 1 本に固定のものは四角 1 枚で足りる。全部で 1 体 700 以内。 */
const BUDGET: Record<string, number> = { arm: 76, leg: 88, torso: 44, skirt: 64, cape: 54, tail: 60, hair: 40, weapon_sheathed: 6 };
/** 揺れるもの：曲げに合わせて幅方向も回す割合。布は回すと折り重なるので、ほぼ横ずれだけにする。 */
const RIGID: Record<string, number> = { tail: 1, hair_back: 0.6, cape: 0.3, skirt: 0.12 };

export const kind = (id: string): string => id.split('@')[0].replace(/_[NF]$/, '');
export const isCloth = (id: string): boolean => id in RIGID;
export const angleOf = (x: number, y: number): number => Math.atan2(x, -y);
export const spinBy = (p: Vec2, a: number): Vec2 => {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
};
const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
export const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const about = (p: Vec2, c: Vec2, a: number): Vec2 => add(c, spinBy(sub(p, c), a));

export const bodySpace = (rig: Rig, p: Vec2): Vec2 => {
  const s = rig.skeleton!;
  return [(s.facing === 'left' ? -1 : 1) * (p[0] - s.origin), s.ground - p[1]];
};

/** 点から折れ線の一部（骨 from..to）までの距離。 */
function reach(p: Vec2, joints: Vec2[], ends: Vec2[], from: number, to: number): number {
  let best = Infinity;
  for (let i = from; i <= to; i++) {
    const a = joints[i], d = sub(ends[i], a), size = d[0] * d[0] + d[1] * d[1];
    const t = size > 0 ? clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / size, 0, 1) : 0;
    best = Math.min(best, Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t));
  }
  return best;
}

export function prepare(rig: Rig, masks: Map<string, Mask> = new Map()): Body {
  const skeleton = rig.skeleton;
  if (!skeleton) throw new Error('rig.json: no skeleton');
  for (const name of ['hips', 'torso', 'head']) if (!skeleton.bones[name]) throw new Error(`rig.json: the skeleton has no "${name}"`);
  const rest = (b: { at: Vec2; tip: Vec2 }, parent: string | null = null): Rest => {
    const at = bodySpace(rig, b.at), tip = bodySpace(rig, b.tip), d = sub(tip, at);
    return { at, tip, parent, angle: angleOf(d[0], d[1]), length: Math.hypot(d[0], d[1]) };
  };
  const bones: Record<string, Rest> = {};
  for (const [name, b] of Object.entries(skeleton.bones)) bones[name] = rest(b, b.parent);

  // ひざは前、ひじは後ろに曲がる。ほぼまっすぐな手足は計測の誤差で逆を向くので、線の反対側へ折り返す。
  for (const [a, b, c, side] of [['thigh', 'shin', 'foot', 1], ['upper', 'lower', 'hand', -1]] as const) for (const n of 'NF') {
    const top = bones[`${a}_${n}`], mid = bones[`${b}_${n}`], end = bones[`${c}_${n}`];
    if (!top || !mid || !end) continue;
    const d = sub(end.at, top.at), size = Math.hypot(d[0], d[1]) || 1;
    const off = ((mid.at[0] - top.at[0]) * -d[1] + (mid.at[1] - top.at[1]) * d[0]) / size;
    if (off * side < 0) mid.at = [mid.at[0] + 2 * off * d[1] / size, mid.at[1] - 2 * off * d[0] / size];
    // 骨の先は必ず次の関節に置く。測り方の違いで離れていると、曲げたときに関節が割れる。
    for (const [bone, tip] of [[top, mid.at], [mid, end.at]] as const) {
      bone.tip = [...tip];
      const v = sub(bone.tip, bone.at);
      bone.angle = angleOf(v[0], v[1]);
      bone.length = Math.hypot(v[0], v[1]);
    }
  }

  const legs = ['N', 'F'].filter((n) => bones[`thigh_${n}`] && bones[`shin_${n}`] && bones[`foot_${n}`]);
  const spine = Math.hypot(...sub(bones.torso.at, bones.hips.at)) + bones.torso.length;
  const bony = legs.reduce((sum, n) => sum + bones[`thigh_${n}`].length + bones[`shin_${n}`].length, 0) / Math.max(1, legs.length);
  // 足首の高さは、かかとの浮いていない足から読む。奥の足は遠近で高く描かれるので、つま先を地面とみなす。
  const ankle = Math.min(...legs.map((n) => Math.max(0, bones[`foot_${n}`].at[1] - Math.min(bones[`foot_${n}`].tip[1], n === 'N' ? 0 : Infinity))), Infinity);
  const leg = legs.length ? bony + (Number.isFinite(ankle) ? ankle : 0) : spine * 1.5;

  const pieces: Piece[] = [];
  const body: Body = {
    rig, sign: skeleton.facing === 'left' ? -1 : 1, leg, height: leg + spine + bones.head.length, bones, sole: Math.min(0, ...Object.values(bones).map((b) => b.tip[1])),
    drawn: { ...STILL }, front: { foot: 'N', hand: 'N' }, pieces, has: new Set(rig.parts.map((p) => p.id)), outline: [],
  };
  const lead = (bone: string): 'N' | 'F' => ((bones[`${bone}_F`]?.tip[0] ?? -Infinity) > (bones[`${bone}_N`]?.tip[0] ?? -Infinity) ? 'F' : 'N');
  body.front = { foot: lead('foot'), hand: lead('hand') };

  // 抜いた刃物と握った腕は別の絵から来る。握りの位置は、その絵の手から測って今の手に移す。
  const drawn = rig.parts.find((p) => p.id === 'arm_N@draw'), blade = rig.parts.find((p) => p.id === 'weapon_N');
  let drawScale = 1;
  if (drawn?.rest?.upper_N && drawn.rest.lower_N && bones.upper_N && bones.lower_N) {
    const size = rest(drawn.rest.upper_N).length + rest(drawn.rest.lower_N).length;
    drawScale = clamp((bones.upper_N.length + bones.lower_N.length) / Math.max(1, size), 0.75, 1.35);
  }
  if (blade?.rest?.weapon_N) {
    const w = rest(blade.rest.weapon_N), h = blade.rest.hand_N && bones.hand_N ? rest(blade.rest.hand_N) : null;
    const turn = h ? wrap(bones.hand_N.angle - h.angle) : 0;
    const at = h ? add(bones.hand_N.at, spinBy(sub(w.at, h.at), turn).map((v) => v * drawScale) as Vec2) : w.at;
    const tip = add(at, spinBy(sub(w.tip, w.at), turn).map((v) => v * drawScale) as Vec2), d = sub(tip, at);
    bones.weapon_N = { at, tip, parent: 'hand_N', angle: angleOf(d[0], d[1]), length: Math.hypot(d[0], d[1]) };
  }
  const sheathed = rig.parts.find((p) => p.id === 'weapon_sheathed');
  if (sheathed) body.handle = bodySpace(rig, [sheathed.rect[0] + sheathed.rect[2] / 2, sheathed.rect[1] + sheathed.rect[3] / 2]);
  for (const name of LIMBS) if (bones[name]) body.drawn[name] = (bones[name].angle * 180) / Math.PI;
  if (skeleton.style === 'beast') body.drawn.plant_front = body.drawn.plant_back = 1;

  for (const part of rig.parts) {
    const names = (part.bones ?? []).filter((n) => bones[n]);
    if (!names.length) names.push('hips');
    const own = names.map((n) => (part.rest?.[n] ? rest(part.rest[n]) : bones[n]));
    const scale = part.rest && (part.id === 'arm_N@draw' || part.id === 'weapon_N') ? drawScale : 1;
    const piece = { id: part.id, part, bones: names, joints: own.map((b) => b.at), angles: own.map((b) => b.angle), scale } as Piece;
    const mask = masks.get(part.id);
    if (isCloth(part.id)) piece.swing = axisOf(rig, part, mask, bones);
    if (part.id === 'skirt') piece.hub = bones.thigh_N && bones.thigh_F
      ? [(bones.thigh_N.at[0] + bones.thigh_F.at[0]) / 2, (bones.thigh_N.at[1] + bones.thigh_F.at[1]) / 2] : [...bones.hips.at];
    const ends = own.map((b) => b.tip);
    const budget = BUDGET[part.id] ?? BUDGET[kind(part.id)] ?? BUDGET[part.id.split('_')[0]] ?? 4;
    piece.mesh = weave(rig, piece, ends, mask, names.length > 1 || piece.swing ? budget : Math.min(budget, 6));
    piece.ghost = weave(rig, piece, ends, mask, names.length > 1 || piece.swing ? budget * 0.42 : 4);
    pieces.push(piece);
    if (/^(arm|leg|torso|head)/.test(part.id)) body.outline.push(outlineOf(rig, piece, ends, mask));
  }
  return body;
}

/** 揺れの軸：付け根から先へ。尾は太さの中心をたどる曲線にし、大きく巻いても折り重ならないようにする。 */
function axisOf(rig: Rig, part: RigPart, mask: Mask | undefined, bones: Record<string, Rest>): Piece['swing'] {
  const [x, y, w, h] = part.rect;
  const hips = rig.skeleton!.bones.hips.at;
  const right = x + w / 2 > hips[0];
  const root = part.pivot ?? (part.id === 'tail' ? [right ? x : x + w, clamp(hips[1], y, y + h)] : [x + w / 2, y]) as Vec2;
  const end = part.tip ?? (part.id === 'tail' ? [right ? x + w : x, y + h * 0.35] : [root[0], y + h]) as Vec2;
  const a = bodySpace(rig, root), d = sub(bodySpace(rig, end), a), length = Math.max(1, Math.hypot(d[0], d[1]));
  const axis: Vec2 = [d[0] / length, d[1] / length], side: Vec2 = [-axis[1], axis[0]];
  const drift = new Float64Array(STATIONS + 1);
  if (part.id === 'tail' && mask) {
    const sum = new Float64Array(STATIONS + 1), n = new Float64Array(STATIONS + 1);
    for (let r = 0; r < mask.rows; r++) for (let c = 0; c < mask.cols; c++) {
      if (!mask.data[r * mask.cols + c]) continue;
      const p = sub(bodySpace(rig, [x + w * (c + 0.5) / mask.cols, y + h * (r + 0.5) / mask.rows]), a);
      const s = Math.round((p[0] * axis[0] + p[1] * axis[1]) / length * STATIONS);
      if (s < 0 || s > STATIONS) continue;
      sum[s] += p[0] * side[0] + p[1] * side[1];
      n[s]++;
    }
    let last = 0;
    for (let i = 0; i <= STATIONS; i++) last = drift[i] = n[i] ? sum[i] / n[i] : last;
    for (let pass = 0; pass < 3; pass++) for (let i = 1; i < STATIONS; i++) drift[i] = (drift[i - 1] + 2 * drift[i] + drift[i + 1]) / 4;
  }
  const line = Array.from(drift, (off, i): Vec2 => {
    const t = (i / STATIONS) * length;
    return [a[0] + axis[0] * t + side[0] * off, a[1] + axis[1] * t + side[1] * off];
  });
  return { line, axis, length, rigid: RIGID[part.id] };
}

/** 関節をまたぐ重み。前後の骨への距離の差で決めるので、深く折れて描かれた脚でも、ももとすねを取り違えない。 */
function weigh(p: Vec2, joints: Vec2[], ends: Vec2[], out: Float32Array, at: number): void {
  const n = joints.length;
  for (let j = 1; j < n; j++) {
    const before = reach(p, joints, ends, 0, j - 1), after = reach(p, joints, ends, j, n - 1);
    const size = (i: number) => Math.hypot(ends[i][0] - joints[i][0], ends[i][1] - joints[i][1]);
    // 腰の骨は短いので、胴は長い方に合わせて広く曲げる。
    const r = 0.36 * (n === 2 && j === 1 ? Math.max(size(0), size(1)) : Math.min(size(j - 1), size(j)));
    out[at + j - 1] = smooth(0.5 + (before - after) / (2 * Math.max(1, r)));
  }
}

/** パーツに網をかける。絵のない升は捨て、頂点がおよそ budget 個になる細かさを探す。 */
function weave(rig: Rig, piece: Piece, ends: Vec2[], mask: Mask | undefined, budget: number): Mesh {
  const [x, y, w, h] = piece.part.rect;
  const filled = (u0: number, v0: number, u1: number, v1: number): boolean => {
    if (!mask) return true;
    const c1 = Math.min(mask.cols - 1, Math.floor(u1 * mask.cols + 0.5)), r1 = Math.min(mask.rows - 1, Math.floor(v1 * mask.rows + 0.5));
    for (let r = Math.max(0, Math.floor(v0 * mask.rows - 0.5)); r <= r1; r++) {
      for (let c = Math.max(0, Math.floor(u0 * mask.cols - 0.5)); c <= c1; c++) if (mask.data[r * mask.cols + c]) return true;
    }
    return false;
  };
  const cells = (cols: number, rows: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (filled(c / cols, r / rows, (c + 1) / cols, (r + 1) / rows)) out.push([c, r]);
    return out;
  };
  const corners = (list: [number, number][], cols: number) => new Set(list.flatMap(([c, r]) => {
    const i = r * (cols + 1) + c;
    return [i, i + 1, i + cols + 1, i + cols + 2];
  }));
  let cols = 1, rows = 1, kept = cells(1, 1);
  for (let k = 2; k < 40; k++) {
    const size = Math.max(w, h) / k;
    const c = Math.max(1, Math.round(w / size)), r = Math.max(1, Math.round(h / size));
    const list = cells(c, r);
    if (corners(list, c).size > budget) break;
    [cols, rows, kept] = [c, r, list];
  }
  if (!kept.length) kept = [[0, 0]];

  const at = new Map<number, number>(), order: [number, number][] = [];
  const vertex = (c: number, r: number): number => {
    const key = r * (cols + 1) + c;
    if (!at.has(key)) { at.set(key, order.length); order.push([c, r]); }
    return at.get(key)!;
  };
  const index: number[] = [];
  for (const [c, r] of kept) {
    const [a, b, d, e] = [vertex(c, r), vertex(c + 1, r), vertex(c, r + 1), vertex(c + 1, r + 1)];
    index.push(a, b, d, b, e, d);
  }
  const count = order.length, extra = piece.bones.length - 1;
  const mesh: Mesh = { uv: new Float32Array(count * 2), index: new Uint16Array(index), count, rest: new Float32Array(count * 2), weights: new Float32Array(count * extra) };
  if (piece.swing) mesh.along = new Float32Array(count * 3);
  if (piece.hub) mesh.hem = new Float32Array(count * 2);
  order.forEach(([c, r], i) => {
    const u = c / cols, v = r / rows, p = bodySpace(rig, [x + w * u, y + h * v]);
    mesh.uv.set([u, v], i * 2);
    mesh.rest.set(p, i * 2);
    if (extra) weigh(p, piece.joints, ends, mesh.weights, i * extra);
    if (piece.swing) {
      const { line, axis, length } = piece.swing;
      const t = clamp(((p[0] - line[0][0]) * axis[0] + (p[1] - line[0][1]) * axis[1]) / length, 0, 1) * STATIONS;
      const k = Math.min(STATIONS - 1, Math.floor(t)), f = t - k;
      mesh.along!.set([t, p[0] - lerp(line[k][0], line[k + 1][0], f), p[1] - lerp(line[k][1], line[k + 1][1], f)], i * 3);
    }
  });
  if (piece.hub) hem(piece, mesh);
  return mesh;
}

/** すその頂点が、前の脚と後ろの脚のどちらに従うか。 */
function hem(piece: Piece, mesh: Mesh): void {
  const [hx, hy] = piece.hub!;
  let low = Infinity;
  for (let i = 0; i < mesh.count; i++) low = Math.min(low, mesh.rest[i * 2 + 1]);
  const drop = Math.max(1, hy - low);
  const turn = (i: number) => angleOf(mesh.rest[i * 2] - hx, Math.min(mesh.rest[i * 2 + 1] - hy, -drop * 0.25));
  let back = Infinity, front = -Infinity;
  for (let i = 0; i < mesh.count; i++) {
    if (mesh.rest[i * 2 + 1] > hy - drop * 0.45) continue;
    back = Math.min(back, turn(i));
    front = Math.max(front, turn(i));
  }
  for (let i = 0; i < mesh.count; i++) {
    mesh.hem![i * 2] = front > back ? clamp((turn(i) - back) / (front - back), 0, 1) : 0.5;
    mesh.hem![i * 2 + 1] = smooth((hy + drop * 0.05 - mesh.rest[i * 2 + 1]) / (drop * 0.7));
  }
}

/** 骨ごとに、絵の輪郭から 16 方向へ一番出ている点を選ぶ。寝た姿を地面に着けるのに使う。 */
function outlineOf(rig: Rig, piece: Piece, ends: Vec2[], mask: Mask | undefined): Body['outline'][number] {
  const [x, y, w, h] = piece.part.rect, n = piece.bones.length;
  const { cols, rows, data } = mask ?? { cols: 1, rows: 1, data: new Uint8Array([1]) };
  const best = new Map<number, { score: number; p: Vec2; w: Float32Array }>();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (!data[r * cols + c]) continue;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const p = bodySpace(rig, [x + w * (c + i) / cols, y + h * (r + j) / rows]), weights = new Float32Array(n - 1);
      weigh(p, piece.joints, ends, weights, 0);
      const bone = weights.reduce((sum, v) => sum + (v > 0.5 ? 1 : 0), 0);
      for (let k = 0; k < 16; k++) {
        const score = p[0] * Math.cos(k * Math.PI / 8) + p[1] * Math.sin(k * Math.PI / 8), old = best.get(bone * 16 + k);
        if (!old || score > old.score) best.set(bone * 16 + k, { score, p, w: weights });
      }
    }
  }
  const list = [...new Map([...best.values()].map((b) => [b.p.join(), b])).values()];
  return { piece, count: list.length, rest: new Float32Array(list.flatMap((b) => b.p)), weights: new Float32Array(list.flatMap((b) => [...b.w])) };
}

/** 2 本の骨で点に届かせる。side はひざが前（+1）、ひじが後ろ（-1）。届かなければ、まっすぐ伸ばして近づける。 */
export function bendTo(from: Vec2, to: Vec2, a: number, b: number, side: number): [number, number] {
  const d = sub(to, from);
  const far = clamp(Math.hypot(d[0], d[1]), Math.abs(a - b) + 0.001 * (a + b), a + b);
  const line = angleOf(d[0], d[1]);
  const first = line + side * Math.acos(clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1));
  const elbow = [Math.sin(first) * a, -Math.cos(first) * a];
  return [first, angleOf(Math.sin(line) * far - elbow[0], -Math.cos(line) * far - elbow[1])];
}

const point = (at: Vec2, angle: number, length: number): Vec2 => [at[0] + Math.sin(angle) * length, at[1] - Math.cos(angle) * length];

/** 構え → 関節の位置。骨の長さは変わらない。 */
export function solve(body: Body, s: Stance): Posed {
  const { bones: rest, leg } = body, beast = body.rig.skeleton!.style === 'beast';
  const out: Record<string, Joint> = {};
  const set = (name: string, at: Vec2, turn: number) => {
    const b = rest[name];
    out[name] = { at, tip: point(at, b.angle + turn, b.length), turn };
  };
  /** 親の骨に固定された点。 */
  const on = (parent: string, p: Vec2): Vec2 => add(out[parent].at, spinBy(sub(p, rest[parent].at), out[parent].turn));

  // 四つんばいは腰ごと傾き、立ち姿は主に腰から上が傾く。背骨の曲げは腰と胸で逆に回す。
  const lean = deg(s.lean), arch = deg(s.arch);
  set('hips', [rest.hips.at[0] + s.x * leg, rest.hips.at[1] + s.y * leg], -lean * (beast ? 0.88 : 0.4) + arch * 0.5);
  set('torso', on('hips', rest.torso.at), -lean - arch * 0.5);
  set('head', on('torso', rest.head.at), -deg(s.head));

  for (const n of ['N', 'F'] as const) {
    const roll = s.roll * leg * (n === 'N' ? 1 : -1);
    const limb = (names: readonly [string, string, string], side: number, at: Vec2, plant: number, spot: Side2, what: 'foot' | 'hand') => {
      const [a, b, c] = names.map((name) => rest[name]);
      // かかとが浮けばつま先、つま先が浮けばかかとを軸に回る。手は指先が軸。
      const tilt = deg(s[`${what}_${spot}_a`]);
      const contact: Vec2 = what === 'foot' && tilt > 0 ? [c.at[0] - c.length * 0.15, c.tip[1]] : c.tip;
      const goal = add(about(c.at, contact, tilt), [s[`${what}_${spot}_x`] * leg, s[`${what}_${spot}_y`] * leg]);
      const [p, q] = plant > 0 ? bendTo(at, goal, a.length, b.length, side) : [0, 0];
      const free = what === 'hand';
      // 置いた手と、角度で動かす手の間は、角度で混ぜる。位置で混ぜると骨が縮む。
      const mix = (key: string, bone: Rest, planted: number): number => {
        const own = free ? deg(s[key as Limb]) : planted;
        return own + wrap(planted - own) * plant - bone.angle + (free ? deg(s[`d_${key as Limb}`]) : 0);
      };
      const turns = [mix(names[0], a, p), mix(names[1], b, q), mix(names[2], c, c.angle + tilt)];
      if (names[0] === 'upper_N' && s.grab > 0 && body.handle) {
        // 握りの中心が柄に重なる手首の位置を求める。
        const grip: Vec2 = rest.weapon_N ? sub(rest.weapon_N.at, c.at) : [(c.tip[0] - c.at[0]) * 0.6, (c.tip[1] - c.at[1]) * 0.6];
        const pair = bendTo(at, sub(on('torso', body.handle), spinBy(grip, turns[2])), a.length, b.length, 1);
        [a, b].forEach((bone, i) => { turns[i] += wrap(pair[i] - bone.angle - turns[i]) * clamp(s.grab, 0, 1); });
      }
      const lay = () => {
        set(names[0], at, turns[0]);
        set(names[1], out[names[0]].tip, turns[1]);
        set(names[2], out[names[1]].tip, turns[2]);
        const w = names[0].replace('upper', 'weapon') as Limb;
        if (free && rest[w]) set(w, on(names[2], rest[w].at), deg(s[w] + s[`d_${w}`]) - rest[w].angle);
      };
      lay();
      if (!free || s.floor > 0) return;
      // 低い姿勢で腕を振っても、手と刃は地面に潜らない。潜る分だけ、ひじを曲げて手首を上げる。
      const w = names[0].replace('upper', 'weapon'), blade = rest[w] && shown(body, s, w) ? out[w].tip[1] : Infinity;
      const level = 1 - smooth(Math.abs(wrap(deg(s.spin))) * 4);
      const deep = (Math.min(0, c.tip[1]) - Math.min(out[names[2]].tip[1], out[names[2]].at[1], blade)) * level;
      if (deep <= 0) return;
      const wrist = out[names[2]].at, d = sub(wrist, at), v = sub(out[names[1]].at, at);
      const pair = bendTo(at, [wrist[0], wrist[1] + deep], a.length, b.length, d[0] * v[1] - d[1] * v[0] > 0 ? 1 : -1);
      turns[0] = pair[0] - a.angle;
      turns[1] = pair[1] - b.angle;
      lay();
    };
    if (rest[`upper_${n}`] && rest[`lower_${n}`] && rest[`hand_${n}`]) {
      const spot = body.front.hand === n ? 'front' : 'back';
      const at = add(on('torso', rest[`upper_${n}`].at), spinBy([0, roll], out.torso.turn));
      limb([`upper_${n}`, `lower_${n}`, `hand_${n}`], -1, at, clamp(s[`plant_${spot}`], 0, 1), spot, 'hand');
    }
    if (rest[`thigh_${n}`] && rest[`shin_${n}`] && rest[`foot_${n}`]) {
      const spot = body.front.foot === n ? 'front' : 'back';
      limb([`thigh_${n}`, `shin_${n}`, `foot_${n}`], 1, add(on('hips', rest[`thigh_${n}`].at), [0, -roll * 0.5]), 1, spot, 'foot');
    }
  }

  const middle: Vec2 = [(out.hips.at[0] + out.torso.tip[0]) / 2, (out.hips.at[1] + out.torso.tip[1]) / 2];
  const spin = deg(s.spin);
  if (spin) for (const j of Object.values(out)) {
    j.at = about(j.at, middle, spin);
    j.tip = about(j.tip, middle, spin);
    j.turn += spin;
  }
  const flat = Math.cos(deg(s.turn));
  const posed: Posed = { bones: out, middle, squash: Math.abs(flat) < 0.2 ? (flat < 0 ? -0.2 : 0.2) : flat, stance: s };
  if (s.floor > 0) {
    const low = lowest(body, posed);
    lift(posed, Math.max(low, body.sole) * (1 - Math.min(1, s.floor)) - low + s.air * leg);
  } else if (spin) {
    // 前転で手足が地面に当たるときは、その分だけ全身が浮く。
    const low = Math.min(...Object.values(out).map((j) => j.tip[1]));
    if (low < body.sole) lift(posed, body.sole - low);
  }
  return posed;
}

function lift(posed: Posed, by: number): void {
  posed.middle = [posed.middle[0], posed.middle[1] + by];
  for (const j of Object.values(posed.bones)) { j.at = [j.at[0], j.at[1] + by]; j.tip = [j.tip[0], j.tip[1] + by]; }
}

/** 体（布と尾を除く）の一番低い点の高さ。 */
export function lowest(body: Body, posed: Posed): number {
  let low = Infinity;
  for (const o of body.outline) {
    if (!shown(body, posed.stance, o.piece.id)) continue;
    const at = placer(body, o.piece, posed);
    for (let i = 0; i < o.count; i++) low = Math.min(low, at(o.rest[i * 2], o.rest[i * 2 + 1], o.weights, i)[1]);
  }
  return Number.isFinite(low) ? low : 0;
}

/** 今の構えで、このパーツを描くか。抜刀と、目と口の絵は一瞬で切り替える。 */
export function shown(body: Body, s: Stance, id: string): boolean {
  const out = s.draw >= 0.5 && body.has.has('weapon_N');
  switch (id) {
    case 'eyes_shut': return s.eyes < 0.5;
    case 'mouth_open': return s.mouth > 0.35;
    case 'weapon_sheathed': return !out;
    case 'weapon_N': return out || !body.has.has('weapon_sheathed');
    case 'arm_N@draw': return out;
    case 'arm_N': return !(out && body.has.has('arm_N@draw'));
    default: return true;
  }
}

/**
 * パーツの点を今の骨に乗せる関数。先の関節から順に、重みの分だけ関節を中心に回す。
 * 行列を混ぜる方法と違って、曲げた袖やひざが細くつぶれない。
 */
function placer(body: Body, piece: Piece, posed: Posed) {
  const { bones, joints, angles, scale } = piece, n = bones.length, extra = n - 1;
  const root = joints[0], base = posed.bones[bones[0]].at;
  const turns = bones.map((name, i) => posed.bones[name].turn + body.bones[name].angle - angles[i]);
  // 揺れや向きが 180 度をまたいでも、関節は近い方へ曲げる。
  const bends = turns.map((t, i) => (i ? wrap(t - turns[i - 1]) : t));
  const c0 = Math.cos(bends[0]), s0 = Math.sin(bends[0]);
  // 別の絵の腕は骨の長さが少し違うので、関節のずれを重みで配って、手を手首の上に戻す。
  const gaps: Vec2[] = [];
  if (piece.part.rest && extra) {
    let at: Vec2 = [...base], turn = 0;
    for (let j = 1; j < n; j++) {
      turn += bends[j - 1];
      at = add(at, spinBy([(joints[j][0] - joints[j - 1][0]) * scale, (joints[j][1] - joints[j - 1][1]) * scale], turn));
      gaps.push(sub(posed.bones[bones[j]].at, at));
    }
  }
  return (x: number, y: number, weights: Float32Array, i: number): Vec2 => {
    for (let j = extra; j > 0; j--) {
      const a = bends[j] * weights[i * extra + j - 1];
      if (!a) continue;
      const c = Math.cos(a), s = Math.sin(a), [jx, jy] = joints[j], dx = x - jx, dy = y - jy;
      x = jx + dx * c - dy * s;
      y = jy + dx * s + dy * c;
    }
    const dx = (x - root[0]) * scale, dy = (y - root[1]) * scale;
    x = base[0] + dx * c0 - dy * s0;
    y = base[1] + dx * s0 + dy * c0;
    for (let j = 0; j < gaps.length; j++) {
      const w = weights[i * extra + j];
      const px = j ? gaps[j - 1][0] : 0, py = j ? gaps[j - 1][1] : 0;
      x += (gaps[j][0] - px) * w;
      y += (gaps[j][1] - py) * w;
    }
    return [x, y];
  };
}

/** 揺れるパーツの、付け根から先まで STATIONS + 1 か所での曲がり（ラジアン）。 */
export type Bend = ArrayLike<number>;

/** 揺れの軸を曲げた線。長さは変わらない。 */
function bent(line: Vec2[], bend: Bend): Vec2[] {
  const out = [line[0]];
  for (let i = 0; i < STATIONS; i++) out.push(add(out[i], spinBy(sub(line[i + 1], line[i]), (bend[i] + bend[i + 1]) / 2)));
  return out;
}

/** 揺れるパーツの先の位置。尾の軌跡に使う。 */
export function tipOf(body: Body, piece: Piece, posed: Posed, bend: Bend): Vec2 {
  const at = bent(piece.swing!.line, bend)[STATIONS];
  const p = placer(body, piece, posed)(at[0], at[1], new Float32Array(piece.bones.length - 1), 0);
  return [p[0], Math.max(0, p[1])];
}

/** 網の全頂点を動かす。`bend` は布と尾だけに渡す。結果は体の座標。 */
export function skin(body: Body, piece: Piece, mesh: Mesh, posed: Posed, bend?: Bend): Float32Array {
  const out = new Float32Array(mesh.count * 2);
  const at = placer(body, piece, posed), { swing } = piece;
  const { middle, squash } = posed;
  const line = swing && bend && bent(swing.line, bend);
  const legs = piece.hub ? strides(body, posed) : null;
  const soft = body.leg * 0.035;
  for (let i = 0; i < mesh.count; i++) {
    let x = mesh.rest[i * 2], y = mesh.rest[i * 2 + 1];
    let sx = 0, sy = 0;
    if (line) {
      const t = mesh.along![i * 3], k = Math.min(STATIONS - 1, Math.floor(t)), f = t - k;
      const dx = mesh.along![i * 3 + 1], dy = mesh.along![i * 3 + 2], a = lerp(bend![k], bend![k + 1], f) * swing!.rigid;
      const c = Math.cos(a), s = Math.sin(a);
      sx = lerp(line[k][0], line[k + 1][0], f) + dx * c - dy * s - x;
      sy = lerp(line[k][1], line[k + 1][1], f) + dx * s + dy * c - y;
    }
    if (legs) {
      const a = lerp(legs[0], legs[1], mesh.hem![i * 2]) * mesh.hem![i * 2 + 1];
      const c = Math.cos(a), s = Math.sin(a), dx = x - piece.hub![0], dy = y - piece.hub![1];
      x = piece.hub![0] + dx * c - dy * s;
      y = piece.hub![1] + dx * s + dy * c;
    }
    const p = at(x + sx, y + sy, mesh.weights, i);
    // 布と尾は地面を突き抜けず、上に横たわる。もともと地面に届いている裾は、そのままにする。
    const low = Math.min(soft, mesh.rest[i * 2 + 1]);
    if (swing && p[1] < low) p[1] = low > 0 ? low * Math.exp((p[1] - low) / low) : low;
    out[i * 2] = middle[0] + (p[0] - middle[0]) * squash;
    out[i * 2 + 1] = p[1];
  }
  return out;
}

/** 前のすそは前にある方のももに、後ろのすそは後ろにある方のももに従う。絵からの回転を [後ろ, 前] で返す。 */
function strides(body: Body, posed: Posed): [number, number] {
  const names = ['thigh_N', 'thigh_F'].filter((n) => posed.bones[n]);
  if (!names.length) return [0, 0];
  const hips = posed.bones.hips.turn;
  const was = names.map((n) => body.bones[n].angle), now = names.map((n, i) => was[i] + wrap(posed.bones[n].turn - hips));
  const front = clamp(Math.max(...now) - Math.max(...was), -1.1, 1.7), back = clamp(Math.min(...now) - Math.min(...was), -1.5, 1.1);
  // 両脚がそろうと前後のすそが入れ替わって折れるので、すぼまる量に限りを付ける。
  const pinch = Math.min(0, front - back + 0.7) / 2;
  return [(back + pinch) * 0.92, (front - pinch) * 0.92];
}

/** 描く順。over_N のときは手前の腕と武器を、頭とマントの上に移す。 */
export function layered(body: Body, s: Stance): Piece[] {
  const list = body.pieces.filter((p) => shown(body, s, p.id));
  if (s.over_N <= 0.5) return list;
  const arm = (p: Piece) => p.id === 'arm_N' || p.id === 'arm_N@draw' || p.id === 'weapon_N';
  return [...list.filter((p) => !arm(p)), ...list.filter(arm)];
}

/** 体の座標の点に、turn の縮みをかける。軌跡や印を体とそろえるため。 */
export const placed = (posed: Posed, p: Vec2): Vec2 => [posed.middle[0] + (p[0] - posed.middle[0]) * posed.squash, p[1]];

/** 軸の先にかかる力。重力と風が、揺れの軸をどちらへ回すか（反時計回りが +）。 */
export function pull(axis: Vec2, home: Vec2, gravity: number, wind: number): number {
  return gravity * (home[0] - axis[0]) + wind * axis[1];
}
