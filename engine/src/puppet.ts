/** リグを読み込んで動かす：目標ポーズ → 平滑化 → 物理 → 描画。 */
import type { Params, Rig, RigPart, Vec2 } from './types.ts';
import { LOOP, NEUTRAL, RANGES } from './types.ts';
import { approach, clamp } from './math.ts';
import { bodyPoint, carryHead, headRoll, isHeadPart, makePose, turnHead } from './deform.ts';
import { Chain } from './physics.ts';
import { Renderer, type View } from './renderer.ts';
import { ACTIONS, Blink, blinkAt, EXPRESSIONS, FADE, idle, type Action, type Expression } from './motion.ts';

/** auto：待機し、時々動作する。manual：`manual` の値に従う。 */
export type Mode = 'auto' | 'manual';

/** シートに書き出せる 1 動作。 */
export interface Clip { name: string; seconds: number; loop: boolean }

const KEYS = Object.keys(NEUTRAL) as (keyof Params)[];
const FACE_KEYS = new Set<keyof Params>(['mouthOpen', 'mouthWidth', 'mouthForm', 'browY', 'browAngle',
  'eyeL', 'eyeR', 'smileEyes', 'gazeX', 'gazeY']);
/** 各グループが落ち着く速さ（毎秒）。目が先、頭が続き、体が遅れる。 */
const RATE: Partial<Record<keyof Params, number>> = {
  gazeX: 18, gazeY: 18, eyeL: 28, eyeR: 28, mouthOpen: 30, mouthWidth: 24, headX: 8, headY: 8, headZ: 7,
  bodyX: 4, bodyZ: 4, armL: 5, armR: 5, forearm: 45, hand: 45, hop: 30, bow: 7, breath: 20,
};

