#!/usr/bin/env python3
"""离线合成《再来一滴》的入水杯与溢出音效。

运行时只播放包内 MP3，不在小站里用振荡器现场合成。
母带 WAV 写在本目录，MP3 写到 xiaozhan/assets/。
"""
from pathlib import Path
import wave

import numpy as np

SR = 44100
ROOT = Path(__file__).resolve().parent
MASTER = ROOT / "sfx-masters"
ASSETS = ROOT.parent / "xiaozhan" / "assets"
rng = np.random.default_rng(20261225)


def env(n, attack, decay):
    """线性起音后指数衰减，避免水滴声拖尾过长、连续落水糊在一起。"""
    t = np.arange(n) / SR
    rise = np.clip(t / max(attack, 1e-4), 0, 1)
    fall = np.exp(-np.maximum(t - attack, 0) / decay)
    return rise * fall


def sine_sweep(n, f0, f1, attack, decay, amp=1.0):
    """指数扫频正弦。水滴入水后音高会迅速下落，比固定频率更像“叮咚”。"""
    t = np.arange(n) / SR
    freq = f0 * (f1 / f0) ** (t / max(t[-1], 1e-4))
    phase = 2 * np.pi * np.cumsum(freq) / SR
    return amp * np.sin(phase) * env(n, attack, decay)


def noise_burst(n, attack, decay, amp=1.0, color="white"):
    """短噪声脉冲。粉噪比白噪更接近水花，不会刺耳。"""
    x = rng.normal(0, 1, n)
    if color == "pink":
        y = np.zeros(n)
        b0 = b1 = b2 = 0.0
        for i, v in enumerate(x):
            b0 = 0.99765 * b0 + v * 0.0990460
            b1 = 0.96300 * b1 + v * 0.2965164
            b2 = 0.57000 * b2 + v * 1.0526913
            y[i] = b0 + b1 + b2 + v * 0.1848
        x = y
    x = x / (np.max(np.abs(x)) + 1e-9)
    return amp * x * env(n, attack, decay)


def bandpass(x, lo, hi):
    """用 FFT 做简易带通，把水花限制在可听且不刺耳的频段。"""
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1 / SR)
    gain = np.clip((freqs - lo) / max(lo * 0.35, 1), 0, 1) * np.clip(
        (hi - freqs) / max(hi * 0.25, 1), 0, 1
    )
    return np.fft.irfft(spec * gain, n=len(x))


def mix_at(dst, src, start):
    end = min(len(dst), start + len(src))
    if start < len(dst):
        dst[start:end] += src[: end - start]


def normalize(x, peak):
    """限制峰值，并在两端淡入淡出，避免 MP3 编码后出现咔哒声。"""
    m = np.max(np.abs(x))
    y = x * (peak / m) if m > 1e-9 else x.copy()
    fade = min(int(0.008 * SR), len(y) // 8)
    y[:fade] *= np.linspace(0, 1, fade)
    y[-fade:] *= np.linspace(1, 0, fade)
    return y


def write_wav(path, samples):
    pcm = np.clip(samples, -1, 1)
    data = (pcm * 32767).astype(np.int16)
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(SR)
        wav.writeframes(data.tobytes())


def make_drop():
    """水滴落入玻璃杯：短水花 + 下落音高 + 杯壁共鸣 + 小气泡。"""
    n = int(0.28 * SR)
    out = np.zeros(n)
    splash = bandpass(noise_burst(int(0.045 * SR), 0.001, 0.018, 0.55), 1800, 7200)
    mix_at(out, splash, 0)
    body = sine_sweep(int(0.16 * SR), 1480, 620, 0.004, 0.055, 0.85)
    mix_at(out, body, int(0.004 * SR))
    glass_a = sine_sweep(int(0.22 * SR), 2140, 1980, 0.006, 0.09, 0.28)
    glass_b = sine_sweep(int(0.18 * SR), 3180, 2920, 0.005, 0.07, 0.16)
    mix_at(out, glass_a, int(0.006 * SR))
    mix_at(out, glass_b, int(0.008 * SR))
    bubble = sine_sweep(int(0.09 * SR), 980, 540, 0.003, 0.03, 0.32)
    mix_at(out, bubble, int(0.072 * SR))
    thud = sine_sweep(int(0.08 * SR), 210, 140, 0.003, 0.028, 0.22)
    mix_at(out, thud, int(0.002 * SR))
    return normalize(out, 0.70)


def make_spill():
    """水漫过杯沿：先泼溅，再持续外涌，最后桌面上散开几滴。"""
    n = int(0.98 * SR)
    out = np.zeros(n)
    splash = bandpass(noise_burst(int(0.18 * SR), 0.004, 0.07, 0.7, "pink"), 700, 6500)
    mix_at(out, splash, 0)
    pour_n = int(0.78 * SR)
    pour = bandpass(noise_burst(pour_n, 0.03, 0.42, 0.55, "pink"), 280, 2400)
    t = np.arange(pour_n) / SR
    pour *= 0.72 + 0.28 * np.sin(2 * np.pi * 7.5 * t) * np.exp(-t * 1.4)
    mix_at(out, pour, int(0.04 * SR))
    gurgle = sine_sweep(int(0.55 * SR), 168, 92, 0.02, 0.22, 0.28)
    gurgle *= 0.65 + 0.35 * np.sin(2 * np.pi * 11 * np.arange(len(gurgle)) / SR)
    mix_at(out, gurgle, int(0.05 * SR))
    for delay, f0, f1, amp in (
        (0.12, 1320, 760, 0.28),
        (0.21, 1680, 900, 0.22),
        (0.33, 1180, 640, 0.18),
        (0.47, 1540, 820, 0.14),
        (0.62, 1260, 700, 0.10),
    ):
        drop = sine_sweep(int(0.11 * SR), f0, f1, 0.003, 0.035, amp)
        mix_at(out, drop, int(delay * SR))
        tick = bandpass(noise_burst(int(0.03 * SR), 0.001, 0.012, amp * 0.7), 2000, 7000)
        mix_at(out, tick, int(delay * SR))
    return normalize(out, 0.74)


def main():
    MASTER.mkdir(parents=True, exist_ok=True)
    write_wav(MASTER / "drop.wav", make_drop())
    write_wav(MASTER / "spill.wav", make_spill())
    print(MASTER)


if __name__ == "__main__":
    main()
