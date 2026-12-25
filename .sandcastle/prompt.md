# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). V1 (#2–#15) dan V2-01 Hapus Order (#17), V2-02 Paket sebagai jenis Layanan (#18), V2-03 Kelola Promo di Pengaturan (#19) sudah terimplementasi. ADR-0001–0006 & glossary (`Grup pickup`, `Antar jemput`, `Tanpa antar jemput`, `Paket`, `Promo`, `Diskon`) tersedia. Semua dengan test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0006`, `README.md`
- Issue #20: `gh issue view 20 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya issue #20** ("V2-04 — Promo di Order Baru + snapshot harga akhir") sesuai acceptance criteria issue #20.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama):
  - Kolom snapshot di `orders`: nama Promo (nullable), tipe diskon snapshot (nullable), nilai diskon snapshot (nullable), `discount_amount` (integer ≥ 0, default 0, tidak boleh melebihi harga Layanan), `final_price` (integer ≥ 0, harga akhir). Backfill Order lama: `discount_amount = 0`, `final_price = service_price`, snapshot Promo null. Constraint konsistensi harga (mis. `final_price = service_price - discount_amount`, atau pastikan lewat constraint/trigger) dan constraint snapshot Promo; RLS Order tetap hanya staf aktif (SELECT/INSERT/UPDATE; DELETE dari #17 tetap).
  - Jika perlu, jaga agar insert Order lama di test/data yang hanya mengisi `service_price` tetap konsisten (mis. generated column atau default yang sesuai).
- Domain TypeScript murni (diuji Vitest):
  - Validasi Promo yang dipakai di Order: harus aktif & berlaku hari ini berdasarkan tanggal lokal **zona waktu Brand** (pakai aturan Promo #19).
  - Hitung Diskon: persen → `round(harga * nilai / 100)` (pembulatan rupiah terdekat), nominal → langsung; **clamp** ke rentang 0..harga Layanan; `final_price = harga Layanan − Diskon` (minimal 0).
  - Aturan eksklusivitas: Promo **tidak boleh** untuk Layanan bertanda Paket; Paket tidak kena Promo; satu Promo per Order; "Tanpa promo" selalu boleh.
  - Total tagihan Grup pickup = Σ `final_price` Order (Order `Dibatalkan` dikecualikan) + Ongkir grup; batas gratis ongkir (sebelum Ongkir) memakai Σ `final_price`; helper/hitungan yang sudah ada diubah agar memakai `final_price` (termasuk `calculateGroupBilling`, `recalculatePickupGroupOngkir`, ringkasan pembayaran/pickup/ringkasan).
  - Snapshot Order menyimpan nama Promo, tipe, nilai, Diskon, harga akhir, dan jenis Layanan; Order lama default tanpa Promo/0/harga akhir = harga Layanan.
  - Test membuktikan: Promo aktif/berlaku per zona waktu Brand, diskon persen & nominal + clamp, Promo dilarang untuk Paket, final price, total tagihan & gratis ongkir dari harga akhir, Order Dibatalkan dikecualikan.
- Data layer & UI:
  - Wizard Order Baru (langkah 3 Detail Order): dropdown Promo berisi Promo aktif & berlaku hari ini ("Tanpa promo" default); bila Layanan yang dipilih berjenis Paket, pilihan Promo disembunyikan/nonaktif; tampilkan ringkasan harga Layanan, Diskon, dan harga akhir; simpan snapshot Promo/Diskon/harga akhir saat Order dibuat. Bila memungkinkan, form tambah Order lain (`OrderForm` di Grup pickup) juga mendukung Promo dengan aturan sama; minimal wizard wajib.
  - Detail Order (termasuk panel hasil simpan wizard) menampilkan snapshot: nama Promo, tipe & nilai, Diskon, harga akhir; tampilkan harga Layanan dan Diskon bila ada. Daftar Order & Ringkasan memakai total tagihan dari harga akhir.
  - Perhitungan Ongkir/gratis ongkir dan total tagihan di halaman Antar-Jemput/Pembayaran memakai harga akhir Order; Order `Dibatalkan` tetap dikecualikan.
  - Semua teks UI bahasa Indonesia; error state + "Coba lagi" konsisten; desktop-first, mobile responsive.
- Test PGlite menjalankan semua migration asli: kolom baru + backfill Order lama benar, constraint snapshot/Diskon/harga akhir diuji, RLS Order tetap; perbarui test lama yang terdampak (insert Order harus mengisi/menghasilkan `final_price` yang benar).
- Pertahankan perilaku/test #2–#19. npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan issue #20 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: tiket #21 (revamp tabel/modal), #22 (Ubah Order lengkap), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
