export type RateFunc = (t: number) => number;
export const smooth: RateFunc = (t) => { const s = Math.min(Math.max(t, 0), 1); return s * s * s * (s * (6 * s - 15) + 10); };
export type Vec = [x: number, y: number];
export const lerp = (a: Readonly<Vec>, b: Readonly<Vec>, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
