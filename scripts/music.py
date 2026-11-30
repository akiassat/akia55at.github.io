"""Background music bed for the Shorts, synthesized from scratch (no samples, so no copyright claims).
Usage: python3 music.py OUT.wav SECONDS SEED
A soft, warm lo-fi loop: electric-piano chords, a round bass, a gentle kick and brushed hats.
The seed picks the key, progression and tempo, so each day's Short gets a different bed (no duplicate audio)."""
import sys, wave
import numpy as np

out, secs, seed = sys.argv[1], float(sys.argv[2]), int(sys.argv[3])
rng = np.random.default_rng(seed)
SR = 44100
n = int(SR * (secs + 1.0))
mix = np.zeros((n, 2), dtype=np.float64)

bpm = float(rng.choice([82, 86, 90, 94]))
beat = 60.0 / bpm
root = int(rng.choice([0, 2, 3, 5, 7, 8, 10])) + 48  # MIDI note of the key's tonic (C3..Bb3)
PROGS = [  # scale degrees as (semitone offset, chord quality)
    [(0, "maj7"), (9, "min7"), (5, "maj7"), (7, "dom7")],
    [(2, "min7"), (7, "dom7"), (0, "maj7"), (9, "min7")],
    [(5, "maj7"), (4, "min7"), (2, "min7"), (0, "maj7")],
    [(0, "maj7"), (4, "min7"), (5, "maj7"), (7, "sus")],
]
prog = PROGS[int(rng.integers(len(PROGS)))]
SHAPES = {"maj7": [0, 4, 7, 11], "min7": [0, 3, 7, 10], "dom7": [0, 4, 7, 10], "sus": [0, 5, 7, 10]}
hz = lambda m: 440.0 * 2 ** ((m - 69) / 12.0)


def add(sig, start, pan=0.0, gain=1.0):
    i = int(start * SR)
    if i >= n:
        return
    sig = sig[: n - i] * gain
    mix[i : i + len(sig), 0] += sig * (1 - pan) * 0.5 ** 0.5 * 1.2
    mix[i : i + len(sig), 1] += sig * (1 + pan) * 0.5 ** 0.5 * 1.2


def epiano(freq, dur):
    t = np.arange(int(SR * dur)) / SR
    env = np.exp(-t * 2.2) * (1 - np.exp(-t * 400))
    tone = np.sin(2 * np.pi * freq * t) + 0.25 * np.sin(2 * np.pi * 2 * freq * t) * np.exp(-t * 6) \
        + 0.08 * np.sin(2 * np.pi * 3.01 * freq * t) * np.exp(-t * 9)
    trem = 1 + 0.06 * np.sin(2 * np.pi * 4.5 * t)
    return tone * env * trem


def bass(freq, dur):
    t = np.arange(int(SR * dur)) / SR
    env = np.minimum(1, t * 60) * np.exp(-t * 1.6)
    return (np.sin(2 * np.pi * freq * t) + 0.15 * np.sin(2 * np.pi * 2 * freq * t)) * env


def kick():
    t = np.arange(int(SR * 0.35)) / SR
    f = 50 + 70 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)


def hat():
    t = np.arange(int(SR * 0.06)) / SR
    noise = rng.standard_normal(len(t))
    noise = np.diff(noise, prepend=0)  # crude high-pass
    return noise * np.exp(-t * 70) * 0.5


bar = beat * 4
t0, k = 0.0, 0
while t0 < secs + 0.5:
    off, q = prog[k % len(prog)]
    notes = [root + off + s for s in SHAPES[q]]
    # Chord: soft block on beat 1, then a lazy broken arpeggio.
    for j, m in enumerate(notes):
        add(epiano(hz(m + 12), bar * 1.1), t0 + j * 0.012, pan=(j - 1.5) * 0.25, gain=0.13)
    for j, step in enumerate([1.5, 2.5, 3.25]):
        m = notes[int(rng.integers(1, 4))] + 12 + (12 if rng.random() < 0.3 else 0)
        add(epiano(hz(m), beat * 1.5), t0 + step * beat, pan=float(rng.uniform(-0.5, 0.5)), gain=0.07)
    add(bass(hz(root + off - 12), beat * 2), t0, gain=0.32)
    add(bass(hz(root + off - 12 + (7 if rng.random() < 0.5 else 0)), beat * 1.5), t0 + 2.5 * beat, gain=0.22)
    for b in range(4):
        if b in (0, 2) or (b == 3 and rng.random() < 0.3):
            add(kick(), t0 + b * beat + (0.5 * beat if b == 3 else 0), gain=0.28)
        add(hat(), t0 + (b + 0.5) * beat + float(rng.uniform(0, 0.012)), pan=0.3, gain=0.05)
        if rng.random() < 0.5:
            add(hat(), t0 + (b + 0.75) * beat, pan=0.3, gain=0.025)
    t0 += bar
    k += 1

# Warmth: gentle low-pass, a touch of vinyl-style noise, fades, then normalize.
a = 0.35
for c in range(2):
    y = np.empty(n)
    acc = 0.0
    x = mix[:, c]
    # vectorized one-pole low-pass via lfilter-like cumulative approach (chunked for speed)
    y = np.zeros(n)
    prev = 0.0
    step = 4096
    for s in range(0, n, step):
        seg = x[s : s + step]
        out_seg = np.empty(len(seg))
        for i2, v in enumerate(seg):
            prev += a * (v - prev)
            out_seg[i2] = prev
        y[s : s + step] = out_seg
    mix[:, c] = y
mix += rng.standard_normal((n, 2)) * 0.002
mix = mix[: int(SR * secs)]
fade_in, fade_out = int(SR * 0.4), int(SR * 1.2)
mix[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
mix[-fade_out:] *= np.linspace(1, 0, fade_out)[:, None]
mix /= max(1e-9, np.abs(mix).max()) / 0.8
with wave.open(out, "wb") as wf:
    wf.setnchannels(2)
    wf.setsampwidth(2)
    wf.setframerate(SR)
    wf.writeframes((mix * 32767).astype("<i2").tobytes())
