# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2, #3, #4, #5 sudah terimplementasi: login Supabase Auth, `staff` + RLS, `brand_settings` + RLS + Setup Brand gate, Pengaturan (CRUD Layanan & template pesan WA), halaman Pelanggan (`customers` + RLS), test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Spec #1 dan ticket #6: `gh issue view 6 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya ticket #6** ("05 — Grup pickup & perhitungan Ongkir") sesuai acceptance criteria issue #6.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama) untuk tabel `pickup_groups` (Grup pickup): milik tepat satu Pelanggan (foreign key `customer_id` wajib, merujuk `customers`), snapshot alamat, latitude, longitude, jarak km (sudah dibulatkan ke atas), Ongkir (integer rupiah), jadwal jemput (tanggal wajib, jam opsional), flag override radius + catatan override, timestamp. RLS: hanya staf aktif yang boleh baca/tambah/ubah; anon ditolak. (Ticket tidak meminta hapus, jadi jangan tambah izin/policy hapus.)
- Domain TypeScript murni (diuji Vitest):
  - Perhitungan jarak garis lurus (haversine) dari Titik asal Brand ke koordinat alamat.
  - Pembulatan jarak ke atas ke km penuh.
  - Perhitungan Ongkir dari aturan Brand: tarif km pertama berlaku untuk `base_km` pertama, lalu tarif per km berikutnya; gratis ongkir bila total harga Layanan ≥ batas gratis (dihitung sebelum Ongkir); tolak bila jarak melebihi radius kecuali override manual.
  - Test harus membuktikan: pembulatan ke atas, tarif km pertama, tarif per km, gratis ongkir (fungsi menerima total Layanan — di ticket ini UI belum punya Order jadi nilainya 0), batas radius, dan override.
- Halaman Antar-Jemput (mengganti placeholder di navigasi Antar-Jemput):
  - Form buat Grup pickup: pilih Pelanggan (dari data Pelanggan yang ada), cari alamat lewat Photon, taruh pin di Leaflet + tile OSM dengan attribution, atur jadwal jemput. Tampilkan jarak (km) dan Ongkir hasil hitungan.
  - Alamat di luar radius: tolak, kecuali pengguna mencentang/konfirmasi override manual dan mengisi catatan.
  - Daftar Grup pickup (nama Pelanggan, alamat, jadwal, jarak, Ongkir, penanda override) dan edit Grup pickup; mengedit alamat menghitung ulang jarak dan Ongkir.
  - Error state saat pemuatan gagal dengan tombol "Coba lagi" mengikuti pola halaman sebelumnya; desktop-first, mobile responsive, semua teks UI bahasa Indonesia. Komponen Leaflet hanya jalan di client.
- Test PGlite menjalankan semua migration asli dan membuktikan: anon ditolak baca/tulis, staf aktif boleh baca/tambah/ubah, staf non-aktif ditolak menulis, `customer_id` wajib dan merujuk Pelanggan yang ada.
- Pertahankan semua perilaku/test ticket #2–#5. Semua teks UI bahasa Indonesia.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #6 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: ticket #7 dst (Order, foto, status, pembayaran, keuangan, ringkasan, pesan WA), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
