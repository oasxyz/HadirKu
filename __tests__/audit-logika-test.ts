// Audit logika HadirKu (PIC B — Annis, 30 Nov 2026): uji positif & negatif untuk aturan bisnis
// yang dirangkum di docs/LOGIKA-HADIRKU.md. Kasus berlabel CELAH memakai `it.failing`: lulus selama
// celahnya masih ada, dan otomatis berubah jadi gagal begitu celahnya diperbaiki (tinggal ubah ke `it`).
import { kodeKelasDari } from '@/constants/kelas';
import type { Attendance, LeaveRequest, Session } from '@/types';
import { normalizeLeaveCategory } from '@/types';
import { cariBentrokAsisten, cariBentrokLab } from '@/utils/bentrok-lab';
import { cekAlasanBatal, dendaBisaDibatalkan, keteranganDenda, pesertaAlpha } from '@/utils/denda-alpha';
import { hitungKeterlambatan, tentukanGracePeriod, tentukanNominalDenda } from '@/utils/keterlambatan';
import { getBatasTutupSesi, sesiSudahBerakhir } from '@/utils/sesi';
import { pilihSesiAbsen } from '@/utils/sesi-absen';
import { hitungStatusKehadiran } from '@/utils/status-kehadiran';
import { tujuanNotifikasi } from '@/utils/tujuan-notifikasi';
import {
  batasKeputusanIzin,
  jendelaBukaSesi,
  masihBolehPutuskanIzin,
  validasiWaktuSesi,
} from '@/utils/waktu-sesi';

jest.mock('expo-file-system', () => ({ File: jest.fn(), Paths: { document: '' } }));
jest.mock('../backend-vercel/lib/firebase-admin', () => ({ adminDb: jest.fn() }));
// eslint-disable-next-line import/first
import { perluDendaAlpha, perluDiarsipkan, perluDitutupOtomatis } from '../backend-vercel/api/cleanup-sessions';
// eslint-disable-next-line import/first
import { aksiPeserta, hariIniWib, placeholderCocok } from '../backend-vercel/lib/sinkron-murni';
// eslint-disable-next-line import/first
import { peranTur } from '@/utils/tur';

const jam = (tanggal: string, hhmm: string) => {
  const [y, m, d] = tanggal.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi);
};

function sesi(extra: Partial<Session> = {}): Session {
  return {
    id: 's1',
    praktikum: 'Basis Data',
    kelasLab: 'A1',
    labId: 'lab-b',
    tanggal: '2026-12-01',
    jamMulai: '08:00',
    jamSelesai: '10:00',
    asistenId: 'asprak1',
    pesertaIds: ['p1', 'p2'],
    status: 'belum_dibuka',
    ...extra,
  };
}

const hadir = (sessionId: string, userId: string): Attendance => ({
  id: `${sessionId}_${userId}`,
  sessionId,
  userId,
  waktuPresensi: '2026-12-01T01:00:00.000Z',
});

const izin = (status: LeaveRequest['status'], kategoriAi: LeaveRequest['kategoriAi'] = 'sakit'): LeaveRequest => ({
  id: 's1_p1',
  sessionId: 's1',
  userId: 'p1',
  alasan: 'Demam tinggi sejak pagi',
  kategoriAi,
  status,
  createdAt: '2026-11-30T00:00:00.000Z',
  diputuskanOleh: null,
  diputuskanAt: null,
});

