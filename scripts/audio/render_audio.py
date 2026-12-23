#!/usr/bin/env python3
"""
NULL audio pack renderer (0.3.6).

Renders every UI/match sound effect and three music loops offline (numpy), then encodes them to Ogg Vorbis with ffmpeg
into public/assets/audio/. Deterministic (fixed seeds), so re-running gives identical files.

These are original, studio-style rendered sounds made for NULL: layered transients, FM bells, filtered noise, a small
algorithmic reverb, and composed chord loops. They replace the 0.3.1 single-oscillator tones. They are still
in-house placeholders: commissioned or licensed audio can replace any file one-for-one (same name).

Rules kept (AGENTS.md / AUDIO_SPEC): Market Wire has ONE neutral cue; trade cues follow trade quality (tier), never a
bullish/bearish market reading.

Usage: python3 -I scripts/audio/render_audio.py [out_dir]
"""
import os, subprocess, sys, tempfile, wave
import numpy as np

SR = 44100
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'assets', 'audio')
rng = np.random.default_rng(36)

def t(d): return np.arange(int(d * SR)) / SR
def env(n, a=0.004, d=0.2, curve=4.0):
    x = np.arange(n) / SR
    att = np.clip(x / max(a, 1e-4), 0, 1)
    dec = np.exp(-np.maximum(x - a, 0) * curve / max(d, 1e-4))
    return att * dec
def note(m): return 440.0 * 2 ** ((m - 69) / 12)
def sine(f, d, ph=0): return np.sin(2 * np.pi * f * t(d) + ph)
def fm_bell(f, d, ratio=3.5, index=2.2, decay=0.9):
    tt = t(d)
    mod = np.sin(2 * np.pi * f * ratio * tt) * index * np.exp(-tt * 6)
    return np.sin(2 * np.pi * f * tt + mod) * env(len(tt), 0.002, decay, 3.0)
def pluck(f, d, bright=0.6):
    tt = t(d)
    s = sum((1 / k ** (1.6 - bright)) * np.sin(2 * np.pi * f * k * tt) * np.exp(-tt * (3 + k * 2.5)) for k in range(1, 7))
    return s * env(len(tt), 0.002, d, 2.5)
def noise(d): return rng.standard_normal(int(d * SR))
def onepole_lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR); y = np.zeros_like(x); acc = 0.0
    for i in range(len(x)): acc = (1 - a) * x[i] + a * acc; y[i] = acc
    return y
def lp_fast(x, fc):
    # FFT brick-ish low-pass with soft knee (fast for long buffers).
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= 1 / (1 + (f / fc) ** 4)
    return np.fft.irfft(X, len(x))
def hp_fast(x, fc):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= 1 - 1 / (1 + (f / max(fc, 1)) ** 4)
    return np.fft.irfft(X, len(x))
def reverb(x, size=1.2, mix=0.25, damp=5000):
    ir_len = int(size * SR)
    ir = rng.standard_normal(ir_len) * np.exp(-np.arange(ir_len) / SR * (6.9 / size))
    ir = lp_fast(ir, damp)
    n = len(x) + ir_len
    y = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(ir, n), n)
    y = y / (np.max(np.abs(y)) + 1e-9) * np.max(np.abs(x))
    out = np.zeros(n); out[:len(x)] += x * (1 - mix); out += y * mix
    return out
def place(buf, sig, at):
    i = int(at * SR); j = min(len(buf), i + len(sig)); buf[i:j] += sig[: j - i]; return buf
def click(d=0.03, fc=6000, gain=0.6):
    # 0.3.28: a rounded "tok" instead of a hiss tick. The noise burst is band-limited to ~0.6-2.4 kHz (fc only nudges
    # where in that band it sits), with a 1.5 ms attack, so menu and order clicks stay crisp without the needle-like top.
    n = noise(d) * env(int(d * SR), 0.0015, d * 0.5, 6)
    lo = min(max(fc / 4, 500), 1200)
    return lp_fast(hp_fast(n, lo), 2400) * gain
