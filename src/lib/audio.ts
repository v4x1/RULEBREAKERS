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

  /* ---------------- background music ---------------------------------
   * An upbeat cartoon loop: bouncy bass, chord stabs, a pentatonic
   * marimba-ish melody, kick + shaker. 124 BPM, 32 eighth-note steps.
   * Everything is synthesised, so there are no audio files to ship.
   */
  private noiseBuffer: AudioBuffer | null = null;
  private musicStep = 0;
  private nextNoteTime = 0;

  private noise(dur: number, gain: number, at: number, hp = 6000) {
    if (!this.ctx || !this.musicGain) return;
    if (!this.noiseBuffer) {
      const len = Math.floor(this.ctx.sampleRate * 0.4);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = hp;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    src.start(at);
    src.stop(at + dur + 0.02);
  }

  private tone(
    freq: number,
    at: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    glideTo?: number,
  ) {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, at + dur * 0.9);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(at);
    osc.stop(at + dur + 0.03);
  }

  private scheduleStep(step: number, at: number) {
    const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
    const bar = Math.floor((step % 32) / 8); // 0..3 → C, G, Am, F
    const inBar = step % 8;
    const roots = [48, 55, 57, 53]; // C3, G3, A3, F3
    const chords = [
      [60, 64, 67, 72], // C
      [59, 62, 67, 71], // G
      [57, 60, 64, 69], // Am
      [57, 60, 65, 69], // F
    ];
    const melodies = [
      [76, null, 79, 81, null, 79, 76, 74],
      [74, null, 79, 83, null, 81, 79, 74],
      [72, null, 76, 81, null, 79, 76, 72],
      [72, null, 77, 81, null, 84, 81, 77],
    ];

    const root = midi(roots[bar]);

    // kick on the downbeat and the "and" of 2
    if (inBar === 0 || inBar === 4) this.tone(120, at, 0.2, 'sine', 0.3, 46);
    // shaker on every eighth, brighter on off-beats
    this.noise(inBar % 2 ? 0.06 : 0.035, inBar % 2 ? 0.05 : 0.03, at, 7000);
    // bouncy bass: root-root-fifth-root pattern
    const bassSteps = [0, 2, 3, 5, 6];
    if (bassSteps.includes(inBar)) {
      const up = inBar === 5 ? 1.5 : 1;
      this.tone(root * up, at, 0.16, 'triangle', 0.24);
      this.tone(root * 2 * up, at, 0.1, 'square', 0.05);
    }
    // chord stabs on the up-beats
    if (inBar === 3 || inBar === 7) {
      for (const n of chords[bar].slice(1)) {
        this.tone(midi(n), at, 0.13, 'sawtooth', 0.045);
      }
    }
    // melody pluck
    const note = melodies[bar][inBar];
    if (note !== null) {
      this.tone(midi(note), at, 0.22, 'triangle', 0.13);
      this.tone(midi(note + 12), at, 0.12, 'sine', 0.05);
    }
  }

  startMusic() {
    this.ensure();
    if (!this.settings.music || this.musicTimer !== null || !this.ctx) return;
    const stepDur = 60 / 124 / 2; // eighth notes at 124 BPM
    this.musicStep = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.08;
    const lookahead = () => {
      if (!this.ctx || !this.musicGain) return;
      // Chrome throttles timers in hidden tabs; never schedule huge bursts.
      if (this.nextNoteTime < this.ctx.currentTime) this.nextNoteTime = this.ctx.currentTime + 0.05;
      while (this.nextNoteTime < this.ctx.currentTime + 0.35) {
        this.scheduleStep(this.musicStep, this.nextNoteTime);
        this.musicStep = (this.musicStep + 1) % 32;
        this.nextNoteTime += stepDur;
      }
    };
    lookahead();
    this.musicTimer = window.setInterval(lookahead, 90);
  }

  stopMusic() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const audio = new AudioEngine();
