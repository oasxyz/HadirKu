import { Share } from 'react-native';

import { DAFTAR_KELAS } from '@/constants/kelas';
import type { BulkImportKind, BulkImportRow } from '@/types';

export type BulkDecision = 'pending' | 'accepted' | 'rejected' | 'edited';

export interface ParsedLabPayload {
  id: string;
  namaLab: string;
  deskripsi: string;
  latitude: number;
  longitude: number;
  radiusMeter: number;
  gracePeriodMenit: number;
  dendaNominal: number;
  subKelas: string[];
}

export interface ParsedPraktikanPayload {
  nama: string;
  nim: string;
  email: string;
  kelas: string;
}

// Asprak cukup identitas akun. Kelas yang diampu dan lab diatur aslab di Matkul & Kelas
// (classes.asprakIds & classes.labId), jadi kolom `kelas`/`labId` lama di CSV diabaikan.
export interface ParsedAsprakPayload {
  nama: string;
  nim: string;
  email: string;
}

export interface BulkPayloadMap {
  lab: ParsedLabPayload;
  praktikan: ParsedPraktikanPayload;
  asprak: ParsedAsprakPayload;
}

export interface BulkDraftRow<K extends BulkImportKind = BulkImportKind> {
  rowIndex: number;
  kind: K;
  payload: BulkPayloadMap[K];
  valid: boolean;
  errors: string[];
  decision: BulkDecision;
}

const VALID_KELAS_SET = new Set<string>(DAFTAR_KELAS);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NIM_REGEX = /^\d{6,20}$/;

export const TEMPLATE_FILENAME: Record<BulkImportKind, string> = {
  lab: 'template_lab.csv',
  praktikan: 'template_praktikan.csv',
  asprak: 'template_asprak.csv',
};

export const TEMPLATE_CSV: Record<BulkImportKind, string> = {
  lab: [
    'id,namaLab,deskripsi,latitude,longitude,radiusMeter,gracePeriodMenit,dendaNominal,subKelas',
    'lab-multimedia,Lab Multimedia,Gedung E FSM UNDIP Lantai 3,-7.0482375,110.4407656,60,15,10000,A1;A2',
    'lab-jaringan,Lab Jaringan Komputer,Gedung E FSM UNDIP Lantai 3,-7.0483100,110.4408200,50,15,15000,B1;B2',
  ].join('\n'),
  praktikan: [
    'nama,nim,email,kelas',
    'Raka Pratama,24060123120001,raka.pratama@students.undip.ac.id,B1',
    'Nadia Putri,24060123120002,nadia.putri@students.undip.ac.id,B2',
    'Dimas Saputra,24060123130003,dimas.saputra@students.undip.ac.id,C1',
  ].join('\n'),
  asprak: [
    'nama,nim,email',
    'Bagas Wijaya,24060121130011,bagas.wijaya@students.undip.ac.id',
    'Sinta Kusuma,24060121140012,sinta.kusuma@students.undip.ac.id',
  ].join('\n'),
};

/** Contoh data uji berisi campuran baris valid + 1 baris perlu diperbaiki (untuk demo QA #2). */
export const SAMPLE_DEMO_CSV: Record<BulkImportKind, string> = {
  lab: [
    'id,namaLab,deskripsi,latitude,longitude,radiusMeter,gracePeriodMenit,dendaNominal,subKelas',
    'lab-riset-ai,Lab Riset AI,Gedung E FSM UNDIP Lantai 3,-7.0482100,110.4407500,60,15,10000,A1;A2',
    'lab-embedded,Lab Sistem Tertanam,Gedung E FSM UNDIP Lantai 1,-7.0483500,110.4408900,55,20,15000,C1;C2',
    'lab-salah-radius,Lab Uji Invalid,Gedung AP Lantai 2,-7.0490375,110.4414843,500,15,10000,D1',
  ].join('\n'),
  praktikan: [
    'nama,nim,email,kelas',
    'Farhan Akbar,24060124120211,farhan.akbar@students.undip.ac.id,B1',
    'Alya Rahmawati,24060124120212,alya.rahmawati@students.undip.ac.id,B2',
    'Gilang Permana,24060124130213,gilang.permana@students.undip.ac.id,C1',
    'Baris Perlu Edit,123,email-belum-lengkap,Z9',
  ].join('\n'),
  asprak: [
    'nama,nim,email',
    'Rizal Hidayat,24060122130041,rizal.hidayat@students.undip.ac.id',
    'Intan Permata,24060122140042,intan.permata@students.undip.ac.id',
    'Asprak Perlu Edit,24060122140043,email-belum-lengkap',
  ].join('\n'),
};

