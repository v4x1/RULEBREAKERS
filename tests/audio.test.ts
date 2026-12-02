// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';

/** Minimal Web Audio stub that records what gets started. */
function stubAudio() {
  const sources: { loop: boolean; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];
  const node = () => ({
    gain: {
      value: 1,
      setValueAtTime: vi.fn(),
      setTargetAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
    },
    connect: vi.fn(),
    disconnect: vi.fn(),
  });
  const ctx = {
    currentTime: 10,
    state: 'running',
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    suspend: vi.fn(() => Promise.resolve()),
    createGain: node,
    createDynamicsCompressor: () => ({
      threshold: {}, knee: {}, ratio: {}, attack: {}, release: {}, connect: vi.fn(),
    }),
    createBufferSource: () => {
      const src = {
        buffer: null as unknown,
        loop: false,
        playbackRate: { value: 1 },
        onended: null as unknown,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      sources.push(src);
      return src;
    },
    decodeAudioData: vi.fn(() => Promise.resolve({ duration: 1 })),
  };
  vi.stubGlobal('AudioContext', vi.fn(() => ctx));
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })));
  return { ctx, sources };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('audio engine', () => {
  it('plays a sound effect once it has been decoded', async () => {
    const { sources } = stubAudio();
    vi.resetModules();
    const { audio } = await import('../src/lib/audio');
    audio.update({ sfx: true });
    audio.resume();
    audio.preload();
    await settle();
    audio.play('click');
    expect(sources.length).toBe(1);
    expect(sources[0].start).toHaveBeenCalled();
    expect(sources[0].loop).toBe(false);
  });

  it('plays a burst of the same sound only once', async () => {
    const { sources } = stubAudio();
    vi.resetModules();
    const { audio } = await import('../src/lib/audio');
    audio.resume();
    audio.preload();
    await settle();
    audio.play('card');
    audio.play('card');
    audio.play('card');
    expect(sources.length).toBe(1);
  });

  it('stays silent when sound effects are off', async () => {
    const { sources } = stubAudio();
    vi.resetModules();
    const { audio } = await import('../src/lib/audio');
    audio.update({ sfx: false });
    audio.resume();
    audio.preload();
    await settle();
    audio.play('click');
    expect(sources.length).toBe(0);
  });

  it('loops the menu music, and only when the music is on', async () => {
    const { sources } = stubAudio();
    vi.resetModules();
    const { audio } = await import('../src/lib/audio');
    audio.update({ music: false });
    audio.resume();
    audio.music('menu');
    await settle();
    expect(sources.length).toBe(0);
    audio.update({ music: true });
    await settle();
    expect(sources.length).toBe(1);
    expect(sources[0].loop).toBe(true);
    // leaving the menu fades it out rather than cutting it
    audio.music(null);
    expect(sources[0].stop).toHaveBeenCalled();
  });

  it('does nothing, and does not throw, where there is no Web Audio', async () => {
    vi.resetModules();
    const { audio } = await import('../src/lib/audio');
    expect(() => {
      audio.resume();
      audio.preload();
      audio.play('click');
      audio.music('menu');
    }).not.toThrow();
  });
});
