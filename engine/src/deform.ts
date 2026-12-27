/**
 * 頂点の変形。リグとポーズだけで決まる純粋関数で、WebGL を使わないので単体テストできる。
 *
 * 各頂点の順番：自身の動き（まばたき、視線、口）→ 髪の揺れ → 頭 → 体。
 */
import type { Params, Rig, RigPart, Vec2 } from './types.ts';
import type { Chain } from './physics.ts';
import { clamp, deg, lerp, ramp, smooth } from './math.ts';

/** スライダー値 30 のときの頭の回転量。これを超えると、平面の絵は頭に見えなくなる。 */
const TURN = deg(27);
const NOD = deg(20);
/** 頭の表面のふくらみ：中心の奥行き（頭の半径単位）と、減り方の速さ。 */
const BULGE = 0.82;
const FALLOFF = 0.82;

export interface Pose {
  sinX: number; cosX: number; sinY: number; cosY: number; sinZ: number; cosZ: number;
  lean: number; shift: number; breath: number; bow: number; hop: number;
}

export function makePose(p: Params): Pose {
  const yaw = (p.headX / 30) * TURN;
  const pitch = (p.headY / 30) * NOD;
  const roll = deg(p.headZ) * 0.6;
  return {
    sinX: Math.sin(yaw), cosX: Math.cos(yaw), sinY: Math.sin(pitch), cosY: Math.cos(pitch),
    sinZ: Math.sin(roll), cosZ: Math.cos(roll),
    lean: deg(p.bodyZ), shift: p.bodyX / 10, breath: p.breath, bow: p.bow, hop: p.hop,
  };
}

const HEAD_ROLES = new Set([
  'back_hair', 'face', 'ear', 'nose', 'eye_white', 'iris', 'highlight', 'lash_upper', 'lash_lower', 'lash_shut', 'lash_smile',
  'brow', 'mouth_line', 'mouth_inside', 'hair_side', 'hair_front', 'ahoge', 'headwear',
]);
export const isHeadPart = (part: RigPart): boolean => HEAD_ROLES.has(part.role);

/** 頭の表面からの既定の距離（頭の半径単位）。 */
const DEPTH: Partial<Record<RigPart['role'], number>> = {
  back_hair: -0.55, ear: -0.35, nose: 0.12, hair_front: 0.14, hair_side: 0.02, ahoge: 0.05,
  headwear: 0.16, brow: 0.03, tail: 0,
};

/** 胴体：腰を中心に傾き、上ほど大きく動き、呼吸で持ち上がる。 */
export function bodyPoint(rig: Rig, pose: Pose, x: number, y: number): Vec2 {
  const { hips, neck, head } = rig.anchors;
  const span = Math.max(1, hips[1] - neck[1]);
  const up = clamp((hips[1] - y) / span, 0, 1);
  const weight = smooth(up);
  const chest = Math.exp(-(((up - 0.72) / 0.3) ** 2));
  const r = head.radius[0];
  // 重心は足裏から移るので、胴体だけがずれず、脚も体と一緒に傾く。
  const floor = rig.canvas[1];
  const above = smooth((floor - y) / Math.max(1, floor - neck[1]));
  const px = x + pose.shift * r * 0.22 * above + (x - neck[0]) * 0.012 * chest * pose.breath;
  const py = y - pose.breath * r * 0.045 * weight + pose.bow * r * 0.36 * weight - pose.hop * r * 0.09 * above;
  const a = pose.lean * weight;
  const c = Math.cos(a), s = Math.sin(a);
  const dx = px - hips[0], dy = py - hips[1];
  return [hips[0] + dx * c - dy * s, hips[1] + dx * s + dy * c];
}

/** 平面の絵を、丸い頭に描かれているかのように回す。首の傾きと体の動きより前に行う。 */
export function turnHead(rig: Rig, pose: Pose, x: number, y: number, depth: number, eye?: RigPart['side']): Vec2 {
  const { center, radius } = rig.anchors.head;
  const [rx, ry] = radius;
  const u = (x - center[0]) / rx;
  const v = (y - center[1]) / ry;
  // 眼窩の奥行きは目の中心に寄せる。白目、瞳、まつ毛を同じ面に載せ、奥の目のつぶれを防ぐ。
  const anchor = eye && rig.anchors.eyes[eye];
  const a = anchor ? lerp((anchor.center[0] - center[0]) / rx, u, 0.46) : u;
  const b = anchor ? lerp((anchor.center[1] - center[1]) / ry, v, 0.65) : v;
  const z = (BULGE * Math.exp(-FALLOFF * (a * a + b * b)) + depth) * rx;
  const dx = x - center[0], dy = y - center[1];
  return [center[0] + dx * pose.cosX + z * pose.sinX, center[1] + dy * pose.cosY - z * pose.sinY];
}

