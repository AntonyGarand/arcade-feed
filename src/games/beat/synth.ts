import { getProfile } from '../../core/store';
import { needsResume } from '../../kits/sound/sound';

/**
 * Beat's little band, synthesised with Web Audio (no files): a plucked lead for the notes you hit, a
 * bass on each bar, a kick and a hat on the beat. The shared `sfx` kit plays one-shot effects; a song
 * needs pitched notes, so they're built here on the same principles. Silent (a no-op) when sound is
 * off in Settings, in a hidden tab, before the browser lets audio start, and in tests (no AudioContext).
 */
let ac: AudioContext | null = null;
let out: GainNode | null = null;
let hiss: AudioBuffer | null = null;
const MASTER = 0.16;

function audio(): AudioContext | null {
  if (getProfile().sound === false || (typeof document !== 'undefined' && document.hidden)) return null;
  if (!ac) {
    const Ctor = globalThis.AudioContext as typeof AudioContext | undefined;
    if (!Ctor) return null;
    try {
      ac = new Ctor();
    } catch {
      return null;
    }
    out = ac.createGain();
    out.gain.value = MASTER;
    out.connect(ac.destination);
    const n = Math.floor(ac.sampleRate * 0.2);
    hiss = ac.createBuffer(1, n, ac.sampleRate);
    const data = hiss.getChannelData(0);
    // Fixed shift-register noise: the same hiss every time, no Math.random.
    let r = 0x5eed;
    for (let i = 0; i < n; i++) {
      r ^= r << 7;
      r ^= r >> 9;
      r ^= r << 8;
      r &= 0xffff;
      data[i] = r / 0x8000 - 1;
    }
  }
  if (needsResume(ac.state)) ac.resume().catch(() => {});
  return ac.state === 'running' ? ac : null;
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function envelope(a: AudioContext, peak: number, start: number, len: number): GainNode {
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, start + len);
  g.connect(out!);
  return g;
}

function tone(a: AudioContext, wave: OscillatorType, midi: number, peak: number, len: number, bend = 0) {
  const t = a.currentTime + 0.004;
  const o = a.createOscillator();
  o.type = wave;
  o.frequency.setValueAtTime(hz(midi), t);
  if (bend) o.frequency.exponentialRampToValueAtTime(hz(midi + bend), t + len);
  o.connect(envelope(a, peak, t, len));
  o.start(t);
  o.stop(t + len + 0.02);
}

/** The lead: a square pluck with a triangle an octave down, `len` seconds (longer for holds). */
export function lead(midi: number, len = 0.22, vol = 1) {
  const a = audio();
  if (!a) return;
  tone(a, 'square', midi, 0.32 * vol, len);
  tone(a, 'triangle', midi - 12, 0.5 * vol, len * 1.2);
}

/** A bass note for the bar. */
export function bass(midi: number, len: number) {
  const a = audio();
  if (a) tone(a, 'triangle', midi - 24, 0.75, len);
}

/** A kick (accented on the bar) or, with `hat`, a closed hi-hat tick. */
export function drum(hat: boolean, accent = false) {
  const a = audio();
  if (!a) return;
  if (!hat) {
    tone(a, 'sine', 50, accent ? 0.9 : 0.6, 0.16, -24);
    return;
  }
  const t = a.currentTime + 0.004;
  const src = a.createBufferSource();
  src.buffer = hiss;
  const f = a.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 6000;
  src.connect(f).connect(envelope(a, 0.22, t, 0.04));
  src.start(t);
  src.stop(t + 0.06);
}

/** A sour note for a miss. */
export function sour(midi: number) {
  const a = audio();
  if (a) tone(a, 'sawtooth', midi - 1, 0.16, 0.14, -2);
}
