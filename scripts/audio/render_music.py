#!/usr/bin/env python3
"""
NULL music renderer: the home theme, the layered match score and the match intro (numpy only, then ffmpeg to Ogg Vorbis).

All of it is original and composed here, note by note. Deterministic: re-running gives the same music.
Everything is in D minor, so any piece can fade into any other.

  music.lobby            Home theme. 70 bpm, 24 bars, loops.
  music.match.0 to .4    Match score. 112 bpm, 16 bars. Five layers of ONE piece: they start on the same sample and the game
                         turns them up one by one as the clock runs down (src/client/audio/matchMusic.ts).
  music.match.lift       One bar of swell that leads into a new layer, then a soft crash on the bar line.
  music.match.riser      The last 10 seconds. Ends exactly when the clock reaches zero.
  music.intro            Face-off before a match. VS hit at 3.3 s, hands over to the match score at 5.7 s.

Loops are rendered on a circle: notes, echoes and reverb that run past the end come back in at the start, so there is no
seam. Each loop file carries PAD seconds of itself on both sides, and the game loops between the pads (LOOPS in engine.ts).

Usage: python3 -I scripts/audio/render_music.py [out_dir]
"""
import os, subprocess, sys, tempfile, wave
import numpy as np

SR = 44100
PAD = 0.1
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'audio')
rng = np.random.default_rng(355)

# ---------------- Building blocks ----------------
def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def tt(d): return np.arange(int(d * SR)) / SR
def adsr(n, a, r, hold=None):
    """Fade in over a, hold, fade out over r (seconds)."""
    x = np.arange(n) / SR; end = n / SR if hold is None else hold + a + r
    return np.clip(x / a, 0, 1) ** 1.5 * np.clip((end - x) / r, 0, 1) ** 1.5
def saw(f, d, detune=0.0, ph=None):
    """Band-limited (polyBLEP) saw."""
    f = f * 2 ** (detune / 1200); dt = f / SR
    p = (np.arange(int(d * SR)) * dt + (rng.random() if ph is None else ph)) % 1.0
    y = 2 * p - 1
    lo = p < dt; hi = p > 1 - dt
    q = p[lo] / dt; y[lo] -= q + q - q * q - 1
    q = (p[hi] - 1) / dt; y[hi] -= q * q + q + q + 1
    return y
def resp(f, fc, q=0.707): return 1 / (1 - (f / fc) ** 2 + 1j * f / (fc * q))
def lp(x, fc, q=0.707, poles=2):
    n = x.shape[-1]; f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) * resp(f, fc, q) ** (poles // 2), n)
def hp(x, fc):
    n = x.shape[-1]; f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) * (f / fc) ** 2 / (1 + (f / fc) ** 2), n)
def bell_eq(x, fc, db, width=0.6):
    n = x.shape[-1]; f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) * 10 ** (db / 20 * np.exp(-0.5 * (np.log2(np.maximum(f, 1) / fc) / width) ** 2)), n)
def present(x):
    """Finishing EQ: nothing below hearing, more presence in the upper middle (clear, not dull), none in the piercing 3-6 kHz band."""
    return bell_eq(bell_eq(hp(x, 28), 1500, 5.5, 0.9), 4000, -2, 0.5)
def sweep(x, fc, q=0.9, steps=9):
    """Low-pass whose cutoff follows the array fc: a bank of fixed filters, blended sample by sample."""
    lo, hi = np.log(fc.min()), np.log(fc.max()) + 1e-6
    pos = (np.log(fc) - lo) / (hi - lo) * (steps - 1); i0 = np.minimum(pos.astype(int), steps - 2); w = pos - i0
    out = np.zeros_like(x)
    for k in range(steps):
        g = np.where(i0 == k, 1 - w, 0) + np.where(i0 == k - 1, w, 0)
        if g.any(): out += g * lp(x, np.exp(lo + (hi - lo) * k / (steps - 1)), q, 4)
    return out