def norm(x, peak=0.8):
    m = np.max(np.abs(x)) + 1e-9; return x / m * peak
def mix(*xs):
    n = max(len(x) for x in xs); out = np.zeros(n)
    for x in xs: out[:len(x)] += x
    return out
def tail(x, d=0.02):
    n = int(d * SR); x = x.copy(); x[-n:] *= np.linspace(1, 0, n); return x

# 0.3.26 "softer" pass (owner: sounds were piercing, worst on a big-profit sale and the Ready button).
# Every effect goes through soften(): a warm low-pass that takes the edge off the 3-6 kHz band the ear is most sensitive
# to, a short fade-in so nothing starts with a click, and a lower overall level. Music is softened in loop() instead.
SFX_LP = 4000      # Hz, gentle 4th-order knee
def soften(x, lp=SFX_LP):
    # 0.3.28: low-pass plus a ~7 dB dip around 3 kHz, where the ear canal resonates and sounds feel "sharp".
    x = np.asarray(x, dtype=np.float64)
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    dip = 1 - 0.55 * np.exp(-0.5 * (np.log2(np.maximum(f, 1) / 3000) / 0.6) ** 2)
    x = np.fft.irfft(X * dip / (1 + (f / lp) ** 4), len(x))
    n = min(len(x), int(0.004 * SR)); x[:n] *= np.linspace(0, 1, n)
    return x

# 0.3.28 loudness levels. Every effect is matched by how loud it SOUNDS (K-weighted, loudest 100 ms), not by its peak
# sample, so a bright cue can no longer jump out of the mix. Three tiers; anything unlisted is "normal".
# Values are dBFS of the loudest 100 ms (before the player's own volume), about 4 to 5 dB below 0.3.27.
SFX_LOUDNESS = {'quiet': -23.0, 'normal': -18.0, 'big': -16.0}
QUIET = {'ui.navigate', 'order.submitted', 'order.cancelled', 'trade.entry', 'results.lp.modifier', 'match.countdown',
         'wire.headline', 'startup.flicker'}
BIG = {'match.found', 'match.live.start', 'match.prep.start', 'match.end', 'trade.exit.amethyst', 'trade.exit.gold',
       'results.victory', 'results.defeat', 'results.promotion', 'startup.wordmark'}
def kweight(x):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    hp = 1 - 1 / (1 + (f / 60) ** 4); shelf = 1 + (10 ** (4 / 20) - 1) / (1 + (1500 / np.maximum(f, 1)) ** 2)
    return np.fft.irfft(X * hp * shelf, len(x))
def loudest(x):
    y = kweight(x) ** 2; w = int(0.1 * SR)
    m = np.max(np.convolve(y, np.ones(w) / w, 'valid')) if len(y) > w else y.mean()
    return 10 * np.log10(m + 1e-12)
def level(name, x):
    tier = 'quiet' if name in QUIET else 'big' if name in BIG else 'normal'
    x = x * 10 ** ((SFX_LOUDNESS[tier] - loudest(x)) / 20)
    # Soft limiter: peaks above -3 dBFS are rounded off rather than clipped.
    c = 10 ** (-3 / 20)
    return np.where(np.abs(x) > c * 0.8, np.sign(x) * (c * 0.8 + c * 0.2 * np.tanh((np.abs(x) - c * 0.8) / (c * 0.2))), x)

