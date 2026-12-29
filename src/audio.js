// Wooden clacks, inspired by the kokiriko (Japanese bamboo clappers). Two layers:
//   clack  a dry, bright strike: a few damped wood modes, a noise tick, and a small low thud
//   swell  a quiet wooden rustle that rises and falls with how much the surface moves
import { VOICES } from "./voices.js";

const MAX_VOICES = 14;
const MAX_SERVOS = 36;
const MASTER = 0.7;

/**
 * Schedule one clack on any context (real or offline) at time t.
 * voice: an entry of VOICES. freq: fundamental in Hz. level: 0..1. noise: a short noise AudioBuffer.
 * Returns the time the sound has fully died away.
 */
export function scheduleClack(ctx, out, t, freq, level, noise, voice = VOICES.wood) {
  const end = t + 0.3;
  const peak = 0.22 * level;

  // wood modes: each is a sine with an exponential decay, e^(-t/tau)
  for (const m of voice.modes) {
    if (freq * m.ratio > ctx.sampleRate * 0.4) continue; // keep partials below the audible/Nyquist edge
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
  bp.frequency.value = Math.min(voice.tick.maxHz, freq * voice.tick.freqMul);
  bp.Q.value = voice.tick.q;
  tg.gain.value = voice.tick.gain * level;
  tick.connect(bp).connect(tg).connect(out);
  tick.start(t);

  // the thud: a low sine that drops in pitch, like the body of the wood taking the hit
  const thud = ctx.createOscillator();
  const thg = ctx.createGain();
  thud.type = "sine";
  thud.frequency.setValueAtTime(voice.thud.from, t);
  thud.frequency.exponentialRampToValueAtTime(voice.thud.to, t + voice.thud.drop);
  thg.gain.setValueAtTime(0.0001, t);
  thg.gain.linearRampToValueAtTime(peak * voice.thud.gain, t + 0.003);
  thg.gain.setTargetAtTime(0, t + 0.003, voice.thud.tau);
  thud.connect(thg).connect(out);
  thud.start(t);
  thud.stop(end);

  return end;
}

/**
 * One tiny motor tick at time t: a very short, quiet band-passed noise burst, sometimes with a
 * brief motor chirp. A texture, not an event: many of these overlap into a soft patter.
 */
export function scheduleServo(ctx, out, t, level, noise, voice = VOICES.wood) {
  const sv = voice.servo;
  const src = ctx.createBufferSource();
  const bp = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = noise;
  src.playbackRate.value = 0.8 + Math.random() * 0.6; // stretches the burst to 10-20 ms
  bp.type = "bandpass";
  bp.frequency.value = sv.loHz * (sv.hiHz / sv.loHz) ** Math.random(); // log-uniform, so ticks differ
  bp.Q.value = sv.q;
  g.gain.value = sv.gain * level;
  src.connect(bp).connect(g).connect(out);
  src.start(t);
  if (Math.random() < sv.whirr) {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const wg = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(sv.whirrHz, t);
    osc.frequency.linearRampToValueAtTime(sv.whirrHz * 1.45, t + 0.04);
    lp.type = "lowpass";
    lp.frequency.value = sv.whirrHz * 3;
    wg.gain.setValueAtTime(0.0001, t);
    wg.gain.linearRampToValueAtTime(0.1 * sv.gain * level, t + 0.008);
    wg.gain.setTargetAtTime(0, t + 0.012, 0.012);
    osc.connect(lp).connect(wg).connect(out);
    osc.start(t);
    osc.stop(t + 0.07);
  }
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
  let wet = null;
  let voices = 0;
  let servos = 0;
  let voice = VOICES.wood;

  const audio = {
    muted: false,
    stats: { played: 0, dropped: 0, servos: 0 },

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
        wet = ctx.createGain();
        wet.gain.value = voice.verb;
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

    /** Switch the voice to a material's ("wood", "gold", "gunmetal"). Unknown names fall back to wood. */
    setMaterial(name) {
      voice = VOICES[name] ?? VOICES.wood;
      if (wet) wet.gain.setTargetAtTime(voice.verb, ctx.currentTime, 0.05);
    },

    /** Lowest pitch of the scale for the current material, in Hz. */
    get baseHz() {
      return voice.baseHz;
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

    /** One tiny motor tick (see scheduleServo). pan -1..1, level 0..1. Cheap, so there are many. */
    servo(pan, level) {
      if (!ctx || audio.muted || ctx.state !== "running") return;
      if (servos >= MAX_SERVOS) return;
      servos++;
      audio.stats.servos++;
      const out = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
      if (out.pan) out.pan.value = pan;
      out.connect(bus);
      scheduleServo(ctx, out, ctx.currentTime, level, noise, voice);
      setTimeout(() => {
        servos--;
        out.disconnect();
      }, 110);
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
      let end = scheduleClack(ctx, out, t, f, l, noise, voice);
      if (Math.random() < voice.double) {
        // the second, softer strike of a quick double: the kokiriko's rattle
        end = scheduleClack(ctx, out, t + 0.03 + Math.random() * 0.02, f * 1.02, l * 0.6, noise, voice);
      }
      setTimeout(() => {
        voices--;
        out.disconnect();
      }, (end - t) * 1000 + 60);
    },
  };
  return audio;
}
