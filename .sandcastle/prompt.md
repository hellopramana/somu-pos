# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2, #3, #4 sudah terimplementasi: login Supabase Auth, tabel `staff` + RLS, `brand_settings` + RLS + Setup Brand gate, halaman Pengaturan dengan CRUD Layanan dan template pesan WA, test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Spec #1 dan ticket #5: `gh issue view 5 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya ticket #5** ("04 — Pelanggan") sesuai acceptance criteria issue #5.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama) untuk tabel `customers` (Pelanggan) milik Brand: nama, nomor WA, alamat default (opsional), id unik, timestamp. Pelanggan adalah entitas terpisah dari Order/Grup pickup (Order belum ada di ticket ini, jadi siapkan data/API yang bisa dipakai nanti untuk memilih Pelanggan saat membuat Grup pickup).
- RLS: hanya staf aktif yang boleh baca/tulis/hapus Pelanggan; anon ditolak.
- Domain TypeScript murni (diuji Vitest): validasi Pelanggan — nama wajib, nomor WA wajib dan formatnya wajar; helper pencarian/penyaringan (nama/nomor WA) bila perlu diuji.
- Halaman Pelanggan (mengganti placeholder di navigasi Pelanggan, bukan di Pengaturan):
  - Daftar Pelanggan dan pencarian berdasarkan nama/nomor WA.
  - Tambah dan ubah Pelanggan (nama, nomor WA, alamat default) dengan validasi yang jelas dalam bahasa Indonesia.
  - Detail Pelanggan menampilkan data Pelanggan dan area riwayat Order (state kosong yang jelas karena Order belum ada).
  - Error state saat pemuatan gagal dengan tombol "Coba lagi", mengikuti pola halaman Pengaturan/komponen yang ada.
  - Desktop-first, mobile responsive, komponen konsisten dengan halaman yang ada, semua teks UI bahasa Indonesia.
- Test PGlite menjalankan semua migration asli dan membuktikan: anon ditolak baca/tulis, staf aktif boleh CRUD, staf non-aktif ditolak menulis, constraint validasi diuji.
- Pertahankan semua perilaku/test ticket #2–#4. Semua teks UI bahasa Indonesia.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #5 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: ticket #6 dst (Grup pickup, Order, Pembayaran, Keuangan), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
