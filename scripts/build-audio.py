#!/usr/bin/env python3
"""
Builds every sound in the game into src/assets/audio/*.mp3.

  python3 scripts/build-audio.py

Where the sounds come from
  - Card handling (play, draw, deal, swap, shuffle, declined) is cut from the
    recordings in /sfx.
  - Stingers (turn, reward, curse, win, ...) are played by the General MIDI
    sound font FluidR3_GM (MIT licensed, package `fluid-soundfont-gm`) through
    FluidSynth, so they are real instrument samples.
  - UI ticks, whooshes, impacts and the glass break are shaped from noise and
    sine waves in numpy.
  - The menu music is an original 16-bar loop written in this file and played
    by the same sound font. It is rendered so that the tail of the last bar is
    folded onto the start, which makes it loop without a seam.

Needs: numpy, scipy, pyfluidsynth, fluidsynth + fluid-soundfont-gm, ffmpeg.
"""
import sys
import os
import subprocess
import tempfile
import wave

import fluidsynth
import numpy as np
from scipy import signal

SR = 44100
SF2 = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'audio')
SFX_IN = os.path.join(os.path.dirname(__file__), '..', 'sfx')
rng = np.random.default_rng(7)


# --------------------------------------------------------------------- io
def decode(path):
    """mp3 -> mono float32 at SR."""
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'],
        capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def encode(name, x, stereo=False, bitrate='112k'):
    x = np.asarray(x, dtype=np.float32)
    if x.ndim == 1 and stereo:
        x = np.stack([x, x], axis=1)
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
        tmp = f.name
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(pcm.shape[1] if pcm.ndim == 2 else 1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    os.makedirs(OUT, exist_ok=True)
    dest = os.path.join(OUT, name + '.mp3')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', tmp, '-codec:a', 'libmp3lame',
                    '-b:a', bitrate, '-write_xing', '1', dest], check=True)
    os.unlink(tmp)
    return os.path.getsize(dest)


# -------------------------------------------------------------------- dsp
def tt(d):
    return np.arange(int(d * SR)) / SR


def fade(x, a=0.003, b=0.01):
    x = x.copy()
    na, nb = int(a * SR), int(b * SR)
    if na:
        x[:na] *= np.linspace(0, 1, na)
    if nb:
        x[-nb:] *= np.linspace(1, 0, nb)
    return x


def peak(x, db=-3.0):
    m = np.max(np.abs(x)) or 1.0
    return x * (10 ** (db / 20) / m)


def mix(*parts, length=None):
    """parts are (signal, start_seconds, gain)."""
    n = length or max(int(s * SR) + len(x) for x, s, _ in parts)
    out = np.zeros(int(n))
    for x, s, g in parts:
        i = int(s * SR)
        seg = x[: max(0, len(out) - i)]
        out[i:i + len(seg)] += seg * g
    return out


def lp(x, hz, order=2):
    return signal.sosfilt(signal.butter(order, hz, 'low', fs=SR, output='sos'), x)


def hp(x, hz, order=2):
    return signal.sosfilt(signal.butter(order, hz, 'high', fs=SR, output='sos'), x)


def bp(x, lo, hi, order=2):
    return signal.sosfilt(signal.butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)


def sweep_noise(d, f0, f1, q_ratio=2.2, shape=None):
    """Band-limited noise whose centre moves from f0 to f1 (a whoosh)."""
    n = int(d * SR)
    noise = rng.standard_normal(n)
    out = np.zeros(n)
    block = 512
    zi = None
    for i in range(0, n, block):
        k = i / n
        f = f0 * (f1 / f0) ** k
        sos = signal.butter(2, [max(30, f / q_ratio), min(SR / 2 - 100, f * q_ratio)], 'band', fs=SR, output='sos')
        if zi is None:
            zi = np.zeros((sos.shape[0], 2))
        seg, zi = signal.sosfilt(sos, noise[i:i + block], zi=zi)
        out[i:i + block] = seg
    env = np.sin(np.pi * np.linspace(0, 1, n)) ** (shape or 1.6)
    return out * env


