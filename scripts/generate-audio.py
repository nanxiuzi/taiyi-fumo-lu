import math
import os
import random
import struct
import subprocess
import wave

AUDIO_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "assets", "audio")
os.makedirs(AUDIO_DIR, exist_ok=True)

SR = 22050  # 22.05kHz mono keeps assets crisp and lightweight for Web / WeChat MiniGame


def write_wav(path, samples):
    peak = max((abs(x) for x in samples), default=1.0)
    scale = 0.9 / peak if peak > 0.9 else 1.0
    data = bytearray()
    for x in samples:
        v = max(-1.0, min(1.0, x * scale))
        data += struct.pack("<h", int(v * 32767))
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(data)
    print(f"Saved {os.path.basename(path)} ({len(samples)/SR:.2f}s)")


def add_at(buf, start_idx, chunk, gain=1.0):
    n = len(buf)
    for i, val in enumerate(chunk):
        idx = start_idx + i
        if 0 <= idx < n:
            buf[idx] += val * gain


def synth_guzheng(freq, dur, vol=0.45):
    """Karplus-Strong plucked string model for warm Chinese guzheng."""
    n = int(SR * dur)
    period = max(2, int(round(SR / freq)))
    rng = random.Random(int(freq * 100))
    # Initialize delay line with mellow filtered pluck
    ring = [(rng.random() * 2 - 1) for _ in range(period)]
    for i in range(1, period):
        ring[i] = 0.55 * ring[i] + 0.45 * ring[i - 1]
    out = [0.0] * n
    idx = 0
    decay = 0.9965 if freq < 400 else 0.9945
    for i in range(n):
        nxt = (idx + 1) % period
        val = 0.5 * (ring[idx] + ring[nxt]) * decay
        ring[idx] = val
        env = min(1.0, i / 120.0) * math.exp(-i / (SR * dur * 0.72))
        out[i] = val * vol * env
        idx = nxt
    return out


def synth_xiao(freq, dur, vol=0.22):
    """Breathy bamboo xiao flute with gentle vibrato."""
    n = int(SR * dur)
    out = [0.0] * n
    rng = random.Random(int(freq * 17))
    phase = 0.0
    for i in range(n):
        t = i / SR
        atk = min(1.0, t / 0.14)
        rel = min(1.0, (dur - t) / 0.18) if dur - t < 0.18 else 1.0
        env = max(0.0, atk * rel)
        vib = 1.0 + 0.008 * math.sin(2 * math.pi * 5.2 * t)
        phase += 2 * math.pi * freq * vib / SR
        tone = 0.78 * math.sin(phase) + 0.16 * math.sin(2 * phase) + 0.06 * math.sin(3 * phase)
        breath = (rng.random() * 2 - 1) * 0.045
        out[i] = (tone + breath) * vol * env
    return out


def synth_drum(dur=0.28, pitch_start=125.0, pitch_end=56.0, vol=0.42):
    """Deep temple frame drum hit."""
    n = int(SR * dur)
    out = [0.0] * n
    rng = random.Random(42)
    phase = 0.0
    for i in range(n):
        t = i / SR
        f = pitch_end + (pitch_start - pitch_end) * math.exp(-t * 18.0)
        phase += 2 * math.pi * f / SR
        body = math.sin(phase) * math.exp(-t * 9.5)
        slap = (rng.random() * 2 - 1) * math.exp(-t * 55.0) * 0.3
        out[i] = (body + slap) * vol
    return out


def synth_woodblock(vol=0.22):
    """Crisp temple woodblock (木鱼) tick."""
    n = int(SR * 0.11)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        out[i] = (math.sin(2 * math.pi * 780 * t) + 0.4 * math.sin(2 * math.pi * 1560 * t)) * math.exp(-t * 38.0) * vol
    return out


