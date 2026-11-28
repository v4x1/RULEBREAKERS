// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';

/** Minimal WebAudio stub: records the oscillators a sound effect creates. */
function stubAudio() {
  const started: { type: string; freq: number }[] = [];
  const ctx = {
    currentTime: 0,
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
        frequency: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      started.push(osc as never);
      return osc;
    },
  };
  vi.stubGlobal('AudioContext', vi.fn(() => ctx));
  return { ctx, started };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('audio engine', () => {
  it('plays a sound effect on demand', async () => {
    const { started } = stubAudio();
    vi.resetModules();
    const { audio } = await import('../src/lib/audio');
    audio.update({ sfx: true, master: 0.7, sfxVol: 0.7 });
    audio.play('click');
    expect(started.length).toBeGreaterThan(0);
  });

  it('stays silent when sound effects are off', async () => {
    const { started } = stubAudio();
    vi.resetModules();
    const { audio } = await import('../src/lib/audio');
    audio.update({ sfx: false, master: 0.7, sfxVol: 0.7 });
    audio.play('click');
    expect(started.length).toBe(0);
  });

  it('has no background music entry points left', async () => {
    vi.resetModules();
    const mod = await import('../src/lib/audio');
    expect('startMusic' in mod.audio).toBe(false);
    expect('stopMusic' in mod.audio).toBe(false);
  });
});
