/** マイクの音量 → 口の開き。音声はページ内だけで処理し、録音も送信もしない。 */
import { approach, clamp } from './math.ts';

export class MicMeter {
  private context?: AudioContext;
  private stream?: MediaStream;
  private analyser?: AnalyserNode;
  private samples = new Float32Array(1024);
  private level = 0;

  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.context = new AudioContext();
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 1024;
    this.context.createMediaStreamSource(this.stream).connect(this.analyser);
  }

  /** 1 フレームに 1 回呼ぶ。0..1 を返す。 */
  read(dt: number): number {
    if (!this.analyser) return 0;
    this.analyser.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const s of this.samples) sum += s * s;
    const db = 20 * Math.log10(Math.sqrt(sum / this.samples.length) + 1e-6);
    const goal = clamp((db + 48) / 30, 0, 1);
    this.level = approach(this.level, goal, goal > this.level ? 40 : 14, dt);
    return this.level;
  }

  async stop(): Promise<void> {
    this.stream?.getTracks().forEach((t) => t.stop());
    await this.context?.close();
    this.analyser = undefined;
    this.level = 0;
  }
}
