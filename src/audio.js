// Wooden clacks, inspired by the kokiriko (Japanese bamboo clappers). Two layers:
//   clack  a dry, bright strike: a few damped wood modes, a noise tick, and a small low thud
//   swell  a quiet wooden rustle that rises and falls with how much the surface moves
const MAX_VOICES = 14;
const MASTER = 0.7;

// Partials of a free-free bar relative to the fundamental, with how loud and how long each rings.
// A struck wooden bar rings at 1 : 2.76 : 5.40 : 8.93, which is why wood sounds like wood, not a bell.
export const MODES = [
  { ratio: 1, gain: 1, tau: 0.03 },
  { ratio: 2.76, gain: 0.9, tau: 0.018 },
  { ratio: 5.4, gain: 0.6, tau: 0.009 },
];
export const THUD = { from: 118, to: 62, drop: 0.06, tau: 0.075, gain: 0.25 }; // the tiny bit of bass

/**
 * Schedule one clack on any context (real or offline) at time t.
 * freq: fundamental in Hz. level: 0..1. noise: a short noise AudioBuffer.
 * Returns the time the sound has fully died away.
 */
export function scheduleClack(ctx, out, t, freq, level, noise) {
  const end = t + 0.3;
  const peak = 0.22 * level;

  // wood modes: each is a sine with an exponential decay, e^(-t/tau)
  for (const m of MODES) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq * m.ratio;
    g.gain.setValueAtTime(peak * m.gain, t);
    g.gain.setTargetAtTime(0, t, m.tau);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(end);
  }

  // the tick: a very short burst of band-passed noise, the sharp edge of the strike
  const tick = ctx.createBufferSource();
  const bp = ctx.createBiquadFilter();
  const tg = ctx.createGain();
  tick.buffer = noise;
  bp.type = "bandpass";
  bp.frequency.value = Math.min(5200, freq * 6);
  bp.Q.value = 0.9;
  tg.gain.value = 1.0 * level;
  tick.connect(bp).connect(tg).connect(out);
  tick.start(t);

  // the thud: a low sine that drops in pitch, like the body of the wood taking the hit
  const thud = ctx.createOscillator();
  const thg = ctx.createGain();
  thud.type = "sine";
  thud.frequency.setValueAtTime(THUD.from, t);
  thud.frequency.exponentialRampToValueAtTime(THUD.to, t + THUD.drop);
  thg.gain.setValueAtTime(0.0001, t);
  thg.gain.linearRampToValueAtTime(peak * THUD.gain, t + 0.003);
  thg.gain.setTargetAtTime(0, t + 0.003, THUD.tau);
  thud.connect(thg).connect(out);
  thud.start(t);
  thud.stop(end);

  return end;
}

/** A short burst of decaying white noise. */
export function makeNoise(ctx, seconds = 0.012) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  return buf;
}

export function createAudio() {
  let ctx = null;
  let master = null;
  let bus = null;
  let swellGain = null;
  let swellFilter = null;
  let noise = null;
  let voices = 0;

  const audio = {
    muted: false,
    stats: { played: 0, dropped: 0 },

    /** Call from a user gesture (a click), or browsers keep audio silent. */
    async resume() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      if (!ctx) {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = audio.muted ? 0 : MASTER;
        const comp = ctx.createDynamicsCompressor();
        master.connect(comp).connect(ctx.destination);

        // a small, dry wooden room: a short generated impulse, kept quiet
        const len = Math.floor(ctx.sampleRate * 0.5);
        const ir = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let c = 0; c < 2; c++) {
          const d = ir.getChannelData(c);
          for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
        }
        const reverb = ctx.createConvolver();
        reverb.buffer = ir;
        const wet = ctx.createGain();
        wet.gain.value = 0.16;
        bus = ctx.createGain();
        bus.connect(master);
        bus.connect(reverb).connect(wet).connect(master);

        noise = makeNoise(ctx);

        // swell: looping noise through a band-pass, a soft wooden rustle that follows the motion
        const loopLen = ctx.sampleRate * 3;
        const nb = ctx.createBuffer(2, loopLen, ctx.sampleRate);
        for (let c = 0; c < 2; c++) {
          const d = nb.getChannelData(c);
          for (let i = 0; i < loopLen; i++) d[i] = Math.random() * 2 - 1;
        }
        const src = ctx.createBufferSource();
        src.buffer = nb;
        src.loop = true;
        swellFilter = ctx.createBiquadFilter();
        swellFilter.type = "bandpass";
        swellFilter.frequency.value = 900;
        swellFilter.Q.value = 0.7;
        const wobble = ctx.createGain();
        wobble.gain.value = 0.7;
        const lfo = ctx.createOscillator(); // one slow swell every ~8 seconds
        lfo.frequency.value = 0.12;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 0.3;
        lfo.connect(lfoDepth).connect(wobble.gain);
        swellGain = ctx.createGain();
        swellGain.gain.value = 0;
        src.connect(swellFilter).connect(wobble).connect(swellGain).connect(master);
        src.start();
        lfo.start();
      }
      if (ctx.state !== "running") await ctx.resume();
      return true;
    },

    setMuted(m) {
      audio.muted = m;
      if (master) master.gain.setTargetAtTime(m ? 0 : MASTER, ctx.currentTime, 0.03);
    },

    /** energy 0..1: how much the whole surface is moving. Call every frame. */
    swell(energy) {
      if (!ctx || ctx.state !== "running") return;
      const e = energy < 0 ? 0 : energy > 1 ? 1 : energy;
      const t = ctx.currentTime;
      swellGain.gain.setTargetAtTime(0.1 * e * e, t, 0.35); // slow to rise and fade, like a wave
      swellFilter.frequency.setTargetAtTime(700 + 1800 * e, t, 0.4);
    },

    /** One wooden clack. freq in Hz, pan -1..1, level 0..1. Sometimes a quick double, like a rattle. */
    clack(freq, pan, level) {
      if (!ctx || audio.muted || ctx.state !== "running") return;
      if (voices >= MAX_VOICES) {
        audio.stats.dropped++;
        return;
      }
      voices++;
      audio.stats.played++;
      const t = ctx.currentTime;
      const out = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
      if (out.pan) out.pan.value = pan;
      out.connect(bus);
      // every strike is a little different: small random detune and level
      const f = freq * (1 + (Math.random() - 0.5) * 0.04);
      const l = level * (0.85 + Math.random() * 0.3);
      let end = scheduleClack(ctx, out, t, f, l, noise);
      if (Math.random() < 0.22) {
        // the second, softer strike of a quick double: the kokiriko's rattle
        end = scheduleClack(ctx, out, t + 0.03 + Math.random() * 0.02, f * 1.02, l * 0.6, noise);
      }
      setTimeout(() => {
        voices--;
        out.disconnect();
      }, (end - t) * 1000 + 60);
    },
  };
  return audio;
}
