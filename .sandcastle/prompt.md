# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). V1 (#2–#15) dan V2-01 Hapus Order (#17), V2-02 Paket (#18), V2-03 Kelola Promo (#19), V2-04 Promo di Order Baru + snapshot harga akhir (#20) sudah terimplementasi. ADR-0001–0006 & glossary tersedia. Semua dengan test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0006`, `README.md`
- Issue #21: `gh issue view 21 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya issue #21** ("V2-05 — Revamp halaman Order: tabel ala Notion + modal") sesuai acceptance criteria issue #21.

Yang harus jadi:
- **Halaman Order baru** (mengganti layout daftar + panel detail kanan di OrderManager):
  - Tabel penuh berisi semua Order. Kolom: ID Order, Pelanggan, Layanan (tandai Paket bila snapshot Paket), Antar jemput (alamat/jadwal untuk mode antar jemput; "Tanpa antar jemput" untuk mode tanpa antar jemput), Estimasi selesai, Status order, Total tagihan Grup pickup (angka final dari harga akhir Order + Ongkir), aksi Detail & Hapus.
  - Pencarian (ID Order, nama Pelanggan, nomor WA Pelanggan, nama Layanan), filter Status order + rentang tanggal Order masuk (berbasis tanggal lokal zona waktu Brand, inklusif), urutan per kolom (default terbaru/`created_at` desc; minimal urut tanggal masuk, Pelanggan, Estimasi selesai, Status order), paginasi 25/50 baris (default 25). Logika filter/urut/paginasi/search diletakkan di modul domain murni dan diuji Vitest.
  - Panel detail kanan dihapus total. Klik baris atau tombol Detail membuka **modal di tengah layar** memakai `@radix-ui/react-dialog`: overlay, bisa ditutup dengan Esc/klik luar/tombol tutup, ukuran lebar (mis. 960–1100px) dengan isi scroll di dalam modal (bukan membuat halaman utama panjang), dan full-screen di ponsel.
  - Header modal: ID Order + Status order badge, tombol **Ubah** dan **Hapus** (hapus dengan konfirmasi, memakai perilaku Hapus Order #17: hapus riwayat/foto/storage, recalc grup, hapus grup kosong tanpa pembayaran; setelah terhapus modal tertutup dan baris hilang dari tabel).
  - Isi modal bertab: **Ringkasan** (snapshot Layanan/Paket, harga Layanan, Promo/Diskon/harga akhir, intake, estimasi, Pelanggan, grup/total tagihan), **Status & Riwayat** (ubah status bebas + catatan, cuci ulang, info garansi, riwayat), **Foto** (OrderPhotoManager), **Pembayaran** (PaymentSection: ringkasan, riwayat, form bayar/refund), **Pesan WA** (WaMessagePanel). Semua fungsi detail lama tetap berjalan dari modal/tab.
  - Tombol Ubah di header modal menampilkan form ubah yang ada saat ini (ubah intake; perubahan field lengkap tetap untuk tiket #22) — atau panel edit di dalam modal; setelah simpan data tabel/modal diperbarui.
  - Tombol "Order baru" tetap ada di halaman Order; `focusOrderId` dari Ringkasan/detail lengkap tetap membuka modal Order yang dituju.
  - Aksi Hapus tersedia dari baris tabel dan header modal dengan konfirmasi.
  - Tabel bisa digeser horizontal di ponsel; semua teks UI bahasa Indonesia; empty state, loading, error state + tombol "Coba lagi" konsisten.
- Domain murni baru (Vitest): helper pencarian/filter tanggal/urut/paginasi tabel Order + label kolom (mis. Antar jemput/tanpa antar jemput) tanpa hardcode Brand.
- Pertahankan semua perilaku/test #2–#20 (Ubah status/riwayat/cuci ulang/garansi, foto, pembayaran, pesan WA, hapus Order, `focusOrderId`, Order Baru). Semua teks UI bahasa Indonesia; desktop-first, mobile responsive.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan issue #21 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: tiket #22 (Ubah Order lengkap: Pelanggan/antar jemput/Layanan/Promo), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
