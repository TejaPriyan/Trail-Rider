// Web Audio 2027 soundscape: adaptive procedural soundtrack, stereo Doppler whooshes, freehub ratchet, skids & SFX.
let AC = null, enabled = true, musicOn = true, vol = .8;
let amb = null, hubT = 0, bridgeT = 0, stepT = 0, stepIdx = 0;

// D minor mountain synth groove (frequencies in Hz)
const BASS = [73.42, 0, 73.42, 87.31, 98.0, 0, 110.0, 0, 73.42, 0, 130.81, 0, 110.0, 98.0, 87.31, 0];
const LEAD = [293.66, 349.23, 440.0, 523.25, 587.33, 523.25, 440.0, 392.0, 293.66, 440.0, 523.25, 659.25, 587.33, 440.0, 349.23, 392.0];

function ctx() {
  if (!enabled || vol <= 0) return null;
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!AC) { if (!C) return null; AC = new C(); }
    if (AC.state === "suspended") AC.resume();
    return AC;
  } catch (e) { return null; }
}
function muteAmbient() {
  if (!amb || !AC) return;
  try {
    const t = AC.currentTime;
    amb.humG.gain.setTargetAtTime(0, t, .04);
    amb.skidG.gain.setTargetAtTime(0, t, .04);
    amb.windG.gain.setTargetAtTime(0, t, .04);
    amb.musG.gain.setTargetAtTime(0, t, .06);
  } catch (e) {}
}
export const setSound = v => { enabled = v; if (!v) muteAmbient(); };
export const setMusic = v => { musicOn = v; if (!v && amb && AC) { try { amb.musG.gain.setTargetAtTime(0, AC.currentTime, .06); } catch (e) {} } };
export const setVolume = v => { vol = Math.max(0, Math.min(1, +v || 0)); if (vol <= 0) muteAmbient(); };
/** Unlocks & resumes the Web Audio context from a user gesture so adaptive music starts on frame 1. */
export const unlockAudio = () => { const c = ctx(); if (c && !amb) { try { initAmbient(c); } catch (e) {} } };

export function tone(f, d, type = "sine", v = .07, to, delay = 0) {
  const c = ctx(); if (!c) return;
  try {
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay, amp = Math.max(.001, v * vol);
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d);
    g.gain.setValueAtTime(.0005, t);
    g.gain.linearRampToValueAtTime(amp, t + Math.min(.01, d * .2));
    g.gain.exponentialRampToValueAtTime(.0005, t + d);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + d + .01);
  } catch (e) { /* audio is optional */ }
}
export function chord(freqs, d = .14, type = "triangle", v = .05, step = .05) {
  freqs.forEach((f, i) => tone(f, d, type, v, 0, i * step));
}

function initAmbient(c) {
  const len = Math.floor(c.sampleRate * 1.5), buf = c.createBuffer(1, len, c.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;

  const humO = c.createOscillator(), humF = c.createBiquadFilter(), humG = c.createGain();
  humO.type = "triangle"; humO.frequency.value = 58; humF.type = "lowpass"; humF.frequency.value = 180; humG.gain.value = 0;
  humO.connect(humF); humF.connect(humG); humG.connect(c.destination); humO.start();

  const skidSrc = c.createBufferSource(); skidSrc.buffer = buf; skidSrc.loop = true;
  const skidF = c.createBiquadFilter(); skidF.type = "bandpass"; skidF.frequency.value = 1400; skidF.Q.value = .9;
  const skidG = c.createGain(); skidG.gain.value = 0;
  skidSrc.connect(skidF); skidF.connect(skidG); skidG.connect(c.destination); skidSrc.start();

  const windSrc = c.createBufferSource(); windSrc.buffer = buf; windSrc.loop = true;
  const windF = c.createBiquadFilter(); windF.type = "bandpass"; windF.frequency.value = 520; windF.Q.value = .6;
  const windG = c.createGain(); windG.gain.value = 0;
  windSrc.connect(windF); windF.connect(windG); windG.connect(c.destination); windSrc.start();

  // Dynamic adaptive music bus with filter sweep (muffles softly during big airtime!)
  const musF = c.createBiquadFilter(); musF.type = "lowpass"; musF.frequency.value = 2600; musF.Q.value = .8;
  const musG = c.createGain(); musG.gain.value = 0;
  musF.connect(musG); musG.connect(c.destination);

  amb = { buf, humO, humG, skidG, windF, windG, musF, musG };
}

/** Stereo Doppler whoosh for Close Calls & Rival Overtakes. */
export function whoosh(pan = 0, intensity = 1) {
  const c = ctx(); if (!c) return;
  try {
    if (!amb) initAmbient(c);
    const t = c.currentTime, dur = .24;
    const src = c.createBufferSource(); src.buffer = amb.buf;
    const flt = c.createBiquadFilter(); flt.type = "bandpass"; flt.Q.value = 1.6;
    flt.frequency.setValueAtTime(1900, t); flt.frequency.exponentialRampToValueAtTime(340, t + dur);
    const g = c.createGain(), amp = Math.max(.001, .085 * intensity * vol);
    g.gain.setValueAtTime(.0005, t); g.gain.linearRampToValueAtTime(amp, t + .04); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
    src.connect(flt); flt.connect(g);
    if (c.createStereoPanner) {
      const p = c.createStereoPanner(); p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t);
      g.connect(p); p.connect(c.destination);
    } else g.connect(c.destination);
    src.start(t); src.stop(t + dur + .02);
  } catch (e) {}
}

