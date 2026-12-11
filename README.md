# SiKos

Aplikasi Android untuk mencari kos, mengajukan booking, mengelola tagihan sewa, melaporkan komplain, dan memberi ulasan. Flutter menggunakan pola MVVM dari materi kuliah. REST API Express memakai satu basis data Aiven for MySQL.

## Menjalankan secara lokal

Siapkan Flutter dan Android SDK, Node.js 22 atau lebih baru, serta satu database MySQL khusus SiKos. Untuk Aiven, ambil host, port, nama database, pengguna, kata sandi, dan sertifikat CA dari konsol Aiven.

Di folder backend, gunakan `.env.example` sebagai acuan konfigurasi lokal. Untuk Aiven, gunakan `DB_CA_PATH=certs/ca.pem` dan sertifikat CA proyek. Koneksi memverifikasi sertifikat serta hostname. Backend yang dikembangkan dari [repo SiKos](https://github.com/zude3/SiKos/tree/main/backend) tetap menyediakan `GET /health`, `GET /kos`, dan `GET /kos/:id`, dengan API lima modul di `/api`.

```powershell
Set-Location "C:\SiKos TB\backend"
npm.cmd ci --ignore-scripts
npm.cmd run migrate
npm.cmd start
```

Untuk basis data demo terpisah, aktifkan `DEMO_DATA=true` lalu jalankan `npm.cmd run seed`. Ini menambahkan 100 kos dan dua akun contoh serta mengaktifkan skenario bukti pertama ditolak dan bukti berikutnya diterima. Akun contoh memakai alamat `raka@sikos.test` dan `dinda@sikos.test`, dengan kata sandi demo `SiKos-Demo-2026`. Akun Raka memiliki sewa aktif dan sewa yang sudah berakhir untuk pengujian tagihan, komplain, dan ulasan.

Di terminal lain, jalankan Flutter. Emulator Android mengakses server di `10.0.2.2`. Untuk perangkat yang memakai `adb reverse tcp:3000 tcp:3000`, gunakan URL `http://127.0.0.1:3000`.

```powershell
Set-Location "C:\SiKos TB\mobile"
flutter pub get
flutter run --dart-define=API_URL=http://10.0.2.2:3000
```

Build debug mengizinkan HTTP untuk pengujian lokal. Gunakan URL HTTPS untuk build yang dipakai di luar lingkungan pengembangan.

## Pengujian

- Jalankan `npm.cmd test` di backend untuk aturan tanggal sewa dan periode tagihan.
- Jalankan `flutter analyze` dan `flutter test` di mobile untuk analisis dan pengujian widget.
- Jalankan `npm.cmd run test:aiven` dengan konfigurasi Aiven untuk menguji API lima modul dalam satu transaksi yang di-rollback. Tes mengonfirmasi bahwa data sintetis tidak tersimpan.
- Untuk tes integrasi, gunakan database terpisah bernama `sikos_test` atau `sikos_test_<sufiks>` yang baru dimigrasikan dan diisi seed. Aktifkan `DEMO_DATA=true` pada konfigurasi database uji. Jalankan `npm.cmd run test:mysql` di backend. Tes ini membuat booking, tagihan, komplain, dan ulasan uji.
- Jalankan `npm.cmd run test:load` pada database uji yang sama untuk mengukur pencarian 500 akun uji pada 100 kos. Tes memakai gelombang 20 permintaan bersamaan dan melaporkan waktu maksimum, persentil ke-95, serta jumlah kegagalan.
- Gunakan dua akun yang memilih kamar **A01** dengan tanggal yang bertumpang tindih di **Kos Pojok Utara** untuk mendemokan bentrok booking.

## Bukti uji

Pada 11 Desember 2026, migrasi penambahan tabel dan kolom diterapkan ke `defaultdb` di Aiven. Pengujian API kelima modul dan uji rollback lulus pada koneksi TLS. Pada MySQL 8.4.13 lokal dengan `ANSI_QUOTES`, skenario integrasi termasuk booking bersamaan lulus. Uji pencarian dengan 100 kos dan 500 akun sintetis pada 20 permintaan bersamaan mencatat p95 43 ms, maksimum 102 ms, dan nol kegagalan. Analisis dan tes widget Flutter juga lulus.

## Tabel Aiven per modul

| Modul | Tabel utama |
| --- | --- |
| M1 Pencarian | `kos`, `kamar`, `kos_foto`, `fasilitas`, `kos_fasilitas`, `favorit`, `riwayat_pencarian` |
| M2 Booking | `booking`, `booking_modul2`, `kamar` |
| M3 Pembayaran | `tagihan`, `bukti_pembayaran` |
| M4 Komplain | `komplain`, `komplain_foto`, `komplain_log` |
| M5 Ulasan | `ulasan`, `ulasan_foto` |

## Aturan implementasi

- Durasi booking 1–12 bulan. Penyewa memilih unit kamar fisik. Server mengunci kamar saat memutuskan booking. Tanggal akhir adalah hari pertama setelah sewa selesai.
- Tagihan pertama tersedia saat booking disetujui. Tanggal jatuh tempo mengikuti awal periode sewa. Simulasi memproses status setelah jeda yang bisa dikonfigurasi.
- Foto bukti dan komplain disimpan di tabel MySQL terkait dengan batas 5 MB. Aplikasi mengaksesnya lewat pemeriksaan kepemilikan pada API.
- Notifikasi tersimpan per akun. Flutter mengecek pembaruan saat aplikasi aktif dan dapat menampilkan notifikasi lokal Android setelah izin diberikan.
- Peta memakai OpenStreetMap. Kalender dan rute dibuka melalui aplikasi perangkat. Ketika izin GPS ditolak, pencarian nama, lokasi, harga, dan fasilitas tetap tersedia.

Lihat [pembagian file commit](PEMBAGIAN-COMMIT.md) dan [catatan penggunaan AI](AI-USAGE-LOG.md).
