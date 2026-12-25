"""Plan one ElevenLabs take and import a local MP3. Never calls a speech service."""

import argparse
import hashlib
import json
import math
import re
import subprocess
import tempfile
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CAST = json.loads((ROOT / "scripts/voice-cast.json").read_text(encoding="utf-8"))
RATE = 44100


def voice_id(speaker, text):
    # Match voiceId in src/voice.ts, including JS charCodeAt(0) for non-BMP characters.
    value = 2166136261
    for ch in speaker + ":" + text:
        code = ord(ch)
        if code >= 0x10000:
            code = 0xD800 + ((code - 0x10000) >> 10)
        value = ((value ^ code) * 16777619) & 0xFFFFFFFF
    digits = ""
    while value:
        value, digit = divmod(value, 36)
        digits = "0123456789abcdefghijklmnopqrstuvwxyz"[digit] + digits
    return "vo-" + (digits or "0")


def pronunciation(text):
    text = re.sub(r"\bMei\b", "May", text)
    for word, reading in {
        "GPUs": "G P U’s", "U.S. West": "U S West", "S/V": "Sailing vessel",
        "IPO": "I P O", " 1:1": " one on one", "BarkLLM": "Bark L L M",
        "1/4": "one of four", "2/4": "two of four", "3/4": "three of four",
        "$720k": "seven hundred twenty thousand dollars", "H-204": "H two oh four",
        "$49/mo": "forty-nine dollars per month", "$29/seat": "twenty-nine dollar per seat",
        "H100s": "H one hundreds", "A/B": "A B", "YC W14": "Y C winter fourteen",
        "GPU-adjusted EBITDA": "G P U adjusted ebitda", " #1": " number one",
        "$10,000 sale": "ten thousand dollar sale", "$8,000 tip": "eight thousand dollar tip",
        "$10,000": "ten thousand dollars", "$3.65M ARR": "three point six five million A R R",
        "$6,000": "six thousand dollars", "$8,000": "eight thousand dollars",
        "$400,000": "four hundred thousand dollars", "CMO": "C M O", "L.A.": "L A.",
        "HR ": "H R ", "p(doom)": "P doom", "$22 Pre": "twenty-two dollar Pre", ".412": "four twelve",
    }.items():
        text = text.replace(word, reading)
    text = re.sub(r"^(\d+)s · ", r"\1 seconds. ", text)
    return re.sub(r"\((\d+\.\d+) s\)", r"in \1 seconds", text)


def plan(role, text, cue=None, take=1):
    speaker = CAST["subtitle_speakers"].get(role, role)
    if not text.strip() or (take != 1 and not cue):
        raise ValueError("Supply subtitle text and, for an alternate, its original --cue.")
    cue = cue or voice_id(speaker, text)
    if not re.fullmatch(r"[a-z][a-z0-9-]*", cue) or cue.endswith(("-2", "-3", "podcast-cut")):
        raise ValueError("Expected a base dialogue cue, not a path, derived cut or alternate.")
    return {
        "sample": cue if take == 1 else f"{cue}-{take}",
        "speaker": speaker,
        "subtitle": text,
        "endpoint": CAST["endpoint"].format(**CAST["cast"][role]),
        "output_format": CAST["output_format"],
        "request": {**CAST["request"], "text": pronunciation(text)},
    }


def ffmpeg(*args, data=None):
    return subprocess.check_output(
        ["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-threads", "1", *args], input=data
    )


def master(source):
    import numpy as np

    raw = ffmpeg(
        "-protocol_whitelist", "file", "-f", "mp3", "-i", str(source.resolve()),
        "-af", "highpass=f=65,acompressor=threshold=0.09:ratio=3:attack=4:release=95",
        "-ar", str(RATE), "-ac", "1", "-f", "f32le", "-",
    )
    samples = np.frombuffer(raw, dtype="<f4").copy()
    if not samples.size or np.max(np.abs(samples)) < .001:
        raise ValueError("The source is empty or silent.")
    samples *= .141 / max(.001, np.sqrt(np.mean(samples * samples)))
    peaks = np.abs(samples) > .61
    samples[peaks] = np.sign(samples[peaks]) * (.61 + .21 * np.tanh((np.abs(samples[peaks]) - .61) / .21))
    return (samples * 32767).astype("<i2").tobytes()


