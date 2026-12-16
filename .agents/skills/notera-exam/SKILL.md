---
name: notera-exam
description: Source-grounded exam preparation, faded worked examples, interleaved spaced study, concept/proof comprehension, experiment predict-observe-justify, mistake analysis, and Aydınger 2.0 acceptance criteria for Notera.
---

# Notera Öğrenme, Sınava Hazırlık ve Kaynak Doğrulama Kılavuzu

Bu kılavuz, Notera uygulamasındaki **Öğrenme Stüdyosu**, **Günlük Karma Çalışma**, **Etkileşimli Deney Tahmini**, **Sınav Provası**, **Yanlış Defteri** ve **Aralıklı Tekrar Kuyruğu** akışlarının uyulması zorunlu pedagojik ve teknik kurallarını tanımlar. Araştırma dayanakları ve ürün kararları ayrımı için [PEDAGOJIK_ARASTIRMA_NOTU.md](../../../docs/PEDAGOJIK_ARASTIRMA_NOTU.md) dosyasına bakın.

## 1. Kaynakla Doğrulama (Source Grounding)

- Her soru, çözümlü örnek, kavram kartı ve ispat adımı yalnızca ilgili ders oturumunun doğrulanmış `LectureGuideDocument` içeriğinden üretilir.
- Her madde en az bir tıklanabilir kaynak bağlantısı taşımalıdır (`Ses MM:SS`, `Tahta #N`, `Slayt s. P`, veya `section-...` / `example-...` rehber çapası).
- **Çelişki ve Doğrulama Süzgeci:**
  - Soru veya çözümü `guide.discrepancies` ile kesişiyorsa,
  - Bağlı öğede `mathVerification.itemStatuses[key].status === 'warning'` varsa,
  - Veya ses/tahta/slayt birincil kaynağı eksikse:
  - Madde `scoringMode: 'unverifiable'` olur; kesin otomatik puan verilmez ve uyarı gösterilir.

## 2. Öğren / Yardımsız Dene Ayrımı (Çözümlü Örnekler 3 Aşama)

- `workedExamples` için 3 aşamalı akış uygulanır:
  1. **Tam Doğru Çözüm:** Tüm adımlar ve sonuç incelenir (Barbieri vd. 2023).
  2. **Son Adımı Tamamla:** Son adım ve final cevabı gizlenir (ürün kararı); öğrenci tamamlar.
  3. **Yardımsız Farklı Soru:** Çözüm tamamen kapatılır ve rehberdeki *farklı* bir doğrulanabilir soru sorulur.
- Eksik veri varsa yapay alternatif soru **uydurulmaz**; dürüstçe boş durum gösterilir.
- Öğrenci aşama içinde ipucu veya çözümü açarsa deneme kalıcı biçimde `assisted = true` (**yardımlı**) olarak kaydedilir ve yardımsız skora katılmaz.

## 3. Günlük Karma Çalışma ve Ayarlanabilir Aralıklı Tekrar

- Öncelik sırası: Önce vadesi gelenler (`dueAtIso <= now`), ardından yeni sorular.
- Uygun olduğunda (en az 2 bağımsız konu varsa) sorular konular arası dönüşümlü (**interleaved**) sıralanır ve **cevap gönderilmeden önce yöntem/konu adı gizlenir** (Murray vd. 2025; kalkülüs karma pratik literatürü).
- En az 2 bağımsız konu yoksa tek konu modunda çalışılır.
- Karışık sıralama sırasında her sorunun kimliği, yanıt eşleşmesi ve kaynak bağlantıları eksiksiz korunur.
- Tekrar aralıkları varsayılan **`1 / 3 / 7` gün** olup kullanıcı tarafından ayarlanabilir; evrensel “optimum” aralık iddiası kurulmaz.

## 4. Kavram ve İspat / Türetme Anlama

- **Kavram Çalışması:** Tanım, örnek ve **koşulu bozan karşı örnek** yazma alanları sunulur; ardından kaynak açılıp karşılaştırılır.
- **İspat / Türetmeler:** **Varsayım** ve **Hedef** gösterilir; yalnızca seçili kritik geçiş adımlarında **`"Bu geçiş hangi tanım veya teoreme dayanıyor?"`** sorulur (her rutin işlemi açıklama zorunluluğu konmaz) ve sonra kaynak açılarak karşılaştırılır (Hodds vd. 2014 `ERIC EJ1028348`).
- Serbest metinli kavram yanıtları ve açık ispatlar **asla otomatik doğru sayılmaz**; yalnızca kaynaklı öz değerlendirme yapılır.

## 5. Etkileşimli Deneyde Tahmin → Gör → Gerekçelendir

- Deneyde (`EigenvectorCanvas`) önce öğrenciden tahmin seçmesi istenir, ardından canlı SVG güncellenir (`λ = 0` sıfır vektöründe `"yön tanımsız"`) ve tek cümlelik gerekçe yazılır.
- Yanlış tahminde yalnız doğru şık verilmez: seçilen çeldiricinin **hata nedeni**, **kaynaklı çözüm** ve uygunsa benzer ikinci soru sunulur (Attali & van der Kleij 2017).

## 6. Sınav Provası ve Yardım Sızıntısı Kuralı

- **Kör Prova:** İpuçları ve çözümler prova bitimine kadar tamamen gizlidir.
- **Katı Metrik Ayrımı:**
  - `İlk Yardımsız Deneme (Yeni Soru)`
  - `Gecikmeli Yardımsız Başarı (Aynı Soru Tekrarı)` — *aynı soruyu ezberleme yeni soruya aktarım sayılmaz*
  - `Yardımlı Çalışma` — *yardımsız başarıya asla eklenmez*
  - `Öz Değerlendirme (Serbest / İspat)`
  - `Puan Dışı / Çelişkili`
- **Boş Payda:** Payda `0` ise `"0%"` değil **`"Veri yok"`** gösterilir.
- Gerçek vize/final sınav puan tahmini asla üretilmez.
- Yarım kalan çalışma oturumu yerel depoda saklanır; sayfa yenilense bile **kaldığı yerden devam** edebilir.

## 7. Kabul Testleri

1. **Karışık Sıra ve Kimlik Koruma:** 2+ konulu dönüşümlü sırada cevap öncesi konu/yöntemin gizlenmesi, kimlik/kaynakların korunması; < 2 konuda tek konu modu.
2. **Tarih Sınırı ve Ayarlanabilir Aralıklar:** `dueAtIso <= now` öğelerin öne alınması, gelecek tarihlilerin gelmemesi, `1/3/7` dışı özel aralıkların işlemesi.
3. **Yardımın Puana Sızmaması:** `assisted: true` yanıtların `firstUnassisted` / `delayedUnassisted` sayaçlarına ve aralıklı tekrar ilerlemesine girmemesi.
4. **Yanlış Sonrası Tekrar & Aktarım Ayrımı:** Yanlış sorunun bugün kuyruğuna düşmesi; sonradan yardımsız doğru çözülünce yeni soru aktarımı değil gecikmeli tekrar başarısı sayılması.
5. **Açık İspatlar & Boş Veri:** Serbest ispatın `autoGraded: false` kalması; eksik workedExample/soru durumunda sahte alternatif uydurulmaması; boş paydada `"Veri yok"`.
6. **Kaldığın Yerden Devam:** Sayfa yenilemesi sonrası yarıda kalan günlük çalışma veya sınav provası adımının korunması.
