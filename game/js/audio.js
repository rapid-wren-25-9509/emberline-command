'use strict';
/* EMBERLINE COMMAND — WebAudio synth: hits, arrows, fire, UI. No audio files.
   Everything is oscillators + filtered noise, created lazily on first input. */

const AudioSys = (() => {
  let ctx = null;
  let master = null;
  let muted = false;
  let droneNodes = null;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      return true;
    } catch (e) { return false; }
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol || 0.2, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol, filterFreq, delay, type) {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type || 'lowpass';
    f.frequency.value = filterFreq || 1200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol || 0.2, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0);
  }

  function startDrone() {
    if (muted || droneNodes || !ensure()) return;
    const g = ctx.createGain();
    g.gain.value = 0.035;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 320;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 82.4;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lfoG = ctx.createGain(); lfoG.gain.value = 90;
    lfo.connect(lfoG); lfoG.connect(f.frequency);
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(master);
    o1.start(); o2.start(); lfo.start();
    droneNodes = { g, o1, o2, lfo };
    /* crackling fire bed */
    (function crackle() {
      if (!droneNodes) return;
      if (!muted && Math.random() < 0.7) noise(0.05, 0.012, 2600, 0, 'highpass');
      setTimeout(crackle, 120 + Math.random() * 380);
    })();
  }

  return {
    unlock() { if (ensure()) startDrone(); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() { return muted; },
    select() { tone(660, 0.07, 'triangle', 0.12); },
    move() { noise(0.12, 0.05, 700); tone(180, 0.1, 'sine', 0.05, 120); },
    sword() { noise(0.14, 0.16, 3400, 0, 'bandpass'); tone(920, 0.12, 'square', 0.05, 240); },
    lance() { noise(0.18, 0.14, 2200, 0, 'bandpass'); tone(520, 0.16, 'square', 0.05, 160); },
    arrow() { noise(0.16, 0.1, 4200, 0, 'highpass'); tone(1400, 0.14, 'sine', 0.04, 500); },
    fire() { noise(0.5, 0.22, 900); tone(110, 0.45, 'sawtooth', 0.1, 45); },
    boom() { noise(0.6, 0.3, 500); tone(70, 0.55, 'sine', 0.28, 32); },
    hurt() { tone(220, 0.14, 'square', 0.1, 110); },
    death() { tone(330, 0.5, 'triangle', 0.16, 55); noise(0.4, 0.1, 600); },
    heal() { tone(523, 0.18, 'sine', 0.1); tone(784, 0.24, 'sine', 0.1, null, 0.1); },
    rally() { tone(392, 0.16, 'triangle', 0.14); tone(523, 0.16, 'triangle', 0.14, null, 0.12); tone(659, 0.3, 'triangle', 0.16, null, 0.24); },
    ember() { noise(0.9, 0.2, 700); tone(65, 0.9, 'sawtooth', 0.12, 40); },
    turn() { tone(440, 0.1, 'triangle', 0.1); tone(587, 0.14, 'triangle', 0.1, null, 0.08); },
    victory() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.16, null, i * 0.14)); },
    defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'triangle', 0.14, null, i * 0.18)); },
    ui() { tone(540, 0.06, 'triangle', 0.08); },
    deny() { tone(160, 0.14, 'square', 0.08, 120); },
  };
})();
