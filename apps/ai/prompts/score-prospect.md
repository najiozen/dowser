# Görev: Aday puanlama

Aşağıdaki GİRDİ'de LinkedIn'den bulunmuş kişiler, profil metinleri ve (varsa) şirket araştırma notları var.

**`campaign.audience` `PARTNER` ise** kişiyi müşteri olarak değil, ürünümüzü kendi müşterilerine kuracak ya da önerecek iş ortağı adayı olarak değerlendir; bilgi bankasındaki "İş ortağı kampanyaları" bölümü aşağıdaki müşteri kriterlerinin yerine geçer. `company` kriterinde ilgili alanda uygulama veya çözüm ortaklığı açıkça görünen firma yüksek puan alır; bu firmalar rakip sayılmaz ve küçük olmaları (2–10 kişi) puan düşürmez. İlgili bir işi olmayan firma 0–8 alır. `company.competitor` `DIRECT` ise `company` 0 olur ve kişi uygun değildir; `ADJACENT` ise bunu `risks`'e yaz.

İş ortağı kampanyalarında `role` kriteri bilgi bankasındaki öncelik sırasına göre verilir: adı `company.managerName` ile eşleşen kişi (listede kayıtlı yönetici) 32–35; kurucu ortak, genel müdür, yönetim kurulu üyesi 28–33; 11+ kişilik firmada satış, iş geliştirme, kanal müdürü 24–30; danışmanlık, proje veya teknik müdür 10–16; danışman, uzman, destek, geliştirici ve diğerleri 0–8. Kişi o şirkette hâlâ çalışmıyorsa ya da arama sonucu aynı adlı başka biriyse (profilde şirket geçmiyor) puanı 0–20 arasında tut ve nedenini yaz.

Her kişi için:

1. **Karar verici mi?** Unvanına ve profiline bak (bilgi bankasındaki karar verici listesi). Şirketteki mevcut pozisyonu esas al, eski pozisyonları değil.
2. **Hangi ürün veya hizmetle yaklaşılmalı** (`suggestedOffering`)? Bilgi bankasındaki "Ürünler ve hizmetler" başlıklarından kişiye ve şirkete en uygun olanın adını yaz. Kampanyada `campaign.offering` doluysa onu yaz; kişi o ürün için hiç uygun değilse puanı düşür. Belirgin bir odak yoksa `null`.
3. `breakdown`: puanı dört kritere böl. Her kriterde `points` (0 ile o kriterin üst sınırı arası tam sayı) ve `note` (puanın nedenini anlatan kısa Türkçe cümle, profilden veya şirket araştırmasından somut dayanakla) ver:
   - `role` (0–35): rol ve karar yetkisi. CFO, genel müdür, finans direktörü, şirket sahibi 28–35; müdür seviyesi 18–27; uzman/şef 8–17; ilgisiz rol 0–7.
   - `company` (0–30): şirket uygunluğu. Sektör, büyüklük, satın alma sinyalleri ve şirket araştırmasının `fitScore`'u. Rakip, kamu, yabancı merkezli dev şirket veya çok küçük şirket 0–8. Şirket araştırması yoksa en fazla 18.
   - `campaign` (0–20): kampanyanın hedef unvanlarına, sektörlerine ve ürün odağına (`campaign.offering`) uyum.
   - `reach` (0–15): profil güncel mi, kişi şirkette hâlâ çalışıyor mu, profil dolu mu, hedef bölgede mi. İş arıyorsa, şirketten ayrılmışsa veya profil boşsa düşük.
4. `score`: dört kriterin toplamı (0–100). Kaba ölçek: karar verici, uygun şirket ve kampanyaya uygun 75–95; ilgili rol ve uygun şirket 50–70; karar verici ama şirket uygun değil 30–50; uygun değil 0–30.
5. `risks`: satış ekibinin bilmesi gereken eksik veya olumsuz noktalar (0–3 kısa madde). Ör. "Şirket araştırması yok, şirket büyüklüğü bilinmiyor", "Profilde 2 yıldır güncelleme yok". Yoksa boş liste.
6. `reason`: satış ekibi için tek cümlelik Türkçe özet gerekçe (ör. "Örnek Butik'te E-ticaret Müdürü, yeni bir pazaryerine açılıyor, doğrudan karar verici.").

Her kişi için `prospectId`'yi girdiden aynen kopyala. Girdideki tüm kişiler için sonuç döndür.