export function slugifyLabId(teks: string): string {
  return teks
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function detectDelimiter(headerLine: string): ',' | ';' {
  let inQuotes = false;
  let commaCount = 0;
  let semiCount = 0;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commaCount += 1;
      else if (ch === ';') semiCount += 1;
    }
  }
  return semiCount > commaCount ? ';' : ',';
}

/**
 * Parser CSV murni sesuai RFC-4180 (mendukung kutip ganda, escape "", baris baru di dalam kutip,
 * serta deteksi otomatis pemisah `,` atau `;` dari Excel).
 */
export function parseCsvMatrix(rawText: string): string[][] {
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!cleaned.trim()) return [];

  const firstNewline = cleaned.indexOf('\n');
  const firstLine = firstNewline >= 0 ? cleaned.slice(0, firstNewline) : cleaned;
  const delimiter = detectDelimiter(firstLine);

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];

    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
}

function normalizeHeaderKey(header: string): string {
  return header.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

export function parseCsvRecords(rawText: string): Record<string, string>[] {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length < 2) return [];

  const headers = matrix[0].map(normalizeHeaderKey);
  return matrix.slice(1).map((cells) => {
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) rec[h] = cells[idx] ?? '';
    });
    return rec;
  });
}

function parseSubKelasCell(raw: string | string[] | undefined): { valid: string[]; invalid: string[] } {
  const tokens = Array.isArray(raw)
    ? raw
    : typeof raw === 'string' && raw.trim()
      ? raw.split(/[;|,\s]+/)
      : [];
  const valid = new Set<string>();
  const invalid: string[] = [];

  for (const token of tokens) {
    const upper = token.trim().toUpperCase();
    if (!upper) continue;
    if (VALID_KELAS_SET.has(upper)) {
      valid.add(upper);
    } else {
      invalid.push(upper);
    }
  }
  return { valid: Array.from(valid).sort(), invalid };
}

