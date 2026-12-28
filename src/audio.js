// Calm sound. Two layers:
//   swell  a soft rolling wash of noise that rises and falls with how much the surface moves
//   thock  a few individual soft taps (like a cushioned mechanical keyboard) on top of it
const MAX_VOICES = 10;
const MASTER = 0.6;

export function createAudio() {
  let ctx = null;
  let master = null;
  let bus = null; // thocks go here, then to dry and reverb
  let swellGain = null;
  let swellFilter = null;
  let tap = null; // short noise buffer for the soft impact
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

        // a small, soft room: generated impulse of decaying noise
        const len = Math.floor(ctx.sampleRate * 1.6);
        const ir = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let c = 0; c < 2; c++) {
          const d = ir.getChannelData(c);
          for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
        }
        const reverb = ctx.createConvolver();
        reverb.buffer = ir;
        const wet = ctx.createGain();
        wet.gain.value = 0.35;
        bus = ctx.createGain();
        bus.connect(master);
        bus.connect(reverb).connect(wet).connect(master);

        // short, muffled impact
        tap = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.03), ctx.sampleRate);
        const t = tap.getChannelData(0);
        for (let i = 0; i < t.length; i++) t[i] = (Math.random() * 2 - 1) * (1 - i / t.length) ** 2;

        // swell: looping brown-ish noise -> low-pass -> slow wobble -> gain
        const loopLen = ctx.sampleRate * 4;
        const nb = ctx.createBuffer(2, loopLen, ctx.sampleRate);
        for (let c = 0; c < 2; c++) {
          const d = nb.getChannelData(c);
          let last = 0;
          for (let i = 0; i < loopLen; i++) {
            last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
            d[i] = last * 3.5;
          }
        }
        const src = ctx.createBufferSource();
        src.buffer = nb;
        src.loop = true;
        swellFilter = ctx.createBiquadFilter();
        swellFilter.type = "lowpass";
        swellFilter.frequency.value = 200;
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
      swellGain.gain.setTargetAtTime(0.5 * e * e, t, 0.4); // slow to rise and to fade, like a wave
      swellFilter.frequency.setTargetAtTime(180 + 900 * e, t, 0.5);
    },

    /** One soft tap. freq in Hz, pan -1..1, level 0..1 */
    thock(freq, pan, level) {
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

      // body: a low sine that settles from a little above its pitch
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq * 1.4, t);
      osc.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
      lp.type = "lowpass";
      lp.frequency.value = 900;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.3 * level, t + 0.005); // soft attack, no click
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(g).connect(lp).connect(out);
      osc.start(t);
      osc.stop(t + 0.24);
      osc.onended = () => {
        voices--;
        out.disconnect();
      };

      // cushioned impact: low-passed noise
      const nz = ctx.createBufferSource();
      const nlp = ctx.createBiquadFilter();
      const ng = ctx.createGain();
      nz.buffer = tap;
      nlp.type = "lowpass";
      nlp.frequency.value = 650;
      ng.gain.value = 0.5 * level;
      nz.connect(nlp).connect(ng).connect(out);
      nz.start(t);
    },
  };
  return audio;
}