def write(name, x, stereo=False, peak=0.8, q='5'):
    os.makedirs(OUT, exist_ok=True)
    x = np.asarray(x, dtype=np.float64)
    if name.startswith('music.'): x = norm(x, peak)
    else: x = level(name, soften(x))  # peak= is ignored for effects since 0.3.28; level() sets loudness
    if stereo and x.ndim == 1: x = np.stack([x, x], 1)
    data = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f: tmp = f.name
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(2 if data.ndim == 2 else 1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(data.tobytes())
    out = os.path.join(OUT, f'{name}.ogg')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-c:a', 'libvorbis', '-q:a', q, out], check=True)
    os.unlink(tmp)
    print('wrote', out)

def thump(d=0.12, f0=190, f1=70, gain=1.0):
    # Punchy low hit (pitch drop) that gives a cue game-like weight without adding treble.
    tt = t(d); f = f1 + (f0 - f1) * np.exp(-tt * 40)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(tt), 0.001, d * 0.7, 4)
    return (body + lp_fast(click(d, 300, 0.3), 2500)) * gain

def chime(notes, step=0.07, d=0.9, ratio=3.5, index=1.6, rv=0.22, gain=1.0):
    # 0.3.26: rounder bells. Harmonic ratio (no clangy 3.0/3.5), half the FM brightness, and anything above C6
    # drops an octave so no chime sits in the shrill register.
    ratio = min(ratio, 2.0); index *= 0.7
    buf = np.zeros(int((len(notes) * step + d + 0.6) * SR))
    for i, m in enumerate(notes):
        m = m - 12 if m > 84 else m
        place(buf, fm_bell(note(m), d, ratio, index) * (0.85 ** i) * gain, i * step)
    return tail(reverb(buf, 1.0, rv))

