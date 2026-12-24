# Somu POS

Aplikasi white-label untuk mengelola operasional bisnis cuci sepatu: order, antar-jemput, pembayaran, dan keuangan.

## Language

**Brand**:
Bisnis cuci sepatu yang memakai aplikasi ini. Setiap Brand memiliki identitas, Layanan, harga, dan aturan antar-jemput sendiri.
_Avoid_: Tenant, klien, toko

**Pelanggan**:
Orang yang menitipkan satu atau lebih Order; datanya disimpan terpisah dari Order.
_Avoid_: Customer, klien, pembeli

**Order**:
Satu pasang sepatu yang diproses untuk satu Layanan.
_Avoid_: Item, job, tiket

**Paket**:
Layanan khusus untuk satu pasang sepatu yang menggabungkan beberapa perawatan dengan harga dan estimasi selesai sendiri; tidak dapat digabung dengan Promo.
_Avoid_: Bundle, combo, package

**Promo**:
Aturan diskon milik Brand dengan periode berlaku; dipilih manual saat membuat Order dan tidak dapat digabung dengan Paket; satu Promo per Order.
_Avoid_: Voucher, kupon, kode promo

**Diskon**:
Potongan harga dari Promo pada harga Layanan sebuah Order; harga akhir Order = harga Layanan − Diskon, minimal Rp0.
_Avoid_: Discount

**Grup pickup**:
Satu wadah transaksi untuk satu Pelanggan yang menautkan satu atau lebih Order; Ongkir ditagih sekali per Grup pickup. Grup pickup bisa bertanda antar jemput atau tanpa antar jemput.
_Avoid_: Batch, paket

**Antar jemput**:
Layanan pengambilan dan pengantaran sepatu dari/ke alamat Pelanggan; Grup pickup yang antar jemput memiliki alamat, jadwal jemput, dan Ongkir.
_Avoid_: Delivery, pickup

**Tanpa antar jemput**:
Order yang sepatunya diserahkan dan diambil sendiri oleh Pelanggan di lokasi Brand; tidak memiliki alamat, jadwal jemput, maupun Ongkir.
_Avoid_: Drop-off, self pickup

**Layanan**:
Jenis perawatan sepatu dengan harga dan estimasi selesai sendiri, misalnya Standard Clean.
_Avoid_: Produk, service, paket

**Titik asal**:
Koordinat acuan Brand untuk menghitung jarak dan Ongkir.
_Avoid_: Base, origin, lokasi toko

**Ongkir**:
Biaya antar-jemput per Grup pickup berdasarkan jarak dari Titik asal Brand, mengikuti radius dan aturan gratis ongkir milik Brand. Bernilai Rp0 untuk Grup pickup tanpa antar jemput.
_Avoid_: Delivery fee, shipping

**Estimasi selesai**:
Tanggal Order diharapkan selesai, dihitung dari estimasi Layanan dan dapat diubah manual.
_Avoid_: Deadline, due date

**Foto Order**:
Foto kondisi sepatu sebelum (before) dan sesudah (after) dikerjakan; enam sisi per tahap.
_Avoid_: Foto pelanggan

**Status order**:
Salah satu dari `Baru`, `Diproses`, `Siap Diambil / Diantar`, `Selesai`, `Dibatalkan`.
_Avoid_: Tahap, state

**Status pembayaran**:
Salah satu dari `Belum Dibayar`, `DP`, `Lunas`, `Refund`.
_Avoid_: Status bayar, payment state

**Pembayaran**:
Satu transaksi uang masuk dari Pelanggan untuk sebuah Grup pickup, dengan nominal dan tanggal.
_Avoid_: Cicilan, installment, payment

**Refund**:
Pengembalian dana ke Pelanggan untuk sebuah Grup pickup, dicatat sebagai Pembayaran bernilai negatif.
_Avoid_: Cashback

**Garansi cuci ulang**:
Jaminan Cuci ulang gratis bila keluhan disampaikan dalam 2 x 24 jam setelah sepatu diterima pelanggan.
_Avoid_: Garansi, warranty, re-clean

**Cuci ulang**:
Pengerjaan ulang gratis atas Order di dalam masa Garansi cuci ulang, ditandai dengan penanda Cuci ulang manual pada Order.
_Avoid_: Re-clean

**Omset**:
Total uang masuk yang dibayar pelanggan — nilai Layanan ditambah Ongkir — pada satu periode.
_Avoid_: Revenue, penjualan, pemasukan

**Pengeluaran**:
Biaya operasional Brand pada satu periode.
_Avoid_: Biaya, expense, modal

**Laba kotor**:
Omset dikurangi Pengeluaran pada periode yang sama.
_Avoid_: Profit, keuntungan bersih
