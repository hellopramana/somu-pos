# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Semua tiket V1 (#2–#15) sudah terimplementasi: login, `staff`, `brand_settings` + Setup Brand gate, Pengaturan, Pelanggan, Antar-Jemput (Grup pickup dengan mode antar jemput/tanpa antar jemput), Order (wizard Order Baru 3 langkah, status bebas + riwayat, cuci ulang/garansi, foto before/after, pembayaran di detail Order, pesan WA), Keuangan, Ringkasan — semua dengan test Vitest + PGlite. V2 mulai sekarang; ADR-0001–0006 & glossary (`Grup pickup`, `Antar jemput`, `Tanpa antar jemput`, `Paket`, `Promo`, `Diskon`) tersedia.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0006`, `README.md`
- Issue #17: `gh issue view 17 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya issue #17** ("V2-01 — Hapus Order") sesuai acceptance criteria issue #17.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama): izin hapus Order hanya untuk staf aktif (policy DELETE + grant untuk authenticated; anon tidak punya akses). Jika perlu jalur aman untuk menghapus Grup pickup kosong tanpa Pembayaran, tambahkan policy/fungsi database yang memeriksa syarat itu (atau RPC penghapusan Order yang atomik dan menegakkan aturan hapus grup).
- Data layer + aturan hapus:
  - Hapus Order (Status order apa pun boleh): hapus file foto Order di Supabase Storage (bucket `order-photos`) berdasarkan metadata foto Order, lalu hapus baris Order; Riwayat Order dan metadata Foto Order ikut terhapus (cascade FK).
  - Setelah Order terhapus: hitung ulang Ongkir/gratis ongkir Grup pickup dari Order yang tersisa (Order `Dibatalkan` tetap dikecualikan; mekanisme yang sudah ada).
  - Jika Grup pickup menjadi kosong dan **belum pernah ada Pembayaran/Refund**, Grup pickup ikut dihapus; jika sudah ada Pembayaran/Refund, Grup pickup dipertahankan. Pemeriksaan ini harus aman terhadap data yang ada (uji di PGlite).
  - Order lain dan Grup pickup lain tidak terpengaruh.
- UI: tombol **Hapus Order** dengan konfirmasi di detail Order (OrderManager yang ada); setelah dihapus Order hilang dari daftar/detail, pesan sukses/error bahasa Indonesia, error state konsisten.
- Test domain murni (bila ada helper baru) diuji Vitest; test PGlite menjalankan semua migration asli: anon ditolak menghapus Order, staf aktif boleh menghapus, staf non-aktif ditolak, aturan grup kosong tanpa Pembayaran vs dengan Pembayaran diuji, cascade riwayat/metadata foto teruji; test lama tetap hijau.
- Semua teks UI bahasa Indonesia; jangan hardcode data Brand. Pertahankan perilaku/test #2–#15.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan issue #17 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: tiket #18, #19, #20–#22, kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
