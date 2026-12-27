/*! Ugokie by Suzatei, Claude and OpenAI Codex | AGPL-3.0-only, or a paid license for closed source | https://github.com/jianghuading/WebGL_Skill_Ugokie */
/** rig.json を書く Python ツールと、このエンジンの間のデータ仕様。 */











/** ひとりでに動くものは、すべてこの秒数で繰り返す。継ぎ目のないループとして書き出せる。 */
const LOOP = 8;



































































































const NEUTRAL                   = Object.freeze({
  headX: 0, headY: 0, headZ: 0, bodyX: 0, bodyZ: 0, breath: 0,
  eyeL: 1, eyeR: 1, gazeX: 0, gazeY: 0, smileEyes: 0,
  browY: 0, browAngle: 0, mouthOpen: 0, mouthForm: 0, mouthWidth: 0, armL: 0, armR: 0,
  forearm: 0, hand: 0, bow: 0, hop: 0, lift: 0,
});

const RANGES                                                            = Object.freeze({
  headX: [-30, 30], headY: [-30, 30], headZ: [-30, 30], bodyX: [-10, 10], bodyZ: [-10, 10],
  breath: [0, 1], eyeL: [0, 1.15], eyeR: [0, 1.15], gazeX: [-1, 1], gazeY: [-1, 1], mouthWidth: [-1, 1],
  smileEyes: [0, 1], browY: [-1, 1], browAngle: [-1, 1], mouthOpen: [0, 1], mouthForm: [-1, 1],
  armL: [-1, 1], armR: [-1, 1], forearm: [-1, 1], hand: [-1, 1], bow: [0, 1], hop: [0, 1], lift: [0, 1],
});

/** 変形と物理で共用する小さな数値関数。 */

const clamp = (v        , lo        , hi        )         => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a        , b        , t        )         => a + (b - a) * t;
const smooth = (t        )         => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
/** `v` が `a` から `b` へ動くときの、なめらかな 0..1（向きは問わない）。 */
const ramp = (a        , b        , v        )         => (a === b ? (v >= b ? 1 : 0) : smooth((v - a) / (b - a)));
const deg = (d        )         => (d * Math.PI) / 180;

/** フレームレートに依存しない接近。どの fps でも同じ時間で同じ距離を進む。 */
const approach = (from        , to        , rate        , dt        )         =>
  to + (from - to) * Math.exp(-rate * dt);

/** キャラクターが自分ですること：表情、まばたき、待機ループ、動作。 */