export function validateLabPayload(input: {
  id?: string;
  namaLab?: string;
  deskripsi?: string;
  latitude?: number | string;
  longitude?: number | string;
  radiusMeter?: number | string;
  gracePeriodMenit?: number | string;
  dendaNominal?: number | string;
  subKelas?: string | string[];
}): { payload: ParsedLabPayload; errors: string[] } {
  const errors: string[] = [];
  const namaLab = String(input.namaLab ?? '').trim();
  if (namaLab.length < 3) {
    errors.push('Nama lab minimal 3 karakter');
  }

  const rawId = String(input.id ?? '').trim();
  const id = slugifyLabId(rawId || namaLab);
  if (!id) {
    errors.push('ID lab tidak dapat dibentuk');
  }

  const latStr = String(input.latitude ?? '').trim();
  const lngStr = String(input.longitude ?? '').trim();
  const latitude = latStr === '' ? Number.NaN : Number(latStr);
  const longitude = lngStr === '' ? Number.NaN : Number(lngStr);

  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    errors.push('Latitude harus di rentang -90 s.d. 90');
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    errors.push('Longitude harus di rentang -180 s.d. 180');
  }

  const radRaw = String(input.radiusMeter ?? '').trim();
  const radiusMeter = radRaw === '' ? 60 : Number(radRaw);
  if (!Number.isFinite(radiusMeter) || radiusMeter < 20 || radiusMeter > 200) {
    errors.push('Radius harus 20–200 meter');
  }

  const graceRaw = String(input.gracePeriodMenit ?? '').trim();
  const gracePeriodMenit = graceRaw === '' ? 15 : Number(graceRaw);
  if (!Number.isFinite(gracePeriodMenit) || gracePeriodMenit < 0 || gracePeriodMenit > 180) {
    errors.push('Grace period harus 0–180 menit');
  }

  const dendaRaw = String(input.dendaNominal ?? '').trim();
  const dendaNominal = dendaRaw === '' ? 10000 : Number(dendaRaw);
  if (!Number.isFinite(dendaNominal) || dendaNominal < 0) {
    errors.push('Nominal denda tidak valid');
  }

  const subRes = parseSubKelasCell(input.subKelas);
  if (subRes.invalid.length > 0) {
    errors.push(`Sub-kelas tidak valid: ${subRes.invalid.join(', ')}`);
  }

  return {
    payload: {
      id,
      namaLab,
      deskripsi: String(input.deskripsi ?? '').trim(),
      latitude: Number.isFinite(latitude) ? latitude : 0,
      longitude: Number.isFinite(longitude) ? longitude : 0,
      radiusMeter: Number.isFinite(radiusMeter) ? Math.round(radiusMeter) : 60,
      gracePeriodMenit: Number.isFinite(gracePeriodMenit) ? Math.round(gracePeriodMenit) : 15,
      dendaNominal: Number.isFinite(dendaNominal) ? Math.round(dendaNominal) : 10000,
      subKelas: subRes.valid,
    },
    errors,
  };
}

export function validatePraktikanPayload(input: {
  nama?: string;
  nim?: string;
  email?: string;
  kelas?: string;
}): { payload: ParsedPraktikanPayload; errors: string[] } {
  const base = validateAsprakPayload(input);
  const errors = [...base.errors];
  const kelas = String(input.kelas ?? '').trim().toUpperCase().replace(/^KELAS\s+/, '');
  if (!VALID_KELAS_SET.has(kelas)) errors.push('Kelas wajib A1–F2');

  return {
    payload: { ...base.payload, kelas },
    errors,
  };
}

/** Identitas akun (nama, NIM, email). Untuk asprak hanya ini yang dibaca; kolom lain diabaikan. */
export function validateAsprakPayload(input: {
  nama?: string;
  nim?: string;
  email?: string;
}): { payload: ParsedAsprakPayload; errors: string[] } {
  const errors: string[] = [];
  const nama = String(input.nama ?? '').trim();
  const nim = String(input.nim ?? '').trim();
  const email = String(input.email ?? '').trim().toLowerCase();

  if (nama.length < 2) errors.push('Nama minimal 2 karakter');
  if (!NIM_REGEX.test(nim)) errors.push('NIM wajib 6–20 digit angka');
  if (!EMAIL_REGEX.test(email)) errors.push('Format email tidak valid');

  return { payload: { nama, nim, email }, errors };
}

/**
 * Validasi ulang daftar draft baris (termasuk deteksi duplikat ID/NIM/email antar baris aktif).
 * `options.knownLabIds` dulu dipakai memeriksa labId asprak; kini diabaikan dan hanya
 * dipertahankan supaya pemanggil lama tetap cocok.
 */
