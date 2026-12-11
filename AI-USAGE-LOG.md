# AI Usage Log SiKos

## Bantuan implementasi awal

| Bagian | Catatan |
| --- | --- |
| Tujuan | Menyiapkan kode Flutter dan Express berlapis untuk lima modul SiKos, dengan database Aiven MySQL dan referensi UI Figma tim. |
| Instruksi | Gunakan PRD SiKos revisi 1.1, aturan proyek mobile, materi arsitektur Flutter, serta desain yang dibagikan. Siapkan file lokal dan daftar cakupan commit per anggota. |
| Keluaran AI | Struktur proyek, kode Flutter dan Express, migrasi dan data demo MySQL, pengujian, dan panduan menjalankan serta membagi cakupan commit. |
| Penyesuaian oleh AI | Registrasi ditambahkan sesuai PRD. Pembatalan ditampilkan untuk booking berstatus Menunggu. Server menetapkan unit fisik ketika menyetujui booking. |
| Perubahan oleh mahasiswa | Diisi oleh anggota setelah membaca, mengubah, dan menguji modulnya. Cantumkan file, alasan perubahan, dan bukti uji. |
| Cara verifikasi | Jalankan unit test backend, analisis dan widget test Flutter, serta pengujian integrasi pada MySQL terpisah. Gunakan README untuk langkah pengujian. |

## Penyelarasan Aiven

AI membandingkan repo tim dan metadata Aiven, menyesuaikan query lima modul dengan tabel yang sudah dipakai tim, menyusun migrasi penambahan, lalu menguji API kelima modul melalui TLS dengan rollback. Tim dapat memakai daftar file per modul untuk meninjau perubahan dan mencatat hasil verifikasi masing-masing.
