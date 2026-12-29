# Clatter

A mirror made of wooden tiles. Your webcam (or a phone's front camera) turns into a round mirror of 4,000 to 11,000 small tiles that tilt toward or away from a light, so your portrait appears in wood.

Inspired by [Daniel Rozin's *Wooden Mirror*](https://en.wikipedia.org/wiki/Daniel_Rozin) (1999). Clatter is not a copy. It adds three things:

- **Inertia.** Tiles are springs. Move fast and the surface ripples; stay still and it settles.
- **Sound.** Tiles clack as they move, tuned to a pentatonic scale across the surface.
- **Materials.** Wood, gold or gunmetal, with every tile a slightly different shade.
- **A light you can move.** Turn on "Light follows pointer or phone tilt" in the settings panel, and the portrait changes as the light moves.

Everything runs in your browser. Camera frames never leave your device.

## Run it

```sh
npm run dev      # http://localhost:5173
npm run check    # syntax check
npm test         # unit tests
```

No build step. The camera needs HTTPS or `localhost`.

## Status

Early. See the [issues](https://github.com/rajanmali/clatter/issues).

## Credits

Concept of a mirror built from tilting wooden tiles: Daniel Rozin. This project is an independent, original implementation and is not affiliated with him.

## Licence

MIT