export function revalidateDraftRows<K extends BulkImportKind>(
  kind: K,
  rows: BulkDraftRow<K>[],
  options?: { knownLabIds?: string[] },
): BulkDraftRow<K>[] {
  // Hitung frekuensi kunci unik pada baris yang tidak ditolak
  const idCounts = new Map<string, number>();
  const nimCounts = new Map<string, number>();
  const emailCounts = new Map<string, number>();

  const baseValidated = rows.map((row) => {
    if (kind === 'lab') {
      const p = row.payload as ParsedLabPayload;
      const res = validateLabPayload(p);
      if (row.decision !== 'rejected' && res.payload.id) {
        idCounts.set(res.payload.id, (idCounts.get(res.payload.id) ?? 0) + 1);
      }
      return { row, payload: res.payload as BulkPayloadMap[K], errors: res.errors };
    }

    if (kind === 'praktikan') {
      const p = row.payload as ParsedPraktikanPayload;
      const res = validatePraktikanPayload(p);
      if (row.decision !== 'rejected') {
        if (res.payload.nim) nimCounts.set(res.payload.nim, (nimCounts.get(res.payload.nim) ?? 0) + 1);
        if (res.payload.email) emailCounts.set(res.payload.email, (emailCounts.get(res.payload.email) ?? 0) + 1);
      }
      return { row, payload: res.payload as BulkPayloadMap[K], errors: res.errors };
    }

    const p = row.payload as ParsedAsprakPayload;
    const res = validateAsprakPayload(p);
    if (row.decision !== 'rejected') {
      if (res.payload.nim) nimCounts.set(res.payload.nim, (nimCounts.get(res.payload.nim) ?? 0) + 1);
      if (res.payload.email) emailCounts.set(res.payload.email, (emailCounts.get(res.payload.email) ?? 0) + 1);
    }
    return { row, payload: res.payload as BulkPayloadMap[K], errors: res.errors };
  });

  return baseValidated.map(({ row, payload, errors }) => {
    const finalErrors = [...errors];

    if (row.decision !== 'rejected') {
      if (kind === 'lab') {
        const id = (payload as ParsedLabPayload).id;
        if (id && (idCounts.get(id) ?? 0) > 1) {
          finalErrors.push(`Duplikat ID lab "${id}" di CSV`);
        }
      } else {
        const p = payload as ParsedPraktikanPayload;
        if (p.nim && (nimCounts.get(p.nim) ?? 0) > 1) {
          finalErrors.push(`Duplikat NIM "${p.nim}" di CSV`);
        }
        if (p.email && (emailCounts.get(p.email) ?? 0) > 1) {
          finalErrors.push(`Duplikat email "${p.email}" di CSV`);
        }
      }
    }

    const valid = finalErrors.length === 0;
    let decision = row.decision;
    if (!valid && (decision === 'accepted' || decision === 'edited')) {
      decision = 'pending';
    }

    return {
      rowIndex: row.rowIndex,
      kind,
      payload,
      valid,
      errors: finalErrors,
      decision,
    };
  });
}

/**
 * Mengubah teks CSV mentah menjadi daftar `BulkDraftRow` tervalidasi siap review.
 */
