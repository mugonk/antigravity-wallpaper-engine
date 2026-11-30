#!/usr/bin/env python3
"""
Synthesize an original 34.0s 48kHz stereo Liquid Glass electronic soundtrack
and synced UI SFX for the Antigravity Wallpaper Engine promo video.
Pure NumPy + standard library wave — zero external audio dependencies.
"""
from __future__ import annotations

import math
import sys
import wave
from pathlib import Path
import numpy as np

SR = 48000
DURATION = 40.0
N = int(SR * DURATION)
BPM = 120.0
BEAT = 60.0 / BPM  # 0.5s


def midi_to_hz(m: float) -> float:
    return 440.0 * (2.0 ** ((m - 69.0) / 12.0))


def lowpass_1pole(x: np.ndarray, cutoff_hz: float) -> np.ndarray:
    """Fast vectorized single-pole low-pass via FFT for lush analog warmth."""
    freqs = np.fft.rfftfreq(len(x), d=1.0 / SR)
    H = 1.0 / np.sqrt(1.0 + (freqs / max(20.0, cutoff_hz)) ** 4)
    return np.fft.irfft(np.fft.rfft(x) * H, n=len(x))


def add_stereo_delay(L: np.ndarray, R: np.ndarray, delay_s: float = 0.375, fb: float = 0.32, mix: float = 0.28):
    """Ping-pong style stereo delay for crystalline spatial glass depth."""
    d = int(SR * delay_s)
    outL = L.copy()
    outR = R.copy()
    tapL = L.copy()
    tapR = R.copy()
    gain = mix
    for _ in range(4):
        shiftedL = np.zeros_like(L)
        shiftedR = np.zeros_like(R)
        if d < N:
            shiftedL[d:] = tapR[:-d] * gain
            shiftedR[d:] = tapL[:-d] * gain
        outL += shiftedL
        outR += shiftedR
        tapL, tapR = shiftedL, shiftedR
        gain *= fb
    return outL, outR


def synth_pad(L: np.ndarray, R: np.ndarray):
    """Lush wide Cmaj9 -> Am9 -> Fmaj9 -> G6/9 liquid-glass ambient synth pad."""
    chords = [
        [48, 55, 59, 62, 64, 67],  # Cmaj9
        [45, 52, 55, 59, 60, 64],  # Am9
        [41, 48, 52, 55, 57, 60],  # Fmaj9
        [43, 50, 55, 57, 59, 62],  # G6/9
    ]
    bar = 4.0 * BEAT  # 2.0s per chord
    t_full = np.arange(N, dtype=np.float64) / SR
    padL = np.zeros(N, dtype=np.float64)
    padR = np.zeros(N, dtype=np.float64)

    num_bars = int(math.ceil(DURATION / bar))
    for bi in range(num_bars):
        t0 = bi * bar
        t1 = min(DURATION, (bi + 1) * bar + 0.35)
        i0 = int(t0 * SR)
        i1 = min(N, int(t1 * SR))
        if i1 <= i0:
            continue
        seg_t = np.arange(i1 - i0, dtype=np.float64) / SR
        dur = (i1 - i0) / SR

        # Smooth crossfade envelope
        atk = np.clip(seg_t / 0.38, 0.0, 1.0) ** 1.5
        rel = np.clip((dur - seg_t) / 0.45, 0.0, 1.0) ** 1.5
        env = atk * rel

        notes = chords[bi % len(chords)]
        chL = np.zeros_like(seg_t)
        chR = np.zeros_like(seg_t)
        for ni, m in enumerate(notes):
            f = midi_to_hz(m)
            # Detuned pair for stereo width
            p1 = 2.0 * np.pi * (f * 0.9975) * seg_t + ni * 0.7
            p2 = 2.0 * np.pi * (f * 1.0025) * seg_t + ni * 1.3
            # Warm triangle + soft sine harmonic blend
            w1 = 0.65 * np.sin(p1) + 0.25 * np.sin(2 * p1) + 0.10 * np.sin(3 * p1)
            w2 = 0.65 * np.sin(p2) + 0.25 * np.sin(2 * p2) + 0.10 * np.sin(3 * p2)
            pan = 0.25 + 0.5 * (ni / max(1, len(notes) - 1))
            chL += (w1 * (1 - pan * 0.4) + w2 * (pan * 0.4)) / len(notes)
            chR += (w2 * (1 - pan * 0.4) + w1 * (pan * 0.4)) / len(notes)

        # Gentle sidechain breathing pump during rhythmic sections (4.5s - 30.0s)
        padL[i0:i1] += chL * env * 0.36
        padR[i0:i1] += chR * env * 0.36

    # Warmth filter + gentle energy curve across the promo
    padL = lowpass_1pole(padL, 1950.0)
    padR = lowpass_1pole(padR, 1950.0)
    sidechain = 1.0 - 0.22 * np.exp(-((t_full % BEAT) / 0.11)) * ((t_full >= 4.5) & (t_full <= 36.5))
    L += padL * sidechain
    R += padR * sidechain