describe('Jadwal sesi: validasiWaktuSesi', () => {
  const sekarang = jam('2026-11-30', '09:30');
  it('positif: sesi besok 08:00–10:00 diterima', () => {
    expect(validasiWaktuSesi({ tanggal: '2026-12-01', jamMulai: '08:00', jamSelesai: '10:00' }, sekarang)).toBeNull();
  });
  it('negatif: jam selesai tidak boleh sama/lebih awal dari jam mulai', () => {
    expect(validasiWaktuSesi({ tanggal: '2026-12-01', jamMulai: '10:00', jamSelesai: '10:00' }, sekarang)).toMatch(/lebih lambat/);
  });
  it('negatif: di luar jam operasional 07:00–21:00', () => {
    expect(validasiWaktuSesi({ tanggal: '2026-12-01', jamMulai: '06:30', jamSelesai: '08:00' }, sekarang)).toMatch(/operasional/);
    expect(validasiWaktuSesi({ tanggal: '2026-12-01', jamMulai: '20:00', jamSelesai: '21:30' }, sekarang)).toMatch(/operasional/);
  });
  it('negatif: tanggal kemarin atau jam yang sudah lewat hari ini', () => {
    expect(validasiWaktuSesi({ tanggal: '2026-11-29', jamMulai: '08:00', jamSelesai: '10:00' }, sekarang)).toMatch(/sudah lewat/);
    expect(validasiWaktuSesi({ tanggal: '2026-11-30', jamMulai: '09:00', jamSelesai: '11:00' }, sekarang)).toMatch(/Jam mulai sudah lewat/);
  });
  it('positif: sesi yang sedang berjalan boleh diubah jam selesainya tanpa mengganti jam mulai', () => {
    const semula = { tanggal: '2026-11-30', jamMulai: '08:00', jamSelesai: '10:00' };
    expect(validasiWaktuSesi({ ...semula, jamSelesai: '11:00' }, sekarang, semula)).toBeNull();
  });
});

describe('Buka & tutup sesi', () => {
  const s = { tanggal: '2026-12-01', jamMulai: '08:00', jamSelesai: '10:00' };
  it('negatif: 16 menit sebelum jam mulai belum boleh dibuka', () => {
    expect(jendelaBukaSesi(s, jam('2026-12-01', '07:44')).boleh).toBe(false);
  });
  it('positif: tepat 15 menit sebelum jam mulai boleh dibuka', () => {
    expect(jendelaBukaSesi(s, jam('2026-12-01', '07:45')).boleh).toBe(true);
  });
  it('negatif: tepat di jam selesai sudah tidak boleh dibuka', () => {
    expect(jendelaBukaSesi(s, jam('2026-12-01', '10:00')).boleh).toBe(false);
  });
  it('batas tutup otomatis = jam selesai + 15 menit', () => {
    expect(getBatasTutupSesi(s)).toEqual(jam('2026-12-01', '10:15'));
    expect(sesiSudahBerakhir(s, jam('2026-12-01', '10:14'))).toBe(false);
    expect(sesiSudahBerakhir(s, jam('2026-12-01', '10:15'))).toBe(true);
  });
});

describe('Batas keputusan izin H+3', () => {
  it('positif: masih boleh sampai 23:59:59 hari H+3', () => {
    expect(batasKeputusanIzin('2026-12-01')).toEqual(new Date(2026, 11, 4, 23, 59, 59));
    expect(masihBolehPutuskanIzin('2026-12-01', new Date(2026, 11, 4, 23, 59, 59))).toBe(true);
  });
  it('negatif: H+4 pukul 00:00 sudah tidak boleh', () => {
    expect(masihBolehPutuskanIzin('2026-12-01', new Date(2026, 11, 5, 0, 0, 0))).toBe(false);
  });
  it('positif: sesi yang datanya hilang tidak mengunci keputusan', () => {
    expect(masihBolehPutuskanIzin(undefined)).toBe(true);
  });
});

describe('Keterlambatan & nominal denda', () => {
  const s = { tanggal: '2026-12-01', jamMulai: '08:00' };
  it('positif: presensi tepat di menit ke-15 (grace 15) belum telat', () => {
    expect(hitungKeterlambatan({ waktuPresensi: jam('2026-12-01', '08:15'), session: s, gracePeriodMenit: 15 })).toMatchObject({ terlambat: false, menitTerlambat: 0 });
  });
  it('negatif: menit ke-16 telat 1 menit', () => {
    expect(hitungKeterlambatan({ waktuPresensi: jam('2026-12-01', '08:16'), session: s, gracePeriodMenit: 15 })).toMatchObject({ terlambat: true, menitTerlambat: 1 });
  });
  it('positif: datang sebelum jam mulai tidak pernah telat', () => {
    expect(hitungKeterlambatan({ waktuPresensi: jam('2026-12-01', '07:50'), session: s, gracePeriodMenit: 0 }).terlambat).toBe(false);
  });
  it('negatif: grace 0 berarti menit ke-1 langsung telat', () => {
    expect(hitungKeterlambatan({ waktuPresensi: jam('2026-12-01', '08:01'), session: s, gracePeriodMenit: 0 }).menitTerlambat).toBe(1);
  });
  it('negatif: tanggal sesi rusak tidak membuat denda', () => {
    expect(hitungKeterlambatan({ waktuPresensi: new Date(), session: { tanggal: 'rusak', jamMulai: '08:00' } }).terlambat).toBe(false);
  });
  it('urutan grace: lab → appConfig → 15 menit', () => {
    expect(tentukanGracePeriod({ gracePeriodMenit: 5 }, { gracePeriodDefault: 30 })).toBe(5);
    expect(tentukanGracePeriod(null, { gracePeriodDefault: 30 })).toBe(30);
    expect(tentukanGracePeriod(null, null)).toBe(15);
  });
  it('urutan nominal: lab → appConfig → Rp10.000; nominal 0 di lab diabaikan', () => {
    expect(tentukanNominalDenda({ dendaPerKelambatan: 5000 }, { dendaDefault: 20000 })).toBe(5000);
    expect(tentukanNominalDenda({ dendaPerKelambatan: 0 }, { dendaDefault: 20000 })).toBe(20000);
    expect(tentukanNominalDenda(null, null)).toBe(10000);
  });
});