def reverb(x, tail=0.9, wet=0.25, damp=5000):
    n = int(tail * SR)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / SR / (tail / 4.5))
    ir = lp(ir, damp)
    ir[: int(0.004 * SR)] *= np.linspace(0, 1, int(0.004 * SR))
    wetsig = np.zeros(len(x) + n)
    conv = signal.fftconvolve(x, ir)
    wetsig[: len(conv)] = conv[: len(wetsig)]
    wetsig *= np.max(np.abs(x)) / (np.max(np.abs(wetsig)) or 1)
    out = np.zeros(len(x) + n)
    out[: len(x)] += x * (1 - wet * 0.5)
    out += wetsig * wet
    return out


def tone(f, d, tau, harm=(1.0,), a=0.002):
    t = tt(d)
    y = sum(h * np.sin(2 * np.pi * f * (i + 1) * t) for i, h in enumerate(harm))
    e = np.exp(-t / tau)
    e[: int(a * SR)] *= np.linspace(0, 1, int(a * SR))
    return y * e


def bell(f, d, tau=0.35, ratio=3.5, index=2.2, itau=0.12):
    t = tt(d)
    mod = index * np.exp(-t / itau) * np.sin(2 * np.pi * f * ratio * t)
    y = np.sin(2 * np.pi * f * t + mod)
    e = np.exp(-t / tau)
    e[: int(0.002 * SR)] *= np.linspace(0, 1, int(0.002 * SR))
    return y * e


def thump(f0, f1, d, tau):
    t = tt(d)
    f = f1 + (f0 - f1) * np.exp(-t / 0.035)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t / tau)


def click_noise(d, lo, hi, tau):
    t = tt(d)
    return bp(rng.standard_normal(len(t)), lo, hi) * np.exp(-t / tau)


# ----------------------------------------------------------- fluidsynth
class Studio:
    """Plays timed notes through the sound font and returns stereo audio."""

    def __init__(self, programs, drums=False):
        self.fs = fluidsynth.Synth(gain=0.9, samplerate=float(SR))
        self.sf = self.fs.sfload(SF2)
        for ch, prog in programs.items():
            self.fs.program_select(ch, self.sf, 0, prog)
        if drums:
            self.fs.program_select(9, self.sf, 128, 0)
        self.events = []

    def note(self, t, dur, ch, key, vel):
        self.events.append((t, 1, ch, key, vel))
        self.events.append((t + dur, 0, ch, key, 0))

    def cc(self, t, ch, num, val):
        self.events.append((t, 2, ch, num, val))

    def render(self, length, reverb_level=0.3, room=0.6):
        self.fs.set_reverb(room, 0.4, 0.9, reverb_level)
        self.fs.set_chorus(2, 0.4, 3.0, 4.0, 0)
        total = int(length * SR)
        out = np.zeros((total, 2), dtype=np.float32)
        pos = 0
        for t, kind, ch, a, b in sorted(self.events, key=lambda e: (e[0], e[1])):
            at = min(int(t * SR), total)
            if at > pos:
                blk = self.fs.get_samples(at - pos).reshape(-1, 2)
                out[pos:at] = blk / 32768.0
                pos = at
            if kind == 1:
                self.fs.noteon(ch, a, b)
            elif kind == 0:
                self.fs.noteoff(ch, a)
            else:
                self.fs.cc(ch, a, b)
        if pos < total:
            out[pos:] = self.fs.get_samples(total - pos).reshape(-1, 2) / 32768.0
        self.fs.delete()
        return out


def mono(stereo):
    return stereo.mean(axis=1)


# ------------------------------------------------------- recorded cards
def cut(x, a, b):
    return x[int(a * SR): int(b * SR)]