def render(pcm, directory, key):
    wav = directory / "voice.wav"
    mp3 = directory / (key + ".mp3")
    with wave.open(str(wav), "wb") as output:
        output.setparams((1, 2, RATE, 0, "NONE", "NONE"))
        output.writeframes(pcm)
    ffmpeg("-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1",
           "-c:a", "libmp3lame", "-q:a", "1", str(mp3), data=pcm)
    result = subprocess.check_output(["rhubarb", "--threads", "1", "-r", "phonetic", "-q", "-f", "json", str(wav)])
    track = ["X"] * math.ceil(len(pcm) / (2 * RATE) * 50)
    for cue in json.loads(result)["mouthCues"]:
        start = max(0, round(cue["start"] * 50))
        end = min(len(track), round(cue["end"] * 50))
        if end > start:
            track[start:end] = [cue["value"]] * (end - start)
    if len(set(track)) < 2:
        raise ValueError("No usable mouth motion; check the recording.")
    return mp3.read_bytes(), "".join(track)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("role", help="Case-sensitive role from scripts/voice-cast.json")
    parser.add_argument("text", help="Subtitle, exactly as it appears in the game")
    parser.add_argument("--cue", help="Base script cue; omit to derive the scene-local ID")
    parser.add_argument("--take", type=int, choices=(1, 2, 3), default=1)
    parser.add_argument("--source", type=Path, help="Local dry MP3; without this, only print the request plan")
    parser.add_argument("--install", action="store_true", help="Install in game instead of staging in shots/voices")
    parser.add_argument("--replace", action="store_true", help="Install a new take without overwriting the published MP3")
    args = parser.parse_args()
    if args.role not in CAST["cast"]:
        parser.error("Unknown role. Check scripts/voice-cast.json.")
    if (args.install and not args.source) or (args.replace and not args.install):
        parser.error("--install requires --source; --replace requires --install.")
    try:
        spec = plan(args.role, args.text, args.cue, args.take)
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(spec, indent=2, ensure_ascii=False))
    if not args.source:
        return
    if not args.source.is_file():
        parser.error("--source must be a local MP3 file.")
    key = spec["sample"]
    folder = ROOT / ("public/audio" if args.install else "shots/voices")
    target = folder / (key + ".mp3")
    tracks_file = ROOT / "src/visemes.json"
    tracks = json.loads(tracks_file.read_text(encoding="utf-8"))
    if args.install:
        if key == "podcast20":
            parser.error("Re-edit the podcast cut and timeline together; see README.")
        if target.exists() and key not in tracks:
            parser.error("Refusing to replace non-dialogue audio.")
        if (target.exists() or key in tracks) and not args.replace:
            parser.error("Review the preview, then add --replace to replace this take.")
    with tempfile.TemporaryDirectory() as tmp:
        audio, track = render(master(args.source), Path(tmp), key)
    folder.mkdir(parents=True, exist_ok=True)
    if args.replace:
        files_path = ROOT / "src/voice-files.json"
        files = json.loads(files_path.read_text(encoding="utf-8"))
        if target.exists():
            files[key] = key + "." + hashlib.sha256(audio).hexdigest()[:12]
            target = folder / (files[key] + ".mp3")
        else:
            # A retake aliased to a previous cue hasn't used its own URL yet.
            files.pop(key, None)
    target.write_bytes(audio)
    if args.replace:
        files_path.write_text(json.dumps(files, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    if args.install:
        tracks[key] = track
        tracks_file.write_text(json.dumps(tracks, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    else:
        (folder / (key + ".txt")).write_text(track, encoding="ascii")
    print(f"{target.relative_to(ROOT)}: {len(track) / 50:.2f} s")


if __name__ == "__main__":
    main()
