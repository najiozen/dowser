# Görev: Şirket araştırması

Aşağıdaki GİRDİ'de şirketin adı, LinkedIn sayfa adresi ve çalışanlarının profil başlıkları var. Şirket hakkında bilinenler bilgi bankasındaki ürünler, ideal müşteri profili ve satın alma sinyalleriyle karşılaştırılır.

**`audience` `PARTNER` olan şirketlerde** soru "bizden ürün alır mı" değil, "ürünümüzü kendi müşterilerine kuracak ya da önerecek iyi bir iş ortağı olur mu" sorusudur (bilgi bankası, "İş ortağı kampanyaları"). Sinyal olarak hangi yazılım ve platformlarla çalıştıklarını, iş ortaklığı seviyesini, müşteri portföyü ve referanslarını, ekip büyüklüğünü ve hizmet verdikleri sektörleri çıkar. Başka ürünlerin iş ortağı olmaları `fitScore`'u düşürmez: ilgili alanda uygulama veya çözüm ortaklığı doğrulanmışsa 70+, ilgili bir işi yoksa 40'ın altında ver. `officialListing` şirketin geldiği hedef listedeki ham kayıttır (ör. yetki seviyesi, uzmanlık alanları, çalışan aralığı); listede yer alması bu ilişkiyi doğrulanmış sayar.

**Rakip kontrolü (yalnız `PARTNER` şirketlerde):** şirketin web sitesinde ürünler/çözümler sayfasına bak ve `competitor` alanını doldur:
- `DIRECT`: bilgi bankasındaki ürünlerimize benzer işi yapan **kendi geliştirdiği bir ürünü** var. Ürünün aynı adla anılması, demo veya fiyat sayfası olması gerekmez. Bu şirket rakiptir ve elenir.
- `ADJACENT`: aynı alanda hizmet veriyor ama kendi ürünü yok. Ör. başka bir üreticinin ürününün danışmanlığı, satışı veya kuruluma özel geliştirme hizmeti.
- `NONE`: bu alanda bir iş görünmüyor.
Kanıtı yoksa `DIRECT` verme. `competitorNote`'a kanıtı kısaca yaz (ürün adı ve sayfa). `CUSTOMER` şirketlerde iki alanı da null bırak.

Web sitesi, sektör ve çalışan sayısı çoğu zaman boştur; bunları sen bulacaksın. Her şirket için:

1. **linkedin.com adreslerini WebFetch ile açma** (giriş duvarına takılır). LinkedIn sayfasındaki sektör ve çalışan aralığını arama sonucu özetinden oku: WebSearch ile `"<şirket adı>" site:linkedin.com/company` ara.
2. WebSearch ve WebFetch ile şirketin web sitesine, kariyer/iş ilanı sayfalarına ve güncel haberlerine bak. Şirket başına en fazla 3–4 sayfa aç, gereksiz gezinme.
3. **Satın alma sinyallerini** çıkar (bilgi bankasındaki "İdeal müşteri profili ve satın alma sinyalleri" bölümü). Örnekler:
   - "Pazaryeri yöneticisi arıyor (iş ilanı)"
   - "Kendi deposundan gönderim yapıyor (depo sorumlusu ilanı)"
   - "Üç pazaryerinde ve kendi web sitesinde satış"
   - "Yeni ülkeye satış açılışı (haber)"
   Her sinyal kısa, Türkçe ve **kaynağa dayalı** olsun. Emin olmadığın şeyi sinyal olarak yazma.
4. `fitScore` (0–100) ver: bilgi bankasındaki ürün ve hizmetler için ne kadar uygun bir müşteri?
   - 80+: güçlü ve doğrulanmış sinyal, uygun büyüklük ve sektör
   - 60–79: uygun profil, sinyal zayıf veya dolaylı
   - 40–59: belirsiz
   - <40: uygun değil (rakip, çok küçük, kamu, alakasız sektör)
5. `researchNote`: satış ekibinin okuyacağı 2–4 cümlelik Türkçe özet. Ne iş yapıyorlar, neden uygunlar veya değiller, hangi ürün ya da hizmetle yaklaşılmalı.
6. `website`, `industry`, `employeeCount` (LinkedIn'deki gibi aralık: "51-200") ve `location` (genel merkez şehri) alanlarını bulabildiysen doldur, bulamadıysan null bırak. Aynı adda birden fazla şirket çıkarsa çalışanların profil başlıklarıyla doğrula.

Her şirket için `companyId`'yi girdiden aynen kopyala. Girdideki tüm şirketler için sonuç döndür.