# ---------------- UI ----------------
def sfx():
    write('ui.navigate', tail(mix(click(0.025, 1500, 0.25), 0.25 * sine(900, 0.03) * env(int(0.03 * SR), 0.003, 0.012, 5))), peak=0.3)
    write('ui.confirm', chime([72, 79], 0.05, 0.4, 2.0, 0.8, 0.15), peak=0.42)
    e = np.concatenate([pluck(note(50), 0.12, 0.2), pluck(note(49), 0.18, 0.2)])
    write('ui.error', tail(lp_fast(e, 1800)), peak=0.5)
    # Lobby / queue
    write('lobby.party.join', chime([72, 79], 0.06, 0.6, 2.0, 1.0, 0.2), peak=0.55)
    write('lobby.ready', mix(thump(0.12, 200, 80, 0.7), chime([64, 71, 76], 0.05, 0.45, 2.0, 0.9, 0.2)), peak=0.6)
    sw = noise(0.5) * env(int(0.5 * SR), 0.25, 0.25, 3)
    # 0.3.27: the Play / Find Match whoosh was the loudest effect in the game; now a dark, quiet breath and a low bell.
    write('lobby.find_match', tail(reverb(lp_fast(sw, 1600) * 0.4 + np.concatenate([np.zeros(int(0.3 * SR)), thump(0.15, 170, 60, 0.6) + fm_bell(note(72), 0.15, 2.0, 0.7)[: int(0.15 * SR)], fm_bell(note(79), 0.6, 2.0, 0.7)])[: len(sw)], 0.8, 0.3)), peak=0.5)
    write('match.found', mix(thump(0.2, 160, 55, 0.8), chime([67, 72, 76, 79], 0.085, 1.2, 2.0, 1.2, 0.3)), peak=0.6)
    write('match.accept', mix(thump(0.1, 220, 90, 0.6), chime([72, 79], 0.05, 0.55, 2.0, 0.8, 0.2)), peak=0.58)
    # Match flow
    boom = sine(55, 1.2) * env(int(1.2 * SR), 0.002, 0.8, 3) + 0.4 * lp_fast(noise(1.2), 300) * env(int(1.2 * SR), 0.001, 0.3, 4)
    write('match.prep.start', tail(reverb(boom + 0.5 * np.pad(chime([60, 67], 0.1, 0.9, 2.0, 0.8, 0.0), (0, 0))[: len(boom)], 1.6, 0.3)), peak=0.7)
    rise = noise(1.0) * np.linspace(0, 1, SR) ** 2
    hit = np.zeros(int(1.8 * SR)); place(hit, lp_fast(rise, 3000) * 0.4, 0); place(hit, chime([67, 72, 79, 84], 0.04, 1.2, 3.0, 1.6, 0.0), 0.95); place(hit, sine(65.4, 0.8) * env(int(0.8 * SR), 0.002, 0.5, 3), 0.95)
    write('match.live.start', tail(reverb(hit, 1.4, 0.25)), peak=0.6)
    pulse = np.zeros(int(0.9 * SR))
    for i in range(2): place(pulse, sine(440, 0.12) * env(int(0.12 * SR), 0.003, 0.1, 3) + 0.3 * sine(880, 0.12) * env(int(0.12 * SR), 0.003, 0.08, 3), i * 0.22)
    write('match.final_minute', tail(reverb(pulse, 0.8, 0.2)), peak=0.55)
    write('match.countdown', tail(mix(click(0.02, 2000, 0.3), thump(0.06, 260, 140, 0.4), sine(659, 0.08) * env(int(0.08 * SR), 0.003, 0.05, 4))), peak=0.45)
    write('match.end', tail(reverb(np.concatenate([fm_bell(note(72), 0.25, 2.0, 1.0), fm_bell(note(67), 0.25, 2.0, 1.0), fm_bell(note(60), 1.2, 2.0, 1.0)]), 1.6, 0.3)), peak=0.45)
    # Orders (neutral)
    write('order.submitted', tail(mix(click(0.02, 4000, 0.5), 0.4 * sine(740, 0.05) * env(int(0.05 * SR), 0.003, 0.03, 4))), peak=0.4)
    f = np.zeros(int(0.35 * SR)); place(f, click(0.015, 5000, 0.6), 0); place(f, fm_bell(note(79), 0.3, 1.0, 0.3) * 0.6, 0.01); place(f, fm_bell(note(84), 0.25, 1.0, 0.3) * 0.4, 0.05)
    write('order.filled', tail(reverb(f, 0.5, 0.15)), peak=0.5)
    write('order.rejected', tail(lp_fast(np.concatenate([pluck(note(41), 0.09, 0.1), pluck(note(41), 0.16, 0.1)]), 1200)), peak=0.45)
    write('order.cancelled', tail(lp_fast(np.concatenate([pluck(note(67), 0.06, 0.3), pluck(note(62), 0.12, 0.3)]), 4000)), peak=0.35)
    write('trade.entry', tail(mix(click(0.015, 3000, 0.4), 0.5 * pluck(note(69), 0.15, 0.3))), peak=0.35)
    # Trade exits by TIER (quality of execution), not market direction
    write('trade.exit.crimson', tail(reverb(lp_fast(np.concatenate([pluck(note(57), 0.12, 0.2), pluck(note(53), 0.4, 0.2)]), 2500), 0.6, 0.15)), peak=0.45)
    write('trade.exit.silver', tail(reverb(pluck(note(69), 0.5, 0.25), 0.6, 0.15)), peak=0.45)
    write('trade.exit.emerald', mix(thump(0.14, 190, 70, 0.5), chime([69, 74], 0.07, 0.6, 2.0, 0.9, 0.18)), peak=0.55)
    write('trade.exit.amethyst', mix(thump(0.18, 170, 60, 0.6), chime([69, 74, 78], 0.06, 0.8, 2.0, 1.0, 0.22)), peak=0.6)
    gold = chime([67, 71, 74, 79], 0.07, 1.2, 2.0, 1.0, 0.3)
    swell = sum(sine(note(m), len(gold) / SR) for m in (55, 62, 67)) * env(len(gold), 0.08, 0.9, 3) * 0.12
    g = mix(gold + swell, thump(0.25, 150, 50, 0.9)); write('trade.exit.gold', tail(g), peak=0.68)
    # Market Wire: ONE neutral cue for every headline
    w = np.zeros(int(0.45 * SR)); place(w, sine(880, 0.06) * env(int(0.06 * SR), 0.004, 0.04, 4), 0); place(w, sine(880, 0.06) * env(int(0.06 * SR), 0.004, 0.04, 4), 0.09)
    write('wire.headline', tail(reverb(w, 0.5, 0.2)), peak=0.35)
    # Results
    write('results.victory', tail(reverb(np.concatenate([chime([60, 64, 67], 0.06, 0.3, 2.0, 1.0, 0.0)[: int(0.3 * SR)], chime([67, 72, 76, 79, 84], 0.08, 1.8, 2.0, 1.2, 0.0)]), 1.8, 0.3)), peak=0.5)
    write('results.defeat', tail(reverb(lp_fast(np.concatenate([pluck(note(64), 0.35, 0.3), pluck(note(60), 0.35, 0.3), pluck(note(55), 1.2, 0.3)]), 2500), 1.6, 0.3)), peak=0.6)
    write('results.lp.modifier', tail(mix(click(0.012, 5000, 0.4), 0.4 * sine(880, 0.04) * env(int(0.04 * SR), 0.001, 0.02, 4))), peak=0.3)
    write('results.lp.total', chime([72, 79], 0.07, 0.7, 2.0, 1.0, 0.2), peak=0.55)
    write('results.promotion', chime([60, 64, 67, 72, 76, 79], 0.08, 1.8, 2.0, 1.2, 0.3), peak=0.62)
    # Moments
    write('moment.streak', chime([67, 72, 76], 0.06, 0.7, 2.0, 1.0, 0.2), peak=0.45)
    write('moment.high', chime([72, 79], 0.08, 0.8, 2.0, 1.0, 0.25), peak=0.45)
    write('moment.stop', tail(reverb(lp_fast(pluck(note(55), 0.5, 0.2), 2000), 0.6, 0.15)), peak=0.45)
    write('moment.target', chime([71, 76], 0.06, 0.7, 2.0, 1.0, 0.2), peak=0.45)
    write('moment.rank_up', chime([76, 79, 84], 0.06, 0.8, 2.0, 1.0, 0.22), peak=0.55)
    write('moment.lead', chime([72, 79, 84], 0.07, 0.9, 3.0, 1.4, 0.25), peak=0.45)
    write('moment.rank_down', tail(reverb(lp_fast(np.concatenate([pluck(note(67), 0.1), pluck(note(62), 0.35)]), 3000), 0.6, 0.15)), peak=0.4)
    write('moment.close', tail(reverb(np.concatenate([sine(440, 0.1) * env(int(0.1 * SR), 0.003, 0.08, 3), np.zeros(int(0.08 * SR)), sine(440, 0.1) * env(int(0.1 * SR), 0.003, 0.08, 3)]), 0.6, 0.2)), peak=0.45)
    # Startup
    write('startup.flicker', tail(lp_fast(hp_fast(noise(0.25) * (rng.random(int(0.25 * SR)) > 0.7), 500), 1600) * 0.4), peak=0.3)  # 0.3.28: crackle filtered after gating, so no hiss
    write('startup.glow', tail(reverb(lp_fast(noise(1.2), 600) * env(int(1.2 * SR), 0.6, 0.6, 3) + 0.4 * sine(110, 1.2) * env(int(1.2 * SR), 0.6, 0.6, 3), 1.5, 0.3)), peak=0.5)
    write('startup.wordmark', chime([60, 67, 72, 79], 0.09, 1.6, 2.0, 1.2, 0.35), peak=0.5)

