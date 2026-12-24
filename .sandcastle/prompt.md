# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2–#9 sudah terimplementasi: login Supabase Auth, `staff` + RLS, `brand_settings` + RLS + Setup Brand gate, Pengaturan, Pelanggan, Antar-Jemput, Order (+ riwayat/Cuci ulang/Garansi + Foto before/after) — semua dengan test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Spec #1 dan ticket #10: `gh issue view 10 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya ticket #10** ("09 — Pembayaran & Status pembayaran") sesuai acceptance criteria issue #10.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama):
  - Tabel ledger `payments` (Pembayaran) per Grup pickup: id, `pickup_group_id` wajib (FK ke `pickup_groups`), nominal (integer, tidak boleh 0; Pembayaran positif, Refund negatif), tanggal, metode (`Tunai`/`Transfer`/`QRIS`), catatan, timestamp.
  - RLS: hanya staf aktif yang boleh membaca dan menambah Pembayaran; anon dan staf non-aktif ditolak. (Ticket tidak meminta ubah/hapus transaksi, jadi jangan tambah izin/policy ubah/hapus.)
  - Constraint database untuk nominal, metode, tanggal, dan FK Grup pickup; pemasukan/refund negatif tersimpan di ledger yang sama.
- Domain TypeScript murni (diuji Vitest):
  - Validasi Pembayaran: nominal bulat tidak nol (Pembayaran > 0, Refund < 0), tanggal valid, metode salah satu `Tunai`/`Transfer`/`QRIS`, catatan maksimal wajar.
  - Derivasi **Status pembayaran** dari ledger dan total tagihan Grup pickup:
    - Total tagihan = Σ harga Layanan semua Order di grup + Ongkir grup.
    - Total bersih = jumlah semua transaksi (pembayaran positif ditambah refund negatif).
    - `Belum Dibayar` bila total bersih 0; `Refund` bila ada pengembalian dan total bersih ≤ 0; `DP` bila 0 < total bersih < total tagihan; `Lunas` bila total bersih ≥ total tagihan.
  - Hitung sisa tagihan (minimal 0) dari total tagihan − total bersih.
  - Test membuktikan semua kasus: belum dibayar, DP, DP lalu Lunas, lunas lebih, refund penuh, refund sebagian, beberapa pembayaran + refund, dan validasi field.
- UI:
  - Halaman Antar-Jemput menampilkan daftar Grup pickup beserta total tagihan, sisa tagihan, dan Status pembayaran (badge).
  - Detail Grup pickup menampilkan total tagihan, sisa, Status pembayaran, dan **Riwayat Pembayaran** per grup (tanggal, nominal/pengembalian, metode, catatan; terbaru jelas).
  - Form catat transaksi per Grup pickup: nominal, tanggal, metode (`Tunai`/`Transfer`/`QRIS`), catatan, serta pilihan jenis Pembayaran atau Refund (Refund disimpan sebagai nominal negatif). Validasi bahasa Indonesia; setelah simpan, status & sisa tagihan ikut berubah.
  - Error state + tombol "Coba lagi" mengikuti pola halaman sebelumnya; desktop-first, mobile responsive, semua teks UI bahasa Indonesia.
- Test PGlite menjalankan semua migration asli dan membuktikan: anon ditolak baca/tulis ledger Pembayaran, staf aktif boleh baca/tambah, staf non-aktif ditolak, constraint nominal/metode/FK Grup pickup diuji.
- Pertahankan semua perilaku/test ticket #2–#9. Semua teks UI bahasa Indonesia.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #10 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: ticket #11 dst (Keuangan, ringkasan, pesan WA), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
