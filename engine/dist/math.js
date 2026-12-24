/** 変形と物理で共用する小さな数値関数。 */

export const clamp = (v        , lo        , hi        )         => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a        , b        , t        )         => a + (b - a) * t;
export const smooth = (t        )         => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
/** `v` が `a` から `b` へ動くときの、なめらかな 0..1（向きは問わない）。 */
export const ramp = (a        , b        , v        )         => (a === b ? (v >= b ? 1 : 0) : smooth((v - a) / (b - a)));
export const deg = (d        )         => (d * Math.PI) / 180;

/** フレームレートに依存しない接近。どの fps でも同じ時間で同じ距離を進む。 */
export const approach = (from        , to        , rate        , dt        )         =>
  to + (from - to) * Math.exp(-rate * dt);
