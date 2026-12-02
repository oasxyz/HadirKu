// Uji pengingat sesi lokal praktikan: sesi mana yang dapat pengingat, waktunya, dan selisih jadwal.
import type { Session } from '@/types';
import { tujuanNotifikasi } from '@/utils/tujuan-notifikasi';
import {
  AWALAN_PENGINGAT,
  daftarPengingat,
  MAKS_PENGINGAT,
  selisihPengingat,
} from '@/utils/pengingat-sesi';

let urutan = 0;
function sesi(data: Partial<Session>): Session {
  urutan += 1;
  return {
    id: `sesi-${urutan}`,
    praktikum: 'Basis Data',
    kelasLab: 'B1',
    tanggal: '2026-12-07',
    jamMulai: '07:30',
    jamSelesai: '09:30',
    asistenId: 'asprak-1',
    pesertaIds: ['praktikan-1'],
    status: 'belum_dibuka',
    ...data,
  };
}

const sekarang = new Date(2026, 11, 7, 6, 0); // 7 Des 2026 06:00

describe('daftarPengingat', () => {
  it('menjadwalkan 15 menit sebelum jam mulai', () => {
    const [p] = daftarPengingat([sesi({})], 'praktikan-1', sekarang);
    expect(p.waktu).toEqual(new Date(2026, 11, 7, 7, 15));
    expect(p.id.startsWith(AWALAN_PENGINGAT)).toBe(true);
    expect(p.isi).toContain('07:30');
  });

  it('melewati sesi yang bukan miliknya, sudah dibuka/ditutup, atau diarsipkan', () => {
    const daftar = daftarPengingat(
      [
        sesi({ pesertaIds: ['praktikan-2'] }),
        sesi({ status: 'dibuka' }),
        sesi({ status: 'ditutup' }),
        sesi({ diarsipkan: true }),
      ],
      'praktikan-1',
      sekarang,
    );
    expect(daftar).toEqual([]);
  });

  it('melewati sesi yang waktu pengingatnya sudah lewat', () => {
    const terlambat = new Date(2026, 11, 7, 7, 20);
    expect(daftarPengingat([sesi({})], 'praktikan-1', terlambat)).toEqual([]);
  });

  it('urut dari yang terdekat dan dibatasi jumlahnya', () => {
    const banyak = Array.from({ length: MAKS_PENGINGAT + 5 }, (_, i) =>
      sesi({ tanggal: `2027-01-${String((i % 28) + 1).padStart(2, '0')}`, jamMulai: `${String(8 + Math.floor(i / 28)).padStart(2, '0')}:00` }),
    );
    const daftar = daftarPengingat(banyak, 'praktikan-1', sekarang);
    expect(daftar).toHaveLength(MAKS_PENGINGAT);
    for (let i = 1; i < daftar.length; i++) {
      expect(daftar[i].waktu.getTime()).toBeGreaterThanOrEqual(daftar[i - 1].waktu.getTime());
    }
  });

  it('jadwal yang berubah menghasilkan id baru', () => {
    const a = daftarPengingat([sesi({ id: 'x', jamMulai: '07:30' })], 'praktikan-1', sekarang)[0];
    const b = daftarPengingat([sesi({ id: 'x', jamMulai: '10:00' })], 'praktikan-1', sekarang)[0];
    expect(a.id).not.toBe(b.id);
  });
});

describe('selisihPengingat', () => {
  it('membatalkan yang tidak berlaku, menjadwalkan yang baru, membiarkan yang sama', () => {
    const rencana = daftarPengingat(
      [sesi({ id: 'tetap' }), sesi({ id: 'baru', jamMulai: '10:00' })],
      'praktikan-1',
      sekarang,
    );
    const idTetap = rencana.find((p) => p.sessionId === 'tetap')!.id;
    const hasil = selisihPengingat([idTetap, `${AWALAN_PENGINGAT}lama-1`, 'notifikasi-lain'], rencana);
    expect(hasil.batalkan).toEqual([`${AWALAN_PENGINGAT}lama-1`]);
    expect(hasil.jadwalkan.map((p) => p.sessionId)).toEqual(['baru']);
  });
});

describe('tujuan pengingat', () => {
  it('membuka detail sesi', () => {
    expect(tujuanNotifikasi({ type: 'pengingat_sesi', sessionId: 's1' })).toBe('/jadwal/s1');
  });
});
