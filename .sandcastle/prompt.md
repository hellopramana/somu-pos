# Context

Repo: Somu POS — aplikasi web white-label untuk bisnis cuci sepatu (Astro static + React islands + Radix UI + TypeScript + Supabase, deploy Netlify; satu deployment per Brand). Ticket #2–#13 sudah terimplementasi: login, `staff`, `brand_settings` + Setup Brand gate, Pengaturan (Layanan + template WA), Pelanggan, Antar-Jemput (Grup pickup + Ongkir), Order (+ riwayat/Cuci ulang/Garansi + Foto before/after), Pembayaran & Status pembayaran, Keuangan, Ringkasan, Pesan WhatsApp — semua dengan test Vitest + PGlite.

Baca dulu sebelum mulai:
- `AGENTS.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001`–`0004`, `README.md`
- Issue #14: `gh issue view 14 -R hellopramana/somu-pos`
- Kode yang ada di `src/`, `supabase/`, `tests/`
- `brand/Somu Shoecare - Profil Bisnis.md` hanya konteks bisnis; JANGAN hardcode data Somu.

# Task

Implementasikan **hanya issue #14** ("Alur Order Baru satu halaman (Pelanggan + jemput + Order)") sesuai acceptance criteria di issue #14.

Ringkasan keputusan yang sudah disepakati:
- Satu halaman form **Order Baru** dengan 3 bagian berurutan: **Pelanggan** → **Alamat & jadwal jemput** → **Detail Order**, lalu tombol Simpan (bukan wizard bertahap).
- Bagian Pelanggan: cari/pilih Pelanggan yang ada, atau tambah Pelanggan baru langsung di form (nama, nomor WA, alamat default) tanpa pindah halaman.
- Bagian Alamat & jadwal jemput: cari alamat lewat Photon + pin Leaflet + jarak/Ongkir otomatis dari Titik asal Brand + override radius dengan konfirmasi + catatan + jadwal jemput (tanggal, jam opsional). Alamat default Pelanggan terisi otomatis (bisa diubah/dicari ulang); tanggal jemput default hari ini di zona waktu Brand. Label di form memakai istilah "Alamat & jadwal jemput", bukan "Grup pickup".
- Bagian Detail Order: pilih Layanan (snapshot nama & harga) + intake + Estimasi selesai otomatis (bisa diedit), memakai validasi & aturan yang sudah ada (bahan ditolak, sol lepas, batas nilai, persetujuan risiko).
- Saat Simpan: aplikasi otomatis membuat **Grup pickup baru** (1 Pelanggan, 1 alamat, 1 jadwal) lalu membuat Order berstatus `Baru` yang menunjuk ke grup itu; hitung Ongkir/gratis ongkir termasuk total Layanan grup (pakai mekanisme yang ada). Tidak ada perubahan skema database. Validasi semua input sebelum menyimpan; tangani error dengan pesan jelas.
- Setelah berhasil: buka detail Order yang baru dengan dua aksi: **"Tambah Order lain ke Grup pickup ini"** (form Order untuk grup yang sama) dan **"Buat Order baru lagi"** (form Order Baru kosong).
- Tombol utama **"Order baru"** ada di halaman Order dan halaman Ringkasan (dashboard).
- Tombol "Tambah Order" lama di detail Grup pickup tetap berfungsi; halaman Pelanggan & Antar-Jemput tetap tersedia untuk manajemen.
- Tambah test domain/logika murni untuk bagian baru (mis. alamat default terisi, tanggal default hari ini, validasi gabungan) dan pertahankan semua test #2–#13. Semua teks UI bahasa Indonesia; desktop-first, mobile responsive.
- npm scripts `check`, `test`, `build` semua hijau (jalankan sebelum selesai).
- Commit pekerjaan ke branch `main` (jangan push). Pesan commit menjelaskan issue #14 dan akhiri dengan baris:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`

Di luar scope: kredensial/deploy produksi nyata. Jangan ubah `.sandcastle/` atau `.commandcode/`.

# Done

Setelah acceptance criteria terpenuhi, check/test/build hijau, work ter-commit, output `<promise>COMPLETE</promise>`.
