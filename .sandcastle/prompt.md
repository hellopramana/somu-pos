# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). V1 (#2–#15), V2-01 Hapus Order (#17), dan V2-02 Paket sebagai jenis Layanan (#18) sudah terimplementasi. ADR-0001–0006 & glossary (`Grup pickup`, `Antar jemput`, `Tanpa antar jemput`, `Paket`, `Promo`, `Diskon`) tersedia. Semua dengan test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0006`, `README.md`
- Issue #19: `gh issue view 19 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya issue #19** ("V2-03 — Kelola Promo di Pengaturan") sesuai acceptance criteria issue #19.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama): tabel `promos` per Brand dengan kolom nama, tipe diskon (`percent`/`amount`), nilai, tanggal mulai opsional, tanggal selesai opsional, aktif, timestamp. Constraint: nama wajib; tipe hanya persen/nominal; persen bilangan bulat 1–100; nominal bilangan bulat > 0; jika tanggal mulai & selesai sama-sama diisi maka selesai ≥ mulai. RLS: hanya staf aktif yang boleh membaca/menambah/mengubah/menghapus Promo; anon dan staf non-aktif ditolak (grant authenticated CRUD).
- Domain TypeScript murni (diuji Vitest):
  - Model & validasi Promo (nama wajib, tipe, nilai, tanggal mulai/selesai valid & urutannya, aktif); konstanta tipe diskon.
  - Aturan **Promo berlaku hari ini**: `active = true` dan tanggal hari ini (tanggal lokal zona waktu Brand, default `Asia/Makassar`) berada dalam periode inklusif `valid_from`..`valid_to`; batas kosong = tanpa batas. Uji kasus batas tanggal dan konversi zona waktu (mis. dekat tengah malam UTC). (Tidak perlu perhitungan Diskon Order di tiket ini — itu tiket #20.)
  - Helper format tampilan singkat (persen/nominal, periode) bila diperlukan.
- Data layer Supabase: fetch/create/update/delete Promo (mapping kolom; validasi).
- UI di halaman Pengaturan Brand: bagian **Promo** (komponen baru) berisi daftar Promo (nama, tipe & nilai diskon, periode, status Aktif/Nonaktif) dan form tambah/ubah (nama, tipe persen/nominal, nilai, tanggal mulai opsional, tanggal selesai opsional, checkbox aktif) serta aksi hapus dengan konfirmasi. Validasi pesan bahasa Indonesia; error state + tombol "Coba lagi" mengikuti pola halaman lain; desktop-first, mobile responsive.
- Test PGlite menjalankan semua migration asli dan membuktikan: anon ditolak baca/tulis promos, staf aktif boleh CRUD, staf non-aktif ditolak, semua constraint (nama, tipe, persen 1–100, nominal > 0, tanggal selesai ≥ mulai) diuji.
- Pertahankan perilaku/test #2–#18. Semua teks UI bahasa Indonesia. npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan issue #19 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: tiket #20–#22 (pemakaian Promo di Order, snapshot harga/diskon, revamp tabel, ubah Order lengkap), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
