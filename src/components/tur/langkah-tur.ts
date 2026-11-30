// Isi tur Beranda per peran (praktikan, asprak, aslab). Target yang tidak ada di layar dilewati.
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

// Langkah pembuka & penutup yang sama untuk semua peran.
const sambutan = (jumlah: string): LangkahTur => ({
  id: 'sambutan',
  judul: 'Meong! Aku Hadi',
  isi: `Aku temani kamu kenalan sama HadirKu. Cuma sebentar, ${jumlah} langkah aja.`,
  ekspresi: 'senang',
  efek: 'hati',
  gaya: 'lambai',
  tombol: 'Ayo mulai',
});

const penutup = (judul: string): LangkahTur => ({
  id: 'selesai',
  judul,
  isi: 'Tur ini cuma muncul sekali. Mau lihat lagi? Buka Profil, lalu Ulangi tur.',
  ekspresi: 'bangga',
  efek: 'hati',
  gaya: 'lompat',
  tombol: 'Mulai pakai HadirKu',
  konfeti: true,
});

const kalender: LangkahTur = {
  id: 'kalender',
  target: 'kalender',
  judul: 'Kalender jadwal',
  isi: 'Titik magenta artinya ada praktikum. Ketuk tanggal untuk lihat sesinya.',
  ekspresi: 'kedip',
  efek: 'kilau',
};

// Timeline untuk asprak & aslab: penanda status sesi ikut dijelaskan.
const timelineStaf: LangkahTur = {
  id: 'timeline',
  target: 'timeline',
  judul: 'Timeline hari itu',
  isi: 'Semua sesi di tanggal yang kamu pilih, urut dari pagi. Tanda Dibuka berarti sesi sedang berjalan, Selesai berarti sudah lewat.',
  ekspresi: 'mikir',
  efek: 'tanya',
};

const PRAKTIKAN: LangkahTur[] = [
  sambutan('delapan'),
  {
    id: 'sesi',
    target: 'sesi',
    judul: 'Sesi terdekatmu',
    isi: 'Jam, tanggal, dan lab praktikum berikutnya ada di sini. Ketuk untuk lihat detailnya.',
    ekspresi: 'normal',
    efek: 'seru',
  },
  kalender,
  {
    id: 'timeline',
    target: 'timeline',
    judul: 'Timeline hari itu',
    isi: 'Semua sesi di tanggal yang kamu pilih, urut dari pagi.',
    ekspresi: 'mikir',
    efek: 'tanya',
  },
  {
    id: 'peta',
    target: 'tab-peta',
    bulat: true,
    judul: 'Peta lab',
    isi: 'Lihat letak lab, radius presensinya, dan posisimu. Presensi cuma bisa kalau kamu di dalam radius.',
    ekspresi: 'normal',
    efek: 'kilau',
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
  penutup('Siap praktikum!'),
];

const ASPRAK: LangkahTur[] = [
  sambutan('delapan'),
  {
    id: 'tambah',
    target: 'tambah',
    bulat: true,
    judul: 'Buat sesi',
    isi: 'Tekan plus untuk membuat sesi praktikum di kelas yang kamu ampu. Jadwal yang bentrok akan ditolak.',
    ekspresi: 'kaget',
    efek: 'seru',
  },
  {
    id: 'sesi',
    target: 'sesi',
    judul: 'Sesi terdekat',
    isi: 'Ketuk untuk buka detailnya. Di sana kamu membuka sesi, menampilkan QR, dan menutupnya setelah selesai.',
    ekspresi: 'normal',
    efek: 'seru',
  },
  kalender,
  timelineStaf,
  {
    id: 'peta',
    target: 'tab-peta',
    bulat: true,
    judul: 'Peta lab',
    isi: 'Semua lab beserta radius presensi dan sesi yang sedang berjalan di tiap lab.',
    ekspresi: 'normal',
    efek: 'kilau',
  },
  {
    id: 'rekap',
    target: 'tab-rekap',
    bulat: true,
    judul: 'Rekap kehadiran',
    isi: 'Hadir, telat, izin, dan alpha per sesi. Denda yang belum lunas bisa dibatalkan dengan alasan dari detail sesi.',
    ekspresi: 'bangga',
    efek: 'kilau',
  },
  {
    id: 'izin',
    target: 'tab-izin',
    bulat: true,
    judul: 'Periksa izin',
    isi: 'Pengajuan izin dan pindah kelas praktikan masuk ke sini. Putuskan terima atau tolak, jangan sampai kelamaan ya.',
    ekspresi: 'sedih',
    efek: null,
  },
  {
    id: 'profil',
    target: 'tab-profil',
    bulat: true,
    judul: 'Profil',
    isi: 'Cek notifikasi dan status akunmu di sini.',
    ekspresi: 'kedip',
    efek: 'hati',
  },
  penutup('Siap mengajar!'),
];

const ASLAB: LangkahTur[] = [
  sambutan('tujuh'),
  {
    id: 'segmen',
    target: 'segmen',
    judul: 'Sesi saya atau semua',
    isi: 'Pilih Sesi saya untuk sesi yang kamu ajar, atau Semua sesi untuk memantau seluruh lab.',
    ekspresi: 'mikir',
    efek: 'tanya',
  },
  {
    id: 'tambah',
    target: 'tambah',
    bulat: true,
    judul: 'Buat sesi',
    isi: 'Kamu bisa membuat sesi untuk asprak mana pun. Pilih asprak pengajarnya di formulir.',
    ekspresi: 'kaget',
    efek: 'seru',
  },
  {
    id: 'sesi',
    target: 'sesi',
    judul: 'Sesi terdekat',
    isi: 'Ketuk untuk buka detailnya: buka atau tutup sesi, lihat peserta, dan status denda.',
    ekspresi: 'normal',
    efek: 'seru',
  },
  kalender,
  timelineStaf,
  {
    id: 'dashboard',
    target: 'tab-dashboard',
    bulat: true,
    judul: 'Dashboard',
    isi: 'Ringkasan lab, jadwal hari ini, keuangan denda, dan menu Kelola: lab, matkul & kelas, serta distribusi praktikan.',
    ekspresi: 'bangga',
    efek: 'kilau',
  },
  {
    id: 'profil',
    target: 'tab-profil',
    bulat: true,
    judul: 'Profil',
    isi: 'Cek notifikasi dan status akunmu di sini.',
    ekspresi: 'kedip',
    efek: 'hati',
  },
  penutup('Siap mengelola lab!'),
];

export const LANGKAH_TUR: Record<PeranTur, LangkahTur[]> = {
  praktikan: PRAKTIKAN,
  asprak: ASPRAK,
  aslab: ASLAB,
};
