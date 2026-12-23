export type PageId =
  | 'ringkasan'
  | 'order'
  | 'antar-jemput'
  | 'pelanggan'
  | 'keuangan'
  | 'pengaturan';

export interface NavItem {
  id: PageId;
  label: string;
  description: string;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'ringkasan',
    label: 'Ringkasan',
    description: 'Ringkasan Omset, Pengeluaran, Laba kotor, dan Order yang perlu ditangani.',
  },
  {
    id: 'order',
    label: 'Order',
    description: 'Kelola Order beserta Status order, foto, dan riwayatnya.',
  },
  {
    id: 'antar-jemput',
    label: 'Antar-Jemput',
    description: 'Kelola Grup pickup, jadwal jemput, Ongkir, dan Status pembayaran.',
  },
  {
    id: 'pelanggan',
    label: 'Pelanggan',
    description: 'Kelola data Pelanggan dan riwayat Order-nya.',
  },
  {
    id: 'keuangan',
    label: 'Keuangan',
    description: 'Lihat Omset, Pengeluaran, dan Laba kotor per periode.',
  },
  {
    id: 'pengaturan',
    label: 'Pengaturan',
    description: 'Atur identitas Brand, Layanan, aturan Ongkir, dan Titik asal.',
  },
];
