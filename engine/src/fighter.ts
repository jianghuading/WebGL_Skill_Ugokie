/**
 * 格闘キャラクターを画面で動かす。Puppet と同じ呼び方で使えるので、スタジオもタグもシートも区別しなくてよい。
 *
 * 動きの作り方が立ち絵とまったく違うため、Puppet の中で分岐せず、時計と描画だけを受け継いで中身を差し替える。
 */
import type { Rig } from './types.ts';
import { clamp } from './math.ts';
import { LIMBS, type Mask, type Stance, type StanceKey } from './battle.ts';
import { Performer } from './performer.ts';
import { Puppet, type Clip } from './puppet.ts';

/** 手動調整できる数値の範囲。キャラクターにない骨の分は除く。 */
const SPAN: Partial<Record<StanceKey, [number, number]>> = {
  x: [-1, 1], y: [-0.7, 1.2], spin: [-180, 180], turn: [-180, 180], lean: [-90, 90], arch: [-60, 60], head: [-60, 60], roll: [-0.2, 0.2],
  floor: [0, 1], air: [0, 1], tail: [-90, 90], tail_curl: [-120, 120], wind: [-1, 1.5],
  ...Object.fromEntries(LIMBS.map((k) => [k, [-180, 270]])),
  ...Object.fromEntries((['foot', 'hand'] as const).flatMap((k) => (['front', 'back'] as const).flatMap((s) => [
    [`${k}_${s}_x`, [-1, 1]], [`${k}_${s}_y`, [0, 1]], [`${k}_${s}_a`, [-90, 90]]]))),
  plant_front: [0, 1], plant_back: [0, 1], grab: [0, 1], draw: [0, 1], over_N: [0, 1], eyes: [0, 1], mouth: [0, 1],
};

/** 絵のある所だけに網をかけ、輪郭で地面に触れさせるための、粗い有無の表。 */
function maskOf(image: TexImageSource): Mask | null {
  const { width, height } = image as { width: number; height: number };
  const k = Math.min(1, 96 / Math.max(width, height));
  const cols = Math.max(1, Math.round(width * k)), rows = Math.max(1, Math.round(height * k));
  const pen = Object.assign(document.createElement('canvas'), { width: cols, height: rows }).getContext('2d', { willReadFrequently: true });
  if (!pen) return null;
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image as CanvasImageSource, 0, 0, cols, rows);
  const { data } = pen.getImageData(0, 0, cols, rows);
  return { cols, rows, data: Uint8Array.from({ length: cols * rows }, (_, i) => (data[i * 4 + 3] > 8 ? 1 : 0)) };
}

export class Fighter extends Puppet {
  readonly performer: Performer;

  constructor(canvas: HTMLCanvasElement, rig: Rig, images: Map<string, TexImageSource>, random: () => number = Math.random) {
    super(canvas, rig, images, random);
    const masks = new Map<string, Mask>();
    for (const [id, image] of images) {
      // 読み取れない画像でも、四角い網で動く。
      try { const mask = maskOf(image); if (mask) masks.set(id, mask); } catch { /* 他サイトの画像 */ }
    }
    this.performer = new Performer(rig, masks);
    // 跳躍と踏み込みが切れないよう、描かれた絵より広い範囲を映す。
    const { body } = this.performer, { origin, ground } = rig.skeleton!;
    const front = 2 * body.leg, back = 1.65 * body.leg, top = body.bones.head.tip[1] + 1.15 * body.leg;
    this.renderer.frame = [origin - (body.sign < 0 ? front : back), ground - top, front + back, top + 0.18 * body.leg];
    this.share();
  }

  override get clips(): Clip[] {
    return this.performer.actions.map((name) => ({ name, seconds: this.performer.moves.get(name)!.seconds, loop: this.performer.moves.get(name)!.loop }));
  }
  /** 待機（idle）以外の動作。 */
  override get actions(): string[] { return this.performer.actions.filter((name) => name !== 'idle'); }
  override get action(): string | null { return this.performer.name === 'idle' ? null : this.performer.name; }
  override get ranges(): Record<string, [number, number]> {
    const { bones } = this.performer.body;
    return Object.fromEntries(Object.entries(SPAN).filter(([key]) => (
      key.includes('_N') || key.includes('_F') ? key === 'over_N' || bones[key] : !/^(hand|plant)_/.test(key) || bones.hand_N || bones.hand_F)));
  }
  override get neutral(): Record<string, number> { return { ...this.performer.base }; }

  /** 繰り返す動作は、次の動作か stopAction() まで続く。'idle' は待機に戻る。 */
  override play(name: string): void {
    if (name === 'idle') { this.stopAction(); return; }
    this.performer.play(name);
    this.lastAction = name;
    this.onAction?.(name);
  }

  /** 前回と違う攻撃を始める。 */
  override next(): void {
    if (this.action && this.performer.t < 0.45) return;
    const attacks = this.actions.filter((name) => this.performer.moves.get(name)!.hits.length);
    const choice = attacks.filter((name) => name !== this.lastAction);
    const list = choice.length ? choice : attacks;
    if (list.length) this.play(list[Math.min(list.length - 1, Math.floor(this.random() * list.length))]);
  }

  override stopAction(): void {
    if (!this.action) return;
    this.performer.play('idle');
    this.breathe();
    this.onAction?.(null);
  }

  override tick(dt: number): void {
    if (!Number.isFinite(dt) || dt < 0) return;
    const { performer } = this;
    this.steer();
    performer.step(dt);
    // 倒れる動作は、倒れたまま次の指示を待つ。
    if (performer.done && !performer.move.stay) this.stopAction();
    else if (!this.action && this.autoAction && this.mode === 'auto' && (this.wait -= dt) <= 0) this.next();
    this.share();
  }

  override draw(): void {
    const { sign } = this.performer.body, { origin, ground } = this.rig.skeleton!;
    this.renderer.paint(this.performer.frame(sign < 0, this.renderer.hidden), [origin, ground, sign], this.view);
  }

  override settle(): void {
    this.steer();
    this.performer.start(this.performer.name, this.performer.t);
    this.share();
  }

  override pose(name: string | null, seconds = 0, idleTime = 0): void {
    if (!Number.isFinite(seconds) || !Number.isFinite(idleTime)) throw new RangeError('Invalid pose time');
    this.scripted = true;
    for (const _ of this.performer.take(name ?? 'idle', 60, 1)) this.performer.step(seconds + (name ? 0 : idleTime));
    this.share();
    this.draw();
  }

  override *poseFrames(name: string | null, count: number, fps: number): Generator<number> {
    if (!Number.isSafeInteger(count) || count < 0 || !Number.isFinite(fps) || fps <= 0) throw new RangeError('Invalid frame count or fps');
    this.scripted = true;
    for (const i of this.performer.take(name ?? 'idle', fps, count)) {
      this.draw();
      yield i;
    }
    this.share();
  }

  override resume(): void {
    if (this.scripted) this.performer.start('idle');
    super.resume();
  }

  /** スライダーと外からの値を、動作より優先して渡す。知らない名前は無視する。 */
  private steer(): void {
    const { performer, ranges } = this, over: Partial<Stance> = {};
    const take = (values: object) => {
      for (const [key, value] of Object.entries(values)) {
        if (ranges[key] && Number.isFinite(value)) over[key as StanceKey] = clamp(value, ...ranges[key]);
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

  private share(): void { Object.assign(this.now, this.performer.now.posed.stance); }
}

Puppet.fighter = Fighter;
