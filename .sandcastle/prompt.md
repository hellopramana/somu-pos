# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu. Stack: Astro (output static) + React islands + Radix UI + TypeScript + Supabase, deploy ke Netlify; satu deployment per Brand.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`
- `GLOSSARY.md` dan `docs/adr/0001`–`0004`
- Spec #1 dan ticket #2: `gh issue view 1 -R hellopramana/somu-pos` dan `gh issue view 2 -R hellopramana/somu-pos`
- `brand/Somu Shoecare - Profil Bisnis.md` (konteks bisnis saja; JANGAN hardcode data Somu)

# Task

Implementasikan **hanya ticket #2** ("01 — Fondasi app static + login owner") sesuai acceptance criteria di issue #2.

Yang harus jadi:
- Scaffold Astro static + React islands + Radix UI + TypeScript, Supabase JS client via environment (mis. `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY` / publishable key) dan `.env.example`; konfigurasi siap Netlify (tanpa SSR/server functions).
- Migration SQL Supabase untuk tabel `staff` + RLS: anon ditolak baca/tulis; hanya staf aktif yang boleh. Sediakan catatan/README singkat cara membuat akun owner di Supabase Auth + baris `staff`.
- Login email/password Supabase Auth (tanpa signup publik), logout menghapus sesi. Setelah login, verifikasi baris staf aktif; akun tanpa baris staf aktif ditolak. Semua teks UI bahasa Indonesia.
- Shell aplikasi dengan 6 navigasi (Ringkasan, Order, Antar-Jemput, Pelanggan, Keuangan, Pengaturan) berisi placeholder; desktop-first, mobile responsive; tampilkan nama/peran staf + tombol keluar.
- Error state saat pemuatan data gagal: pesan jelas + waktu sinkron terakhir + tombol "Coba lagi".
- Tests TDD (red → green) di dua seam yang sudah disepakati:
  1) Seam domain logic (Vitest): logika murni yang kamu tambahkan (mis. guard peran/staf, helper state sesi/error).
  2) Seam database (PGlite): jalankan migration SQL asli dan buktikan anon ditolak, staf aktif boleh, staf non-aktif ditolak.
- npm scripts `check`, `test`, `build` semua hijau. Jalankan sebelum selesai. Perbarui `.gitignore` untuk output build (`.astro/`, `dist/`, dll.).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #2, dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: ticket #3 dst (setup brand, layanan, pelanggan, order, pembayaran, keuangan), kredensial/deploy produksi nyata, dan jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, dan work ter-commit, output `<promise>COMPLETE</promise>`.
