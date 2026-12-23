# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2 dan #3 sudah terimplementasi: login Supabase Auth, tabel `staff` + RLS, tabel `brand_settings` + RLS (nama/logo/warna/prefix/zona waktu/jam buka/aturan Ongkir/Titik asal lewat Photon + Leaflet/musim hujan/aturan intake), gate Setup Brand, halaman Pengaturan.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Spec #1 dan ticket #4: `gh issue view 4 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya sebagai konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya ticket #4** ("03 — Layanan & template pesan WA") sesuai acceptance criteria issue #4.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama) untuk dua tabel baru:
  1. Daftar Layanan per Brand: nama, harga (integer rupiah, ≥ 0), estimasi hari minimum, estimasi hari maksimum (max ≥ min ≥ 1), deskripsi (boleh kosong). Validasi juga di SQL (check constraint) dan di domain.
  2. Template pesan WA per Brand: nama template (mis. "Update proses", "Siap diambil") dan isi pesan dengan placeholder.
  - Keduanya dengan RLS: hanya staf aktif yang boleh baca/tulis; anon ditolak. Tidak perlu policy DELETE untuk pengaturan Brand, tapi untuk Layanan & template hapus memang bagian CRUD (staf aktif boleh hapus).
- Domain TypeScript murni (diuji Vitest):
  - Validasi Layanan (nama wajib, harga ≥ 0, max ≥ min ≥ 1, deskripsi batas wajar).
  - Validasi template (nama wajib, isi wajib).
  - Render placeholder template pesan WA untuk data contoh: nama pelanggan, ID Order, Layanan, total tagihan, Estimasi selesai. Placeholder yang tidak dikenal/tanpa data ditangani aman (jangan menghasilkan "undefined"/"NaN"), dan test unit membuktikan hasil render benar.
- UI di halaman Pengaturan (bagian baru; tidak menambah menu navigasi): kelola Layanan (tambah, ubah, hapus) dan kelola template WA (tambah, ubah, hapus), semua bahasa Indonesia, desktop-first mobile responsive, pakai komponen yang konsisten dengan halaman Pengaturan yang ada.
- Test PGlite menjalankan semua migration asli dan membuktikan: anon ditolak baca/tulis, staf aktif boleh CRUD, staf non-aktif ditolak menulis, constraint harga/estimasi hari diuji.
- Pertahankan semua perilaku/test ticket #2 dan #3. Semua teks UI bahasa Indonesia.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #4 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: ticket #5 dst (Pelanggan, Grup pickup, Order, Pembayaran, Keuangan), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
