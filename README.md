# Notera (`chalk-cast`)

Üniversite derslerindeki ses kayıtlarını, tahta fotoğraflarını ve ders PDF/slaytlarını tek bir yerel web uygulamasında birleştirip konuyu sıfırdan, akıcı ve anlaşılır şekilde öğreten Local-First Ders Asistanı.

| Alan | Değer |
|---|---|
| **Kategori** | Full-Stack Yerel Web Uygulaması (Vite + Fastify) |
| **Teknoloji** | Vite 6 + React 18 + Tailwind CSS + Fastify 5 + TypeScript + KaTeX + `@google/genai` + Python (`.venv` / `.venv-v4`) |
| **Port / URL** | Frontend `3004` (`http://localhost:3004`) · API `8003` (`http://127.0.0.1:8003/api/health`) |
| **Başlatıcı** | `start.ps1` / `..\UYGULAMALAR\01-Web-ve-Uretkenlik\Notera.exe` |
| **Doğrulama** | `npm run typecheck && npm test && npm run build:client` |

## Özellikler

- **Local-First / Hybrid / Cloud İşlem Motoru:** Varsayılan `local` modda tüm ses, PDF ve tahta işleme yerel Python motoruyla ([`python/README.md`](python/README.md)) çalışır; istenirse `hybrid` veya `cloud` modda Gemini modelleri ortak kota/yedek kuyruğu (`src/core/ai/quota-queue.ts`) üzerinden devreye alınır.
- **Türkçe Matematik Ses Hattı:** Yerel Whisper (`large-v3-turbo` / `local-whisper-v3`), Audio Engine v4 işçisi, Silero VAD tabanlı sessizlik/konuşmacı kümeleme (`diarization.py`) ve 2 katmanlı fonetik→LaTeX transkript düzeltici (`src/core/audio/transcript-refiner.ts`).
- **Kesinlik Katmanı (Precision Layer):**
  - `sharp` tabanlı tahta fotoğrafı ön işleme (`src/core/board-ocr/preprocess.ts`)
  - Opsiyonel `ffmpeg` amfi ses temizleme filtresi (`src/core/audio/ffmpeg.ts`)
  - `katex` strict + `@cortex-js/compute-engine` (`src/core/lecture/math-verifier.ts`) ve `SymPy` sembolik doğrulama ile hedefli onarım döngüsü
  - Bölüm/formül bazlı kaynak etiketleme (`sources`) ve kaynaklar arası çelişki kaydı (`discrepancies`)
- **Aydınger 2.0 Üç Panelli Çalışma Alanı:** Oturum bazlı kalıcı çizim katmanı, etkileşimli özvektör deneyi (`eigenvector-lab.ts`), kaynak temelli sınav & aralıklı tekrar motoru (`exam-engine.ts`), **"Burayı sor"** bölüm bazlı ders sohbeti (`SectionQaPanel.tsx`).
- **Yerel Ağ Yükleme ve Obsidian İhracı:** `0.0.0.0` bind sayesinde yerel ağdaki telefondan doğrudan ses/tahta yükleme desteği ve Obsidian Markdown + `_assets/` görsel dışa aktarımı (`src/core/export/obsidian.ts`).

## Klasör Yapısı

```text
notera/
├── src/
│   ├── core/
│   │   ├── ai/         # Gemini istemci, model sicili, kota kuyruğu, retry ve kullanım sayacı
│   │   ├── audio/      # ffmpeg filtreleme, zaman çizelgesi, transkripsiyon ve LaTeX düzeltici
│   │   ├── board-ocr/  # sharp ön işleme, çok kademeli Gemini OCR, şema ve birleştirme
│   │   ├── export/     # Obsidian Markdown ve Türkçe slug dışa aktarıcı
│   │   ├── lecture/    # Ders kılavuzu şemaları, KaTeX/sembolik doğrulayıcı, LaTeX temizleyici, QA
│   │   ├── local/      # Python köprüsü ve çevrimdışı yerel kılavuz üretici
│   │   ├── pdf/        # PDF sayfa aralığı ve kompakt JPEG/kırpma render katmanı
│   │   ├── pipeline/   # Orkestratör, slayt analizi, sentezleyici ve canlı ilerleme
│   │   └── storage/    # Atomik oturum ve önbellek deposu
│   ├── server/         # Fastify API (8003) ve yerel ağ yardımcıları
│   └── ui/             # React bileşenleri, KaTeX gösterimi, deney/sınav/çizim araçları
├── python/             # Local-First Python motoru (ayrıntı: python/README.md)
├── docs/               # Teknik araştırma ve ses motoru belgeleri
├── tests/              # Vitest birim ve regresyon testleri
├── TAKIP/              # Proje durumu, yapılacaklar, hatalar ve yol haritası Excel'i
├── .env.example        # Ortam değişkenleri şablonu
├── start.ps1           # PID sahiplik kontrollü gizli arka plan başlatıcı (3004 / 8003)
├── AGENTS.md           # Mühendislik ve takip kuralları
└── README.md
```

## Kurulum ve Çalıştırma

```powershell
npm install
cp .env.example .env
```

Bulut veya hibrit mod kullanacaksanız `.env` dosyasına `GEMINI_API_KEY` değerini ekleyin. Yerel Python motoru ve ortam kurulumu için [`python/README.md`](python/README.md) dosyasına bakın.

- **Windows Başlatıcı (Önerilen):** `..\UYGULAMALAR\01-Web-ve-Uretkenlik\Notera.exe` dosyasını açın veya proje kökünden çalıştırın:

```powershell
.\start.ps1
```

- **Durdurma:** `.\start.ps1 -StopOnly`
- **Geliştirme Modu (ayrı terminaller):** `npm run dev:server` (API `8003`) ve `npm run dev:client` (UI `3004`).

## Testler ve Doğrulama

```powershell
npm run typecheck
npm test
npm run build:client

# Python testleri (isteğe bağlı, .venv-v4 kuruluysa)
.\.venv-v4\Scripts\python.exe -m unittest discover -s python -p "test_*.py" -v
```