def synth_bass(L: np.ndarray, R: np.ndarray):
    """Deep smooth sub bass following chord roots."""
    roots = [36, 33, 29, 31]  # C2, A1, F1, G1
    bar = 4.0 * BEAT
    for bi in range(2, 18):  # 4.0s to 36.0s
        t0 = bi * bar
        i0 = int(t0 * SR)
        i1 = min(N, int((t0 + bar) * SR))
        if i1 <= i0:
            continue
        seg_t = np.arange(i1 - i0, dtype=np.float64) / SR
        f = midi_to_hz(roots[bi % len(roots)])
        env = np.clip(seg_t / 0.05, 0.0, 1.0) * np.clip((bar - seg_t) / 0.08, 0.0, 1.0)
        wave_b = (0.82 * np.sin(2 * np.pi * f * seg_t) + 0.18 * np.sin(4 * np.pi * f * seg_t)) * env
        gain = 0.24 if bi < 17 else 0.16
        L[i0:i1] += wave_b * gain
        R[i0:i1] += wave_b * gain


def synth_crystal_arp(L: np.ndarray, R: np.ndarray):
    """Crystalline liquid-glass FM bell arpeggio."""
    arp_patterns = [
        [72, 76, 79, 83, 86, 83, 79, 76],  # Cmaj9
        [69, 72, 76, 79, 83, 79, 76, 72],  # Am9
        [65, 69, 72, 76, 79, 76, 72, 69],  # Fmaj9
        [67, 71, 74, 79, 81, 79, 74, 71],  # G6/9
    ]
    step = BEAT * 0.5  # 16th/8th = 0.25s
    arpL = np.zeros(N, dtype=np.float64)
    arpR = np.zeros(N, dtype=np.float64)

    total_steps = int((DURATION - 1.5) / step)
    for si in range(total_steps):
        t0 = 0.5 + si * step
        if t0 >= 38.5:
            break
        # Subtle dynamic density: sparse in intro/outro, rich in middle
        if t0 < 4.5 and (si % 2 == 1):
            continue
        if t0 > 36.5 and (si % 2 == 1):
            continue

        bar_idx = int(t0 / (4.0 * BEAT))
        pat = arp_patterns[bar_idx % len(arp_patterns)]
        note = pat[si % len(pat)]
        f = midi_to_hz(note)

        dur = 0.42
        i0 = int(t0 * SR)
        i1 = min(N, int((t0 + dur) * SR))
        st = np.arange(i1 - i0, dtype=np.float64) / SR

        # FM glass bell: carrier + 2.0x modulator decaying quickly
        mod_env = np.exp(-st * 14.0)
        amp_env = np.clip(st / 0.006, 0.0, 1.0) * np.exp(-st * 6.8)
        sig = np.sin(2 * np.pi * f * st + 1.15 * mod_env * np.sin(2 * np.pi * (f * 2.0) * st)) * amp_env

        vel = 0.12 if t0 < 4.5 else (0.16 if t0 < 36.5 else 0.11)
        pan = 0.5 + 0.38 * math.sin(si * 0.85)
        arpL[i0:i1] += sig * vel * (1.0 - pan * 0.5)
        arpR[i0:i1] += sig * vel * (0.5 + pan * 0.5)

    arpL, arpR = add_stereo_delay(arpL, arpR, delay_s=0.375, fb=0.38, mix=0.36)
    L += arpL
    R += arpR


