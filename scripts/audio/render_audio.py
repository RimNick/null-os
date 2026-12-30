#!/usr/bin/env python3
"""
NULL audio pack renderer (0.3.6).

Renders every UI/match sound effect and the results music offline (all other music: render_music.py) (numpy), then encodes them to Ogg Vorbis with ffmpeg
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
SFX_LP = 7500      # Hz, gentle 4th-order knee (owner found a 4 kHz roll-off "too dull")
def soften(x, lp=SFX_LP):
    # Roll-off plus a mild 3 dB dip around 3 kHz, where the ear canal resonates and sounds feel "sharp".
    x = np.asarray(x, dtype=np.float64)
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    dip = 1 - 0.3 * np.exp(-0.5 * (np.log2(np.maximum(f, 1) / 3000) / 0.5) ** 2)
    x = np.fft.irfft(X * dip / (1 + (f / lp) ** 4), len(x))
    n = min(len(x), int(0.003 * SR)); x[:n] *= np.linspace(0, 1, n)
    return tail(x)

# 0.3.28 loudness levels. Every effect is matched by how loud it SOUNDS (K-weighted, loudest 100 ms), not by its peak
# sample, so a bright cue can no longer jump out of the mix. Three tiers; anything unlisted is "normal".
# Values are dBFS of the loudest 100 ms (before the player's own volume): about as loud as 0.3.27, and evened out.
SFX_LOUDNESS = {'faint': -24.0, 'quiet': -18.0, 'normal': -14.0, 'big': -12.0}
FAINT = {'ui.hover', 'ui.tab', 'ui.toggle.on', 'ui.toggle.off'}  # very frequent: kept well under everything else
QUIET = {'intro.rival', 'ui.navigate', 'ui.panel.close', 'social.message', 'emote.laugh', 'emote.easy', 'emote.cheer', 'emote.cash', 'emote.shock', 'emote.panic', 'emote.cry', 'emote.respect', 'order.submitted', 'order.cancelled', 'trade.entry', 'results.lp.modifier', 'match.countdown',
         'wire.headline', 'startup.flicker'}
BIG = {'bank.shut', 'intro.card', 'intro.versus', 'cosmetic.unlock', 'profile.level_up', 'match.found', 'match.live.start', 'match.prep.start', 'match.end', 'trade.exit.amethyst', 'trade.exit.gold',
       'results.victory', 'results.defeat', 'results.promotion', 'startup.wordmark', 'wire.big'}
def kweight(x):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    hp = 1 - 1 / (1 + (f / 60) ** 4); shelf = 1 + (10 ** (4 / 20) - 1) / (1 + (1500 / np.maximum(f, 1)) ** 2)
    return np.fft.irfft(X * hp * shelf, len(x))
def loudest(x):
    y = kweight(x) ** 2; w = int(0.1 * SR)
    m = np.max(np.convolve(y, np.ones(w) / w, 'valid')) if len(y) > w else y.mean()
    return 10 * np.log10(m + 1e-12)
def level(name, x):
    tier = 'faint' if name in FAINT else 'quiet' if name in QUIET else 'big' if name in BIG else 'normal'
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

# ---------------- UI (0.3.28: "Mallet" set) ----------------
# The owner picked the Mallet style by ear (2026-12-23): warm wooden marimba hits, bright and lively but rounded, so no
# shrill ringing. A marimba note is a sine fundamental plus fast-decaying 4th and 10th partials (the "wood" strike).
def marimba(f, d=0.5, damp=1.0):
    tt = t(d); k = damp
    x = (np.sin(2 * np.pi * f * tt) * np.exp(-tt * 9 * k) + 0.35 * np.sin(2 * np.pi * f * 4 * tt) * np.exp(-tt * 30 * k)
         + 0.15 * np.sin(2 * np.pi * f * 10 * tt) * np.exp(-tt * 60 * k))
    return x * env(len(tt), 0.002, d, 2)
def run(notes, step=0.07, d=0.6, damp=1.0, fall=0.9, rv=0.0):
    buf = np.zeros(int((step * len(notes) + d + 0.1) * SR))
    for i, m in enumerate(notes): place(buf, marimba(note(m), d, damp) * fall ** i, i * step)
    return reverb(buf, 1.0, rv) if rv else buf
def chord(notes, d=1.2, damp=0.6, gain=0.5): return sum(marimba(note(m), d, damp) for m in notes) * gain
def after(x, at, y): return mix(x, np.concatenate([np.zeros(int(at * SR)), y]))

# ---------------- Client sounds (0.3.33: League-style "hextech" set) ----------------
# The owner asked for client sounds in the spirit of a big competitive game's client (polished fantasy-tech): soft metal
# taps, airy whooshes, warm metallic bells, a swelling match-found pop and a heavy "lock-in". All original synthesis;
# no third-party audio is sampled or copied. Frequent cues (hover, tabs) are very short and quiet.
_hx_rng = np.random.default_rng(41)
def hx_bell(f, d=0.6, b=1.0): return fm_bell(f, d, 2.0, 0.9 * b, d)
def hx_air(d, lo=800, hi=3000, shape='swell'):
    n = _hx_rng.standard_normal(int(d * SR)); x = lp_fast(hp_fast(n, lo), hi); k = np.linspace(0, 1, len(n))
    e = {'swell': k ** 2 * np.exp(-np.maximum(k - 0.9, 0) * 40), 'puff': np.exp(-k * 8) * np.minimum(1, k * 40),
         'arc': np.sin(np.pi * k) ** 2, 'fall': (1 - k) ** 2 * np.minimum(1, k * 40)}[shape]
    return x * e
def hx_rise(d, f0, f1):
    tt = t(d); f = f0 * (f1 / f0) ** (tt / d); return np.sin(2 * np.pi * np.cumsum(f) / SR) * (tt / d) ** 2
def hx_impact(g=1.0): return mix(thump(0.35, 130, 40, g), 0.25 * g * hx_air(0.25, 200, 1200, 'puff'))
def hx_tap(f=1100, d=0.05, airy=0.25):
    return mix(0.6 * np.sin(2 * np.pi * f * t(d)) * env(int(d * SR), 0.001, d * 0.4, 5), airy * hx_air(d, 1500, 4000, 'puff'))
def a(at_s, x): return after(np.zeros(1), at_s, x)

def client_sfx():
    # Existing client cues
    write('ui.navigate', hx_tap(1100, 0.05))
    write('ui.confirm', mix(0.5 * thump(0.08, 220, 110, 1.0), 0.6 * hx_bell(note(76), 0.35), 0.3 * a(0.05, hx_bell(note(83), 0.3))))
    write('ui.error', mix(thump(0.08, 150, 80, 0.8), a(0.1, thump(0.1, 130, 70, 0.8)), 0.2 * hx_bell(note(50), 0.3, 0.5)))
    write('lobby.party.join', mix(0.6 * hx_air(0.45, 1200, 4000, 'arc'), a(0.15, 0.5 * hx_bell(note(79), 0.6)), a(0.25, 0.4 * hx_bell(note(86), 0.6))))
    # Find match / Ready: one sound (a solo click fires both; the engine drops lobby.find_match right after lobby.ready).
    play = reverb(mix(hx_impact(0.9), 0.5 * hx_air(0.35, 600, 2500, 'puff'), 0.45 * hx_bell(note(67), 0.9), 0.3 * hx_bell(note(74), 0.9)), 1.2, 0.25)
    write('lobby.ready', play); write('lobby.find_match', play)
    write('match.found', reverb(mix(0.5 * hx_air(0.6, 700, 3000, 'swell'), 0.4 * hx_rise(0.6, 330, 660), a(0.6, mix(hx_impact(1.0), 0.6 * hx_bell(note(72), 1.4), 0.45 * hx_bell(note(76), 1.4), 0.4 * hx_bell(note(79), 1.4), 0.25 * hx_bell(note(84), 1.2), 0.25 * hx_air(1.0, 2000, 5000, 'puff')))), 1.6, 0.3))
    write('match.accept', reverb(mix(hx_impact(1.2), 0.35 * hx_air(0.2, 300, 1500, 'puff'), 0.45 * a(0.02, hx_bell(note(67), 0.8)), 0.3 * a(0.04, hx_bell(note(79), 0.7))), 1.3, 0.25))
    # New client cues (0.3.33)
    write('ui.hover', hx_tap(1400, 0.025, 0.15))
    write('ui.tab', mix(hx_tap(900, 0.05, 0.35), 0.25 * hx_bell(note(81), 0.15, 0.5)))
    write('ui.panel.open', mix(0.6 * hx_air(0.22, 600, 3000, 'swell'), a(0.18, mix(0.4 * thump(0.08, 200, 100, 1.0), 0.35 * hx_bell(note(79), 0.3)))))
    write('ui.panel.close', mix(0.5 * hx_air(0.18, 500, 2200, 'fall'), 0.3 * thump(0.06, 180, 90, 1.0)))
    write('ui.toggle.on', mix(hx_tap(880, 0.04, 0.2), a(0.04, hx_tap(1320, 0.05, 0.1))))
    write('ui.toggle.off', mix(hx_tap(1320, 0.04, 0.2), a(0.04, hx_tap(880, 0.05, 0.1))))
    write('social.message', mix(0.5 * hx_bell(note(81), 0.35), a(0.08, 0.4 * hx_bell(note(76), 0.35))))
    write('social.invite', reverb(mix(0.4 * hx_air(0.3, 1200, 4000, 'arc'), 0.5 * hx_bell(note(72), 0.6), a(0.1, 0.45 * hx_bell(note(79), 0.6)), a(0.2, 0.4 * hx_bell(note(84), 0.5))), 1.0, 0.25))
    write('clan.action', reverb(mix(hx_impact(0.7), 0.5 * hx_bell(note(60), 0.9), 0.4 * hx_bell(note(67), 0.9)), 1.2, 0.25))
    write('queue.cancel', mix(0.5 * hx_air(0.25, 500, 2000, 'fall'), 0.4 * thump(0.1, 200, 80, 1.0), 0.3 * hx_bell(note(62), 0.3, 0.6)))
    write('cosmetic.equip', mix(0.5 * thump(0.1, 220, 100, 1.0), 0.5 * hx_air(0.12, 1000, 3500, 'puff'), 0.4 * hx_bell(note(74), 0.4)))
    write('cosmetic.unlock', reverb(mix(0.5 * hx_air(0.5, 800, 3500, 'swell'), a(0.5, mix(hx_impact(0.9), 0.5 * hx_bell(note(74), 1.0), 0.4 * hx_bell(note(78), 1.0), 0.35 * hx_bell(note(81), 1.0)))), 1.4, 0.3))
    write('profile.level_up', reverb(mix(0.4 * hx_rise(0.5, 260, 520), 0.4 * hx_air(0.5, 700, 3000, 'swell'), a(0.5, mix(hx_impact(1.0), 0.5 * hx_bell(note(67), 1.2), 0.45 * hx_bell(note(72), 1.2), 0.4 * hx_bell(note(76), 1.2), 0.3 * hx_bell(note(79), 1.0)))), 1.5, 0.3))
    # Startup (0.3.33): timed to the flickering-bulb intro. Flicker plays up to 3 times ~0.5 s apart, glow at ~2.05 s,
    # wordmark at ~2.5 s, screen ends ~4.25 s: every tail is kept short enough to finish before the lobby music.
    hum = 0.5 * np.sin(2 * np.pi * 120 * t(0.22)) * (0.6 + 0.4 * np.sin(2 * np.pi * 37 * t(0.22)))
    zap = lp_fast(hp_fast(noise(0.22) * (rng.random(int(0.22 * SR)) > 0.85), 600), 2400) * 0.5
    write('startup.flicker', tail(mix(hum, zap) * env(int(0.22 * SR), 0.004, 0.12, 3)))
    glow = mix(0.6 * hx_air(0.5, 300, 1800, 'swell'), 0.4 * sine(110, 0.9) * env(int(0.9 * SR), 0.3, 0.5, 3), a(0.45, 0.35 * hx_bell(note(67), 0.6)))
    write('startup.glow', tail(reverb(glow, 0.8, 0.25)[: int(1.4 * SR)], 0.2))
    mark = mix(hx_impact(1.0), 0.5 * hx_bell(note(60), 1.2), 0.4 * hx_bell(note(67), 1.2), 0.35 * a(0.08, hx_bell(note(72), 1.1)), 0.25 * a(0.16, hx_bell(note(79), 1.0)))
    write('startup.wordmark', tail(reverb(mark, 1.0, 0.25)[: int(1.6 * SR)], 0.3))

# ---------------- Emotes ----------------
# Wooden mallets and soft air, each with its own rhythm, so you can tell them apart without looking. Short (under 0.7 s),
# in the middle register and at the quiet level: with eight players they come often. Own noise generator, so adding or
# changing one never alters another file.
def emote_sfx():
    global _hx_rng
    keep = _hx_rng; _hx_rng = np.random.default_rng(77)
    def slide(f0, f1, d, k=7):
        tt = t(d); f = f0 * (f1 / f0) ** (tt / d); ph = 2 * np.pi * np.cumsum(f) / SR
        return (np.sin(ph) + 0.22 * np.sin(2 * ph)) * env(len(tt), 0.008, d, 2.2) * np.exp(-tt * k * 0.3)
    write('emote.laugh', mix(*[a(i * 0.085, marimba(note(m), 0.16, 1.8) * g) for i, (m, g) in enumerate([(72, 0.9), (69, 1.0), (72, 0.85), (69, 0.9), (67, 0.8)])]))
    write('emote.easy', mix(slide(note(62), note(67), 0.16), a(0.17, slide(note(67), note(60), 0.26)), a(0.42, 0.7 * marimba(note(60), 0.2, 1.6))))
    write('emote.cheer', mix(run([64, 67, 72], 0.055, 0.4, 1.2, 1.0), 0.25 * a(0.1, hx_air(0.3, 900, 2800, 'puff'))))
    write('emote.cash', mix(0.7 * marimba(note(76), 0.2, 1.5), a(0.07, 0.8 * hx_bell(note(79), 0.35, 0.6)), 0.3 * a(0.02, hx_air(0.08, 1200, 3000, 'puff'))))
    write('emote.shock', mix(0.8 * thump(0.12, 210, 90, 1.0), slide(note(60), note(72), 0.2) * 0.8))
    write('emote.panic', mix(*[a(i * 0.07, marimba(note([69, 65][i % 2]), 0.12, 2.2) * (1 - i * 0.06)) for i in range(7)]))
    write('emote.cry', mix(slide(note(67), note(63), 0.24), a(0.22, slide(note(64), note(57), 0.38))))
    write('emote.respect', mix(0.8 * marimba(note(67), 0.4, 1.0), a(0.11, marimba(note(71), 0.45, 1.0) * 0.8), 0.3 * thump(0.08, 180, 90, 1.0)))
    _hx_rng = keep

# ---------------- The face-off before a match ----------------
# Impacts and air, so they sit on top of the intro music. Anything with a pitch is a D or an A. Own noise generators,
# and rendered last, so changing one never alters another file.
def intro_sfx():
    global _hx_rng, rng
    keep = _hx_rng, rng; _hx_rng = np.random.default_rng(121); rng = np.random.default_rng(122)
    boom = lambda d, f0, f1, g: thump(d, f0, f1, g)
    write('intro.card', reverb(mix(0.5 * hx_air(0.16, 400, 2200, 'swell'), a(0.12, mix(boom(0.45, 140, 37, 1.0), 0.5 * hx_air(0.3, 180, 1500, 'puff')))), 1.0, 0.2))
    write('intro.slash', reverb(mix(0.9 * hx_air(0.34, 700, 4200, 'swell'), a(0.3, 0.7 * hx_air(0.5, 1500, 5200, 'fall')), a(0.3, 0.16 * hx_bell(note(81), 0.7, 1.6)), a(0.3, boom(0.25, 170, 60, 0.5))), 1.3, 0.28))
    write('intro.rival', mix(boom(0.2, 175, 62, 0.9), 0.4 * hx_air(0.14, 250, 1900, 'puff')))
    write('intro.versus', reverb(mix(boom(0.9, 125, 32, 1.3), a(0.03, boom(0.5, 90, 30, 0.8)), 0.75 * hx_air(0.55, 160, 2600, 'puff'), 0.16 * hx_bell(note(38), 1.6, 2.2), 0.09 * hx_bell(note(57), 1.4, 2.0)), 2.0, 0.34))
    write('intro.gates', reverb(mix(0.8 * hx_air(0.8, 250, 2600, 'arc'), 0.5 * boom(0.4, 110, 40, 1.0)), 1.2, 0.25))
    _hx_rng, rng = keep

# ---------------- Money into the Seasonal Bank ----------------
# Steel, paper and air. The riffle is one flick per note on the timetable in src/client/finish/vault-plan.ts (VAULT: 36
# notes over 1.4 s, ease 0.7), climbing a C major scale as the vault fills; the door then shuts on a C. No coins or
# slot-machine sounds. Own noise generators, so rendering these never alters another file.
def bank_sfx():
    global _hx_rng, rng
    keep = _hx_rng, rng; _hx_rng = np.random.default_rng(365); rng = np.random.default_rng(366)
    # The wheel ratchets round, the bolts draw back, the heavy door swings.
    ratchet = [a(i * 0.045, hx_tap(620 + 25 * i, 0.03, 0.3) * 0.5) for i in range(7)]
    write('bank.open', reverb(mix(*ratchet, a(0.33, mix(thump(0.16, 170, 65, 0.9), 0.35 * hx_air(0.09, 700, 2600, 'puff'))), a(0.36, 0.55 * hx_air(0.5, 250, 1700, 'arc')), a(0.42, 0.2 * hx_rise(0.4, 98, 147))), 0.9, 0.18))
    n, span, ease = 36, 1.4, 0.7
    scale = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84]
    buf = np.zeros(int((span + 0.7) * SR))
    for i in range(n):
        k = i / (n - 1); at_s = span * k ** ease
        place(buf, hx_air(0.045, 900, 3800, 'puff') * (0.7 + 0.3 * rng.random()), at_s)                   # paper
        place(buf, marimba(note(scale[int(k * (len(scale) - 1) + 0.5)]), 0.2, 1.7) * (0.3 + 0.25 * k), at_s)  # and its note
        if i % 4 == 0: place(buf, thump(0.06, 200, 110, 0.3), at_s)
    write('bank.pour', tail(reverb(buf, 0.7, 0.14), 0.05))
    bolts = [a(0.16 + i * 0.05, mix(thump(0.07, 260, 120, 0.45), 0.4 * hx_tap(780 - 60 * i, 0.04, 0.3))) for i in range(3)]
    ringing = [a(0.08 + i * 0.03, g * hx_bell(note(m), 1.3)) for i, (m, g) in enumerate([(60, 0.32), (67, 0.26), (72, 0.24), (76, 0.18)])]
    write('bank.shut', reverb(mix(thump(0.5, 140, 38, 1.2), 0.6 * hx_air(0.25, 160, 1600, 'puff'), *bolts, *ringing), 1.5, 0.26))
    _hx_rng, rng = keep

def sfx():
    # UI
    write('ui.navigate', marimba(note(79), 0.08, 1.6))
    write('ui.confirm', run([72, 79], 0.06, 0.35))
    write('ui.error', run([50, 49], 0.1, 0.2, 2.5))
    # Lobby / queue
    write('lobby.party.join', run([67, 74], 0.07, 0.4))
    write('lobby.ready', mix(thump(0.1, 200, 80, 0.5), run([64, 71, 76], 0.05, 0.4)))
    write('lobby.find_match', after(marimba(note(60), 0.4), 0.4, run([67, 72, 76], 0.09, 0.6)))
    write('match.found', mix(chord([48], 1.0, 0.8, 0.6), run([60, 64, 67, 72], 0.08, 0.7, rv=0.2)))
    write('match.accept', mix(thump(0.1, 220, 90, 0.5), run([72, 79], 0.05, 0.4)))
    # Match flow
    write('match.prep.start', reverb(mix(thump(0.4, 120, 45, 0.9), chord([48, 55], 1.4, 0.5, 0.6)), 1.4, 0.25))
    write('match.live.start', reverb(mix(thump(0.3, 160, 50, 0.8), run([55, 60, 64, 67, 72, 79], 0.05, 0.8)), 1.2, 0.22))
    write('match.final_minute', run([69, 69], 0.22, 0.3, 1.2, 1.0))
    write('match.countdown', marimba(note(72), 0.15, 1.3))
    write('match.end', reverb(run([72, 67, 60], 0.16, 1.2, 0.7, 0.95), 1.4, 0.25))
    # Orders (neutral)
    write('order.submitted', marimba(note(76), 0.07, 1.8))
    write('order.filled', run([72, 79], 0.06, 0.35))
    write('order.rejected', run([41, 41], 0.1, 0.18, 2.5, 1.0))
    write('order.cancelled', run([67, 62], 0.06, 0.25, 1.5))
    write('trade.entry', marimba(note(69), 0.15, 1.4))
    # Trade exits by TIER (quality of execution), not market direction: richer runs for better trades
    write('trade.exit.crimson', run([57, 53], 0.1, 0.35, 1.8))
    write('trade.exit.silver', marimba(note(69), 0.4))
    write('trade.exit.emerald', run([69, 74], 0.07, 0.5))
    write('trade.exit.amethyst', mix(thump(0.15, 170, 60, 0.4), run([69, 74, 78, 81], 0.06, 0.6, rv=0.15)))
    write('trade.exit.gold', mix(thump(0.25, 150, 50, 0.6), run([60, 64, 67, 72, 76, 79], 0.07, 0.8, rv=0.2), after(np.zeros(1), 0.42, chord([60, 67], 1.0, 0.6, 0.25))))
    # Market Wire: neutral cues only, the same for good and bad news. Big stories get a low hit and three equal knocks.
    write('wire.big', mix(thump(0.3, 150, 55, 0.8), run([67, 67, 67], 0.13, 0.35, 1.2, 1.0)))
    write('wire.headline', run([76, 76], 0.1, 0.2, 1.5, 0.8))
    # Results
    write('results.victory', reverb(mix(run([60, 64, 67, 72, 76, 79, 84], 0.07, 0.9), after(np.zeros(1), 0.5, chord([48, 60, 64, 67], 1.6, 0.5, 0.35))), 1.6, 0.25))
    write('results.defeat', reverb(run([64, 60, 55], 0.22, 1.0, 0.9, 0.95), 1.4, 0.25))
    write('results.lp.modifier', marimba(note(79), 0.07, 1.8))
    write('results.lp.total', run([72, 79], 0.07, 0.5))
    write('results.promotion', reverb(mix(run([60, 64, 67, 72, 76, 79, 84], 0.06, 1.0), after(np.zeros(1), 0.45, chord([48, 60, 67, 72], 1.8, 0.45, 0.35))), 1.6, 0.3))
    # Moments
    write('moment.streak', run([67, 72, 76], 0.05, 0.5))
    write('moment.high', run([72, 79, 84], 0.07, 0.6))
    write('moment.stop', marimba(note(55), 0.4, 1.4))
    write('moment.target', run([71, 76], 0.06, 0.5))
    write('moment.rank_up', run([64, 67, 72], 0.06, 0.5))
    write('moment.lead', mix(thump(0.15, 170, 60, 0.4), run([60, 67, 72, 79], 0.07, 0.6)))
    write('moment.rank_down', run([67, 62], 0.1, 0.4, 1.3))
    write('moment.close', run([69, 69], 0.18, 0.3, 1.2, 1.0))
    # Startup sounds: see client_sfx()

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
    # The home theme, match score and intro are in render_music.py.
    # Results: warm, resolved (C major, 76 bpm).
    loop(4, 76, [[48, 52, 55], [53, 57, 60], [45, 48, 52], [55, 59, 62]], arp=True, drums=False, fc=1200, name='music.results')

if __name__ == '__main__':
    what = os.environ.get('NULL_AUDIO', 'all')
    if what in ('all', 'sfx'): sfx(); client_sfx()  # client set overrides the Mallet menu cues
    if what in ('all', 'sfx', 'emotes'): emote_sfx()
    if what in ('all', 'music'): music()
    if what in ('all', 'sfx', 'intro'): intro_sfx()
    if what in ('all', 'sfx', 'bank'): bank_sfx()
