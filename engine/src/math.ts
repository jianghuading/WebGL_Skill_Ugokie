/** 変形と物理で共用する小さな数値関数。 */

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
/** `v` が `a` から `b` へ動くときの、なめらかな 0..1（向きは問わない）。 */
export const ramp = (a: number, b: number, v: number): number => (a === b ? (v >= b ? 1 : 0) : smooth((v - a) / (b - a)));
export const deg = (d: number): number => (d * Math.PI) / 180;

/** フレームレートに依存しない接近。どの fps でも同じ時間で同じ距離を進む。 */
export const approach = (from: number, to: number, rate: number, dt: number): number =>
  to + (from - to) * Math.exp(-rate * dt);
