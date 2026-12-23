---
type: document
project: Shoes Care
brand: Somu Shoecare
date: 2026-12-23
status: active
tags:
  - somu
  - shoes-care
  - profil-bisnis
---

# Somu Shoecare — Profil Bisnis

> Ringkasan per 23 Desember 2026. Sumber: catatan `01 Projects/Shoes Care/` di vault Obsidian (Pricelist, Business Plan, SOP Operasional, dan proposal strategi digital marketing).

## 1. Identitas dan model bisnis

- **Nama:** Somu Shoecare
- **Lokasi:** Kuta, Bali. Area antar-jemput radius 5 km.
- **Model:** jasa cuci dan perawatan sepatu dari rumah, dengan antar-jemput. Dikerjakan sendiri oleh pemilik (target di bawah 10 jam per minggu).
- **Fokus pelanggan:** pemilik sneakers, pekerja, dan mahasiswa di Kuta dan sekitarnya. Turis/ekspatriat dan uji mitra guesthouse/villa direncanakan mulai bulan ke-4.
- **Pembeda:** "Sepatumu difoto, dikabari, dan digaransi." Kondisi sepatu difoto 6 sisi sebelum dikerjakan, pelanggan dikabari prosesnya, dan ada garansi cuci ulang 2 x 24 jam.
- **Status usaha:** sudah mulai dijalankan pada 22 Desember 2026. Pricelist soft launch sudah dihapus dan tidak berlaku lagi.

## 2. Layanan dan harga resmi

Berlaku sejak 22 Desember 2026:

| Layanan | Yang dibersihkan | Harga resmi | Estimasi selesai |
|---|---|---:|---|
| **Standard Clean** | Upper dan midsole bagian luar | Rp50.000 | 3 hari |
| **Deep Clean** | Upper, midsole, outsole, insole, tali | Rp70.000 | 3–4 hari |
| **Unyellowing + Deep Clean** | Deep clean dan perawatan sol menguning | Rp125.000 | 4–5 hari |

- Saat musim hujan, tambah 1 hari ke estimasi.
- Hasil unyellowing tergantung kondisi sol dan tidak dijamin kembali seputih baru.
- **Promo:** tidak ada promo aktif. Promo lama (soft launch, paket, referral, diskon 10 pasang pertama) tidak berlaku sampai diputuskan ulang oleh pemilik.

## 3. Aturan antar-jemput dan ongkir

- **Area layanan:** radius 5 km dari Kuta.
- **Tarif:** Rp10.000 untuk 3 km pertama, lalu +Rp5.000 per km berikutnya.
- **Pembulatan jarak:** jarak pecahan dibulatkan ke atas ke km penuh. Contoh: 3,0 km = 3 km (Rp10.000); 3,2 km = 4 km (Rp15.000).
- **Satu order = satu pasang sepatu.** Beberapa pasang dalam satu transaksi ditautkan dengan `Grup pickup`.
- **Ongkir ditagih sekali per grup pickup**, bukan per pasang.
- **Gratis ongkir** jika total nilai layanan dalam satu grup pickup minimal Rp100.000 **sebelum ongkir**, bukan per order.
  - Contoh: dua pasang Standard Clean Rp50.000 + Rp50.000 = Rp100.000 dalam satu grup pickup mendapat gratis ongkir.

## 4. Alur order dan pembayaran

1. Pelanggan menghubungi lewat DM/WhatsApp, mengirim foto sepatu, bahan/model, lokasi jemput, dan layanan yang diinginkan.
2. Cek apakah sepatu termasuk layanan yang diterima. Berikan harga, ongkir, estimasi selesai, dan ketentuan garansi.
3. Pelanggan **bayar dulu**, baru sepatu diambil atau dicuci. Status pembayaran dicatat terpisah dari status order.
4. Buat `ID Order` dengan format `SOMU-YYYYMMDD-001` dan tulis label pada sepatu/kemasan.
5. Foto 6 sisi: depan, belakang, kiri, kanan, atas, bawah. Catat juga noda, robekan, sol lepas, perubahan warna, atau kerusakan lain.
6. Kirim konfirmasi tertulis berisi layanan, harga, estimasi selesai, dan kondisi awal. Pengerjaan dimulai setelah pelanggan setuju.
7. Proses pencucian sesuai bahan dan layanan, lalu pengeringan dengan rak tertutup dan aliran udara. Jangan mengemas sepatu yang masih lembap.
8. Pemeriksaan akhir: cek bau, kelembapan, noda tersisa, sol, tali, dan kesesuaian pasangan. Foto hasil akhir dari sudut yang sama dengan foto awal.
9. Kirim foto before/after dan total pembayaran. Pastikan pembayaran tercatat di workbook dengan `ID Order` yang sama.
10. Serahkan sepatu, minta pelanggan memeriksa, lalu tutup order.

### Status order di aplikasi (final, 5 status)

`Baru`, `Diproses`, `Siap Diambil / Diantar`, `Selesai`, `Dibatalkan`

