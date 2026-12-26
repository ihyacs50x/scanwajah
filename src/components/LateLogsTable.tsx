import { MessageCircle, RefreshCw } from 'lucide-react';
import { buildWhatsAppUrl, findWalas } from '../services/sheetsApi';
import type { LateLog, WalasMap } from '../types';

interface LateLogsTableProps {
  logs: LateLog[];
  walas: WalasMap;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function LateLogsTable({
  logs,
  walas,
  loading,
  error,
  onRetry,
}: LateLogsTableProps) {
  return (
    <section
      aria-labelledby="heading-tabel"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="heading-tabel" className="text-base font-semibold text-slate-900">
            3. Daftar Terlambat Hari Ini
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {loading
              ? 'Memuat riwayat dari Google Sheets...'
              : `${logs.length} siswa tercatat terlambat hari ini`}
          </p>
        </div>

        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="px-5 py-4 bg-red-50 border-b border-red-200 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-sm text-red-800">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="px-3 min-h-[36px] text-xs font-medium text-red-800 bg-white border border-red-300 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[640px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70">
              <th className="py-3 pl-5 pr-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                Jam
              </th>
              <th className="py-3 px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                Nama
              </th>
              <th className="py-3 px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                NISN
              </th>
              <th className="py-3 px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                Kelas
              </th>
              <th className="py-3 px-3 text-xs font-semibold text-slate-600 whitespace-nowrap text-right">
                Terlambat Ke-
              </th>
              <th className="py-3 pl-3 pr-5 text-xs font-semibold text-slate-600 whitespace-nowrap text-right">
                Notifikasi WA
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {loading && logs.length === 0 ? (
              Array.from({ length: 3 }).map((_, idx) => (
                <tr key={idx}>
                  <td className="py-3.5 pl-5 pr-3">
                    <div className="h-4 w-12 bg-slate-200 rounded animate-pulse" />
                  </td>
                  <td className="py-3.5 px-3">
                    <div className="h-4 w-40 bg-slate-200 rounded animate-pulse" />
                  </td>
                  <td className="py-3.5 px-3">
                    <div className="h-4 w-24 bg-slate-200 rounded animate-pulse" />
                  </td>
                  <td className="py-3.5 px-3">
                    <div className="h-4 w-20 bg-slate-200 rounded animate-pulse" />
                  </td>
                  <td className="py-3.5 px-3 text-right">
                    <div className="h-4 w-8 bg-slate-200 rounded animate-pulse ml-auto" />
                  </td>
                  <td className="py-3.5 pl-3 pr-5 text-right">
                    <div className="h-8 w-24 bg-slate-200 rounded-lg animate-pulse ml-auto" />
                  </td>
                </tr>
              ))
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 px-5 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    Belum ada siswa terlambat yang tercatat hari ini.
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Aktifkan kamera di bagian atas untuk memindai wajah siswa yang terlambat.
                  </p>
                </td>
              </tr>
            ) : (
              logs.map((row) => {
                const walasInfo = findWalas(walas, row.kelas);
                const waUrl = buildWhatsAppUrl({
                  walas: walasInfo,
                  nama: row.nama,
                  nisn: row.nisn,
                  kelas: row.kelas,
                  jam: row.jam,
                  terlambatKe: row.terlambatKe,
                });

                return (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 pl-5 pr-3 text-sm font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {row.jam}
                    </td>
                    <td className="py-3 px-3 text-sm font-medium text-slate-900">
                      {row.nama}
                    </td>
                    <td className="py-3 px-3 text-sm font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {row.nisn}
                    </td>
                    <td className="py-3 px-3 text-sm text-slate-700 whitespace-nowrap">
                      {row.kelas}
                    </td>
                    <td className="py-3 px-3 text-sm font-mono tabular-nums font-medium text-slate-900 text-right whitespace-nowrap">
                      {row.terlambatKe}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      {waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-medium text-[#15803d] bg-green-50 border border-green-200 rounded-lg hover:bg-green-100 transition-colors whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Kirim Ulang</span>
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">
                          No. WA belum ada
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
