// Timing helpers for a short video. The rules they implement are in rules/content.md 3.7 and design.md 4章:
// arrive fast and settle long, leave by accelerating, never linear, never fully still while a line is read.

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** 0..1 progress of a move that starts at `start` (frames) and lasts `dur` frames. */
export const at = (frame: number, start: number, dur: number) => clamp01((frame - start) / Math.max(1, dur));

/** Arrive: most of the distance in the first frames, then a long tail (exponential approach). */
export const approach = (p: number) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p));

/** Leave: starts slowly and is fastest on its last frame, so the cut lands while it moves. */
export const accel = (p: number) => (p <= 0 ? 0 : Math.pow(2, 10 * (p - 1)));

/** From rest to rest, for something that stays on screen and changes place. */
export const settle = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

export const mix = (p: number, a: number, b: number) => a + (b - a) * p;

/**
 * A slow push with a direction, so a hold is never a still frame: 0.8% of scale every 20 frames (content.md 3.7
 * asks for 0.5 to 1%). It ends at exactly 1, so what fits the safe area at rest never grows out of it.
 */
export const live = (frame: number, start: number, dur: number) => 1 - 0.0004 * Math.max(0, start + dur - frame);

/** Safe area of a 1080x1920 short (content.md 3.4), scaled to the composition. Text and logos stay inside. */
export const safeArea = (width: number, height: number) => {
  const sx = width / 1080, sy = height / 1920;
  return {left: 120 * sx, top: 288 * sy, width: 780 * sx, height: 960 * sy};
};

/** For a film cut to music: 1 on a hit, then falls (Beat.tsx). `hits` are frames, in order. */
export const pulse = (frame: number, hits: number[], fall = 5) => {
  let last = -999;
  for (const h of hits) if (frame >= h) last = h;
  return Math.exp(-(frame - last) / fall);
};
