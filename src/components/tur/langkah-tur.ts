// Isi tur Beranda per peran. Praktikan dulu; asprak dan aslab menyusul dengan langkah sesuai perannya.
import type { EfekMaskot, Ekspresi, GayaMaskot } from '@/components/tur/maskot-hadi';
import type { IdTargetTur } from '@/components/tur/tur-context';
import type { PeranTur } from '@/utils/tur';

export type LangkahTur = {
  id: string;
  judul: string;
  isi: string;
  ekspresi: Ekspresi;
  efek: EfekMaskot;
  /** Tanpa target = kartu besar di tengah layar (sambutan / penutup). */
  target?: IdTargetTur;
  /** Sorotan berbentuk pil (untuk tombol tab bar). */
  bulat?: boolean;
  gaya?: GayaMaskot;
  tombol?: string;
  konfeti?: boolean;
};

const PRAKTIKAN: LangkahTur[] = [
  {
    id: 'sambutan',
    judul: 'Meong! Aku Hadi',
    isi: 'Aku temani kamu kenalan sama HadirKu. Cuma sebentar, tujuh langkah aja.',
    ekspresi: 'senang',
    efek: 'hati',
    gaya: 'lambai',
    tombol: 'Ayo mulai',
  },
  {
    id: 'sesi',
    target: 'sesi',
    judul: 'Sesi terdekatmu',
    isi: 'Jam, tanggal, dan lab praktikum berikutnya ada di sini. Ketuk untuk lihat detailnya.',
    ekspresi: 'normal',
    efek: 'seru',
  },
  {
    id: 'kalender',
    target: 'kalender',
    judul: 'Kalender jadwal',
    isi: 'Titik magenta artinya ada praktikum. Ketuk tanggal untuk lihat sesinya.',
    ekspresi: 'kedip',
    efek: 'kilau',
  },
  {
    id: 'timeline',
    target: 'timeline',
    judul: 'Timeline hari itu',
    isi: 'Semua sesi di tanggal yang kamu pilih, urut dari pagi.',
    ekspresi: 'mikir',
    efek: 'tanya',
  },
  {
    id: 'absen',
    target: 'tab-absen',
    bulat: true,
    judul: 'Tombol Absen',
    isi: 'Kalau asprak sudah buka sesi, tekan ini. Kamera langsung terbuka, tinggal pindai QR di lab.',
    ekspresi: 'kaget',
    efek: 'seru',
  },
  {
    id: 'izin',
    target: 'tab-izin',
    bulat: true,
    judul: 'Nggak bisa hadir?',
    isi: 'Ajukan izin di sini sebelum sesi ditutup. Kalau telat karena hal mendesak, bilang langsung ke asprak.',
    ekspresi: 'sedih',
    efek: null,
  },
  {
    id: 'catatan',
    target: 'tab-catatan',
    bulat: true,
    judul: 'Catatan kehadiran',
    isi: 'Rekap hadir, sakit, izin, dan alpha kamu ada di sini.',
    ekspresi: 'bangga',
    efek: 'kilau',
  },
  {
    id: 'profil',
    target: 'tab-profil',
    bulat: true,
    judul: 'Profil',
    isi: 'Pilih kelas, cek notifikasi, dan bayar denda lewat Tagihan & Pembayaran.',
    ekspresi: 'kedip',
    efek: 'hati',
  },
  {
    id: 'selesai',
    judul: 'Siap praktikum!',
    isi: 'Tur ini cuma muncul sekali. Mau lihat lagi? Buka Profil, lalu Ulangi tur.',
    ekspresi: 'bangga',
    efek: 'hati',
    gaya: 'lompat',
    tombol: 'Mulai pakai HadirKu',
    konfeti: true,
  },
];

export const LANGKAH_TUR: Record<PeranTur, LangkahTur[]> = {
  praktikan: PRAKTIKAN,
  // Belum dibuat: peran ini belum memulai tur (lihat Beranda).
  asprak: [],
  aslab: [],
};