def synth_drums(L: np.ndarray, R: np.ndarray):
    """Clean modern chill-electronic percussion (Kick, Crisp Hat, Soft Snap)."""
    rng = np.random.default_rng(42)
    # Soft punchy kick on beats 0, 2 (and four-on-the-floor in climax 15.5-36.5s)
    beat_idx = 0
    while True:
        t0 = 4.5 + beat_idx * BEAT
        if t0 >= 36.5:
            break
        is_climax = (15.5 <= t0 < 36.5)
        if (beat_idx % 2 == 0) or is_climax:
            dur = 0.24
            i0 = int(t0 * SR)
            i1 = min(N, int((t0 + dur) * SR))
            st = np.arange(i1 - i0, dtype=np.float64) / SR
            freq = 44.0 + 115.0 * np.exp(-st * 28.0)
            phase = 2.0 * np.pi * np.cumsum(freq) / SR
            kick = np.sin(phase) * np.exp(-st * 13.5) * np.clip(st / 0.003, 0.0, 1.0)
            gain = 0.33 if is_climax else 0.27
            L[i0:i1] += kick * gain
            R[i0:i1] += kick * gain

        # Soft clap/snap on off-beats (beats 1, 3)
        if beat_idx % 2 == 1 and t0 >= 6.5:
            dur = 0.14
            i0 = int(t0 * SR)
            i1 = min(N, int((t0 + dur) * SR))
            st = np.arange(i1 - i0, dtype=np.float64) / SR
            noise = rng.standard_normal(len(st))
            snap = (lowpass_1pole(noise, 3400.0) - lowpass_1pole(noise, 900.0)) * np.exp(-st * 26.0)
            L[i0:i1] += snap * 0.13
            R[i0:i1] += snap * 0.13

        beat_idx += 1

    # Crisp 8th-note hi-hats
    hi_idx = 0
    while True:
        t0 = 4.75 + hi_idx * (BEAT * 0.5)
        if t0 >= 36.5:
            break
        dur = 0.055
        i0 = int(t0 * SR)
        i1 = min(N, int((t0 + dur) * SR))
        st = np.arange(i1 - i0, dtype=np.float64) / SR
        noise = rng.standard_normal(len(st))
        hat = (noise - lowpass_1pole(noise, 6800.0)) * np.exp(-st * 62.0)
        accent = 0.075 if (hi_idx % 2 == 0) else 0.042
        pan = 0.45 if (hi_idx % 2 == 0) else 0.58
        L[i0:i1] += hat * accent * (1.0 - pan * 0.3)
        R[i0:i1] += hat * accent * (0.7 + pan * 0.3)
        hi_idx += 1


def add_whoosh(L: np.ndarray, R: np.ndarray, t_center: float, dur: float = 0.65, vol: float = 0.18):
    rng = np.random.default_rng(int(t_center * 1000))
    i0 = max(0, int((t_center - dur * 0.5) * SR))
    i1 = min(N, int((t_center + dur * 0.5) * SR))
    if i1 <= i0:
        return
    st = np.linspace(-1.0, 1.0, i1 - i0)
    env = np.exp(-st * st * 4.2)
    noise = rng.standard_normal(i1 - i0)
    airy = lowpass_1pole(noise, 2200.0) - lowpass_1pole(noise, 380.0)
    pan = np.linspace(0.25, 0.75, i1 - i0)
    L[i0:i1] += airy * env * vol * (1.0 - pan * 0.4)
    R[i0:i1] += airy * env * vol * (0.6 + pan * 0.4)