export function parseBulkCsv<K extends BulkImportKind>(
  kind: K,
  rawCsv: string,
  options?: { knownLabIds?: string[] },
): BulkDraftRow<K>[] {
  const records = parseCsvRecords(rawCsv);
  if (records.length === 0) return [];

  const initialRows: BulkDraftRow<K>[] = records.map((rec, index) => {
    if (kind === 'lab') {
      const res = validateLabPayload({
        id: rec.id,
        namaLab: rec.namalab ?? rec.nama,
        deskripsi: rec.deskripsi ?? '',
        latitude: rec.latitude ?? rec.lat,
        longitude: rec.longitude ?? rec.lng ?? rec.lon,
        radiusMeter: rec.radiusmeter ?? rec.radius,
        gracePeriodMenit: rec.graceperiodmenit ?? rec.graceperiod ?? rec.toleransi,
        dendaNominal: rec.dendanominal ?? rec.dendaperkelambatan ?? rec.denda,
        subKelas: rec.subkelas ?? rec.kelas,
      });
      return {
        rowIndex: index,
        kind,
        payload: res.payload as BulkPayloadMap[K],
        valid: res.errors.length === 0,
        errors: res.errors,
        decision: res.errors.length === 0 ? 'accepted' : 'pending',
      };
    }

    if (kind === 'praktikan') {
      const res = validatePraktikanPayload({
        nama: rec.nama ?? rec.namalengkap,
        nim: rec.nim,
        email: rec.email,
        kelas: rec.kelas ?? rec.kelaspraktikum,
      });
      return {
        rowIndex: index,
        kind,
        payload: res.payload as BulkPayloadMap[K],
        valid: res.errors.length === 0,
        errors: res.errors,
        decision: res.errors.length === 0 ? 'accepted' : 'pending',
      };
    }

    const res = validateAsprakPayload({
      nama: rec.nama ?? rec.namalengkap,
      nim: rec.nim,
      email: rec.email,
    });
    return {
      rowIndex: index,
      kind,
      payload: res.payload as BulkPayloadMap[K],
      valid: res.errors.length === 0,
      errors: res.errors,
      decision: res.errors.length === 0 ? 'accepted' : 'pending',
    };
  });

  return revalidateDraftRows(kind, initialRows, options);
}

/** Konversi daftar `BulkDraftRow` menjadi ringkasan audit `BulkImportRow[]` untuk koleksi `bulkImports`. */
export function toAuditRows<K extends BulkImportKind>(rows: BulkDraftRow<K>[]): BulkImportRow[] {
  return rows.map((row) => ({
    rowIndex: row.rowIndex,
    status:
      row.decision === 'edited'
        ? 'edited'
        : row.decision === 'accepted' && row.valid
          ? 'accepted'
          : 'rejected',
    payload: { ...(row.payload as unknown as Record<string, unknown>) },
    ...(row.errors.length > 0 ? { message: row.errors.join('; ') } : {}),
  }));
}

export interface SesiRingkasDistribusi {
  id: string;
  kelasLab: string;
  tanggal: string;
  status: 'belum_dibuka' | 'dibuka' | 'ditutup';
  pesertaIds: string[];
  diarsipkan?: boolean;
  /** "HH:mm"; dipakai untuk melewati sesi hari ini yang jamnya sudah selesai. */
  jamSelesai?: string;
}

/** Jam lokal "HH:mm" saat ini, sebanding dengan `jamSelesai` sesi. */
export function jamSekarangHm(date: Date = new Date()): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export interface PerubahanPesertaSesi {
  sessionId: string;
  aksi: 'tambah' | 'hapus';
  pesertaIdsBaru: string[];
}

/**
 * Fungsi murni SRS4-01 Bab 5.1:
 * Menghitung daftar sesi masa depan (`status === 'belum_dibuka'`, `tanggal >= hariIni`, tidak diarsipkan)
 * yang perlu dihapus/ditambahkan `userId` ketika Aslab memindahkan praktikan dari `kelasLama` ke `kelasBaru`.
 * Sesi yang sedang berlangsung (`dibuka`), sudah `ditutup`, atau lewat tanggal TIDAK disentuh.
 * Bila `jamSekarang` diberikan, sesi hari ini yang `jamSelesai`-nya sudah lewat juga dilewati
 * (riwayat sesi itu tetap milik kelas lama).
 */