/** 首を中心に傾けたあと、1 つの固まりとして胴体に乗る。 */
export function carryHead(rig: Rig, pose: Pose, x: number, y: number, neckBase?: Vec2): Vec2 {
  const { neck } = rig.anchors;
  const base = neckBase ?? bodyPoint(rig, pose, neck[0], neck[1]);
  const c0 = Math.cos(pose.lean), s0 = Math.sin(pose.lean);
  const dx = x - neck[0], dy = y - neck[1];
  const rx = dx * pose.cosZ - dy * pose.sinZ;
  const ry = dx * pose.sinZ + dy * pose.cosZ;
  return [base[0] + rx * c0 - ry * s0, base[1] + rx * s0 + ry * c0];
}

/** 画面上での頭の合計回転。 */
export const headRoll = (pose: Pose): number => Math.atan2(pose.sinZ, pose.cosZ) + pose.lean;

function eyeLocal(rig: Rig, part: RigPart, p: Params, x: number, y: number): Vec2 {
  const eye = part.side ? rig.anchors.eyes[part.side] : undefined;
  if (!eye) return [x, y];
  const open = clamp(part.side === 'L' ? p.eyeL : p.eyeR, 0, 1.15);
  const [cx, cy] = eye.center;
  const [hw, hh] = eye.half;
  const u = clamp((x - cx) / hw, -1.4, 1.4);
  const arch = u * u;
  // まぶたの線：開いた時（上に弧）と閉じた時。笑顔では上向きの弧に閉じる。
  const openLine = cy - hh * (1 - 0.55 * arch);
  const shutLine = lerp(cy + hh * (0.62 - 0.35 * arch), cy + hh * (0.1 + 0.45 * arch), p.smileEyes);
  // 目尻は上下のまぶたが合う所なのでほとんど動かず、上下のまつ毛がつながったままになる。
  const outer = part.swap ? ramp(0.25, 1.15, part.side === 'L' ? u : -u) : 0;
  // 閉じ目の絵に切り替わる直前までに上下の縁を寄せる。
  const gap = part.swap ? clamp((open - 0.2) / 0.8, 0, 1.15) : open;
  const lid = lerp(lerp(shutLine, openLine, gap), openLine, outer * 0.35);
  const lower = hh * (0.22 * p.smileEyes + 0.19 * (1 - gap)) * Math.max(0, 1 - 0.45 * arch);
  switch (part.role) {
    case 'lash_upper':
      return [x, y + (lid - openLine)];
    case 'lash_shut':
    case 'lash_smile':
      return [x, y - hh * 0.7 * open]; // まぶたと一緒に下りてくる
    case 'lash_lower':
      return [x, y - lower];
    case 'eye_white': {
      // まぶたと下の縁の間にすべてを収める。瞳はこの形で切り抜かれる。
      const floor = cy + hh * 1.1;
      if (y >= floor) return [x, y - lower];
      return [x, floor - lower - ((floor - y) / Math.max(1, floor - openLine)) * Math.max(0.5, floor - lower - lid)];
    }
    case 'iris':
      return [x + p.gazeX * hw * 0.34, y - p.gazeY * hh * 0.26];
    case 'highlight':
      // 光源は顔と回転しないので、ハイライトは瞳の動きに少し遅れる。
      return [x + (p.gazeX * 0.26 - p.headX / 30 * 0.07) * hw,
        y - (p.gazeY * 0.2 - p.headY / 30 * 0.06) * hh];
    default:
      return [x, y];
  }
}

