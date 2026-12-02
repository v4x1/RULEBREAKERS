/**
 * Sound engine.
 *
 * Every sound is an audio file built by `scripts/build-audio.py` (recorded card
 * handling, sampled-instrument stingers, shaped noise for whooshes and impacts)
 * and every sound goes through one place: `audio.play(name)`. The menu music is
 * a seamless loop that fades in and out.
 *
 * Browsers will not start audio before a gesture, so nothing plays until
 * `resume()` has been called from one; a track asked for before that starts the
 * moment audio is allowed. Where there is no Web Audio at all (tests, very old
 * browsers) every call is a no-op.
 */
const FILES = import.meta.glob('../assets/audio/*.mp3', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const urlOf = (file: string) => FILES[`../assets/audio/${file}.mp3`];

export type SfxName =
  // interface
  | 'click'
  | 'back'
  | 'toggle-on'
  | 'toggle-off'
  | 'select'
  | 'open'
  | 'close'
  | 'screen'
  | 'error'
  // lobby
  | 'join'
  | 'leave'
  | 'ready'
  | 'start'
  | 'shuffle'
  // cards
  | 'card'
  | 'deal'
  | 'draw'
  | 'draw2'
  | 'declined'
  | 'skip'
  | 'reverse'
  | 'swap'
  | 'steal'
  | 'turn'
  // rule breaking
  | 'curse'
  | 'reward'
  | 'chaos'
  | 'dark'
  | 'goblin'
  | 'blocked'
  | 'break'
  | 'destroyed'
  | 'tick'
  // results
  | 'place'
  | 'win'
  | 'lose';

export type MusicName = 'menu';

interface Voice {
  /** Loudness relative to the other sounds. */
  gain: number;
  /** Random pitch spread, so repeated sounds (cards) never sound machine-made. */
  detune?: number;
}

const VOICES: Record<SfxName, Voice> = {
  click: { gain: 0.8, detune: 0.03 },
  back: { gain: 0.75, detune: 0.03 },
  'toggle-on': { gain: 0.8 },
  'toggle-off': { gain: 0.8 },
  select: { gain: 0.8, detune: 0.02 },
  open: { gain: 0.9 },
  close: { gain: 0.9 },
  screen: { gain: 0.8 },
  error: { gain: 0.9 },
  join: { gain: 0.85 },
  leave: { gain: 0.8 },
  ready: { gain: 0.85 },
  start: { gain: 0.95 },
  shuffle: { gain: 0.95 },
  card: { gain: 1, detune: 0.05 },
  deal: { gain: 0.8, detune: 0.07 },
  draw: { gain: 1, detune: 0.03 },
  draw2: { gain: 1, detune: 0.02 },
  declined: { gain: 0.95 },
  skip: { gain: 0.95 },
  reverse: { gain: 0.95 },
  swap: { gain: 1 },
  steal: { gain: 0.95 },
  turn: { gain: 0.85 },
  curse: { gain: 0.95 },
  reward: { gain: 0.95 },
  chaos: { gain: 0.95 },
  dark: { gain: 1 },
  goblin: { gain: 0.9 },
  blocked: { gain: 0.95 },
  break: { gain: 1 },
  destroyed: { gain: 0.9 },
  tick: { gain: 0.7 },
  place: { gain: 1 },
  win: { gain: 1 },
  lose: { gain: 0.95 },
};

/** Every effect the game can play; each has a file in src/assets/audio. */
export const SFX_NAMES = Object.keys(VOICES) as SfxName[];

export interface AudioOptions {
  sfx: boolean;
  music: boolean;
  master: number;
  sfxVol: number;
  musicVol: number;
}

const MAX_VOICES = 10;
/** The same sound twice inside this window is one sound (a burst of events). */
const SAME_SOUND_GAP = 0.045;

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private lastPlayed = new Map<string, number>();
  private active = 0;
  private opts: AudioOptions = { sfx: true, music: true, master: 0.7, sfxVol: 0.8, musicVol: 0.5 };

  /** The track the app wants, whether or not audio is allowed yet. */
  private wanted: MusicName | null = null;
  private current: { name: MusicName; source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private visibilityBound = false;

  private ensure(): boolean {
    if (this.ctx) return true;
    if (typeof window === 'undefined') return false;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;
    try {
      this.ctx = new Ctor();
    } catch {
      return false;
    }
    const ctx = this.ctx;
    // A light compressor on the way out: a burst of sounds never clips.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);
    this.sfxGain = ctx.createGain();
    this.sfxGain.connect(this.master);
    this.musicGain = ctx.createGain();
    this.musicGain.connect(this.master);
    this.apply();
    if (!this.visibilityBound && typeof document !== 'undefined') {
      this.visibilityBound = true;
      // Nothing keeps playing in a background tab.
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) void this.ctx.suspend();
        else void this.ctx.resume();
      });
    }
    return true;
  }

  private apply() {
    if (!this.ctx || !this.master || !this.sfxGain || !this.musicGain) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.opts.master, t, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.opts.sfx ? this.opts.sfxVol : 0, t, 0.03);
    // The music sits well under the effects at the same slider position.
    this.musicGain.gain.setTargetAtTime(this.opts.music ? this.opts.musicVol * 0.9 : 0, t, 0.08);
  }

  update(opts: Partial<AudioOptions>) {
    this.opts = { ...this.opts, ...opts };
    this.apply();
    this.syncMusic();
  }

  /** Call from a user gesture. */
  resume() {
    if (!this.ensure()) return;
    const ctx = this.ctx!;
    if (ctx.state === 'suspended' && !(typeof document !== 'undefined' && document.hidden)) {
      void ctx.resume().then(() => this.syncMusic());
    }
    this.syncMusic();
  }

  private load(file: string): Promise<AudioBuffer | null> {
    const hit = this.buffers.get(file);
    if (hit) return Promise.resolve(hit);
    const pending = this.loading.get(file);
    if (pending) return pending;
    const url = urlOf(file);
    if (!url || !this.ctx) return Promise.resolve(null);
    const ctx = this.ctx;
    const job = fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((buf) => {
        this.buffers.set(file, buf);
        return buf;
      })
      .catch(() => null) // a missing sound must never break the game
      .finally(() => this.loading.delete(file));
    this.loading.set(file, job);
    return job;
  }

  /** Decode the effects now, so the first card played is not silent. */
  preload() {
    if (!this.ensure()) return;
    for (const name of Object.keys(VOICES)) void this.load(`sfx-${name}`);
  }

  play(name: SfxName) {
    if (!this.opts.sfx || !this.ensure()) return;
    const ctx = this.ctx!;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const last = this.lastPlayed.get(name) ?? -1;
    if (now - last < SAME_SOUND_GAP) return;
    const buf = this.buffers.get(`sfx-${name}`);
    if (!buf) {
      void this.load(`sfx-${name}`); // the first use after a cold start is skipped, not delayed
      return;
    }
    if (this.active >= MAX_VOICES) return;
    this.lastPlayed.set(name, now);
    const voice = VOICES[name];
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (voice.detune) src.playbackRate.value = 1 + (Math.random() * 2 - 1) * voice.detune;
    const g = ctx.createGain();
    g.gain.value = voice.gain;
    src.connect(g);
    g.connect(this.sfxGain!);
    this.active++;
    src.onended = () => {
      this.active--;
      g.disconnect();
    };
    src.start();
  }

  /** Ask for a track (or `null` for none). It fades in and out on its own. */
  music(name: MusicName | null) {
    this.wanted = name;
    this.syncMusic();
  }

  private syncMusic() {
    const ctx = this.ctx;
    const want = this.opts.music && this.opts.musicVol > 0 ? this.wanted : null;
    if (!ctx || ctx.state !== 'running') return;
    if (this.current?.name === want) return;
    if (this.current) this.fadeOut(this.current, 1.4);
    this.current = null;
    if (!want) return;
    const file = `music-${want}`;
    void this.load(file).then((buf) => {
      // The wish may have changed while the file was decoding.
      const still = this.opts.music && this.opts.musicVol > 0 ? this.wanted : null;
      if (!buf || still !== want || this.current || ctx.state !== 'running') return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, ctx.currentTime);
      g.gain.linearRampToValueAtTime(1, ctx.currentTime + 2.2);
      src.connect(g);
      g.connect(this.musicGain!);
      src.start();
      this.current = { name: want, source: src, gain: g };
    });
  }

  private fadeOut(track: { source: AudioBufferSourceNode; gain: GainNode }, seconds: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    track.gain.gain.cancelScheduledValues(t);
    track.gain.gain.setValueAtTime(track.gain.gain.value, t);
    track.gain.gain.linearRampToValueAtTime(0, t + seconds);
    track.source.stop(t + seconds + 0.05);
    track.source.onended = () => track.gain.disconnect();
  }
}

export const audio = new AudioEngine();
