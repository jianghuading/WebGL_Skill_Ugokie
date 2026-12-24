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
  const count = Math.round(clip.seconds * fps);
  const h = Math.round(height), w = Math.round((height * canvas[0]) / canvas[1]);
  // 正方形に近づける。多くのスマートフォンは 1 辺 4096 ピクセルまで。
  const cols = Math.min(count, Math.max(1, Math.floor(limit / w)), Math.ceil(Math.sqrt((count * h) / w)));
  const rows = Math.ceil(count / cols);
  if (w < 1 || rows * h > limit) throw new Error(`${count} frames of ${w}x${h} do not fit in ${limit}x${limit}; use a smaller height or fps`);
  return { count, w, h, cols, rows };
}

/** 透明なシート 1 枚とフレーム一覧（Phaser と PixiJS が読む JSON 配列形式）。 */
export async function renderSheet(puppet: Puppet, clip: Clip, options: { height: number; fps: number }): Promise<{ image: Blob; data: object }> {
  const { height, fps } = options;
  const { count, w, h, cols, rows } = layout(clip, puppet.rig.canvas, height, fps);
  const sheet = document.createElement('canvas');
  sheet.width = cols * w;
  sheet.height = rows * h;
  const pen = sheet.getContext('2d')!;
  pen.imageSmoothingQuality = 'high';
  // 2 倍の大きさで描いて縮小し、細い線画をなめらかに保つ。
  puppet.renderer.fixed = [w * 2, h * 2];
  const frames: object[] = [];
  for (let i = 0; i < count; i++) {
    if (clip.name === 'idle') puppet.pose(null, 0, i / fps);
    else puppet.pose(clip.name, i / fps);
    const x = (i % cols) * w, y = Math.floor(i / cols) * h;
    pen.drawImage(puppet.renderer.canvas, x, y, w, h);
    frames.push({ filename: `${clip.name}_${String(i).padStart(3, '0')}`, frame: { x, y, w, h },
      rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w, h }, sourceSize: { w, h }, duration: Math.round(1000 / fps) });
    if (i % 8 === 7) await new Promise((done) => setTimeout(done));
  }
  const image = await new Promise<Blob>((done, fail) => sheet.toBlob((b) => (b ? done(b) : fail(new Error('The browser could not write the sheet'))), 'image/png'));
  const data = { frames, meta: { image: `${puppet.rig.name}-${clip.name}.png`, size: { w: sheet.width, h: sheet.height }, scale: '1', fps, loop: clip.loop, columns: cols, rows } };
  return { image, data };
}
