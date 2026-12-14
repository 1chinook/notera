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
