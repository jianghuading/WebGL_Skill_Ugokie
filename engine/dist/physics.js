/**
 * 髪と布の揺れ。
 *
 * 各チェーンは、動く根元からぶら下がる。根元から見ると、各節は根元の加速度で後ろへ振られる
 * 減衰振動子になる。必要なのは画面上の根元の実際の位置だけなので、根元を動かすものなら
 * 何でも（振り向き、傾き、体の傾き、腕）、パラメーターごとの重み表なしで揺れる。
 */
import { LOOP,                } from './types.js';
import { clamp } from './math.js';

/** 固定の時間刻み。30、60、120 fps のどれでも同じ揺れに見える。 */
const STEP = 1 / 240;
const MAX_ANGLE = 0.85;

export class Chain {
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
