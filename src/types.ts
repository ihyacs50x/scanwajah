export interface AllSiswaRecord {
  nisn: string;
  nama: string;
  kelas: string;
}

export interface StudentRecord {
  nisn: string;
  nama: string;
  kelas: string;
  descriptor: number[];
}

export interface LateLog {
  id: string;
  jam: string;
  nama: string;
  nisn: string;
  kelas: string;
  terlambatKe: number;
}

export interface WalasInfo {
  nama: string;
  wa: string;
}

export type WalasMap = Record<string, WalasInfo>;

export interface SheetsData {
  siswa: StudentRecord[];
  allSiswa: AllSiswaRecord[];
  logs: LateLog[];
  walas: WalasMap;
}

export interface RecordedNotification {
  nama: string;
  nisn: string;
  kelas: string;
  jam: string;
  terlambatKe: number;
  distance?: number;
  mode: 'match' | 'register';
}

export interface PendingMatch {
  student: StudentRecord;
  distance: number;
  status: 'saving' | 'saved' | 'error';
  errorMessage?: string;
  jam?: string;
  terlambatKe?: number;
}

export interface RawPostResponse {
  status?: string;
  success?: boolean;
  ok?: boolean;
  message?: string;
  error?: string;
  jam?: string;
  waktu?: string;
  ke?: number | string;
  keterlambatan_ke?: number | string;
  terlambat_ke?: number | string;
  count?: number | string;
  total?: number | string;
  log?: Record<string, unknown>;
}
