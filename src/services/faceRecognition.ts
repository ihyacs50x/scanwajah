import * as faceapi from '@vladmandic/face-api';
import type { StudentRecord } from '../types';

export const FACE_MATCH_THRESHOLD = 0.45;

const MODEL_CDN_URLS = [
  'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model',
  'https://unpkg.com/@vladmandic/face-api@1.7.15/model',
];

let modelsLoaded = false;
let loadPromise: Promise<void> | null = null;

export async function loadFaceModels(): Promise<void> {
  if (modelsLoaded) return;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    let lastError: unknown = null;
    for (const baseUrl of MODEL_CDN_URLS) {
      try {
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(baseUrl),
          faceapi.nets.faceLandmark68Net.loadFromUri(baseUrl),
          faceapi.nets.faceRecognitionNet.loadFromUri(baseUrl),
        ]);
        modelsLoaded = true;
        return;
      } catch (err) {
        lastError = err;
      }
    }
    loadPromise = null;
    throw lastError instanceof Error
      ? lastError
      : new Error('Gagal memuat model deteksi wajah dari CDN.');
  })();

  return loadPromise;
}

export interface FaceDetectionOutput {
  box: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  descriptor: Float32Array;
  score: number;
}

export async function detectSingleFaceWithDescriptor(
  video: HTMLVideoElement
): Promise<FaceDetectionOutput | null> {
  const options = new faceapi.TinyFaceDetectorOptions({
    inputSize: 320,
    scoreThreshold: 0.5,
  });

  const result = await faceapi
    .detectSingleFace(video, options)
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!result) return null;

  const { x, y, width, height } = result.detection.box;
  return {
    box: { x, y, width, height },
    descriptor: result.descriptor,
    score: result.detection.score,
  };
}

export function findBestMatchingStudent(
  descriptor: Float32Array | number[],
  students: StudentRecord[],
  threshold: number = FACE_MATCH_THRESHOLD
): { student: StudentRecord; distance: number } | null {
  let bestStudent: StudentRecord | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const student of students) {
    if (!student.descriptor || student.descriptor.length !== 128) continue;
    const distance = faceapi.euclideanDistance(descriptor, student.descriptor);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestStudent = student;
    }
  }

  if (bestStudent && bestDistance < threshold) {
    return { student: bestStudent, distance: bestDistance };
  }

  return null;
}

export function extractBestDistance(
  descriptor: Float32Array | number[],
  students: StudentRecord[]
): number | null {
  let best = Number.POSITIVE_INFINITY;
  for (const student of students) {
    if (!student.descriptor || student.descriptor.length !== 128) continue;
    const d = faceapi.euclideanDistance(descriptor, student.descriptor);
    if (d < best) best = d;
  }
  return Number.isFinite(best) ? best : null;
}
