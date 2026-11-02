// The scroll track: one global progress p in [0,1] split into weighted stops.
// Inside a stop, local t in [0,1]: the copy holds until `hold`, then the camera travels to the next stop.
export const STOPS = [
  { id: 'umbral', label: 'Umbral', w: 1.4, hold: 0.6, jump: 0 },
  { id: 'nave', label: 'Nave', w: 1.6, hold: 0.62, jump: 0.16 },
  { id: 'pilares', label: 'Pilares', w: 1.8, hold: 0.66, jump: 0.5 },
  { id: 'vitral', label: 'Vitral', w: 3.0, hold: 0.86, jump: 0.42 },
  { id: 'altar', label: 'Altar', w: 1.9, hold: 0.64, jump: 0.5 },
  { id: 'cantico', label: 'Cántico', w: 2.0, hold: 0.7, jump: 0.62 },
  { id: 'tarija', label: 'Tarija', w: 1.6, hold: 1, jump: 0.7 },
] as const;

export const N = STOPS.length;
/** Track length in viewport heights (the spacer adds one more for the last screen). */
export const TOTAL = STOPS.reduce((s, x) => s + x.w, 0);
export const START = STOPS.map((_, i) => STOPS.slice(0, i).reduce((s, x) => s + x.w, 0) / TOTAL);
const LEN = STOPS.map((x) => x.w / TOTAL);

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const ramp = (x: number, a: number, b: number) => clamp01((x - a) / (b - a));
export const smooth = (x: number, a: number, b: number) => {
  const k = ramp(x, a, b);
  return k * k * (3 - 2 * k);
};

/** Local time of stop i at progress p; can fall outside [0,1] when p is in another stop. */
export const localT = (i: number, p: number) => (p - START[i]) / LEN[i];

export function locate(p: number) {
  p = clamp01(p);
  let i = N - 1;
  while (i > 0 && p < START[i]) i--;
  return { i, t: clamp01(localT(i, p)) };
}

/** Camera position along the route, as a float stop index in [0, N-1]. */
export function camU(p: number) {
  const { i, t } = locate(p);
  return i === N - 1 ? i : i + smooth(t, STOPS[i].hold, 1);
}

/** Curve parameter in [0,1] for route position u, given each route point's u (ascending; points evenly spaced in the curve's parameter). */
export function curveT(knots: readonly number[], u: number) {
  let k = 0;
  while (k < knots.length - 2 && u > knots[k + 1]) k++;
  return clamp01((k + (u - knots[k]) / (knots[k + 1] - knots[k])) / (knots.length - 1));
}

/** Opacity of stop i's copy at progress p. The first is lit at the top, the last stays lit at the end. */
export function copyAlpha(i: number, p: number) {
  const t = localT(i, p);
  const hold = STOPS[i].hold;
  const fadeIn = i === 0 ? (t >= 0 ? 1 : 0) : ramp(t, 0.02, 0.1);
  const fadeOut = i === N - 1 ? (t <= 1.0001 ? 1 : 0) : 1 - ramp(t, hold - 0.08, hold);
  return fadeIn * fadeOut;
}

/** Progress at which stop i shows its finished state (used for rail jumps and reduced motion). */
export const pAt = (i: number, t: number) => START[i] + t * LEN[i];