describe('Status kehadiran (Rekap & Catatan)', () => {
  const ditutup = sesi({ status: 'ditutup' });
  it('positif: hadir mengalahkan izin', () => {
    expect(hitungStatusKehadiran(ditutup, 'p1', [hadir('s1', 'p1')], [izin('diterima')])).toBe('hadir');
  });
  it('positif: izin diterima kategori sakit → Sakit; kategori kosong → Izin', () => {
    expect(hitungStatusKehadiran(ditutup, 'p1', [], [izin('diterima', 'sakit')])).toBe('sakit');
    expect(hitungStatusKehadiran(ditutup, 'p1', [], [izin('diterima', null)])).toBe('izin');
  });
  it('negatif: izin menunggu/ditolak tidak menyelamatkan dari Alpha', () => {
    expect(hitungStatusKehadiran(ditutup, 'p1', [], [izin('menunggu')])).toBe('alpha');
    expect(hitungStatusKehadiran(ditutup, 'p1', [], [izin('ditolak')])).toBe('alpha');
  });
  it('positif: sesi yang tidak pernah dibuka tidak membuat Alpha', () => {
    expect(hitungStatusKehadiran(sesi({ status: 'belum_dibuka', tanggal: '2020-01-01' }), 'p1', [], [])).toBe('belum_hadir');
  });
  it('negatif: sesi dibuka yang lewat batas tutup dihitung Alpha walau belum ditutup', () => {
    expect(hitungStatusKehadiran(sesi({ status: 'dibuka', tanggal: '2020-01-01' }), 'p1', [], [])).toBe('alpha');
  });
  it('kategori lama Sprint 2 dinormalisasi ke izin', () => {
    expect(normalizeLeaveCategory('keluarga')).toBe('izin');
    expect(normalizeLeaveCategory('sakit')).toBe('sakit');
  });
});

describe('Tombol Absen (pilihSesiAbsen)', () => {
  const sekarang = jam('2026-12-01', '08:30');
  const buka = sesi({ status: 'dibuka' });
  it('positif: sesi dibuka, peserta, belum presensi → siap', () => {
    expect(pilihSesiAbsen([buka], [], 'p1', sekarang).status).toBe('siap');
  });
  it('negatif: bukan peserta → tidak ada', () => {
    expect(pilihSesiAbsen([buka], [], 'p9', sekarang).status).toBe('tidak_ada');
  });
  it('negatif: lewat jam selesai + 15 → tidak ada', () => {
    expect(pilihSesiAbsen([buka], [], 'p1', jam('2026-12-01', '10:16')).status).toBe('tidak_ada');
  });
  it('positif: sudah presensi → sudah_hadir', () => {
    expect(pilihSesiAbsen([buka], [hadir('s1', 'p1')], 'p1', sekarang).status).toBe('sudah_hadir');
  });
});

