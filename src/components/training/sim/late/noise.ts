/** The sounds only this topic has: the desk phone, and the filling line behind the window. Made on the spot, no files. */
export function makeNoise() {
  let ctx: AudioContext | null = null;
  let out: GainNode;
  let line: GainNode;
  let quiet = false;
  let ringing: ReturnType<typeof setInterval> | null = null;
  let clack: ReturnType<typeof setInterval> | null = null;

  function open() {
    if (ctx) return ctx;
    try {
      ctx = new AudioContext();
    } catch {
      return null;
    }
    out = ctx.createGain();
    out.gain.value = quiet ? 0 : 1;
    out.connect(ctx.destination);
    line = ctx.createGain();
    line.gain.value = 0;
    line.connect(out);
    // the line: a low motor, and air
    const b = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const air = ctx.createBufferSource();
    air.buffer = b;
    air.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 420;
    const ag = ctx.createGain();
    ag.gain.value = 0.32;
    air.connect(low).connect(ag).connect(line);
    air.start();
    for (const [f, v] of [[49, 0.3], [98.5, 0.16], [197, 0.05]]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = v;
      o.connect(g).connect(line);
      o.start();
    }
    return ctx;
  }
  const tone = (f: number, at: number, len: number, vol: number, type: OscillatorType, to: () => AudioNode = () => out) => {
    const c = open();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = f;
    const t = c.currentTime + at;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.setValueAtTime(vol, t + len * 0.8);
    g.gain.linearRampToValueAtTime(0, t + len);
    o.connect(g).connect(to());
    o.start(t);
    o.stop(t + len);
  };
  /** One ring: two short warbles. */
  const ring = () => {
    for (const s of [0, 0.62]) for (let i = 0; i < 8; i++) tone(i % 2 ? 1180 : 940, s + i * 0.055, 0.052, 0.045, "triangle");
  };
  return {
    ring(on: boolean) {
      if (ringing) clearInterval(ringing);
      ringing = null;
      if (!on) return;
      ring();
      ringing = setInterval(ring, 2600);
    },
    /** a phone ringing once, somewhere behind you */
    once: ring,
    /** How loud the line is, from 0 to 1. It takes `sec` to get there. */
    line(v: number, sec = 0.6) {
      const c = open();
      if (!c) return;
      line.gain.cancelScheduledValues(c.currentTime);
      line.gain.setValueAtTime(line.gain.value, c.currentTime);
      line.gain.linearRampToValueAtTime(v * 0.16, c.currentTime + sec);
      if (clack) clearInterval(clack);
      clack = v > 0.3 ? setInterval(() => tone(160 + Math.random() * 30, 0, 0.03, 0.25, "square", () => line), 290) : null;
    },
    /** the machine's own stop signal: three low, plain tones */
    alarm: () => [0, 0.5, 1].forEach((t) => tone(392, t, 0.3, 0.05, "square")),
    tick: () => tone(1900, 0, 0.012, 0.012, "square"),
    mute(q: boolean) {
      quiet = q;
      if (ctx) out.gain.value = q ? 0 : 1;
    },
    dispose() {
      if (ringing) clearInterval(ringing);
      if (clack) clearInterval(clack);
      void ctx?.close().catch(() => {});
    },
  };
}
