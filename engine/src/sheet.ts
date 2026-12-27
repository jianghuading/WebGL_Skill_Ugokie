/** キャラクターを直接動かせないゲームエンジン用に、あらかじめ描いたフレーム。 */
import { LOOP } from './types.ts';
import { ACTIONS } from './motion.ts';
import type { Puppet } from './puppet.ts';

export interface Clip { name: string; seconds: number; loop: boolean }

export function clips(puppet: Puppet): Clip[] {
  return [{ name: 'idle', seconds: LOOP, loop: true },
    ...puppet.actions.map((name) => ({ name, seconds: ACTIONS[name].seconds, loop: false }))];
}

/** フレームの大きさ、枚数、並べ方。テストできるよう描画から分けてある。 */
export function layout(clip: Clip, canvas: [number, number], height: number, fps: number, limit = 8192) {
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

export interface SheetOptions {
  height: number;
  fps: number;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => void;
}

/** 透明なシート 1 枚とフレーム一覧（Phaser と PixiJS が読む JSON 配列形式）。 */
export async function renderSheet(puppet: Puppet, clip: Clip, options: SheetOptions) {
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
  const frames: object[] = [];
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
    const image = await new Promise<Blob>((done, fail) => sheet.toBlob((b) => (b ? done(b) : fail(new Error('The browser could not write the sheet'))), 'image/png'));
    signal?.throwIfAborted();
    const data = { frames, meta: { image: `${puppet.rig.name}-${clip.name}.png`, size: { w: sheet.width, h: sheet.height }, scale: '1', fps, loop: clip.loop, columns: cols, rows } };
    return { image, data };
  } finally {
    puppet.renderer.fixed = previous;
    sheet.width = 0;
  }
}
