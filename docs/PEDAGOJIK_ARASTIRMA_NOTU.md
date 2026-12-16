# Notera Pedagojik Araştırma Notu: Literatür Kanıtı ve Tasarım Tercihleri

Bu belge, Notera Aydınger 2.0 öğrenme ve sınav çalışma akışlarına entegre edilen özelliklerde **ampirik literatür kanıtı** ile **ürün / tasarım tercihini** kesin olarak ayırmak için hazırlanmıştır. Gerçek sınav notu tahmini veya kanıt dışı genelleme yapılmaz.

---

## 1. Öğren / Yardımsız Dene Ayrımı ve Soluklaşan Çözümlü Örnekler

- **Literatür Kanıtı:**
  - Barbieri, C. A., Miller-Cotto, D., Clerjuste, S. N., & Chawla, K. (2023). *A meta-analysis of the worked examples effect on mathematics performance*. Educational Psychology Review (55 çalışma). Bağlantı: <https://doi.org/10.1007/s10648-023-09745-1>
  - Kanıt kapsamı: Özellikle başlangıç ve erken öğrenme evresinde **doğru çözümlü örneklerin** problem çözme yükünü azaltıp şema inşasını desteklediğini gösterir.
- **Notera Ürün / Tasarım Kararı:**
  - `workedExamples` akışı üç aşamalı kurgulanır: *(1) Tam doğru çözümü inceleme → (2) Son adım ve sonucu gizleyip öğrencinin tamamlaması → (3) Çözümü kapatıp farklı, doğrulanabilir ikinci bir soruyu yardımsız deneme.*
  - **Adım gizleme ürün kararıdır**; eksik veri olduğunda yapay ikinci soru asla uydurulmaz, dürüstçe boş durum gösterilir. İpucu veya çözüm açıldığında deneme **yardımlı** olarak etiketlenir ve yardımsız skora karıştırılmaz.

---

## 2. Günlük Karma Çalışma ve Ayarlanabilir Aralıklı Tekrar

- **Literatür Kanıtı:**
  - Murray vd. (2025): <https://eprints.whiterose.ac.uk/id/eprint/229807/>
  - Kalkülüs ve matematikte dönüşümlü/karma (interleaved) çalışma bulguları: <https://doi.org/10.1007/s10648-022-09677-2> ve <https://doi.org/10.1038/s41539-026-00450-6>
  - Kanıt kapsamı: Farklı soru tiplerini veya konuları bloklamak yerine dönüşümlü (interleaved) sıralamak ve soru başında **yöntem/konu adını gizlemek**, öğrencinin yalnızca işlemi değil *hangi yöntemi seçeceğini* ayırt etmesini destekler.
- **Notera Ürün / Tasarım Kararı:**
  - Günlük çalışmada vadesi gelmiş tekrarlar (`dueAtIso <= now`) öne alınır ve uygun olduğunda en az 2 bağımsız konu dönüşümlü sıralanır; cevap verilmeden önce konu/yöntem etiketi gizlenir.
  - En az 2 bağımsız konu yoksa yapay karıştırma yapılmaz; tek konu modu açıkça bildirilir.
  - Karışık sıralama sırasında her sorunun kendi kimliği (`questionId`), kaynağı ve rehber çapası korunur.
  - **`1 / 3 / 7` gün tekrar düzeni ayarlanabilir bir başlangıç yapılandırmasıdır**; her öğrenci ve her ders için tek bir evrensel “optimum” aralık iddiası taşımaz.

---

## 3. Kavram Öğrenimi ve İspat / Türetme Anlama

- **Literatür Kanıtı:**
  - Hodds, M., Alcock, L., & Inglis, M. (2014). *Self-explanation training improves proof comprehension*. Journal for Research in Mathematics Education (`ERIC EJ1028348`) — ispat anlama deneyleri.
  - Güncel matematiksel akıl yürütme ve kendi kendine açıklama araştırması: <https://doi.org/10.1080/0020739X.2025.2556867>
  - Kanıt kapsamı: Öğrencinin ispat adımlarını pasifçe okumak yerine kritik çıkarımlarda kendini açıklamasının kavrayışı artırdığını gösterir.