def card_sounds(out):
    flip = decode(os.path.join(SFX_IN, 'card-flip.mp3'))
    swap = decode(os.path.join(SFX_IN, 'card-swap.mp3'))
    shuffle = decode(os.path.join(SFX_IN, 'card-shuffle.mp3'))
    declined = decode(os.path.join(SFX_IN, 'card-declined.mp3'))

    out['card'] = peak(fade(cut(flip, 0.12, 0.70), 0.004, 0.06), -2.5)
    out['deal'] = peak(fade(cut(swap, 0.12, 0.31), 0.002, 0.03), -5)
    out['draw'] = peak(fade(cut(shuffle, 0.10, 0.80), 0.004, 0.12), -3)
    out['shuffle'] = peak(fade(cut(shuffle, 0.08, 1.60), 0.004, 0.2), -3)
    out['declined'] = peak(fade(cut(declined, 0.50, 1.02), 0.004, 0.06), -3)
    swap_snap = peak(fade(cut(swap, 0.12, 0.31), 0.002, 0.03), -3)
    shimmer = sum(bell(f, 0.9, 0.4, 2.0, 1.2) for f in (1568, 2093, 2637)) * 0.12
    out['swap'] = peak(mix((swap_snap, 0, 1.0), (swap_snap, 0.15, 0.8), (shimmer, 0.05, 1.0)), -3.5)
    return out


# --------------------------------------------------------------- ui sfx
def ui_sounds(out):
    # tiny wooden tick, pitched by use
    def tick(f, g=1.0):
        return fade(mix((click_noise(0.05, 1800, 5200, 0.006), 0, 0.9),
                        (thump(f * 1.4, f, 0.09, 0.022), 0, 0.8 * g)), 0.0005, 0.01)
    out['click'] = peak(tick(330), -9)
    out['back'] = peak(tick(240), -10)
    out['toggle-on'] = peak(mix((tick(360), 0, 1), (tick(520), 0.05, 0.8)), -9)
    out['toggle-off'] = peak(mix((tick(500), 0, 1), (tick(320), 0.05, 0.8)), -10)
    out['select'] = peak(fade(mix((bell(1175, 0.35, 0.09, 2.0, 1.2), 0, 1),
                                   (bell(1760, 0.3, 0.06, 2.0, 0.8), 0.03, 0.55)), 0.001, 0.08), -9)
    out['open'] = peak(fade(sweep_noise(0.26, 500, 2600, 2.0, 1.3), 0.01, 0.08), -17)
    out['close'] = peak(fade(sweep_noise(0.22, 2400, 500, 2.0, 1.3), 0.01, 0.07), -19)
    out['screen'] = peak(fade(lp(sweep_noise(0.7, 260, 1100, 2.0, 1.1), 2200), 0.05, 0.25), -21)
    # error: two dull knocks, a half step apart
    out['error'] = peak(fade(mix((thump(150, 96, 0.22, 0.06), 0, 1),
                                  (thump(142, 90, 0.26, 0.07), 0.13, 0.9),
                                  (click_noise(0.04, 500, 1800, 0.01), 0, 0.5)), 0.001, 0.05), -7)
    return out


# --------------------------------------------------------------- stingers
def note_seq(programs, notes, length, wet=0.3, room=0.6, drums=False):
    s = Studio(programs, drums)
    for n in notes:
        s.note(*n)
    return mono(s.render(length, wet, room))


