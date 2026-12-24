# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2–#7 sudah terimplementasi: login Supabase Auth, `staff` + RLS, `brand_settings` + RLS + Setup Brand gate, Pengaturan (CRUD Layanan & template pesan WA), Pelanggan (`customers` + RLS), Antar-Jemput (`pickup_groups` + RLS + Ongkir), Order (`orders` + RLS + ID harian atomik + halaman Order), test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Spec #1 dan ticket #8: `gh issue view 8 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya ticket #8** ("07 — Status order bebas, riwayat, Cuci ulang, Garansi") sesuai acceptance criteria issue #8.

Yang harus jadi:
- Migration SQL baru (jangan ubah migrasi lama):
  - Tambah penanda Cuci ulang manual per Order (flag boolean, bisa dicentang/dilepas).
  - Tabel riwayat Order: mencatat setiap perubahan Status order dan perubahan penanda Cuci ulang — berisi Order, status/jenis perubahan, catatan/alasan, aktor (staf yang melakukannya), waktu; append-only dari sisi aplikasi (hanya tambah, tidak diubah/hapus).
  - RLS riwayat: staf aktif boleh membaca & menambah riwayat; anon ditolak; staf non-aktif ditolak. Perubahan Status order dan flag Cuci ulang harus lewat jalur yang menjaga aturan: `Dibatalkan` wajib catatan alasan dan setiap perubahan selalu mencatat riwayat (jangan sampai update langsung klien bisa melewati aturan/catatan riwayat).
- Domain TypeScript murni (diuji Vitest):
  - Semua 5 Status order bisa dipilih dari status mana pun (boleh loncat, boleh kembali); `Dibatalkan` tanpa catatan ditolak.
  - Perhitungan batas Garansi cuci ulang: 2 x 24 jam (48 jam) dari waktu terakhir Order menjadi `Selesai`; hanya informasi, tidak memblokir perubahan apa pun.
  - Helper/validasi untuk perubahan status dan toggle Cuci ulang; test membuktikan semua transisi bebas, aturan catatan `Dibatalkan`, batas garansi, dan log riwayat.
- UI:
  - Detail Order sekarang menampilkan bagian **Riwayat Order** (mengganti placeholder) berisi daftar perubahan: status/cuci ulang, catatan, aktor, waktu, terbaru jelas.
  - Form ubah Status order: pilih salah satu dari 5 Status order (bebas dari status sekarang) + catatan; bila memilih `Dibatalkan` tanpa catatan tampil error dan tidak tersimpan; setelah simpan, status, riwayat, dan metrik/filter daftar Order ikut diperbarui.
  - Kontrol centang/lepas penanda Cuci ulang di detail Order, tercatat di riwayat.
  - Tampilkan informasi batas Garansi cuci ulang bila Order pernah `Selesai` (mis. "Garansi cuci ulang sampai <tanggal/jam>") — hanya info, tidak memblokir, memakai zona waktu Brand.
  - Error state + tombol "Coba lagi" mengikuti pola halaman sebelumnya; desktop-first, mobile responsive, semua teks UI bahasa Indonesia.
- Test PGlite menjalankan semua migration asli dan membuktikan: anon ditolak baca/tulis riwayat, staf aktif boleh, staf non-aktif ditolak menulis, perubahan status bebas dicatat ke riwayat (aktor, waktu, catatan), `Dibatalkan` tanpa catatan ditolak di database, toggle Cuci ulang tercatat, update langsung yang melewati aturan tidak bisa dilakukan.
- Pertahankan semua perilaku/test ticket #2–#7. Semua teks UI bahasa Indonesia.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan ticket #8 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: ticket #9 dst (foto, pembayaran, keuangan, ringkasan, pesan WA), kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
