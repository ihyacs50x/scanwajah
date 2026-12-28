import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Loader2,
  MessageCircle,
  RotateCcw,
  UserPlus,
} from 'lucide-react';
import { CameraScanner, type ScannerPhase } from './components/CameraScanner';
import { GuidedTour, type TourStep } from './components/GuidedTour';
import { LateLogsTable } from './components/LateLogsTable';
import {
  buildWhatsAppUrl,
  fetchSheetsData,
  findWalas,
  formatTimeWita,
  formatTodayIndonesian,
  postLogOnly,
  postRegisterAndLog,
} from './services/sheetsApi';
import type {
  AllSiswaRecord,
  LateLog,
  PendingMatch,
  RawPostResponse,
  RecordedNotification,
  StudentRecord,
  WalasMap,
} from './types';

const TOUR_STEPS: TourStep[] = [
  {
    id: 'kamera',
    target: '[data-tour="kamera-scan"]',
    title: 'Kamera Scan Wajah Real-time',
    description:
      'Tekan Aktifkan Kamera untuk mulai memindai wajah siswa yang terlambat secara langsung di peramban tanpa API Key. Gunakan tombol Depan atau Belakang untuk memilih kamera HP maupun webcam laptop.',
    note: 'Pastikan wajah siswa menghadap lurus ke kamera dengan pencahayaan yang cukup.',
  },
  {
    id: 'hasil',
    target: '[data-tour="hasil-dan-daftar"]',
    title: 'Hasil Scan & Pendaftaran Wajah Baru',
    description:
      'Jika wajah cocok dengan database, data siswa muncul dan keterlambatan otomatis tercatat. Jika belum terdaftar, pilih Kelas lalu Nama Lengkap dari dropdown — kolom NISN terisi otomatis — lalu klik Daftarkan Wajah & Catat Terlambat.',
  },
  {
    id: 'wa',
    target: '[data-tour="notif-wa"]',
    title: 'Notifikasi WhatsApp Wali Kelas',
    description:
      'Setelah keterlambatan berhasil tercatat, tombol hijau Kirim WA ke Wali Kelas akan muncul di panel ini. Klik tombol tersebut untuk membuka pesan otomatis berisi identitas siswa, jam terlambat (WITA), dan hitungan keterlambatan.',
    note: 'Nomor tujuan diambil otomatis dari data wali kelas sesuai kelas siswa di Google Sheets.',
  },
  {
    id: 'tabel',
    target: '[data-tour="tabel-terlambat"]',
    title: 'Daftar Terlambat Hari Ini',
    description:
      'Seluruh riwayat keterlambatan hari ini ditampilkan di tabel ini beserta tombol Kirim Ulang WA pada setiap baris. Gunakan tombol Muat Ulang kapan saja untuk menyinkronkan data terbaru dari Google Sheets.',
  },
  {
    id: 'panduan',
    target: '[data-tour="tombol-panduan"]',
    title: 'Buka Kembali Panduan',
    description:
      'Tekan tombol Panduan ini kapan saja apabila membutuhkan petunjuk penggunaan kembali saat bertugas piket harian.',
  },
];

function extractRecordMeta(
  res: RawPostResponse,
  freshLogs: LateLog[] | null,
  nisn: string,
  nama: string
): { jam: string; terlambatKe: number } {
  const nestedLog = res.log && typeof res.log === 'object' ? res.log : undefined;

  const rawJam = res.jam ?? res.waktu ?? nestedLog?.jam ?? nestedLog?.waktu;
  const rawKe =
    res.terlambat_ke ??
    res.keterlambatan_ke ??
    res.ke ??
    res.count ??
    res.total ??
    nestedLog?.terlambat_ke ??
    nestedLog?.keterlambatan_ke ??
    nestedLog?.ke ??
    nestedLog?.count;

  let jam = rawJam ? formatTimeWita(rawJam) : formatTimeWita();
  let terlambatKe = Number(rawKe);

  if ((!Number.isFinite(terlambatKe) || terlambatKe <= 0) && freshLogs && freshLogs.length > 0) {
    const cleanNisn = nisn.trim();
    const cleanNama = nama.trim().toLowerCase();
    const matches = freshLogs.filter((item) => {
      if (cleanNisn && item.nisn && item.nisn !== '-' && item.nisn === cleanNisn) {
        return true;
      }
      return item.nama.trim().toLowerCase() === cleanNama;
    });
    if (matches.length > 0) {
      const latest = matches[matches.length - 1];
      if (!rawJam && latest.jam && latest.jam !== '-') {
        jam = latest.jam;
      }
      terlambatKe = Math.max(...matches.map((m) => m.terlambatKe), matches.length);
    }
  }

  if (!Number.isFinite(terlambatKe) || terlambatKe <= 0) {
    terlambatKe = 1;
  }

  return { jam, terlambatKe };
}

