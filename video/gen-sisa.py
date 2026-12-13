# Tunggu reset kuota harian Gemini TTS (10/hari), lalu generate 3 klip sisa.
# Jalankan: python gen-sisa.py
import time, glob, json, base64, urllib.request, wave, os

os.chdir(os.path.join(os.path.dirname(__file__)))
print("menunggu reset kuota (~4j10m)...", flush=True)
time.sleep(15100)

key = None
for line in open(r"E:\ossyway\.env", encoding="utf-8", errors="ignore"):
    if line.startswith("GEMINI_API_KEY="):
        key = line.split("=", 1)[1].strip()

CLIPS = {
    "act2-6": ("Puck", "Empat area gunung, dan seluruh data selalu mengikuti posisi terbaru Anda."),
    "act3-1": ("Puck", "Coba sekarang di ossyway dot pages dot dev, atau unduh aplikasi Android-nya."),
    "act3-2": ("Puck", "OSSYWAY - bukan kanal peringatan resmi PVMBG. Ikuti selalu arahan petugas setempat."),
}

for name, (voice, text) in CLIPS.items():
    if os.path.exists(f"public/audio/_raw/{name}.wav"):
        print(f"skip {name}", flush=True)
        continue
    time.sleep(20)
    body = {
        "contents": [{"parts": [{"text": text}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
        },
    }
    for coba in range(3):
        try:
            req = urllib.request.Request(
                "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=" + key,
                data=json.dumps(body).encode(),
                headers={"Content-Type": "application/json"},
            )
            r = json.load(urllib.request.urlopen(req, timeout=90))
            pcm = base64.b64decode(r["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
            w = wave.open(f"public/audio/_raw/{name}.wav", "wb")
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(24000)
            w.writeframes(pcm)
            w.close()
            print(f"OK {name}", flush=True)
            break
        except Exception as e:
            print(f"{name} coba{coba + 1}: {str(e)[:60]}", flush=True)
            time.sleep(60)

print("raw total:", len(glob.glob("public/audio/_raw/*.wav")), flush=True)
