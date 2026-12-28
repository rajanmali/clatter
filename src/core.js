// Pure logic for Clatter. No DOM, no Three.js, so it can be unit tested in Node.

export const VERSION = "0.1.0";

/** Rec. 709 luma of an RGBA byte buffer, written to `out` as 0..1. */
export function lumaGrid(rgba, out) {
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    out[i] = (0.2126 * rgba[j] + 0.7152 * rgba[j + 1] + 0.0722 * rgba[j + 2]) / 255;
  }
  return out;
}

/**
 * Approximate percentiles of 0..1 values using a histogram, so we can find the
 * dark and bright ends of a frame without sorting. Returns [lo, hi].
 */
const BINS = 64;
const hist = new Uint32Array(BINS);
export function percentiles(values, loP = 0.05, hiP = 0.95, out = [0, 1]) {
  hist.fill(0);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    hist[v <= 0 ? 0 : v >= 1 ? BINS - 1 : (v * BINS) | 0]++;
  }
  const loCount = loP * values.length;
  const hiCount = hiP * values.length;
  let acc = 0;
  let lo = 0;
  let hi = 1;
  let gotLo = false;
  for (let b = 0; b < BINS; b++) {
    acc += hist[b];
    if (!gotLo && acc >= loCount) {
      lo = b / BINS;
      gotLo = true;
    }
    if (acc >= hiCount) {
      hi = (b + 1) / BINS;
      break;
    }
  }
  out[0] = lo;
  out[1] = hi;
  return out;
}

/**
 * Smoothly follow the frame's [lo, hi] range so dim rooms still use the full
 * tilt range. `range` is {lo, hi}; `minSpan` stops flat frames from exploding.
 */
export function followRange(range, lo, hi, rate, minSpan = 0.15) {
  range.lo += (lo - range.lo) * rate;
  range.hi += (hi - range.hi) * rate;
  if (range.hi - range.lo < minSpan) {
    const mid = (range.hi + range.lo) / 2;
    range.lo = mid - minSpan / 2;
    range.hi = mid + minSpan / 2;
  }
  return range;
}

export function normalise(v, lo, hi) {
  const t = (v - lo) / (hi - lo);
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

/**
 * Where each tile wants to lean. Tiles sit on a centred grid with spacing
 * `tile`. For brightness b (0..1) a tile leans toward the light by up to
 * `maxTilt` radians when bright, and away from it when dark. `target` holds
 * interleaved (x, y) tilt per tile; the tilt direction is the direction to the
 * light in the mirror plane.
 */
export function tiltTargets(bright, cols, rows, tile, light, maxTilt, target) {
  const eps = tile * 1.5; // softens the direction right under the light
  const x0 = -((cols - 1) / 2) * tile;
  const y0 = ((rows - 1) / 2) * tile;
  for (let r = 0; r < rows; r++) {
    const py = y0 - r * tile;
    const dy = light.y - py;
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const dx = light.x - (x0 + c * tile);
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + eps * eps);
      const s = (bright[i] - 0.5) * 2 * maxTilt;
      target[2 * i] = dx * inv * s;
      target[2 * i + 1] = dy * inv * s;
    }
  }
  return target;
}

/**
 * One step of the tile springs. `pos`, `vel`, `target` are interleaved (x, y).
 * Each tile is a damped spring toward its target, plus a small pull toward the
 * average of its four neighbours so motion spreads as ripples.
 * Semi-implicit Euler; dt is clamped so a tab switch cannot blow it up.
 */
export function stepSprings(pos, vel, target, cols, rows, dt, p) {
  const h = dt > 1 / 30 ? 1 / 30 : dt;
  const { stiffness, damping, coupling } = p;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      for (let a = 0; a < 2; a++) {
        const k = 2 * i + a;
        const here = pos[k];
        const l = c > 0 ? pos[k - 2] : here;
        const rt = c < cols - 1 ? pos[k + 2] : here;
        const u = r > 0 ? pos[k - 2 * cols] : here;
        const d = r < rows - 1 ? pos[k + 2 * cols] : here;
        const neighbours = (l + rt + u + d) * 0.25 - here;
        const acc = stiffness * (target[k] - here) + coupling * neighbours - damping * vel[k];
        vel[k] += acc * h;
        pos[k] += vel[k] * h;
      }
    }
  }
}

const PENTATONIC = [0, 2, 4, 7, 9];

/** Frequency of a pentatonic step (0 = base, 5 = one octave up, and so on). */
export function pentatonicFreq(step, base = 98) {
  const oct = Math.floor(step / 5);
  const degree = PENTATONIC[((step % 5) + 5) % 5];
  return base * 2 ** (oct + degree / 12);
}

/**
 * Pick one moving tile at random (uniformly, by reservoir sampling), skipping
 * tiles that are cooling down or slower than `threshold`. Returns the tile index,
 * or -1 if nothing is moving. `rand` returns 0..1 (injectable for tests).
 * Random, not "the fastest", so the sound spreads across the surface like
 * individual pieces among the many, instead of the same few tiles repeating.
 */
export function pickMoving(vel, n, until, now, threshold, rand = Math.random) {
  let chosen = -1;
  let seen = 0;
  for (let i = 0; i < n; i++) {
    if (until[i] > now) continue;
    const vx = vel[2 * i];
    const vy = vel[2 * i + 1];
    if (vx * vx + vy * vy < threshold * threshold) continue;
    seen++;
    if (rand() * seen < 1) chosen = i;
  }
  return chosen;
}

/** Mean tile speed (rad/s). A cheap measure of how much the whole surface is moving. */
export function motionEnergy(vel, n) {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const vx = vel[2 * i];
    const vy = vel[2 * i + 1];
    sum += Math.sqrt(vx * vx + vy * vy);
  }
  return n ? sum / n : 0;
}

/**
 * Pick a tile grid that fills the viewport. Tiles are about 30px wide, with
 * at least 16 and at most 48 columns; rows are rounded up so nothing is left bare.
 */
export function gridFor(width, height) {
  const cols = Math.max(16, Math.min(48, Math.round(width / 30)));
  const rows = Math.max(1, Math.ceil(cols / (width / height)));
  return { cols, rows };
}
