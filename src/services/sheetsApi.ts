import type {
  AllSiswaRecord,
  LateLog,
  RawPostResponse,
  SheetsData,
  StudentRecord,
  WalasInfo,
  WalasMap,
} from '../types';

export const APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbzHa1eCQtlzvWxAAytu_Q8RX41UgJKhomzqjWtOmAMj3CLaNzCBdGV81oMMU1Pqd40/exec';

function getField(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (key in obj && obj[key] !== undefined && obj[key] !== null) {
      return obj[key];
    }
  }
  const lowerEntries = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    lowerEntries.set(k.trim().toLowerCase(), v);
  }
  for (const key of keys) {
    const found = lowerEntries.get(key.trim().toLowerCase());
    if (found !== undefined && found !== null) {
      return found;
    }
  }
  return undefined;
}

function parseDescriptor(raw: unknown): number[] | null {
  if (Array.isArray(raw)) {
    const nums = raw.map((v) => Number(v));
    if (nums.length === 128 && nums.every((n) => Number.isFinite(n))) {
      return nums;
    }
    return null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const nums = parsed.map((v) => Number(v));
        if (nums.length === 128 && nums.every((n) => Number.isFinite(n))) {
          return nums;
        }
      }
    } catch {
      const parts = trimmed
        .replace(/^\[|\]$/g, '')
        .split(',')
        .map((s) => Number(s.trim()));
      if (parts.length === 128 && parts.every((n) => Number.isFinite(n))) {
        return parts;
      }
    }
  }
  return null;
}

export function formatTimeWita(input?: unknown): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d{1,2}[:.]\d{2}([:.]\d{2})?$/.test(trimmed)) {
      const [h, m] = trimmed.replace(/\./g, ':').split(':');
      return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
    }
    if (trimmed) {
      const parsed = new Date(trimmed);
      if (!Number.isNaN(parsed.getTime())) {
        return new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Makassar',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
          .format(parsed)
          .replace('.', ':');
      }
      return trimmed;
    }
  }
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(input)
      .replace('.', ':');
  }
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(new Date())
    .replace('.', ':');
}

export function formatTodayIndonesian(): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

function normalizeStudent(item: unknown): StudentRecord | null {
  if (!item || typeof item !== 'object') return null;
  const obj = item as Record<string, unknown>;
  const nisn = String(getField(obj, ['nisn', 'NISN']) ?? '').trim();
  const nama = String(getField(obj, ['nama', 'nama_lengkap', 'Nama']) ?? '').trim();
  const kelas = String(getField(obj, ['kelas', 'Kelas']) ?? '').trim();
  const descriptor = parseDescriptor(getField(obj, ['descriptor', 'face_descriptor', 'Descriptor']));

  if (!nama || !descriptor) return null;
  return { nisn, nama, kelas, descriptor };
}

function normalizeAllSiswa(item: unknown): AllSiswaRecord | null {
  if (!item || typeof item !== 'object') return null;
  const obj = item as Record<string, unknown>;
  const nisn = String(getField(obj, ['nisn', 'NISN']) ?? '').trim();
  const nama = String(getField(obj, ['nama', 'nama_lengkap', 'Nama']) ?? '').trim();
  const kelas = String(getField(obj, ['kelas', 'Kelas']) ?? '').trim();

  if (!nama || !kelas) return null;
  return { nisn, nama, kelas };
}

function normalizeLog(item: unknown, index: number): LateLog | null {
  if (!item || typeof item !== 'object') return null;
  const obj = item as Record<string, unknown>;
  const nisn = String(getField(obj, ['nisn', 'NISN']) ?? '').trim();
  const nama = String(getField(obj, ['nama', 'nama_lengkap', 'Nama']) ?? '').trim();
  const kelas = String(getField(obj, ['kelas', 'Kelas']) ?? '').trim();
  const rawTime = getField(obj, ['jam', 'waktu', 'timestamp', 'Jam', 'Waktu', 'created_at']);
  const rawCount = getField(obj, [
    'ke',
    'terlambatKe',
    'terlambat_ke',
    'keterlambatan_ke',
    'keterlambatanKe',
    'count',
    'jumlah',
    'Ke',
    'Terlambat Ke',
  ]);
  const parsedCount = Number(rawCount);
  const terlambatKe = Number.isFinite(parsedCount) && parsedCount > 0 ? parsedCount : 1;

  if (!nama && !nisn) return null;
  const jam = rawTime !== undefined && rawTime !== '' ? formatTimeWita(rawTime) : '-';

  return {
    id: `${nisn || nama}-${jam}-${index}`,
    jam,
    nama: nama || '-',
    nisn: nisn || '-',
    kelas: kelas || '-',
    terlambatKe,
  };
}

function normalizeWalas(raw: unknown): WalasMap {
  const result: WalasMap = {};
  if (!raw || typeof raw !== 'object') return result;

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const kelas = String(getField(obj, ['kelas', 'Kelas']) ?? '').trim();
      const nama = String(getField(obj, ['nama', 'nama_walas', 'Nama', 'wali_kelas']) ?? '').trim();
      const wa = String(getField(obj, ['wa', 'no_wa', 'hp', 'telepon', 'nomor', 'WA']) ?? '').trim();
      if (kelas) {
        result[kelas] = { nama, wa };
      }
    }
    return result;
  }

  for (const [kelasKey, val] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = kelasKey.trim();
    if (!cleanKey) continue;
    if (typeof val === 'string') {
      result[cleanKey] = { nama: '', wa: val.trim() };
    } else if (val && typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      const nama = String(getField(obj, ['nama', 'nama_walas', 'Nama', 'wali_kelas']) ?? '').trim();
      const wa = String(getField(obj, ['wa', 'no_wa', 'hp', 'telepon', 'nomor', 'WA']) ?? '').trim();
      result[cleanKey] = { nama, wa };
    }
  }
  return result;
}

