// Every sound is made here in code, so there are no audio files to load or license.
// Nothing plays until start() is called from a click or key press, as browsers require.
const CRUISE_RPM = 2350;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** A seamless loop of white noise. */
function noiseBuffer(ctx, seconds) {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** A four-cylinder engine at cruise: four slightly uneven beats every two turns. */
function engineBuffer(ctx) {
  const rate = ctx.sampleRate, beat = 60 / CRUISE_RPM / 2, beats = 256;
  const b = ctx.createBuffer(1, Math.round(beat * beats * rate), rate), d = b.getChannelData(0);
  const strength = [1, 0.84, 0.95, 0.78];
  for (let n = 0; n < beats; n++) {
    const at = Math.floor((n + (Math.random() - 0.5) * 0.03) * beat * rate) + d.length;
    const loud = strength[n % 4] * (0.93 + Math.random() * 0.14);
    for (let i = 0; i < rate * 0.06; i++) {
      const t = i / rate, attack = Math.min(1, t / 0.0015);
      d[(at + i) % d.length] += loud * attack * 0.4 * (0.42 * Math.exp(-t * 55) * Math.sin(2 * Math.PI * 82 * t)
        + 0.7 * Math.exp(-t * 80) * Math.sin(2 * Math.PI * 171 * t) + 0.4 * Math.exp(-t * 110) * Math.sin(2 * Math.PI * 338 * t) + 0.3 * Math.exp(-t * 170) * (Math.random() * 2 - 1));
    }
  }
  return b;
}

/** Separate drops hitting the windshield. */
function dropsBuffer(ctx) {
  const rate = ctx.sampleRate, b = ctx.createBuffer(1, rate * 4, rate), d = b.getChannelData(0);
  for (let n = 0; n < 420; n++) {
    const at = Math.floor(Math.random() * d.length), loud = 0.1 + Math.random() ** 3 * 0.6, pitch = 900 + Math.random() * 2200;
    for (let i = 0; i < rate * 0.012; i++) {
      const t = i / rate;
      d[(at + i) % d.length] += loud * Math.exp(-t * 480) * (Math.sin(2 * Math.PI * pitch * t) * 0.5 + (Math.random() - 0.5));
    }
  }
  return b;
}

export function createSound() {
  let ctx = null, out, noise, parts = null, on = true, lastUpdate = 0;

  const filter = (type, frequency, Q = 0.7) => new BiquadFilterNode(ctx, { type, frequency, Q });
  const chain = (...nodes) => { nodes.reduce((a, b) => { a.connect(b); return b; }); return nodes[nodes.length - 1]; };

  /** A looping layer that starts silent. Its loudness follows the flight. */
  function layer(buffer, ...filters) {
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    const gain = new GainNode(ctx, { gain: 0 });
    chain(source, ...filters, gain, out);
    source.start(0, Math.random() * buffer.duration);
    return { source, gain: gain.gain, filters };
  }

  function build() {
    ctx = new AudioContext();
    out = new GainNode(ctx, { gain: 0 });
    chain(out, new DynamicsCompressorNode(ctx, { threshold: -9, ratio: 5 }), ctx.destination);
    noise = noiseBuffer(ctx, 5);
    const horn = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 470 }), hornGain = new GainNode(ctx, { gain: 0 });
    chain(horn, filter('bandpass', 950, 1.6), hornGain, out); horn.start();
    const hum = new OscillatorNode(ctx, { type: 'triangle', frequency: 120 }), humGain = new GainNode(ctx, { gain: 0 });
    chain(hum, humGain, out); hum.start();
    parts = {
      engine: layer(engineBuffer(ctx), filter('lowpass', 800)),
      wind: layer(noise, filter('bandpass', 420, 0.5)),
      rain: layer(noise, filter('highpass', 1500), filter('lowpass', 6500)),
      drops: layer(dropsBuffer(ctx), filter('lowpass', 5000)),
      wheels: layer(noise, filter('lowpass', 130)),
      room: layer(noise, filter('lowpass', 210)),
      gyros: layer(noise, filter('bandpass', 1150, 14)),
      horn: { gain: hornGain.gain }, hum: { gain: humGain.gain },
    };
  }

  const ease = (param, to, seconds = 0.12) => param.setTargetAtTime(to, ctx.currentTime, seconds);

  /** A short burst of filtered noise. */
  function burst({ type = 'lowpass', from, to = from, Q = 0.7, loud, attack = 0.002, length, delay = 0, pan = 0 }) {
    const t = ctx.currentTime + delay, f = filter(type, from, Q), g = new GainNode(ctx, { gain: 0 });
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    const source = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true });
    chain(source, f, g, new StereoPannerNode(ctx, { pan }), out);
    source.start(t, Math.random() * 4); source.stop(t + length + 0.05);
  }
  function tone(frequency, delay, length, loud) {
    const t = ctx.currentTime + delay, o = new OscillatorNode(ctx, { frequency }), g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    chain(o, g, out); o.start(t); o.stop(t + length + 0.05);
  }
  const click = (pitch, loud) => {
    burst({ type: 'bandpass', from: pitch, Q: 2, loud, length: 0.03 });
    burst({ type: 'bandpass', from: pitch * 0.6, Q: 2, loud: loud * 0.7, length: 0.05, delay: 0.035 });
  };

  const EVENTS = {
    switch: () => click(1900, 2.6),
    torch: () => click(2800, 1.1),
    lamp: () => { click(900, 1.8); burst({ from: 160, loud: 1.2, length: 0.35 }); },
    touchdown() {
      for (const [delay, loud] of [[0, 1], [0.17, 0.6]]) {
        burst({ type: 'bandpass', from: 1500, to: 800, Q: 5, loud: 2.4 * loud, length: 0.22, delay });
        burst({ from: 120, to: 45, loud: 3.6 * loud, length: 0.45, delay });
      }
    },
    /** The rumble follows the flash, from the side it struck. */
    thunder(pan) {
      const delay = 0.5 + Math.random() * 1.1;
      burst({ from: 900, to: 90, loud: 1.5, attack: 0.03, length: 1.1, delay, pan });
      burst({ from: 240, to: 60, loud: 4.5, attack: 0.25, length: 4.2, delay: delay + 0.1, pan: pan * 0.5 });
      burst({ from: 190, to: 50, loud: 3.2, attack: 0.5, length: 3.5, delay: delay + 1.1, pan: -pan * 0.4 });
    },
    voice() { tone(523, 0, 0.35, 0.14); tone(784, 0.13, 0.5, 0.14); },
    check() { tone(660, 0, 0.12, 0.10); tone(660, 0.2, 0.12, 0.10); },
    done() { tone(523, 0, 0.7, 0.13); tone(659, 0.12, 0.8, 0.13); tone(784, 0.24, 1.2, 0.13); },
  };

  function resume() {
    if (!ctx || !on || document.hidden) return;
    ctx.resume().catch(() => { /* the browser wants a click first; the next one tries again */ });
    ease(out.gain, 0.55, 0.5);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend(); else resume(); });

  const ready = () => on && ctx?.state === 'running';
  return {
    /** Call from a click or key press. Safe to call again. */
    start() {
      if (!on || ctx?.state === 'running') return;
      if (!ctx) build();
      resume();
    },
    setOn(value) {
      on = value;
      if (!ctx) return;
      if (on) { resume(); return; }
      ease(out.gain, 0, 0.06);
      setTimeout(() => { if (!on) ctx.suspend(); }, 400);
    },
    play(name, value) { if (ready()) EVENTS[name](value); },
    /** Called every frame with what the aircraft and the weather are doing. */
    update(s) {
      if (!ready() || ctx.currentTime - lastUpdate < 0.04) return;
      lastUpdate = ctx.currentTime;
      const p = parts, air = clamp(s.knots / 100, 0, 1.6) ** 2 * s.cabin;
      ease(p.engine.source.playbackRate, clamp(s.rpm / CRUISE_RPM, 0.2, 1.3), 0.35);
      ease(p.engine.filters[0].frequency, 300 + s.rpm * 0.24, 0.3);
      ease(p.engine.gain, s.cabin * (0.3 + 0.45 * clamp(s.rpm / CRUISE_RPM, 0, 1.2)));
      ease(p.wind.gain, air * 0.16 + s.rough * 0.16 + s.cloud * 0.12, 0.25);
      ease(p.wind.filters[0].frequency, 300 + s.knots * 2.2 + s.rough * 260, 0.25);
      ease(p.rain.gain, s.rain * 0.13, 0.3);
      ease(p.drops.gain, s.rain * 0.55, 0.3);
      ease(p.wheels.gain, s.rolling * 1.6);
      ease(p.room.gain, (1 - s.cabin) * 0.4, 0.5);
      ease(p.gyros.gain, s.power * s.cabin * 0.1, 0.8);
      ease(p.hum.gain, s.lamps * (1 - s.cabin) * 0.05, 0.1);
      // The stall horn, for anyone who pulls too hard
      ease(p.horn.gain, s.stall * 0.1, 0.06);
    },
  };
}