export function checkRig(rig: Rig): void {
  if (rig?.version !== 1) throw new Error('rig.json: unsupported version');
  const ids = new Set<string>();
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
export async function retry<T>(job: () => Promise<T>, waits: readonly number[] = [150, 500, 1500]): Promise<T> {
  for (const wait of waits) {
    try { return await job(); } catch { await new Promise((done) => setTimeout(done, wait)); }
  }
  return job();
}

export class Puppet {
  /** 骨格（skeleton）のあるリグを動かすクラス。fighter.ts が自分を登録する。 */
  static fighter: typeof Puppet | undefined;
  mode: Mode = 'auto';
  /** manual モードで見せる腕のポーズ。 */
  armPose = '';
  /** false にすると自分からは動作せず、play() を待つ。待機の揺れとまばたきは続く。 */
  autoAction = true;
  /** 動作と動作の間の待機秒数：最短、最長。 */
  rest: [number, number] = [5, 9];
  /** 動作の開始時に呼ばれる。終わると null で呼ばれる。 */
  onAction: ((name: string | null) => void) | undefined;
  expression: Expression = 'neutral';
  /** 台本が表情を指定する場合は false。まばたきと口パクは独立して動く。 */
  actionFaces = true;
  /** 音声の休止も含めて口形を指定する。null で通常の表情と音量入力に戻る。 */
  speech: Pick<Params, 'mouthOpen' | 'mouthWidth'> | null = null;
  autoBlink = true;
  physics = true;
  readonly view: View = { zoom: 1, panX: 0, panY: 0 };
  /** スライダーの値。manual モードで使う。 */
  readonly manual: Params = { ...NEUTRAL };
  /** トラッカーや自分のコードからの値。他のどの入力よりも優先される。 */
  readonly override: Partial<Params> = {};
  /** マイクや音声プレーヤーの音量。0..1。 */
  voice = 0;
  readonly rig: Rig;
  readonly renderer: Renderer;
  readonly now: Params = { ...NEUTRAL };
  private readonly chains = new Map<string, Chain>();
  private readonly roots = new Map<string, RigPart>();
  private readonly blink = new Blink();
  protected readonly random: () => number;
  private clock = 0;
  private playing: { name: string; t: number } | null = null;
  protected lastAction = '';
  protected wait = 1.5;
  /** pose() の中では true。まばたきが時計に従うので、同じ呼び出しは必ず同じ絵になる。 */
  protected scripted = false;
  private frame = 0;
  private last = 0;

  constructor(canvas: HTMLCanvasElement, rig: Rig, images: Map<string, TexImageSource>, random: () => number = Math.random) {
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
  static async load(canvas: HTMLCanvasElement, source: string | Rig): Promise<Puppet> {
    let url = new URL(document.baseURI), rig: Rig;
    if (typeof source === 'string') {
      url = new URL(source, url);
      const response = await retry(() => fetch(url));
      if (!response.ok) throw new Error(`${url.pathname}: HTTP ${response.status}`);
      rig = (await response.json()) as Rig;
    } else rig = source;
    checkRig(rig);
    const images = new Map<string, TexImageSource>();
    await Promise.all(rig.parts.map(async (part) => {
      images.set(part.id, await retry(() => new Promise<HTMLImageElement>((done, fail) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        // decode() は使わない。多くの画像が同時に届くと、ブラウザーがまれに拒否する。
        image.onload = () => done(image);
        image.onerror = () => fail(new Error(`Cannot load ${part.file.slice(0, 80)}`));
        image.src = new URL(part.file, url).href;
      })));
    }));
    if (rig.skeleton && !Puppet.fighter) throw new Error('This character is a fighter: import fighter.js as well');
    return new (rig.skeleton ? Puppet.fighter! : Puppet)(canvas, rig, images);
  }

  /** 待機時の腕のポーズ。 */
  private get home(): string { return this.rig.poses?.[0] ?? ''; }

  /** このキャラクターが腕のポーズを持っている動作の名前。 */
  get actions(): string[] {
    return Object.keys(ACTIONS).filter((name) => {
      const { pose } = ACTIONS[name];
      return !pose || this.rig.poses?.includes(pose);
    });
  }

  /** 待機を含む、すべての動作の長さ。 */
  get clips(): Clip[] {
    return [{ name: 'idle', seconds: LOOP, loop: true }, ...this.actions.map((name) => ({ name, seconds: ACTIONS[name].seconds, loop: false }))];
  }

  /** `manual` と `override` に書ける数値の範囲と、何もしないときの値。 */
  get ranges(): Record<string, [number, number]> { return RANGES; }
  get neutral(): Record<string, number> { return { ...NEUTRAL }; }

  /** 映す範囲の横と縦。 */
  get extent(): [number, number] { return [this.renderer.frame[2], this.renderer.frame[3]]; }

  /** 実行中の動作。待機中は null。 */
  get action(): string | null { return this.playing?.name ?? null; }

  play(name: string): void {
    if (!this.actions.includes(name)) throw new Error(`This character has no action "${name}"`);
    this.playing = { name, t: 0 };
    this.lastAction = name;
    this.onAction?.(name);
  }

  /** 前回と違う動作を始める。クリック用で、早すぎる 2 回目は無視する。 */
  next(): void {
    if (this.playing && this.playing.t < 0.45) return;
    const choice = this.actions.filter((name) => name !== this.lastAction);
    if (choice.length) this.play(choice[Math.min(choice.length - 1, Math.floor(this.random() * choice.length))]);
  }

  /** すぐ待機に戻る。 */
  stopAction(): void {
    if (!this.playing) return;
    this.playing = null;
    this.breathe();
    this.onAction?.(null);
  }

  /** 次に自分から動くまでの間を決める。 */
  protected breathe(): void { this.wait = this.rest[0] + this.random() * (this.rest[1] - this.rest[0]); }

  private direct(dt: number): void {
    const action: Action | null = this.playing && ACTIONS[this.playing.name];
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
      if (this.playing.t >= action!.seconds) this.stopAction();
    } else if (this.autoAction && (this.wait -= dt) <= 0) this.next();
  }

  private target(dt: number): Params {
    const out: Params = { ...NEUTRAL };
    const add = (values: Partial<Params>, bodyOnly = false) => {
      for (const key of KEYS) {
        if (values[key] === undefined || (bodyOnly && FACE_KEYS.has(key))) continue;
        out[key] += values[key]!;
      }
    };
    // 表情は絶対値で書かれているので、平常時との差を足す。
    const wear = (name: Expression, amount: number) => {
      const face = EXPRESSIONS[name];
      for (const key of KEYS) if (face[key] !== undefined) out[key] += (face[key]! - NEUTRAL[key]) * amount;
    };
    let faceWeight = 0;
    if (this.mode === 'manual') Object.assign(out, this.manual);
    else {
      add(idle(this.clock));
      const action = this.playing && ACTIONS[this.playing.name];
      if (action) {
        add(action.move(this.playing!.t), !this.actionFaces);
        if (this.actionFaces && action.face) {
          faceWeight = action.face.amount(this.playing!.t);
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
  step(dt: number): void {
    this.tick(dt);
    this.draw();
  }

  /** 描かずに進める。 */
  tick(dt: number): void {
    if (!Number.isFinite(dt) || dt < 0) return;
    this.clock += dt;
    this.direct(dt);
    this.follow(dt);
  }

  private advance(dt: number): void {
    this.clock += dt;
    this.follow(dt);
  }

  private follow(dt: number): void {
    const goal = this.target(dt);
    for (const key of KEYS) this.now[key] = approach(this.now[key], goal[key], RATE[key] ?? 12, dt);
    this.swing(dt);
  }

  draw(): void {
    this.renderer.render(this.now, this.physics ? this.chains : new Map(), this.view);
  }

  private swing(dt: number): void {
    const pose = makePose(this.now);
    const unit = this.rig.anchors.head.radius[0];
    for (const [name, chain] of this.chains) {
      const part = this.roots.get(name);
      if (!part) continue;
      const at: Vec2 = part.pivot ?? [part.rect[0] + part.rect[2] / 2, part.rect[1]];
      const head = isHeadPart(part);
      const turned = head ? turnHead(this.rig, pose, at[0], at[1], part.depth ?? 0) : at;
      const root = head ? carryHead(this.rig, pose, turned[0], turned[1]) : bodyPoint(this.rig, pose, at[0], at[1]);
      chain.update(root[0] / unit, head ? headRoll(pose) : pose.lean, dt);
    }
  }

  /** 補間も揺れ残りもなしで、目標ポーズへ移る。 */
  settle(): void {
    Object.assign(this.now, this.target(0));
    for (const chain of this.chains.values()) chain.reset();
  }

  /** 動作をある瞬間で止め、揺れも落ち着かせる。静止画、テスト、スプライトシート用。resume() で解除。 */
  pose(name: string | null, seconds = 0, idleTime = 0): void {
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

  private drawSteps(start: number, end: number): void {
    for (let i = start; i < end; i++) {
      if (this.playing) this.playing.t = Math.max(0, (i + 1) / 60 - 2);
      this.advance(1 / 60);
    }
    this.draw();
  }

  /** 動作は前のコマから続けて計算する。待機はループの継ぎ目を保つために毎回同じ長さだけ助走する。 */
  *poseFrames(name: string | null, count: number, fps: number): Generator<number> {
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
  resume(): void {
    if (this.frame) return;
    if (this.scripted) {
      this.scripted = false;
      this.playing = null;
      this.wait = 1.5;
    }
    this.start();
  }

  start(onFrame?: (dt: number) => void): void {
    this.stop();
    this.last = performance.now();
    const loop = (time: number) => {
      this.frame = requestAnimationFrame(loop);
      const dt = clamp((time - this.last) / 1000, 0, 0.1);
      this.last = time;
      if (dt > 0) this.step(dt);
      onFrame?.(dt);
    };
    this.frame = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}