def stingers(out):
    # lobby: a player comes in (rising pair), leaves (falling), gets ready (one clear note)
    out['join'] = peak(note_seq({0: 12}, [(0, .3, 0, 72, 96), (0.11, .5, 0, 79, 100)], 1.2, .28), -7)
    out['leave'] = peak(note_seq({0: 12}, [(0, .3, 0, 76, 90), (0.12, .5, 0, 67, 90)], 1.2, .28), -9)
    out['ready'] = peak(note_seq({0: 9}, [(0, .8, 0, 84, 100), (0.0, .8, 0, 91, 60)], 1.6, .35), -9)
    # your turn: soft two-note vibraphone call
    out['turn'] = peak(note_seq({0: 11}, [(0, .5, 0, 79, 88), (0.13, .9, 0, 86, 96)], 1.7, .32), -9)
    # match start: timpani roll into a bright chord
    s = Studio({0: 47, 1: 48, 2: 61, 3: 9})
    for i in range(10):
        s.note(i * 0.055, 0.2, 0, 43, 40 + i * 5)
    s.note(0.62, 1.4, 0, 43, 115)
    for k in (55, 62, 67, 71):
        s.note(0.62, 1.5, 1, k, 70)
    for k in (62, 67, 71, 74):
        s.note(0.62, 1.3, 2, k, 78)
    s.note(0.62, 1.2, 3, 86, 90)
    out['start'] = peak(mono(s.render(2.8, .35, .7)), -5)
    # reward: celesta/glockenspiel run with a harp underneath
    s = Studio({0: 8, 1: 9, 2: 46})
    for i, k in enumerate((72, 76, 79, 84, 88)):
        s.note(i * 0.075, 0.9, 0, k, 96)
        s.note(i * 0.075 + 0.02, 0.8, 1, k + 12, 70)
    for i, k in enumerate((60, 67, 72)):
        s.note(i * 0.1, 1.2, 2, k, 80)
    out['reward'] = peak(mono(s.render(2.4, .4, .75)), -5)
    # curse: low strings and bassoon, a minor second in the celesta, a timpani hit
    s = Studio({0: 44, 1: 70, 2: 8, 3: 47})
    for k in (36, 43, 48, 51):
        s.note(0, 1.8, 0, k, 78)
    s.note(0, 1.4, 1, 39, 90)
    s.note(0.05, 1.5, 2, 75, 80)
    s.note(0.05, 1.5, 2, 76, 60)
    s.note(0, 1.2, 3, 36, 120)
    out['curse'] = peak(mono(s.render(2.6, .45, .85)), -5)
    # chaos: pitched percussion tumbling downwards, a whoosh and a hit
    s = Studio({0: 12, 1: 47})
    ks = [96, 88, 91, 83, 86, 79, 81, 72, 74, 67]
    for i, k in enumerate(ks):
        s.note(i * 0.06, 0.25, 0, k, 70 + (i % 3) * 12)
    s.note(0.66, 1.0, 1, 38, 118)
    chaos = mono(s.render(1.9, .35, .8))
    chaos = mix((chaos, 0, 1), (sweep_noise(0.7, 400, 4500, 1.8, 1.0), 0, 0.12))
    out['chaos'] = peak(chaos, -5)
    # darkness: the lights go out: sub drop and a held low note
    drop = thump(110, 32, 1.9, 0.55) * 0.9
    held = lp(tone(46, 2.6, 1.1, (1.0, 0.5, 0.3)), 260) * 0.6
    air = lp(sweep_noise(1.6, 900, 120, 1.8, 1.0), 900) * 0.25
    out['dark'] = peak(fade(reverb(mix((drop, 0, 1), (held, 0, 1), (air, 0, 1)), 1.2, .3), 0.003, 0.4), -5)
    # goblin: bouncing marimba wobble, slightly out of tune on purpose
    s = Studio({0: 12, 1: 117})
    for i, k in enumerate((71, 75, 70, 74, 69, 73, 67)):
        s.note(i * 0.085, 0.2, 0, k, 100)
    s.note(0.6, 0.5, 1, 45, 90)
    out['goblin'] = peak(mono(s.render(1.6, .25, .6)), -6)
    # blocked: a shield taking a hit
    ping = sum(bell(f, 1.1, 0.28, 1.4, 1.0) * g for f, g in ((620, 1), (1490, .55), (2310, .35), (3140, .2)))
    clank = click_noise(0.06, 1500, 7000, 0.012)
    out['blocked'] = peak(fade(reverb(mix((ping, 0, .8), (clank, 0, 1), (thump(190, 100, .2, .05), 0, .7)), .5, .2), 0.001, 0.1), -6)
    # broken: glass breaking, then the pieces settling
    parts = [(click_noise(0.09, 2500, 9000, 0.02), 0, 1.0), (thump(160, 70, .35, .09), 0, .9)]
    for i in range(34):
        st = 0.02 + rng.random() ** 1.7 * 0.65
        f = 2400 + rng.random() * 4800
        parts.append((bell(f, 0.16, 0.04, 1.6, 0.8) * (0.25 + rng.random() * 0.4), st, 1.0))
    out['break'] = peak(fade(reverb(mix(*parts), .5, .2), 0.001, 0.1), -4)
    # a rule going away: crumbling downwards
    parts = [(thump(120, 55, .5, .15), 0, .9), (sweep_noise(.5, 3000, 300, 1.6, 1.0), 0, .4)]
    for i in range(10):
        parts.append((click_noise(0.05, 400, 3200, 0.012), 0.05 + i * 0.045, 0.35))
    out['destroyed'] = peak(fade(mix(*parts), 0.002, 0.08), -7)
    # a curse ticking down: a muffled heartbeat
    out['tick'] = peak(fade(mix((thump(95, 52, .22, .06), 0, 1), (thump(85, 48, .2, .06), 0.13, .6)), 0.002, 0.06), -10)
    # card actions
    out['skip'] = peak(fade(mix((sweep_noise(0.28, 700, 5200, 1.7, 1.0), 0, .7),
                                 (thump(240, 120, .16, .04), 0.2, .9),
                                 (click_noise(0.03, 1500, 6000, 0.006), 0.2, .5)), 0.002, 0.06), -7)
    out['reverse'] = peak(fade(mix((sweep_noise(0.34, 500, 3600, 1.8, 1.0), 0, .8),
                                    (sweep_noise(0.34, 3600, 500, 1.8, 1.0), 0.3, .8),
                                    (bell(660, .5, .12, 2, 1), 0.28, .25)), 0.004, 0.1), -7)
    out['draw2'] = None  # built from recordings below
    out['steal'] = peak(fade(mix((sweep_noise(0.2, 1200, 3600, 1.8, 1.0), 0, .7),
                                  (bell(784, .25, .07, 2, 1.2), 0.17, .8),
                                  (bell(1175, .35, .1, 2, 1.2), 0.25, .7)), 0.002, 0.08), -7)
    # victory place: a short brass fanfare
    s = Studio({0: 56, 1: 61, 2: 47, 3: 9})
    for i, (k, d) in enumerate(((60, .16), (60, .16), (64, .16), (67, .75))):
        t0 = (0, 0.18, 0.36, 0.54)[i]
        s.note(t0, d, 0, k + 12, 105)
        s.note(t0, d, 1, k, 80)
    s.note(0.54, 1.0, 2, 36, 110)
    s.note(0.54, 1.2, 3, 91, 80)
    out['place'] = peak(mono(s.render(2.4, .35, .75)), -5)
    # match won: fuller fanfare, timpani, glockenspiel sparkle
    s = Studio({0: 56, 1: 61, 2: 47, 3: 9, 4: 48})
    seq = [(0, .22, 60), (.24, .22, 64), (.48, .22, 67), (.72, .3, 72), (1.08, .2, 67), (1.32, 1.4, 76)]
    for t0, d, k in seq:
        s.note(t0, d, 0, k + 12, 108)
        s.note(t0, d, 1, k, 84)
    for k in (48, 55, 60, 64):
        s.note(1.32, 1.8, 4, k, 80)
    s.note(0, .3, 2, 36, 100)
    s.note(.72, .3, 2, 43, 100)
    s.note(1.32, 1.4, 2, 36, 125)
    for i, k in enumerate((88, 91, 95, 100)):
        s.note(1.4 + i * 0.07, 1.0, 3, k, 85)
    out['win'] = peak(mono(s.render(3.8, .4, .8)), -4)
    # match lost: a bassoon and cello sighing downwards, no harshness
    s = Studio({0: 70, 1: 42, 2: 8})
    for t0, k, d in ((0, 64, .5), (.45, 62, .5), (.9, 60, 1.4)):
        s.note(t0, d, 0, k, 82)
        s.note(t0, d, 1, k - 12, 70)
    s.note(.9, 1.4, 2, 72, 50)
    out['lose'] = peak(mono(s.render(3.0, .4, .8)), -7)
    return out


