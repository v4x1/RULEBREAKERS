/**
 * Tiny WebAudio sound engine: synthesised cartoon blips, no asset downloads.
 * Respects the settings volumes; created lazily after a user gesture.
 */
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
  | 'start';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private settings = { music: true, sfx: true, master: 0.7, musicVol: 0.35, sfxVol: 0.7 };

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
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.settings.musicVol;
    this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.settings.sfxVol;
    this.sfxGain.connect(this.master);
  }

  update(opts: {
    music: boolean;
    sfx: boolean;
    master: number;
    musicVol: number;
    sfxVol: number;
  }) {
    this.settings = opts;
    if (!this.ctx) return;
    this.master!.gain.value = opts.master;
    this.musicGain!.gain.value = opts.musicVol;
    this.sfxGain!.gain.value = opts.sfxVol;
    if (!opts.music) this.stopMusic();
  }

  resume() {
    this.ensure();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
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

  startMusic() {
    this.ensure();
    if (!this.settings.music || this.musicTimer !== null || !this.ctx) return;
    const notes = [196, 233, 262, 311, 349, 311, 262, 233];
    let step = 0;
    const tick = () => {
      if (!this.ctx || !this.musicGain) return;
      const freq = notes[step % notes.length];
      const t0 = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.7);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(t0);
      osc.stop(t0 + 1.8);
      if (step % 2 === 0) {
        const osc2 = this.ctx.createOscillator();
        const g2 = this.ctx.createGain();
        osc2.type = 'triangle';
        osc2.frequency.value = freq * 2;
        g2.gain.setValueAtTime(0.0001, t0);
        g2.gain.exponentialRampToValueAtTime(0.05, t0 + 0.3);
        g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2);
        osc2.connect(g2);
        g2.connect(this.musicGain);
        osc2.start(t0);
        osc2.stop(t0 + 1.3);
      }
      step++;
    };
    tick();
    this.musicTimer = window.setInterval(tick, 900);
  }

  stopMusic() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const audio = new AudioEngine();
