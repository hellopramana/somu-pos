# Somu POS

Aplikasi web white-label untuk operasional bisnis cuci sepatu: Order, antar-jemput, pembayaran, dan keuangan. Satu deployment per Brand (Netlify + Supabase project sendiri); tidak ada data Brand yang di-hardcode di kode.

Stack: Astro (output static) + React islands + Radix UI + TypeScript + Supabase, siap deploy ke Netlify tanpa SSR/server functions.

## Menjalankan lokal

```bash
npm install
cp .env.example .env
```

Isi environment Supabase milik Brand:

- `PUBLIC_SUPABASE_URL` — URL project Supabase.
- `PUBLIC_SUPABASE_ANON_KEY` — anon key atau publishable key (bisa juga `PUBLIC_SUPABASE_PUBLISHABLE_KEY`).

Script yang tersedia:

```bash
npm run check   # astro check (TypeScript + Astro)
npm run test    # Vitest: seam domain logic + seam database (PGlite)
npm run build   # build static ke dist/
npm run dev     # development lokal
```

## Setup Supabase untuk Brand baru

### 1. Migration tabel `staff` + pengaturan Brand

Jalankan semua migration asli di [`supabase/migrations/`](supabase/migrations) berurutan di SQL Editor Supabase (atau lewat Supabase CLI `supabase db push`):

- `0001_staff.sql` membuat tabel `public.staff` (`user_id` unik merujuk `auth.users`, `name`, `role` `owner`/`operator`, `active`), mengaktifkan Row Level Security dengan helper `public.is_active_staff()`, dan menolak akses anon baca/tulis; staf aktif boleh membaca/menulis data staf; staf non-aktif hanya bisa membaca barisnya sendiri (untuk pesan penolakan) dan tidak bisa menulis.
- `0002_brand_settings.sql` membuat tabel `public.brand_settings` (satu baris per deployment, `id = 1`) untuk identitas Brand, aturan Ongkir, Titik asal, dan aturan intake. RLS: hanya staf aktif yang boleh baca/tulis; anon ditolak. Migration ini juga:
  - Membuat RPC `public.get_public_brand_identity()` (`security definer`) yang hanya mengembalikan `brand_name`, `logo_url`, dan `accent_color` agar layar login bisa menampilkan identitas Brand sebelum auth.
  - Menyiapkan bucket Storage `brand-assets` (publik untuk dibaca, tulis/ubah/hapus hanya staf aktif) untuk logo Brand, terpisah dari bucket foto pelanggan.
