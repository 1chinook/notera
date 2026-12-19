# `notera/python` — Local-First Python Motoru

`notera` uygulamasının çevrimdışı/yerel ses işleme, konuşmacı ayrıştırma, PDF/tahta OCR ve sembolik matematik doğrulama arka ucudur. Node katmanından [`src/core/local/python-bridge.ts`](../src/core/local/python-bridge.ts) aracılığıyla `notera_local.cli` üzerinden çağrılır.

## Modüller (`notera_local/`)

| Modül | Görev |
|---|---|
| `cli.py` | Node köprüsünden stdin/argüman alan ana CLI giriş noktası (`probe`, `benchmark` ve işleme komutları). |
| `hardware.py` | CUDA / CPU donanım algılama ve DLL/hassasiyet yapılandırması. |
| `audio_engine.py` | Yerel Whisper (`large-v3-turbo` / `local-whisper-v3`) transkripsiyon ve bağlamlı yeniden çözümleme. |
| `audio_v4.py`, `v4_worker.py` | Audio Engine v4 işçisi, zaman aşımı koruması ve monoton kelime hizalama. |
| `audio_eval.py` | JiWER tabanlı transkripsiyon doğruluk/hata oranı ölçümü. |
| `diarization.py` | Silero VAD sessizlik/konuşma tespiti, akustik konuşmacı kümeleme ve temiz WAV dışa aktarımı. |
| `pdf_engine.py` | `pdfplumber`, `pypdfium2` ve `RapidOCR` ile yerel PDF/slayt metin ve görsel çıkarımı. |
| `vision_ocr.py` | OpenCV ön işleme, `RapidOCR` ve `RapidLaTeXOCR` ile yerel tahta OCR. |
| `math_verify.py` | `SymPy` ve `latex2sympy2-extended` ile sembolik denklem/ifade doğrulama. |
| `benchmark.py` | Yerel donanım ve motor performans ölçümü. |

## Sanal Ortamlar ve Bağımlılıklar

- **Temel yerel motor (`.venv`):** `requirements-local.txt`
- **Audio Engine v4 (`.venv-v4`):** `requirements-v4.lock`
- **Ses değerlendirme ek paketleri:** `requirements-audio-eval.txt`

## Testler

```powershell
# Audio Engine v4 ve eval birim testleri (test_audio_eval.py, test_audio_v4.py)
.\.venv-v4\Scripts\python.exe -m unittest discover -s python -p "test_*.py" -v
```