const EXPRESSIONS                                                = Object.freeze({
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
class Blink {
          wait = 2;
          t = -1;
                   random              ;
  constructor(random               = Math.random) { this.random = random; }

  update(dt        )         {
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
function blinkAt(time        )         {
  const t = ((time % LOOP) + LOOP) % LOOP;
  const one = (at        ) => 1 - ramp(at, at + 0.07, t) * (1 - ramp(at + 0.11, at + 0.26, t));
  return Math.min(one(2.3), one(6.1));
}

/** 待機ループ。どの項も 1 LOOP で整数回繰り返すので、継ぎ目なくつながる。 */
function idle(time        )                  {
  const wave = (cycles        , shift = 0) => Math.sin(2 * Math.PI * ((time / LOOP) * cycles + shift));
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











/** `from` のあと 1 に上がり、`to` までに 0 へ戻る。 */
const hold = (from        , to        , rise        , fall        ) => (t        ) =>
  ramp(from, from + rise, t) * (1 - ramp(to - fall, to, t));
const beat = (hz        , t        , shift = 0) => Math.sin(2 * Math.PI * (hz * t + shift));

const waving = hold(0, 3.7, 0.4, 0.45);
const bowing = hold(0.1, 2.9, 0.7, 0.8);
const laughing = hold(0, 2.7, 0.3, 0.5);
const winking = hold(0, 2.3, 0.35, 0.55);
const tilting = hold(0, 3, 0.55, 0.7);
const holding = hold(0, 4.4, 0.6, 0.6);
const speaking = hold(0, 3.4, 0.4, 0.55);
const joyful = hold(0, 2.8, 0.36, 0.7);
const protesting = hold(0, 3.2, 0.32, 0.55);

const ACTIONS                         = {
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
const FADE = { seconds: 0.34, out: 0.45 };
function fadeOpacity(t        )         {
  const q = t / FADE.seconds;
  if (q <= 0 || q >= 1) return 1;
  return smooth(q < FADE.out ? 1 - q / FADE.out : (q - FADE.out) / (1 - FADE.out));
}

/**
 * 髪と布の揺れ。
 *
 * 各チェーンは、動く根元からぶら下がる。根元から見ると、各節は根元の加速度で後ろへ振られる
 * 減衰振動子になる。必要なのは画面上の根元の実際の位置だけなので、根元を動かすものなら
 * 何でも（振り向き、傾き、体の傾き、腕）、パラメーターごとの重み表なしで揺れる。
 */

/** 固定の時間刻み。30、60、120 fps のどれでも同じ揺れに見える。 */
const STEP = 1 / 240;
const MAX_ANGLE = 0.85;

class Chain {
           angles              ;
                   spec           ;
                   speed              ;
          rest = 0;
          rootX = 0;
          rootV = 0;
          started = false;
          left = 0;
          clock = 0;

  constructor(spec           ) {
    this.spec = spec;
    this.angles = new Float64Array(spec.segments.length);
    this.speed = new Float64Array(spec.segments.length);
  }

  reset()       {
    this.angles.fill(0);
    this.speed.fill(0);
    this.started = false;
    this.left = 0;
  }

  /** そよ風のある時点へ移る。揺れはそこへ落ち着いていく。 */
  seek(seconds        )       { this.clock = seconds; }

  /**
   * @param rootX 根元の水平位置（頭の半径単位）
   * @param roll  チェーンが付いている物の回転（ラジアン）
   */
  update(rootX        , roll        , dt        )       {
    if (!(dt > 0)) return;
    const time = Math.min(dt, 0.1);
    if (!this.started) {
      this.rootX = rootX;
      this.rootV = 0;
      this.started = true;
    }
    const v = (rootX - this.rootX) / time;
    const accel = clamp((v - this.rootV) / time, -160, 160);
    this.rootX = rootX;
    this.rootV = v;
    // 時計回りに傾くと、垂れた先端は左へ動く。重力がそれを右へ、まっすぐ下へ戻す。
    this.rest = roll * this.spec.gravity;

    this.left += time;
    while (this.left >= STEP) {
      this.left -= STEP;
      this.clock += STEP;
      this.tick(accel);
    }
  }

          tick(accel        )       {
    const { segments, inertia, breeze = 0 } = this.spec;
    const turn = 2 * Math.PI * (this.clock / LOOP + (this.spec.phase ?? 0));
    const wind = breeze * (Math.sin(turn * 2) + 0.45 * Math.sin(turn * 3 + 1));
    let parent = this.rest + wind;
    for (let i = 0; i < segments.length; i++) {
      const w = 2 * Math.PI * segments[i].hz;
      const pull = w * w * (parent - this.angles[i]);
      const drag = 2 * segments[i].damping * w * this.speed[i];
      this.speed[i] += (pull - drag - accel * inertia) * STEP;
      this.angles[i] += this.speed[i] * STEP;
      if (Math.abs(this.angles[i]) > MAX_ANGLE) {
        this.angles[i] = clamp(this.angles[i], -MAX_ANGLE, MAX_ANGLE);
        this.speed[i] = 0;
      }
      parent = this.angles[i];
    }
  }

  /** 時刻 `t`（0 根元 .. 1 先端）での波の横ずれ（頭の半径単位）。`u` で幅方向に変化させる。 */
  ripple(t        , u = 0)         {
    const { ripple, phase = 0 } = this.spec;
    if (!ripple || t <= 0) return 0;
    const at = 2 * Math.PI * ((this.clock / LOOP + phase) * ripple.speed - t * ripple.waves + u);
    return ripple.size * Math.pow(Math.min(t, 1), 1.4) * Math.sin(at);
  }

  /** 指定した長さの毛束の、`t`（0 根元 .. 1 先端）での横ずれ。 */
  offset(t        , length        )         {
    const n = this.angles.length;
    const pos = clamp(t, 0, 1) * n;
    let x = 0;
    for (let i = 0; i < n; i++) {
      const covered = clamp(pos - i, 0, 1);
      if (covered <= 0) break;
      // 前の節の角度から始まる曲がりを積分すると、毛束がなめらかな曲線になる。
      const from = i === 0 ? 0 : this.angles[i - 1];
      x += from * covered + ((this.angles[i] - from) * covered * covered) / 2;
    }
    return (x / n) * length;
  }
}

/**
 * 頂点の変形。リグとポーズだけで決まる純粋関数で、WebGL を使わないので単体テストできる。
 *
 * 各頂点の順番：自身の動き（まばたき、視線、口）→ 髪の揺れ → 頭 → 体。
 */



/** スライダー値 30 のときの頭の回転量。これを超えると、平面の絵は頭に見えなくなる。 */
const TURN = deg(27);
const NOD = deg(20);
/** 頭の表面のふくらみ：中心の奥行き（頭の半径単位）と、減り方の速さ。 */
const BULGE = 0.82;
const FALLOFF = 0.82;






function makePose(p        )       {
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
const isHeadPart = (part         )          => HEAD_ROLES.has(part.role);

/** 頭の表面からの既定の距離（頭の半径単位）。 */
const DEPTH                                           = {
  back_hair: -0.55, ear: -0.35, nose: 0.12, hair_front: 0.14, hair_side: 0.02, ahoge: 0.05,
  headwear: 0.16, brow: 0.03, tail: 0,
};

/** 胴体：腰を中心に傾き、上ほど大きく動き、呼吸で持ち上がる。 */
function bodyPoint(rig     , pose      , x        , y        )       {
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
function turnHead(rig     , pose      , x        , y        , depth        , eye                  )       {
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
function carryHead(rig     , pose      , x        , y        , neckBase       )       {
  const { neck } = rig.anchors;
  const base = neckBase ?? bodyPoint(rig, pose, neck[0], neck[1]);
  const c0 = Math.cos(pose.lean), s0 = Math.sin(pose.lean);
  const dx = x - neck[0], dy = y - neck[1];
  const rx = dx * pose.cosZ - dy * pose.sinZ;
  const ry = dx * pose.sinZ + dy * pose.cosZ;
  return [base[0] + rx * c0 - ry * s0, base[1] + rx * s0 + ry * c0];
}

/** 画面上での頭の合計回転。 */
const headRoll = (pose      )         => Math.atan2(pose.sinZ, pose.cosZ) + pose.lean;

function eyeLocal(rig     , part         , p        , x        , y        )       {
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

function mouthLocal(rig     , part         , p        , x        , y        )       {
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
function hang(rig     , y        )         {
  const { chin, head } = rig.anchors;
  return ramp(chin[1] - head.radius[1] * 0.5, chin[1] + head.radius[1] * 1.6, y);
}

const HANGING = new Set(['back_hair', 'hair_side']);

function deformPoint(
  rig     , part         , p        , pose      , chain                   , x0        , y0        , neckBase       ,
  fold = 0, handShift = 0,
)       {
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
    const turn = (qx        , qy        , cx        , cy        , a        )       => {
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
function liveOpacity(part         , p        )         {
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

/** WebGL2 の描画：パーツごとのテクスチャ付きメッシュ、柔らかい切り抜き、前髪の影、ワイヤーフレーム。 */



const VERT = `#version 300 es
in vec2 a_pos; in vec2 a_uv;
uniform vec4 u_view; // 拡大 x、拡大 y、移動 x、移動 y：キャンバスピクセル → クリップ空間
out vec2 v_uv;
void main() { v_uv = a_uv; gl_Position = vec4(a_pos * u_view.xy + u_view.zw, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex; uniform sampler2D u_mask;
uniform vec2 u_size; uniform float u_opacity; uniform bool u_clip; uniform vec4 u_tint;
out vec4 color;
void main() {
  vec4 c = texture(u_tex, v_uv);           // 乗算済みアルファ
  c = mix(c, vec4(u_tint.rgb * c.a, c.a), u_tint.a);
  float m = u_clip ? texture(u_mask, gl_FragCoord.xy / u_size).r : 1.0;
  color = c * (u_opacity * m);
}`;

const LINE_FRAG = `#version 300 es
precision highp float; in vec2 v_uv; uniform vec4 u_tint; out vec4 color;
void main() { color = vec4(u_tint.rgb * u_tint.a, u_tint.a) + v_uv.x * 0.0; }`;

const DEFAULT_MESH                                                     = {
  back_hair: [14, 22], body: [16, 32], arm: [8, 18], face: [14, 14], hair_front: [16, 12],
  hair_side: [6, 20], lash_upper: [12, 3], lash_lower: [10, 2], eye_white: [10, 8], iris: [6, 6],
  mouth_line: [10, 2], mouth_inside: [10, 6], brow: [8, 2], skirt: [14, 10], tail: [8, 20],
  cloth: [26, 34], forearm: [10, 22],
};

















/** cols x rows の格子の三角形と、重複のない辺。テスト用に公開。 */
function gridIndices(cols        , rows        )                                           {
  const triangles           = [], edges           = [];
  const at = (c        , r        ) => r * (cols + 1) + c;
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    if (c < cols) edges.push(at(c, r), at(c + 1, r));
    if (r < rows) edges.push(at(c, r), at(c, r + 1));
    if (c < cols && r < rows) {
      triangles.push(at(c, r), at(c + 1, r), at(c, r + 1), at(c + 1, r), at(c + 1, r + 1), at(c, r + 1));
    }
  }
  return { triangles, edges };
}

class Renderer {
  wireframe = false;
           hidden = new Set        ();
  /** 現在の腕ポーズ。他のポーズのパーツは描かない。 */
  pose = '';
  /** 腕の移動中は 0 が待機、1 が指定ポーズ。 */
  armProgress = 1;
  /** 全身の不透明度。 */
  opacity = 1;
  /** ページのレイアウトではなく、このピクセルサイズで描く。 */
  fixed                          = null;
                   gl                        ;
           canvas                   ;
                   cover                        ;
                   rig     ;
                   main              ;
                   lines              ;
                   meshes         = [];
                   byId = new Map              ();
                   masks = new Map              ();
                   uniforms = new Map                                                        ();
          viewVec                                   = [1, 1, 0, 0];
          maskW = 0;
          maskH = 0;

  constructor(canvas                   , rig     , images                             ) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This browser has no WebGL2.');
    this.gl = gl;
    this.canvas = canvas;
    this.rig = rig;
    this.main = this.link(VERT, FRAG);
    this.lines = this.link(VERT, LINE_FRAG);
    this.cover = gl.createVertexArray() ;
    gl.bindVertexArray(this.cover);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const part of rig.parts) {
      const image = images.get(part.id);
      if (!image) throw new Error(`No image for part "${part.id}"`);
      const mesh = this.buildMesh(part, image);
      this.meshes.push(mesh);
      this.byId.set(part.id, mesh);
    }
    for (const part of rig.parts) {
      if (part.clip && !this.byId.has(part.clip)) throw new Error(`Part "${part.id}" clips to missing part "${part.clip}"`);
    }
  }

          link(vs        , fs        )               {
    const gl = this.gl;
    const program = gl.createProgram() ;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]         ) {
      const shader = gl.createShader(type) ;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader error');
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'a_pos');
    gl.bindAttribLocation(program, 1, 'a_uv');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link error');
    this.uniforms.set(program, new Map());
    return program;
  }

          at(program              , name        )                              {
    const known = this.uniforms.get(program) ;
    if (!known.has(name)) known.set(name, this.gl.getUniformLocation(program, name));
    return known.get(name) ;
  }

          buildMesh(part         , image                )       {
    const gl = this.gl;
    const [cols, rows] = part.mesh ?? DEFAULT_MESH[part.role] ?? [8, 8];
    const [x, y, w, h] = part.rect;
    const rest = new Float32Array((cols + 1) * (rows + 1) * 2);
    const uv = new Float32Array(rest.length);
    let i = 0;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++, i += 2) {
      rest[i] = x + (w * c) / cols;
      rest[i + 1] = y + (h * r) / rows;
      uv[i] = c / cols;
      uv[i + 1] = r / rows;
    }
    const { triangles, edges } = gridIndices(cols, rows);
    const positions = gl.createBuffer() ;
    gl.bindBuffer(gl.ARRAY_BUFFER, positions);
    gl.bufferData(gl.ARRAY_BUFFER, rest, gl.DYNAMIC_DRAW);
    const uvs = gl.createBuffer() ;
    gl.bindBuffer(gl.ARRAY_BUFFER, uvs);
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    const vaoFor = (list          )                         => {
      const vao = gl.createVertexArray() ;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, positions);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, uvs);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(list), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return vao;
    };
    const vao = vaoFor(triangles), lineVao = vaoFor(edges);

    const texture = gl.createTexture() ;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { part, opacity: 1, rest, live: rest.slice(), vao, lineVao, positions, count: triangles.length, lineCount: edges.length, texture };
  }

  /** リグ上のキャンバスピクセル → ページの CSS ピクセル、およびその逆。 */
  toRig(cssX        , cssY        )                   {
    const [sx, sy, ox, oy] = this.viewVec;
    const box = this.canvas.getBoundingClientRect();
    const cx = (cssX / box.width) * 2 - 1, cy = 1 - (cssY / box.height) * 2;
    return [(cx - ox) / sx, (cy - oy) / sy];
  }

          resize(view      )       {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const w = this.fixed ? this.fixed[0] : Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = this.fixed ? this.fixed[1] : Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const [cw, ch] = this.rig.canvas;
    const fit = Math.min(w / cw, h / ch) * view.zoom;
    this.viewVec = [
      (2 * fit) / w, (-2 * fit) / h,
      (-fit * cw) / w + view.panX * 2, (fit * ch) / h - view.panY * 2,
    ];
  }

          mask(id        )       {
    const gl = this.gl;
    let mask = this.masks.get(id);
    if (!mask) {
      mask = { texture: gl.createTexture() , frame: gl.createFramebuffer()  };
      this.masks.set(id, mask);
      gl.bindTexture(gl.TEXTURE_2D, mask.texture);
      // 切り抜きにはアルファだけあればよい。白で描いた乗算済みの赤成分を使う。
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, this.maskW, this.maskH);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, mask.frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mask.texture, 0);
    }
    return mask;
  }

          draw(mesh      , opacity        , clip         , tint                    = [0, 0, 0, 0], dx = 0, dy = 0)       {
    const gl = this.gl;
    const [sx, sy, ox, oy] = this.viewVec;
    gl.uniform4f(this.at(this.main, 'u_view'), sx, sy, ox + dx * sx, oy + dy * sy);
    gl.uniform1f(this.at(this.main, 'u_opacity'), opacity);
    gl.uniform4f(this.at(this.main, 'u_tint'), tint[0], tint[1], tint[2], tint[3]);
    const mask = clip ? this.masks.get(clip) : undefined;
    gl.uniform1i(this.at(this.main, 'u_clip'), mask ? 1 : 0);
    if (mask) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, mask.texture);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.bindTexture(gl.TEXTURE_2D, mesh.texture);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  render(params        , chains                    , view      )       {
    const gl = this.gl, rig = this.rig;
    this.resize(view);
    const pose = makePose(params);
    const neckBase = bodyPoint(rig, pose, ...rig.anchors.neck);
    const home = rig.poses?.[0] ?? '';
    const wave = this.pose === 'wave';
    const progress = smooth(this.armProgress);
    const activePose = this.armProgress < (wave ? 0.12 : 0.5) ? home : this.pose;
    const fold = wave ? 1 - progress : 0;
    let shift = 0;
    if (this.pose === 'hold' && this.armProgress < 1) {
      const rest = this.byId.get('hands@' + home)?.part.rect, hold = this.byId.get('hands@hold')?.part.rect;
      if (rest && hold) {
        const rise = rest[1] + rest[3] * 0.5 - hold[1] - hold[3] * 0.5;
        shift = rise * ((activePose === home ? 0 : 1) - progress);
      }
    }

    // 表示中のパーツが使うマスクだけを作る。非表示のパーツもマスクや影には必要になる。
    const shown         = [], bangs         = [];
    const needed = new Set        ();
    let face                  ;
    for (const mesh of this.meshes) {
      const part = mesh.part;
      if (this.hidden.has(part.id) || (part.pose && !part.pose.includes(activePose))) continue;
      mesh.opacity = liveOpacity(part, params);
      if (part.role === 'prop' && part.pose) mesh.opacity *= ramp(0.5, 0.88, this.armProgress);
      if (part.role === 'hair_front') bangs.push(mesh);
      if (part.role === 'face' && !face) face = mesh;
      if (part.clip && mesh.opacity > 0) needed.add(part.clip);
      // 腕を下ろす区間では、ひじの切り口を袖の奥に隠す。
      const cuff = fold > 0.5 && part.role === 'forearm'
        ? shown.findIndex((m) => m.part.side === part.side && m.part.id.startsWith('sleeve_')) : -1;
      if (cuff < 0) shown.push(mesh);
      else shown.splice(cuff, 0, mesh);
    }
    if (face && bangs.length) needed.add(face.part.id);
    const update = (mesh      ) => {
      const chain = mesh.part.chain ? chains.get(mesh.part.chain) : undefined;
      const move = shift && (mesh.part.id.startsWith('hands') || mesh.part.role === 'prop') ? shift : 0;
      for (let i = 0; i < mesh.rest.length; i += 2) {
        const at = deformPoint(rig, mesh.part, params, pose, chain, mesh.rest[i], mesh.rest[i + 1], neckBase, fold, move);
        mesh.live[i] = at[0];
        mesh.live[i + 1] = at[1];
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positions);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.live);
    };
    for (const mesh of shown) {
      if (needed.has(mesh.part.id)) continue;
      if (mesh.opacity > 0 || this.wireframe || mesh.part.role === 'hair_front') update(mesh);
    }

    // マスクはステンシルではなくテクスチャなので、切り抜いた縁もなめらかなまま。
    if (this.maskW !== this.canvas.width || this.maskH !== this.canvas.height) {
      for (const m of this.masks.values()) { gl.deleteTexture(m.texture); gl.deleteFramebuffer(m.frame); }
      this.masks.clear();
      this.maskW = this.canvas.width;
      this.maskH = this.canvas.height;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.useProgram(this.main);
    gl.uniform2f(this.at(this.main, 'u_size'), this.canvas.width, this.canvas.height);
    gl.uniform1i(this.at(this.main, 'u_tex'), 0);
    gl.uniform1i(this.at(this.main, 'u_mask'), 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    for (const id of needed) {
      const mesh = this.byId.get(id) ;
      update(mesh);
      const target = this.mask(id);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.draw(mesh, 1, undefined, [1, 1, 1, 1]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const lastBangs = bangs[bangs.length - 1];
    const r = rig.anchors.head.radius;
    for (const mesh of shown) {
      if (mesh.opacity > 0.003) this.draw(mesh, mesh.opacity, mesh.part.clip);
      if (mesh === face) {
        // 前髪が肌に柔らかい影を落とす。頭が回ると影もずれる。
        for (const hair of bangs) {
          this.draw(hair, 0.2, face.part.id, [0.8, 0.36, 0.3, 1], -pose.sinX * r[0] * 0.08, r[1] * (0.055 - pose.sinY * 0.05));
        }
      }
      if (mesh === lastBangs) {
        for (const under of shown) {
          const through = under.part.showThrough ?? 0;
          if (through > 0 && under.opacity > 0) this.draw(under, through * under.opacity, under.part.clip);
        }
      }
    }

    if (this.opacity < 1) {
      // 完成した絵全体を薄くする。パーツごとに薄くすると、下のレイヤーが透けてしまう。
      gl.useProgram(this.lines);
      gl.uniform4f(this.at(this.lines, 'u_view'), 1, 1, 0, 0);
      gl.blendColor(0, 0, 0, Math.max(0, this.opacity));
      gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA);
      gl.bindVertexArray(this.cover);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    if (this.wireframe) {
      gl.useProgram(this.lines);
      gl.uniform4f(this.at(this.lines, 'u_view'), ...this.viewVec);
      gl.uniform4f(this.at(this.lines, 'u_tint'), 0.1, 0.5, 0.95, 0.4);
      for (const mesh of shown) {
        gl.bindVertexArray(mesh.lineVao);
        gl.drawElements(gl.LINES, mesh.lineCount, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.bindVertexArray(null);
  }
}

/** リグを読み込んで動かす：目標ポーズ → 平滑化 → 物理 → 描画。 */


/** auto：待機し、時々動作する。manual：`manual` の値に従う。 */


const KEYS = Object.keys(NEUTRAL)                    ;
const FACE_KEYS = new Set              (['mouthOpen', 'mouthWidth', 'mouthForm', 'browY', 'browAngle',
  'eyeL', 'eyeR', 'smileEyes', 'gazeX', 'gazeY']);
/** 各グループが落ち着く速さ（毎秒）。目が先、頭が続き、体が遅れる。 */
const RATE                                        = {
  gazeX: 18, gazeY: 18, eyeL: 28, eyeR: 28, mouthOpen: 30, mouthWidth: 24, headX: 8, headY: 8, headZ: 7,
  bodyX: 4, bodyZ: 4, armL: 5, armR: 5, forearm: 45, hand: 45, hop: 30, bow: 7, breath: 20,
};

function checkRig(rig     )       {
  if (rig?.version !== 1) throw new Error('rig.json: unsupported version');
  const ids = new Set        ();
  for (const part of rig.parts) {
    if (ids.has(part.id)) throw new Error(`rig.json: duplicate part "${part.id}"`);
    ids.add(part.id);
    if (part.rect.length !== 4 || !part.rect.every(Number.isFinite) || part.rect[2] <= 0 || part.rect[3] <= 0) {
      throw new Error(`rig.json: bad rect on "${part.id}"`);
    }
    if (part.chain && !rig.physics[part.chain]) throw new Error(`rig.json: "${part.id}" uses unknown chain "${part.chain}"`);
  }
}

/** 通信が途切れたら、間を空けてやり直す。1 枚の失敗でキャラクター全体が消えるのを防ぐ。 */
async function retry   (job                  , waits                    = [150, 500, 1500])             {
  for (const wait of waits) {
    try { return await job(); } catch { await new Promise((done) => setTimeout(done, wait)); }
  }
  return job();
}

class Puppet {
  mode       = 'auto';
  /** manual モードで見せる腕のポーズ。 */
  armPose = '';
  /** false にすると自分からは動作せず、play() を待つ。待機の揺れとまばたきは続く。 */
  autoAction = true;
  /** 動作と動作の間の待機秒数：最短、最長。 */
  rest                   = [5, 9];
  /** 動作の開始時に呼ばれる。終わると null で呼ばれる。 */
  onAction                                             ;
  expression             = 'neutral';
  /** 台本が表情を指定する場合は false。まばたきと口パクは独立して動く。 */
  actionFaces = true;
  /** 音声の休止も含めて口形を指定する。null で通常の表情と音量入力に戻る。 */
  speech                                                  = null;
  autoBlink = true;
  physics = true;
           view       = { zoom: 1, panX: 0, panY: 0 };
  /** スライダーの値。manual モードで使う。 */
           manual         = { ...NEUTRAL };
  /** トラッカーや自分のコードからの値。他のどの入力よりも優先される。 */
           override                  = {};
  /** マイクや音声プレーヤーの音量。0..1。 */
  voice = 0;
           rig     ;
           renderer          ;
           now         = { ...NEUTRAL };
                   chains = new Map               ();
                   roots = new Map                 ();
                   blink = new Blink();
                   random              ;
          clock = 0;
          playing                                     = null;
          lastAction = '';
          wait = 1.5;
  /** pose() の中では true。まばたきが時計に従うので、同じ呼び出しは必ず同じ絵になる。 */
          scripted = false;
          frame = 0;
          last = 0;

  constructor(canvas                   , rig     , images                             , random               = Math.random) {
    checkRig(rig);
    this.random = random;
    this.rig = rig;
    this.renderer = new Renderer(canvas, rig, images);
    this.renderer.pose = this.armPose = this.home;
    for (const [name, spec] of Object.entries(rig.physics)) {
      this.chains.set(name, new Chain(spec));
      const root = rig.parts.find((p) => p.chain === name);
      if (root) this.roots.set(name, root);
    }
  }

  /** `source`：rig.json のアドレス、またはページがすでに持っているその内容。 */
  static async load(canvas                   , source              )                  {
    let url = new URL(document.baseURI), rig     ;
    if (typeof source === 'string') {
      url = new URL(source, url);
      const response = await retry(() => fetch(url));
      if (!response.ok) throw new Error(`${url.pathname}: HTTP ${response.status}`);
      rig = (await response.json())       ;
    } else rig = source;
    checkRig(rig);
    const images = new Map                        ();
    await Promise.all(rig.parts.map(async (part) => {
      images.set(part.id, await retry(() => new Promise                  ((done, fail) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        // decode() は使わない。多くの画像が同時に届くと、ブラウザーがまれに拒否する。
        image.onload = () => done(image);
        image.onerror = () => fail(new Error(`Cannot load ${part.file.slice(0, 80)}`));
        image.src = new URL(part.file, url).href;
      })));
    }));
    return new Puppet(canvas, rig, images);
  }

  /** 待機時の腕のポーズ。 */
          get home()         { return this.rig.poses?.[0] ?? ''; }

  /** このキャラクターが腕のポーズを持っている動作の名前。 */
  get actions()           {
    return Object.keys(ACTIONS).filter((name) => {
      const { pose } = ACTIONS[name];
      return !pose || this.rig.poses?.includes(pose);
    });
  }

  /** 実行中の動作。待機中は null。 */
  get action()                { return this.playing?.name ?? null; }

  play(name        )       {
    if (!this.actions.includes(name)) throw new Error(`This character has no action "${name}"`);
    this.playing = { name, t: 0 };
    this.lastAction = name;
    this.onAction?.(name);
  }

  /** 前回と違う動作を始める。クリック用で、早すぎる 2 回目は無視する。 */
  next()       {
    if (this.playing && this.playing.t < 0.45) return;
    const choice = this.actions.filter((name) => name !== this.lastAction);
    if (choice.length) this.play(choice[Math.min(choice.length - 1, Math.floor(this.random() * choice.length))]);
  }

  /** すぐ待機に戻る。 */
  stopAction()       {
    if (!this.playing) return;
    this.playing = null;
    this.wait = this.rest[0] + this.random() * (this.rest[1] - this.rest[0]);
    this.onAction?.(null);
  }

          direct(dt        )       {
    const action                = this.playing && ACTIONS[this.playing.name];
    const pose = this.mode === 'manual' ? this.armPose : action?.pose ?? this.home;
    // 別の動作が割り込んだら、現在の角度から戻す。全身の不透明度には触れない。
    const arm = this.renderer;
    let amount = dt / FADE.seconds;
    if (arm.pose !== pose && arm.pose !== this.home) {
      const back = Math.min(arm.armProgress, amount);
      arm.armProgress -= back;
      amount -= back;
      if (arm.armProgress === 0) arm.pose = this.home;
    }
    if (arm.pose === this.home) {
      arm.pose = pose;
      arm.armProgress = pose === this.home ? 1 : 0;
    }
    if (arm.pose === pose) arm.armProgress = Math.min(1, arm.armProgress + amount);
    if (this.mode === 'manual') return;
    if (this.playing) {
      if (arm.pose === pose && arm.armProgress === 1) this.playing.t += dt;
      if (this.playing.t >= action .seconds) this.stopAction();
    } else if (this.autoAction && (this.wait -= dt) <= 0) this.next();
  }

          target(dt        )         {
    const out         = { ...NEUTRAL };
    const add = (values                 , bodyOnly = false) => {
      for (const key of KEYS) {
        if (values[key] === undefined || (bodyOnly && FACE_KEYS.has(key))) continue;
        out[key] += values[key] ;
      }
    };
    // 表情は絶対値で書かれているので、平常時との差を足す。
    const wear = (name            , amount        ) => {
      const face = EXPRESSIONS[name];
      for (const key of KEYS) if (face[key] !== undefined) out[key] += (face[key]  - NEUTRAL[key]) * amount;
    };
    let faceWeight = 0;
    if (this.mode === 'manual') Object.assign(out, this.manual);
    else {
      add(idle(this.clock));
      const action = this.playing && ACTIONS[this.playing.name];
      if (action) {
        add(action.move(this.playing .t), !this.actionFaces);
        if (this.actionFaces && action.face) {
          faceWeight = action.face.amount(this.playing .t);
          wear(action.face.is, faceWeight);
        }
      }
    }
    wear(this.expression, 1 - faceWeight);
    out.mouthOpen = Math.max(out.mouthOpen, this.voice);
    if (this.speech) {
      out.mouthOpen = this.speech.mouthOpen;
      out.mouthWidth = this.speech.mouthWidth;
    }
    const lids = this.scripted ? blinkAt(this.clock) : this.autoBlink && this.mode !== 'manual' ? this.blink.update(dt) : 1;
    out.eyeL *= lids;
    out.eyeR *= lids;
    Object.assign(out, this.override);
    for (const key of KEYS) out[key] = clamp(Number.isFinite(out[key]) ? out[key] : NEUTRAL[key], ...RANGES[key]);
    return out;
  }

  /** dt 秒進めて描く。start() の代わりに、ゲームループから呼ぶ。 */
  step(dt        )       {
    this.tick(dt);
    this.draw();
  }

  /** 描かずに進める。 */
  tick(dt        )       {
    if (!Number.isFinite(dt) || dt < 0) return;
    this.clock += dt;
    this.direct(dt);
    this.follow(dt);
  }

          advance(dt        )       {
    this.clock += dt;
    this.follow(dt);
  }

          follow(dt        )       {
    const goal = this.target(dt);
    for (const key of KEYS) this.now[key] = approach(this.now[key], goal[key], RATE[key] ?? 12, dt);
    this.swing(dt);
  }

  draw()       {
    this.renderer.render(this.now, this.physics ? this.chains : new Map(), this.view);
  }

          swing(dt        )       {
    const pose = makePose(this.now);
    const unit = this.rig.anchors.head.radius[0];
    for (const [name, chain] of this.chains) {
      const part = this.roots.get(name);
      if (!part) continue;
      const at       = part.pivot ?? [part.rect[0] + part.rect[2] / 2, part.rect[1]];
      const head = isHeadPart(part);
      const turned = head ? turnHead(this.rig, pose, at[0], at[1], part.depth ?? 0) : at;
      const root = head ? carryHead(this.rig, pose, turned[0], turned[1]) : bodyPoint(this.rig, pose, at[0], at[1]);
      chain.update(root[0] / unit, head ? headRoll(pose) : pose.lean, dt);
    }
  }

  /** 補間も揺れ残りもなしで、目標ポーズへ移る。 */
  settle()       {
    Object.assign(this.now, this.target(0));
    for (const chain of this.chains.values()) chain.reset();
  }

  /** 動作をある瞬間で止め、揺れも落ち着かせる。静止画、テスト、スプライトシート用。resume() で解除。 */
  pose(name               , seconds = 0, idleTime = 0)       {
    if (!Number.isFinite(seconds) || !Number.isFinite(idleTime)) throw new RangeError('Invalid pose time');
    const action = name ? ACTIONS[name] : null;
    this.renderer.armProgress = 1;
    this.scripted = true;
    this.renderer.opacity = 1;
    this.renderer.pose = action?.pose ?? this.home;
    this.wait = Infinity;
    this.playing = name ? { name, t: 0 } : null;
    this.clock = idleTime - 2;
    for (const chain of this.chains.values()) chain.seek(this.clock);
    this.settle();
    this.drawSteps(0, Math.round((2 + seconds) * 60));
  }

          drawSteps(start        , end        )       {
    for (let i = start; i < end; i++) {
      if (this.playing) this.playing.t = Math.max(0, (i + 1) / 60 - 2);
      this.advance(1 / 60);
    }
    this.draw();
  }

  /** 動作は前のコマから続けて計算する。待機はループの継ぎ目を保つために毎回同じ長さだけ助走する。 */
  *poseFrames(name               , count        , fps        )                    {
    if (!Number.isSafeInteger(count) || count < 0 || !Number.isFinite(fps) || fps <= 0) {
      throw new RangeError('Invalid frame count or fps');
    }
    let step = 0;
    for (let i = 0; i < count; i++) {
      const end = Math.round((2 + i / fps) * 60);
      if (!name || i === 0) this.pose(name, 0, i / fps);
      else this.drawSteps(step, end);
      step = end;
      yield i;
    }
  }

  /** 開始する。または stop() や pose() のあと再開する。 */
  resume()       {
    if (this.frame) return;
    if (this.scripted) {
      this.scripted = false;
      this.playing = null;
      this.wait = 1.5;
    }
    this.start();
  }

  start(onFrame                       )       {
    this.stop();
    this.last = performance.now();
    const loop = (time        ) => {
      this.frame = requestAnimationFrame(loop);
      const dt = clamp((time - this.last) / 1000, 0, 0.1);
      this.last = time;
      if (dt > 0) this.step(dt);
      onFrame?.(dt);
    };
    this.frame = requestAnimationFrame(loop);
  }

  stop()       {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}

/** マイクの音量 → 口の開き。音声はページ内だけで処理し、録音も送信もしない。 */

class MicMeter {
          context               ;
          stream              ;
          analyser               ;
          samples = new Float32Array(1024);
          level = 0;

  async start()                {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.context = new AudioContext();
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 1024;
    this.context.createMediaStreamSource(this.stream).connect(this.analyser);
  }

  /** 1 フレームに 1 回呼ぶ。0..1 を返す。 */
  read(dt        )         {
    if (!this.analyser) return 0;
    this.analyser.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const s of this.samples) sum += s * s;
    const db = 20 * Math.log10(Math.sqrt(sum / this.samples.length) + 1e-6);
    const goal = clamp((db + 48) / 30, 0, 1);
    this.level = approach(this.level, goal, goal > this.level ? 40 : 14, dt);
    return this.level;
  }

  async stop()                {
    this.stream?.getTracks().forEach((t) => t.stop());
    await this.context?.close();
    this.analyser = undefined;
    this.level = 0;
  }
}

/** 読み仮名から口形を作る。時刻は音声の先頭からの秒数。 */






const LIPS                                  = {
  a: [0.8, 0], i: [0.26, 0.78], u: [0.33, -0.84], e: [0.5, 0.44], o: [0.62, -0.68], rest: [0, 0],
};
const KANA                        = {};
for (const [key, chars] of Object.entries({
  a: 'あかがさざただなはばぱまやらわぁゃゎ', i: 'いきぎしじちぢにひびぴみりゐぃ',
  u: 'うくぐすずつづぬふぶぷむゆるゔぅゅ', e: 'えけげせぜてでねへべぺめれゑぇ',
  o: 'おこごそぞとどのほぼぽもよろをぉょ',
})) for (const c of chars) KANA[c] = key         ;



function morae(reading        )         {
  const units         = [];
  for (const letter of reading.trim().replaceAll('…', '。').normalize('NFKC')) {
    const c = /[ァ-ヶ]/.test(letter) ? String.fromCharCode(letter.charCodeAt(0) - 96) : letter;
    const prev = units[units.length - 1];
    if (c === 'ー' && prev) { prev.length += 0.9; continue; }
    if (/[ぁぃぅぇぉゃゅょゎ]/.test(c) && prev && prev.vowel !== 'rest') {
      prev.vowel = KANA[c];
      continue;
    }
    if (KANA[c]) units.push({ vowel: KANA[c], length: 1, seal: /[まみむめもばびぶべぼぱぴぷぺぽ]/.test(c) });
    else if (/[んっ]/.test(c)) units.push({ vowel: 'rest', length: 0.78, seal: false });
    else if (/[、,。.!?…\s]/.test(c)) {
      if (c.trim() || prev?.vowel !== 'rest') units.push({ vowel: 'rest', length: /[。.!?…]/.test(c) ? 2.1 : 1.25, seal: false });
    } else if (!/[「」『』・〜~]/.test(c)) throw new Error('Use kana for the reading: ' + c);
  }
  return units;
}

/** 読みだけなら拍の長さ、音声があれば発声中の時間で母音を配分する。 */
function japaneseSpeech(reading        , seconds         , pcm               )           {
  const units = morae(reading);
  const total = units.reduce((sum, u) => sum + u.length, 0);
  const duration = seconds ?? total * 0.155;
  if (!units.length) return [];
  if (!Number.isFinite(duration) || duration <= 0) throw new RangeError('Invalid speech duration');
  if (pcm?.length) return voicedCues(units, duration, pcm);
  let time = 0;
  return units.map(({ vowel, length, seal }) => {
    const start = time;
    time += duration * length / total;
    const [mouthOpen, mouthWidth] = LIPS[vowel];
    return { start: start + (seal ? (time - start) * 0.23 : 0), end: time, vowel, mouthOpen, mouthWidth };
  });
}

/** 20 ms ごとの実効値で無音を閉じる。音素の強制アラインメントではない。 */
function voicedCues(units        , duration        , pcm              )           {
  const frames = Math.min(pcm.length, Math.ceil(duration * 50));
  const levels = new Float32Array(frames);
  let peak = 0;
  for (let i = 0; i < frames; i++) {
    const a = Math.floor(i * pcm.length / frames), b = Math.floor((i + 1) * pcm.length / frames);
    let sum = 0;
    for (let j = a; j < b; j++) sum += pcm[j] * pcm[j];
    levels[i] = Math.sqrt(sum / (b - a));
    peak = Math.max(peak, levels[i]);
  }
  const gate = Math.max(0.001, peak * 0.045);
  const voiced = levels.reduce((count, v) => count + Number(v > gate), 0);
  const sounds = units.filter((u) => u.vowel !== 'rest');
  const total = sounds.reduce((sum, u) => sum + u.length, 0);
  let index = 0, t = 0;
  const cues           = [];
  for (let i = 0; i < frames; i++) {
    if (levels[i] <= gate) continue;
    while (index + 1 < sounds.length && t >= sounds[index].length) t -= sounds[index++].length;
    const unit = sounds[index];
    const vowel = unit?.vowel ?? 'a';
    const [open, width] = LIPS[vowel];
    const energy = smooth(levels[i] / peak * 2.6);
    const mouthOpen = (unit?.seal && t < 0.15 ? 0 : open) * (0.48 + 0.52 * energy);
    cues.push({ start: i * duration / frames, end: (i + 1) * duration / frames, vowel, mouthOpen, mouthWidth: width });
    t += total / voiced;
  }
  return cues;
}

/** 空白は閉口。Puppet 側でも時間に依存しない平滑化を行う。 */
function speechAt(track                   , seconds        )        {
  let low = 0, high = track.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (seconds >= track[mid].end) low = mid + 1;
    else high = mid;
  }
  const cue = track[low];
  if (!cue || !(seconds >= cue.start)) return { mouthOpen: 0, mouthWidth: 0 };
  const phase = clamp((seconds - cue.start) / (cue.end - cue.start), 0, 1);
  const envelope = cue.end - cue.start > 0.06 ? lerp(0.66, 1, Math.sin(phase * Math.PI)) : 1;
  return { mouthOpen: cue.mouthOpen * envelope, mouthWidth: cue.mouthWidth };
}

/** キャラクターを直接動かせないゲームエンジン用に、あらかじめ描いたフレーム。 */




function clips(puppet        )         {
  return [{ name: 'idle', seconds: LOOP, loop: true },
    ...puppet.actions.map((name) => ({ name, seconds: ACTIONS[name].seconds, loop: false }))];
}

/** フレームの大きさ、枚数、並べ方。テストできるよう描画から分けてある。 */
function layout(clip      , canvas                  , height        , fps        , limit = 8192) {
  if (![clip.seconds, ...canvas, height, fps, limit].every((n) => Number.isFinite(n) && n > 0)) {
    throw new Error('Duration, dimensions and fps must be positive finite numbers');
  }
  const count = Math.round(clip.seconds * fps);
  const h = Math.round(height), w = Math.round((height * canvas[0]) / canvas[1]);
  const maxCols = Math.floor(limit / w), maxRows = Math.floor(limit / h);
  if (!Number.isSafeInteger(count) || w < 1 || h < 1 || count < 1 || count > maxCols * maxRows) {
    throw new Error(`${count} frames of ${w}x${h} do not fit in ${limit}x${limit}, use a smaller height or fps`);
  }
  // 正方形に近づける。多くのスマートフォンは 1 辺 4096 ピクセルまで。
  const minCols = Math.ceil(count / maxRows);
  const cols = Math.min(count, maxCols, Math.max(minCols, Math.ceil(Math.sqrt((count * h) / w))));
  const rows = Math.ceil(count / cols);
  return { count, w, h, cols, rows };
}








/** 透明なシート 1 枚とフレーム一覧（Phaser と PixiJS が読む JSON 配列形式）。 */
async function renderSheet(puppet        , clip      , options              ) {
  const { height, fps, signal, onProgress } = options;
  signal?.throwIfAborted();
  const { count, w, h, cols, rows } = layout(clip, puppet.rig.canvas, height, fps);
  const sheet = document.createElement('canvas');
  sheet.width = cols * w;
  sheet.height = rows * h;
  const pen = sheet.getContext('2d');
  if (!pen) throw new Error('Cannot create the sheet canvas');
  pen.imageSmoothingQuality = 'high';
  // 2 倍の大きさで描いて縮小し、細い線画をなめらかに保つ。
  const previous = puppet.renderer.fixed;
  const frames           = [];
  try {
    puppet.renderer.fixed = [w * 2, h * 2];
    const action = clip.name === 'idle' ? null : clip.name;
    for (const i of puppet.poseFrames(action, count, fps)) {
      const x = (i % cols) * w, y = Math.floor(i / cols) * h;
      pen.drawImage(puppet.renderer.canvas, x, y, w, h);
      frames.push({ filename: `${clip.name}_${String(i).padStart(3, '0')}`, frame: { x, y, w, h },
        rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w, h }, sourceSize: { w, h }, duration: Math.round(1000 / fps) });
      onProgress?.(i + 1, count);
      if (i % 8 === 7) await new Promise((done) => setTimeout(done));
      signal?.throwIfAborted();
    }
    const image = await new Promise      ((done, fail) => sheet.toBlob((b) => (b ? done(b) : fail(new Error('The browser could not write the sheet'))), 'image/png'));
    signal?.throwIfAborted();
    const data = { frames, meta: { image: `${puppet.rig.name}-${clip.name}.png`, size: { w: sheet.width, h: sheet.height }, scale: '1', fps, loop: clip.loop, columns: cols, rows } };
    return { image, data };
  } finally {
    puppet.renderer.fixed = previous;
    sheet.width = 0;
  }
}

/**
 * <ugokie-character src="hero/rig.json" label="..."></ugokie-character>
 *
 * ひとりでに待機し、動作する。クリックか Enter で別の動作に変わる。画面外では休み、
 * システムで「視差効果を減らす」を選んだ人には静止した姿を見せる。
 * src="#id" なら、ページ内の <script type="application/json" id="id"> からリグを読む。
 * 属性：src、label、still（動かさない）、zoom（既定 0.94。揺れるリボンの余白を残す）。
 * イベント："ready"、"action"（detail = 動作名か null）、"error"。
 */

const Base                     = globalThis.HTMLElement ?? (class {}                      );

class UgokieCharacterElement extends Base {
  static observedAttributes = ['still'];
  puppet                = null;
          seen = false;
          watch                                  ;
          size                            ;
                   calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
                   refresh = () => this.update();

  async connectedCallback()                {
    if (this.shadowRoot) { this.observe(); return; }
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>:host{display:block;aspect-ratio:2/3}canvas{display:block;width:100%;height:100%;outline-offset:2px}</style><canvas></canvas>';
    const canvas = root.querySelector('canvas') ;
    const label = this.getAttribute('label') ?? '';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    try {
      const src = this.getAttribute('src') ?? 'rig.json';
      const puppet = await Puppet.load(canvas, src[0] === '#' ? JSON.parse(document.getElementById(src.slice(1)) .textContent ) : src);
      puppet.view.zoom = Number(this.getAttribute('zoom')) || 0.94;
      puppet.onAction = (name) => this.dispatchEvent(new CustomEvent('action', { detail: name }));
      this.puppet = puppet;
      if (!this.hasAttribute('still')) {
        canvas.style.cursor = 'pointer';
        canvas.tabIndex = 0;
        canvas.addEventListener('click', () => { if (this.moving) puppet.next(); });
        canvas.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          if (this.moving) puppet.next();
        });
      }
      this.dispatchEvent(new Event('ready'));
      if (this.isConnected) this.observe();
    } catch (error) {
      this.dispatchEvent(new CustomEvent('error', { detail: error }));
      console.error(error);
    }
  }

  attributeChangedCallback()       { if (this.isConnected) this.update(); }

  disconnectedCallback()       {
    this.puppet?.stop();
    this.watch?.disconnect();
    this.size?.disconnect();
    this.calm?.removeEventListener('change', this.refresh);
    document.removeEventListener('visibilitychange', this.refresh);
  }

          get moving()          { return !this.hasAttribute('still') && !this.calm?.matches; }

          observe()       {
    if (!this.puppet) return;
    this.watch = new IntersectionObserver(([entry]) => { this.seen = entry.isIntersecting; this.update(); });
    this.watch.observe(this);
    this.size = new ResizeObserver(() => { if (!this.moving) this.puppet?.pose(null); });
    this.size.observe(this);
    this.calm?.addEventListener('change', this.refresh);
    document.addEventListener('visibilitychange', this.refresh);
  }

          update()       {
    const puppet = this.puppet;
    if (!puppet) return;
    if (this.moving && this.seen && !document.hidden) puppet.resume();
    else {
      puppet.stop();
      if (!this.moving) puppet.pose(null);
    }
  }
}

if (globalThis.customElements && !customElements.get('ugokie-character')) customElements.define('ugokie-character', UgokieCharacterElement);

export { LOOP, NEUTRAL, RANGES, clamp, lerp, smooth, ramp, deg, approach, EXPRESSIONS, Blink, blinkAt, idle, ACTIONS, FADE, fadeOpacity, Chain, makePose, isHeadPart, bodyPoint, turnHead, carryHead, headRoll, deformPoint, liveOpacity, gridIndices, Renderer, checkRig, retry, Puppet, MicMeter, japaneseSpeech, speechAt, clips, layout, renderSheet, UgokieCharacterElement };
