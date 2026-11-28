// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';

/** Minimal WebAudio stub so the music scheduler can be inspected. */
function stubAudio() {
  const started: { type: string; freq: number }[] = [];
  const origin = Date.now();
  const ctx = {
    // Tracks fake-timer time so the scheduler can run across several beats.
    get currentTime() {
      return (Date.now() - origin) / 1000;
    },
    sampleRate: 44100,
    state: 'running',
    destination: {},
    resume: vi.fn(),
    createGain: () => ({
      gain: {
        value: 1,
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    }),
    createOscillator: () => {
      const osc = {
        type: 'sine',
        frequency: {
          value: 0,
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      started.push(osc as never);
      return osc;
    },
    createBiquadFilter: () => ({ type: 'highpass', frequency: { value: 0 }, connect: vi.fn() }),
    createBuffer: (_c: number, len: number) => ({
      getChannelData: () => new Float32Array(len),
    }),
    createBufferSource: () => ({ buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
  };
  vi.stubGlobal('AudioContext', vi.fn(() => ctx));
  return { ctx, started };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('audio engine', () => {
  it('starts an upbeat music loop with many notes per beat window', async () => {
    const { started } = stubAudio();
    vi.resetModules();
    const { audio } = await import('../src/lib/audio');
    vi.useFakeTimers();
    audio.resume();
    audio.update({ music: true, sfx: true, master: 0.7, musicVol: 0.35, sfxVol: 0.7 });
    audio.startMusic();
    vi.advanceTimersByTime(1000);
    audio.stopMusic();
    // The 124 BPM loop schedules bass, chord stabs and melody per bar,
    // so a single second produces well over the 2 notes the old drone had.
    expect(started.length).toBeGreaterThan(8);
  });

  it('schedules nothing while music is muted', async () => {
    const { started } = stubAudio();
    vi.resetModules();
    const { audio } = await import('../src/lib/audio');
    audio.update({ music: false, sfx: true, master: 0.7, musicVol: 0.35, sfxVol: 0.7 });
    audio.startMusic();
    expect(started.length).toBe(0);
  });
});
