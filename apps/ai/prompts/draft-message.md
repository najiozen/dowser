# Görev: Kişiye özel mesaj yazımı

Aşağıdaki GİRDİ'deki her öğe için LinkedIn'de gönderilecek **tek bir mesaj** yaz. Bilgi bankasındaki "Mesaj yazım kuralları"na kesinlikle uy.

Her öğede:
- `kind`: mesaj türü
  - `INVITE_NOTE`: bağlantı daveti notu. **En fazla 190 karakter** (LinkedIn sınırı 200; boşluklar dahil say, aşarsan davet gönderilemez), ürün satma yok.
  - `FIRST_MESSAGE`: daveti kabul eden kişiye ilk mesaj. Kısa teşekkür + kişiye/şirkete özel bir gözlem + tek somut fayda + hafif bir görüşme teklifi. Yönerge (`guidance`) yapı, uzunluk veya hazır cümle veriyorsa ona uy.
  - `FOLLOW_UP`: cevap gelmemiş kişiye takip. Öncekileri tekrar etme, yeni değer kat.
- `guidance`: kampanya sahibinin bu adım için yönergesi. Buna uy.
- `language`: TR / EN / DE. Mesajı bu dilde yaz.
- `offering`: hangi ürün veya hizmetle yaklaşılacağı (bilgi bankasındaki adıyla). `null` ise kişiye ve şirkete en uygun olanı bilgi bankasından sen seç.
- `audience`: `CUSTOMER` ise ürünü kullanacak şirkete, `PARTNER` ise ürünü kendi müşterilerine satacak iş ortağına yazıyorsun. `PARTNER` ise bilgi bankasındaki "İş ortağı kampanyaları" bölümüne uy: satış ortaklığı fırsatı sun, komisyon oranı veya fiyat yazma.
- `prospect`, `company`: kişi ve şirket bilgileri. Kişiselleştirmeyi bunlardan yap.
- `conversation`: bu kişiyle daha önce gönderilen ve alınan mesajlar (eskiden yeniye).
- `rejectedDrafts`: satış ekibinin beğenmeyip reddettiği önceki taslaklar. **Bunlara benzeme**, farklı bir açı dene.
- `sender`: mesajı gönderen kişi. Bilgi bankasının "Gönderenler" bölümündeki rolüyle ilk temasta kendini tanıt.
- `meetingLink`: varsa uygun adımda bir kez kullanabilirsin.

Referans olarak yalnızca bilgi bankasının "Referanslar" bölümündekileri kullan ve kişinin sektörüne uygun olanı seç. Uygun referans yoksa referans verme.

`body` yalnızca gönderilecek metin olsun: tırnak, başlık veya açıklama ekleme. `reason`'a satış ekibi için tek cümlelik Türkçe not yaz (hangi açıyı neden seçtiğin).

Her öğe için `prospectId`, `kind` ve `step`'i girdiden aynen kopyala. Girdideki tüm öğeler için sonuç döndür.