- `Diproses` mencakup tahap diterima, dicuci, menunggu kering, dan cek akhir.
- Cuci ulang mengembalikan order `Selesai` ke `Diproses` dengan penanda cuci ulang.
- **Status pembayaran:** `Belum Dibayar`, `DP`, `Lunas`, `Refund`.

### Pemetaan dari status internal SOP

| Status internal SOP (10 langkah) | Status aplikasi |
|---|---|
| `Baru`, `Dijadwalkan` | `Baru` |
| `Diterima`, `Menunggu Persetujuan`, `Dicuci`, `Menunggu Kering` | `Diproses` |
| `Selesai` (lolos pemeriksaan akhir, siap diserahkan), `Diantar` | `Siap Diambil / Diantar` |
| `Ditutup` | `Selesai` |
| `Dibatalkan` | `Dibatalkan` |

> Catatan: kode aplikasi di repo `shoecare-app` belum diubah untuk mengikuti status final ini.

## 5. Pencatatan operasional

Semua order, pembayaran, stok, dan keluhan dicatat di workbook `Somu Business Management.xlsx` pada hari yang sama. Tab yang tersedia:

- `START.HERE`: ringkasan untuk evaluasi mingguan.
- `Order Tracker`: satu baris per order/pasang.
- `Customers`: satu baris per pelanggan.
- `Finance`: satu baris per pemasukan atau pengeluaran.
- `Inventory`: stok bahan.
- `Feedback`: ulasan, keluhan, rating, dan izin foto/testimoni.

Rutinitas mingguan: cocokkan order selesai dengan pembayaran, hitung pasang selesai/omzet/pengeluaran/laba kotor, cek order terlambat, cek stok, minta testimoni, simpan foto dengan nama `ID-Order_nama-layanan_tanggal`, dan evaluasi waktu kerja.

## 6. Garansi, keluhan, dan batas layanan

- **Garansi cuci ulang:** gratis jika keluhan dilaporkan dalam 2 x 24 jam setelah sepatu diterima.
- **Ganti rugi:** maksimal 5 kali biaya layanan jika sepatu rusak karena kelalaian Somu.
- **Belum menerima:** suede, nubuck, kulit premium, sepatu dengan sol lepas, atau sepatu bernilai di atas Rp2 juta selama 3 bulan pertama.
- Jangan menjanjikan sepatu kembali seperti baru. Gunakan bahasa "lebih bersih" atau "lebih siap dipakai".
- Keluhan dicatat di tab `Feedback` dengan `ID Order`, ditangani tenang, dan tidak diperdebatkan lewat chat.

## 7. Kapasitas, modal, dan target

- **Modal awal:** Rp4,9 juta dari batas Rp5 juta.
- **Batas kapasitas:** sekitar 9–10 pasang per minggu.
- **Target:** 9 pasang per minggu; laba sekitar Rp2 juta per bulan di bulan ke-6.
- **Rencana 6 bulan (target pasang):** bulan 1 latihan/fondasi 0 berbayar; bulan 2 peluncuran awal 12 pasang; bulan 3 20 pasang; bulan 4 26 pasang; bulan 5 32 pasang; bulan 6 36 pasang.
- **Catatan:** angka omzet, laba, titik impas, dan jam di Business Plan masih memakai asumsi harga lama dan perlu dihitung ulang dengan harga resmi.

## 8. Pemasaran dan konten

- **Pesan utama:** "Sepatumu difoto, dikabari, dan digaransi."
- **Posisi:** jasa cuci sepatu di Kuta yang aman dan transparan untuk menitipkan sepatu berharga, bukan yang termurah.
- **Channel:** WhatsApp Business untuk konsultasi dan booking; Instagram, Threads, dan Pinterest mulai awal; Google Business Profile mulai bulan ke-3; TikTok opsional mulai bulan ke-4.
- **Iklan:** rekomendasi Rp150.000 per bulan mulai bulan ke-3, dengan biaya iklan maksimal Rp15.000 per pasang. Anggaran ini belum diputuskan pemilik.
- **Dokumen terkait:** `00 Somu Content Plan`, `01 Kalender Konten 30 Hari`, `02 Copy Konten Siap Pakai`, `03 Proposal Strategi Digital Marketing`.

## 9. Yang belum diputuskan pemilik

- Jam buka dan jam balas chat.
- Anggaran iklan dan promo baru (promo lama tidak berlaku).

## 10. Sumber di vault Obsidian

- `01 Projects/Shoes Care/Shoes Care Pricelist.md`
- `01 Projects/Shoes Care/Shoes Care Business Plan.md`
- `01 Projects/Shoes Care/Somu/SOP Operasional Somu.md`
- `01 Projects/Shoes Care/Somu content plan/00 Somu Content Plan.md`
- `01 Projects/Shoes Care/Somu content plan/03 Proposal Strategi Digital Marketing.md`
- `01 Projects/Shoes Care/Shoecare App/README.md`