function mouthLocal(rig: Rig, part: RigPart, p: Params, x: number, y: number): Vec2 {
  const { center, half } = rig.anchors.mouth;
  const u = clamp((x - center[0]) / Math.max(1, half[0]), -1.3, 1.3);
  const form = p.mouthForm;
  const curl = -form * half[0] * (form < 0 ? 0.52 : 0.2) * (u * u - 0.35);
  if (part.role === 'mouth_line') return [center[0] + (x - center[0]) * (1 + 0.1 * p.mouthForm), y + curl];
  // 口の中は唇の線から下へ開く。
  const open = clamp(p.mouthOpen, 0, 1);
  const width = p.mouthWidth ?? 0;
  const wide = (1 + 0.13 * form - 0.1 * open) * (1 + width * (width < 0 ? 0.55 : 0.25));
  const top = lerp(center[1] - 0.14 * half[1], part.rect[1], Math.sqrt(open));
  const round = Math.max(0, -width);
  const v = (y - part.rect[1]) / part.rect[3];
  const corners = lerp(0.18, 0.85, open) * (1 - 0.7 * round);
  return [center[0] + (x - center[0]) * wide * (1 - round * 0.4 * (2 * v - 1) ** 2),
    top + (y - part.rect[1]) * open + curl * corners];
}

/** 垂れたパーツのうち、あごより下の行は頭よりも肩に従う。 */
function hang(rig: Rig, y: number): number {
  const { chin, head } = rig.anchors;
  return ramp(chin[1] - head.radius[1] * 0.5, chin[1] + head.radius[1] * 1.6, y);
}

const HANGING = new Set(['back_hair', 'hair_side']);