describe('Bentrok jadwal', () => {
  const ada = [sesi({ id: 'a', jamMulai: '08:00', jamSelesai: '10:00' })];
  it('positif: sesi bersambung (10:00) tidak bentrok', () => {
    expect(cariBentrokLab(ada, { labId: 'lab-b', tanggal: '2026-12-01', jamMulai: '10:00', jamSelesai: '12:00' })).toBeNull();
  });
  it('negatif: lab sama, jam tumpang tindih → bentrok', () => {
    expect(cariBentrokLab(ada, { labId: 'lab-b', tanggal: '2026-12-01', jamMulai: '09:30', jamSelesai: '11:00' })?.id).toBe('a');
  });
  it('positif: lab lain atau sesi itu sendiri (saat diubah) tidak bentrok', () => {
    expect(cariBentrokLab(ada, { labId: 'lab-c', tanggal: '2026-12-01', jamMulai: '09:00', jamSelesai: '10:00' })).toBeNull();
    expect(cariBentrokLab(ada, { labId: 'lab-b', tanggal: '2026-12-01', jamMulai: '09:00', jamSelesai: '10:00' }, 'a')).toBeNull();
  });
  it('negatif: asprak yang sama mengajar dua sesi bersamaan di lab berbeda', () => {
    expect(cariBentrokAsisten(ada, 'asprak1', { tanggal: '2026-12-01', jamMulai: '09:00', jamSelesai: '11:00' })?.id).toBe('a');
  });
});

describe('Denda alpha & pembatalan', () => {
  it('positif: hanya yang tidak hadir, tanpa izin diterima, dan belum didenda', () => {
    expect(
      pesertaAlpha({ pesertaIds: ['a', 'b', 'c', 'd', 'a'], hadirIds: new Set(['a']), izinDiterimaIds: new Set(['b']), sudahDidendaIds: new Set(['c']) }),
    ).toEqual(['d']);
  });
  it('negatif: denda lunas atau sudah batal tidak bisa dibatalkan lagi', () => {
    expect(dendaBisaDibatalkan('paid')).toBe(false);
    expect(dendaBisaDibatalkan('cancelled')).toBe(false);
    expect(dendaBisaDibatalkan('expired')).toBe(true);
  });
  it('negatif: alasan pembatalan kurang dari 5 huruf (spasi tidak dihitung)', () => {
    expect(cekAlasanBatal('  oke  ')).not.toBeNull();
    expect(cekAlasanBatal('Ban bocor')).toBeNull();
  });
  it('keterangan denda membedakan telat dan alpha', () => {
    expect(keteranganDenda({ jenis: 'alpha', jumlahMenitTerlambat: 0 })).toBe('Tidak hadir tanpa izin');
    expect(keteranganDenda({ jumlahMenitTerlambat: 12 })).toBe('Terlambat 12 menit');
  });
});

describe('Cron cleanup-sessions (WIB)', () => {
  const s = { status: 'ditutup', tanggal: '2026-12-01', jamSelesai: '10:00' };
  const ms = (iso: string) => Date.parse(iso);
  it('positif: diarsipkan setelah lewat 24 jam dari jam selesai', () => {
    expect(perluDiarsipkan(s, ms('2026-12-02T10:01:00+07:00'))).toBe(true);
  });
  it('negatif: belum 24 jam tidak diarsipkan', () => {
    expect(perluDiarsipkan(s, ms('2026-12-02T09:59:00+07:00'))).toBe(false);
  });
  it('negatif: sesi yang tidak pernah dibuka tidak didenda alpha', () => {
    expect(perluDendaAlpha({ ...s, status: 'belum_dibuka' }, ms('2026-12-02T10:00:00+07:00'))).toBe(false);
  });
  // CELAH-07 (diperbaiki 30 Nov 2026): denda alpha baru setelah jam selesai + 15 menit.
  it('negatif: sesi dibuka 5 menit setelah jam selesai belum didenda alpha', () => {
    expect(perluDendaAlpha({ ...s, status: 'dibuka' }, ms('2026-12-01T10:05:00+07:00'))).toBe(false);
  });
  it('positif: tepat jam selesai + 15 menit sudah didenda alpha', () => {
    expect(perluDendaAlpha({ ...s, status: 'dibuka' }, ms('2026-12-01T10:15:00+07:00'))).toBe(true);
  });
  // CELAH-06 (diperbaiki): cron menutup sesi yang lupa ditutup.
  it('cron menutup sesi dibuka yang lewat jam selesai + 15, tidak menyentuh yang lain', () => {
    expect(perluDitutupOtomatis({ ...s, status: 'dibuka' }, ms('2026-12-01T10:15:00+07:00'))).toBe(true);
    expect(perluDitutupOtomatis({ ...s, status: 'dibuka' }, ms('2026-12-01T10:14:00+07:00'))).toBe(false);
    expect(perluDitutupOtomatis({ ...s, status: 'belum_dibuka' }, ms('2026-12-02T10:00:00+07:00'))).toBe(false);
  });
});

