// Denda alpha dan pembatalan denda oleh asprak (keputusan PM 30 Nov 2026).
import {
  cekAlasanBatal,
  dendaBisaDibatalkan,
  keteranganDenda,
  pesertaAlpha,
  sesiBolehDendaAlpha,
} from '@/utils/denda-alpha';

// Endpoint Vercel mengimpor Admin SDK; cukup uji fungsi murninya.
jest.mock('../backend-vercel/lib/firebase-admin', () => ({ adminDb: jest.fn() }));
// eslint-disable-next-line import/first
import { perluDendaAlpha } from '../backend-vercel/api/cleanup-sessions';

describe('pesertaAlpha', () => {
  it('yang tidak hadir dan tidak punya izin diterima kena denda alpha', () => {
    expect(
      pesertaAlpha({
        pesertaIds: ['a', 'b', 'c', 'd', 'e'],
        hadirIds: new Set(['a']),
        izinDiterimaIds: new Set(['b']),
        sudahDidendaIds: new Set(['c']),
      }),
    ).toEqual(['d', 'e']);
  });

  it('peserta ganda hanya dihitung sekali', () => {
    expect(
      pesertaAlpha({ pesertaIds: ['a', 'a'], hadirIds: new Set(), izinDiterimaIds: new Set(), sudahDidendaIds: new Set() }),
    ).toEqual(['a']);
  });
});

describe('sesiBolehDendaAlpha', () => {
  it('hanya sesi yang pernah dibuka lalu ditutup', () => {
    expect(sesiBolehDendaAlpha('ditutup', true)).toBe(true);
    expect(sesiBolehDendaAlpha('ditutup', false)).toBe(false);
    expect(sesiBolehDendaAlpha('dibuka', true)).toBe(false);
  });
});

describe('pembatalan denda', () => {
  it('bisa dibatalkan selama belum lunas, kecuali sedang dibayar (processing)', () => {
    expect(dendaBisaDibatalkan('pending')).toBe(true);
    expect(dendaBisaDibatalkan('processing')).toBe(false);
    expect(dendaBisaDibatalkan('expired')).toBe(true);
    expect(dendaBisaDibatalkan('paid')).toBe(false);
    expect(dendaBisaDibatalkan('cancelled')).toBe(false);
  });

  it('alasan wajib diisi', () => {
    expect(cekAlasanBatal('  ')).not.toBeNull();
    expect(cekAlasanBatal('Asprak telat membuka sesi')).toBeNull();
  });

  it('keterangan membedakan telat dan alpha', () => {
    expect(keteranganDenda({ jumlahMenitTerlambat: 12 })).toBe('Terlambat 12 menit');
    expect(keteranganDenda({ jenis: 'alpha', jumlahMenitTerlambat: 0 })).toBe('Tidak hadir tanpa izin');
  });
});

describe('perluDendaAlpha (cron cadangan)', () => {
  const sekarang = Date.parse('2026-11-30T12:00:00+07:00');
  it('sesi yang pernah dibuka dan sudah lewat jam selesai', () => {
    expect(perluDendaAlpha({ status: 'ditutup', tanggal: '2026-11-30', jamSelesai: '10:00' }, sekarang)).toBe(true);
    expect(perluDendaAlpha({ status: 'dibuka', tanggal: '2026-11-30', jamSelesai: '10:00' }, sekarang)).toBe(true);
  });
  it('sesi yang tidak pernah dibuka, belum selesai, atau sudah diarsipkan dilewati', () => {
    expect(perluDendaAlpha({ status: 'belum_dibuka', tanggal: '2026-11-30', jamSelesai: '10:00' }, sekarang)).toBe(false);
    expect(perluDendaAlpha({ status: 'ditutup', tanggal: '2026-11-30', jamSelesai: '13:00' }, sekarang)).toBe(false);
    expect(perluDendaAlpha({ status: 'ditutup', tanggal: '2026-11-29', jamSelesai: '10:00', diarsipkan: true }, sekarang)).toBe(false);
  });
});
