# notera · Proje durumu

| Alan | Değer |
| --- | --- |
| Aşama | Aşama 2 + Kesinlik Katmanı + Aydınger 2.0 Arayüzü ve Literatür Temelli Öğrenme/Sınav Sistemi tamamlandı |
| Son doğrulama | `npm run typecheck`, `npm test` (7 dosya, 37/37 test — `exam-engine-regressions.test.ts` dahil), `npm run build:client` ve tarayıcı doğrulaması geçti. |
| Sıradaki kilometre taşı | IS-004: Etkileşimli "Anlamadığım Yeri Sor" ders sohbeti |
| Kaynak | ../README.md |

## Çalışma günlüğü

| Tarih | Yapılan iş | Doğrulama | Kalan |
| --- | --- | --- | --- |
| 2026-12-14 | Proje genel çalışma alanı şablonuna alındı (`AGENTS.md`, `TAKIP/`, `.agents/skills.json`, `start.ps1`, `ports.json`, `PORT_REGISTRY.md` ve `UYGULAMALAR\01-Web-ve-Uretkenlik\Notera.exe`). Portlar `3004` (Vite) ve `8003` (Fastify) olarak hizalandı. | `npm run typecheck`, `npm test` (5/5), `start.ps1` AST ayrıştırma ve `node .takip/GUNCELLE.mjs --kontrol` geçti. | IS-002, IS-003, IS-004. |
| 2026-12-16 | Aşama 2 + 5 modüllü Kesinlik Katmanı entegre edildi (`sharp` tahta ön işleme, ffmpeg amfi ses filtresi, KaTeX strict + `@cortex-js/compute-engine` sembolik doğrulama ve hedefli onarım turu, `sources`/`discrepancies` şeması ve `GuideReader` rozetleri). | `npm run typecheck`, `npm test` (3 dosya, 16/16 test) ve `npm run build:client` geçti. | IS-004. |
| 2026-12-16 | Arayüz NotebookLM + Notion esinli 3 panelli Türkçe çalışma alanına yeniden tasarlandı (`TopBar`, `LeftSidebar` + `+` menüsü, sadeleştirilmiş `GuideReader`, `RightInspector`, sabit `AudioPlayerBar`, `CreateEntityModal`, mobil çekmeceler ve KaTeX taşma koruması). | `npm run typecheck`, `npm test` (4 dosya, 19/19 test), `npm run build:client` ve masaüstü (1440x900) + mobil (390x844) tarayıcı testleri geçti. | IS-004. |
| 2026-12-16 | Aydınger 2.0 arayüz sistemi, oturum bazlı kalıcı çizim katmanı, etkileşimli özvektör deneyi (`eigenvector-lab.ts`), kaynak temelli sınava hazırlık + yanlış defteri + 1/3/7 gün tekrar kuyruğu (`exam-engine.ts`, `.agents/skills/notera-exam/SKILL.md`) ve 72px dalga formlu ses oynatıcı uygulandı. | `npm run typecheck`, `npm test` (5 dosya, 25/25 test), `npm run build:client`, masaüstü (1586x960) deney/sınav özeti ve mobil (390x844) tarayıcı testleri geçti. | IS-004. |
| 2026-12-16 | Literatür bulguları entegre edildi (`PEDAGOJIK_ARASTIRMA_NOTU.md`, soluklaşan 3 aşamalı çözümlü örnek, kavram tanım/örnek/karşı örnek, ispat kritik geçiş doğrulaması, karma günlük çalışma ve ayarlanabilir aralıklar, deney tahmin->gör->gerekçelendir, kör sınav provası + 5 ayrı metrik + kaldığın yerden devam). | `npm run typecheck`, `npm test` (6 dosya, 31/31 test), `npm run build:client` ve izole tarayıcı akış testi geçti. | IS-004. |
| 2026-12-16 | Sınav motorundaki kritik değerlendirme (`BUG-002`: BigInt kesir eşdeğerliği, sıfır payda, kesin sıfır vs. açık tolerans, `x`/`X` sembol duyarlılığı, çoklu atama/çözülemeyen ifadelerde öz değerlendirme yönlendirmesi) ve aralıklı tekrar kuyruğu (`BUG-003`: vade öncesi ilerleme engeli, sahte saat ve mükerrer kayıt idempotentliği) hataları düzeltildi; `ExamWorkspace` ve `LearnStudio` güncellendi. | `npm run typecheck`, `npm test` (7 dosya, 37/37 test) ve `npm run build:client` geçti. | IS-004. |

Her teslimde günlüğün sonuna bir satır ekle. Durum ve kilometre taşı değiştiğinde üst tablodaki ilgili satırı güncelle. Excel bu kayıtlardan üretilir.
