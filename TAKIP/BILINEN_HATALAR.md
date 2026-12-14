# notera · Bilinen hatalar

| Kimlik | Tür | Öncelik | Durum | Bulgu | Kapanış ölçütü | Kaynak |
| --- | --- | --- | --- | --- | --- | --- |
| BUG-001 | Kurulum sınırı | P3 | Açık | Gemini tabanlı tahta OCR ve ders sentezi için proje kökünde `.env` içine `GEMINI_API_KEY` tanımlanmalıdır. | Eksik API anahtarı kullanıcıya arayüzde açıkça bildirilir ve doğrulama testi sağlanır. | ../.env.example |
