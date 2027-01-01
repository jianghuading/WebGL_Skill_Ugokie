/*! Ugokie by Suzatei, Claude and OpenAI Codex | AGPL-3.0-only, or a paid license for closed source | https://github.com/jianghuading/WebGL_Skill_Ugokie */
/** rig.json を書く Python ツールと、このエンジンの間のデータ仕様。 */













/** ひとりでに動くものは、すべてこの秒数で繰り返す。継ぎ目のないループとして書き出せる。 */
const LOOP = 8;










































/** 格闘キャラクターの骨格。座標はすべてキャンバスのピクセル。 */













































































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
      const { breeze = 0, inertia, phase = 0 } = this.spec;
      const turn = 2 * Math.PI * (this.clock / LOOP + phase);
      this.tick(this.rest + breeze * (Math.sin(turn * 2) + 0.45 * Math.sin(turn * 3 + 1)), accel * inertia, STEP, MAX_ANGLE);
    }
  }

  /**
   * 向きを問わないチェーンを 1 刻み進める。横向きの尾や、宙返り中の髪に使う。角度は軸からの回転（反時計回りが +）。
   * @param rest  落ち着く先の角度。重力と風は呼び出し側が軸の向きから求める
   * @param accel 軸に直角な向きの、根元の加速度
   * @param turned この刻みに根元が回った角度。先は慣性でその場に残ろうとする
   */
  swing(rest        , accel        , turned        , dt        , limit = MAX_ANGLE)       {
    for (let i = 0; i < this.angles.length; i++) this.angles[i] -= turned * (0.35 + 0.65 * (i + 1) / this.angles.length);
    this.tick(rest, clamp(accel, -160, 160) * this.spec.inertia, dt, limit);
  }

          tick(rest        , push        , dt        , limit        )       {
    const { segments } = this.spec;
    let parent = rest;
    for (let i = 0; i < segments.length; i++) {
      const w = 2 * Math.PI * segments[i].hz;
      const pull = w * w * (parent - this.angles[i]);
      const drag = 2 * segments[i].damping * w * this.speed[i];
      this.speed[i] += (pull - drag - push) * dt;
      this.angles[i] += this.speed[i] * dt;
      if (Math.abs(this.angles[i]) > limit) {
        this.angles[i] = clamp(this.angles[i], -limit, limit);
        this.speed[i] = 0;
      }
      parent = this.angles[i];
    }
  }

  /** 根元からの位置 `t`（0..1）での、軸からの曲がり。前の節の角度から続く。 */
  bend(t        )         {
    const n = this.angles.length, pos = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(pos));
    if (n === 0) return 0;
    const from = i === 0 ? 0 : this.angles[i - 1];
    return from + (this.angles[i] - from) * (pos - i);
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

/**
 * 格闘キャラクターの骨格と肉付け：構え（Stance）→ 関節 → 頂点。WebGL を使わない純粋関数。
 *
 * 計算はすべて「体の座標」で行う。原点は skeleton.origin の足もと、x は前、y は上、単位はキャンバスのピクセル。
 * 左右どちら向きの絵も同じ式で動き、向きは最後に戻す。角度は 0 が真下、90 が前、180 が真上で、増える向きは反時計回り。
 */


/** 絶対角で指定する骨。null（絵のまま）と数値の間は、絵の角度から補間する。 */
const LIMBS = ['upper_N', 'lower_N', 'hand_N', 'weapon_N', 'upper_F', 'lower_F', 'hand_F', 'weapon_F']         ;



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






const SIDES          = ['front', 'back'];
const ZERO              = ['x', 'y', 'spin', 'turn', 'lean', 'arch', 'head', 'roll', 'floor', 'air', 'tail', 'tail_curl', 'wind',
  ...LIMBS, ...LIMBS.map((k) => `d_${k}`         ),
  ...SIDES.flatMap((s) => [`foot_${s}_x`, `foot_${s}_y`, `foot_${s}_a`, `hand_${s}_x`, `hand_${s}_y`, `hand_${s}_a`, `plant_${s}`]         ),
  'mouth', 'grab', 'over_N', 'draw', 'trail_N', 'trail_F', 'trail_tail', 'ghost', 'zzz', 'stars'];
/** 構えのすべての数値と、絵のままの値。腕の角度は絵ごとに違うので Body.drawn で上書きする。 */
const STILL                   = Object.freeze({ ...Object.fromEntries(ZERO.map((k) => [k, 0])), eyes: 1, fade: 1 }          );

/** どこに絵があるか。part.rect を cols x rows の升に等分し、0 は完全に透明。 */



/** 動かした後の骨。turn は絵からの回転（ラジアン）。 */































































const STATIONS = 16;
/** 頂点の配分。曲がるものに多く、骨 1 本に固定のものは四角 1 枚で足りる。全部で 1 体 700 以内。 */
const BUDGET                         = { arm: 76, leg: 88, torso: 44, skirt: 64, cape: 54, tail: 60, hair: 40, weapon_sheathed: 6 };
/** 揺れるもの：曲げに合わせて幅方向も回す割合。布は回すと折り重なるので、ほぼ横ずれだけにする。 */
const RIGID                         = { tail: 1, hair_back: 0.6, cape: 0.3, skirt: 0.12 };

const kind = (id        )         => id.split('@')[0].replace(/_[NF]$/, '');
const isCloth = (id        )          => id in RIGID;
const angleOf = (x        , y        )         => Math.atan2(x, -y);
const spinBy = (p      , a        )       => {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
};
const sub = (a      , b      )       => [a[0] - b[0], a[1] - b[1]];
const add = (a      , b      )       => [a[0] + b[0], a[1] + b[1]];
const wrap = (a        )         => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const about = (p      , c      , a        )       => add(c, spinBy(sub(p, c), a));

const bodySpace = (rig     , p      )       => {
  const s = rig.skeleton ;
  return [(s.facing === 'left' ? -1 : 1) * (p[0] - s.origin), s.ground - p[1]];
};

/** 点から折れ線の一部（骨 from..to）までの距離。 */
function reach(p      , joints        , ends        , from        , to        )         {
  let best = Infinity;
  for (let i = from; i <= to; i++) {
    const a = joints[i], d = sub(ends[i], a), size = d[0] * d[0] + d[1] * d[1];
    const t = size > 0 ? clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / size, 0, 1) : 0;
    best = Math.min(best, Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t));
  }
  return best;
}

