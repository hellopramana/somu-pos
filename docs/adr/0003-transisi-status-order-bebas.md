# Transisi Status order bebas

Kelima Status order dapat dipilih dari status mana pun, termasuk `Dibatalkan` yang mewajibkan catatan alasan, dan setiap perubahan tercatat di riwayat. Ini disengaja untuk mengakomodasi pemilik yang lupa memperbarui status di tengah proses (misalnya langsung menandai `Selesai`); state machine ketat ditolak karena akan memaksa langkah status palsu. Cuci ulang tetap penanda manual per Order, dan Garansi cuci ulang hanya ditampilkan sebagai informasi tanpa memblokir.
