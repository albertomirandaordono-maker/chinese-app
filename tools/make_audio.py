# Generates native Chinese audio (Microsoft neural voices, via edge-tts) for every sentence in tools/audio_texts.json.
# Run: cd tools && node build.js && python3 make_audio.py && node build.js
import asyncio, hashlib, json, os, sys
import edge_tts

VOICE = "zh-CN-XiaoxiaoNeural"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "audio")
PROXY = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")

def name(text):
    return hashlib.sha1((VOICE + "|" + text).encode("utf-8")).hexdigest()[:12] + ".mp3"

async def one(text, sem):
    path = os.path.join(OUT, name(text))
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return 0
    async with sem:
        for attempt in range(4):
            try:
                await edge_tts.Communicate(text, VOICE, rate="-5%", proxy=PROXY).save(path + ".part")
                os.replace(path + ".part", path)
                return 1
            except Exception as e:
                if attempt == 3:
                    print("failed:", text, e, file=sys.stderr)
                await asyncio.sleep(2 * (attempt + 1))
    return 0

async def main():
    os.makedirs(OUT, exist_ok=True)
    texts = json.load(open(os.path.join(HERE, "audio_texts.json"), encoding="utf-8"))
    sem = asyncio.Semaphore(4)
    made = sum(await asyncio.gather(*(one(t, sem) for t in texts)))
    print(f"{made} new clips, {len(texts)} total")

asyncio.run(main())
