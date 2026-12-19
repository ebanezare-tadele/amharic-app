"""
Render candidate clips for every letter and word that has no built-in clip,
with both of Microsoft's Amharic voices (Mekdes, Ameha), for a person to
approve BY EAR.

Why a separate script: generate_edge_audio.py only ships what a
speech-recognition model confirms, and those models can't hear the
ejectives (ቀ ጠ ጨ ጸ ጰ) at all, so good clips were thrown out. Here nothing
is judged by a model and nothing ships: clips land in
public/audio/candidates/ next to index.json, for review. Approved ones
are copied into public/audio/official/ (same file names the app already
plays) in a later commit.

Clips keep a little silence at both ends (no hard cut at the first
sound) and are synthesized a bit slower than the default voice speed.

Input: scripts/audio-candidates.json, [{key, kind, text, rom, gloss, file}]
"""

import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

VOICES = {"mekdes": "am-ET-MekdesNeural", "ameha": "am-ET-AmehaNeural"}
RATE = "-15%"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "audio" / "candidates"


def log(*a):
    print(*a, flush=True)


async def synthesize(text, voice, out_path):
    import edge_tts

    proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
    last = None
    for attempt in range(4):
        try:
            await edge_tts.Communicate(text, voice, rate=RATE, proxy=proxy).save(str(out_path))
            if out_path.exists() and out_path.stat().st_size > 0:
                return True
        except Exception as e:  # network hiccups / throttling
            last = e
        await asyncio.sleep(2 ** attempt)
    log(f"  synthesis failed for {text!r} ({voice}): {last}")
    return False


def finish(raw, final):
    # Trim long silence but keep ~0.15 s at each end, even out loudness,
    # small mono mp3 like the official clips.
    trim = (
        "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,"
        "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.2,areverse,"
        "loudnorm=I=-18:TP=-2"
    )
    r = subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw), "-af", trim, "-ac", "1", "-ar", "24000", "-b:a", "64k", str(final)],
        capture_output=True,
        text=True,
    )
    if r.returncode != 0:
        log("  ffmpeg:", r.stderr.strip()[:300])
    return r.returncode == 0 and final.exists() and final.stat().st_size > 0


async def main():
    items = json.loads((ROOT / "scripts" / "audio-candidates.json").read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = ROOT / "scripts" / "candidates-tmp"
    tmp.mkdir(exist_ok=True)
    made = []
    for n, it in enumerate(items, 1):
        log(f"[{n}/{len(items)}] {it['text']} ({it['rom']})")
        clips = {}
        for short, voice in VOICES.items():
            raw = tmp / f"{it['file']}.{short}.raw.mp3"
            final = OUT / f"{it['file']}.{short}.mp3"
            if await synthesize(it["text"], voice, raw) and finish(raw, final):
                clips[short] = final.name
        made.append({**it, "clips": clips})
    (OUT / "index.json").write_text(json.dumps(made, ensure_ascii=False, indent=1) + "\n")
    ok = sum(1 for m in made for _ in m["clips"])
    log(f"Made {ok} clips for {len(made)} items.")
    if ok == 0:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
