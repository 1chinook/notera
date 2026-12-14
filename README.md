# chalk-cast

Üniversite derslerindeki ses kayıtlarını, tahta fotoğraflarını ve ders PDF/slaytlarını tek bir yerel web uygulamasında birleştirip konuyu sıfırdan, akıcı ve anlaşılır şekilde öğreten yerel Ders Asistanı.

## Mimari

- **Frontend:** Vite + React + Tailwind CSS + KaTeX
- **Backend:** İnce yerel Fastify sunucusu (`0.0.0.0` bind ile yerel ağdaki telefon tarayıcısından doğrudan ses/tahta yükleme desteği)
- **AI Katmanı:** `@google/genai` v3 Interactions API + `zod` şema doğrulaması

## Kurulum

```bash
npm install
cp .env.example .env
```

Gerekli `GEMINI_API_KEY` değerini `.env` dosyasına ekleyin.

## Çalıştırma

Proje kökünden `.\start.ps1` ile başlatılabilir (Frontend: `http://localhost:3004`, API: `http://127.0.0.1:8003/api/health`).
