# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2–#6 sudah terimplementasi: login Supabase Auth, `staff` + RLS, `brand_settings` + RLS + Setup Brand gate, Pengaturan (CRUD Layanan & template pesan WA), halaman Pelanggan (`customers` + RLS), halaman Antar-Jemput (`pickup_groups` + RLS, Ongkir dari Photon/Leaflet + haversine). Test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Spec #1 dan ticket #7: `gh issue view 7 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya ticket #7** ("06 — Buat Order di Grup pickup") sesuai acceptance criteria issue #7.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama) untuk tabel `orders` + pembuat ID Order:
  - `orders`: `id text primary key` berisi ID Order; `pickup_group_id` wajib (FK ke `pickup_groups`, satu Order menunjuk tepat satu Grup pickup); snapshot Layanan (nama + harga); intake: bahan, merek/model (opsional), kondisi/kerusakan awal, nilai sepatu, persetujuan risiko (wajib true), catatan; Estimasi selesai (tanggal, bisa diedit); Status order dengan check 5 status (`Baru`, `Diproses`, `Siap Diambil / Diantar`, `Selesai`, `Dibatalkan`), default `Baru`; timestamp.
  - RLS: hanya staf aktif yang boleh baca/tambah/ubah Order; anon ditolak. Pemilik tidak meminta hapus pada ticket ini — jangan tambah izin/policy hapus.
  - Fungsi database untuk ID Order atomik: format `<PREFIX>-YYMMDD-NNN`, prefix dari `brand_settings.order_prefix`, tanggal lokal zona waktu Brand, nomor urut harian mulai `001` (reset tiap hari), aman untuk pemanggilan bersamaan/atomic. Hanya staf aktif yang bisa memanggil.
- Domain TypeScript murni (diuji Vitest):
  - Validasi intake Order: field wajib; blokir bila bahan ada di daftar bahan ditolak Brand (case-insensitive), bila ditandai sol lepas dan Brand `noLooseSole` aktif, atau nilai sepatu melebihi batas (0 = tanpa batas); persetujuan risiko wajib.
  - Perhitungan Estimasi selesai default: tanggal Order (zona waktu Brand) + batas maksimum hari Layanan + 1 hari bila toggle musim hujan aktif; tetap bisa diedit manual.
  - Aturan total tagihan Grup pickup = Σ harga Layanan Order di grup + Ongkir grup; gratis ongkir dihitung ulang bila total Layanan ≥ batas gratis (sebelum Ongkir).
  - Test membuktikan validasi intake, estimasi selesai (+ musim hujan), format ID Order, dan gratis ongkir/total tagihan.
- UI:
  - Dari Grup pickup di halaman Antar-Jemput, pemilik bisa menambah satu atau lebih Order: pilih Layanan (snapshot nama & harga), isi intake, Estimasi selesai terisi otomatis dan bisa diedit. Validasi memblokir intake sesuai aturan Brand. Setiap Order baru berstatus `Baru`.
  - Halaman Order (mengganti placeholder navigasi Order): daftar semua Order dengan pencarian (ID Order / nama Pelanggan / Layanan) dan filter Status order; tampilkan total tagihan Grup pickup; buka detail Order (snapshot Layanan, intake, Estimasi selesai, status, Pelanggan, grup, total tagihan). Area foto & riwayat masih placeholder untuk ticket berikutnya.
  - Saat Order ditambah/diubah, hitung ulang total Layanan grup dan gratis ongkir grup dengan benar (jangan mengubah harga snapshot Order lama). Bila perlu, simpan nilai Ongkir normal grup agar gratis ongkir bisa dibalik saat total Layanan turun.
  - Error state + tombol "Coba lagi" mengikuti pola halaman sebelumnya; desktop-first, mobile responsive, semua teks UI bahasa Indonesia.
- Test PGlite menjalankan semua migration asli dan membuktikan: anon ditolak baca/tulis, staf aktif boleh, staf non-aktif ditolak menulis, Order wajib menunjuk Grup pickup yang ada, fungsi ID Order menghasilkan urutan harian yang benar/reset hari berikutnya, aturan RLS & constraint diuji.
- Pertahankan semua perilaku/test ticket #2–#6. Semua teks UI bahasa Indonesia.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #7 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: ticket #8 dst (perubahan status/riwayat/cuci ulang/garansi, foto, pembayaran, keuangan, ringkasan, pesan WA), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
