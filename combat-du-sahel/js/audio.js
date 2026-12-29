// Sons 100 % synthétisés en WebAudio : aucun fichier audio à charger.
// Tambours (djembé/dundun approximés), impacts, garde, spécial, K.O.
let ctx = null, master = null, musicTimer = null, beat = 0;
export const audioSettings = { sound: true, music: true };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
}
function env(gain, t, a, peak, d) {
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(peak, t + a);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone(freq, freqEnd, dur, type = 'sine', peak = 0.4, when = 0) {
  if (!ctx || !audioSettings.sound) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
  env(g, t, 0.005, peak, dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, filterFreq, peak = 0.35, when = 0, type = 'lowpass') {
  if (!ctx || !audioSettings.sound) return;
  const t = ctx.currentTime + when;
  const len = Math.max(1, ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq;
  const g = ctx.createGain(); env(g, t, 0.003, peak, dur);
  src.connect(f); f.connect(g); g.connect(master); src.start(t);
}
export const sfx = {
  ui()    { tone(660, 880, 0.09, 'triangle', 0.18); },
  select(){ tone(523, 523, 0.1, 'triangle', 0.22); tone(784, 784, 0.16, 'triangle', 0.22, 0.09); },
  whoosh(){ noise(0.14, 2400, 0.16, 0, 'bandpass'); },
  punch() { noise(0.12, 700, 0.5); tone(150, 55, 0.14, 'sine', 0.55); },
  kick()  { noise(0.16, 500, 0.55); tone(110, 42, 0.2, 'sine', 0.65); },
  block() { tone(320, 210, 0.1, 'square', 0.14); noise(0.07, 3200, 0.18, 0, 'highpass'); },
  jump()  { tone(300, 620, 0.16, 'sine', 0.14); },
  hurt()  { tone(220, 130, 0.14, 'sawtooth', 0.16); },
  special(){ tone(180, 920, 0.45, 'sawtooth', 0.2); noise(0.5, 1600, 0.28, 0.05, 'bandpass');
             tone(90, 45, 0.55, 'sine', 0.6, 0.18); },
  ko()    { tone(420, 60, 0.9, 'sawtooth', 0.3); noise(0.7, 420, 0.5, 0.05); tone(65, 32, 1, 'sine', 0.7, 0.1); },
  round() { [392, 523, 659].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.26, i * 0.14)); },
  fight() { tone(196, 196, 0.3, 'square', 0.2); tone(392, 392, 0.42, 'square', 0.22, 0.16); },
};
// Boucle de tambours : motif simple djembé (grave) + claquement (aigu).
const PATTERN = [1, 0, 2, 0, 1, 1, 0, 2, 1, 0, 2, 1, 0, 2, 0, 0];
export function startMusic() {
  if (!ctx || musicTimer || !audioSettings.music) return;
  const step = () => {
    if (!audioSettings.music) return;
    const v = PATTERN[beat % PATTERN.length]; beat++;
    if (v === 1) { tone(120, 58, 0.22, 'sine', 0.5); noise(0.06, 500, 0.18); }
    if (v === 2) { tone(340, 240, 0.1, 'triangle', 0.2); noise(0.05, 2600, 0.14, 0, 'bandpass'); }
  };
  step();
  musicTimer = setInterval(step, 215);
}
export function stopMusic() {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
}