function prepare(rig     , masks                    = new Map())       {
  const skeleton = rig.skeleton;
  if (!skeleton) throw new Error('rig.json: no skeleton');
  for (const name of ['hips', 'torso', 'head']) if (!skeleton.bones[name]) throw new Error(`rig.json: the skeleton has no "${name}"`);
  const rest = (b                         , parent                = null)       => {
    const at = bodySpace(rig, b.at), tip = bodySpace(rig, b.tip), d = sub(tip, at);
    return { at, tip, parent, angle: angleOf(d[0], d[1]), length: Math.hypot(d[0], d[1]) };
  };
  const bones                       = {};
  for (const [name, b] of Object.entries(skeleton.bones)) bones[name] = rest(b, b.parent);

  // ひざは前、ひじは後ろに曲がる。ほぼまっすぐな手足は計測の誤差で逆を向くので、線の反対側へ折り返す。
  for (const [a, b, c, side] of [['thigh', 'shin', 'foot', 1], ['upper', 'lower', 'hand', -1]]         ) for (const n of 'NF') {
    const top = bones[`${a}_${n}`], mid = bones[`${b}_${n}`], end = bones[`${c}_${n}`];
    if (!top || !mid || !end) continue;
    const d = sub(end.at, top.at), size = Math.hypot(d[0], d[1]) || 1;
    const off = ((mid.at[0] - top.at[0]) * -d[1] + (mid.at[1] - top.at[1]) * d[0]) / size;
    if (off * side < 0) mid.at = [mid.at[0] + 2 * off * d[1] / size, mid.at[1] - 2 * off * d[0] / size];
    // 骨の先は必ず次の関節に置く。測り方の違いで離れていると、曲げたときに関節が割れる。
    for (const [bone, tip] of [[top, mid.at], [mid, end.at]]         ) {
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

  const pieces          = [];
  const body       = {
    rig, sign: skeleton.facing === 'left' ? -1 : 1, leg, height: leg + spine + bones.head.length, bones, sole: Math.min(0, ...Object.values(bones).map((b) => b.tip[1])),
    drawn: { ...STILL }, front: { foot: 'N', hand: 'N' }, pieces, has: new Set(rig.parts.map((p) => p.id)), outline: [],
  };
  const lead = (bone        )            => ((bones[`${bone}_F`]?.tip[0] ?? -Infinity) > (bones[`${bone}_N`]?.tip[0] ?? -Infinity) ? 'F' : 'N');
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
    const at = h ? add(bones.hand_N.at, spinBy(sub(w.at, h.at), turn).map((v) => v * drawScale)        ) : w.at;
    const tip = add(at, spinBy(sub(w.tip, w.at), turn).map((v) => v * drawScale)        ), d = sub(tip, at);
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
    const piece = { id: part.id, part, bones: names, joints: own.map((b) => b.at), angles: own.map((b) => b.angle), scale }         ;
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
function axisOf(rig     , part         , mask                  , bones                      )                 {
  const [x, y, w, h] = part.rect;
  const hips = rig.skeleton .bones.hips.at;
  const right = x + w / 2 > hips[0];
  const root = part.pivot ?? (part.id === 'tail' ? [right ? x : x + w, clamp(hips[1], y, y + h)] : [x + w / 2, y])        ;
  const end = part.tip ?? (part.id === 'tail' ? [right ? x + w : x, y + h * 0.35] : [root[0], y + h])        ;
  const a = bodySpace(rig, root), d = sub(bodySpace(rig, end), a), length = Math.max(1, Math.hypot(d[0], d[1]));
  const axis       = [d[0] / length, d[1] / length], side       = [-axis[1], axis[0]];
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
  const line = Array.from(drift, (off, i)       => {
    const t = (i / STATIONS) * length;
    return [a[0] + axis[0] * t + side[0] * off, a[1] + axis[1] * t + side[1] * off];
  });
  return { line, axis, length, rigid: RIGID[part.id] };
}

/** 関節をまたぐ重み。前後の骨への距離の差で決めるので、深く折れて描かれた脚でも、ももとすねを取り違えない。 */
function weigh(p      , joints        , ends        , out              , at        )       {
  const n = joints.length;
  for (let j = 1; j < n; j++) {
    const before = reach(p, joints, ends, 0, j - 1), after = reach(p, joints, ends, j, n - 1);
    const size = (i        ) => Math.hypot(ends[i][0] - joints[i][0], ends[i][1] - joints[i][1]);
    // 腰の骨は短いので、胴は長い方に合わせて広く曲げる。
    const r = 0.36 * (n === 2 && j === 1 ? Math.max(size(0), size(1)) : Math.min(size(j - 1), size(j)));
    out[at + j - 1] = smooth(0.5 + (before - after) / (2 * Math.max(1, r)));
  }
}

/** パーツに網をかける。絵のない升は捨て、頂点がおよそ budget 個になる細かさを探す。 */
function weave(rig     , piece       , ends        , mask                  , budget        )       {
  const [x, y, w, h] = piece.part.rect;
  const filled = (u0        , v0        , u1        , v1        )          => {
    if (!mask) return true;
    const c1 = Math.min(mask.cols - 1, Math.floor(u1 * mask.cols + 0.5)), r1 = Math.min(mask.rows - 1, Math.floor(v1 * mask.rows + 0.5));
    for (let r = Math.max(0, Math.floor(v0 * mask.rows - 0.5)); r <= r1; r++) {
      for (let c = Math.max(0, Math.floor(u0 * mask.cols - 0.5)); c <= c1; c++) if (mask.data[r * mask.cols + c]) return true;
    }
    return false;
  };
  const cells = (cols        , rows        )                     => {
    const out                     = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (filled(c / cols, r / rows, (c + 1) / cols, (r + 1) / rows)) out.push([c, r]);
    return out;
  };
  const corners = (list                    , cols        ) => new Set(list.flatMap(([c, r]) => {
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

  const at = new Map                (), order                     = [];
  const vertex = (c        , r        )         => {
    const key = r * (cols + 1) + c;
    if (!at.has(key)) { at.set(key, order.length); order.push([c, r]); }
    return at.get(key) ;
  };
  const index           = [];
  for (const [c, r] of kept) {
    const [a, b, d, e] = [vertex(c, r), vertex(c + 1, r), vertex(c, r + 1), vertex(c + 1, r + 1)];
    index.push(a, b, d, b, e, d);
  }
  const count = order.length, extra = piece.bones.length - 1;
  const mesh       = { uv: new Float32Array(count * 2), index: new Uint16Array(index), count, rest: new Float32Array(count * 2), weights: new Float32Array(count * extra) };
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
      mesh.along .set([t, p[0] - lerp(line[k][0], line[k + 1][0], f), p[1] - lerp(line[k][1], line[k + 1][1], f)], i * 3);
    }
  });
  if (piece.hub) hem(piece, mesh);
  return mesh;
}

/** すその頂点が、前の脚と後ろの脚のどちらに従うか。 */
function hem(piece       , mesh      )       {
  const [hx, hy] = piece.hub ;
  let low = Infinity;
  for (let i = 0; i < mesh.count; i++) low = Math.min(low, mesh.rest[i * 2 + 1]);
  const drop = Math.max(1, hy - low);
  const turn = (i        ) => angleOf(mesh.rest[i * 2] - hx, Math.min(mesh.rest[i * 2 + 1] - hy, -drop * 0.25));
  let back = Infinity, front = -Infinity;
  for (let i = 0; i < mesh.count; i++) {
    if (mesh.rest[i * 2 + 1] > hy - drop * 0.45) continue;
    back = Math.min(back, turn(i));
    front = Math.max(front, turn(i));
  }
  for (let i = 0; i < mesh.count; i++) {
    mesh.hem [i * 2] = front > back ? clamp((turn(i) - back) / (front - back), 0, 1) : 0.5;
    mesh.hem [i * 2 + 1] = smooth((hy + drop * 0.05 - mesh.rest[i * 2 + 1]) / (drop * 0.7));
  }
}

/** 骨ごとに、絵の輪郭から 16 方向へ一番出ている点を選ぶ。寝た姿を地面に着けるのに使う。 */
function outlineOf(rig     , piece       , ends        , mask                  )                          {
  const [x, y, w, h] = piece.part.rect, n = piece.bones.length;
  const { cols, rows, data } = mask ?? { cols: 1, rows: 1, data: new Uint8Array([1]) };
  const best = new Map                                                     ();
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
function bendTo(from      , to      , a        , b        , side        )                   {
  const d = sub(to, from);
  const far = clamp(Math.hypot(d[0], d[1]), Math.abs(a - b) + 0.001 * (a + b), a + b);
  const line = angleOf(d[0], d[1]);
  const first = line + side * Math.acos(clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1));
  const elbow = [Math.sin(first) * a, -Math.cos(first) * a];
  return [first, angleOf(Math.sin(line) * far - elbow[0], -Math.cos(line) * far - elbow[1])];
}

const point = (at      , angle        , length        )       => [at[0] + Math.sin(angle) * length, at[1] - Math.cos(angle) * length];

/** 構え → 関節の位置。骨の長さは変わらない。 */
function solve(body      , s        )        {
  const { bones: rest, leg } = body, beast = body.rig.skeleton .style === 'beast';
  const out                        = {};
  const set = (name        , at      , turn        ) => {
    const b = rest[name];
    out[name] = { at, tip: point(at, b.angle + turn, b.length), turn };
  };
  /** 親の骨に固定された点。 */
  const on = (parent        , p      )       => add(out[parent].at, spinBy(sub(p, rest[parent].at), out[parent].turn));

  // 四つんばいは腰ごと傾き、立ち姿は主に腰から上が傾く。背骨の曲げは腰と胸で逆に回す。
  const lean = deg(s.lean), arch = deg(s.arch);
  set('hips', [rest.hips.at[0] + s.x * leg, rest.hips.at[1] + s.y * leg], -lean * (beast ? 0.88 : 0.4) + arch * 0.5);
  set('torso', on('hips', rest.torso.at), -lean - arch * 0.5);
  set('head', on('torso', rest.head.at), -deg(s.head));

  for (const n of ['N', 'F']         ) {
    const roll = s.roll * leg * (n === 'N' ? 1 : -1);
    const limb = (names                                   , side        , at      , plant        , spot       , what                 ) => {
      const [a, b, c] = names.map((name) => rest[name]);
      // かかとが浮けばつま先、つま先が浮けばかかとを軸に回る。手は指先が軸。
      const tilt = deg(s[`${what}_${spot}_a`]);
      const contact       = what === 'foot' && tilt > 0 ? [c.at[0] - c.length * 0.15, c.tip[1]] : c.tip;
      const goal = add(about(c.at, contact, tilt), [s[`${what}_${spot}_x`] * leg, s[`${what}_${spot}_y`] * leg]);
      const [p, q] = plant > 0 ? bendTo(at, goal, a.length, b.length, side) : [0, 0];
      const free = what === 'hand';
      // 置いた手と、角度で動かす手の間は、角度で混ぜる。位置で混ぜると骨が縮む。
      const mix = (key        , bone      , planted        )         => {
        const own = free ? deg(s[key        ]) : planted;
        return own + wrap(planted - own) * plant - bone.angle + (free ? deg(s[`d_${key        }`]) : 0);
      };
      const turns = [mix(names[0], a, p), mix(names[1], b, q), mix(names[2], c, c.angle + tilt)];
      if (names[0] === 'upper_N' && s.grab > 0 && body.handle) {
        // 握りの中心が柄に重なる手首の位置を求める。
        const grip       = rest.weapon_N ? sub(rest.weapon_N.at, c.at) : [(c.tip[0] - c.at[0]) * 0.6, (c.tip[1] - c.at[1]) * 0.6];
        const pair = bendTo(at, sub(on('torso', body.handle), spinBy(grip, turns[2])), a.length, b.length, 1);
        [a, b].forEach((bone, i) => { turns[i] += wrap(pair[i] - bone.angle - turns[i]) * clamp(s.grab, 0, 1); });
      }
      const lay = () => {
        set(names[0], at, turns[0]);
        set(names[1], out[names[0]].tip, turns[1]);
        set(names[2], out[names[1]].tip, turns[2]);
        const w = names[0].replace('upper', 'weapon')        ;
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

  const middle       = [(out.hips.at[0] + out.torso.tip[0]) / 2, (out.hips.at[1] + out.torso.tip[1]) / 2];
  const spin = deg(s.spin);
  if (spin) for (const j of Object.values(out)) {
    j.at = about(j.at, middle, spin);
    j.tip = about(j.tip, middle, spin);
    j.turn += spin;
  }
  const flat = Math.cos(deg(s.turn));
  const posed        = { bones: out, middle, squash: Math.abs(flat) < 0.2 ? (flat < 0 ? -0.2 : 0.2) : flat, stance: s };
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

function lift(posed       , by        )       {
  posed.middle = [posed.middle[0], posed.middle[1] + by];
  for (const j of Object.values(posed.bones)) { j.at = [j.at[0], j.at[1] + by]; j.tip = [j.tip[0], j.tip[1] + by]; }
}

/** 体（布と尾を除く）の一番低い点の高さ。 */
function lowest(body      , posed       )         {
  let low = Infinity;
  for (const o of body.outline) {
    if (!shown(body, posed.stance, o.piece.id)) continue;
    const at = placer(body, o.piece, posed);
    for (let i = 0; i < o.count; i++) low = Math.min(low, at(o.rest[i * 2], o.rest[i * 2 + 1], o.weights, i)[1]);
  }
  return Number.isFinite(low) ? low : 0;
}

/** 今の構えで、このパーツを描くか。抜刀と、目と口の絵は一瞬で切り替える。 */
function shown(body      , s        , id        )          {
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
function placer(body      , piece       , posed       ) {
  const { bones, joints, angles, scale } = piece, n = bones.length, extra = n - 1;
  const root = joints[0], base = posed.bones[bones[0]].at;
  const turns = bones.map((name, i) => posed.bones[name].turn + body.bones[name].angle - angles[i]);
  // 揺れや向きが 180 度をまたいでも、関節は近い方へ曲げる。
  const bends = turns.map((t, i) => (i ? wrap(t - turns[i - 1]) : t));
  const c0 = Math.cos(bends[0]), s0 = Math.sin(bends[0]);
  // 別の絵の腕は骨の長さが少し違うので、関節のずれを重みで配って、手を手首の上に戻す。
  const gaps         = [];
  if (piece.part.rest && extra) {
    let at       = [...base], turn = 0;
    for (let j = 1; j < n; j++) {
      turn += bends[j - 1];
      at = add(at, spinBy([(joints[j][0] - joints[j - 1][0]) * scale, (joints[j][1] - joints[j - 1][1]) * scale], turn));
      gaps.push(sub(posed.bones[bones[j]].at, at));
    }
  }
  return (x        , y        , weights              , i        )       => {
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


/** 揺れの軸を曲げた線。長さは変わらない。 */
function bent(line        , bend      )         {
  const out = [line[0]];
  for (let i = 0; i < STATIONS; i++) out.push(add(out[i], spinBy(sub(line[i + 1], line[i]), (bend[i] + bend[i + 1]) / 2)));
  return out;
}

/** 揺れるパーツの先の位置。尾の軌跡に使う。 */
function tipOf(body      , piece       , posed       , bend      )       {
  const at = bent(piece.swing .line, bend)[STATIONS];
  const p = placer(body, piece, posed)(at[0], at[1], new Float32Array(piece.bones.length - 1), 0);
  return [p[0], Math.max(0, p[1])];
}

/** 網の全頂点を動かす。`bend` は布と尾だけに渡す。結果は体の座標。 */
function skin(body      , piece       , mesh      , posed       , bend       )               {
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
      const t = mesh.along [i * 3], k = Math.min(STATIONS - 1, Math.floor(t)), f = t - k;
      const dx = mesh.along [i * 3 + 1], dy = mesh.along [i * 3 + 2], a = lerp(bend [k], bend [k + 1], f) * swing .rigid;
      const c = Math.cos(a), s = Math.sin(a);
      sx = lerp(line[k][0], line[k + 1][0], f) + dx * c - dy * s - x;
      sy = lerp(line[k][1], line[k + 1][1], f) + dx * s + dy * c - y;
    }
    if (legs) {
      const a = lerp(legs[0], legs[1], mesh.hem [i * 2]) * mesh.hem [i * 2 + 1];
      const c = Math.cos(a), s = Math.sin(a), dx = x - piece.hub [0], dy = y - piece.hub [1];
      x = piece.hub [0] + dx * c - dy * s;
      y = piece.hub [1] + dx * s + dy * c;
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
function strides(body      , posed       )                   {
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
function layered(body      , s        )          {
  const list = body.pieces.filter((p) => shown(body, s, p.id));
  if (s.over_N <= 0.5) return list;
  const arm = (p       ) => p.id === 'arm_N' || p.id === 'arm_N@draw' || p.id === 'weapon_N';
  return [...list.filter((p) => !arm(p)), ...list.filter(arm)];
}

/** 体の座標の点に、turn の縮みをかける。軌跡や印を体とそろえるため。 */
const placed = (posed       , p      )       => [posed.middle[0] + (p[0] - posed.middle[0]) * posed.squash, p[1]];

/** 軸の先にかかる力。重力と風が、揺れの軸をどちらへ回すか（反時計回りが +）。 */
function pull(axis      , home      , gravity        , wind        )         {
  return gravity * (home[0] - axis[0]) + wind * axis[1];
}

/**
 * 格闘動作の書き方。動作は「数値ごとの譜面」で、書いていない数値は待機の構えのまま動かない。
 *
 * 1 行は [秒, 構え, 緩急]。緩急は、その行へどう着くかを表す。数値ごとに別々の行を拾うので、
 * 腰が先、腕が後、尾が最後、というずらしは、行を分けて書くだけでできる。
 */


const EASES = {
  linear: (t        ) => t,
  smooth,
  /** 溜めてから加速する。 */
  in: (t        ) => t ** 3,
  /** 着いてから減速する。 */
  out: (t        ) => 1 - (1 - t) ** 3,
  /** 最初の数コマでほぼ着き、残りで伸びきる。一撃と飛び出し。 */
  snap: (t        ) => 1 - (1 - t) ** 7,
  /** 少し行き過ぎて戻る。 */
  over: (t        ) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  /** 跳ぶ、落ちる。 */
  rise: (t        ) => 1 - (1 - t) ** 2,
  fall: (t        ) => t * t,
  /** 着く瞬間に切り替える。 */
  hold: (t        ) => (t >= 1 ? 1 : 0),
};
/** flow は前後の行からなめらかな曲線を作る。歩きや走りの輪に使う。 */


/** 手足は前後（front, back）でも、手前と奥（N, F）でも書ける。どちらが前かは絵で決まる。 */

/** null は絵のままの角度。 */




/** 一度だけ光って消える印。 */













/** 動作のデータ。seconds、loop、hits は書き出しにもそのまま載る。 */




















const CREEP = 0.08;

/** 当たりで時間を止める。止まっている間も、ごくわずかに進む。 */
function warp(t        , seconds        , stops                              = [])         {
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

const TURNS = new Set           (['spin', 'turn', ...LIMBS]);

function read(track       , t        , loop        )         {
  const n = track.length;
  if (n === 1) return track[0].to;
  let i = 0;
  while (i < n && track[i].at <= t) i++;
  const key = (k        ) => {
    const j = ((k % n) + n) % n;
    return { ...track[j], at: track[j].at + loop * Math.floor(k / n) };
  };
  if (!loop && i === n) return track[n - 1].to;
  if (!loop && i === 0) return track[0].to;
  const a = key(i - 1), b = key(i), span = b.at - a.at;
  if (span <= 0) return b.to;
  const q = clamp((t - a.at) / span, 0, 1);
  if (b.ease !== 'flow') return lerp(a.to, b.to, EASES[b.ease](q));
  const slope = (k        ) => {
    if (!loop && (k <= 0 || k >= n - 1)) return 0;
    const before = key(k - 1), after = key(k + 1);
    return (after.to - before.to) / Math.max(1e-6, after.at - before.at);
  };
  const p = slope(i - 1) * span, r = slope(i) * span, q2 = q * q, q3 = q2 * q;
  return (2 * q3 - 3 * q2 + 1) * a.to + (q3 - 2 * q2 + q) * p + (-2 * q3 + 3 * q2) * b.to + (q3 - q2) * r;
}

/** 前後の書き方をそろえ、null を絵の角度に置き換える。 */
function plain(body      , pose      )                        {
  return Object.entries(pose).map(([name, value]) => {
    const m = /^(foot|hand|plant)_([NF])(_[xya])?$/.exec(name);
    const key = (m && (m[3] || m[1] === 'plant')
      ? `${m[1]}_${body.front[m[1] === 'foot' ? 'foot' : 'hand'] === m[2] ? 'front' : 'back'}${m[3] ?? ''}` : name)             ;
    return [key, value ?? body.drawn[key]];
  });
}

/** 待機の構え。すべての動作はここから始まり、倒れる動作以外はここへ戻る。 */
const ready = (body      , pose      )         => ({ ...body.drawn, ...Object.fromEntries(plain(body, pose)) });

function compile(body      , name        , move      , base        )           {
  const { seconds, loop, stops, also } = move;
  const tracks = new Map                  ();
  for (const [at, pose, ease = loop ? 'flow' : 'smooth'] of move.keys) {
    for (const [key, to] of plain(body, pose)) {
      if (!tracks.has(key)) tracks.set(key, loop || at === 0 ? [] : [{ at: 0, to: base[key], ease: 'linear' }]);
      tracks.get(key) .push({ at, to, ease });
    }
  }
  if (!loop && !move.stay) for (const [key, track] of tracks) {
    const last = track[track.length - 1];
    if (last.at >= seconds) continue;
    // 1 回転した後は、巻き戻さずにそのまま終わる。
    const back = TURNS.has(key) ? last.to - (wrap(((last.to - base[key]) * Math.PI) / 180) * 180) / Math.PI : base[key];
    track.push({ at: seconds, to: back, ease: 'smooth' });
  }
  const pose = (time        )         => {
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
function mixStance(a        , b        , t        )         {
  const out = { ...b };
  for (const key of Object.keys(b)               ) {
    out[key] = TURNS.has(key) ? b[key] - (wrap(((b[key] - a[key]) * Math.PI) / 180) * 180) / Math.PI * (1 - t) : lerp(a[key], b[key], t);
  }
  return out;
}

/** 0..1..0 の山と、周期の波。譜面に重ねる動きに使う。 */
const bump = (from        , to        , t        )         => (t <= from || t >= to ? 0 : Math.sin(((t - from) / (to - from)) * Math.PI));
const pulse = (cycles        , t        , seconds        , shift = 0)         => Math.sin(2 * Math.PI * ((cycles * t) / seconds + shift));

/** 腕を絶対角で動かす。plant を切り、地面から離す。 */
const arm = (n           , upper        , lower        , hand        )       => ({ [`upper_${n}`]: upper, [`lower_${n}`]: lower, [`hand_${n}`]: hand });
const near = (upper        , lower        , hand        , weapon         )       => ({ ...arm('N', upper, lower, hand), ...(weapon === undefined ? {} : { weapon_N: weapon }) });

/** 四肢の 1 歩：地面を後ろへ押し（duty まで）、持ち上げて前へ戻す。 */
const pace = (s        , limb                                                         , phase        , o                                                                            ) => {
  const p = ((phase % 1) + 1) % 1, { mid, stride, lift, duty, bend = 22 } = o;
  const q = (p - duty) / (1 - duty), up = p < duty ? 0 : Math.sin(Math.PI * q);
  s[`${limb}_x`] = mid + (p < duty ? lerp(stride, -stride, p / duty) : lerp(-stride, stride, smooth(q)));
  s[`${limb}_y`] = lift * up;
  s[`${limb}_a`] = -bend * (p < duty ? smooth((p / duty - 0.6) / 0.4) : (1 - q) ** 1.5 - 0.5 * bump(0.6, 1, q));
};
/** 描かれた手足は前後に開いているので、走るときは真下に寄せる。 */
const under = (body      ) => {
  const { bones, leg, front } = body;
  const mid = (hang        , end        ) => (bones[hang] && bones[end] ? (bones[hang].at[0] - bones[end].tip[0]) / leg : 0);
  const back = front.foot === 'N' ? 'F' : 'N', hand = front.hand === 'N' ? 'F' : 'N';
  return {
    foot_front: mid(`thigh_${front.foot}`, `foot_${front.foot}`), foot_back: mid(`thigh_${back}`, `foot_${back}`),
    hand_front: mid(`upper_${front.hand}`, `hand_${front.hand}`), hand_back: mid(`upper_${hand}`, `hand_${hand}`),
  };
};

const NEAR = ['upper_N', 'lower_N', 'hand_N'];
const ARMS = [...NEAR, 'upper_F', 'lower_F', 'hand_F'];
/** 1 回転。30 コマ毎秒で、薄い横顔のコマが重ならない間合い。 */
const whirl = (from        , turns        , sign = 1)        => [
  [from, { turn: 360 * turns }, 'linear'], [from + 0.033, { turn: 360 * turns + sign * 42 }, 'linear'], [from + 0.067, { turn: 360 * turns + sign * 170 }, 'linear'],
  [from + 0.1, { turn: 360 * turns + sign * 322 }, 'linear'], [from + 0.117, { turn: 360 * (turns + sign) }, 'linear'],
];
/** 腰の真下から前へ ahead の向きに、腰から k 割の長さまで脚を伸ばす。a は足首の角度（0 以下）。倒れた姿の足のずれ [x, y]。 */
const stretch = ({ bones, leg }      , n           , k        , ahead = 0, a = 0)                   => {
  const hip = bones[`thigh_${n}`], { at, tip } = bones[`foot_${n}`], far = (hip.length + bones[`shin_${n}`].length) * k;
  // 足首の角度はつま先を軸に効くので、足首が動く分を引いておく。
  const turned = spinBy([at[0] - tip[0], at[1] - tip[1]], deg(a));
  return [(hip.at[0] - tip[0] - turned[0]) / leg + ahead, (hip.at[1] - far - tip[1] - turned[1]) / leg];
};

const { BEAST_READY, BEAST } = (() => {
/**
 * 四つんばいで戦う獣の動作。譜面の書き方は battle-motion.ts、数値の意味は battle.ts の Stance。
 *
 * どの攻撃も小さな見せ場にする：深い溜め → 2～4 コマの一撃 → 止め → 大きな余韻 → 決めの姿。
 */


/** 低く構えて、いつでも飛び出せる。 */
const BEAST_READY       = { x: -0.02, y: -0.08, lean: 3, arch: 9, head: -5, tail: 12, tail_curl: 8 };

const armed = (body      )          => body.has.has('weapon_sheathed') && body.has.has('weapon_N') && !!body.bones.weapon_N && !!body.bones.upper_N;

const idle       = {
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

const walk = (body      )       => {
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

const run = (body      )       => {
  const m = under(body), T = 16 / 30;
  const legs = (p        , apart = 0.07)       => ({ foot_front_x: m.foot_front + p, foot_back_x: m.foot_back + p - apart });
  const arms = (p        , apart = 0.08)       => ({ hand_front_x: m.hand_front + p, hand_back_x: m.hand_back + p - apart });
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
const coil = (at        , hold        , deep = 1)        => [
  [at, { x: -0.2 * deep, y: -0.21 * deep, lean: 10 * deep, arch: 20 * deep, head: -12, tail: 46 * deep, tail_curl: 30 }, 'out'],
  [hold, { x: -0.26 * deep, y: -0.25 * deep, lean: 12 * deep, arch: 26 * deep, head: -14, tail: 54 * deep }, 'linear'],
];
/** 手前の手が柄をつかみ、at で抜く。それまで刃は鞘の中にある。 */
const reach = (from        , at        )        => [
  [from, { plant_N: 1, grab: 0, hand_N: null }, 'linear'],
  [Math.min(at - 0.03, from + 0.13), { plant_N: 0, grab: 1, hand_N: 205 }, 'smooth'],
  [at - 0.01, { draw: 0 }, 'hold'], [at, { draw: 1 }, 'hold'],
  [at - 0.005, { grab: 1, ...near(-34, 160, 205, -72), trail_N: 0 }, 'linear'],
];
/** 刃を鞘へ運び、at で納める。納刀の瞬間に柄が光る。 */
const sheathe = (at        , slow        )        => [
  [at - slow, { grab: 0 }, 'linear'], [at, { grab: 1, hand_N: 205, weapon_N: 288 }, 'smooth'],
  [at - 0.01, { draw: 1 }, 'hold'], [at, { draw: 0 }, 'hold'], [at + 0.04, { grab: 1, hand_N: 205 }, 'linear'],
];

/** 居合い。低く飛び込みながら柄に手をかけ、すれ違いざまに抜き放つ。 */
const quickdraw       = {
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
const pounce       = {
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
const twinfang = (knife         )       => ({
  seconds: 1.05, loop: false, hits: [0.3, 0.42], needs: ARMS, stops: [[0.42, 0.09]],
  keys: [
    ...coil(0.1, 0.17, 0.8), ...(knife ? reach(0.03, 0.24) : [[0.12, { plant_N: 1 }, 'linear'], [0.2, { plant_N: 0, ...near(-60, -30, -20) }, 'smooth']]         ),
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
const finisher = (knife         )       => {
  /** 乱れ斬りの 1 打。振りかぶりは前の打の余韻が兼ねる。 */
  const cut = (at        , x        , y        , lean        , from      , to      , more       = {})        => [
    [at - 0.055, from, 'out'], [at, { ...to, x, y, lean, foot_front_x: x + 0.12, foot_front_y: Math.max(0, y), foot_back_x: x - 0.06, foot_back_y: Math.max(0, y * 0.8), foot_back_a: -34, ...more }, 'in'],
  ];
  const w = (angle        ) => (knife ? angle : undefined);
  const slash = (at        , angle        , size = 1.8, x = 0.12)        => ({ at, kind: 'slash', on: 'torso', size, angle, x: x + 0.2, y: -0.05 });
  return {
    seconds: 2.4, loop: false, hits: [0.47, 0.59, 0.71, 0.83, 0.95, 1.54], needs: ARMS, stops: [[1.54, 0.16]],
    keys: [
      // 沈む。毛が逆立ち、尾が震える。
      ...coil(0.2, 0.36, 1.1), [0.36, { wind: 0.7 }, 'in'],
      ...(knife ? reach(0.2, 0.42) : [[0.3, { plant_N: 1 }, 'linear'], [0.4, { plant_N: 0, ...near(-70, -20, 0) }, 'smooth']]         ),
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
      ]          : [
        [1.92, { x: 0.54, y: -0.16, lean: -6, arch: 10, head: -20, mouth: 1, plant_N: 0, plant_F: 0, ...near(-40, 20, 40), ...arm('F', 60, 110, 120), over_N: 0, tail: 44 }, 'over'],
        [2.08, { x: 0.52, mouth: 1, head: -18, upper_N: -44, foot_front_x: 0.62, foot_back_x: 0.44, plant_N: 0, plant_F: 0 }, 'linear'],
        [2.1, { tail: 40, tail_curl: 0 }, 'linear'], [2.17, { tail: 62, tail_curl: 70 }, 'snap'],
        [2.24, { x: 0.24, mouth: 0, plant_N: 1, plant_F: 1, foot_front_y: 0.06, foot_back_y: 0.06 }, 'smooth'],
      ]         ),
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
      ...(knife ? [{ at: 2.16, kind: 'flash', on: 'grip', size: 0.8 }]            : []),
    ],
  };
};

/** 後ろ足で立って天を仰ぎ、両手で大地を打つ。 */
const cast       = {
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
const sing = (body      )       => {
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

const hurt       = {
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

const stun       = {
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
const supine = (body      , x        , limp = 1)       => {
  const { front } = body;
  const [fx, fy] = stretch(body, front.foot, lerp(0.72, 0.93, limp), lerp(0.24, 0.05, limp));
  const [bx, by] = stretch(body, front.foot === 'N' ? 'F' : 'N', lerp(0.66, 0.995, limp), lerp(0.14, 0, limp));
  return {
    lean: -80, arch: 4, head: -14, floor: 1, eyes: 0, plant_N: 0, plant_F: 0, tail: -34, tail_curl: 10,
    x, foot_front_x: x + fx, foot_front_y: fy, foot_front_a: 0, foot_back_x: x + bx, foot_back_y: by, foot_back_a: 0,
  };
};
const death = (body      )       => ({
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
const prone = (body      , x        , folded        )       => {
  const m = under(body);
  return {
    floor: 1, x, y: lerp(-0.56, -0.5, folded), lean: lerp(21, 6, folded), arch: -2, eyes: 0, foot_front_x: x + m.foot_front - lerp(0.88, 0.2, folded), foot_back_x: x + m.foot_back - lerp(0.72, 0.1, folded),
    foot_front_y: 0, foot_back_y: 0, foot_front_a: lerp(-74, -20, folded), foot_back_a: lerp(-74, -20, folded),
  };
};
/** 腕が一本ずつ崩れ、胸から沈む。尾が最後に落ちる。 */
const death1 = (body      )       => ({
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
const death2 = (body      )       => ({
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
const zzz = (body      )       => {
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
const zzzzz = (body      )       => {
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

const BEAST                                                = {
  idle, walk, run,
  attack1: (body) => (armed(body) ? quickdraw : pounce),
  attack2: (body) => twinfang(armed(body)),
  superattack: (body) => finisher(armed(body)),
  cast, sing, hurt, stun, death, death1, death2, zzz, zzzzz,
};

return { BEAST_READY, BEAST };
})();
const { UPRIGHT_READY, UPRIGHT } = (() => {
/**
 * 二本足で戦う人の動作。刃物はいつも手前の手（N）にあり、手は地面に着かない。
 *
 * 手足の角度は絶対角なので、絵の中でどう構えていても同じ動きになる。素手なら同じ軌道で殴る。
 */


/** 半身で腰を落とし、刃を前へ向ける。 */
const UPRIGHT_READY       = {
  y: -0.07, lean: 7, arch: 4, head: 0, tail: 4, draw: 1,
  ...near(-34, 44, 56, 84), ...arm('F', 34, 98, 104),
};
const far = (upper        , lower        , hand        )       => arm('F', upper, lower, hand);
/** 両足を、腰の真下から見た位置に置く。 */
const feet = (body      , front        , back        , more       = {})       => {
  const m = under(body);
  return { foot_front_x: m.foot_front + front, foot_back_x: m.foot_back + back, ...more };
};

const idle       = {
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

const walk = (body      )       => {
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
const run = (body      )       => {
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
const coil = (at        , hold        , deep = 1)        => [
  [at, { x: -0.16 * deep, y: -0.2 * deep, lean: 16 * deep, arch: 18 * deep, head: -8, ...near(-76, -30, -20, 214), ...far(66, 92, 96) }, 'out'],
  [hold, { x: -0.2 * deep, y: -0.24 * deep, lean: 20 * deep, arch: 22 * deep, upper_N: -86, lower_N: -42, weapon_N: 206 }, 'linear'],
];

/** 跳び込みざま、回りながら真上から斬り下ろす。 */
const attack1 = (body      )       => ({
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
const attack2 = (body      )       => ({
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
const superattack = (body      )       => {
  const step = (at        , x        , y        , lean        , wind      , to      , more       = {})        => [
    [at - 0.055, wind, 'out'], [at, { ...to, x, y, lean, ...feet(body, x + 0.34, x - 0.32, { foot_front_y: Math.max(0, y), foot_back_y: Math.max(0, y * 0.7), foot_back_a: -40 }), ...more }, 'in'],
  ];
  const slash = (at        , angle        , size = 1.9)        => ({ at, kind: 'slash', on: 'torso', size, angle, x: 0.4, y: -0.1 });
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
const cast = (body      )       => ({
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
const sing = (body      )       => {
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

const hurt       = {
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

const stun       = {
  seconds: 1.6, loop: true, hits: [], needs: ARMS, keys: [],
  also: (t, s) => {
    const T = 1.6, sway = pulse(1, t, T), late = pulse(1, t, T, -0.14);
    Object.assign(s, { x: 0.05 * sway, y: -0.12 + 0.02 * pulse(2, t, T), lean: 14 + 9 * sway, arch: 20 - 4 * late, head: 22 - 10 * late, eyes: 0, stars: 1, tail: -30 + 5 * late, wind: 0 });
    Object.assign(s, near(6 + 10 * late, 12 + 16 * late, 12 + 18 * late, 26 + 12 * late), far(12 + 12 * late, 20 + 18 * late, 20 + 20 * late));
  },
};

/** 仰向け。立った姿を後ろへ 90 度倒し、脚を伸ばす。 */
const supine = (body      , x        , limp = 1)       => {
  const { front } = body, back = front.foot === 'N' ? 'F' : 'N';
  const [fx, fy] = stretch(body, front.foot, lerp(0.8, 0.94, limp), lerp(0.3, 0.12, limp), -20), [bx, by] = stretch(body, back, lerp(0.8, 0.995, limp), lerp(0.16, 0, limp), -30);
  return { x, lean: lerp(6, -2, limp), arch: 2, head: -10, floor: 1, eyes: 0, tail: -30, foot_front_x: x + fx, foot_front_y: fy, foot_front_a: -20, foot_back_x: x + bx, foot_back_y: by, foot_back_a: -30 };
};
const death = (body      )       => ({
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
const kneel = (body      , x        , low = 0)       => ({ floor: 1, x, y: lerp(-0.44, -0.62, low), ...feet(body, x - 0.34 - 0.06 * low, x - 0.4 - 0.06 * low, { foot_front_y: 0, foot_back_y: 0, foot_front_a: -78, foot_back_a: -78 }) });
/** ひざから崩れ、前へ倒れ伏す。 */
const death1 = (body      )       => ({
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
function lying(body      , x        )       {
  const { front } = body, [fx, fy] = stretch(body, front.foot, 0.997, -0.04, -60), [bx, by] = stretch(body, front.foot === 'N' ? 'F' : 'N', 0.997, -0.1, -66);
  return { y: 0, foot_front_x: x + fx, foot_front_y: fy, foot_front_a: -60, foot_back_x: x + bx, foot_back_y: by, foot_back_a: -66 };
}

/** 斬られた勢いで回り、横ざまに崩れる。 */
const death2 = (body      )       => ({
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
const zzz = (body      )       => {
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
const zzzzz = (body      )       => {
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

const UPRIGHT                                                = { idle, walk, run, attack1, attack2, superattack, cast, sing, hurt, stun, death, death1, death2, zzz, zzzzz };

return { UPRIGHT_READY, UPRIGHT };
})();
/**
 * 格闘動作の光：軌跡、火花、土ぼこり、眠りの Z、めまいの星。
 *
 * 絵は 128 x 128 のアルファだけの板 1 枚にすべて描いてあり、色は頂点で付ける。加算合成は使わず、
 * 白い芯と色の縁を重ねて光って見せる。どの出力先でも、ふつうのアルファ合成だけで同じ絵になる。
 */



const SHEET = 128;
/** 板の中の位置：x、y、幅、高さ。 */
const PATCH = {
  glow: [0, 0, 48, 48], glint: [48, 0, 48, 48], claw: [96, 0, 32, 32], blade: [96, 32, 32, 32],
  puff: [0, 48, 48, 48], ring: [48, 48, 48, 48], slash: [64, 96, 64, 16], solid: [96, 64, 32, 32],
  zed: [0, 96, 32, 32], star: [32, 96, 32, 32],
}         ;


const WHITE         = [1, 1, 1];
const DUST         = [0.8, 0.76, 0.7];
const mixed = (a        , b        , t        )         => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** 毎回同じになる乱数。同じ動作は必ず同じ絵になる。 */
const noise = (i        )         => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

/** 線分までの距離。Z と星の形を描く。 */
const segment = (x        , y        , a      , b      )         => {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
};
const SHAPES                                                  = { // x, y は -1..1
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
function drawSheet()             {
  const out = new Uint8Array(SHEET * SHEET);
  for (const [name, [x0, y0, w, h]] of Object.entries(PATCH)                                                        ) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const edge = name === 'glow' || name === 'glint' || name === 'puff' || name === 'ring' || name === 'zed' || name === 'star' || name === 'slash';
      if (edge && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) continue; // となりの絵がにじみ込まない
      out[(y0 + y) * SHEET + x0 + x] = Math.round(255 * clamp(SHAPES[name](((x + 0.5) / w) * 2 - 1, ((y + 0.5) / h) * 2 - 1), 0, 1));
    }
  }
  return out;
}

/** 描く順に並ぶ、同じ絵を使う三角形の束。id が 'fx' なら光の板、他はパーツの名前。 */











/** 軌跡の 1 点。新しい順に並べる。 */


class Glow {
                   xy           = [];
                   uv           = [];
                   rgba           = [];
                   index           = [];
           tint        ;
  /** 左を向いて描くとき true。Z が鏡文字にならないようにする。 */
                   mirror         ;
  /** 軌跡が地面の線を越えてよい深さ。 */
                   depth        ;
  constructor(tint        , mirror         , unit        ) { this.tint = tint; this.mirror = mirror; this.depth = unit * 0.07; }

          vertex(patch       , x        , y        , u        , v        , colour        , alpha        )         {
    const [px, py, w, h] = PATCH[patch];
    this.xy.push(x, y);
    // 半ピクセル内側を読み、となりの絵を拾わない。
    this.uv.push((px + 0.5 + u * (w - 1)) / SHEET, (py + 0.5 + v * (h - 1)) / SHEET);
    this.rgba.push(...colour, clamp(alpha, 0, 1));
    return this.xy.length / 2 - 1;
  }

  /** 中心、横と縦の半径、傾き（ラジアン）。 */
  quad(patch       , at      , rx        , ry        , turn        , colour        , alpha        )       {
    if (alpha <= 0.004) return;
    const c = Math.cos(turn), s = Math.sin(turn);
    const [a, b, d, e] = ([[-1, 1], [1, 1], [-1, -1], [1, -1]]         ).map(([i, j]) => this.vertex(patch,
      at[0] + i * rx * c - j * ry * s, at[1] + i * rx * s + j * ry * c, (this.mirror ? 1 - i : 1 + i) / 2, (1 - j) / 2, colour, alpha));
    this.index.push(a, b, d, b, e, d);
  }

          strip(patch       , edge                , colours                  , alphas          )       {
    let last                          = null;
    edge.forEach(([p, q], i) => {
      // 長い刃の弧は地面の下へ回る。切り落とすと角張るので、手前の床をなでるように浅くつぶす。
      const low = (y        ) => (y < 0 ? this.depth * (Math.exp(y / this.depth) - 1) : y);
      const now                   = [this.vertex(patch, p[0], low(p[1]), 0.5, 0, colours[0], alphas[i]), this.vertex(patch, q[0], low(q[1]), 0.5, 1, colours[1], alphas[i])];
      if (last) this.index.push(last[0], now[0], last[1], now[0], now[1], last[1]);
      last = now;
    });
  }

  /** 刃の軌跡：外側が切っ先の道、内側へ薄れる三日月。古いほど細く、薄い。 */
  crescent(points         , life        )       {
    if (points.length < 2) return;
    const old = points.map((p) => clamp(p.age / life, 0, 1));
    const inner = (i        , share        )       => {
      const { at, inner: root = at } = points[i], k = share * (1 - old[i] ** 1.5);
      return [lerp(at[0], root[0], k), lerp(at[1], root[1], k)];
    };
    const alpha = points.map((p, i) => p.alpha * (1 - old[i]) ** 0.7);
    this.strip('blade', points.map((p, i) => [p.at, inner(i, 1)]), [mixed(this.tint, WHITE, 0.35), this.tint], alpha.map((a) => a * 0.85));
    this.strip('blade', points.map((p, i) => [p.at, inner(i, 0.3)]), [WHITE, WHITE], alpha);
  }

  /** 爪と尾の軌跡：道に沿う細い帯を、道と直角に並べる。 */
  ribbons(points         , life        , count        , gap        , width        )       {
    if (points.length < 2) return;
    const side = points.map((_, i)       => {
      const a = points[Math.max(0, i - 1)].at, b = points[Math.min(points.length - 1, i + 1)].at;
      const dx = a[0] - b[0], dy = a[1] - b[1], size = Math.hypot(dx, dy) || 1;
      return [-dy / size, dx / size];
    });
    for (let k = 0; k < count; k++) {
      const off = (k - (count - 1) / 2) * gap, reach = 1 - 0.18 * Math.abs(k - (count - 1) / 2);
      const old = points.map((p) => clamp(p.age / (life * reach), 0, 1));
      const edge = (thick        ) => points.map((p, i)               => {
        // 3 本は手もとで寄り、先へ行くほど開く。先端も古い端も細い。
        const w = thick * Math.min(1, (p.age / life) * 5 + 0.35) * (1 - old[i]) ** 0.8, o = off * (0.75 + 0.25 * old[i]);
        const c       = [p.at[0] + side[i][0] * o, p.at[1] + side[i][1] * o];
        return [[c[0] + side[i][0] * w, c[1] + side[i][1] * w], [c[0] - side[i][0] * w, c[1] - side[i][1] * w]];
      });
      const alpha = points.map((p, i) => p.alpha * (1 - old[i]) ** 0.6);
      this.strip('claw', edge(width), [this.tint, this.tint], alpha.map((a) => a * 0.8));
      this.strip('claw', edge(width * 0.42), [WHITE, WHITE], alpha);
    }
  }

  /** 一度きりの印。`age` は始まってからの秒数、`unit` は脚の長さ。true なら体の後ろに描くもの。 */
  burst(kind        , at      , age        , unit        , size        , angle        , seed        )       {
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
  stars(at      , unit        , turn        , amount        )       {
    for (let i = 0; i < 4; i++) {
      const a = 2 * Math.PI * (turn + i / 4), near = 0.5 - 0.5 * Math.sin(a);
      const size = unit * lerp(0.04, 0.066, near);
      this.quad('star', [at[0] + Math.cos(a) * unit * 0.25, at[1] + Math.sin(a) * unit * 0.07], size, size, a * 0.6, [1, 0.88, 0.42], amount * lerp(0.55, 1, near));
    }
  }

  /** 立ちのぼる Z。turn は 0..1 で 1 周し、輪の継ぎ目でつながる。 */
  sleep(at      , unit        , turn        , amount        )       {
    for (let i = 0; i < 3; i++) {
      const q = (turn + i / 3) % 1, size = unit * lerp(0.045, 0.1, q);
      const p       = [at[0] - unit * (0.05 + 0.3 * q - 0.04 * Math.sin(q * 9)), at[1] + unit * (0.06 + 0.52 * q)];
      this.quad('zed', p, size, size, -0.2 + 0.25 * Math.sin(q * 7), mixed(this.tint, WHITE, 0.5), amount * Math.min(1, q * 6, (1 - q) * 3));
    }
  }

  get empty()          { return this.index.length === 0; }

  batch(fade        )        {
    const rgba = new Float32Array(this.rgba);
    if (fade < 1) for (let i = 3; i < rgba.length; i += 4) rgba[i] *= fade;
    return { id: 'fx', xy: new Float32Array(this.xy), uv: new Float32Array(this.uv), rgba, index: new Uint16Array(this.index) };
  }
}

/** '#dcebff' → 0..1。読めなければ青白い月の光。 */
function parseColour(text         )         {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text ?? '');
  return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : [0.74, 0.87, 1];
}

/**
 * 格闘キャラクターの上演：動作の時刻 → 構え → 揺れ → 描く三角形の束。
 *
 * WebGL を使わないので、画面（fighter.ts）と書き出し（bake.mjs）が同じ計算を通り、同じ絵になる。
 */


/** 揺れと軌跡を計算する細かさ（毎秒）。一振りが 2 コマで終わっても、弧がなめらかになる。 */
const STEPS = 240;
const TRAIL = 0.13;
/** 残像：何秒前の姿を、どの濃さで。 */
const GHOSTS                     = [[0.13, 0.13], [0.088, 0.22], [0.045, 0.34]];
/** 布の種類ごとの、風で流れる角度、はためき、慣性、曲がりの上限。 */
const CLOTH                                                                                            = {
  tail: { wind: 0.22, flap: 0.05, lag: 0.55, limit: 1.5, phase: 0 },
  hair_back: { wind: 0.8, flap: 0.1, lag: 0.3, limit: 0.95, phase: 1.1 },
  cape: { wind: 0.8, flap: 0.13, lag: 0.25, limit: 0.9, phase: 2 },
  skirt: { wind: 0.5, flap: 0.09, lag: 0.2, limit: 0.75, phase: 3.2 },
};
const SPARE = { segments: [{ hz: 1.5, damping: 0.4 }, { hz: 1.3, damping: 0.35 }], inertia: 0.16, gravity: 0.5 };

/** 速い一振りは点の間が開くので、曲線で埋めて弧の角をなくす。 */
function rounded(points         , gap        )          {
  const out          = [];
  points.forEach((b, i) => {
    const a = points[Math.max(0, i - 1)], c = points[i + 1], d = points[Math.min(points.length - 1, i + 2)];
    out.push(b);
    if (!c) return;
    const n = Math.min(5, Math.floor(Math.hypot(c.at[0] - b.at[0], c.at[1] - b.at[1]) / gap));
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1), curve = (p      , q      , r      , s      )       => [0, 1].map((j) =>
        0.5 * (2 * q[j] + (r[j] - p[j]) * t + (2 * p[j] - 5 * q[j] + 4 * r[j] - s[j]) * t * t + (3 * q[j] - p[j] - 3 * r[j] + s[j]) * t ** 3))        ;
      const mid = b.inner && c.inner ? curve(a.inner , b.inner, c.inner, d.inner ) : undefined;
      out.push({ at: curve(a.at, b.at, c.at, d.at), inner: mid, age: lerp(b.age, c.age, t), alpha: lerp(b.alpha, c.alpha, t) });
    }
  });
  return out;
}

/** 刃が止まる所（振り始めと折り返し）では軌跡を消す。濃いまま切れると、板の端のように見える。 */
function tapered(points         , reach        )          {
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




class Performer {
           body      ;
  /** 待機の構え。 */
           base        ;
           moves = new Map                  ();
  physics = true;
  /** 他のどの動作よりも優先する数値。 */
  override                  = {};
  name = 'idle';
  /** 今の動作が始まってからの秒数。輪の動作では増え続ける。 */
  t = 0;
          clock = 0;
          past           = [];
          from                                                       = null;
                   swings         ;
                   glow        ;
                   spots = new Map             ();
  /** 抜刀と納刀の瞬間の、握りの光。 */
          glints                               = [];

  constructor(rig     , masks                    ) {
    this.body = prepare(rig, masks);
    const beast = rig.skeleton .style === 'beast';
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

  get actions()           { return [...this.moves.keys()]; }
  get move()           { return this.moves.get(this.name) ; }
  get now()         { return this.past[this.past.length - 1]; }
  /** 1 回きりの動作が終わったか。 */
  get done()          { return !this.move.loop && this.t >= this.move.seconds; }

          find(name        )           {
    const move = this.moves.get(name);
    if (!move) throw new Error(`This character has no action "${name}"`);
    return move;
  }

  /** 揺れも履歴も捨てて、動作の頭から始める。 */
  start(name        , t = 0)       {
    this.find(name);
    [this.name, this.t, this.from, this.past, this.glints] = [name, t, null, [], []];
    for (const s of this.swings) { s.chain.reset(); s.root = undefined; }
    this.sample(0);
  }

  /** 今の姿から次の動作へ移る。溜めの間だけ混ぜるので、一撃の速さは変わらない。 */
  play(name        )       {
    const move = this.find(name);
    this.from = { stance: this.now.posed.stance, span: move.loop ? 0.16 : 0.08, age: 0 };
    this.name = name;
    this.t = 0;
  }

  step(dt        )       {
    if (!(dt > 0)) return;
    const n = Math.max(1, Math.round(dt * STEPS));
    for (let i = 0; i < n; i++) this.sample(dt / n);
  }

          sample(dt        )       {
    this.t += dt;
    this.clock += dt;
    let stance = this.move.pose(this.t);
    if (this.from) {
      this.from.age += dt;
      if (this.from.age >= this.from.span) this.from = null;
      else stance = mixStance(this.from.stance, stance, smooth(this.from.age / this.from.span));
    }
    Object.assign(stance, this.override);
    const posed = solve(this.body, stance), bends                  = {};
    let tail                  ;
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
          sway(s       , posed       , dt        )               {
    const { piece, chain } = s, { axis, line } = piece.swing , { stance } = posed;
    const bone = posed.bones[piece.bones[0]], rest = this.body.bones[piece.bones[0]];
    const arm = spinBy([line[0][0] - rest.at[0], line[0][1] - rest.at[1]], bone.turn);
    const root       = [bone.at[0] + arm[0], bone.at[1] + arm[1]], way = spinBy(axis, bone.turn);
    const c = CLOTH[piece.id], unit = this.body.leg * 0.2;
    if (this.physics && dt > 0) {
      if (!s.root) [s.root, s.speed, s.turn] = [root, [0, 0], bone.turn];
      const speed       = [(root[0] - s.root[0]) / dt / unit, (root[1] - s.root[1]) / dt / unit];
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

          get blade()                        {
    const { stance } = this.now.posed;
    return this.body.bones.weapon_N && this.body.has.has('weapon_N') && shown(this.body, stance, 'weapon_N') ? 'weapon_N' : 'hand_N';
  }

  /** 印を出す場所。骨の名前なら先端。 */
          spot(posed       , on        )       {
    if (on === 'ground') return placed(posed, [posed.bones.hips.at[0], 0]);
    if (on === 'middle') return posed.middle;
    if (on === 'grip') return placed(posed, (posed.bones.weapon_N ?? posed.bones.hand_N ?? posed.bones.torso).at);
    const { front } = this.body, m = /^(hand|foot)_(front|back)$/.exec(on);
    const name = m ? `${m[1]}_${(front[m[1]          ] === 'N') === (m[2] === 'front') ? 'N' : 'F'}` : on;
    return placed(posed, (posed.bones[name] ?? posed.bones[name.replace('weapon', 'hand')] ?? posed.bones.torso).tip);
  }

          trace(side                    )          {
    const out          = [], { leg } = this.body;
    // 縦の軸で回るときは、手前と奥の差を高さに変えて、軌跡を平らな線ではなく輪にする。
    const orbit = (posed       , p      )       => {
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
      const cut = tool === 'weapon_N', reach = (k        )       => orbit(posed, [lerp(bone.at[0], tip[0], k), lerp(bone.at[1], tip[1], k)]);
      // 広げる量には上限を置く。長い刃は、それだけで十分に大きい。
      const at = cut ? reach(1 + Math.min(0.3, (0.12 * leg) / this.body.bones.weapon_N.length)) : orbit(posed, tip), last = out[out.length - 1];
      if (last && i > 0 && Math.hypot(at[0] - last.at[0], at[1] - last.at[1]) < leg * (cut ? 0.02 : 0.05)) continue;
      out.push({ at, age, alpha, inner: cut ? reach(-0.1) : undefined });
    }
    // 爪は 3 本 2 重に描くので、点を粗くして頂点を抑える。
    return tool === 'weapon_N' ? tapered(rounded(out, leg * 0.09), leg * 0.45) : rounded(out, leg * 0.15);
  }

  /** この瞬間の絵。奥から手前へ描く順。`mirror` は左向きに描くとき true。 */
  frame(mirror = true, hidden                      )          {
    const { body, now } = this, { posed, bends } = now, s = posed.stance, { leg } = body;
    const back = new Glow(this.glow, mirror, leg), front = new Glow(this.glow, mirror, leg), out          = [];
    const add = (piece       , mesh      , at        , colour        , alpha        ) => {
      if (hidden?.has(piece.id) || alpha <= 0.004) return;
      const rgba = new Float32Array(mesh.count * 4);
      for (let i = 0; i < rgba.length; i += 4) rgba.set([...colour, alpha], i);
      out.push({ id: piece.id, xy: skin(body, piece, mesh, at.posed, at.bends[piece.id]), uv: mesh.uv, rgba, index: mesh.index });
    };

    if (s.ghost > 0.02) for (const [ago, strength] of GHOSTS) {
      const old = this.past.find((m) => m.time >= this.clock - ago - 1e-6);
      if (!old || this.clock - old.time < ago * 0.8) continue;
      const moved = Math.max(...Object.keys(posed.bones).map((k) => Math.hypot(posed.bones[k].tip[0] - old.posed.bones[k].tip[0], posed.bones[k].tip[1] - old.posed.bones[k].tip[1])));
      const tint         = [0.35 + 0.6 * this.glow[0], 0.35 + 0.6 * this.glow[1], 0.35 + 0.6 * this.glow[2]];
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
      const p = this.spots.get(b) , low = b.kind === 'dust' || b.kind === 'ring';
      const at       = [p[0] + (b.x ?? 0) * leg, (low ? 0 : p[1]) + (b.y ?? 0) * leg];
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
  *take(name        , fps        , count = this.length(name, fps))                    {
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
  length(name        , fps        )         {
    const { loop, seconds } = this.find(name);
    return Math.max(1, Math.round(seconds * fps) + (loop ? 0 : 1));
  }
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

/** 頂点ごとに色と濃さを持つ三角形。残像と軌跡と火花を、体と同じ描き方で重ねる。 */
const PAINT_VERT = `#version 300 es
in vec2 a_pos; in vec2 a_uv; in vec4 a_color;
uniform vec4 u_view;
out vec2 v_uv; out vec4 v_color;
void main() { v_uv = a_uv; v_color = vec4(a_color.rgb * a_color.a, a_color.a); gl_Position = vec4(a_pos * u_view.xy + u_view.zw, 0.0, 1.0); }`;

const PAINT_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv; in vec4 v_color;
uniform sampler2D u_tex;
out vec4 color;
void main() { color = texture(u_tex, v_uv) * v_color; }`;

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
  /** 映す範囲：キャンバスピクセルでの x、y、幅、高さ。 */
  frame                                  ;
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
  /** 格闘キャラクターを描くときだけ作る。 */
          brush                                                                                                                                                                                  ;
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
    this.frame = [0, 0, ...rig.canvas];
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
    gl.bindAttribLocation(program, 2, 'a_color');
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

    const texture = this.upload(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image));
    return { part, opacity: 1, rest, live: rest.slice(), vao, lineVao, positions, count: triangles.length, lineCount: edges.length, texture };
  }

          upload(fill            )               {
    const gl = this.gl;
    const texture = gl.createTexture() ;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    fill();
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

          makeBrush()                                 {
    const gl = this.gl, points = gl.createBuffer() ;
    const vaoFor = (index             )                         => {
      const vao = gl.createVertexArray() ;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, points);
      for (const [at, size, offset] of [[0, 2, 0], [1, 2, 8], [2, 4, 16]]) {
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, size, gl.FLOAT, false, 32, offset);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
      gl.bindVertexArray(null);
      return vao;
    };
    const index = gl.createBuffer() , edges = gl.createBuffer() , alpha = drawSheet(), light = new Uint8Array(alpha.length * 4).fill(255);
    alpha.forEach((a, i) => { light[i * 4 + 3] = a; });
    return {
      program: this.link(PAINT_VERT, PAINT_FRAG), points, index, edges, vao: vaoFor(index), lines: vaoFor(edges),
      fx: this.upload(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SHEET, SHEET, 0, gl.RGBA, gl.UNSIGNED_BYTE, light)),
    };
  }

  /** 格闘キャラクターの束を、並んでいる順に描く。`place` は体の座標の原点（キャンバスピクセル）と、前の向き。 */
  paint(batches                  , place                                               , view      )       {
    const gl = this.gl;
    this.resize(view);
    const brush = (this.brush ??= this.makeBrush());
    const vertices = new Float32Array(batches.reduce((n, b) => n + b.xy.length * 4, 0));
    const index = new Uint16Array(batches.reduce((n, b) => n + b.index.length, 0));
    let v = 0, i = 0;
    const runs = batches.map((b) => {
      const start = i;
      for (const k of b.index) index[i++] = v + k;
      for (let k = 0; k < b.xy.length / 2; k++, v++) {
        vertices.set([b.xy[k * 2], b.xy[k * 2 + 1], b.uv[k * 2], b.uv[k * 2 + 1], b.rgba[k * 4], b.rgba[k * 4 + 1], b.rgba[k * 4 + 2], b.rgba[k * 4 + 3]], v * 8);
      }
      return [start, i - start]         ;
    });
    const [sx, sy, ox, oy] = this.viewVec, [x, y, sign] = place;
    const at = [sx * sign, -sy, ox + x * sx, oy + y * sy]         ;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(brush.program);
    gl.uniform4f(this.at(brush.program, 'u_view'), ...at);
    gl.uniform1i(this.at(brush.program, 'u_tex'), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(brush.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, brush.points);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.DYNAMIC_DRAW);
    batches.forEach((b, n) => {
      gl.bindTexture(gl.TEXTURE_2D, b.id === 'fx' ? brush.fx : this.byId.get(b.id) .texture);
      gl.drawElements(gl.TRIANGLES, runs[n][1], gl.UNSIGNED_SHORT, runs[n][0] * 2);
    });
    if (this.wireframe) {
      const edges           = [];
      batches.forEach((b, n) => {
        if (b.id !== 'fx') for (let k = runs[n][0]; k < runs[n][0] + runs[n][1]; k += 3) edges.push(index[k], index[k + 1], index[k + 1], index[k + 2], index[k + 2], index[k]);
      });
      gl.useProgram(this.lines);
      gl.uniform4f(this.at(this.lines, 'u_view'), ...at);
      gl.uniform4f(this.at(this.lines, 'u_tint'), 0.1, 0.5, 0.95, 0.4);
      gl.bindVertexArray(brush.lines);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(edges), gl.DYNAMIC_DRAW);
      gl.drawElements(gl.LINES, edges.length, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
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
    const [x, y, cw, ch] = this.frame;
    const fit = Math.min(w / cw, h / ch) * view.zoom;
    this.viewVec = [
      (2 * fit) / w, (-2 * fit) / h,
      (-fit * (cw + 2 * x)) / w + view.panX * 2, (fit * (ch + 2 * y)) / h - view.panY * 2,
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


/** シートに書き出せる 1 動作。 */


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
  /** 骨格（skeleton）のあるリグを動かすクラス。fighter.ts が自分を登録する。 */
  static fighter                           ;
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
    if (rig.skeleton && !Puppet.fighter) throw new Error('This character is a fighter: import fighter.js as well');
    return new (rig.skeleton ? Puppet.fighter  : Puppet)(canvas, rig, images);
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

  /** 待機を含む、すべての動作の長さ。 */
  get clips()         {
    return [{ name: 'idle', seconds: LOOP, loop: true }, ...this.actions.map((name) => ({ name, seconds: ACTIONS[name].seconds, loop: false }))];
  }

  /** `manual` と `override` に書ける数値の範囲と、何もしないときの値。 */
  get ranges()                                   { return RANGES; }
  get neutral()                         { return { ...NEUTRAL }; }

  /** 映す範囲の横と縦。 */
  get extent()                   { return [this.renderer.frame[2], this.renderer.frame[3]]; }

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
    this.breathe();
    this.onAction?.(null);
  }

  /** 次に自分から動くまでの間を決める。 */
            breathe()       { this.wait = this.rest[0] + this.random() * (this.rest[1] - this.rest[0]); }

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

/**
 * 格闘キャラクターを画面で動かす。Puppet と同じ呼び方で使えるので、スタジオもタグもシートも区別しなくてよい。
 *
 * 動きの作り方が立ち絵とまったく違うため、Puppet の中で分岐せず、時計と描画だけを受け継いで中身を差し替える。
 */


/** 手動調整できる数値の範囲。キャラクターにない骨の分は除く。 */
const SPAN                                               = {
  x: [-1, 1], y: [-0.7, 1.2], spin: [-180, 180], turn: [-180, 180], lean: [-90, 90], arch: [-60, 60], head: [-60, 60], roll: [-0.2, 0.2],
  floor: [0, 1], air: [0, 1], tail: [-90, 90], tail_curl: [-120, 120], wind: [-1, 1.5],
  ...Object.fromEntries(LIMBS.map((k) => [k, [-180, 270]])),
  ...Object.fromEntries((['foot', 'hand']         ).flatMap((k) => (['front', 'back']         ).flatMap((s) => [
    [`${k}_${s}_x`, [-1, 1]], [`${k}_${s}_y`, [0, 1]], [`${k}_${s}_a`, [-90, 90]]]))),
  plant_front: [0, 1], plant_back: [0, 1], grab: [0, 1], draw: [0, 1], over_N: [0, 1], eyes: [0, 1], mouth: [0, 1],
};

/** 絵のある所だけに網をかけ、輪郭で地面に触れさせるための、粗い有無の表。 */
function maskOf(image                )              {
  const { width, height } = image                                     ;
  const k = Math.min(1, 96 / Math.max(width, height));
  const cols = Math.max(1, Math.round(width * k)), rows = Math.max(1, Math.round(height * k));
  const pen = Object.assign(document.createElement('canvas'), { width: cols, height: rows }).getContext('2d', { willReadFrequently: true });
  if (!pen) return null;
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image                     , 0, 0, cols, rows);
  const { data } = pen.getImageData(0, 0, cols, rows);
  return { cols, rows, data: Uint8Array.from({ length: cols * rows }, (_, i) => (data[i * 4 + 3] > 8 ? 1 : 0)) };
}

class Fighter extends Puppet {
           performer           ;

  constructor(canvas                   , rig     , images                             , random               = Math.random) {
    super(canvas, rig, images, random);
    const masks = new Map              ();
    for (const [id, image] of images) {
      // 読み取れない画像でも、四角い網で動く。
      try { const mask = maskOf(image); if (mask) masks.set(id, mask); } catch { /* 他サイトの画像 */ }
    }
    this.performer = new Performer(rig, masks);
    // 跳躍と踏み込みが切れないよう、描かれた絵より広い範囲を映す。
    const { body } = this.performer, { origin, ground } = rig.skeleton ;
    const front = 2 * body.leg, back = 1.65 * body.leg, top = body.bones.head.tip[1] + 1.15 * body.leg;
    this.renderer.frame = [origin - (body.sign < 0 ? front : back), ground - top, front + back, top + 0.18 * body.leg];
    this.share();
  }

           get clips()         {
    return this.performer.actions.map((name) => ({ name, seconds: this.performer.moves.get(name) .seconds, loop: this.performer.moves.get(name) .loop }));
  }
  /** 待機（idle）以外の動作。 */
           get actions()           { return this.performer.actions.filter((name) => name !== 'idle'); }
           get action()                { return this.performer.name === 'idle' ? null : this.performer.name; }
           get ranges()                                   {
    const { bones } = this.performer.body;
    return Object.fromEntries(Object.entries(SPAN).filter(([key]) => (
      key.includes('_N') || key.includes('_F') ? key === 'over_N' || bones[key] : !/^(hand|plant)_/.test(key) || bones.hand_N || bones.hand_F)));
  }
           get neutral()                         { return { ...this.performer.base }; }

  /** 繰り返す動作は、次の動作か stopAction() まで続く。'idle' は待機に戻る。 */
           play(name        )       {
    if (name === 'idle') { this.stopAction(); return; }
    this.performer.play(name);
    this.lastAction = name;
    this.onAction?.(name);
  }

  /** 前回と違う攻撃を始める。 */
           next()       {
    if (this.action && this.performer.t < 0.45) return;
    const attacks = this.actions.filter((name) => this.performer.moves.get(name) .hits.length);
    const choice = attacks.filter((name) => name !== this.lastAction);
    const list = choice.length ? choice : attacks;
    if (list.length) this.play(list[Math.min(list.length - 1, Math.floor(this.random() * list.length))]);
  }

           stopAction()       {
    if (!this.action) return;
    this.performer.play('idle');
    this.breathe();
    this.onAction?.(null);
  }

           tick(dt        )       {
    if (!Number.isFinite(dt) || dt < 0) return;
    const { performer } = this;
    this.steer();
    performer.step(dt);
    // 倒れる動作は、倒れたまま次の指示を待つ。
    if (performer.done && !performer.move.stay) this.stopAction();
    else if (!this.action && this.autoAction && this.mode === 'auto' && (this.wait -= dt) <= 0) this.next();
    this.share();
  }

           draw()       {
    const { sign } = this.performer.body, { origin, ground } = this.rig.skeleton ;
    this.renderer.paint(this.performer.frame(sign < 0, this.renderer.hidden), [origin, ground, sign], this.view);
  }

           settle()       {
    this.steer();
    this.performer.start(this.performer.name, this.performer.t);
    this.share();
  }

           pose(name               , seconds = 0, idleTime = 0)       {
    if (!Number.isFinite(seconds) || !Number.isFinite(idleTime)) throw new RangeError('Invalid pose time');
    this.scripted = true;
    for (const _ of this.performer.take(name ?? 'idle', 60, 1)) this.performer.step(seconds + (name ? 0 : idleTime));
    this.share();
    this.draw();
  }

  ;        *poseFrames(name               , count        , fps        )                    {
    if (!Number.isSafeInteger(count) || count < 0 || !Number.isFinite(fps) || fps <= 0) throw new RangeError('Invalid frame count or fps');
    this.scripted = true;
    for (const i of this.performer.take(name ?? 'idle', fps, count)) {
      this.draw();
      yield i;
    }
    this.share();
  }

           resume()       {
    if (this.scripted) this.performer.start('idle');
    super.resume();
  }

  /** スライダーと外からの値を、動作より優先して渡す。知らない名前は無視する。 */
          steer()       {
    const { performer, ranges } = this, over                  = {};
    const take = (values        ) => {
      for (const [key, value] of Object.entries(values)) {
        if (ranges[key] && Number.isFinite(value)) over[key             ] = clamp(value, ...ranges[key]);
      }
    };
    if (this.mode === 'manual') take(this.manual);
    else {
      if (!this.autoBlink && !this.action) over.eyes = 1;
      if (this.voice > 0.3) over.mouth = 1;
    }
    take(this.override);
    performer.override = over;
    performer.physics = this.physics;
  }

          share()       { Object.assign(this.now, this.performer.now.posed.stance); }
}

Puppet.fighter = Fighter;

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




const clips = (puppet        )         => puppet.clips;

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
  const { count, w, h, cols, rows } = layout(clip, puppet.extent, height, fps);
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
      // 格闘キャラクターは横に広く動く。ページが大きさを決めていれば、そちらが勝つ。
      if (puppet.rig.skeleton) root.querySelector('style') .append(`:host{aspect-ratio:${puppet.extent.join('/')}}`);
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

export { LOOP, NEUTRAL, RANGES, clamp, lerp, smooth, ramp, deg, approach, EXPRESSIONS, Blink, blinkAt, idle, ACTIONS, FADE, fadeOpacity, Chain, makePose, isHeadPart, bodyPoint, turnHead, carryHead, headRoll, deformPoint, liveOpacity, LIMBS, STILL, STATIONS, kind, isCloth, angleOf, spinBy, wrap, bodySpace, prepare, bendTo, solve, lowest, shown, tipOf, skin, layered, placed, pull, warp, ready, compile, mixStance, bump, pulse, arm, near, pace, under, NEAR, ARMS, whirl, stretch, BEAST_READY, BEAST, UPRIGHT_READY, UPRIGHT, SHEET, drawSheet, Glow, parseColour, Performer, gridIndices, Renderer, checkRig, retry, Puppet, Fighter, MicMeter, japaneseSpeech, speechAt, clips, layout, renderSheet, UgokieCharacterElement };
