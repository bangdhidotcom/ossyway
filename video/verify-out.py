# Verifikasi hasil render ossyway-demo.mp4: durasi, audio (RMS/peak), frame kunci.
# Pakai: python video/verify-out.py [path-mp4]
import subprocess, sys, os, json, re

FF = r"C:\Users\Bambang Adhi N\AppData\Roaming\Python\Python314\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"
mp4 = sys.argv[1] if len(sys.argv) > 1 else r"E:\ossyway\video\out\ossyway-demo.mp4"

def run(args):
    return subprocess.run([FF] + args, capture_output=True, text=True, encoding="utf-8", errors="replace")

# 1. Durasi + stream
info = run(["-i", mp4])
txt = info.stderr
dur = re.search(r"Duration: ([0-9:.]+)", txt)
v = re.search(r"Video: .*? (\d{2,5})x(\d{2,5})", txt)
a = re.search(r"Audio: .*? (\d+) Hz", txt)
print(f"file      : {mp4}")
print(f"size      : {os.path.getsize(mp4)/1e6:.1f} MB")
print(f"duration  : {dur.group(1) if dur else '?'}")
print(f"video     : {v.group(1)+'x'+v.group(2) if v else '?'}")
print(f"audio     : {a.group(1)+' Hz' if a else '?'}")

# 2. Audio loudness (pastikan VO hidup, bukan hening)
loud = run(["-i", mp4, "-af", "volumedetect", "-f", "null", "-"])
m_vol = re.findall(r"(mean_volume|max_volume): (-?\d+\.\d+) dB", loud.stderr)
print("loudness  :", ", ".join(f"{k}={v}dB" for k, v in m_vol) if m_vol else "?")

# 3. Ekstrak 6 frame kunci untuk verifikasi visual
outdir = r"E:\ossyway\video\out\frames"
os.makedirs(outdir, exist_ok=True)
d_m = re.search(r"Duration: (\d+):(\d+):(\d+)", txt)
total = int(d_m.group(1))*3600 + int(d_m.group(2))*60 + int(d_m.group(3)) if d_m else 0
marks = [int(total*f) for f in (0.03, 0.2, 0.4, 0.6, 0.8, 0.97)] if total else []
for i, t in enumerate(marks, 1):
    p = os.path.join(outdir, f"f{i:02d}-{t}s.png")
    run(["-ss", str(t), "-i", mp4, "-frames:v", "1", "-y", p])
    print(f"frame     : {p} ({os.path.getsize(p)//1024} KB)" if os.path.exists(p) else f"frame {i} GAGAL")
