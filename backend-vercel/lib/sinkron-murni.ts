// Fungsi murni untuk api/sinkron-akun.ts (tanpa Admin SDK supaya bisa diuji Jest di root).

export function hariIniWib(sekarangMs: number): string {
  return new Date(sekarangMs + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function teks(nilai: unknown): string | null {
  return typeof nilai === "string" && nilai.trim() ? nilai.trim() : null;
}

export function daftarTeks(nilai: unknown): string[] {
  return Array.isArray(nilai) ? nilai.filter((x): x is string => typeof x === "string") : [];
}

export function kodeKelas(nilai: unknown): string | null {
  const t = teks(nilai);
  return t ? t.toUpperCase().replace(/^KELAS\s*/, "").trim() : null;
}

/** Placeholder bulk import yang boleh disambung ke akun asli: ID bulk, NIM & email sama. */
export function placeholderCocok(
  id: string,
  data: { nim?: unknown; email?: unknown },
  akun: { uid: string; nim: string; email: string | null },
): boolean {
  if (id === akun.uid) return false;
  if (!id.startsWith("praktikan-") && !id.startsWith("asprak-")) return false;
  if (teks(data.nim) !== akun.nim) return false;
  const email = teks(data.email)?.toLowerCase() ?? null;
  return email !== null && akun.email !== null && email === akun.email;
}

/** Perubahan peserta satu sesi saat kelas praktikan berganti dari `lama` ke `baru`. */
export function aksiPeserta(
  sesi: { kelasLab?: unknown; pesertaIds?: unknown },
  uid: string,
  lama: string | null,
  baru: string,
): "tambah" | "keluarkan" | null {
  const kelas = kodeKelas(sesi.kelasLab);
  const ada = daftarTeks(sesi.pesertaIds).includes(uid);
  if (kelas === baru && !ada) return "tambah";
  if (lama !== null && lama !== baru && kelas === lama && ada) return "keluarkan";
  return null;
}
