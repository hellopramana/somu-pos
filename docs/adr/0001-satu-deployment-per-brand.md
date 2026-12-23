# Satu deployment per Brand

Somu POS adalah aplikasi white-label: kode yang sama di-deploy ulang untuk setiap Brand, masing-masing dengan site Netlify dan Supabase project sendiri, sementara pengaturan Brand tersimpan di database Brand itu sendiri. Multi-tenant dalam satu deployment ditolak karena isolasi data dan RLS antar bisnis menjadi jauh lebih sederhana, dan jumlah Brand masih sedikit sehingga biaya deploy per Brand masih murah.
