# FIXPRO – Teknik Servis Yönetim Sistemi

Bilgisayar ve elektronik cihaz teknik servis işletmeleri için geliştirilmiş, rol tabanlı, çoklu dil destekli (TR, EN, DE, FR) ve SQLite veritabanı kullanan tam kapsamlı teknik servis yönetim uygulaması.

## Öne Çıkan Özellikler

- **3 Kullanıcı Rolü:** Yönetici, Teknisyen ve Müşteri panelleri; oturum yönetimi ve rol bazlı yetkilendirme.
- **QR Kodlu Takip Etiketi & Servis Fişi:** Her kayıt için yazdırılabilir QR etiket ve servis kabul/teslim fişi (`/track?code=...` üzerinden anlık takip).
- **Parça & İşçilik Dökümü:** Kalem kalem ücret dökümü, teknisyen tamir sonrası fotoğrafı, 5 aşamalı teslim öncesi test kontrol listesi, garanti takibi ve kayıt içi mesajlaşma.
- **Müşteri Ödeme & Ücret Onayı:** Kalan bakiye takibi, simülasyon kart ödeme formu ve tamir ücreti onayı.
- **Çoklu Dil Desteği:** Türkçe (`tr.json`), İngilizce (`en.json`), Almanca (`de.json`) ve Fransızca (`fr.json`).

## Teknolojiler

- **Backend:** Node.js (`>= 22.5.0`, yerleşik `node:sqlite`), Express.js, `express-session`, `bcryptjs`, `multer`, `qrcode`
- **Veritabanı:** SQLite (`data/fixpro.db` ilk çalıştırmada otomatik oluşturulur ve örnek verilerle başlatılır)
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (SPA yönlendirme, çoklu dil JSON yükleyici)

## Kurulum ve Çalıştırma

```bash
npm install
npm start
```

Ardından tarayıcınızdan **`http://localhost:3000`** adresine gidin. (Windows'ta doğrudan `baslat.bat` dosyasını da kullanabilirsiniz.)

## Örnek Test Hesapları

| Rol | E-posta | Şifre |
| --- | --- | --- |
| **Yönetici** | `admin@fixpro.local` | `Admin123!` |
| **Teknisyen** | `ahmet@fixpro.local` | `Tech123!` |
| **Teknisyen** | `zeynep@fixpro.local` | `Tech123!` |
| **Müşteri** | `ali@example.com` | `Cust123!` |
| **Müşteri** | `elif@example.com` | `Cust123!` |

Örnek takip numaraları: `FXP-2026-1001`, `FXP-2026-1002`, `FXP-2026-1003`