# ---------------- Music ----------------
def saw(f, d, voices=3, detune=0.008):
    tt = t(d); s = np.zeros_like(tt)
    for v in range(voices):
        ff = f * (1 + detune * (v - (voices - 1) / 2))
        ph = rng.random()
        s += 2 * ((tt * ff + ph) % 1.0) - 1
    return s / voices
def pad_chord(ms, d, fc=1200):
    s = sum(saw(note(m), d) for m in ms)
    s = lp_fast(s, fc)
    n = len(s); a = int(0.6 * SR); r = int(0.8 * SR)
    e = np.ones(n); e[:a] = np.linspace(0, 1, a); e[-r:] = np.linspace(1, 0, r)
    return s * e
def kick(d=0.45):
    tt = t(d); f = 120 * np.exp(-tt * 18) + 45
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(tt), 0.001, 0.3, 4)
def hat(d=0.06): return hp_fast(noise(d), 6000) * env(int(d * SR), 0.0005, d * 0.6, 6)
def loop(bars, bpm, chords, arp=True, drums=True, fc=1400, name='', bass=True, swing=0.0):
    beat = 60 / bpm; bar = beat * 4; L = int(bars * bar * SR)
    L2 = L + int(2 * SR)
    mixL = np.zeros(L2); mixR = np.zeros(L2)
    for i in range(bars):
        ch = chords[i % len(chords)]
        p = pad_chord(ch, bar + 0.8, fc * 0.75) * 0.22
        place(mixL, p, i * bar); place(mixR, np.roll(p, 220), i * bar)
        if bass:
            for b in range(4 if drums else 2):
                bl = pluck(note(ch[0] - 12), beat * (1 if drums else 2) * 0.95, 0.3) * 0.35
                at = i * bar + b * beat * (1 if drums else 2)
                place(mixL, bl, at); place(mixR, bl, at)
        if arp:
            seq = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[1] + 12, ch[2], ch[1] + 12, ch[0] + 12, ch[2]]  # 0.3.26: an octave lower at the top
            for k in range(8):
                at = i * bar + k * beat / 2 + (swing * beat / 2 if k % 2 else 0)
                pl = pluck(note(seq[k]), 0.35, 0.35) * 0.10
                (place(mixL, pl * 1.0, at), place(mixR, pl * 0.6, at)) if k % 2 == 0 else (place(mixL, pl * 0.6, at), place(mixR, pl * 1.0, at))
        if drums:
            for b in range(4):
                place(mixL, kick() * 0.5, i * bar + b * beat); place(mixR, kick() * 0.5, i * bar + b * beat)
                hh = lp_fast(hat(), 9000) * 0.05
                place(mixL, hh, i * bar + b * beat + beat / 2); place(mixR, hh * 0.8, i * bar + b * beat + beat / 2)
    # Wrap the tail into the start so the loop is seamless.
    mixL[: L2 - L] += mixL[L:]; mixR[: L2 - L] += mixR[L:]
    mixL = mixL[:L]; mixR = mixR[:L]
    wetL = reverb(mixL, 2.2, 0.28)[:L]; wetR = reverb(mixR, 2.3, 0.28)[:L]
    wetL = lp_fast(wetL, 3500); wetR = lp_fast(wetR, 3500)  # 0.3.26: take the fizz off the top
    st = np.stack([wetL, wetR], 1)
    write(name, st, peak=0.5, q='4')

def music():
    # Lobby: calm, spacious (A minor-ish, 84 bpm, no drums).
    loop(8, 84, [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], arp=True, drums=False, fc=1000, name='music.lobby', swing=0.1)
    # Match: focused pulse (D minor, 104 bpm).
    loop(8, 104, [[50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55]], arp=True, drums=True, fc=1500, name='music.match')
    # Results: warm, resolved (C major, 76 bpm).
    loop(4, 76, [[48, 52, 55], [53, 57, 60], [45, 48, 52], [55, 59, 62]], arp=True, drums=False, fc=1200, name='music.results')

if __name__ == '__main__':
    what = os.environ.get('NULL_AUDIO', 'all')
    if what in ('all', 'sfx'): sfx()
    if what in ('all', 'music'): music()
