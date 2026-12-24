# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2–#11 sudah terimplementasi: login, `staff`, `brand_settings` + Setup Brand gate, Pengaturan, Pelanggan, Antar-Jemput, Order (+ riwayat/Cuci ulang/Garansi + Foto before/after), Pembayaran & Status pembayaran, Pengeluaran & Keuangan (Omset/Laba kotor per periode). Order `Dibatalkan` tidak dihitung di total tagihan/tagihan grup. Semua dengan test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Spec #1 dan ticket #12: `gh issue view 12 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya ticket #12** ("11 — Ringkasan (dashboard)") sesuai acceptance criteria issue #12.

Yang harus jadi:
- Domain TypeScript murni (diuji Vitest) untuk metrik Ringkasan per periode hari ini / minggu ini / bulan ini (pakai periode zona waktu Brand yang sudah ada di domain keuangan; default `Asia/Makassar`, minggu Senin–Minggu):
  - **Pasang selesai** = jumlah Order yang transisi terakhirnya ke `Selesai` jatuh di dalam periode, berdasarkan Riwayat Order (`order_history`).
  - **Omset**, **Pengeluaran**, **Laba kotor** — pakai perhitungan keuangan yang sudah ada (Omset = jumlah ledger Pembayaran termasuk refund negatif pada tanggal bayar; Laba kotor = Omset − Pengeluaran).
  - **Order aktif** = Order berstatus `Baru` atau `Diproses`.
  - **Siap Diambil / Diantar** = Order berstatus `Siap Diambil / Diantar`.
  - **Order terlambat** = Estimasi selesai sebelum hari ini (tanggal lokal zona waktu Brand) dan Status order bukan `Selesai`/`Dibatalkan`.
  - Aturan daftar: Order terbaru (mis. beberapa Order terkini) dan Order yang perlu tindakan (Order aktif / siap diambil / terlambat).
  - Test membuktikan: batas periode zona waktu Brand, pasang selesai dari transisi terakhir ke `Selesai`, aturan Order terlambat/aktif/siap, state kosong, dan Omset/Pengeluaran/Laba kotor.
- UI Halaman Ringkasan (mengganti placeholder navigasi Ringkasan):
  - Pilihan periode hari ini / minggu ini / bulan ini; tampilkan angka nyata: pasang selesai, Omset, Pengeluaran, Laba kotor, Order aktif, Siap Diambil / Diantar, Order terlambat.
  - Daftar Order terbaru dan Order perlu tindakan, dengan Status order dan info singkat; klik/tombol lihat bisa diarahkan ke informasi Order (bila navigasi antar halaman tersedia, sesuaikan dengan pola AppShell; tidak wajib jika tidak diizinkan arsitektur yang ada).
  - Bila belum ada data, tampilkan "Belum ada data" pada metrik/daftar yang kosong.
  - Ambil data dari Supabase (Orders, order_history, payments, expenses; boleh memakai data layer yang sudah ada); error state + tombol "Coba lagi" konsisten dengan halaman lain.
  - Desktop-first, mobile responsive, semua teks UI bahasa Indonesia, komponen konsisten dengan halaman yang ada.
- Pertahankan semua perilaku/test ticket #2–#11. Semua teks UI bahasa Indonesia.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #12 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: ticket #13 (pesan WhatsApp), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
