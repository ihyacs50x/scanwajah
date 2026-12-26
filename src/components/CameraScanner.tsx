import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, SwitchCamera, RotateCcw } from 'lucide-react';
import {
  detectSingleFaceWithDescriptor,
  findBestMatchingStudent,
  loadFaceModels,
  FACE_MATCH_THRESHOLD,
} from '../services/faceRecognition';
import type { StudentRecord } from '../types';

export type ScannerPhase =
  | 'idle'
  | 'starting'
  | 'scanning'
  | 'matched'
  | 'unregistered';

interface CameraScannerProps {
  students: StudentRecord[];
  phase: ScannerPhase;
  matchedLabel: string | null;
  onFaceMatched: (student: StudentRecord, distance: number) => void;
  onFaceUnregistered: (descriptor: number[]) => void;
  onResumeScan: () => void;
}

const MATCH_STREAK_REQUIRED = 2;
const UNKNOWN_STREAK_REQUIRED = 4;
const DETECT_INTERVAL_MS = 220;

export function CameraScanner({
  students,
  phase,
  matchedLabel,
  onFaceMatched,
  onFaceUnregistered,
  onResumeScan,
}: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const busyRef = useRef(false);

  const matchStreakRef = useRef<{ key: string; count: number }>({
    key: '',
    count: 0,
  });
  const unknownStreakRef = useRef(0);

  const studentsRef = useRef(students);
  studentsRef.current = students;

  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const matchedLabelRef = useRef(matchedLabel);
  matchedLabelRef.current = matchedLabel;

  const onFaceMatchedRef = useRef(onFaceMatched);
  onFaceMatchedRef.current = onFaceMatched;

  const onFaceUnregisteredRef = useRef(onFaceUnregistered);
  onFaceUnregisteredRef.current = onFaceUnregistered;

  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [modelReady, setModelReady] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [hasFaceInView, setHasFaceInView] = useState(false);

  const clearOverlay = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  const stopStream = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    clearOverlay();
    matchStreakRef.current = { key: '', count: 0 };
    unknownStreakRef.current = 0;
    setHasFaceInView(false);
    setCameraActive(false);
  };

  const startCamera = async (mode: 'user' | 'environment') => {
    setCameraError(null);
    setLoadingStatus(modelReady ? 'Membuka kamera...' : 'Memuat model deteksi wajah...');

    try {
      if (!modelReady) {
        await loadFaceModels();
        setModelReady(true);
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Peramban ini tidak mendukung akses kamera.');
      }

      setLoadingStatus('Membuka kamera...');

      // Release previous stream before requesting the next one
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
      } catch {
        // Fallback if the requested facingMode isn't supported on a laptop webcam
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      matchStreakRef.current = { key: '', count: 0 };
      unknownStreakRef.current = 0;
      setCameraActive(true);
      setLoadingStatus(null);
      onResumeScan();
    } catch (err) {
      stopStream();
      setLoadingStatus(null);
      if (err instanceof DOMException) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setCameraError('Izin kamera ditolak. Mohon izinkan akses kamera pada peramban Anda.');
        } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          setCameraError('Kamera tidak ditemukan pada perangkat ini.');
        } else {
          setCameraError(`Kamera gagal dijalankan (${err.message || err.name}).`);
        }
      } else {
        setCameraError(
          err instanceof Error
            ? err.message
            : 'Terjadi kendala saat menyiapkan pemindai wajah.'
        );
      }
    }
  };

  const handleToggleCamera = () => {
    if (cameraActive) {
      stopStream();
      setLoadingStatus(null);
    } else {
      void startCamera(facingMode);
    }
  };

  const handleSwitchFacing = () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    if (cameraActive) {
      void startCamera(nextMode);
    }
  };

  useEffect(() => {
    if (!cameraActive) return;

    let cancelled = false;

    const drawBox = (
      video: HTMLVideoElement,
      box: { x: number; y: number; width: number; height: number },
      strokeColor: string,
      label: string
    ) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = video.getBoundingClientRect();
      const cw = Math.round(rect.width);
      const ch = Math.round(rect.height);
      if (cw === 0 || ch === 0) return;

      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, cw, ch);

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (vw === 0 || vh === 0) return;

      // Match CSS object-cover projection
      const scale = Math.max(cw / vw, ch / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      const ox = (dw - cw) / 2;
      const oy = (dh - ch) / 2;

      const sx = box.x * scale - ox;
      const sy = box.y * scale - oy;
      const sw = box.width * scale;
      const sh = box.height * scale;

      const drawX = facingMode === 'user' ? cw - (sx + sw) : sx;

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(drawX, sy, sw, sh);

      if (label) {
        ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
        const paddingX = 8;
        const textWidth = ctx.measureText(label).width;
        const boxHeight = 26;
        const labelX = Math.max(4, Math.min(drawX, cw - textWidth - paddingX * 2 - 4));
        const labelY = sy > boxHeight + 6 ? sy - boxHeight - 4 : sy + sh + 4;

        ctx.fillStyle = strokeColor;
        ctx.fillRect(labelX, labelY, textWidth + paddingX * 2, boxHeight);

        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, labelX + paddingX, labelY + boxHeight / 2 + 0.5);
      }
    };

    const runLoop = async () => {
      if (cancelled) return;
      const video = videoRef.current;

      if (video && video.readyState >= 2 && !busyRef.current) {
        busyRef.current = true;
        try {
          if (phaseRef.current !== 'scanning') {
            clearOverlay();
            setHasFaceInView(false);
          } else {
            const detection = await detectSingleFaceWithDescriptor(video);
            if (!cancelled && phaseRef.current === 'scanning') {
              if (!detection) {
                clearOverlay();
                matchStreakRef.current = { key: '', count: 0 };
                unknownStreakRef.current = 0;
                setHasFaceInView(false);
              } else {
                setHasFaceInView(true);
                const match = findBestMatchingStudent(
                  detection.descriptor,
                  studentsRef.current,
                  FACE_MATCH_THRESHOLD
                );

                if (match) {
                  unknownStreakRef.current = 0;
                  const studentKey = `${match.student.nisn}|${match.student.nama}`;
                  if (matchStreakRef.current.key === studentKey) {
                    matchStreakRef.current.count += 1;
                  } else {
                    matchStreakRef.current = { key: studentKey, count: 1 };
                  }

                  drawBox(
                    video,
                    detection.box,
                    '#15803d',
                    `${match.student.nama} (${match.distance.toFixed(2)})`
                  );

                  if (matchStreakRef.current.count >= MATCH_STREAK_REQUIRED) {
                    matchStreakRef.current = { key: '', count: 0 };
                    onFaceMatchedRef.current(match.student, match.distance);
                  }
                } else {
                  matchStreakRef.current = { key: '', count: 0 };
                  unknownStreakRef.current += 1;

                  const label =
                    unknownStreakRef.current >= 2
                      ? 'Wajah belum terdaftar'
                      : 'Memeriksa wajah...';
                  drawBox(video, detection.box, '#b45309', label);

                  if (unknownStreakRef.current >= UNKNOWN_STREAK_REQUIRED) {
                    unknownStreakRef.current = 0;
                    onFaceUnregisteredRef.current(Array.from(detection.descriptor));
                  }
                }
              }
            }
          }
        } catch {
          // Skip transient frame errors quietly while keeping scanner running
        } finally {
          busyRef.current = false;
        }
      }

      if (!cancelled) {
        timerRef.current = window.setTimeout(runLoop, DETECT_INTERVAL_MS);
      }
    };

    runLoop();

    return () => {
      cancelled = true;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [cameraActive, facingMode]);

  useEffect(() => {
    return () => {
      stopStream();
    };
  }, []);

  const isMirrored = facingMode === 'user';

  return (
    <section
      aria-labelledby="heading-kamera"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="heading-kamera" className="text-base font-semibold text-slate-900">
            1. Kamera Scan Wajah Real-time
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {cameraActive
              ? phase === 'scanning'
                ? hasFaceInView
                  ? 'Wajah terdeteksi, sedang mencocokkan dengan database...'
                  : 'Arahkan wajah siswa menghadap ke kamera.'
                : phase === 'matched'
                  ? `Pemindaian terjeda${matchedLabel ? ` · ${matchedLabel}` : ''}`
                  : 'Pemindaian terjeda selama pengisian data pendaftaran.'
              : `${students.length} data wajah terdaftar · deteksi lokal di peramban`}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSwitchFacing}
            disabled={loadingStatus !== null}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 active:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title={facingMode === 'user' ? 'Ganti ke kamera belakang' : 'Ganti ke kamera depan'}
          >
            <SwitchCamera className="w-4 h-4" />
            <span>{facingMode === 'user' ? 'Belakang' : 'Depan'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleCamera}
            disabled={loadingStatus !== null}
            className={`inline-flex items-center gap-1.5 px-4 min-h-[40px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              cameraActive
                ? 'bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200'
                : 'bg-[#1e3a5f] text-white hover:bg-[#162d4a]'
            }`}
          >
            {cameraActive ? (
              <>
                <CameraOff className="w-4 h-4" />
                <span>Hentikan</span>
              </>
            ) : (
              <>
                <Camera className="w-4 h-4" />
                <span>Aktifkan Kamera</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="relative bg-slate-900 aspect-[4/3] sm:aspect-[16/10] w-full overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${isMirrored ? '-scale-x-100' : ''} ${
            cameraActive ? 'opacity-100' : 'opacity-0'
          }`}
        />

        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {cameraActive && phase !== 'scanning' && (
          <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/75 via-black/35 to-transparent flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-white">
              {phase === 'matched'
                ? 'Wajah sudah dicocokkan.'
                : 'Wajah baru telah ditangkap untuk pendaftaran.'}
            </p>
            <button
              type="button"
              onClick={() => {
                matchStreakRef.current = { key: '', count: 0 };
                unknownStreakRef.current = 0;
                onResumeScan();
              }}
              className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold bg-white text-slate-900 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Pindai Ulang</span>
            </button>
          </div>
        )}

        {!cameraActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center bg-slate-900">
            <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center mb-4">
              <Camera className="w-6 h-6 text-slate-200" />
            </div>
            <p className="text-sm font-semibold text-white">
              {loadingStatus ?? 'Kamera belum aktif'}
            </p>
            <p className="text-xs text-slate-300 mt-1.5 max-w-sm leading-relaxed">
              Tekan tombol di bawah untuk menyalakan kamera depan/belakang HP atau webcam laptop meja piket.
            </p>
            <button
              type="button"
              onClick={() => void startCamera(facingMode)}
              disabled={loadingStatus !== null}
              className="mt-5 inline-flex items-center gap-2 px-5 min-h-[44px] text-sm font-medium bg-white text-slate-900 rounded-lg hover:bg-slate-100 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>{loadingStatus ? 'Menyiapkan...' : 'Mulai Scan Wajah'}</span>
            </button>
          </div>
        )}
      </div>

      {cameraError && (
        <div
          role="alert"
          className="px-5 py-3 bg-red-50 border-t border-red-200 text-xs text-red-800"
        >
          {cameraError}
        </div>
      )}
    </section>
  );
}
