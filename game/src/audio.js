// Verdigris Court — synthesized sound. No audio files: every cue is a few
// oscillators shaped by hand, so the game stays a handful of static files
// and makes zero network requests. Browsers require a user gesture before
// audio, so the context is created lazily on the first click or keypress.

let ctx = null;
let muted = false;

export function setMuted(value) {
  muted = value;
}
export function isMuted() {
  return muted;
}

function ensureContext() {
  if (muted) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

// One shaped tone: frequency glide, gain envelope, optional detuned partner.
function tone({ freq = 440, end = null, type = "sine", dur = 0.18, gain = 0.12, delay = 0, detune = 0 }) {
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (end) osc.frequency.exponentialRampToValueAtTime(Math.max(30, end), t0 + dur);
  if (detune) osc.detune.value = detune;
  amp.gain.setValueAtTime(0, t0);
  amp.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

// Filtered noise burst for impacts and shattering shields.
function noise({ dur = 0.15, gain = 0.1, delay = 0, freq = 1200 }) {
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  filter.Q.value = 0.8;
  const amp = ac.createGain();
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

const CUES = {
  draw: () => noise({ dur: 0.09, gain: 0.05, freq: 2600 }),
  select: () => tone({ freq: 660, end: 880, type: "triangle", dur: 0.09, gain: 0.06 }),
  summon: () => {
    tone({ freq: 196, end: 392, type: "triangle", dur: 0.22, gain: 0.12 });
    tone({ freq: 294, end: 588, type: "sine", dur: 0.22, gain: 0.07, delay: 0.03 });
    noise({ dur: 0.12, gain: 0.04, freq: 900 });
  },
  spell: () => {
    tone({ freq: 880, end: 220, type: "sawtooth", dur: 0.28, gain: 0.045 });
    tone({ freq: 1320, end: 440, type: "sine", dur: 0.24, gain: 0.06, delay: 0.02 });
  },
  attack: () => {
    noise({ dur: 0.14, gain: 0.13, freq: 700 });
    tone({ freq: 160, end: 70, type: "square", dur: 0.16, gain: 0.07 });
  },
  hurt: () => tone({ freq: 320, end: 180, type: "triangle", dur: 0.14, gain: 0.09 }),
  heroHurt: () => {
    tone({ freq: 110, end: 55, type: "sine", dur: 0.32, gain: 0.18 });
    noise({ dur: 0.2, gain: 0.1, freq: 420 });
  },
  heal: () => {
    tone({ freq: 523, type: "sine", dur: 0.2, gain: 0.07 });
    tone({ freq: 659, type: "sine", dur: 0.22, gain: 0.07, delay: 0.08 });
    tone({ freq: 784, type: "sine", dur: 0.3, gain: 0.07, delay: 0.16 });
  },
  shieldBreak: () => {
    noise({ dur: 0.22, gain: 0.12, freq: 3400 });
    tone({ freq: 1560, end: 780, type: "triangle", dur: 0.2, gain: 0.06 });
  },
  freeze: () => tone({ freq: 1180, end: 1560, type: "sine", dur: 0.3, gain: 0.06 }),
  death: () => {
    tone({ freq: 392, end: 98, type: "triangle", dur: 0.4, gain: 0.1 });
    noise({ dur: 0.25, gain: 0.06, freq: 500, delay: 0.02 });
  },
  turn: () => tone({ freq: 440, end: 554, type: "triangle", dur: 0.14, gain: 0.06 }),
  invalid: () => tone({ freq: 180, end: 140, type: "square", dur: 0.12, gain: 0.05 }),
  victory: () => {
    [523, 659, 784, 1046].forEach((f, i) =>
      tone({ freq: f, type: "triangle", dur: 0.42, gain: 0.1, delay: i * 0.13 }));
    tone({ freq: 1318, type: "sine", dur: 0.7, gain: 0.08, delay: 0.55 });
  },
  defeat: () => {
    [392, 330, 262, 196].forEach((f, i) =>
      tone({ freq: f, type: "triangle", dur: 0.45, gain: 0.1, delay: i * 0.16 }));
  },
};

export function playCue(name) {
  const cue = CUES[name];
  if (cue) {
    try { cue(); } catch { /* audio is decoration; never break the game */ }
  }
}
