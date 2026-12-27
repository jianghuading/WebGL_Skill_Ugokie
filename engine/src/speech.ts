/** 読み仮名から口形を作る。時刻は音声の先頭からの秒数。 */
import type { Params } from './types.ts';
import { clamp, lerp, smooth } from './math.ts';

export type Mouth = Pick<Params, 'mouthOpen' | 'mouthWidth'>;
export type Vowel = 'a' | 'i' | 'u' | 'e' | 'o' | 'rest';
export interface LipCue extends Mouth { start: number; end: number; vowel: Vowel }

const LIPS: Record<Vowel, [number, number]> = {
  a: [0.8, 0], i: [0.26, 0.78], u: [0.33, -0.84], e: [0.5, 0.44], o: [0.62, -0.68], rest: [0, 0],
};
const KANA: Record<string, Vowel> = {};
for (const [key, chars] of Object.entries({
  a: 'あかがさざただなはばぱまやらわぁゃゎ', i: 'いきぎしじちぢにひびぴみりゐぃ',
  u: 'うくぐすずつづぬふぶぷむゆるゔぅゅ', e: 'えけげせぜてでねへべぺめれゑぇ',
  o: 'おこごそぞとどのほぼぽもよろをぉょ',
})) for (const c of chars) KANA[c] = key as Vowel;

interface Mora { vowel: Vowel; length: number; seal: boolean }

function morae(reading: string): Mora[] {
  const units: Mora[] = [];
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
export function japaneseSpeech(reading: string, seconds?: number, pcm?: Float32Array): LipCue[] {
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
function voicedCues(units: Mora[], duration: number, pcm: Float32Array): LipCue[] {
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
  const cues: LipCue[] = [];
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
export function speechAt(track: readonly LipCue[], seconds: number): Mouth {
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
