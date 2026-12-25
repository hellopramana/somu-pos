# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Semua V1 (#2–#15) dan V2 #17–#22 sudah terimplementasi (termasuk tabel Order + modal detail tetap, Ubah Order lengkap, Promo/Paket/harga akhir). ADR-0001–0006 & glossary tersedia. Semua dengan test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0006`, `README.md`
- Issue #23: `gh issue view 23 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya issue #23** ("V2-07 — Polish visual halaman Order ala Untitled UI (tabel + toolbar)") sesuai acceptance criteria issue #23.

Referensi layout: https://www.untitledui.com/react/iframe/informational-pages/informational-01 — pakai sebagai **inspirasi pola visual/hierarki/layout saja**: JANGAN menyalin kode, markup, atau aset berlisensi Untitled UI, dan JANGAN memakai warna ungu referensi. Warna aksen tetap memakai warna Brand (CSS variable yang ada); tetap ikuti pola komponen/CSS proyek ini.

Yang harus jadi:
- **Header halaman** terpisah dari kartu tabel (tidak membungkus seluruh halaman dalam settings-card): kicker kecil "Order", judul "Daftar Order", subtitle singkat, tombol primer "Order baru" di kanan atas.
- **Toolbar ringkas** di atas tabel:
  - Input cari berikon (ID Order, nama/nomor WA Pelanggan, Layanan).
  - Kontrol ringkas bergaya chip/tombol rounded untuk filter Status order, rentang Tanggal masuk, dan Urutkan; filter aktif ditampilkan sebagai chip yang bisa dilepas; tetap memakai logika filter/urut yang sudah ada (domain order-table) dan zona waktu Brand.
  - Paginasi + ukuran baris 25/50 di bawah tabel.
- **Header bagian tabel**: judul "Semua Order" + jumlah Order (mis. "42 Order").
- **Susunan kolom tabel**:
  - Order: ID Order (tebal) + tanggal masuk kecil di bawah.
  - Pelanggan: inisial/avatar bulat + nama + nomor WA kecil.
  - Layanan: nama Layanan + badge kecil "Paket" bila Paket.
  - Antar jemput: alamat (ellipsis) + jadwal kecil di bawah, atau "Tanpa antar jemput".
  - Estimasi selesai.
  - Status order: pill dengan titik warna.
  - Total tagihan Grup pickup: rata kanan, tebal.
  - Aksi: klik baris/tombol teks "Detail"; aksi Hapus dipindah ke menu titik-tiga (kebab) per baris (menu kecil berisi "Hapus", dengan konfirmasi yang sama) — tidak lagi tombol Hapus menonjol di setiap baris; aksi Hapus juga tetap ada di header modal.
- **Gaya tabel**: padding baris lega, header tabel sticky dengan latar abu lembut, hover baris, tanpa garis vertikal, border/radius halus, tipografi utama + keterangan kecil seperti referensi; tabel bisa digeser horizontal di ponsel.
- **Modal detail** tetap center modal bertab; selaraskan tipografi, jarak, tombol header, dan badge status dengan bahasa visual halaman tabel baru (fungsi tetap sama: tab Ringkasan, Status & Riwayat, Foto, Pembayaran, Pesan WA, Ubah, Hapus, konfirmasi).
- Semua fungsi yang ada tetap berjalan: cari/filter Status order + rentang tanggal masuk/urut/paginasi 25/50, buka/tutup modal, Ubah Order lengkap, Hapus Order + konfirmasi, `focusOrderId`, tombol "Order baru", state kosong, loading, error state + "Coba lagi". Semua teks UI bahasa Indonesia; desktop-first, mobile responsive.
- Pertahankan semua perilaku/test #2–#22. npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan issue #23 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: fitur baru di luar polish visual; kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