- `0003_services_wa_templates.sql` membuat tabel `public.services` (nama, harga integer rupiah, estimasi hari minimum/maksimum, deskripsi) dan `public.wa_templates` (nama, isi pesan). Constraint SQL menolak harga negatif, estimasi hari di luar `max ≥ min ≥ 1`, nama kosong, dan deskripsi lebih dari 500 karakter. RLS: hanya staf aktif yang boleh baca/tambah/ubah/hapus; anon ditolak.
- `0004_customers.sql` membuat tabel `public.customers` untuk Pelanggan Brand (nama, nomor WA, alamat default opsional, id uuid, timestamp). Pelanggan disimpan terpisah dari Order dan Grup pickup, dan daftar Pelanggan bisa dipakai saat membuat Grup pickup. Constraint SQL menolak nama kosong, nomor WA kosong atau di luar format `08xxxxxxxxxx`, dan alamat default lebih dari 500 karakter. RLS: hanya staf aktif yang boleh baca/tambah/ubah Pelanggan; anon ditolak.
- `0005_pickup_groups.sql` membuat tabel `public.pickup_groups` untuk Grup pickup: `customer_id` wajib merujuk `customers`, snapshot alamat, latitude, longitude, jarak km bulat, Ongkir bulat, tanggal + jam jemput opsional, flag override radius beserta catatan wajib, dan timestamp. Constraint SQL menolak alamat kosong atau lebih dari 500 karakter, koordinat di luar jangkauan, jarak/Ongkir negatif, override tanpa catatan, dan catatan lebih dari 500 karakter. RLS: hanya staf aktif yang boleh baca/tambah/ubah; anon ditolak dan tidak ada izin hapus.
- `0006_orders.sql` menambah kolom `normal_ongkir` di `pickup_groups` (agar gratis ongkir bisa dihitung ulang dan dibalik), membuat tabel `public.orders` untuk Order (ID Order teks, `pickup_group_id` wajib merujuk `pickup_groups`, snapshot nama + harga Layanan, intake bahan/merek-model/sol lepas/kondisi awal/nilai sepatu/persetujuan risiko/catatan, Estimasi selesai, Status order dengan default `Baru`, timestamp), dan fungsi `public.next_order_id()` yang membuat ID Order atomik `<PREFIX>-YYMMDD-NNN` dengan nomor urut harian yang reset tiap hari mengikuti zona waktu Brand. RLS: hanya staf aktif yang boleh baca/tambah/ubah Order; anon ditolak dan tidak ada izin/policy hapus.
- `0007_order_history_rewash.sql` menambah penanda `rewash` (Cuci ulang) di `orders`, membuat tabel append-only `public.order_history` untuk riwayat perubahan Status order dan penanda Cuci ulang (status/jenis perubahan, catatan, aktor, waktu), serta RPC `change_order_status` dan `set_order_rewash` yang menjaga aturan: `Dibatalkan` wajib catatan alasan dan setiap perubahan selalu dicatat ke riwayat. Update langsung ke `status`/`rewash` ditolak. RLS riwayat: hanya staf aktif yang boleh membaca; penulisan riwayat hanya lewat RPC di atas (anon dan staf non-aktif ditolak).
- `0008_order_photos.sql` membuat tabel metadata `public.order_photos` untuk 12 slot foto Order (6 sebelum + 6 sesudah: depan, belakang, kiri, kanan, atas, bawah), dengan satu slot unik per Order + tahap + label, FK ke `orders`, constraint tahap/label/MIME JPEG, PNG, WebP/ukuran 1 byte–10 MB, dan RLS hanya untuk staf aktif (anon dan staf non-aktif ditolak). Migration ini juga menyiapkan bucket Storage privat `order-photos` (batas 10 MB, hanya JPEG/PNG/WebP) dengan kebijakan baca/tulis/ubah/hapus khusus staf aktif; anon ditolak.
- `0009_payments.sql` membuat tabel ledger `public.payments` untuk Pembayaran per Grup pickup: `pickup_group_id` wajib merujuk `pickup_groups`, nominal bulat tidak boleh 0 (Pembayaran positif, Refund negatif), tanggal, metode `Tunai`/`Transfer`/`QRIS`, catatan maksimal 500 karakter, dan timestamp. RLS: hanya staf aktif yang boleh membaca dan menambah Pembayaran; anon dan staf non-aktif ditolak, dan tidak ada izin/policy ubah atau hapus.
- `0010_expenses.sql` membuat tabel `public.expenses` untuk Pengeluaran: tanggal, nominal bulat lebih dari 0, deskripsi wajib maksimal 500 karakter, dan timestamp. Constraint SQL menolak tanggal kosong/tidak valid, nominal nol/negatif/non-bulat, serta deskripsi kosong atau lebih dari 500 karakter. RLS: hanya staf aktif yang boleh membaca, menambah, mengubah, dan menghapus Pengeluaran; anon dan staf non-aktif ditolak.
- `0011_pickup_groups_mode.sql` menambah penanda `pickup_mode` (`antar_jemput` atau `tanpa_antar_jemput`, default `antar_jemput` untuk data lama) di `pickup_groups`. Alamat, koordinat, dan jadwal jemput boleh kosong hanya untuk mode tanpa antar jemput; CHECK constraint menegakkan aturan masing-masing mode, termasuk jarak dan Ongkir (juga Ongkir normal) 0 untuk tanpa antar jemput serta alamat/koordinat/jadwal wajib untuk antar jemput. RLS tidak berubah.
- `0012_delete_order.sql` menambah izin hapus Order hanya untuk staf aktif (policy DELETE + grant untuk `authenticated`; anon tidak punya akses) dan policy/grant hapus Grup pickup untuk staf aktif yang hanya mengizinkan Grup pickup kosong (tidak punya Order) dan belum pernah punya Pembayaran/Refund. Penghapusan Order ikut menghapus Riwayat Order dan metadata Foto Order lewat cascade FK; file foto di bucket `order-photos` dihapus lewat data layer.
- `0013_service_kind.sql` menambah jenis Layanan (`kind`: `service` Layanan biasa atau `package` Paket, default `service`) di `services` dan snapshot jenis Layanan (`service_kind`, default `service`) di `orders`, keduanya dengan CHECK constraint. Layanan dan Order lama otomatis berjenis Layanan biasa; RLS tidak berubah.

