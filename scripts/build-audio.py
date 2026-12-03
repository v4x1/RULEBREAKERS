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
# A slow piece for piano and strings in A minor. It is played, not sequenced:
# every note is a little early or late, a little louder or softer, the tempo
# breathes over the phrases, chords are rolled instead of struck, and most of
# the bars have air in them. Instruments come in one at a time.
MBPM = 74
BEAT = 60 / MBPM
BAR = 4 * BEAT
BARS = 16
# (bass, upper voicing) -- voiced by hand so each line moves by step
AM9 = (33, [55, 59, 60, 64])
FM7 = (29, [57, 60, 64, 65])
CM7 = (36, [55, 59, 64, 67])
EM7 = (28, [55, 59, 62, 67])
DM7 = (38, [53, 57, 60, 62])
DM9 = (38, [53, 57, 60, 64])
AM7C = (36, [55, 57, 60, 64])
CADD9 = (36, [55, 62, 64, 67])
BBM7 = (34, [57, 62, 65, 69])
ESUS = (28, [57, 59, 64, 69])
E7 = (28, [56, 59, 62, 64])
# one entry per bar: [(start beat, chord), ...]
PROG = [
    [(0, AM9)], [(0, FM7)], [(0, CM7)], [(0, EM7)],
    [(0, AM9)], [(0, FM7)], [(0, DM7)], [(0, ESUS), (2, E7)],
    [(0, DM9)], [(0, AM7C)], [(0, FM7)], [(0, CADD9)],
    [(0, DM9)], [(0, BBM7)], [(0, FM7), (2, E7)], [(0, AM9)],
]
# melody: (bar, beat, midi, beats, velocity)
MEL = [
    (0, 0, 76, 2.0, 70), (0, 2, 74, 1.0, 58), (0, 3, 72, 1.0, 56),
    (1, 0, 69, 2.5, 64), (1, 3, 72, 1.0, 56),
    (2, 0, 71, 2.0, 62), (2, 2, 76, 2.0, 66),
    (3, 0, 74, 1.5, 64), (3, 1.5, 72, 0.5, 50), (3, 2, 71, 2.0, 58),
    (4, 0, 76, 1.0, 72), (4, 1, 79, 2.0, 76), (4, 3, 76, 1.0, 58),
    (5, 0, 77, 2.0, 70), (5, 2, 76, 1.0, 60), (5, 3, 72, 1.0, 54),
    (6, 0, 74, 2.0, 68), (6, 2, 77, 1.5, 72), (6, 3.5, 76, 0.5, 52),
    (7, 0, 71, 2.0, 62), (7, 2, 68, 1.0, 56), (7, 3, 71, 1.0, 58),
    (8, 0, 74, 1.0, 74), (8, 1, 77, 1.0, 72), (8, 2, 81, 2.0, 80),
    (9, 0, 79, 2.0, 74), (9, 2, 76, 1.0, 62), (9, 3, 79, 1.0, 64),
    (10, 0, 77, 2.0, 72), (10, 2, 72, 2.0, 64),
    (11, 0, 76, 1.5, 72), (11, 1.5, 74, 0.5, 54), (11, 2, 72, 2.0, 66),
    (12, 0, 77, 2.0, 76), (12, 2, 81, 1.0, 74), (12, 3, 79, 1.0, 62),
    (13, 0, 77, 1.5, 72), (13, 1.5, 74, 0.5, 52), (13, 2, 70, 2.0, 64),
    (14, 0, 72, 2.0, 66), (14, 2, 71, 1.0, 58), (14, 3, 68, 1.0, 56),
    (15, 0, 72, 2.0, 62), (15, 2, 69, 2.0, 48),
]
# how loud the whole piece is, bar by bar
DYN = [0.82, 0.84, 0.87, 0.90, 0.92, 0.94, 0.97, 0.98,
       1.00, 0.99, 1.00, 1.00, 1.00, 0.98, 0.94, 0.86]


def _warp(x):
    """Beats -> seconds, with a tempo that breathes. The wobble repeats every
    16 bars, so the loop still closes on itself."""
    p = x / (BARS * 4)
    return x * BEAT + 0.07 * np.sin(2 * np.pi * p * 4) + 0.045 * np.sin(2 * np.pi * p * 1 + 0.6)


def _lp2(x, hz, order=2):
    return signal.sosfilt(signal.butter(order, hz, 'low', fs=SR, output='sos'), x, axis=0)


