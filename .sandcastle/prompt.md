# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2–#12 sudah terimplementasi: login, `staff`, `brand_settings` + Setup Brand gate, Pengaturan (termasuk template WA), Pelanggan, Antar-Jemput, Order (+ riwayat/Cuci ulang/Garansi + Foto), Pembayaran & Status pembayaran, Keuangan (Omset/Laba kotor), Ringkasan — semua dengan test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Spec #1 dan ticket #13: `gh issue view 13 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya ticket #13** ("12 — Pesan WhatsApp dari template") sesuai acceptance criteria issue #13.

Yang harus jadi:
- Domain TypeScript murni (diuji Vitest):
  - Render template pesan WA (pakai mekanisme placeholder yang sudah ada di domain template WA) dengan data Order dan/atau Grup pickup: nama Pelanggan, ID Order, Layanan, total tagihan Grup pickup, Estimasi selesai. Placeholder yang datanya tidak tersedia ditangani aman (tidak "undefined"/"NaN").
  - Pembuatan tautan WhatsApp `https://wa.me/<nomor>?text=<pesan ter-encode>` dengan nomor Pelanggan dinormalisasi dari awalan `0` ke `62` (dan format `+62`/`62`/spasi/strip dinormalisasi ke digit 62…); validasi bila nomor tidak ada/tidak valid (tombol/link nonaktif).
  - Test membuktikan placeholder terisi untuk data Order dan Grup pickup, data hilang aman, nomor ternormalisasi, dan pesan ter-encode benar.
- UI:
  - Di detail Order dan detail Grup pickup ada bagian **Pesan WhatsApp**: pilih template WA dari Pengaturan Brand (diambil dari Supabase `wa_templates`; bila belum ada template, tampilkan arahan ke halaman Pengaturan), pratinjau pesan yang sudah terisi (boleh diedit sebelum dikirim), tombol **"Salin pesan"** (clipboard, dengan konfirmasi singkat) dan tautan/tombol **"Buka WhatsApp"** (`wa.me`, tab baru).
  - Untuk detail Order: isi placeholder dari Order terpilih + total tagihan Grup pickup + nomor WA Pelanggan. Untuk detail Grup pickup: isi placeholder dari gabungan Order di grup (ID Order/Layanan digabung, Estimasi selesai paling akhir, total tagihan grup) + nomor WA Pelanggan.
  - Tidak memakai API WhatsApp berbayar / library pihak ketiga berbayar.
  - Error state + tombol "Coba lagi" untuk pemuatan data mengikuti pola halaman sebelumnya; desktop-first, mobile responsive, semua teks UI bahasa Indonesia, komponen konsisten dengan halaman yang ada.
- Pertahankan semua perilaku/test ticket #2–#12. Semua teks UI bahasa Indonesia.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #13 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: kredensial/deploy produksi nyata; fitur di luar daftar ticket. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
