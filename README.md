# Clatter

A mirror made of small tiles. Your webcam (or a phone's front camera) turns into a round mirror of 4,000 to 11,000 tiles that tilt toward or away from a light, so your portrait appears in wood, gold or gunmetal.

**Try it:** https://rajanmali.github.io/clatter/ (add `?demo` to skip the camera and watch a built-in moving face).

Inspired by [Daniel Rozin's *Wooden Mirror*](https://en.wikipedia.org/wiki/Daniel_Rozin) (1999). Clatter is not a copy. It adds:

- **Inertia.** Each tile is a damped spring. Move fast and the surface ripples; stay still and it settles.
- **Enough tiles to see a face.** A circular grid 72 to 120 tiles across, with a rounded rim.
- **Materials.** Wood, gold or gunmetal. Every tile is a slightly different shade, and each material has its own sound.
- **Sound.** A dense, quiet patter of tiny motor ticks (after how Rozin describes his mirror) with tactile wooden or metal clacks on top. Pitch follows a pentatonic scale across the width, and everything scales with how much you move. See [`docs/SOUND.md`](./docs/SOUND.md) for how it was researched and tuned.
- **A light you can move.** Off by default. Turn on "Light follows pointer or phone tilt" in the settings panel and the portrait changes as the light moves.

Everything runs in your browser. Camera frames never leave your device.

## Write-up

The maths behind the effect (luma, Lambert's cosine law, damped springs, modal sound synthesis) and how the sound was researched are written up in a log: https://rajanmali.com/logs/the-maths-of-a-wooden-mirror

## Run it

```sh
npm run dev      # http://localhost:5173
npm run check    # syntax check
npm test         # unit tests
```

No build step. The camera needs HTTPS or `localhost`. Add `?debug` to the URL to expose `window.__clatter` (audio stats, light, engine) for testing.

## Settings

Open the **Settings** button (top right): material, sound on or off, light follows pointer or phone tilt, and demo or camera. Your material choice is remembered.

## Not yet checked on real hardware

Developed and tested in a headless browser with the demo source. Still to confirm on devices: a real webcam, phone tilt direction (the `beta` axis sign in `onOrientation` is a guess), iOS audio and tilt permission prompts, frame rate with about 11,000 tiles on a phone, and how the sound actually feels.

## Credits

The idea of a mirror built from tilting wooden tiles is Daniel Rozin's. This project is an independent, original implementation and is not affiliated with him. Research notes and sources for the sound are in [`docs/SOUND.md`](./docs/SOUND.md).

## Licence

MIT
