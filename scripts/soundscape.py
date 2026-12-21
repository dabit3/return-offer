"""Build seamless loops and one-shots in public/audio from local source recordings. Never uses the network.

scripts/soundscape.json lists every output with its source, credit and prompt. Keep the sources outside
the repository and pass their folder. Loop points go to src/loop-points.json in seconds.
"""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.signal import butter, correlate, sosfilt, stft

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "public/audio"
POINTS = ROOT / "src/loop-points.json"
RATE = 44100
PAD = .1  # Loop points stay inside the file, so MP3 padding is never played.


def load(path):
    raw = subprocess.check_output(["ffmpeg", "-nostdin", "-v", "error", "-i", str(path),
                                   "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-"])
    return np.frombuffer(raw, "<f4").reshape(-1, 2).astype(np.float64)


def save(audio, name, bitrate):
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-i", "-",
                    "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", bitrate, str(AUDIO / (name + ".mp3"))],
                   input=audio.astype("<f4").tobytes(), check=True)


def loudness(audio):
    log = subprocess.run(["ffmpeg", "-nostdin", "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-i", "-",
                          "-af", "ebur128", "-f", "null", "-"], input=audio.astype("<f4").tobytes(),
                         capture_output=True, check=True).stderr.decode()
    return float(log.rsplit("I:", 1)[1].split()[0])


def tune(audio, item):
    for kind in ("highpass", "lowpass"):
        if kind in item:
            audio = sosfilt(butter(2, item[kind], kind, fs=RATE, output="sos"), audio, axis=0)
    return audio


def level(audio, target, ceiling=.8):
    audio = audio * 10 ** ((target - loudness(audio)) / 20)
    over = np.abs(audio) > ceiling * .75
    knee = ceiling * .25
    audio[over] = np.sign(audio[over]) * (ceiling * .75 + knee * np.tanh((np.abs(audio[over]) - ceiling * .75) / knee))
    return audio


def wrap(audio, seconds, blend=1.5):
    size, fade = int(seconds * RATE), int(blend * RATE)
    if len(audio) < size + fade:
        raise ValueError("The source is too short for this loop.")
    loop = audio[:size].copy()
    t = np.linspace(0, np.pi / 2, fade)[:, None]
    loop[:fade] = loop[:fade] * np.sin(t) + audio[size:size + fade] * np.cos(t)
    pad = int(PAD * RATE)
    return np.vstack([loop[-pad:], loop, loop[:pad]]), [PAD, PAD + seconds]


def phrase(audio):
    """Find two matching full-level passages at least 60% of the track apart."""
    mono, hop, half = audio.mean(1), 512, int(4 * RATE / 512)
    freq, _, spectrum = stft(mono, RATE, nperseg=4096, noverlap=4096 - hop)
    edges = np.geomspace(50, 9000, 49)
    bands = np.array([np.log(1e-3 + np.abs(spectrum[(freq >= a) & (freq < max(b, a + 11))]).sum(0))
                      for a, b in zip(edges, edges[1:])])
    bands -= bands.mean(0)
    bands /= np.linalg.norm(bands, axis=0)
    rms = np.sqrt(np.convolve(mono ** 2, np.ones(RATE) / RATE, "same"))[::hop][:bands.shape[1]]
    full = rms > .6 * np.median(rms)
    count = min(len(full), bands.shape[1])
    best = (-1, 0, 0)
    for lag in range(int(.6 * count), count - 3 * half):
        match = np.convolve((bands[:, :count - lag] * bands[:, lag:count]).sum(0), np.ones(2 * half) / (2 * half), "valid")
        at = np.arange(len(match)) + half
        match[~(full[at] & full[np.minimum(at + lag, count - 1)])] = -1
        i = int(match.argmax())
        best = max(best, (float(match[i]), int(at[i]), lag))
    _, start, lag = best
    start, end, half = start * hop, (start + lag) * hop, RATE // 2
    slack = 2000
    window = mono[end - half - slack:end + half + slack]
    end += int(correlate(window, mono[start - half:start + half], "valid").argmax()) - slack
    return start, end


def song(audio):
    start, end = phrase(audio)
    fade, pad = int(.06 * RATE), int(PAD * RATE)
    t = np.linspace(0, 1, fade)[:, None]
    out = np.vstack([audio[:end], audio[start:start + pad]])
    out[end - fade:end] = audio[end - fade:end] * (1 - t) + audio[start - fade:start] * t
    return out, [round(start / RATE, 4), round(end / RATE, 4)]


def build(name, item, sources):
    if item["kind"] == "song":
        audio, points = song(load(sources / item["source"]))
        if "lufs" in item:
            audio = level(audio, item["lufs"])
        save(audio, name, "160k")
        return points
    layers = item.get("layers", [item])
    parts = []
    for layer in layers:
        audio = tune(load(sources / layer["source"])[int(layer.get("from", 0) * RATE):], layer)
        parts.append(level(audio, layer.get("mix", -20)))
    size = min(map(len, parts))
    audio = sum(part[:size] for part in parts)
    if item["kind"] == "loop":
        audio, points = wrap(audio, item["seconds"], item.get("blend", 1.5))
        save(level(audio, item["lufs"]), name, "128k")
        return points
    audio = level(audio[:int(item.get("seconds", 99) * RATE)], item["lufs"])
    fade = min(len(audio) // 2, int(item.get("fade", .08) * RATE))
    audio[:88] *= np.linspace(0, 1, 88)[:, None]
    audio[-fade:] *= np.linspace(1, 0, fade)[:, None]
    save(audio, name, "128k")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path)
    parser.add_argument("names", nargs="*", help="Outputs to rebuild; all by default")
    args = parser.parse_args()
    recipe = json.loads((ROOT / "scripts/soundscape.json").read_text(encoding="utf-8"))
    points = json.loads(POINTS.read_text(encoding="utf-8")) if POINTS.exists() else {}
    for name in args.names or recipe:
        found = build(name, recipe[name], args.sources)
        if found:
            points[name] = found
        print(name, found or "")
    POINTS.write_text(json.dumps(dict(sorted(points.items())), indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
