# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2–#14 sudah terimplementasi: login, `staff`, `brand_settings` + Setup Brand gate, Pengaturan (Layanan + template WA), Pelanggan, Antar-Jemput (Grup pickup + Ongkir), Order (+ riwayat/Cuci ulang/Garansi + Foto before/after), Pembayaran & Status pembayaran, Keuangan, Ringkasan, Pesan WhatsApp, dan alur Order Baru satu halaman (#14). Semua dengan test Vitest + PGlite. GLOSSARY sudah memuat istilah Antar jemput / Tanpa antar jemput dan `docs/adr/0005-grup-pickup-menampung-tanpa-antar-jemput.md` sudah ada.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0005`, `README.md`
- Issue #15: `gh issue view 15 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya issue #15** ("Alur Order Baru wizard + opsi tanpa antar jemput + hapus nilai sepatu") sesuai acceptance criteria di issue #15. Ini mengganti form Order Baru satu halaman (#14) dengan wizard 3 langkah.

Ringkasan keputusan yang sudah disepakati:
- **Wizard 3 langkah**:
  1. **Pelanggan**: input Nama dan No HP. Saat mengetik tampil saran Pelanggan yang ada (cocok nama atau nomor WA ternormalisasi). No HP sama persis → otomatis memakai Pelanggan itu. Nama cocok tapi nomor beda → tampil saran untuk dipilih, operator tetap boleh membuat Pelanggan baru. Tidak ada yang cocok → tombol "Buat Pelanggan baru" berisi isian Nama/No HP + alamat default opsional. Pelanggan terpilih menyediakan alamat default untuk langkah berikutnya.
  2. **Antar jemput?** default **Tidak**:
     - **Ya** → alamat default terisi otomatis (bisa dicari lewat Photon, pin Leaflet), jadwal jemput (tanggal default hari ini di zona waktu Brand, jam opsional), Ongkir/jarak/radius/override seperti alur yang ada.
     - **Tidak** → lewati alamat; tidak ada alamat, koordinat, jadwal jemput, radius, maupun Ongkir (Ongkir Rp0). Grup pickup internal tetap dibuat dengan penanda tanpa antar jemput.
  3. **Detail Order**: isian seperti sebelumnya **tanpa Nilai sepatu** — Layanan, bahan, merek/model (opsional), kondisi/kerusakan awal, sol lepas, persetujuan risiko, catatan, Estimasi selesai.
- **Saat Simpan**: buat Grup pickup baru (penanda antar jemput atau tanpa antar jemput; bila tanpa antar jemput: alamat/koordinat/jadwal kosong, jarak 0, Ongkir 0, normal ongkir 0) lalu buat Order `Baru` dengan snapshot Layanan, intake, Estimasi selesai; hitung ulang Ongkir/gratis ongkir memakai mekanisme yang ada (grup tanpa antar jemput selalu Rp0). Setelah berhasil buka detail Order baru dengan tombol **"Tambah Order lain ke transaksi ini"** dan **"Buat Order baru lagi"** (pertahankan tautan "Buka detail lengkap Order" bila ada).
- **Nilai sepatu dihapus** dari semua form Order (wizard Order Baru & form ubah Order), detail Order (termasuk panel hasil simpan), dan Pengaturan Brand (isian "Batas nilai sepatu" + validasinya). Kolom database `orders.shoe_value` dan `brand_settings.max_shoe_value` tetap ada; Order baru disimpan dengan nilai sepatu 0. Aturan bahan ditolak & sol lepas tetap.
- **Pembayaran di detail Order**: tambahkan bagian Pembayaran (total tagihan, sisa tagihan, Status pembayaran, Riwayat Pembayaran, form catat Pembayaran/Refund) di detail Order untuk semua Order, memakai ledger Grup pickup Order tersebut. Halaman Antar-Jemput tetap hanya menampilkan Grup pickup bertanda antar jemput (grup tanpa antar jemput tidak muncul di daftar Antar-Jemput).
- **Migration SQL baru** (jangan ubah migrasi lama): tambah penanda mode antar jemput / tanpa antar jemput di `pickup_groups`; izinkan alamat/koordinat/jadwal kosong dan jarak/Ongkir 0 untuk mode tanpa antar jemput dengan CHECK constraint yang menegakkan aturan masing-masing mode; data lama default antar jemput. RLS tidak berubah.
- Pertahankan semua alur lama: tombol "Tambah Order" di detail Grup pickup, halaman Pelanggan & Antar-Jemput, tombol "Order baru" di halaman Order & Ringkasan. Pastikan detail Order, edit Order, dan Pengaturan Brand konsisten tanpa nilai sepatu.
- Tambah/ubah test domain murni (Vitest) untuk: pencocokan/saran pelanggan & No HP persis, mode antar jemput vs tanpa antar jemput, validasi intake tanpa nilai sepatu, dan perhitungan/tagihan grup tanpa antar jemput; perbarui test yang terdampak. Test PGlite menjalankan semua migration asli: constraint mode antar jemput/tanpa antar jemput diuji, RLS tetap.
- Semua teks UI bahasa Indonesia; desktop-first, mobile responsive. Pertahankan perilaku/test #2–#14.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan issue #15 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
