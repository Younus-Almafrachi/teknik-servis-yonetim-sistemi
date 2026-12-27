# Teknik Servis Yönetim Sistemi

Bilgisayar ve elektronik cihaz teknik servislerinin iş süreçlerini dijital ortamda yönetmek için geliştirilmiş, rol tabanlı ve çoklu dil destekli tam kapsamlı web uygulaması.

## Ne İşe Yarar?

Müşterilerin arızalı cihazlarını kayıt altına almayı, teknisyenlere iş atamayı, tamir aşamalarını QR kod üzerinden canlı takip etmeyi, parça/işçilik maliyetlerini hesaplamayı ve müşteriden ücret onayı almayı tek bir sistemde toplar.

## Öne Çıkan Özellikler

- **Rol Tabanlı 3 Ayrı Panel:** Yönetici, Teknisyen ve Müşteri girişleri ile yetkilendirilmiş ekranlar.
- **QR Kodlu Takip & Servis Fişi:** Her servis kaydı için yazdırılabilir QR etiket ve servis kabul/teslim fişi (`/track?code=...` üzerinden anlık durum sorgulama).
- **Detaylı Tamir Süreci:** Parça ve işçilik kalemi ekleme, tamir sonrası fotoğraf yükleme, 5 aşamalı teslim öncesi test kontrol listesi, garanti takibi ve kayıt içi mesajlaşma.
- **Ücret Onayı & Ödeme Simülasyonu:** Müşteri panelinden kalan bakiye görüntüleme, tamir ücreti onayı ve simülasyon ödeme ekranı.
- **Çoklu Dil Desteği:** Türkçe, İngilizce, Almanca ve Fransızca arayüz desteği.

## Kullanılan Teknolojiler

- **Backend:** Node.js (`>= 22.5.0`, yerleşik `node:sqlite`), Express.js, `express-session`, `bcryptjs`, `multer`, `qrcode`
- **Veritabanı:** SQLite (ilk çalıştırmada `data/fixpro.db` otomatik oluşturulur ve örnek veriler yüklenir)
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (SPA yapısı ve JSON tabanlı çoklu dil sistemi)

## Kurulum ve Çalıştırma

```bash
npm install
npm start
```

Uygulama başlatıldıktan sonra tarayıcıdan **`http://localhost:3000`** adresini açabilirsiniz. *(Windows'ta klasördeki `baslat.bat` dosyasını çalıştırmak da yeterlidir.)*

## Örnek Test Hesapları

| Rol | E-posta | Şifre |
| --- | --- | --- |
| **Yönetici** | `admin@fixpro.local` | `Admin123!` |
| **Teknisyen** | `ahmet@fixpro.local` | `Tech123!` |
| **Teknisyen** | `zeynep@fixpro.local` | `Tech123!` |
| **Müşteri** | `ali@example.com` | `Cust123!` |
| **Müşteri** | `elif@example.com` | `Cust123!` |

Örnek cihaz takip kodları: `FXP-2026-1001`, `FXP-2026-1002`, `FXP-2026-1003`