def music():
    h = np.random.default_rng(23)
    length = BARS * BAR
    tail = 3 * BAR
    keys = Studio({0: 0, 1: 0, 2: 46})
    orch = Studio({0: 49, 1: 42, 2: 43, 3: 47})
    for st in (keys, orch):
        st.fs.cc(0, 7, 100)
    keys.fs.cc(2, 7, 80)
    orch.fs.cc(0, 7, 92)
    orch.fs.cc(1, 7, 100)
    orch.fs.cc(2, 7, 90)
    orch.fs.cc(3, 7, 96)

    def at(bar, beat, push=0.0, jit=0.007):
        return max(0.0, _warp(bar * 4 + beat) + push + h.normal(0, jit))

    def v(base, dyn, spread=4):
        return int(np.clip(base * dyn + h.normal(0, spread), 12, 118))

    for bar in range(BARS):
        d = DYN[bar]
        chords = PROG[bar]
        for ci, (cb, (bass, up)) in enumerate(chords):
            end = chords[ci + 1][0] if ci + 1 < len(chords) else 4
            span = (end - cb) * BEAT
            # left hand: the bass note, then the chord rolled upwards
            keys.note(at(bar, cb, 0.0, 0.004), span * 1.9, 1, bass + 12, v(60, d))
            if bar >= 2 or cb:
                roll_at = cb + (1 if end - cb >= 4 else 0.0)
                for i, k in enumerate(up[:3]):
                    keys.note(at(bar, roll_at, 0.045 * i, 0.004), span * 1.5, 1, k - (12 if i == 0 else 0), v(40, d, 3))
            # contrabass underneath from the third bar, slowly bowed
            if bar >= 2:
                orch.note(at(bar, cb, 0.0, 0.01), span * 1.06, 2, bass, v(52, d))
        # strings: a soft bed from bar 5, fuller in the second half
        if bar >= 4:
            top = 4 if bar < 8 else 5
            for cb, (bass, up) in chords:
                end = [c for c, _ in chords if c > cb]
                dur = ((end[0] if end else 4) - cb) * BEAT * 1.08
                for k in up[:top]:
                    orch.note(at(bar, cb, h.uniform(0, 0.05), 0.012), dur, 0, k, v(58, d, 3))
            for s in range(8):
                lvl = int(52 + 54 * d * (0.55 + 0.45 * np.sin(np.pi * (s + 1) / 9)))
                orch.cc(_warp(bar * 4 + s * 0.5), 0, 11, min(lvl, 116))
        # cello: the root, then in the second half a line of its own
        if 4 <= bar < 8:
            orch.note(at(bar, 0, 0.0, 0.015), BAR * 1.02, 1, chords[0][1][0] + 24, v(54, d))
            for s in range(4):
                orch.cc(_warp(bar * 4 + s), 1, 11, int(60 + 42 * d * (0.5 + 0.5 * np.sin(np.pi * (s + 1) / 5))))
        if bar >= 8:
            up = chords[0][1][1]
            orch.note(at(bar, 0.0, 0.02, 0.012), BEAT * 2.1, 1, up[1] - 12 + 12, v(66, d))
            orch.note(at(bar, 2.0, 0.02, 0.012), BEAT * 2.1, 1, up[2] - 12, v(60, d))
            for s in range(8):
                orch.cc(_warp(bar * 4 + s * 0.5), 1, 11, int(58 + 52 * d * (0.5 + 0.5 * np.sin(np.pi * (s % 4 + 1) / 5))))
    # the tune: the piano a hair behind the beat, as a player would lean on it
    for bar, beat, k, beats, vel in MEL:
        d = DYN[bar]
        keys.note(at(bar, beat, 0.012, 0.006), beats * BEAT * 1.06, 0, k, v(vel, 1.0 + (d - 0.8) * 0.4, 4))
        if bar >= 8 and beats >= 1.5:  # the strings double the long notes
            orch.note(at(bar, beat, 0.03, 0.01), beats * BEAT * 0.98, 0, k - 12, v(vel * 0.52, d, 3))
    # harp: a short rising figure that ends the phrase, never a pattern
    for bar, beat, first in ((3, 3.0, 69), (7, 3.0, 64), (11, 3.0, 67), (13, 3.0, 62)):
        for i, k in enumerate((first, first + 7, first + 12, first + 16)):
            keys.note(at(bar, beat, 0.05 * i, 0.006), 1.6, 2, k, v(40 - i * 3, 1.0, 3))
    # one soft timpani as the second half opens, one more as the piece lets go
    orch.note(at(8, 0, 0.0, 0.005), 1.6, 3, 38, 62)
    orch.note(at(15, 0, 0.0, 0.005), 2.0, 3, 33, 48)

    kk = keys.render(length + tail, 0.30, 0.70)
    oo = orch.render(length + tail, 0.50, 0.90)
    # take the bright edge off the sampled piano so it sits like a felt piano
    kk = _lp2(kk, 3600, 2) * 1.0
    mixed = kk * 1.0 + oo * 0.85
    # a gentle roll-off at the top: sampled strings get a little glassy there
    mixed = _lp2(mixed, 9500, 2)
    main = mixed[: int(length * SR)].copy()
    ring = mixed[int(length * SR):]
    main[: len(ring)] += ring  # the last notes decay over the first bar: no seam
    # level the long swell by half: a quiet opening is lovely in a hall, but a
    # menu that starts nearly silent reads as broken. Smoothed circularly so
    # the loop still closes.
    n = len(main)
    win = int(4 * SR)
    sq = np.mean(main ** 2, axis=1)
    ext = np.concatenate([sq[-win:], sq, sq[:win]])
    cs = np.concatenate([[0.0], np.cumsum(ext)])
    half = win // 2
    idx = np.arange(win, win + n)
    env = np.sqrt((cs[idx + half] - cs[idx - half]) / (2 * half)) + 1e-6
    gain = np.clip((np.median(env) / env) ** 0.5, 0.8, 2.2)
    main = main * gain[:, None]
    main = loudness_match(main, -23.0)
    # tape-ish glue: soft saturation, nothing hard
    main = np.tanh(main * 1.15) / 1.15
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