function playMusNote(c, freq, dur, type, gain) {
  const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(.0005, t); g.gain.linearRampToValueAtTime(gain, t + .008); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
  o.connect(g); g.connect(amb.musF); o.start(t); o.stop(t + dur + .01);
}
function playKick(c, gain) {
  const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
  o.type = "sine"; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + .11);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0005, t + .12);
  o.connect(g); g.connect(amb.musF); o.start(t); o.stop(t + .13);
}
function playHat(c, gain) {
  const t = c.currentTime, src = c.createBufferSource(); src.buffer = amb.buf;
  const flt = c.createBiquadFilter(); flt.type = "highpass"; flt.frequency.value = 6500;
  const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0005, t + .035);
  src.connect(flt); flt.connect(g); g.connect(amb.musF); src.start(t); src.stop(t + .04);
}

/** Updates continuous rolling hum, wind rush, skids, freehub clicks, bridge planks & adaptive soundtrack. */
export function updateAmbient(dt, active, { v = 0, air = false, pedal = false, skid = false, bridge = false, boost = false, flow = false, drafting = false } = {}) {
  if (!enabled || vol <= 0 || !AC || AC.state !== "running") return;
  try {
    if (!amb) initAmbient(AC);
    const t = AC.currentTime;
    if (!active) { muteAmbient(); return; }

    const humAmt = Math.min(.02, Math.max(0, (v - 6) * .0007)) * (air ? .35 : 1) * vol;
    amb.humO.frequency.setTargetAtTime(48 + v * 2.1, t, .08);
    amb.humG.gain.setTargetAtTime(humAmt, t, .08);

    const skidAmt = (!air && skid && v > 7 ? Math.min(.035, v * .0014) : 0) * vol;
    amb.skidG.gain.setTargetAtTime(skidAmt, t, .05);

    const windAmt = Math.min(.034, Math.max(0, (v - 14) * .0011) * (air ? 1.55 : boost || flow ? 1.45 : .7)) * vol;
    amb.windF.frequency.setTargetAtTime(360 + v * 18 + (air ? 220 : 0), t, .1);
    amb.windG.gain.setTargetAtTime(windAmt, t, .08);

    // Adaptive procedural soundtrack (3 intensity layers + airborne filter sweep)
    if (musicOn) {
      amb.musG.gain.setTargetAtTime(.34 * vol, t, .12);
      const cut = air ? 540 : (flow || boost) ? 5200 : v > 23 ? 3400 : 2100;
      amb.musF.frequency.setTargetAtTime(cut, t, .1);
      const tempo = flow || boost ? .108 : v > 23 ? .115 : .125;
      stepT -= dt;
      if (stepT <= 0) {
        stepT = tempo;
        const i = stepIdx % 16; stepIdx++;
        // Layer 1: warm driving bass + light shaker
        if (BASS[i]) playMusNote(AC, BASS[i], tempo * 1.4, "triangle", .11);
        if (i % 4 === 2) playHat(AC, .016);
        // Layer 2: kick & percussive hats above ~82 km/h or drafting
        if (v > 22.5 || drafting || flow || boost) {
          if (i % 4 === 0) playKick(AC, .14);
          if (i % 2 === 1) playHat(AC, .022);
        }
        // Layer 3: shimmering arpeggio lead during Hyper-Flow or Turbo!
        if ((flow || boost) && LEAD[i]) {
          playMusNote(AC, LEAD[i], tempo * 1.1, "sawtooth", .036);
        }
      }
    } else {
      amb.musG.gain.setTargetAtTime(0, t, .06);
    }

    if (!pedal && !air && v > 9) {
      hubT -= dt;
      if (hubT <= 0) {
        hubT = Math.max(.045, .14 - v * .0028);
        tone(1750 + Math.random() * 250, .016, "square", .008, 1200);
      }
    }
    if (bridge && !air && v > 8) {
      bridgeT -= dt;
      if (bridgeT <= 0) {
        bridgeT = Math.max(.06, .18 - v * .0035);
        tone(210 + Math.random() * 45, .04, "triangle", .028, 130);
      }
    }
  } catch (e) {}
}
