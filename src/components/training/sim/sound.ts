/** The store room's sounds, made on the spot: no sound files. Silent until the first tap, as browsers require. */
export function makeSound() {
  let ctx: AudioContext | null = null;
  let hum: GainNode | null = null;
  let on = true;
  const noise = (c: AudioContext, seconds: number) => {
    const b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource();
    s.buffer = b;
    return s;
  };
  const start = () => {
    if (ctx) return;
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    // the lights and the machines behind the wall
    hum = ctx.createGain();
    hum.gain.value = on ? 1 : 0;
    hum.connect(ctx.destination);
    const air = noise(ctx, 4);
    air.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 170;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    air.connect(low).connect(g).connect(hum);
    air.start();
    const mains = ctx.createOscillator();
    mains.frequency.value = 100;
    const mg = ctx.createGain();
    mg.gain.value = 0.004;
    mains.connect(mg).connect(hum);
    mains.start();
  };
  const tone = (f: number, at: number, len: number, vol: number, type: OscillatorType = "sine") => {
    if (!ctx || !on) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    const t = ctx.currentTime + at;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.setValueAtTime(vol, t + len - 0.01);
    g.gain.linearRampToValueAtTime(0, t + len);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + len);
  };
  const thud = (freq: number, len: number, vol: number) => {
    if (!ctx || !on) return;
    const s = noise(ctx, len);
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + len);
    s.connect(f).connect(g).connect(ctx.destination);
    s.start();
  };
  return {
    start,
    beep: () => tone(2650, 0, 0.09, 0.09, "square"),
    refuse: () => [0, 0.16].forEach((t) => tone(420, t, 0.11, 0.08, "square")),
    step: () => thud(240 + Math.random() * 120, 0.09, 0.11),
    card: () => thud(900, 0.16, 0.12),
    plastic: () => thud(1500, 0.12, 0.13),
    metal: () => [3100, 4370].forEach((f) => tone(f, 0, 0.14, 0.012)),
    mute(quiet: boolean) {
      on = !quiet;
      if (hum) hum.gain.value = on ? 1 : 0;
    },
    dispose: () => void ctx?.close().catch(() => {}),
  };
}
