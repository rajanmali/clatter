// One clack "voice" per material. Pure data, so it can be tested and tuned without audio.
//
// modes   damped sinusoids: ratio to the fundamental, relative gain, decay time constant tau (s)
// tick    band-passed noise burst at (fundamental x freqMul, capped at maxHz), the edge of the strike
// thud    a low sine that drops from `from` to `to` Hz over `drop` s and fades with `tau`; gain is
//         relative to the strike's peak
// baseHz  lowest pitch of the pentatonic scale across the width
// double  chance that a hit is followed by a quick softer second strike (a rattle)
// verb    wet level of the shared room reverb
// servo   the quiet patter of tiny motors that sits under the clacks, after Rozin's own description of
//         his mirror ("a soothing sound", "hundreds of tiny motors"): each tick is a short band-passed
//         noise burst between loHz and hiHz; `whirr` is the chance of a brief motor chirp (a low-passed
//         sawtooth gliding from whirrHz up) on top

export const VOICES = {
  wood: {
    modes: [
      { ratio: 1, gain: 1, tau: 0.03 },
      { ratio: 2.76, gain: 0.9, tau: 0.018 },
      { ratio: 5.4, gain: 0.6, tau: 0.009 },
    ],
    tick: { freqMul: 6, maxHz: 5200, q: 0.9, gain: 1.0 },
    thud: { from: 118, to: 62, drop: 0.06, tau: 0.075, gain: 0.25 },
    baseHz: 300,
    double: 0.22,
    verb: 0.16,
    servo: { loHz: 1500, hiHz: 3800, q: 2.2, gain: 0.3, whirr: 0.25, whirrHz: 900 },
  },
  // Gold: soft and very dense, so it sounds low, dull and heavy. Partials are plate-like (a small flat
  // tile is closer to a plate than a bar) and compressed; the decay is short because soft metal damps itself.
  gold: {
    modes: [
      { ratio: 1, gain: 1, tau: 0.032 },
      { ratio: 2.4, gain: 0.65, tau: 0.02 },
      { ratio: 4.1, gain: 0.4, tau: 0.012 },
      { ratio: 6.3, gain: 0.22, tau: 0.007 },
    ],
    tick: { freqMul: 8, maxHz: 3200, q: 1.0, gain: 0.95 },
    thud: { from: 170, to: 92, drop: 0.05, tau: 0.045, gain: 0.32 },
    baseHz: 240,
    double: 0.12,
    verb: 0.14,
    servo: { loHz: 900, hiHz: 2400, q: 1.6, gain: 0.26, whirr: 0.25, whirrHz: 600 },
  },
  // Gunmetal: stiff steel, so higher, brighter and ringier, with the free-free bar partials.
  // The highest partials are kept quiet (and dropped above the audible range in scheduleClack).
  gunmetal: {
    modes: [
      { ratio: 1, gain: 1, tau: 0.05 },
      { ratio: 2.76, gain: 0.6, tau: 0.032 },
      { ratio: 5.4, gain: 0.35, tau: 0.02 },
      { ratio: 8.93, gain: 0.2, tau: 0.011 },
    ],
    tick: { freqMul: 8, maxHz: 8000, q: 1.5, gain: 0.95 },
    thud: { from: 140, to: 85, drop: 0.04, tau: 0.03, gain: 0.12 },
    baseHz: 640,
    double: 0.3,
    verb: 0.24,
    servo: { loHz: 2500, hiHz: 6500, q: 3, gain: 0.32, whirr: 0.25, whirrHz: 1300 },
  },
};

export const VOICE_NAMES = Object.keys(VOICES);