describe('Notifikasi & peran', () => {
  it('positif: tagihan tanpa fineId jatuh ke daftar pembayaran, tipe asing ke Beranda', () => {
    expect(tujuanNotifikasi({ type: 'tagihan_baru', fineId: 'f1' })).toBe('/tagihan/f1');
    expect(tujuanNotifikasi({ type: 'tagihan_baru' })).toBe('/pembayaran');
    expect(tujuanNotifikasi({ type: 'aneh' })).toBe('/jadwal');
  });
  // CELAH-13 (diperbaiki 30 Nov 2026): SRS Sprint 4 Bab 2 poin 2 — sesi_dibuka membuka halaman presensi.
  it('positif: notifikasi sesi_dibuka langsung ke halaman presensi dengan kamera', () => {
    expect(tujuanNotifikasi({ type: 'sesi_dibuka', sessionId: 's1' })).toBe('/presensi/s1?kamera=1');
    expect(tujuanNotifikasi({ type: 'sesi_dibuka' })).toBe('/jadwal');
  });
  it('peran tur: asisten lama = asprak, tanpa peran = tidak ada tur', () => {
    expect(peranTur('asisten')).toBe('asprak');
    expect(peranTur('aslab')).toBe('aslab');
    expect(peranTur(undefined)).toBeNull();
  });
  it('kode kelas: teks lama dikenali, kelas di luar A1–F2 ditolak', () => {
    expect(kodeKelasDari('kelas a1')).toBe('A1');
    expect(kodeKelasDari('G1')).toBeNull();
  });
});

describe('Sinkron akun (endpoint /api/sinkron-akun)', () => {
  const akun = { uid: 'uidAsli', nim: '24060121', email: 'nissa@univ.ac.id' };
  it('positif: placeholder bulk dengan NIM & email sama disambung', () => {
    expect(placeholderCocok('asprak-24060121', { nim: '24060121', email: 'Nissa@Univ.ac.id' }, akun)).toBe(true);
  });
  it('negatif: NIM sama tetapi email beda tidak disambung (cegah mengaku-ngaku NIM)', () => {
    expect(placeholderCocok('asprak-24060121', { nim: '24060121', email: 'orang@lain.id' }, akun)).toBe(false);
  });
  it('negatif: akun asli lain (bukan ID bulk) dan akun sendiri tidak disentuh', () => {
    expect(placeholderCocok('uidLain', { nim: '24060121', email: 'nissa@univ.ac.id' }, akun)).toBe(false);
    expect(placeholderCocok('uidAsli', { nim: '24060121', email: 'nissa@univ.ac.id' }, akun)).toBe(false);
  });
  it('peserta: masuk ke sesi kelas baru, keluar dari sesi kelas lama, sesi lain tidak disentuh', () => {
    expect(aksiPeserta({ kelasLab: 'B1', pesertaIds: [] }, 'u', 'A1', 'B1')).toBe('tambah');
    expect(aksiPeserta({ kelasLab: 'A1', pesertaIds: ['u'] }, 'u', 'A1', 'B1')).toBe('keluarkan');
    expect(aksiPeserta({ kelasLab: 'C1', pesertaIds: ['u'] }, 'u', 'A1', 'B1')).toBeNull();
    expect(aksiPeserta({ kelasLab: 'Kelas b1', pesertaIds: ['u'] }, 'u', 'A1', 'B1')).toBeNull();
  });
  it('akun baru (belum pernah disinkron) hanya ditambahkan, tidak dikeluarkan dari mana pun', () => {
    expect(aksiPeserta({ kelasLab: 'B1', pesertaIds: [] }, 'u', null, 'B1')).toBe('tambah');
    expect(aksiPeserta({ kelasLab: 'A1', pesertaIds: ['u'] }, 'u', null, 'B1')).toBeNull();
  });
  it('hari ini dihitung dalam WIB', () => {
    expect(hariIniWib(Date.parse('2026-11-30T17:30:00Z'))).toBe('2026-12-01');
    expect(hariIniWib(Date.parse('2026-11-30T16:59:00Z'))).toBe('2026-11-30');
  });
});
