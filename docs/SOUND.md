# How Clatter sounds, and why

This note records how the sound was researched, what is known and what is judgement, and how to tune it.

## What the sound is

Two layers, both driven by how much the tiles are moving (their mean speed, with a noise floor so a still camera is silent):

1. **Servo patter.** Up to about 70 tiny, quiet band-passed noise ticks a second (with occasional brief motor chirps), from random moving tiles, panned by column. This is the texture.
2. **Clacks.** Up to 8 a second, a dry strike on a random moving tile: a few damped sine modes, a noise tick and a small low thud. Pitch comes from a pentatonic scale across the width. About one hit in five gets a quick softer second strike (a rattle). Each strike is detuned by up to 2% and varied in level.

There is no continuous noise layer. An earlier "wave-like swell" was removed on purpose.

Each material has its own voice (`src/voices.js`). Switching material switches the voice, including at startup from the saved choice.

## Research: what Rozin's mirror sounds like

Sources read directly (quotes checked against the pages):

- Rozin's own page says his mechanical mirrors "produce a soothing sound as the viewer interacts with them". That sentence is about the mechanical mirrors as a group. http://www.smoothware.com/danny/woodenmirror.html
- The SIGGRAPH archive entry for Wooden Mirror: it "produces a distinctive sound when something moves in front of it: the sound of hundreds of tiny motors", and "the sound is directly connected to the motion of the person in front of the mirror". https://history.siggraph.org/?p=15570
- In an ITP interview Rozin says he "thought it would be a horrible, industrial sound", that the first Wooden Mirror was "packed with a lot of foam to try and insulate that sound", and that he "definitely didn't imagine the sound of it, in a good way". https://itp.nyu.edu/adjacent/?p=104
- The UBC course wiki describes the "slight, quick movement of tiny motors" and compares it to "busily passing many-legged chilopods". It also gives 830 pieces of about 40 mm, each tilting about 30 degrees, in an octagon of 35 x 29. https://wiki.ubc.ca/Wooden_Mirror

What this supports: a dense, soft, organic patter of small mechanical sounds, tied to the viewer's motion. It does **not** support loud clacks or bass thuds. What is missing: no recording or spectrogram, no wood species or servo model, and nothing on how the tiles are stopped. Everything beyond the quotes above (pitch range, texture) is inference.

## Research: the kokiriko

The clack character comes from the kokiriko, a pair of bamboo sticks about 23 cm long that are clacked and spun in the hands ([Wikipedia](https://en.wikipedia.org/wiki/Kokiriko)). Meinl sells a percussion version described as "a rattling effect, which can be an almost silent rustling to an extremely loud chatter". That is where the dry, bright, quick character, and the double-strike rattle, come from.

## Physics used (sourced)

- A free-free bar rings at 1 : 2.76 : 5.40 (roots of cos(bL) cosh(bL) = 1). Wood's clack uses these ratios.
- A small flat tile is closer to a plate than a bar. Free square plate modes are denser and less spread out, so gold uses compressed, plate-like ratios (1 : 2.4 : 4.1 : 6.3), which is an approximation.
- Pitch scales with the rod speed sqrt(E / rho). Approximate values: gold 2030 m/s, brass 3480 m/s, maple about 4110 m/s along the grain, mild steel about 5200 m/s. So gold sits lowest and steel highest, and the materials' base pitches are ordered gold (240 Hz), wood (300 Hz), gunmetal (640 Hz).
- Damping and decay times found in the literature vary by 10x between sources and are dominated by how a tile is supported, so they are not usable directly.

## Judgement (not sourced)

Decay time constants, noise-tick frequencies, thud levels, the servo band edges and levels, the rates (8 clacks and 70 ticks a second) and every gain are engineering judgement, tuned by offline measurement. They are the knobs to change if it does not feel right.

## Measured (offline renders, 44.1 kHz)

- Wood clack: about 8% of energy below 150 Hz (the thud), centroid about 1.35 kHz, decays to -40 dB in about 135 ms.
- Clack spectral centroid: gold about 1.2 kHz, wood about 1.35 kHz, gunmetal about 2.7 kHz.
- Servo patter centroid: about 2.2, 3.0 and 4.4 kHz (gold, wood, gunmetal), about 12 dB below the clacks.
- Peaks stay below 1.0 even with 8 clacks and 70 ticks overlapping.

## Tuning

- `src/voices.js`: one entry per material. `modes` (ratio, gain, decay), `tick`, `thud`, `baseHz`, `double` (rattle chance), `verb` (reverb) and `servo`.
- `src/main.js`: `CLACK_MAX_RATE`, `SERVO_MAX_RATE`, `ENERGY_FLOOR`, `ENERGY_FULL`, the thresholds and cooldowns, `NOTES`.
- `src/audio.js`: `MASTER`, the voice caps, the reverb.
- Add `?debug` to the URL: `window.__clatter.audio.stats` counts clacks, ticks and dropped voices.

## Not verified

How it actually sounds on real speakers and phones, and the servo rate at 60 fps on a real device (headless runs at about 6 fps).
