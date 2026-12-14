# notera · Yapılacaklar

Öncelik P1, P2 veya P3. Durum için Bekliyor, Çalışılıyor, Engelli, Doğrulanacak veya Tamamlandı kullan.

| Kimlik | Öncelik | Durum | İş | Kabul ölçütü | Kaynak |
| --- | --- | --- | --- | --- | --- |
| IS-001 | P2 | Tamamlandı | Genel çalışma alanı şablonuna, port envanterine ve başlatıcı altyapısına entegre et | `AGENTS.md`, `TAKIP/`, `.agents/skills.json`, `start.ps1`, `ports.json` (3004/8003) ve `Notera.exe` doğrulanır. | ../start.ps1 |
| IS-002 | P1 | Bekliyor | Ses yükleme ve zaman damgalı Gemini transkripsiyon hattını kur | Ders ses dosyası API üzerinden yüklenir, parçalanır/işlenir ve zaman damgalı Türkçe transkript önbelleğe kaydedilir. | ../src/server/index.ts |
| IS-003 | P1 | Bekliyor | Çok kipli ders sentezi (ses + tahta OCR + PDF) ve oturum deposunu kur | Üç kaynak birleştirilip sıfırdan akıcı `LectureGuideDocument` üretilir ve arayüzde KaTeX + Obsidian ihracıyla gösterilir. | ../src/core/ai/index.ts |
| IS-004 | P2 | Bekliyor | Etkileşimli "Anlamadığım Yeri Sor" ders sohbetini ekle | Öğrenci üretilen anlatımdaki bir bölüm hakkında kaynaklara dayalı takip sorusu sorabilir. | ../src/ui/App.tsx |
