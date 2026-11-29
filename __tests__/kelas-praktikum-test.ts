// Matkul & Kelas: pengelompokan, kelas yang diampu, sesi milik pengampu, opsi form, bentrok kelas.
import type { Kelas, Session } from '@/types';
import {
  cariBentrokKelas,
  kelasDiampu,
  kelompokkanMatkul,
  labUntukKelas,
  opsiFormSesi,
  sesiMilik,
  urutKelas,
} from '@/utils/kelas-praktikum';

const k = (id: string, praktikum: string, kelasLab: string, asprakIds: string[], labId = 'lab-b'): Kelas => ({
  id,
  praktikum,
  kelasLab,
  labId,
  asprakIds,
});

const KELAS = [
  k('bd-d1', 'Basis Data', 'D1', ['dewi', 'siti']),
  k('bd-a1', 'Basis Data', 'A1', ['rizky']),
  k('bd-d2', 'Basis Data', 'D2', [], 'lab-d'),
  k('so-c1', 'Sistem Operasi', 'C1', ['bagas'], 'lab-c'),
  k('so-d1', 'Sistem Operasi', 'D1', ['siti'], 'lab-d'),
];

function sesi(id: string, over: Partial<Session>): Session {
  return {
    id,
    praktikum: 'Basis Data',
    kelasLab: 'D1',
    tanggal: '2026-11-30',
    jamMulai: '08:00',
    jamSelesai: '10:00',
    asistenId: 'dewi',
    pesertaIds: [],
    status: 'belum_dibuka',
    ...over,
  };
}

describe('urutKelas dan kelompokkanMatkul', () => {
  it('kode kelas urut A1, A2, B1, …', () => {
    expect(['D1', 'A2', 'B1', 'A1'].sort(urutKelas)).toEqual(['A1', 'A2', 'B1', 'D1']);
  });

  it('kelas dikelompokkan per matkul, menghitung kelas tanpa asprak dan asprak unik', () => {
    const [bd, so] = kelompokkanMatkul(KELAS);
    expect(bd.nama).toBe('Basis Data');
    expect(bd.kelas.map((x) => x.kelasLab)).toEqual(['A1', 'D1', 'D2']);
    expect(bd.tanpaAsprak).toBe(1);
    expect(bd.asprakIds.sort()).toEqual(['dewi', 'rizky', 'siti']);
    expect(so.tanpaAsprak).toBe(0);
  });
});

describe('sinkron antar asprak pengampu', () => {
  it('kelasDiampu: kelas yang memuat uid di asprakIds', () => {
    expect(kelasDiampu(KELAS, 'siti').map((x) => x.id)).toEqual(['bd-d1', 'so-d1']);
  });

  it('sesiMilik: sesi buatan sendiri atau sesi kelas yang diampu', () => {
    const kelasSiti = new Set(kelasDiampu(KELAS, 'siti').map((x) => x.id));
    expect(sesiMilik(sesi('a', { asistenId: 'dewi', kelasId: 'bd-d1' }), 'siti', kelasSiti)).toBe(true);
    expect(sesiMilik(sesi('b', { asistenId: 'siti' }), 'siti', kelasSiti)).toBe(true);
    expect(sesiMilik(sesi('c', { asistenId: 'rizky', kelasId: 'bd-a1' }), 'siti', kelasSiti)).toBe(false);
    // Pengampu dicabut → tidak lagi melihat sesi kelas itu (kecuali buatannya sendiri).
    expect(sesiMilik(sesi('d', { asistenId: 'dewi', kelasId: 'bd-d1' }), 'siti', new Set())).toBe(false);
  });
});

describe('opsiFormSesi', () => {
  it('belum ada kelas sama sekali → aslab tidak dibatasi, asprak tetap kosong', () => {
    const aslab = opsiFormSesi([], 'aslab', true);
    expect(aslab.praktikum).toBeNull();
    expect(aslab.kelasPer('Basis Data')).toBeNull();
    const asprak = opsiFormSesi([], 'siti', false);
    expect(asprak.praktikum).toEqual([]);
    expect(asprak.kelasPer('Basis Data')).toEqual([]);
  });

  it('asprak hanya matkul dan kelas yang dia ampu', () => {
    const opsi = opsiFormSesi(KELAS, 'siti', false);
    expect(opsi.praktikum).toEqual(['Basis Data', 'Sistem Operasi']);
    expect(opsi.kelasPer('Basis Data')).toEqual(['D1']);
    expect(opsi.kelasDari('Sistem Operasi', 'D1')?.labId).toBe('lab-d');
  });

  it('asprak tanpa kelas → daftar kosong (form menolak)', () => {
    expect(opsiFormSesi(KELAS, 'orang-baru', false).praktikum).toEqual([]);
  });

  it('aslab melihat semua kelas', () => {
    const opsi = opsiFormSesi(KELAS, 'aslab', true);
    expect(opsi.kelasPer('Basis Data')).toEqual(['A1', 'D1', 'D2']);
  });
});

describe('labUntukKelas', () => {
  const labs = [
    { id: 'lab-b', subKelas: ['B1', 'D1'] },
    { id: 'lab-c', subKelas: ['C1'] },
    { id: 'dekanat', subKelas: [] },
  ];

  it('hanya lab yang sub-kelasnya memuat kelas itu, lab tanpa sub-kelas menerima semua', () => {
    expect(labUntukKelas(labs, 'D1').map((l) => l.id)).toEqual(['lab-b', 'dekanat']);
    expect(labUntukKelas(labs, 'F2').map((l) => l.id)).toEqual(['dekanat']);
  });
});

describe('cariBentrokKelas', () => {
  const ada = [sesi('x', { kelasId: 'bd-d1', asistenNama: 'Dewi' })];

  it('kelas sama, jam tumpang tindih → bentrok, siapa pun pembuatnya', () => {
    expect(cariBentrokKelas(ada, { kelasId: 'bd-d1', tanggal: '2026-11-30', jamMulai: '09:00', jamSelesai: '11:00' })?.id).toBe('x');
  });

  it('jam bersambung, kelas lain, atau sesi yang sedang diubah → tidak bentrok', () => {
    expect(cariBentrokKelas(ada, { kelasId: 'bd-d1', tanggal: '2026-11-30', jamMulai: '10:00', jamSelesai: '12:00' })).toBeNull();
    expect(cariBentrokKelas(ada, { kelasId: 'so-d1', tanggal: '2026-11-30', jamMulai: '08:00', jamSelesai: '10:00' })).toBeNull();
    expect(cariBentrokKelas(ada, { kelasId: 'bd-d1', tanggal: '2026-11-30', jamMulai: '08:00', jamSelesai: '10:00' }, 'x')).toBeNull();
  });
});