export default function App() {
  const [siswa, setSiswa] = useState<StudentRecord[]>([]);
  const [allSiswa, setAllSiswa] = useState<AllSiswaRecord[]>([]);
  const [logs, setLogs] = useState<LateLog[]>([]);
  const [walas, setWalas] = useState<WalasMap>({});
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const [phase, setPhase] = useState<ScannerPhase>('scanning');
  const [pendingMatch, setPendingMatch] = useState<PendingMatch | null>(null);
  const [capturedDescriptor, setCapturedDescriptor] = useState<number[] | null>(null);
  const [lastRecorded, setLastRecorded] = useState<RecordedNotification | null>(null);

  // Unregistered student registration form (berjenjang dari allSiswa)
  const [selectedKelas, setSelectedKelas] = useState('');
  const [selectedStudentKey, setSelectedStudentKey] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);

  const todayLabel = useMemo(() => formatTodayIndonesian(), []);
  const walasClassCount = useMemo(() => Object.keys(walas).length, [walas]);

  const classOptionsFromAllSiswa = useMemo(() => {
    const unique = new Set<string>();
    for (const item of allSiswa) {
      if (item.kelas) unique.add(item.kelas);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'id'));
  }, [allSiswa]);

  const filteredStudentsInClass = useMemo(() => {
    if (!selectedKelas) return [];
    return allSiswa
      .filter((item) => item.kelas === selectedKelas)
      .map((item, idx) => ({
        ...item,
        optionKey: item.nisn ? `${item.nisn}__${idx}` : `${item.nama}__${idx}`,
      }))
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [allSiswa, selectedKelas]);

  const selectedStudent = useMemo(
    () =>
      filteredStudentsInClass.find((item) => item.optionKey === selectedStudentKey) ??
      null,
    [filteredStudentsInClass, selectedStudentKey]
  );

  const duplicateNamesInClass = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of filteredStudentsInClass) {
      const lower = item.nama.trim().toLowerCase();
      counts.set(lower, (counts.get(lower) ?? 0) + 1);
    }
    return counts;
  }, [filteredStudentsInClass]);

  const loadData = useCallback(async (silent = false): Promise<LateLog[] | null> => {
    if (!silent) {
      setDataLoading(true);
      setDataError(null);
    }
    try {
      const result = await fetchSheetsData();
      setSiswa(result.siswa);
      setAllSiswa(result.allSiswa);
      setLogs(result.logs);
      setWalas(result.walas);
      setDataError(null);
      return result.logs;
    } catch (err) {
      if (!silent) {
        setDataError(
          err instanceof Error
            ? err.message
            : 'Tidak dapat terhubung ke database Google Sheets.'
        );
      }
      return null;
    } finally {
      if (!silent) {
        setDataLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const recordMatchedStudent = useCallback(
    async (student: StudentRecord, distance: number) => {
      setPendingMatch({
        student,
        distance,
        status: 'saving',
      });

      try {
        const res = await postLogOnly({
          nisn: student.nisn,
          nama: student.nama,
          kelas: student.kelas,
        });

        const freshLogs = await loadData(true);
        const { jam, terlambatKe } = extractRecordMeta(
          res,
          freshLogs,
          student.nisn,
          student.nama
        );

        // Append optimistically if the fresh GET didn't include the row yet
        if (!freshLogs) {
          setLogs((prev) => [
            {
              id: `local-${Date.now()}`,
              jam,
              nama: student.nama,
              nisn: student.nisn || '-',
              kelas: student.kelas || '-',
              terlambatKe,
            },
            ...prev,
          ]);
        }

        setPendingMatch({
          student,
          distance,
          status: 'saved',
          jam,
          terlambatKe,
        });

        setLastRecorded({
          nama: student.nama,
          nisn: student.nisn,
          kelas: student.kelas,
          jam,
          terlambatKe,
          distance,
          mode: 'match',
        });
      } catch (err) {
        setPendingMatch({
          student,
          distance,
          status: 'error',
          errorMessage:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan catatan keterlambatan ke Google Sheets.',
        });
      }
    },
    [loadData]
  );

  const handleFaceMatched = useCallback(
    (student: StudentRecord, distance: number) => {
      setPhase('matched');
      setCapturedDescriptor(null);
      setFormError(null);
      void recordMatchedStudent(student, distance);
    },
    [recordMatchedStudent]
  );

  const handleFaceUnregistered = useCallback((descriptor: number[]) => {
    setPhase('unregistered');
    setPendingMatch(null);
    setCapturedDescriptor(descriptor);
    setSelectedKelas('');
    setSelectedStudentKey('');
    setFormError(null);
  }, []);

  const handleResumeScan = useCallback(() => {
    setPhase('scanning');
    setPendingMatch(null);
    setCapturedDescriptor(null);
    setSelectedKelas('');
    setSelectedStudentKey('');
    setFormError(null);
  }, []);

  const handleKelasChange = (nextKelas: string) => {
    setSelectedKelas(nextKelas);
    setSelectedStudentKey('');
    setFormError(null);
  };

  const handleNamaChange = (nextKey: string) => {
    setSelectedStudentKey(nextKey);
    setFormError(null);
  };

  const handleRegisterSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!capturedDescriptor || capturedDescriptor.length !== 128) {
      setFormError('Data wajah belum tertangkap. Silakan tekan "Ambil Ulang Wajah".');
      return;
    }

    if (!selectedKelas || !selectedStudent) {
      setFormError('Mohon pilih Kelas dan Nama Lengkap siswa terlebih dahulu.');
      return;
    }

    const nisn = selectedStudent.nisn.trim();
    const nama = selectedStudent.nama.trim();
    const kelas = selectedStudent.kelas.trim();

    if (!nisn || !nama || !kelas) {
      setFormError('Data NISN siswa pada daftar allSiswa tidak lengkap.');
      return;
    }

    setFormSubmitting(true);
    setFormError(null);

    try {
      const res = await postRegisterAndLog({
        nisn,
        nama,
        kelas,
        descriptor: capturedDescriptor,
      });

      const freshLogs = await loadData(true);
      const { jam, terlambatKe } = extractRecordMeta(res, freshLogs, nisn, nama);

      // Keep local face database updated immediately
      setSiswa((prev) => {
        const exists = prev.some(
          (item) => item.nisn === nisn && item.nama.toLowerCase() === nama.toLowerCase()
        );
        if (exists) return prev;
        return [...prev, { nisn, nama, kelas, descriptor: capturedDescriptor }];
      });

      if (!freshLogs) {
        setLogs((prev) => [
          {
            id: `local-${Date.now()}`,
            jam,
            nama,
            nisn,
            kelas,
            terlambatKe,
          },
          ...prev,
        ]);
      }

      setLastRecorded({
        nama,
        nisn,
        kelas,
        jam,
        terlambatKe,
        mode: 'register',
      });

      setSelectedKelas('');
      setSelectedStudentKey('');
      setCapturedDescriptor(null);
      setPendingMatch({
        student: { nisn, nama, kelas, descriptor: capturedDescriptor },
        distance: 0,
        status: 'saved',
        jam,
        terlambatKe,
      });
      setPhase('matched');
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal mendaftarkan wajah dan mencatat keterlambatan.'
      );
    } finally {
      setFormSubmitting(false);
    }
  };

  const activeWalas = lastRecorded ? findWalas(walas, lastRecorded.kelas) : null;
  const activeWaUrl = lastRecorded
    ? buildWhatsAppUrl({
        walas: activeWalas,
        nama: lastRecorded.nama,
        nisn: lastRecorded.nisn,
        kelas: lastRecorded.kelas,
        jam: lastRecorded.jam,
        terlambatKe: lastRecorded.terlambatKe,
      })
    : null;

  return (
    <div className="min-h-screen bg-[#f4f6f9] text-[#0f172a]">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
              Piket SMKN 1 Murung Pudak
            </h1>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-600 whitespace-nowrap">
              {todayLabel}
            </span>
            <button
              type="button"
              data-tour="tombol-panduan"
              onClick={() => setTourOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 active:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <HelpCircle className="w-4 h-4 shrink-0" />
              <span>Panduan</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Bagian 1: Kamera Scan Wajah Real-time */}
          <div className="lg:col-span-7 space-y-4">
            <div data-tour="kamera-scan">
              <CameraScanner
                students={siswa}
                phase={phase}
                matchedLabel={pendingMatch?.student.nama ?? null}
                onFaceMatched={handleFaceMatched}
                onFaceUnregistered={handleFaceUnregistered}
                onResumeScan={handleResumeScan}
              />
            </div>

            {dataError && !dataLoading && (
              <div
                role="alert"
                className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-sm text-red-800"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{dataError}</span>
              </div>
            )}
          </div>

          {/* Panel Hasil Scan / Form Pendaftaran & Bagian 2: Notifikasi WA */}
          <div className="lg:col-span-5 space-y-4">
            <div data-tour="hasil-dan-daftar">
            {phase === 'matched' && pendingMatch && (
              <section
                aria-live="polite"
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      {pendingMatch.status === 'saving'
                        ? 'Sedang mencatat keterlambatan...'
                        : pendingMatch.status === 'error'
                          ? 'Pencatatan gagal'
                          : 'Keterlambatan berhasil dicatat'}
                    </p>
                    <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                      {pendingMatch.student.nama}
                    </h3>
                  </div>

                  {pendingMatch.status === 'saving' ? (
                    <Loader2 className="w-5 h-5 text-[#1e3a5f] animate-spin shrink-0 mt-1" />
                  ) : pendingMatch.status === 'saved' ? (
                    <CheckCircle2 className="w-5 h-5 text-[#15803d] shrink-0 mt-1" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-1" />
                  )}
                </div>

                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 pt-3 border-t border-slate-100 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">NISN</dt>
                    <dd className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                      {pendingMatch.student.nisn || '-'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Kelas</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">
                      {pendingMatch.student.kelas || '-'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Jam Tercatat</dt>
                    <dd className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                      {pendingMatch.jam ? `${pendingMatch.jam} WITA` : '-'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Keterlambatan Ke-</dt>
                    <dd className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                      {pendingMatch.terlambatKe ?? '-'}
                    </dd>
                  </div>
                </dl>

                {pendingMatch.distance > 0 && (
                  <p className="text-xs text-slate-500 tabular-nums">
                    Jarak kemiripan wajah: {pendingMatch.distance.toFixed(3)} (batas cocok &lt; 0.450)
                  </p>
                )}

                {pendingMatch.status === 'error' && pendingMatch.errorMessage && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 space-y-2">
                    <p>{pendingMatch.errorMessage}</p>
                    <button
                      type="button"
                      onClick={() =>
                        void recordMatchedStudent(
                          pendingMatch.student,
                          pendingMatch.distance
                        )
                      }
                      className="px-3 min-h-[36px] font-medium bg-white border border-red-300 text-red-800 rounded-lg hover:bg-red-100 transition-colors cursor-pointer"
                    >
                      Catat Ulang
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleResumeScan}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-sm font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Pindai Siswa Berikutnya</span>
                </button>
              </section>
            )}

            {phase === 'unregistered' && (
              <section
                aria-labelledby="heading-register"
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 id="heading-register" className="text-base font-semibold text-slate-900">
                      Wajah Belum Terdaftar
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Data wajah sudah ditangkap. Lengkapi identitas siswa untuk mendaftar dan mencatat keterlambatan.
                    </p>
                  </div>
                  <UserPlus className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                </div>

                <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="select-kelas"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Kelas
                    </label>
                    <select
                      id="select-kelas"
                      required
                      value={selectedKelas}
                      disabled={dataLoading || classOptionsFromAllSiswa.length === 0}
                      onChange={(e) => handleKelasChange(e.target.value)}
                      className="w-full px-3 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f] focus:border-[#1e3a5f] disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      <option value="">
                        {dataLoading
                          ? 'Memuat daftar kelas...'
                          : classOptionsFromAllSiswa.length === 0
                            ? 'Daftar kelas belum tersedia'
                            : 'Pilih kelas'}
                      </option>
                      {classOptionsFromAllSiswa.map((kelasName) => (
                        <option key={kelasName} value={kelasName}>
                          {kelasName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="select-nama"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Nama Lengkap
                    </label>
                    <select
                      id="select-nama"
                      required
                      value={selectedStudentKey}
                      disabled={!selectedKelas || filteredStudentsInClass.length === 0}
                      onChange={(e) => handleNamaChange(e.target.value)}
                      className="w-full px-3 min-h-[44px] text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f] focus:border-[#1e3a5f] disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      <option value="">
                        {!selectedKelas
                          ? 'Pilih kelas terlebih dahulu'
                          : filteredStudentsInClass.length === 0
                            ? 'Tidak ada siswa di kelas ini'
                            : 'Pilih nama siswa'}
                      </option>
                      {filteredStudentsInClass.map((item) => {
                        const isDuplicate =
                          (duplicateNamesInClass.get(item.nama.trim().toLowerCase()) ??
                            0) > 1;
                        return (
                          <option key={item.optionKey} value={item.optionKey}>
                            {isDuplicate && item.nisn
                              ? `${item.nama} (${item.nisn})`
                              : item.nama}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="input-nisn"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      NISN
                    </label>
                    <input
                      id="input-nisn"
                      type="text"
                      readOnly
                      value={selectedStudent?.nisn ?? ''}
                      placeholder="Terisi otomatis setelah memilih nama"
                      className="w-full px-3 min-h-[44px] text-sm font-mono tabular-nums bg-slate-50 text-slate-700 border border-slate-300 rounded-lg focus:outline-none cursor-default"
                    />
                  </div>

                  {!dataLoading && classOptionsFromAllSiswa.length === 0 && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      Data daftar siswa (<span className="font-mono">allSiswa</span>) belum tersedia dari Google Sheets. Tekan tombol Muat Ulang di tabel bawah untuk mencoba kembali.
                    </p>
                  )}

                  {formError && (
                    <p
                      role="alert"
                      className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
                    >
                      {formError}
                    </p>
                  )}

                  <div className="space-y-2 pt-1">
                    <button
                      type="submit"
                      disabled={formSubmitting || !selectedStudent || !selectedStudent.nisn}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[46px] text-sm font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4a] disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      {formSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Menyimpan...</span>
                        </>
                      ) : (
                        <span>Daftarkan Wajah &amp; Catat Terlambat</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleResumeScan}
                      disabled={formSubmitting}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Ambil Ulang Wajah</span>
                    </button>
                  </div>
                </form>
              </section>
            )}

            {phase !== 'matched' && phase !== 'unregistered' && (
              <section className="bg-white border border-slate-200 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Hasil Pemindaian
                </h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  Saat wajah siswa terdeteksi di kamera, sistem akan mencocokkan secara otomatis dengan database sekolah. Jika cocok, keterlambatan langsung tercatat; jika belum terdaftar, formulir pendaftaran akan tampil di sini.
                </p>
                <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100 tabular-nums">
                  {dataLoading
                    ? 'Menghubungkan ke Google Sheets...'
                    : `${siswa.length} wajah terdaftar · ${walasClassCount} wali kelas`}
                </p>
              </section>
            )}

            </div>

            {/* Bagian 2: Tombol Kirim Notifikasi Wali Kelas */}
            {lastRecorded && (
              <section
                data-tour="notif-wa"
                aria-labelledby="heading-wa"
                className="bg-white border border-green-200 rounded-xl p-5 space-y-3.5"
              >
                <div>
                  <h2 id="heading-wa" className="text-base font-semibold text-slate-900">
                    2. Notifikasi Wali Kelas
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {lastRecorded.nama} · {lastRecorded.kelas} ·{' '}
                    <span className="font-mono tabular-nums">{lastRecorded.jam} WITA</span> ·
                    Terlambat ke-{lastRecorded.terlambatKe}
                  </p>
                  {activeWalas?.nama && (
                    <p className="text-xs text-slate-500 mt-1">
                      Wali Kelas: {activeWalas.nama}
                      {activeWalas.wa ? ` · ${activeWalas.wa}` : ''}
                    </p>
                  )}
                </div>

                {activeWaUrl ? (
                  <a
                    href={activeWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[48px] text-sm font-semibold text-white bg-[#15803d] rounded-lg hover:bg-[#166534] active:bg-[#14532d] transition-colors whitespace-nowrap"
                  >
                    <MessageCircle className="w-5 h-5 shrink-0" />
                    <span>Kirim WA ke Wali Kelas</span>
                  </a>
                ) : (
                  <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                    Nomor WhatsApp wali kelas untuk kelas{' '}
                    <span className="font-semibold">{lastRecorded.kelas}</span> belum ditemukan pada data Google Sheets.
                  </div>
                )}
              </section>
            )}
          </div>
        </div>

        {/* Bagian 3: Tabel Daftar Terlambat Hari Ini */}
        <div data-tour="tabel-terlambat">
          <LateLogsTable
            logs={logs}
            walas={walas}
            loading={dataLoading}
            error={dataError}
            onRetry={() => void loadData(false)}
          />
        </div>
      </main>

      <GuidedTour
        steps={TOUR_STEPS}
        open={tourOpen}
        onClose={() => setTourOpen(false)}
      />
    </div>
  );
}
