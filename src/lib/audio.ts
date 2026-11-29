/**
 * Sound engine.
 *
 * Card sounds are the real recorded samples from /sfx; everything else is
 * synthesised so the bundle stays small. Volumes respect the settings page and
 * nothing plays before a user gesture.
 */
import cardFlip from '../../sfx/card-flip.mp3?url';
import cardSwap from '../../sfx/card-swap.mp3?url';
import cardDeclined from '../../sfx/card-declined.mp3?url';
import cardShuffle from '../../sfx/card-shuffle.mp3?url';

/** Recorded samples, keyed by the sound that should use them. */
const SAMPLES: Partial<Record<SfxName, string>> = {
  card: cardFlip,
  draw: cardShuffle,
  start: cardShuffle,
  swap: cardSwap,
  declined: cardDeclined,
  error: cardDeclined,
};
type SfxName =
  | 'click'
  | 'hover'
  | 'card'
  | 'draw'
  | 'curse'
  | 'reward'
  | 'chaos'
  | 'break'
  | 'win'
  | 'error'
  | 'start'
  | 'swap'
  | 'declined';

class AudioEngine {
  /** Decoded samples, so a card flip never waits on the network. */
  private buffers = new Map<SfxName, AudioBuffer>();
  private loading = new Set<SfxName>();
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private settings = { sfx: true, master: 0.7, sfxVol: 0.7 };

  private ensure() {
    if (this.ctx) return;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.settings.master;
    this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.settings.sfxVol;
    this.sfxGain.connect(this.master);
  }

  update(opts: { sfx: boolean; master: number; sfxVol: number }) {
    this.settings = opts;
    if (!this.ctx) return;
    this.master!.gain.value = opts.master;
    this.sfxGain!.gain.value = opts.sfxVol;
  }

  resume() {
    this.ensure();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
  }

  /** Load one sample into the context, once. Safe to call repeatedly. */
  private loadSample(name: SfxName) {
    const url = SAMPLES[name];
    if (!url || !this.ctx || this.buffers.has(name) || this.loading.has(name)) return;
    this.loading.add(name);
    void fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => this.ctx!.decodeAudioData(data))
      .then((buf) => this.buffers.set(name, buf))
      .catch(() => {
        /* a missing sample must never break the game */
      })
      .finally(() => this.loading.delete(name));
  }

  /** Warm the samples up so the first card played is not silent. */
  preload() {
    this.ensure();
    for (const name of Object.keys(SAMPLES) as SfxName[]) this.loadSample(name);
  }

  private playSample(name: SfxName): boolean {
    const buf = this.buffers.get(name);
    if (!buf || !this.ctx || !this.sfxGain) {
      // Not decoded yet: start loading and fall back to the synth this once.
      this.loadSample(name);
      return false;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.sfxGain);
    src.start();
    return true;
  }

  private blip(
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    slideTo?: number,
    delay = 0,
  ) {
    if (!this.ctx || !this.settings.sfx || !this.sfxGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  play(name: SfxName) {
    this.ensure();
    if (!this.settings.sfx) return;
    // A recorded sample wins when we have one; the synth covers the moment
    // before it finishes decoding, and any sound with no sample.
    if (this.playSample(name)) return;
    switch (name) {
      case 'click':
        this.blip(520, 0.09, 'triangle', 0.22, 720);
        break;
      case 'hover':
        this.blip(760, 0.05, 'sine', 0.07);
        break;
      case 'card':
        this.blip(320, 0.11, 'triangle', 0.2, 190);
        this.blip(880, 0.07, 'sine', 0.08, undefined, 0.04);
        break;
      case 'draw':
        this.blip(240, 0.14, 'sawtooth', 0.1, 430);
        break;
      case 'curse':
        this.blip(180, 0.32, 'sawtooth', 0.14, 110);
        this.blip(290, 0.28, 'sine', 0.1, 150, 0.03);
        break;
      case 'reward':
        this.blip(660, 0.1, 'sine', 0.16, 880);
        this.blip(990, 0.14, 'sine', 0.12, 1320, 0.08);
        break;
      case 'chaos':
        this.blip(140, 0.4, 'square', 0.12, 70);
        this.blip(420, 0.24, 'sawtooth', 0.1, 200, 0.06);
        break;
      case 'break':
        this.blip(90, 0.5, 'sawtooth', 0.18, 40);
        this.blip(300, 0.2, 'square', 0.1, 60, 0.08);
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) =>
          this.blip(f, 0.24, 'triangle', 0.16, undefined, i * 0.11),
        );
        break;
      case 'error':
        this.blip(200, 0.16, 'square', 0.12, 140);
        break;
      case 'start':
        [392, 523, 659].forEach((f, i) =>
          this.blip(f, 0.2, 'triangle', 0.15, undefined, i * 0.09),
        );
        break;
    }
  }
}

export const audio = new AudioEngine();
