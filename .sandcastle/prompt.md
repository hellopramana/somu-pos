# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2 sudah terimplementasi: login Supabase Auth, tabel `staff` + RLS, shell 6 navigasi (masih placeholder), error state + "Coba lagi", Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Spec #1 dan ticket #3: `gh issue view 1 -R hellopramana/somu-pos` dan `gh issue view 3 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya sebagai konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya ticket #3** ("02 — Setup Brand & Pengaturan") sesuai acceptance criteria issue #3.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama) untuk pengaturan Brand: tabel pengaturan Brand (satu baris per deployment) + RLS: hanya staf aktif yang boleh baca/tulis; anon ditolak. Sediakan fungsi/RPC `SECURITY DEFINER` untuk layar login yang hanya mengembalikan identitas publik (nama Brand, URL logo, warna) agar login screen bisa menampilkan identitas sebelum auth, tanpa membuka seluruh pengaturan.
- Field pengaturan Brand: nama Brand, logo (upload aset Brand ke Supabase Storage — bucket terpisah dari foto pelanggan, boleh dibaca publik untuk tampilan; folder/bucket aset Brand saja), warna aksen, prefix ID Order, zona waktu (default `Asia/Makassar`), jam buka, aturan Ongkir (radius km, base km yang dicakup tarif pertama, tarif km pertama, tarif per km berikutnya, batas gratis ongkir), Titik asal (alamat + latitude + longitude), toggle musim hujan, aturan intake (daftar bahan ditolak, larangan sol lepas, batas nilai sepatu).
- Gate Setup Brand: setelah login, bila pengaturan Brand belum ada, pemilik wajib mengisi form Setup Brand sebelum navigasi/fitur lain bisa dipakai. Setelah tersimpan, pengaturan bisa diubah di halaman Pengaturan (nav ke-6).
- Identitas Brand (nama, logo, warna) tampil di shell aplikasi dan layar login; warna Brand dipakai sebagai aksen (CSS variable), tanpa hardcode Somu.
- Titik asal memakai pencarian alamat Photon (`photon.komoot.io`, gratis tanpa API key) + peta Leaflet + tile OpenStreetMap dengan attribution, plus tombol "pakai lokasi saat ini" (geolocation browser). Pastikan Leaflet hanya jalan di client.
- Validasi pengaturan diuji unit Vitest: angka radius/tarif/batas ≥ 0, base km ≤ radius, prefix ID alfanumerik, zona waktu valid (mis. via `Intl`), koordinat valid, batas nilai sepatu ≥ 0.
- Test PGlite menjalankan semua migration asli dan memverifikasi: anon ditolak baca/tulis tabel pengaturan, staf aktif boleh, staf non-aktif ditolak menulis, RPC identitas publik hanya mengembalikan identitas.
- Pertahankan semua perilaku/test ticket #2. Semua teks UI bahasa Indonesia; desktop-first, mobile responsive.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #3 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: ticket #4 dst (Layanan, template WA, Pelanggan, Grup pickup, Order, Pembayaran, Keuangan), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