### 2. Matikan signup publik

Di Supabase Dashboard → Authentication → Providers → Email, matikan opsi yang mengizinkan pendaftaran pengguna baru (contoh: matikan "Allow new users to sign up"). Aplikasi ini tidak menyediakan UI signup publik.

### 3. Buat akun owner di Supabase Auth

Di Supabase Dashboard → Authentication → Users → **Add user**, buat user dengan email dan kata sandi pemilik Brand (centang auto-confirm sehingga bisa langsung login). Lalu ambil `id` user tersebut, misalnya:

```sql
select id, email from auth.users where email = 'pemilik@example.com';
```

### 4. Tambahkan baris `staff` untuk owner

Jalankan SQL berikut, ganti nama dan email sesuai Brand:

```sql
insert into public.staff (user_id, name, role, active)
select id, 'Nama Pemilik', 'owner', true
from auth.users
where email = 'pemilik@example.com';
```

Pengguna dengan baris staf aktif bisa login. Bila pengaturan Brand belum ada, pemilik wajib mengisi Setup Brand terlebih dahulu sebelum navigasi dan fitur lain bisa dipakai. Setelah tersimpan, pengaturan bisa diubah di halaman Pengaturan (nav ke-6). Akun tanpa baris staf aktif akan ditolak dan sesinya dihapus.

## Struktur singkat

