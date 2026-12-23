# Astro static + React/Radix + Supabase di Netlify

Frontend memakai Astro dengan output static dan island React + Radix UI, mengakses Supabase langsung dari browser dengan publishable key + sesi login, lalu di-deploy ke Netlify tanpa server functions. SSR dan framework fullstack ditolak karena tidak butuh server runtime; batas keamanan data ada di Row Level Security Supabase. React tetap dipakai karena Radix UI adalah library komponen React.