class Tape:
    """Stereo buffer. With loop=True the end joins the start."""
    def __init__(s, seconds, loop=True): s.n = int(round(seconds * SR)); s.b = np.zeros((2, s.n)); s.loop = loop
    def add(s, x, at, gain=1.0, pan=0.0):
        """pan -1 (left) to 1 (right). x is mono, or (2, n)."""
        i = int(round(at * SR)); x = np.atleast_2d(x)
        th = (pan + 1) * np.pi / 4; g = np.array([[np.cos(th)], [np.sin(th)]]) * np.sqrt(2) * gain
        y = x * g if x.shape[0] == 1 else x * gain
        if s.loop: np.add.at(s.b, (slice(None), (i + np.arange(y.shape[1])) % s.n), y) if y.shape[1] > s.n else s._wrap(y, i % s.n)
        else:
            k = min(y.shape[1], s.n - i)
            if k > 0: s.b[:, i:i + k] += y[:, :k]
        return s
    def _wrap(s, y, i):
        k = min(y.shape[1], s.n - i); s.b[:, i:i + k] += y[:, :k]
        if k < y.shape[1]: s.b[:, :y.shape[1] - k] += y[:, k:]
def conv(b, ir):
    """Circular convolution: what rings past the end comes back at the start."""
    n = b.shape[1]; wrap = np.zeros((2, n)); m = ir.shape[1]
    for i in range(0, m, n): wrap[:, :min(n, m - i)] += ir[:, i:i + n]
    return np.fft.irfft(np.fft.rfft(b) * np.fft.rfft(wrap), n)
def hall(seconds, bright=5000, pre=0.02):
    n = int(seconds * SR); x = np.arange(n) / SR; out = np.zeros((2, n + int(pre * SR)))
    for c in range(2):
        w = rng.standard_normal(n)
        # Highs die sooner than lows, as in a real room.
        out[c, int(pre * SR):] = lp(w, 700) * np.exp(-x * 6.9 / seconds) + 0.6 * lp(hp(w, 700), bright) * np.exp(-x * 11 / seconds)
    return out / np.sqrt((out ** 2).sum(1, keepdims=True))
def echo(b, time, fb=0.45, n=6, dark=2600):
    """Ping-pong echo: each repeat swaps side and gets darker."""
    out = np.zeros_like(b); x = b
    for k in range(1, n + 1): x = lp(x[::-1], dark) * fb; out += np.roll(x, int(round(k * time * SR)), axis=1)
    return out
def duck(n, beat, depth, rel=0.28, every=1):
    x = (np.arange(n) / SR) % (beat * every)
    return 1 - depth * np.exp(-(x / rel) ** 2 * 2.5)
def kw(b):
    f = np.fft.rfftfreq(b.shape[1], 1 / SR)
    g = (f / 38) ** 2 / (1 + (f / 38) ** 2) * (1 + (10 ** (4 / 20) - 1) / (1 + (1500 / np.maximum(f, 1)) ** 2))
    return np.fft.irfft(np.fft.rfft(b) * g, b.shape[1])