- `src/pages/index.astro` — halaman static yang memasang island React `App`.
- `src/components/` — layar login, Setup Brand/gate, error state, shell 6 navigasi (Ringkasan, Order, Antar-Jemput, Pelanggan, Keuangan, Pengaturan), form pengaturan Brand + pemilih Titik asal (Leaflet + Photon), pengelola Layanan (termasuk pilihan jenis Layanan biasa/Paket dan penanda Paket pada daftar) dan template pesan WA, halaman Ringkasan (tombol utama "Order baru", filter periode hari ini/minggu ini/bulan ini, metrik Pasang selesai + Omset + Pengeluaran + Laba kotor + Order aktif + Siap Diambil / Diantar + Order terlambat, daftar Order terbaru dan Order perlu tindakan dengan tombol lihat Order, state "Belum ada data" + error state dan "Coba lagi"), halaman Pelanggan (daftar, pencarian nama/nomor WA, tambah/ubah, detail dengan area riwayat Order), halaman Antar-Jemput (buat/ubah Grup pickup, pilih Pelanggan, cari alamat Photon + pin Leaflet, jadwal jemput, jarak + Ongkir otomatis, override radius dengan catatan, daftar Grup pickup dengan total tagihan + sisa tagihan + Status pembayaran, detail Grup pickup dengan Riwayat Pembayaran dan form catat Pembayaran/Refund, tambah Order ke Grup pickup dengan snapshot Layanan + intake + Estimasi selesai, error state + "Coba lagi"), halaman Order (tombol utama "Order baru", daftar semua Order, pencarian ID Order/nama Pelanggan/Layanan, filter Status order, detail snapshot Layanan + intake + Estimasi selesai + total tagihan Grup pickup, ubah Order, ubah Status order bebas + catatan, penanda Cuci ulang, info batas Garansi cuci ulang, Riwayat Order, serta 12 slot foto sebelum/sesudah dengan unggah, lihat via signed URL privat, ganti, dan hapus), alur **Order Baru wizard 3 langkah** (1. Pelanggan: input Nama dan No HP dengan saran Pelanggan yang cocok nama/nomor WA ternormalisasi, No HP sama persis otomatis memakai Pelanggan itu, tombol "Buat Pelanggan baru" berisi Nama/No HP + alamat default opsional, dan alamat default Pelanggan terpilih dipakai di langkah berikutnya; 2. Antar jemput? default Tidak: pilihan Ya menampilkan alamat default terisi otomatis, cari alamat Photon + pin Leaflet + jarak/Ongkir otomatis + override radius dengan catatan dan tanggal jemput default hari ini di zona waktu Brand, pilihan Tidak melewati alamat/jadwal/Ongkir dan tetap membuat Grup pickup internal bertanda tanpa antar jemput; 3. Detail Order: Layanan + intake tanpa nilai sepatu + Estimasi selesai otomatis yang bisa diedit; tombol Kembali/Lanjut di tiap langkah; Simpan membuat Pelanggan baru bila perlu, Grup pickup baru bermode antar jemput atau tanpa antar jemput, dan Order berstatus Baru; setelah berhasil tampil detail Order baru dengan aksi "Tambah Order lain ke transaksi ini", "Buka detail lengkap Order", dan "Buat Order baru lagi"), serta halaman Keuangan (filter periode hari ini/minggu ini/bulan ini/rentang tanggal, ringkasan Omset + Pengeluaran + Laba kotor, serta kelola Pengeluaran tambah/ubah/hapus), dan panel Pesan WhatsApp (pilih template, pratinjau, Salin pesan, Buka WhatsApp) di detail Order dan detail Grup pickup. Detail Order untuk semua Order menampilkan bagian Pembayaran (total tagihan, sisa tagihan, Status pembayaran, Riwayat Pembayaran, dan form catat Pembayaran/Refund) memakai ledger Grup pickup Order tersebut; halaman Antar-Jemput hanya menampilkan Grup pickup bertanda antar jemput. Pilihan Layanan saat membuat/mengubah Order menampilkan label "Paket" untuk Layanan berjenis Paket, dan Detail Order menampilkan penanda Paket sesuai snapshot jenis Layanan Order. Nilai sepatu sudah dihapus dari form Order Baru, form ubah Order, detail Order, dan Pengaturan Brand; Order baru disimpan dengan `shoe_value` 0 sedangkan kolom database lama tetap ada.
- `src/lib/domain/` — logika murni: guard staf/peran, validasi pengaturan Brand, validasi Layanan + jenis Layanan biasa/Paket + label jenis, validasi Pelanggan + normalisasi/pencarian nama atau nomor WA + pencocokan/saran Pelanggan (No HP persis dan saran nama/nomor WA ternormalisasi), validasi dan render placeholder template pesan WA, gate Setup Brand, palet warna aksen, helper error + waktu sinkron terakhir, jarak haversine + pembulatan ke atas + perhitungan Ongkir/radius/gratis ongkir + validasi Grup pickup bermode antar jemput/tanpa antar jemput + format jadwal/lokasi per mode, format ID Order + validasi intake Order tanpa nilai sepatu + validasi snapshot jenis Layanan Order + Estimasi selesai (termasuk musim hujan) + pencarian/filter Order + total tagihan/gratis ongkir Grup pickup (termasuk Rp0 untuk tanpa antar jemput), validasi perubahan Status order + toggle Cuci ulang + log riwayat + perhitungan batas Garansi cuci ulang, daftar 12 slot foto before/after + validasi file/ukuran/slot + helper path dan nama file, validasi Pembayaran + derivasi Status pembayaran dan sisa tagihan dari ledger, validasi Pengeluaran + periode laporan berbasis zona waktu Brand + ringkasan Omset/Pengeluaran/Laba kotor, serta metrik Ringkasan per periode (Pasang selesai dari transisi terakhir ke Selesai di Riwayat Order, Order aktif, Siap Diambil / Diantar, Order terlambat, dan daftar Order terbaru/perlu tindakan), alur Order Baru (mode default tanpa antar jemput, alamat default Pelanggan, tanggal jemput default di zona waktu Brand, validasi gabungan Pelanggan + alamat/jadwal + Detail Order, dan penggabungan payload Grup pickup bermode + snapshot Order), serta render pesan WhatsApp Order/Grup pickup + normalisasi nomor ke 62 + tautan wa.me.
- `src/lib/supabase.ts`, `src/lib/staff-data.ts`, `src/lib/brand-data.ts`, `src/lib/service-data.ts`, `src/lib/wa-template-data.ts`, `src/lib/customer-data.ts`, `src/lib/pickup-data.ts`, `src/lib/order-data.ts`, `src/lib/order-photo-data.ts`, `src/lib/payment-data.ts`, `src/lib/expense-data.ts` — Supabase client via environment, pengambilan staf, pengaturan Brand + RPC identitas publik, upload logo ke Storage, CRUD Layanan, template pesan WA, Pelanggan, Grup pickup, Order (RPC ID Order, snapshot Layanan, hitung ulang Ongkir grup, perubahan Status order, toggle Cuci ulang, Riwayat Order, hapus Order beserta file foto di Storage dan Grup pickup kosong tanpa Pembayaran), foto Order (daftar + signed URL privat, unggah/ganti upsert slot, hapus), Pembayaran (daftar ledger + catat Pembayaran/Refund), dan Pengeluaran (daftar + tambah/ubah/hapus).
- `src/lib/brand-theme.ts`, `src/lib/geo/photon.ts` — penerapan CSS variable warna aksen dan pencarian alamat Photon.
- `supabase/migrations/0001_staff.sql`–`0013_service_kind.sql` — schema staf + pengaturan Brand + Layanan (termasuk jenis Layanan biasa/Paket) + template pesan WA + Pelanggan + Grup pickup (termasuk mode antar jemput/tanpa antar jemput) + Order (termasuk snapshot jenis Layanan) + riwayat Order & Cuci ulang + foto Order + ledger Pembayaran + Pengeluaran + izin hapus Order dan Grup pickup kosong tanpa Pembayaran, RLS, RPC identitas publik, pembuat ID Order, perubahan Status order/Cuci ulang, bucket aset Brand, bucket foto Order privat.
- `tests/domain/` — test Vitest untuk logika murni (termasuk ongkir/jarak, validasi Grup pickup + mode antar jemput/tanpa antar jemput, ID Order, Estimasi selesai, validasi intake Order tanpa nilai sepatu, gratis ongkir/total tagihan termasuk grup tanpa antar jemput, pencocokan/saran Pelanggan + No HP persis, perubahan Status order bebas, toggle Cuci ulang, log riwayat, batas Garansi cuci ulang, slot/validasi foto before/after, validasi Pembayaran + derivasi Status pembayaran, serta validasi Pengeluaran + periode laporan + ringkasan Omset/Pengeluaran/Laba kotor, metrik Ringkasan termasuk Pasang selesai dari transisi terakhir ke Selesai atau aturan Order aktif/siap/terlambat, alamat default + mode default tanpa antar jemput + tanggal jemput default + validasi gabungan + penggabungan payload Order Baru, render pesan WhatsApp + tautan wa.me, dan alur hapus Order termasuk penghapusan file foto Storage serta hitung ulang Ongkir Grup pickup).
- `tests/database/` — test PGlite yang menjalankan semua migration SQL asli (RLS staf, pengaturan Brand, Layanan + jenis Layanan/Paket, template pesan WA, Pelanggan, Grup pickup + constraint mode antar jemput/tanpa antar jemput, Order, riwayat Order + RPC perubahan Status order/Cuci ulang, foto Order + kebijakan Storage `order-photos`, ledger Pembayaran + RLS/constraint, Pengeluaran + RLS/constraint, izin hapus Order + cascade riwayat/metadata foto + aturan hapus Grup pickup kosong tanpa Pembayaran/Refund, RPC identitas publik, dan fungsi ID Order harian atomik).

## Deploy Netlify

`netlify.toml` sudah mengatur `npm run build` dan publish folder `dist/`. Di site Netlify milik Brand, isi environment variable `PUBLIC_SUPABASE_URL` dan `PUBLIC_SUPABASE_ANON_KEY` (atau publishable key) saat build. Tidak ada server functions/SSR; batas keamanan data ada di RLS Supabase.
