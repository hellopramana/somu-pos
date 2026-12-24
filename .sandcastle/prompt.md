# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2–#8 sudah terimplementasi: login Supabase Auth, `staff` + RLS, `brand_settings` + RLS + Setup Brand gate, Pengaturan, Pelanggan, Antar-Jemput, Order, Riwayat Order/Cuci ulang/Garansi — semua dengan test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Spec #1 dan ticket #9: `gh issue view 9 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya ticket #9** ("08 — Foto before/after") sesuai acceptance criteria issue #9.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama):
  - Tabel metadata `order_photos`: id, `order_id` wajib (FK ke `orders`), tahap (`before`/`after`), label (depan, belakang, kiri, kanan, atas, bawah), lokasi file di Storage, nama file, MIME type, ukuran, timestamp; satu slot unik per Order + tahap + label.
  - RLS metadata: staf aktif boleh baca/tambah/ubah/hapus; anon dan staf non-aktif ditolak.
  - Bucket Storage privat `order-photos` (public = false, batas 10 MB, hanya JPEG/PNG/WebP) + kebijakan Storage: staf aktif boleh baca/tulis/ubah/hapus di bucket itu; anon ditolak. Ingat: JANGAN `alter table storage.objects enable row level security` (RLS sudah aktif dan bukan milik project); buat policy dengan `drop policy if exists` lalu `create policy`, dan bungkus kondisi tabel `storage.*` dengan `to_regclass(...)` seperti migrasi `0002`.
- Domain TypeScript murni (diuji Vitest):
  - Daftar 12 slot foto (6 sebelum + 6 sesudah) dengan label yang benar.
  - Validasi file foto: hanya `image/jpeg`, `image/png`, `image/webp`; ukuran 1 byte sampai 10 MB; helper path/nama dan validasi slot.
  - Test membuktikan slot, validasi tipe/ukuran, dan penolakan slot/tipe yang tidak valid.
- UI di detail Order (mengganti placeholder "Foto Order"):
  - 12 slot foto: 6 `before` dan 6 `after` (depan, belakang, kiri, kanan, atas, bawah); setiap slot bisa unggah, lihat (gambar via signed URL privat), ganti, dan hapus.
  - Validasi tipe/ukuran dengan pesan bahasa Indonesia; tombol nonaktif saat proses berjalan; error state saat memuat foto gagal dengan tombol "Coba lagi".
  - Unggah foto after TIDAK boleh mengubah Status order secara otomatis.
  - Desktop-first, mobile responsive, semua teks UI bahasa Indonesia, komponen konsisten dengan halaman yang ada.
- Data layer Supabase: ambil daftar foto + signed URL, unggah/ganti (upsert slot), hapus; file disimpan di bucket privat `order-photos` (tidak pernah publik).
- Test PGlite menjalankan semua migration asli (buat shim `storage.buckets`/`storage.objects` bila perlu agar migrasi Storage ikut berjalan) dan membuktikan: anon ditolak membaca/menulis metadata & objek Storage, staf aktif boleh, staf non-aktif ditolak, constraint slot/tahap/MIME/ukuran/FK Order diuji, kebijakan Storage bucket `order-photos` mengizinkan staf aktif dan menolak anon.
- Pertahankan semua perilaku/test ticket #2–#8. Semua teks UI bahasa Indonesia.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #9 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: ticket #10 dst (pembayaran, keuangan, ringkasan, pesan WA), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