export async function fetchSheetsData(): Promise<SheetsData> {
  const url = `${APPS_SCRIPT_URL}?_t=${Date.now()}`;
  const response = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(`Gagal memuat data dari Google Sheets (HTTP ${response.status}).`);
  }

  const text = await response.text();
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('Respons server Google Sheets tidak dalam format JSON yang valid.');
  }

  const rawSiswa = Array.isArray(json.siswa) ? json.siswa : [];
  const rawAllSiswa = Array.isArray(json.allSiswa) ? json.allSiswa : [];
  const rawLogs = Array.isArray(json.logs) ? json.logs : [];
  const rawWalas = json.walas ?? {};

  const siswa = rawSiswa
    .map((item) => normalizeStudent(item))
    .filter((item): item is StudentRecord => item !== null);

  const allSiswa = rawAllSiswa
    .map((item) => normalizeAllSiswa(item))
    .filter((item): item is AllSiswaRecord => item !== null);

  const logs = rawLogs
    .map((item, idx) => normalizeLog(item, idx))
    .filter((item): item is LateLog => item !== null);

  const walas = normalizeWalas(rawWalas);

  return { siswa, allSiswa, logs, walas };
}

export async function postLogOnly(payload: {
  nisn: string;
  nama: string;
  kelas: string;
}): Promise<RawPostResponse> {
  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action: 'log_only',
      nisn: payload.nisn.trim(),
      nama: payload.nama.trim(),
      kelas: payload.kelas.trim(),
    }),
  });

  if (!response.ok) {
    throw new Error(`Gagal mencatat keterlambatan (HTTP ${response.status}).`);
  }

  const text = await response.text();
  try {
    const parsed = JSON.parse(text) as RawPostResponse;
    if (parsed.status === 'error' || parsed.success === false || parsed.ok === false) {
      throw new Error(parsed.message || parsed.error || 'Server menolak pencatatan.');
    }
    return parsed;
  } catch (err) {
    if (err instanceof Error && err.message !== 'Unexpected end of JSON input' && !err.message.includes('JSON')) {
      throw err;
    }
    return { status: 'ok' };
  }
}

export async function postRegisterAndLog(payload: {
  nisn: string;
  nama: string;
  kelas: string;
  descriptor: number[];
}): Promise<RawPostResponse> {
  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action: 'register_and_log',
      nisn: payload.nisn.trim(),
      nama: payload.nama.trim(),
      kelas: payload.kelas.trim(),
      descriptor: payload.descriptor,
    }),
  });

  if (!response.ok) {
    throw new Error(`Gagal mendaftarkan wajah dan mencatat keterlambatan (HTTP ${response.status}).`);
  }

  const text = await response.text();
  try {
    const parsed = JSON.parse(text) as RawPostResponse;
    if (parsed.status === 'error' || parsed.success === false || parsed.ok === false) {
      throw new Error(parsed.message || parsed.error || 'Server menolak pendaftaran.');
    }
    return parsed;
  } catch (err) {
    if (err instanceof Error && err.message !== 'Unexpected end of JSON input' && !err.message.includes('JSON')) {
      throw err;
    }
    return { status: 'ok' };
  }
}

export function findWalas(walasMap: WalasMap, kelas: string): WalasInfo | null {
  const trimmed = kelas.trim();
  if (!trimmed) return null;
  if (walasMap[trimmed]) return walasMap[trimmed];

  const normalizedTarget = trimmed.toLowerCase().replace(/\s+/g, ' ');
  for (const [key, value] of Object.entries(walasMap)) {
    if (key.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedTarget) {
      return value;
    }
  }
  return null;
}

export function normalizeWaNumber(rawWa: string): string {
  const digits = rawWa.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function buildWhatsAppUrl(params: {
  walas: WalasInfo | null;
  nama: string;
  nisn: string;
  kelas: string;
  jam: string;
  terlambatKe: number;
}): string | null {
  if (!params.walas?.wa) return null;
  const nomor = normalizeWaNumber(params.walas.wa);
  if (!nomor) return null;

  const sapaanWalas = params.walas.nama
    ? `Assalamu'alaikum / Selamat pagi Bapak/Ibu ${params.walas.nama}, Wali Kelas ${params.kelas}.`
    : `Assalamu'alaikum / Selamat pagi Bapak/Ibu Wali Kelas ${params.kelas}.`;

  const pesan = [
    sapaanWalas,
    '',
    'Kami dari Guru Piket Harian SMKN 1 Murung Pudak menyampaikan informasi keterlambatan siswa berikut:',
    `• Nama Siswa: ${params.nama}`,
    `• NISN: ${params.nisn || '-'}`,
    `• Kelas: ${params.kelas}`,
    `• Jam Terlambat: ${params.jam} WITA`,
    `• Keterlambatan ke-: ${params.terlambatKe}`,
    '',
    'Mohon bantuan Bapak/Ibu untuk pembinaan dan tindak lanjut. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.',
  ].join('\n');

  return `https://wa.me/${nomor}?text=${encodeURIComponent(pesan)}`;
}