def add_chime(L: np.ndarray, R: np.ndarray, t0: float, midi_notes: list[int], spread: float = 0.055, vol: float = 0.14):
    for k, m in enumerate(midi_notes):
        ts = t0 + k * spread
        i0 = int(ts * SR)
        dur = 1.15
        i1 = min(N, int((ts + dur) * SR))
        if i1 <= i0:
            continue
        st = np.arange(i1 - i0, dtype=np.float64) / SR
        f = midi_to_hz(m)
        env = np.clip(st / 0.006, 0.0, 1.0) * np.exp(-st * 4.4)
        sig = (np.sin(2 * np.pi * f * st) + 0.35 * np.sin(4 * np.pi * f * st)) * env
        pan = 0.25 + 0.5 * (k / max(1, len(midi_notes) - 1))
        L[i0:i1] += sig * vol * (1.0 - pan * 0.4)
        R[i0:i1] += sig * vol * (0.6 + pan * 0.4)


def add_click_tick(L: np.ndarray, R: np.ndarray, t0: float, pitch_hz: float = 1180.0, vol: float = 0.16):
    i0 = int(t0 * SR)
    dur = 0.06
    i1 = min(N, int((t0 + dur) * SR))
    if i1 <= i0:
        return
    st = np.arange(i1 - i0, dtype=np.float64) / SR
    sig = np.sin(2 * np.pi * pitch_hz * st * np.exp(-st * 8.0)) * np.exp(-st * 65.0)
    L[i0:i1] += sig * vol
    R[i0:i1] += sig * vol


def add_droplet(L: np.ndarray, R: np.ndarray, t0: float, vol: float = 0.22):
    i0 = int(t0 * SR)
    dur = 0.36
    i1 = min(N, int((t0 + dur) * SR))
    if i1 <= i0:
        return
    st = np.arange(i1 - i0, dtype=np.float64) / SR
    freq = 680.0 + 720.0 * (1.0 - np.exp(-st * 16.0))
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    sig = np.sin(phase) * np.exp(-st * 12.5) * np.clip(st / 0.004, 0.0, 1.0)
    L[i0:i1] += sig * vol
    R[i0:i1] += sig * vol


def add_spring_boing(L: np.ndarray, R: np.ndarray, t0: float, vol: float = 0.19):
    i0 = int(t0 * SR)
    dur = 0.45
    i1 = min(N, int((t0 + dur) * SR))
    if i1 <= i0:
        return
    st = np.arange(i1 - i0, dtype=np.float64) / SR
    freq = 280.0 + 220.0 * np.exp(-st * 6.0) * np.sin(2 * np.pi * 12.0 * st) + 180.0 * (1 - np.exp(-st * 8.0))
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    sig = np.sin(phase) * np.exp(-st * 7.5) * np.clip(st / 0.008, 0.0, 1.0)
    L[i0:i1] += sig * vol
    R[i0:i1] += sig * vol