def double_flick(out):
    card = out['card']
    a = card[: int(0.28 * SR)]
    a = fade(a, 0.003, 0.05)
    low = thump(150, 80, .18, .05) * 0.35
    out['draw2'] = peak(mix((a, 0, 1), (a * 0.9, 0.17, 1), (low, 0.17, 1)), -3)
    return out


# ------------------------------------------------------------- the music
BPM = 100
BEAT = 60 / BPM
BAR = 4 * BEAT
CHORDS = [  # (root midi in octave 2, quality)
    ('A', 45, 'm'), ('F', 41, 'M'), ('C', 48, 'M'), ('G', 43, 'M'),
    ('A', 45, 'm'), ('F', 41, 'M'), ('G', 43, 'M'), ('E', 40, '7'),
    ('D', 50, 'm'), ('A', 45, 'm'), ('F', 41, 'M'), ('G', 43, 'M'),
    ('D', 50, 'm'), ('A', 45, 'm'), ('E', 40, '7'), ('A', 45, 'm'),
]
TRIAD = {'m': (0, 3, 7), 'M': (0, 4, 7), '7': (0, 4, 7, 10)}
MELODY = [  # 8 eighth-note slots per bar
    [76, 0, 72, 0, 69, 0, 72, 74], [72, 0, 69, 0, 65, 0, 69, 72],
    [67, 0, 72, 0, 76, 0, 74, 72], [74, 0, 71, 0, 67, 0, 71, 74],
    [76, 0, 79, 76, 72, 0, 69, 72], [77, 0, 76, 72, 69, 0, 72, 76],
    [74, 71, 74, 0, 79, 0, 76, 74], [76, 0, 71, 0, 68, 71, 74, 76],
    [74, 0, 77, 0, 81, 0, 77, 74], [72, 0, 76, 0, 81, 0, 76, 72],
    [77, 0, 72, 0, 69, 72, 77, 0], [79, 0, 74, 0, 71, 74, 79, 0],
    [77, 74, 77, 0, 81, 0, 79, 77], [76, 72, 76, 0, 81, 0, 79, 76],
    [76, 0, 71, 68, 71, 0, 76, 80], [81, 0, 0, 0, 76, 0, 0, 0],
]


