// Frame sources (camera or demo) and a sampler that shrinks a frame to a grid.
import { lumaGrid } from "./core.js";

/** Open the user-facing camera. Rejects if denied or missing. */
export async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("This browser cannot open a camera here (it needs HTTPS or localhost).");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
  });
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true; // iOS Safari needs this to avoid fullscreen playback
  video.srcObject = stream;
  await video.play();
  return {
    kind: "camera",
    el: video,
    width: () => video.videoWidth,
    height: () => video.videoHeight,
    update() {},
    stop() {
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

/** A synthetic moving picture, for when there is no camera. */
export function createDemoSource() {
  const w = 320;
  const h = 240;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  return {
    kind: "demo",
    el: canvas,
    width: () => w,
    height: () => h,
    update(tSeconds) {
      ctx.fillStyle = "#222";
      ctx.fillRect(0, 0, w, h);
      const blob = (x, y, r, v) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${v},${v},${v},1)`);
        g.addColorStop(1, `rgba(${v},${v},${v},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      };
      const t = tSeconds;
      blob(w / 2 + Math.cos(t * 0.9) * 90, h / 2 + Math.sin(t * 1.3) * 55, 70, 255);
      blob(w / 2 + Math.cos(t * 0.5 + 2) * 110, h / 2 + Math.sin(t * 0.7 + 1) * 70, 50, 190);
      blob(w / 2, h / 2, 40, 120);
      // a sweeping bar, so there is fast motion to hear and see
      const bx = ((t * 80) % (w + 60)) - 30;
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillRect(bx, 0, 14, h);
    },
    stop() {},
  };
}

/**
 * Shrinks the source to cols x rows, centre-cropped to that aspect and
 * mirrored (so it behaves like a mirror), and returns luma per tile.
 */
export function createSampler(cols, rows) {
  const canvas = document.createElement("canvas");
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  const luma = new Float32Array(cols * rows);
  const aspect = cols / rows;
  return {
    luma,
    sample(source) {
      const sw = source.width();
      const sh = source.height();
      if (!sw || !sh) return luma;
      let cw = sw;
      let ch = sw / aspect;
      if (ch > sh) {
        ch = sh;
        cw = sh * aspect;
      }
      const cx = (sw - cw) / 2;
      const cy = (sh - ch) / 2;
      ctx.save();
      ctx.translate(cols, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(source.el, cx, cy, cw, ch, 0, 0, cols, rows);
      ctx.restore();
      return lumaGrid(ctx.getImageData(0, 0, cols, rows).data, luma);
    },
  };
}
