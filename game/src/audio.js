// Ridgewind Courier — all sound is synthesized with WebAudio:
// a puttering prop engine, wind over the wings, ring chimes, warnings.
'use strict';
const AudioFX = (() => {
  let ctx = null, master = null, engineOsc = null, engineGain = null;
  let windGain = null, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);

    // Prop engine: two detuned saws through a low-pass, puttering.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 520; filter.Q.value = 2;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 62;
    const sub = ctx.createOscillator(); sub.type = 'square';
    sub.frequency.value = 31;
    const subGain = ctx.createGain(); subGain.gain.value = 0.55;
    const putter = ctx.createOscillator(); putter.type = 'sine';
    putter.frequency.value = 13;
    const putterGain = ctx.createGain(); putterGain.gain.value = 0.35;
    putter.connect(putterGain); putterGain.connect(engineGain.gain);
    engineOsc.connect(filter); sub.connect(subGain); subGain.connect(filter);
    filter.connect(engineGain); engineGain.connect(master);
    engineOsc.start(); sub.start(); putter.start();

    // Wind: filtered noise, louder with airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 3.2;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer; noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 640;
    windFilter.Q.value = 0.55;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(windGain);
    windGain.connect(master); noise.start();
  }

  // Called every frame: throttle 0..1, speed in m/s.
  function flight(throttle, speed, flying) {
    if (!ctx) return;
    const t = ctx.currentTime;
    engineOsc.frequency.setTargetAtTime(48 + throttle * 74, t, 0.09);
    engineGain.gain.setTargetAtTime(flying ? 0.045 + throttle * 0.085 : 0, t, 0.12);
    windGain.gain.setTargetAtTime(
      flying ? Math.min(0.20, Math.max(0, (speed - 18) / 260)) : 0, t, 0.18);
  }

  function tone(freq, dur, type, vol, when = 0, slideTo = null) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  return {
    ensure, flight,
    ring(combo) { // rising chime, brighter as the combo grows
      const base = 660 * Math.pow(1.059, Math.min(combo, 8));
      tone(base, 0.5, 'sine', 0.20); tone(base * 1.5, 0.65, 'sine', 0.14, 0.07);
      tone(base * 2, 0.8, 'triangle', 0.08, 0.14);
    },
    miss() { tone(220, 0.35, 'triangle', 0.12, 0, 165); },
    stall() { tone(880, 0.16, 'square', 0.045); },
    touchdown(soft) {
      tone(soft ? 140 : 90, 0.3, 'sine', 0.28, 0, 55);
      if (soft) { tone(784, 0.6, 'sine', 0.14, 0.12); tone(1175, 0.9, 'sine', 0.12, 0.26); }
    },
    crash() { tone(70, 0.9, 'sawtooth', 0.30, 0, 32); tone(180, 0.5, 'square', 0.12, 0, 60); },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.85, 'triangle', 0.16, i * 0.16)); },
    click() { tone(990, 0.08, 'sine', 0.08); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.85;
      return muted;
    },
    get muted() { return muted; },
  };
})();