export function deformPoint(
  rig: Rig, part: RigPart, p: Params, pose: Pose, chain: Chain | undefined, x0: number, y0: number, neckBase?: Vec2,
  fold = 0, handShift = 0,
): Vec2 {
  let x = x0, y = y0;
  const [px, py, pw, ph] = part.rect;
  if (handShift) {
    // ひじは袖の中に残して、両手と持ち物を同じ高さだけ上下させる。
    const distance = Math.abs(x - rig.anchors.neck[0]) / rig.anchors.head.radius[0];
    y += handShift * (part.role === 'prop' ? 1 : 1 - ramp(0.36, 1.65, distance));
  }

  if (part.role.startsWith('eye') || part.role === 'iris' || part.role === 'highlight' || part.role.startsWith('lash')) {
    [x, y] = eyeLocal(rig, part, p, x, y);
  } else if (part.role.startsWith('mouth')) {
    [x, y] = mouthLocal(rig, part, p, x, y);
  } else if (part.role === 'brow') {
    const dir = part.side === 'L' ? 1 : -1; // 内側の端は鼻のほうを向く
    const u = (x - (px + pw / 2)) / Math.max(1, pw / 2);
    y += -p.browY * rig.anchors.head.radius[1] * 0.09 - p.browAngle * dir * u * pw * 0.26;
  }

  const pivot = part.pivot ?? [px + pw / 2, py];
  if (chain) {
    if (part.role === 'ahoge') {
      // 上へ伸びる：先端は上。
      x += chain.offset((pivot[1] - y) / Math.max(1, ph), ph);
    } else {
      const length = Math.max(1, part.reach ?? py + ph - pivot[1]);
      const t = (y - pivot[1]) / length;
      const across = part.reach ? 0 : (x - (px + pw / 2)) / Math.max(1, pw);
      const dx = chain.offset(t, length) + chain.ripple(t, across * 0.35) * rig.anchors.head.radius[0];
      x += dx;
      y -= (dx * dx) / (2 * length); // 揺れる毛束は少し持ち上がる
    }
  }

  if (isHeadPart(part)) {
    const depth = part.depth ?? DEPTH[part.role] ?? 0;
    if (part.role === 'face') {
      const { head, chin } = rig.anchors;
      y += ramp(head.center[1] + head.radius[1] * 0.4, chin[1], y) * head.radius[1] * 0.035 * p.mouthOpen;
    }
    const eye = part.role.startsWith('lash') || part.role === 'iris' || part.role === 'eye_white' ||
      part.role === 'highlight' || part.role === 'brow';
    const turned = turnHead(rig, pose, x, y, depth, eye ? part.side : undefined);
    const onHead = carryHead(rig, pose, turned[0], turned[1], neckBase);
    if (!HANGING.has(part.role)) return onHead;
    const w = hang(rig, y0) * 0.6;
    if (w <= 0) return onHead;
    const onBody = bodyPoint(rig, pose, x, y);
    return [lerp(onHead[0], onBody[0], w), lerp(onHead[1], onBody[1], w)];
  }

  if (part.role === 'prop') {
    const r = rig.anchors.head.radius[0];
    const cx = px + pw / 2, bottom = py + ph;
    const a = 0.09 * p.lift;
    const dx = x - cx, dy = y - bottom;
    return bodyPoint(rig, pose, cx + dx * Math.cos(a) - dy * Math.sin(a), bottom + dx * Math.sin(a) + dy * Math.cos(a) - p.lift * r * 0.3);
  }

  if (part.role === 'forearm' && part.tip) {
    const [ex, ey] = pivot, [wx, wy] = part.tip;
    const ax = wx - ex, ay = wy - ey, size = Math.max(1, ax * ax + ay * ay);
    // 腕の上の位置：0 ひじ、1 手首。肌に折り目が付かないよう、曲げを広げる。
    const s = ((x - ex) * ax + (y - ey) * ay) / size;
    const turn = (qx: number, qy: number, cx: number, cy: number, a: number): Vec2 => {
      const c = Math.cos(a), n = Math.sin(a);
      return [cx + (qx - cx) * c - (qy - cy) * n, cy + (qx - cx) * n + (qy - cy) * c];
    };
    const wrist = turn(x, y, wx, wy, p.hand * 0.2 * ramp(0.75, 1.15, s));
    const lift = (part.side === 'L' ? -1 : 1) * fold * 2.55;
    const elbow = turn(wrist[0], wrist[1], ex, ey, lift + p.forearm * 0.17 * ramp(-0.25, 0.2, s));
    const tuck = Math.sqrt(size) * fold;
    // ひじが曲がると、手首は少し手前に出て短く見える。
    const foreshorten = 1 - 0.18 * Math.sin(fold * Math.PI);
    return bodyPoint(rig, pose, lerp(ex, elbow[0], foreshorten) + (part.side === 'L' ? -1 : 1) * tuck * 0.16,
      lerp(ey, elbow[1], foreshorten) + tuck * 0.2);
  }

  if (part.role === 'arm') {
    const lift = part.side === 'L' ? -p.armL : p.armR;
    const a = lift * 0.32;
    const c = Math.cos(a), s = Math.sin(a);
    const dx = x - pivot[0], dy = y - pivot[1];
    // 肩からなだらかに効かせ、袖が胴体から離れずに曲がるようにする。
    const w = ramp(-ph * 0.06, ph * 0.16, dy);
    const at = bodyPoint(rig, pose, pivot[0] + lerp(dx, dx * c - dy * s, w), pivot[1] + lerp(dy, dx * s + dy * c, w));
    return at;
  }

  const onBody = bodyPoint(rig, pose, x, y);
  if (part.role !== 'body') return onBody;
  // 首：下は肩に、上は頭に属し、その間が曲がる。
  const { neck, chin, head } = rig.anchors;
  const inNeck = ramp(neck[1], lerp(neck[1], chin[1], 0.9), y);
  // わざと広くなだらかに。狭いと、頭を傾けたとき首の横でメッシュが折れる。
  const narrow = 1 - ramp(head.radius[0] * 0.5, head.radius[0] * 1.45, Math.abs(x - neck[0]));
  const w = inNeck * narrow;
  if (w <= 0) return onBody;
  const withHead = carryHead(rig, pose, x + pose.sinX * head.radius[0] * 0.3, y, neckBase);
  return [lerp(onBody[0], withHead[0], w), lerp(onBody[1], withHead[1], w)];
}

/** 表情による表示切り替え後の不透明度。 */
export function liveOpacity(part: RigPart, p: Params): number {
  const base = part.opacity ?? 1;
  const open = part.side === 'L' ? p.eyeL : p.eyeR;
  // アニメの作画と同じく一瞬で切り替える。半透明の目が 2 枚重なると幽霊のように見える。
  const shut = open < 0.22 ? 1 : 0;
  if (part.role === 'lash_shut') return p.smileEyes < 0.5 ? base * shut : 0;
  if (part.role === 'lash_smile') return p.smileEyes < 0.5 ? 0 : base * shut;
  if (part.swap) return base * (1 - shut);
  if (part.role === 'mouth_inside') return p.mouthOpen > 0.08 ? base : 0; // 目と同じく一瞬で切り替える
  if (part.role === 'mouth_line') return p.mouthOpen > 0.08 ? 0 : base;
  if (part.role === 'highlight' || part.role === 'eye_white' || part.role === 'iris') {
    return base * ramp(0.07, 0.2, part.side === 'L' ? p.eyeL : p.eyeR);
  }
  return base;
}
