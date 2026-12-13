# Sampel Suara VO — OSSYWAY Video

Semua sampel = kalimat yang sama (dari Act 1): *"Ketika asap mengepul dan alarm
berbunyi, kepanikan justru menjadi musuh terbesar."*

| File | Suara | Karakter |
|---|---|---|
| `01-ardi-default.mp3` | edge-tts **Ardi** (default) | ⭐ Yang dipakai di video sekarang — netral, ramah |
| `02-ardi-lambat.mp3` | edge-tts **Ardi** rate −15% | Lebih berwibawa, tempo penyiar |
| `03-ardi-dalam.mp3` | edge-tts **Ardi** pitch −40Hz | Lebih dalam/dramatis (gaya trailer) |
| `04-gadis.mp3` | edge-tts **Gadis** (wanita) | Ramah, hangat |
| `05-piper.wav` | **Piper** `id_ID-news_tts` (offline, MIT) | Gaya pembaca berita, tegas |
| `06-gemini-puck.wav` | **Gemini TTS** suara Puck | ⭐ Neural modern — paling natural sejauh ini |
| `06b-gemini-charon.wav` | **Gemini TTS** suara Charon | Pria, lebih dalam & serius |
| `06c-gemini-kore.wav` | **Gemini TTS** suara Kore | Wanita, jernih & profesional |

Cara pakai: dengarkan di File Explorer (klik 2×) → balas **nomor pilihan** →
semua VO video diganti + render ulang (~1 jam).

Butuh yang lebih ekspresif lagi? Ada opsi **Bark** (open source, bisa ekspresi
emosi/tertawa) — instalasi berat (~2 GB), bilang saja "coba Bark".

**Konsep voice cloning**: rekam suara Anda 30–60 dtk → encoder mengubah jadi
"sidik jari suara" (timbre/aksen) → model menulis teks baru dengan identitas itu.
Praktis: daftar ElevenLabs (gratis) lalu kasih API key-nya, atau "rekam suara"
(buka folder ini, rekam 2 kalimat, saya pakai XTTS lokal — berat, hasil lumayan).
