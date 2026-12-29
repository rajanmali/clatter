// Material definitions. Pure data plus a shading helper, so it can be unit tested.
//
// `tint` is the average colour of a tile (HSL, each 0..1) and `spread` is how far
// a single tile may stray from it, so no two pieces are exactly alike.

export const MATERIALS = {
  wood: {
    label: "Wood",
    texture: "wood",
    tint: { h: 0.0875, s: 0.45, l: 0.73 },
    spread: { h: 0.0125, s: 0.06, l: 0.06 },
    metalness: 0,
    roughness: 0.5,
    env: 0.12,
    bezel: "#2b1a0e",
    tilt: 0.6, // matte wood has less contrast to give, so its tiles may lean further
  },
  gold: {
    label: "Gold",
    texture: "brushed",
    tint: { h: 0.12, s: 0.72, l: 0.58 },
    spread: { h: 0.012, s: 0.07, l: 0.07 },
    metalness: 1,
    roughness: 0.34,
    env: 0.6,
    bezel: "#6b4f17",
    tilt: 0.45,
  },
  gunmetal: {
    label: "Gunmetal",
    texture: "brushed",
    tint: { h: 0.6, s: 0.09, l: 0.44 },
    spread: { h: 0.02, s: 0.04, l: 0.06 },
    metalness: 0.92,
    roughness: 0.4,
    env: 0.55,
    bezel: "#23272d",
    tilt: 0.45,
  },
};

export const MATERIAL_NAMES = Object.keys(MATERIALS);

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * The shade of one tile. `r1..r3` are that tile's fixed random numbers (0..1),
 * so a tile keeps its own shade when the material changes back and forth.
 */
export function shade(material, r1, r2, r3, out = { h: 0, s: 0, l: 0 }) {
  const { tint, spread } = material;
  out.h = (tint.h + (r1 - 0.5) * 2 * spread.h + 1) % 1;
  out.s = clamp01(tint.s + (r2 - 0.5) * 2 * spread.s);
  out.l = clamp01(tint.l + (r3 - 0.5) * 2 * spread.l);
  return out;
}