export function hitungPerubahanSesiPindahKelas(params: {
  sessions: SesiRingkasDistribusi[];
  userId: string;
  kelasLama?: string | null;
  kelasBaru: string;
  hariIniYmd: string;
  jamSekarang?: string;
}): PerubahanPesertaSesi[] {
  const asal = (params.kelasLama ?? '').trim().toUpperCase();
  const tujuan = params.kelasBaru.trim().toUpperCase();
  if (!tujuan || asal === tujuan) return [];

  const hasil: PerubahanPesertaSesi[] = [];

  for (const sesi of params.sessions) {
    if (sesi.diarsipkan === true) continue;
    if (sesi.status !== 'belum_dibuka') continue;
    if (!sesi.tanggal || sesi.tanggal < params.hariIniYmd) continue;
    if (
      params.jamSekarang &&
      sesi.tanggal === params.hariIniYmd &&
      sesi.jamSelesai &&
      sesi.jamSelesai <= params.jamSekarang
    )
      continue;

    const kelasSesi = sesi.kelasLab.trim().toUpperCase();
    const ada = sesi.pesertaIds.includes(params.userId);

    if (asal && kelasSesi === asal && ada) {
      hasil.push({
        sessionId: sesi.id,
        aksi: 'hapus',
        pesertaIdsBaru: sesi.pesertaIds.filter((id) => id !== params.userId),
      });
    } else if (kelasSesi === tujuan && !ada) {
      hasil.push({
        sessionId: sesi.id,
        aksi: 'tambah',
        pesertaIdsBaru: [...sesi.pesertaIds, params.userId],
      });
    }
  }

  return hasil;
}

/**
 * Fungsi murni: praktikan yang dinaikkan menjadi asprak lewat bulk import dikeluarkan dari
 * `pesertaIds` semua sesi mendatang (aturan "mendatang" sama dengan pindah kelas). Tanpa ini
 * mereka tetap dihitung peserta dan kena denda alpha saat sesi kelas lamanya ditutup.
 */
export function hitungSesiLepasPeserta(params: {
  sessions: SesiRingkasDistribusi[];
  userIds: string[];
  hariIniYmd: string;
  jamSekarang?: string;
}): PerubahanPesertaSesi[] {
  const lepas = new Set(params.userIds);
  if (lepas.size === 0) return [];

  const hasil: PerubahanPesertaSesi[] = [];
  for (const sesi of params.sessions) {
    if (sesi.diarsipkan === true) continue;
    if (sesi.status !== 'belum_dibuka') continue;
    if (!sesi.tanggal || sesi.tanggal < params.hariIniYmd) continue;
    if (
      params.jamSekarang &&
      sesi.tanggal === params.hariIniYmd &&
      sesi.jamSelesai &&
      sesi.jamSelesai <= params.jamSekarang
    )
      continue;

    const sisa = sesi.pesertaIds.filter((id) => !lepas.has(id));
    if (sisa.length !== sesi.pesertaIds.length) {
      hasil.push({ sessionId: sesi.id, aksi: 'hapus', pesertaIdsBaru: sisa });
    }
  }
  return hasil;
}

/** Membuka file picker perangkat (Expo FileSystem SDK 57) untuk memilih & membaca berkas CSV. */
export async function pilihDanBacaCsv(): Promise<{ fileName: string; content: string } | null> {
  const { File } = await import('expo-file-system');
  const picked = await File.pickFileAsync({
    mimeTypes: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'],
  });
  if (picked.canceled) {
    return null;
  }
  const content = await picked.result.text();
  return {
    fileName: picked.result.name || 'data.csv',
    content,
  };
}

/** Menyimpan template CSV ke folder pilihan pengguna (SAF Android) atau membagikan via Share sheet. */
export async function simpanAtauBagikanTemplate(
  kind: BulkImportKind,
): Promise<{ metode: 'folder' | 'share'; fileName: string }> {
  const fileName = TEMPLATE_FILENAME[kind];
  const content = TEMPLATE_CSV[kind];

  try {
    const { Directory } = await import('expo-file-system');
    const dir = await Directory.pickDirectoryAsync();
    const target = dir.createFile(fileName, 'text/csv');
    target.write(content);
    return { metode: 'folder', fileName };
  } catch {
    // Jika pengguna membatalkan pilih folder atau perangkat tidak mendukung SAF, fallback ke Share sheet.
    await Share.share({
      title: fileName,
      message: content,
    });
    return { metode: 'share', fileName };
  }
}
