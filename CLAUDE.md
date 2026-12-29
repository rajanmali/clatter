# Clatter — Claude Instructions

**Project:** A webcam mirror made of springy tiles in wood, gold or gunmetal. It is inspired by Daniel Rozin's *Wooden Mirror* (1999) but is not a copy. It runs in the browser on a laptop webcam or a phone's front camera.

## What makes it different from Rozin's piece

1. **Inertia.** Each tile is a damped spring on two axes, not a direct brightness-to-angle mapping. Movement ripples and overshoots, and the surface settles when you stay still.
2. **Sound.** A dense, quiet patter of tiny motor ticks (after Rozin's own description of his mirror) with tactile clacks on top, a distinct voice per material. Pitch comes from a pentatonic scale by position, pan by column. Everything scales with how much you move. There is deliberately no continuous noise or "wave" layer. See `docs/SOUND.md` before changing the sound: it separates what is sourced from what is judgement.
3. **Movable light.** The tiles are real 3D objects lit by a light. Tiles lean toward or away from it, so the portrait changes with it. The light rests at a fixed spot; the user opts in to moving it (pointer, or phone tilt) with the "Light follows pointer or phone tilt" switch in the settings panel.

Keep all three. Do not add features that dilute them. Ideas for later: memory/long exposure, adaptive tile resolution.

## Stack

| Layer | Choice |
|---|---|
| Rendering | Three.js (`InstancedMesh`), loaded from a pinned CDN URL through an import map |
| Language | Plain ES modules, no build step, no framework |
| Camera | `getUserMedia`, `facingMode: "user"` |
| Audio | Web Audio API |
| Tests | `node --test` on the pure logic in `src/core.js`, `src/materials.js` and `src/voices.js` |
| Hosting | GitHub Pages (HTTPS is required for the camera on phones) |

## Layout

- `index.html`, `style.css` — page, start overlay and settings panel (material, sound, light control, demo/camera).
- `src/core.js` — pure logic (spring step, tilt targets, brightness normalising, scale mapping). The tiles form a circle (`circleMask`) on a square grid of 72 to 120 tiles across (`gridFor`), dense enough to make out a face; springs and tilt skip cells outside the circle. No DOM, no Three.js. All of it is unit tested.
- `src/camera.js` — camera and demo source, sampling frames to a brightness grid.
- `src/scene.js` — Three.js scene: instanced tiles in a circle with a rim, and the light.
- `src/materials.js` — wood, gold and gunmetal looks (colour, finish, tilt range, rim) and the per-tile shade variance. Pure data.
- `src/voices.js` — the sound of each material (clack modes, tick, thud, base pitch, servo patter). Pure data.
- `src/audio.js` — Web Audio: schedules servo ticks and clacks from those voices.
- `src/main.js` — wiring and the frame loop.

## Rules

- Put anything testable in `src/core.js`; keep browser code thin.
- Phone first: check 390px wide and touch input before desktop.
- Camera frames never leave the device. No network calls other than loading Three.js. No analytics.
- There must be a working fallback when the camera is denied or missing (the demo source).
- Keep the frame loop allocation-free (reuse typed arrays and objects).
- Sound changes: measure by rendering offline (`scheduleClack` and `scheduleServo` take any audio context) and record numbers in `docs/SOUND.md`; do not tune by guesswork. Say plainly what you could not hear.
- Add `?debug` to the page URL to get `window.__clatter` for tests.
- This repo is public. No secrets or personal details in any file, commit or issue.

## Workflow

- [`AGENTS.md`](./AGENTS.md) — branches, commits, PRs and merging. Follow it.
- Work one issue at a time, without parallel subagents, unless Rajan asks.
- Run locally with `npm run dev` (serves on http://localhost:5173; `localhost` counts as a secure context so the camera works).
- Before delivering any visual change, screenshot it at 1440, 768 and 390px wide and look at it.
