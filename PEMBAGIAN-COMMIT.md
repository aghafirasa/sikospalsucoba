# Pembagian file commit SiKos

Daftar ini mengikuti penanggung jawab pada PRD. Setiap anggota menggunakan daftar sebagai cakupan review, perubahan, dan pengujian modulnya. Riwayat Git mencatat pekerjaan yang benar-benar dilakukan atau ditinjau oleh kontributor.

Gunakan folder `Paket-Commit-SiKos-Aiven/` untuk salinan modul yang mengikuti skema Aiven. Pembaruan bersama seperti koneksi database, autentikasi, penjadwal, dan tes lintas modul berada di proyek utama. Konfigurasi `.env` diisi secara lokal pada mesin yang menjalankan backend.

## File per anggota

| Anggota | Modul | File dan folder |
| --- | --- | --- |
| **Fadel A Rahman** | M1 Pencarian & Detail Kos | `backend/migrations/010_catalog.sql`, `backend/src/modules/catalog/`, `mobile/lib/data/repositories/catalog_repository.dart`, `mobile/lib/ui/catalog/`, `mobile/test/catalog_location_test.dart` |
| **Agha Firas Amnedyo** | M2 Booking Kamar | `backend/migrations/020_booking.sql`, `backend/src/modules/booking/`, `backend/test/calendar.test.js`, `mobile/lib/data/repositories/booking_repository.dart`, `mobile/lib/ui/booking/` |
| **Raul Fathoni** | M3 Tagihan & Pembayaran | `backend/migrations/030_billing.sql`, `backend/src/modules/billing/`, `mobile/lib/data/repositories/billing_repository.dart`, `mobile/lib/ui/billing/` |
| **Ahmad Zuhdi Filanda** | M4 Komplain & Maintenance | `backend/migrations/040_complaints.sql`, `backend/src/modules/complaints/`, `mobile/lib/data/repositories/complaint_repository.dart`, `mobile/lib/ui/complaints/` |
| **Ghufraanaka Adrian Raziq** | M5 Ulasan & Rating | `backend/migrations/050_reviews.sql`, `backend/src/modules/reviews/`, `mobile/lib/data/repositories/review_repository.dart`, `mobile/lib/ui/reviews/`, `mobile/test/property_reviews_test.dart` |

## Fondasi bersama

| Cakupan | File dan folder |
| --- | --- |
| Panduan dan konfigurasi tim | `.gitignore`, `README.md`, `PEMBAGIAN-COMMIT.md`, `AI-USAGE-LOG.md`, `backend/.env.example`, `backend/package.json`, `backend/package-lock.json` |
| Akun, koneksi MySQL, seed, unggah foto, dan kotak notifikasi backend | `backend/migrations/001_foundation.sql`, `backend/src/config.js`, `backend/src/db/`, `backend/src/errors.js`, `backend/src/photos.js`, `backend/src/modules/auth/`, `backend/src/modules/notifications/` |
| Kerangka Flutter dan Android, tema, aset, layanan API dan perangkat | `mobile/.gitignore`, `mobile/.metadata`, `mobile/README.md`, `mobile/analysis_options.yaml`, `mobile/pubspec.yaml`, `mobile/pubspec.lock`, `mobile/android/`, `mobile/assets/figma/`, `mobile/lib/data/services/`, `mobile/lib/domain/`, `mobile/lib/ui/core/` |
| Login, beranda, dan notifikasi Flutter | `mobile/lib/data/repositories/auth_repository.dart`, `mobile/lib/data/repositories/notification_repository.dart`, `mobile/lib/ui/auth/`, `mobile/lib/ui/home/`, `mobile/lib/ui/notifications/`, `mobile/lib/main.dart`, `mobile/test/login_test.dart` |
| Integrasi antarmodul | `backend/src/app.js`, `backend/src/jobs.js`, `backend/src/server.js`, `backend/integration/` |

Bagikan pekerjaan bersama secara nyata. Contohnya, M2 dapat meninjau bagian kalender di `MainActivity.kt`, M3 dan M4 dapat meninjau perlindungan dan pemuatan foto, sedangkan M1 dan M5 dapat menguji pembaruan rating di detail kos. Catat kontribusi silang pada deskripsi commit atau PR.

## Urutan saat repositori Git siap

1. Siapkan fondasi di branch integrasi tim. Sertakan migrasi dan modul sesuai urutan dependensi, mulai dari M1 dan M2.
2. Stage file secara eksplisit sesuai cakupan anggota. Cek daftar dengan `git diff --cached --name-only`.
3. Gabungkan perubahan endpoint bersama, penjadwalan server, dan skenario pengujian antarmodul. Uji clone atau checkout lengkap sebelum merge ke branch utama.
4. Simpan `.env`, sertifikat lokal, folder cache, `node_modules`, dan hasil build di luar commit.

Untuk pemeriksaan kontribusi, cocokkan setiap commit dengan perubahan fungsi, skenario pengujian, dan bagian kode yang dapat dijelaskan anggota saat review.