def main():
    out_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "_build" / "soundtrack.wav"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    L = np.zeros(N, dtype=np.float64)
    R = np.zeros(N, dtype=np.float64)

    # Musical beds
    synth_pad(L, R)
    synth_bass(L, R)
    synth_crystal_arp(L, R)
    synth_drums(L, R)

    # Synced UI & transition SFX (40.0s timeline)
    add_chime(L, R, 0.25, [72, 76, 79, 86, 91], spread=0.065, vol=0.14)   # Scene 1: Hero reveal
    add_whoosh(L, R, 4.45, 0.65, 0.17)                                     # -> Scene 2
    add_droplet(L, R, 6.65, 0.24)                                          # Scene 2: Click ripple
    add_whoosh(L, R, 7.75, 0.72, 0.20)                                     # Scene 2: Diagonal glass wipe
    add_chime(L, R, 7.65, [79, 84, 88], spread=0.04, vol=0.10)             # Wipe shimmer
    add_whoosh(L, R, 10.45, 0.65, 0.17)                                    # -> Scene 3
    add_click_tick(L, R, 13.55, 1040.0, 0.14)                              # Scene 3: Preset 1
    add_click_tick(L, R, 14.15, 1180.0, 0.14)                              # Scene 3: Preset 2
    add_click_tick(L, R, 14.70, 1360.0, 0.14)                              # Scene 3: Preset 3
    add_click_tick(L, R, 15.10, 1520.0, 0.14)                              # Scene 3: Preset 0
    add_whoosh(L, R, 15.50, 0.62, 0.17)                                    # -> Scene 4 (Drawer live switch)
    add_click_tick(L, R, 15.85, 920.0, 0.16)                               # Ctrl
    add_click_tick(L, R, 16.02, 1120.0, 0.16)                              # Alt
    add_click_tick(L, R, 16.20, 1360.0, 0.18)                              # W
    add_spring_boing(L, R, 16.32, 0.16)                                    # Rope pull + drawer slide
    add_droplet(L, R, 18.15, 0.22)                                         # Click wallpaper #2 (Sunset)
    add_chime(L, R, 18.20, [76, 83], spread=0.045, vol=0.09)               # Switch glow
    add_droplet(L, R, 20.45, 0.23)                                         # Click wallpaper #3 (Aurora)
    add_chime(L, R, 20.50, [79, 86, 91], spread=0.045, vol=0.10)           # Switch glow
    add_click_tick(L, R, 22.35, 1420.0, 0.18)                              # Click "壁纸引擎设置 ›"
    add_whoosh(L, R, 22.90, 0.65, 0.18)                                    # -> Scene 5 (6-Tab Settings Modal)
    add_click_tick(L, R, 24.40, 1080.0, 0.16)                              # Tab: 外观
    add_click_tick(L, R, 26.00, 1180.0, 0.16)                              # Tab: 播放
    add_click_tick(L, R, 27.40, 1280.0, 0.16)                              # Tab: 系统
    add_click_tick(L, R, 28.15, 1480.0, 0.14)                              # Pick mascot: DeepSeek
    add_click_tick(L, R, 28.75, 1620.0, 0.14)                              # Pick mascot: Claude
    add_click_tick(L, R, 29.40, 1380.0, 0.16)                              # Tab: 扩展
    add_click_tick(L, R, 31.00, 1480.0, 0.16)                              # Tab: 关于
    add_chime(L, R, 31.75, [81, 88], spread=0.05, vol=0.13)                # Click "导出预设" + Toast
    add_whoosh(L, R, 32.45, 0.65, 0.17)                                    # -> Scene 6 (Bento)
    add_whoosh(L, R, 36.45, 0.72, 0.18)                                    # -> Scene 7 (Outro)
    for k in range(18):
        add_click_tick(L, R, 36.95 + k * 0.105, 1650.0 + (k % 3) * 140.0, 0.045)
    add_chime(L, R, 38.65, [72, 76, 79, 84], spread=0.08, vol=0.14)        # Final cadence

    # Master fade in/out & soft-clip mastering limiter
    t_full = np.arange(N, dtype=np.float64) / SR
    master_env = np.clip(t_full / 0.25, 0.0, 1.0) * np.clip((DURATION - t_full) / 1.15, 0.0, 1.0)
    L *= master_env
    R *= master_env

    # Normalize & soft saturate for rich loudness without clipping
    peak = max(float(np.max(np.abs(L))), float(np.max(np.abs(R))), 1e-6)
    drive = 0.88 / peak
    L = np.tanh(L * drive * 1.18) * 0.92
    R = np.tanh(R * drive * 1.18) * 0.92

    stereo = np.stack([L, R], axis=1)
    pcm = np.clip(stereo * 32767.0, -32768, 32767).astype(np.int16)

    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    print(f"SOUNDTRACK_OK {out_path} ({out_path.stat().st_size / 1024:.1f} KB, {DURATION:.1f}s @ {SR}Hz)")


if __name__ == "__main__":
    main()