def loud(b):
    """Roughly LUFS: K-weighted power of both channels, over the busy part."""
    p = (kw(b) ** 2).sum(0); w = int(0.4 * SR); p = p[:len(p) // w * w].reshape(-1, w).mean(1)
    return -0.691 + 10 * np.log10(p[p > p.mean() * 0.1].mean() + 1e-12)
def at(b, lufs): return b * 10 ** ((lufs - loud(b)) / 20)
def round_off(b, c=0.8):
    a = np.abs(b); return np.where(a > c, np.sign(b) * (c + (0.97 - c) * np.tanh((a - c) / (0.97 - c))), b)
def write(name, b, loop=True):
    if loop: p = int(PAD * SR); b = np.concatenate([b[:, -p:], b, b[:, :p]], 1)
    d = (np.clip(b.T, -1, 1) * 32767).astype('<i2')
    os.makedirs(OUT, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f: tmp = f.name
    with wave.open(tmp, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(d.tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-map_metadata', '-1', '-fflags', '+bitexact', '-c:a', 'libvorbis', '-q:a', '4', os.path.join(OUT, name + '.ogg')], check=True)
    os.unlink(tmp); print(f'{name:20s} {b.shape[1] / SR:7.2f} s  {loud(b):6.1f} LUFS  peak {np.abs(b).max():.2f}')

# ---------------- Instruments ----------------
def pad_note(m, d, fc, a=1.2, r=1.6):
    """Six detuned saws, three a side, with a slow breath on the filter."""
    out = np.zeros((2, int((d + r) * SR)))
    n = out.shape[1]; br = fc * (1 + 0.45 * np.sin(np.pi * np.arange(n) / n))
    for c in range(2):
        s = sum(saw(hz(m), n / SR + 1e-6, dt)[:n] for dt in ((-9, 1, 7) if c == 0 else (-6, -1, 10))) / 3
        out[c] = sweep(s, br, 0.8, 5) * adsr(n, a, r)
    return out
def felt(m, d=3.2, vel=0.8):
    """Soft felt piano: slightly stretched partials, highs fading first, a woody hammer."""
    x = tt(d); f = hz(m); y = np.zeros_like(x)
    for k in range(1, 11):
        fk = f * k * np.sqrt(1 + 0.0004 * k * k)
        if fk > 9000: break
        y += np.sin(2 * np.pi * fk * x + k) * (0.62 / vel ** 0.4) ** (k - 1) / k ** 0.4 * (0.75 * np.exp(-x * (1.1 + 0.55 * k)) + 0.25 * np.exp(-x * (0.45 + 0.2 * k)))
    y += 0.12 * lp(rng.standard_normal(len(x)), 900) * np.exp(-x * 70)
    return y * np.clip(x / 0.004, 0, 1) * np.clip((d - x) / 0.3, 0, 1) * vel
def mallet(m, d=0.9, vel=0.8, wood=1.0):
    """The game's own marimba voice (render_audio.py), a little longer, so the music belongs with the match sounds."""
    x = tt(d); f = hz(m)
    y = np.sin(2 * np.pi * f * x) * np.exp(-x * 6) + 0.32 * wood * np.sin(2 * np.pi * f * 4 * x) * np.exp(-x * 26) + 0.1 * wood * np.sin(2 * np.pi * f * 9.2 * x) * np.exp(-x * 60)
    return y * np.clip(x / 0.002, 0, 1) * np.clip((d - x) / 0.1, 0, 1) * vel
def synth_pluck(m, d, open_, vel=0.8, q=1.1):
    """Two saws and a sub through a filter that snaps shut."""
    n = int(d * SR); x = np.arange(n) / SR
    s = saw(hz(m), d, -5)[:n] + saw(hz(m), d, 6)[:n] + 0.7 * np.sin(2 * np.pi * hz(m) * x)
    return sweep(s, 140 + open_ * np.exp(-x * 13), q, 6) * np.clip(x / 0.003, 0, 1) * np.exp(-x * 5) * np.clip((d - x) / 0.03, 0, 1) * vel * 0.4
def sub(m, d, a=0.05, r=0.3):
    n = int((d + r) * SR); x = np.arange(n) / SR; s = np.sin(2 * np.pi * hz(m) * x)
    return np.tanh(1.6 * s) * 0.8 * adsr(n, a, r)
def kick(f0=150, f1=47, d=0.42, snap=0.5):
    x = tt(d); f = f1 + (f0 - f1) * np.exp(-x * 34)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * 7.5) + snap * 0.35 * lp(rng.standard_normal(len(x)), 2600) * np.exp(-x * 160)
    return np.tanh(1.5 * y) * np.clip((d - x) / 0.05, 0, 1)
def clap(d=0.28):
    x = tt(d); n = lp(hp(rng.standard_normal(len(x)), 750), 4200)
    e = np.exp(-x * 24) + sum(0.7 * np.exp(-np.maximum(x - o, 0) * 180) * (x >= o) for o in (0.0, 0.011, 0.023))
    return n * e * 0.45 + 0.35 * np.sin(2 * np.pi * 190 * x) * np.exp(-x * 30)
def hat(d=0.05, top=9000): x = tt(d * 3); return lp(hp(rng.standard_normal(len(x)), 5200), top) * np.exp(-x / d * 2.2) * np.clip(x / 0.001, 0, 1)
def tom(m, d=0.4): x = tt(d); return np.sin(2 * np.pi * np.cumsum(hz(m) * (1 + 0.5 * np.exp(-x * 30))) / SR) * np.exp(-x * 9) + 0.12 * lp(rng.standard_normal(len(x)), 1800) * np.exp(-x * 50)
def crash(d=2.6): x = tt(d); return np.stack([lp(hp(rng.standard_normal(len(x)), 2200), 6500) * np.exp(-x * 2.1) for _ in range(2)])
def bow(m, d, fc=2600):
    """Short string stroke."""
    n = int((d + 0.08) * SR); x = np.arange(n) / SR
    s = np.stack([sum(saw(hz(m), n / SR + 1e-6, k)[:n] for k in ks) / 3 for ks in ((-11, 0, 8), (-7, 2, 12))])
    return lp(s, fc, 0.8) * np.clip(x / 0.012, 0, 1) * np.exp(-x * 7) * np.clip((n / SR - x) / 0.05, 0, 1)
def braam(m, d=3.0):
    """Low brass-like hit that opens and closes."""
    n = int(d * SR); x = np.arange(n) / SR
    s = np.stack([sum(saw(hz(m + o), d + 1e-6, k)[:n] for o in (0, 7, 12) for k in ks) / 6 for ks in ((-8, 5), (-4, 9))])
    fc = 160 + 1300 * np.exp(-((x - 0.12) / 0.55) ** 2)
    return np.stack([np.tanh(1.8 * sweep(c, fc, 0.8, 7)) for c in s]) * np.clip(x / 0.02, 0, 1) * np.exp(-x * 1.3) * np.clip((d - x) / 0.4, 0, 1)
def swell(d, lo=300, hi=5000, power=2.2):
    n = int(d * SR); k = np.arange(n) / n; fc = lo * (hi / lo) ** k
    return np.stack([sweep(rng.standard_normal(n), fc, 0.8, 8) for _ in range(2)]) * k ** power

# ---------------- Home theme ----------------
# Late at night, high up, the city below. Three verses of eight bars: felt piano alone with the pad, then a slow half-time
# beat and running mallets, then the high answer, before the beat drops away and the first verse returns.
HOME_BPM = 70; HOME_BARS = 24
HOME_CHORDS = [  # two bars each: (bass, pad voicing, mallet arpeggio)
    (38, [50, 57, 64, 65], [62, 69, 72, 76]), (34, [46, 53, 62, 69], [62, 65, 69, 74]), (31, [43, 53, 58, 69], [62, 65, 70, 74]), (33, [45, 55, 62, 64], [64, 67, 69, 74]),
    (38, [50, 57, 64, 65], [62, 69, 72, 76]), (34, [46, 53, 62, 69], [62, 65, 69, 74]), (31, [43, 53, 58, 69], [62, 65, 70, 74]), (33, [45, 55, 61, 64], [61, 64, 67, 73]),
    (34, [46, 53, 62, 69], [62, 65, 69, 74]), (36, [48, 55, 62, 64], [64, 67, 69, 74]), (33, [45, 55, 60, 64], [60, 64, 67, 72]), (38, [50, 57, 64, 65], [62, 65, 69, 76])]
VERSE = [(0, 69), (2.5, 76), (3, 74), (6, 72), (7, 69), (8, 74), (10.5, 72), (11, 69), (14, 65), (15, 67), (16, 70), (18.5, 74), (19, 72), (22, 69), (23, 67), (24, 69), (26.5, 67), (27, 64)]
TURN_A = [(29, 62), (30, 64), (31, 67)]; TURN_B = [(29, 61), (30, 64), (31, 67)]
ANSWER = [(0, 77), (1.5, 76), (2, 74), (3, 69), (5, 72), (6, 74), (8, 76), (9.5, 74), (10, 72), (11, 67), (13, 69), (14, 72), (16, 72), (18, 67), (19, 64), (21, 67), (22, 69), (24, 69), (26, 65), (28, 64), (30, 62)]
def home():
    beat = 60 / HOME_BPM; bar = 4 * beat; L = HOME_BARS * bar
    pad, keys, mal, low, drum = (Tape(L) for _ in range(5))
    for i, (b, v, arp) in enumerate(HOME_CHORDS):
        t0 = i * 2 * bar
        for j, m in enumerate(v): pad.add(pad_note(m, 2 * bar - 0.4, 620 if i < 4 else 820 if i < 8 else 980), t0 - 0.3, 0.5 - 0.04 * j)
        low.add(sub(b, 2 * bar - 0.6, 0.25, 0.5), t0, 0.8 if i >= 4 else 0.55)
        if 4 <= i < 11:
            for k in range(32):
                m = arp[[0, 1, 2, 3, 2, 1, 2, 1][k % 8]] + (12 if k % 16 == 11 else 0)
                if k % 8 in (6,) or (i < 6 and k % 2 and k % 8 != 3): continue
                mal.add(mallet(m, 0.9, 0.42 + 0.2 * (k % 4 == 0) + 0.06 * rng.random(), 0.7), t0 + k * beat / 4 + 0.006 * rng.random(), 1, 0.55 * np.sin(k * 0.8))
    def sing(notes, off, vel=0.8, up=0):
        for b, m in notes: keys.add(felt(m + up, 3.6, vel * (0.9 + 0.1 * rng.random())), (off + b) * beat + 0.012 * rng.random(), 1, (m - 69) / 40)
    sing(VERSE + TURN_A, 0); sing(VERSE + TURN_B, 32, 0.85); sing(ANSWER, 64, 0.9)
    sing([(b, m - 12) for b, m in ANSWER if b % 8 == 0], 64, 0.6)
    for i, (b, v, _) in enumerate(HOME_CHORDS):  # left hand
        for q, m in ((0, b + 12), (1.5, v[1]), (4, b + 12), (5.5, v[1])): keys.add(felt(m, 3.0, 0.42), (i * 8 + q) * beat, 1, -0.35)
    for br in range(8, 22):  # slow half-time beat
        t0 = br * bar
        for q in (0, 2.75) if br % 2 else (0, 1.5): drum.add(kick(110, 45, 0.5, 0.25), t0 + q * beat, 0.75)
        drum.add(lp(clap(0.3), 3200), t0 + 2 * beat, 0.5, 0.05)
        for k in range(8): drum.add(hat(0.035, 7500), t0 + (k + (0.12 if k % 2 else 0)) * beat / 2, 0.12 if k % 2 else 0.07, 0.3)
    air = Tape(L); w = np.stack([lp(hp(rng.standard_normal(air.n), 500), 3800) for _ in range(2)]); air.b = w * (0.6 + 0.4 * np.sin(2 * np.pi * np.arange(air.n) / air.n * 6))
    room = hall(3.6, 5500, 0.03); d = duck(pad.n, beat, 0.0)
    k = at(keys.b, -21); m = at(mal.b, -26); p = at(pad.b, -23.5) * d
    mix = p + 0.35 * conv(p, room) + k + 0.42 * conv(k, room) + 0.5 * echo(k, 0.75 * beat, 0.42) + m + 0.35 * conv(m, room) + 0.8 * echo(m, 0.75 * beat, 0.5) \
        + at(low.b, -25) + at(drum.b, -23.5) + 0.12 * conv(at(drum.b, -23.5), room) + at(air.b, -47)
    write('music.lobby', round_off(at(present(mix), -17.5)))

# ---------------- Match score ----------------
BPM = 112; BARS = 16
CH = {  # bass, voicing
    'Dm': (38, [50, 57, 62, 65]), 'Bb': (34, [46, 58, 62, 65]), 'Gm': (31, [43, 58, 62, 67]), 'As': (33, [45, 57, 62, 64]), 'A': (33, [45, 57, 61, 64]), 'F': (41, [53, 57, 60, 65]), 'C': (36, [48, 55, 60, 64])}
SONG = ['Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Gm', 'As', 'A', 'Dm', 'Dm', 'F', 'F', 'Gm', 'Gm', 'Bb', 'C']
HOOK = [[69, 74, 77, 76, 74], [69, 74, 76, 74, 72], [70, 74, 77, 76, 74], [65, 70, 74, 72, 69], [67, 70, 74, 72, 70], [67, 70, 74, 70, 67], [69, 74, 76, 74, 76], [69, 73, 76, 79, 76],
        [69, 74, 77, 76, 74], [74, 77, 81, 79, 77], [69, 72, 77, 79, 77], [72, 77, 81, 79, 77], [70, 74, 79, 77, 74], [70, 74, 77, 74, 72], [70, 74, 77, 76, 74], [72, 76, 79, 76, 72]]
HOOK_AT = (0, 0.75, 1.5, 2.5, 3.0)
def match_layers():
    beat = 60 / BPM; bar = 4 * beat; L = BARS * bar; n = Tape(L).n
    room = hall(2.4, 5000); tight = hall(0.9, 6000, 0.008); S = beat / 4
    pump = duck(n, beat, 0.55, 0.2)
    # 0: the wait. A dark drone, a heartbeat and a muted clock.
    pad, heart, tick = Tape(L), Tape(L), Tape(L)
    for i in range(BARS):
        b, v = CH[SONG[i]]
        for m in v: pad.add(pad_note(m, bar - 0.1, 520, 0.5, 0.9), i * bar - 0.15, 0.4)
        pad.add(sub(b, bar - 0.2, 0.1, 0.3), i * bar, 0.55)
        for q, g in ((0, 1.0), (0.5, 0.6)): heart.add(kick(85, 42, 0.36, 0.1), i * bar + q * beat, g)
        for k in range(8): tick.add(mallet(74 if k % 8 == 0 else 69 if k % 2 == 0 else 62, 0.16, 0.75 if k % 4 == 0 else 0.45, 1.5), i * bar + k * beat / 2, 1, 0.35 * (-1) ** k)
    p = at(pad.b, -22); h = at(heart.b, -23); c = at(tick.b, -27)
    l0 = p + 0.3 * conv(p, room) + h + c + 0.3 * conv(c, room) + 0.7 * echo(c, 0.75 * beat, 0.4)
    # 1: trading. A running bass that opens and closes over eight bars, and a light shaker.
    bass, shake = Tape(L), Tape(L)
    pat = [0, None, 0, 12, None, 0, 7, None, 0, 0, None, 12, 0, None, 7, 12]
    for i in range(BARS):
        b = CH[SONG[i]][0]
        for k, o in enumerate(pat):
            if o is None: continue
            open_ = 900 + 700 * np.sin(np.pi * ((i * 16 + k) % 128) / 128) + (350 if k % 4 == 0 else 0)
            bass.add(synth_pluck(b + o, S * 1.7, open_, 0.85 if k % 4 == 0 else 0.62), i * bar + k * S, 1, 0.12 * (-1) ** k if o else 0)
        for k in range(16): shake.add(hat(0.03, 7000), i * bar + k * S, (0.5, 0.18, 0.32, 0.2)[k % 4], -0.35)
    y = at(bass.b, -21) * duck(n, beat, 0.35, 0.16)
    l1 = y + 0.1 * conv(y, tight) + at(shake.b, -36)
    # 2: the drive. Four to the floor, clap, off-beat hats and a syncopated tom.
    dr, wet = Tape(L), Tape(L)
    for i in range(BARS):
        for q in range(4): dr.add(kick(), i * bar + q * beat, 1.0)
        for q in (1, 3): wet.add(clap(), i * bar + q * beat, 0.62)
        for k in range(16): dr.add(hat(0.045 if k % 4 == 2 else 0.022, 8500), i * bar + k * S, (0.05, 0.05, 0.2, 0.06)[k % 4], 0.3)
        for k, m in ((3, 50), (6, 45), (11, 50), (14, 45)): wet.add(tom(m, 0.3), i * bar + k * S, 0.22, 0.45 if m == 50 else -0.45)
        if i % 8 == 7:
            for k in range(8, 16): wet.add(clap(0.16), i * bar + k * S, 0.12 + 0.03 * (k - 8), 0.1)
    l2 = at(dr.b + wet.b + 0.3 * conv(wet.b, tight), -19.5)
    # 3: the hook. Mallets with an echo, and chord stabs that lean against the beat.
    mal, stab = Tape(L), Tape(L)
    for i in range(BARS):
        for q, m in zip(HOOK_AT, HOOK[i]):
            mal.add(mallet(m, 0.9, 0.85, 0.9), i * bar + q * beat, 1, 0.15); mal.add(synth_pluck(m - 12, 0.5, 2400, 0.5), i * bar + q * beat, 0.8, -0.2)
        for q in (0.75, 1.5, 2.75, 3.5):
            for m in CH[SONG[i]][1][1:]: stab.add(synth_pluck(m, 0.3, 1500, 0.5), i * bar + q * beat, 1, (m - 60) / 12)
    m_ = at(mal.b, -21.5); s_ = at(stab.b, -27) * pump
    l3 = m_ + 0.25 * conv(m_, room) + 0.55 * echo(m_, 0.75 * beat, 0.42) + s_ + 0.3 * conv(s_, room)
    # 4: the last minute. Racing strings, rolling toms, low brass and an octave of weight under everything.
    st, roll, brass = Tape(L), Tape(L), Tape(L)
    for i in range(BARS):
        b, v = CH[SONG[i]]; top = [m + 12 for m in v[1:]]
        for k in range(16): st.add(bow(top[(0, 1, 2, 1, 0, 1, 2, 1, 2, 1, 0, 1, 2, 1, 2, 1)[k]], S * 1.1, 2900), i * bar + k * S, 1.0 if k % 4 == 0 else 0.62)
        for k in range(16):
            g = (0.8, 0.25, 0.4, 0.5)[k % 4] * (0.7 + 0.5 * (i % 4 * 16 + k) / 64)
            roll.add(tom(43 if k % 4 == 0 else 48 if k % 2 else 45, 0.26), i * bar + k * S, g, (-0.5, 0.2, 0.5, -0.1)[k % 4])
        if i % 2 == 0: brass.add(braam(b, 2 * bar), i * bar, 1.0 if i % 4 == 0 else 0.6)
        if i % 8 == 0: brass.add(crash(), i * bar, 0.18)
        for k in range(4): roll.add(hat(0.11, 7500), i * bar + (k + 0.5) * beat, 0.2, -0.25)
    s4 = at(st.b, -23) * duck(n, beat, 0.35, 0.18); r4 = at(roll.b, -23.5); b4 = at(brass.b, -23.5)
    l4 = s4 + 0.35 * conv(s4, room) + r4 + 0.15 * conv(r4, tight) + b4 + 0.3 * conv(b4, room)
    layers = [present(x) for x in (l0, l1, l2, l3, l4)]
    # One gain for all, so the balance above holds: with every layer on, the loudest peak stays just under full scale.
    total = sum(layers); peak = np.quantile(np.abs(total), 0.99995); g = min(0.92 / peak, 10 ** ((-14.5 - loud(total)) / 20))
    for i, x in enumerate(layers):
        print(f'  layers 0-{i}: {loud(sum(layers[:i + 1]) * g):.1f} LUFS'); write(f'music.match.{i}', round_off(x * g, 0.85))
    return g
def one_shots(g):
    beat = 60 / BPM; bar = 4 * beat; room = hall(2.4, 5500)
    x = Tape(bar + 3, False)  # lift: the bar line falls exactly one bar in
    x.add(swell(bar, 300, 4800), 0, 0.5); x.add(crash(), bar, 0.5); x.add(kick(130, 38, 0.8, 0.3), bar, 0.9)
    for k in range(8): x.add(tom(45 + k // 2, 0.25), bar - (8 - k) * beat / 4, 0.12 + 0.05 * k, 0.4 * (-1) ** k)
    w = conv(np.pad(x.b, ((0, 0), (0, SR))), room)[:, :x.n]; y = x.b + 0.3 * w; y *= np.clip((x.n - np.arange(x.n)) / (0.5 * SR), 0, 1)
    write('music.match.lift', round_off(at(y, -20.5)), False)
    d = 10.0; x = Tape(d, False); tm = tt(d); k = tm / d  # riser: everything climbs, then nothing
    x.add(swell(d, 250, 5200, 1.8), 0, 0.5)
    for c, off in ((-0.5, -8), (0.5, 9)):
        ph = np.cumsum(hz(50) * 2 ** (k ** 1.6 * 2 + off / 1200)) / SR; s = 2 * (ph % 1) - 1
        x.add(sweep(s, 300 * 9 ** k, 0.8, 8) * k ** 1.4, 0, 0.42, c)
    q = 0.0
    while q < d:  # a drum that doubles its pace
        f = q / d; x.add(tom(45 + 7 * f, 0.22), q, 0.2 + 0.5 * f, 0.4 * np.sin(q * 9)); q += beat / (1 if f < 0.3 else 2 if f < 0.6 else 4)
    y = x.b + 0.25 * conv(x.b, room); y *= np.clip((x.n - np.arange(x.n)) / (0.03 * SR), 0, 1) * np.clip(np.arange(x.n) / (0.2 * SR), 0, 1)
    write('music.match.riser', round_off(at(y, -20)), False)
def intro(vs=3.3, gate=5.7):
    x = Tape(gate + 1.6, False); room = hall(3.0, 5000)
    for m in (38, 45, 50): x.add(pad_note(m, vs + 0.2, 700, 0.3, 0.4), 0, 0.5)
    x.add(sub(38, vs, 0.1, 0.1), 0, 0.5); x.add(swell(vs, 200, 4200, 2.4), 0, 0.45)
    for c, off in ((-0.5, -8), (0.5, 9)):
        tm = tt(vs); k = tm / vs; ph = np.cumsum(hz(50) * 2 ** (k ** 2 + off / 1200)) / SR; x.add(sweep(2 * (ph % 1) - 1, 250 * 8 ** k, 0.8, 7) * k ** 1.6, 0, 0.4, c)
    for i, q in enumerate(np.cumsum([0, .55, .55, .5, .42, .34, .26, .2, .16, .12])): x.add(kick(95, 43, 0.35, 0.15), q, 0.4 + 0.05 * i)
    x.add(braam(38, 3.4), vs, 1.1); x.add(kick(120, 33, 1.3, 0.2), vs, 1.1); x.add(crash(), vs, 0.25)
    for m in (62, 65, 69): x.add(pad_note(m, gate - vs - 0.2, 1100, 0.15, 0.5), vs, 0.35)
    for i, m in enumerate((69, 74, 77, 76)): x.add(mallet(m, 0.9, 0.7), vs + 0.8 + i * 0.4, 0.5, 0.3 * (-1) ** i)
    x.add(swell(1.6, 300, 4800), gate - 1.6, 0.4); x.add(kick(130, 38, 0.8, 0.3), gate, 0.8)
    y = x.b + 0.3 * conv(np.pad(x.b, ((0, 0), (0, SR))), room)[:, :x.n]; y *= np.clip((x.n - np.arange(x.n)) / (1.2 * SR), 0, 1) ** 1.5
    write('music.intro', round_off(at(y, -17)), False)

if __name__ == '__main__':
    home(); one_shots(match_layers()); intro()