- **Notera Ürün / Tasarım Kararı:**
  - Her kavram için **Tanım**, **Örnek** ve **Koşulu Bozan Karşı Örnek** yazma alanları sunulur; ardından kaynak açılıp karşılaştırma yapılır.
  - İspat/türetmelerde **Varsayım** ve **Hedef** görünür tutulur; yalnızca seçili kritik geçiş adımlarında **`"Bu geçiş hangi tanım veya teoreme dayanıyor?"`** sorusu sorulur. **Her rutin cebirsel işlemi açıklama zorunluluğu konmaz.**
  - Serbest metinli kavram yanıtları ve açık ispatlar **asla otomatik doğru sayılmaz**; yalnızca kaynaklı öz değerlendirmeye tabi tutulur.

---

## 4. Etkileşimli Deneyde Tahmin → Gör → Gerekçelendir ve Açıklamalı Hata Dönütü

- **Literatür Kanıtı:**
  - Attali, Y., & van der Kleij, F. (2017). *Effects of feedback elaboration and feedback timing during computer-based practice in mathematics problem solving*. Computers & Education. Bağlantı: <https://doi.org/10.1016/j.compedu.2017.03.012>
  - Kanıt kapsamı: Yalnız doğru şıkkı/cevabı vermek (KCR) yerine hata nedenini açıklayan ayrıntılı dönüt ve ardından benzer ikinci bir pratik sorusu sunmanın matematik öğrenmesini güçlendirdiğini gösterir.
- **Notera Ürün / Tasarım Kararı:**
  - Özvektör deneyinde öğrenci önce tahmin seçer, ardından canlı SVG düzleminde sonucu görür ve tek cümleyle gerekçelendirir.
  - Yanlış tahminde yalnızca doğru şık yazılmaz; seçilen çeldiriciye özgü **hata nedeni**, **kaynaklı çözüm** ve uygunsa benzer ikinci takip sorusu sunulur.

---

## 5. Sınav Provası, Yardım Sızıntısının Önlenmesi ve Dürüst Metrikler

- **Literatür Kanıtı (Dolaylı Kanıt):**
  - Bastani, H., Bastani, O., Sungu, A., Ge, H., Kabakcı, Ö., & Mariman, R. (2025). *Generative AI without guardrails can harm learning: Evidence from high school mathematics*. PNAS. Bağlantı: <https://doi.org/10.1073/pnas.2422633122>
  - Uyarı / Sınır: Bu çalışma **lise matematiğinde AI yardımı üzerine dolaylı bir kanıttır**; doğrudan üniversite derslerine aynı katsayıyla genellenmez, ancak çözüm/ipucu kolaycılığının yardımsız sınav performansını maskeleyebileceğine işaret ettiği için ihtiyatlı tasarım kuralı olarak ele alınır.
- **Notera Ürün / Tasarım Kararı:**
  - **Sınav Provası** modunda çözüm ve ipuçları prova bitimine kadar tamamen gizlidir.
  - Sonuç özetinde 5 metrik birbirinden kesin biçimde ayrılır:
    1. **İlk Yardımsız Deneme (Yeni Soru)**
    2. **Gecikmeli Yardımsız Başarı (Aynı Soru Tekrarı)** — *aynı soruyu hatırlama yeni soruya aktarım sayılmaz*
    3. **Yardımlı Çalışma** — *yardımsız başarı pay ve paydasına sızdırılmaz*
    4. **Öz Değerlendirme (Serbest Yanıt / İspat)**
    5. **Puan Dışı / Çelişkili Maddeler**
  - Paydası sıfır olan hiçbir metrikte `"0%"` veya yapay sayı gösterilmez; açıkça **`"Veri yok"`** yazılır.
