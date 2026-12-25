# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). V1 (#2–#15) selesai dan V2-01 Hapus Order (#17) sudah terimplementasi. ADR-0001–0006 & glossary (`Grup pickup`, `Antar jemput`, `Tanpa antar jemput`, `Paket`, `Promo`, `Diskon`) tersedia. Semua dengan test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0006`, `README.md`
- Issue #18: `gh issue view 18 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya issue #18** ("V2-02 — Paket sebagai jenis Layanan") sesuai acceptance criteria issue #18.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama):
  - Tabel `services` mendapat kolom jenis: `service` (Layanan biasa) atau `package` (Paket), default `service`, check constraint; semua Layanan lama otomatis `service`.
  - Tabel `orders` mendapat snapshot jenis Layanan (default `service`), Order lama otomatis `service`; snapshot diisi saat Order dibuat/diubah.
- Domain TypeScript murni (diuji Vitest): tipe jenis Layanan/Paket di model Layanan + validasi (jenis harus valid), snapshot jenis Layanan di Order + validasi; helper label tampilan (mis. "Paket"). Harga/estimasi/nama tetap aturan Layanan yang sama; tidak ada komponen paket terstruktur.
- Data layer: simpan/muat `kind` pada Layanan dan `service_kind` pada Order; Order baru menyalin jenis dari Layanan/Paket yang dipilih; Order lama default Layanan biasa.
- UI:
  - Pengaturan → bagian Layanan: form tambah/ubah punya pilihan jenis (Layanan biasa / Paket); daftar Layanan menampilkan penanda "Paket".
  - Form Order Baru (wizard) dan form Order lain / ubah Order menampilkan pilihan Layanan; Paket muncul dengan label "Paket".
  - Detail Order menampilkan bahwa Layanan tersebut Paket (bila snapshot-nya Paket).
  - Semua teks bahasa Indonesia, desktop-first, mobile responsive.
- Test PGlite menjalankan semua migration asli: constraint jenis Layanan & snapshot Order diuji, backfill data lama benar, RLS Layanan tetap; test domain ditambah/diperbarui; semua test lama tetap hijau.
- Pertahankan perilaku/test #2–#17. npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan issue #18 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: tiket #19–#22, kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
