# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2–#10 sudah terimplementasi: login Supabase Auth, `staff` + RLS, `brand_settings` + RLS + Setup Brand gate, Pengaturan, Pelanggan, Antar-Jemput, Order (+ riwayat/Cuci ulang/Garansi + Foto before/after), Pembayaran & Status pembayaran — semua dengan test Vitest + PGlite. Catatan: Order `Dibatalkan` sudah dikecualikan dari total tagihan/tagihan grup.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Spec #1 dan ticket #11: `gh issue view 11 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya ticket #11** ("10 — Pengeluaran & Keuangan (Omset, Laba kotor)") sesuai acceptance criteria issue #11.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama):
  - Tabel `expenses` (Pengeluaran): id, tanggal, nominal (integer rupiah bulat > 0), deskripsi (wajib, batas wajar), timestamp.
  - RLS: hanya staf aktif yang boleh baca/tambah/ubah/hapus Pengeluaran; anon dan staf non-aktif ditolak.
  - Constraint database untuk tanggal, nominal, dan deskripsi.
- Domain TypeScript murni (diuji Vitest):
  - Validasi Pengeluaran: tanggal valid, nominal bulat > 0, deskripsi wajib.
  - Periode laporan berdasarkan zona waktu Brand (default `Asia/Makassar`): hari ini, minggu ini (Senin–Minggu), bulan ini, dan custom (rentang tanggal awal–akhir inklusif). Batas periode harus benar saat konversi waktu UTC ke tanggal lokal Brand (uji kasus dekat tengah malam UTC).
  - Ringkasan keuangan: **Omset** = jumlah transaksi Pembayaran termasuk Refund negatif pada periode tanggal bayar; **Pengeluaran** = jumlah Pengeluaran pada periode tanggal pengeluaran; **Laba kotor** = Omset − Pengeluaran. Nilai kosong = 0; refund mengurangi Omset; test membuktikan batas periode inklusif, minggu Senin–Minggu, zona waktu, refund, dan laba kotor.
- UI Halaman Keuangan (mengganti placeholder navigasi Keuangan):
  - Filter periode: hari ini / minggu ini / bulan ini / custom (pilih tanggal awal & akhir); tampilkan Omset, Pengeluaran, dan Laba kotor untuk periode terpilih.
  - Kelola Pengeluaran: form tambah + ubah (tanggal, nominal, deskripsi) dan hapus; daftar Pengeluaran ditampilkan; validasi dengan pesan bahasa Indonesia.
  - Ambil data dari Supabase (ledger Pembayaran yang sudah ada + tabel expenses baru); error state + tombol "Coba lagi" mengikuti pola halaman sebelumnya.
  - Desktop-first, mobile responsive, semua teks UI bahasa Indonesia, komponen konsisten dengan halaman yang ada.
- Test PGlite menjalankan semua migration asli dan membuktikan: anon ditolak baca/tulis Pengeluaran, staf aktif boleh CRUD, staf non-aktif ditolak, constraint tanggal/nominal/deskripsi diuji.
- Pertahankan semua perilaku/test ticket #2–#10. Semua teks UI bahasa Indonesia.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #11 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: ticket #12 dst (Ringkasan/dashboard, pesan WA), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
