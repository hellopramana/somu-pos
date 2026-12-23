# Somu POS

Aplikasi web white-label untuk operasional bisnis cuci sepatu: Order, antar-jemput, pembayaran, dan keuangan. Satu deployment per Brand (Netlify + Supabase project sendiri); tidak ada data Brand yang di-hardcode di kode.

Stack: Astro (output static) + React islands + Radix UI + TypeScript + Supabase, siap deploy ke Netlify tanpa SSR/server functions.

## Menjalankan lokal

```bash
npm install
cp .env.example .env
```

Isi environment Supabase milik Brand:

- `PUBLIC_SUPABASE_URL` — URL project Supabase.
- `PUBLIC_SUPABASE_ANON_KEY` — anon key atau publishable key (bisa juga `PUBLIC_SUPABASE_PUBLISHABLE_KEY`).

Script yang tersedia:

```bash
npm run check   # astro check (TypeScript + Astro)
npm run test    # Vitest: seam domain logic + seam database (PGlite)
npm run build   # build static ke dist/
npm run dev     # development lokal
```

## Setup Supabase untuk Brand baru

### 1. Migration tabel `staff` + RLS

Jalankan migration asli [`supabase/migrations/0001_staff.sql`](supabase/migrations/0001_staff.sql) di SQL Editor Supabase (atau lewat Supabase CLI `supabase db push`). Migration ini:

- Membuat tabel `public.staff` (`user_id` unik merujuk `auth.users`, `name`, `role` `owner`/`operator`, `active`).
- Mengaktifkan Row Level Security dengan helper `public.is_active_staff()`.
- Menolak akses anon baca/tulis; staf aktif boleh membaca/menulis data staf; staf non-aktif hanya bisa membaca barisnya sendiri (untuk pesan penolakan) dan tidak bisa menulis.

### 2. Matikan signup publik

Di Supabase Dashboard → Authentication → Providers → Email, matikan opsi yang mengizinkan pendaftaran pengguna baru (contoh: matikan "Allow new users to sign up"). Aplikasi ini tidak menyediakan UI signup publik.

### 3. Buat akun owner di Supabase Auth

Di Supabase Dashboard → Authentication → Users → **Add user**, buat user dengan email dan kata sandi pemilik Brand (centang auto-confirm sehingga bisa langsung login). Lalu ambil `id` user tersebut, misalnya:

```sql
select id, email from auth.users where email = 'pemilik@example.com';
```

### 4. Tambahkan baris `staff` untuk owner

Jalankan SQL berikut, ganti nama dan email sesuai Brand:

```sql
insert into public.staff (user_id, name, role, active)
select id, 'Nama Pemilik', 'owner', true
from auth.users
where email = 'pemilik@example.com';
```

Pengguna dengan baris staf aktif bisa login dan melihat shell aplikasi. Akun tanpa baris staf aktif akan ditolak dan sesinya dihapus.

## Struktur singkat

- `src/pages/index.astro` — halaman static yang memasang island React `App`.
- `src/components/` — layar login, error state, shell 6 navigasi (Ringkasan, Order, Antar-Jemput, Pelanggan, Keuangan, Pengaturan).
- `src/lib/domain/` — logika murni: guard staf/peran dan helper error + waktu sinkron terakhir.
- `src/lib/supabase.ts`, `src/lib/staff-data.ts` — Supabase client via environment dan pengambilan baris staf.
- `supabase/migrations/0001_staff.sql` — schema staf + RLS.
- `tests/domain/` — test Vitest untuk logika murni.
- `tests/database/` — test PGlite yang menjalankan migration SQL asli (anon ditolak, staf aktif boleh, staf non-aktif ditolak).

## Deploy Netlify

`netlify.toml` sudah mengatur `npm run build` dan publish folder `dist/`. Di site Netlify milik Brand, isi environment variable `PUBLIC_SUPABASE_URL` dan `PUBLIC_SUPABASE_ANON_KEY` (atau publishable key) saat build. Tidak ada server functions/SSR; batas keamanan data ada di RLS Supabase.
