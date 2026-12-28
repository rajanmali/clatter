// Wooden clacks. Each one is a short pitched ping plus a tiny noise click.
const MAX_VOICES = 24;

export function createAudio() {
  let ctx = null;
  let master = null;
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
        master.gain.value = audio.muted ? 0 : 0.5;
        const comp = ctx.createDynamicsCompressor(); // many tiles at once should not clip
        master.connect(comp).connect(ctx.destination);
        noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.03), ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      }
      if (ctx.state !== "running") await ctx.resume();
      return true;
    },

    setMuted(m) {
      audio.muted = m;
      if (master) master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.02);
    },

    /** freq in Hz, pan -1..1, level 0..1 */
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
      out.connect(master);

      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq * 1.03, t);
      osc.frequency.exponentialRampToValueAtTime(freq, t + 0.03);
      const peak = 0.22 * level;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.12);
      osc.onended = () => {
        voices--;
        out.disconnect();
      };

      const click = ctx.createBufferSource();
      const hp = ctx.createBiquadFilter();
      const cg = ctx.createGain();
      click.buffer = noise;
      hp.type = "highpass";
      hp.frequency.value = 1800;
      cg.gain.value = 0.35 * level;
      click.connect(hp).connect(cg).connect(out);
      click.start(t);
    },
  };
  return audio;
}
