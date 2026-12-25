# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). V1 (#2–#15) dan V2-01 Hapus Order (#17), V2-02 Paket (#18), V2-03 Kelola Promo (#19), V2-04 Promo di Order Baru + snapshot harga akhir (#20), V2-05 Revamp halaman Order tabel + modal (#21) sudah terimplementasi. ADR-0001–0006 & glossary (`Grup pickup`, `Antar jemput`, `Tanpa antar jemput`, `Paket`, `Promo`, `Diskon`) tersedia. Semua dengan test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0006`, `README.md`
- Issue #22: `gh issue view 22 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya issue #22** ("V2-06 — Ubah Order lengkap") sesuai acceptance criteria issue #22.

Yang harus jadi:
- Form **Ubah Order** di modal detail Order (OrderManager) bisa mengubah semua data Order:
  - **Pelanggan**: pilih/cari Pelanggan yang ada (boleh pakai pola saran nama/nomor WA seperti wizard; tidak perlu membuat Pelanggan baru di sini). Mengganti Pelanggan memperbarui `customer_id` pada Grup pickup yang sama.
  - **Antar jemput**: ubah mode antar jemput / tanpa antar jemput. Bila antar jemput: alamat (cari Photon / pin Leaflet), jadwal jemput (tanggal, jam opsional), jarak & Ongkir + radius/override dihitung ulang memakai aturan Brand. Bila tanpa antar jemput: alamat/koordinat/jadwal kosong, jarak 0, Ongkir 0, normal ongkir 0. Konversi dua arah (antar jemput → tanpa antar jemput dan sebaliknya) harus berjalan.
  - **Layanan**: ganti Layanan/Paket (snapshot nama, harga, jenis diambil dari Layanan/Paket terpilih saat ini; bila tetap Layanan lama dan harga di Pengaturan berubah, gunakan snapshot yang dipilih/ditampilkan secara jelas).
  - **Promo**: pilih Promo aktif & berlaku hari ini, atau **pertahankan snapshot Promo lama/nonaktif** (harus tetap tampil sebagai opsi/pilihan saat mengubah Order lama), atau "Tanpa promo". Promo disembunyikan/nonaktif bila Layanan Paket; satu Promo per Order; Promo tidak boleh untuk Paket.
  - **Intake** (bahan, merek/model, kondisi awal, sol lepas, persetujuan risiko, catatan) dan **Estimasi selesai** — validasi yang sudah ada (bahan ditolak, sol lepas, risiko, tanggal valid).
  - Saat menyimpan: snapshot harga Layanan/Paket, nama/tipe/nilai Promo, Diskon, harga akhir (`final_price`), Ongkir/normal ongkir, dan gratis ongkir dihitung ulang benar; update Order + update Grup pickup (customer/mode/alamat/koordinat/jarak/ongkir/jadwal/override) + hitung ulang Ongkir berdasarkan harga akhir semua Order di grup (Order `Dibatalkan` dikecualikan). Data di tabel & modal langsung mencerminkan hasil edit.
  - **Peringatan grup multi-Order**: jika Grup pickup berisi lebih dari satu Order dan pengguna mengubah Pelanggan/mode/alamat/jadwal, tampilkan peringatan bahwa perubahan berlaku untuk seluruh grup (mis. konfirmasi sebelum simpan / catatan jelas).
  - Pertahankan alur tambah Order yang sudah ada (`Tambah Order` di Grup pickup / `Tambah Order lain ke transaksi ini`); perubahan Ubah Order tidak boleh merusak form tambah.
- Domain TypeScript murni (diuji Vitest): validasi Ubah Order lengkap (termasuk Promo lama nonaktif dipertahankan, Promo vs Paket, diskon clamp, intake, mode/alamat/jadwal antar jemput), perhitungan ulang snapshot harga akhir/Ongkir/gratis ongkir, aturan peringatan multi-Order.
- Data layer: fungsi update Order/Grup pickup untuk semua field baru (termasuk update `pickup_groups` dengan aturan mode antar jemput/tanpa antar jemput yang ada). Bila perlu migration/grant tambahan, tambahkan migration baru (jangan ubah migrasi lama) dan uji di PGlite.
- Test PGlite menjalankan semua migration asli: constraint & RLS update Order + Grup pickup untuk semua field diuji, anon/staf non-aktif ditolak, staf aktif boleh; test lama tetap hijau. Tambah/ubah test domain sesuai di atas.
- Semua teks UI bahasa Indonesia; error state + tombol "Coba lagi" konsisten; desktop-first, mobile responsive; jangan hardcode data Brand.
- Pertahankan perilaku/test #2–#21 (termasuk revamp tabel + modal #21, `focusOrderId`, Order Baru, Hapus Order, Foto, Pembayaran, Pesan WA).
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan issue #22 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: tiket #23 (polish visual ala Untitled UI), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