def music():
    """The same tune, scored for a film: strings that swell, low brass and
    cello under it, timpani on the phrase starts, a bigger hall."""
    bars = len(CHORDS)
    length = bars * BAR
    tail = 3 * BAR
    s = Studio({0: 12, 1: 45, 2: 32, 3: 89, 4: 10, 5: 11,
                6: 48, 7: 42, 8: 43, 10: 60, 11: 47}, drums=True)
    s.fs.cc(0, 7, 100)
    for ch, vol in ((6, 96), (7, 92), (8, 88), (10, 84), (11, 100)):
        s.fs.cc(ch, 7, vol)
    for b, (name, root, q) in enumerate(CHORDS):
        t0 = b * BAR
        notes = [root + i for i in TRIAD[q]]
        phrase = b % 4  # position inside a four-bar phrase
        # warm pad: the whole chord, an octave up, very soft
        for k in notes:
            s.note(t0, BAR * 1.04, 3, k + 24, 36)
        # --- the score ---
        # string ensemble: sustained chord, swelling over each four-bar phrase
        for k in notes:
            s.note(t0, BAR * 1.05, 6, k + 12, 70)
        for step in range(4):
            level = 58 + int(52 * ((phrase * 4 + step) / 15.0) ** 1.2)
            s.cc(t0 + step * BEAT, 6, 11, min(level, 118))
            s.cc(t0 + step * BEAT, 10, 11, min(level - 8, 112))
        # cellos on the root and fifth, a contrabass an octave under
        s.note(t0, BAR * 1.02, 7, root + 12, 78)
        s.note(t0, BAR * 1.02, 7, root + 19, 62)
        s.note(t0, BAR * 1.02, 8, root - 12 if root - 12 >= 28 else root, 74)
        # horns hold the chord's top tone from the second half on
        if b >= 8:
            s.note(t0, BAR * 1.0, 10, notes[2] + 12, 62)
            s.note(t0, BAR * 1.0, 10, notes[0] + 24, 54)
        # timpani on every phrase start, and a roll into the middle and the end
        if phrase == 0:
            s.note(t0, 1.2, 11, 33 if root < 46 else 38, 78 if b else 90)
        if b in (7, 15):
            for i in range(10):
                s.note(t0 + 3 * BEAT + i * BEAT / 10, 0.2, 11, 33, 34 + i * 5)
        # the plucked bass keeps time, lighter than before
        s.note(t0, BEAT * 1.6, 2, root, 70)
        s.note(t0 + 2 * BEAT, BEAT * 1.5, 2, root + 7, 56)
        s.note(t0 + 3.5 * BEAT, BEAT * 0.45, 2, root + 12 if b % 2 else root + 7, 44)
        # pizzicato strings: a broken chord in eighths, kept quiet
        pat = [0, 2, 1, 2, 0, 2, 1, 2] if len(notes) == 3 else [0, 3, 1, 2, 0, 3, 1, 2]
        for i, p in enumerate(pat):
            vel = 44 if i % 2 == 0 else 30
            s.note(t0 + i * BEAT / 2, BEAT * 0.4, 1, notes[p] + 24, vel)
        # melody: marimba in the first half, vibraphone doubling it in the second
        for i, k in enumerate(MELODY[b]):
            if not k:
                continue
            vel = 92 if i % 4 == 0 else 78
            s.note(t0 + i * BEAT / 2, BEAT * (2.2 if b == bars - 1 and i == 0 else 0.7), 0, k, vel)
            if b >= 8:
                s.note(t0 + i * BEAT / 2, BEAT * 0.9, 5, k + 12, 52)
        # a music-box glint on the first beat of every fourth bar
        if b % 4 == 0:
            s.note(t0 + BEAT * 0.5, 1.4, 4, notes[2] + 48, 62)
        # a soft heartbeat instead of a drum kit
        s.note(t0, .1, 9, 36, 48)
        s.note(t0 + 2 * BEAT, .1, 9, 36, 38)
        if b >= 8:
            for i in range(4):
                s.note(t0 + i * BEAT, .05, 9, 42, 18)
    audio = s.render(length + tail, reverb_level=0.52, room=0.88)
    main = audio[: int(length * SR)].copy()
    ring = audio[int(length * SR):]
    main[: len(ring)] += ring  # the last notes decay over the first bar: no seam
    main = loudness_match(main, -22.0)
    # a gentle ceiling, so the mp3 encoder never has to clip
    main = np.tanh(main * 1.25) / 1.25
    return main, length


def loudness_match(x, target_db):
    rms = np.sqrt(np.mean(x ** 2)) or 1e-6
    return x * (10 ** (target_db / 20) / rms)


def main():
    if '--music' in sys.argv:  # just the score, leave the effects as they are
        m, length = music()
        print(f'music {length:.1f}s ->', encode('music-menu', m, bitrate='128k') // 1024, 'KB')
        return
    out = {}
    card_sounds(out)
    ui_sounds(out)
    stingers(out)
    double_flick(out)
    total = 0
    for name, x in out.items():
        if len(x) > SR:  # long sounds always end on a decay, never mid-note
            x = fade(x, 0.0, min(0.25, 0.08 * len(x) / SR))
        total += encode('sfx-' + name, x.astype(np.float32), bitrate='96k')
    m, length = music()
    total += encode('music-menu', m, bitrate='128k')
    print(f'{len(out)} sounds + music ({length:.1f}s loop) -> {OUT} ({total / 1024:.0f} KB)')


if __name__ == '__main__':
    main()