def generate_bgm():
    """32-second seamless loop in D minor pentatonic (羽调式: D F G A C)."""
    # 16 bars at 120 BPM (2.0s per bar -> 32.0s total)
    beat = 0.5
    total_sec = 32.0
    buf = [0.0] * int(SR * total_sec)

    # Pentatonic frequencies
    notes = {
        "D3": 146.83, "F3": 174.61, "G3": 196.00, "A3": 220.00, "C4": 261.63,
        "D4": 293.66, "F4": 349.23, "G4": 392.00, "A4": 440.00, "C5": 523.25,
        "D5": 587.33, "F5": 698.46, "G5": 783.99, "A5": 880.00,
    }

    # 4-bar guzheng arpeggio pattern repeated 4 times
    arp_bars = [
        ["D3", "A3", "D4", "F4", "A4", "F4", "D4", "A3"],
        ["C4", "G3", "C4", "D4", "G4", "D4", "C4", "G3"],
        ["F3", "C4", "F4", "A4", "C5", "A4", "F4", "C4"],
        ["A3", "D4", "G4", "A4", "D5", "A4", "G4", "D4"],
    ]

    for bar in range(16):
        pat = arp_bars[bar % 4]
        for step, note_name in enumerate(pat):
            t = bar * 2.0 + step * 0.25
            pluck = synth_guzheng(notes[note_name], 1.35, vol=0.34 if step % 2 == 0 else 0.24)
            add_at(buf, int(t * SR), pluck)

        # Light temple drum & woodblock groove
        add_at(buf, int((bar * 2.0) * SR), synth_drum(vol=0.30))
        if bar % 2 == 1:
            add_at(buf, int((bar * 2.0 + 1.0) * SR), synth_drum(pitch_start=105, pitch_end=50, vol=0.22))
        add_at(buf, int((bar * 2.0 + 0.5) * SR), synth_woodblock(vol=0.14))
        add_at(buf, int((bar * 2.0 + 1.5) * SR), synth_woodblock(vol=0.16))

    # Haunting bamboo xiao flute melody over 16 bars
    melody = [
        (0.0, "A4", 1.8), (2.0, "G4", 0.9), (3.0, "F4", 0.9), (4.0, "D4", 1.8),
        (6.0, "F4", 0.9), (7.0, "G4", 0.9), (8.0, "A4", 1.8), (10.0, "C5", 1.8),
        (12.0, "D5", 1.8), (14.0, "C5", 0.9), (15.0, "A4", 0.9),
        (16.0, "G4", 1.8), (18.0, "A4", 0.9), (19.0, "C5", 0.9), (20.0, "D5", 1.8),
        (22.0, "F5", 1.4), (23.5, "D5", 0.5), (24.0, "C5", 1.8), (26.0, "A4", 1.8),
        (28.0, "G4", 1.4), (29.5, "F4", 0.5), (30.0, "D4", 1.8),
    ]
    for start_t, note_name, dur in melody:
        add_at(buf, int(start_t * SR), synth_xiao(notes[note_name], dur, vol=0.23))

    # Crossfade last 0.12s smoothly for seamless looping
    fade = int(SR * 0.12)
    for i in range(fade):
        w = i / fade
        buf[i] = buf[i] * w + buf[-fade + i] * (1.0 - w)

    wav_tmp = os.path.join(AUDIO_DIR, "_bgm_night.wav")
    mp3_out = os.path.join(AUDIO_DIR, "bgm_night.mp3")
    write_wav(wav_tmp, buf)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", wav_tmp, "-b:a", "96k", mp3_out],
        check=True,
    )
    os.remove(wav_tmp)
    print(f"Encoded {os.path.basename(mp3_out)}")


def generate_sfx():
    rng = random.Random(108)

    # 1. sfx_cast.wav: crisp paper talisman snap + airy wind whoosh
    n = int(SR * 0.16)
    cast = []
    for i in range(n):
        t = i / SR
        whoosh = (rng.random() * 2 - 1) * math.exp(-t * 24.0) * 0.35
        chime = math.sin(2 * math.pi * (880 - 280 * t / 0.16) * t) * math.exp(-t * 28.0) * 0.45
        cast.append(whoosh + chime)
    write_wav(os.path.join(AUDIO_DIR, "sfx_cast.wav"), cast)

    # 2. sfx_thunder.wav: electric crack + deep rolling thunder
    n = int(SR * 0.65)
    thunder = []
    lp = 0.0
    for i in range(n):
        t = i / SR
        noise = rng.random() * 2 - 1
        lp = lp * 0.92 + noise * 0.08
        crack = noise * math.exp(-t * 36.0) * 0.75
        rumble = (lp * 2.2 + 0.35 * math.sin(2 * math.pi * 62 * t)) * math.exp(-t * 3.8)
        thunder.append(crack + rumble)
    write_wav(os.path.join(AUDIO_DIR, "sfx_thunder.wav"), thunder)

    # 3. sfx_fire.wav: igniting fiery burst
    n = int(SR * 0.42)
    fire = []
    lp = 0.0
    for i in range(n):
        t = i / SR
        noise = rng.random() * 2 - 1
        lp = lp * 0.78 + noise * 0.22
        env = min(1.0, t / 0.03) * math.exp(-t * 6.5)
        boom = math.sin(2 * math.pi * (160 * math.exp(-t * 5)) * t) * math.exp(-t * 9.0) * 0.45
        fire.append((lp * 1.4 + boom) * env)
    write_wav(os.path.join(AUDIO_DIR, "sfx_fire.wav"), fire)

    # 4. sfx_levelup.wav: resonant Taoist temple chime / 磬 bell chord
    n = int(SR * 0.85)
    lvl = [0.0] * n
    for idx, freq in enumerate([587.33, 880.0, 1174.66]):
        start = int(idx * 0.08 * SR)
        for i in range(n - start):
            t = i / SR
            val = (
                0.7 * math.sin(2 * math.pi * freq * t)
                + 0.25 * math.sin(2 * math.pi * freq * 2.02 * t)
            ) * math.exp(-t * 4.2) * 0.32
            lvl[start + i] += val
    write_wav(os.path.join(AUDIO_DIR, "sfx_levelup.wav"), lvl)

    # 5. sfx_boss.wav: ominous deep brass gong (铜锣) + low demon roar
    n = int(SR * 1.15)
    boss = []
    lp = 0.0
    for i in range(n):
        t = i / SR
        gong = (
            0.55 * math.sin(2 * math.pi * 112 * t)
            + 0.35 * math.sin(2 * math.pi * 168 * t)
            + 0.28 * math.sin(2 * math.pi * 241 * t)
            + 0.18 * math.sin(2 * math.pi * 389 * t)
        ) * math.exp(-t * 2.1)
        noise = rng.random() * 2 - 1
        lp = lp * 0.88 + noise * 0.12
        roar = lp * 1.3 * math.sin(2 * math.pi * 48 * t) * math.exp(-t * 2.8)
        boss.append(gong * 0.7 + roar * 0.5)
    write_wav(os.path.join(AUDIO_DIR, "sfx_boss.wav"), boss)


if __name__ == "__main__":
    generate_bgm()
    generate_sfx()
