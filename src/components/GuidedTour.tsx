import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface TourStep {
  id: string;
  target: string;
  title: string;
  description: string;
  note?: string;
}

interface GuidedTourProps {
  steps: TourStep[];
  open: boolean;
  onClose: () => void;
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const SPOTLIGHT_PADDING = 8;
const VIEWPORT_MARGIN = 16;
const CARD_GAP = 14;
const CARD_MAX_WIDTH = 360;

export function GuidedTour({ steps, open, onClose }: GuidedTourProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  const [cardHeight, setCardHeight] = useState(220);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  const cardRef = useRef<HTMLDivElement | null>(null);
  const activeStep = steps[stepIndex];

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  const measureTarget = useCallback(() => {
    if (!open || !activeStep) {
      setTargetRect(null);
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setViewport({ width: vw, height: vh });

    const el = document.querySelector(activeStep.target);
    if (!(el instanceof HTMLElement)) {
      setTargetRect(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      setTargetRect(null);
      return;
    }

    setTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, [open, activeStep]);

  // Scroll the target element into view cleanly when switching steps
  useEffect(() => {
    if (!open || !activeStep) return;

    const el = document.querySelector(activeStep.target);
    if (el instanceof HTMLElement) {
      const rect = el.getBoundingClientRect();
      const outOfView =
        rect.top < 72 || rect.bottom > window.innerHeight - 24;
      if (outOfView) {
        el.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }
    }

    measureTarget();
    const t1 = window.setTimeout(measureTarget, 180);
    const t2 = window.setTimeout(measureTarget, 420);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [open, activeStep, measureTarget]);

  // Keep spotlight aligned on resize or scroll
  useEffect(() => {
    if (!open) return;

    let rafId: number | null = null;
    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measureTarget();
      });
    };

    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('scroll', scheduleMeasure, true);
    return () => {
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [open, measureTarget]);

  // Measure rendered card height for reliable clamping
  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const nextHeight = cardRef.current.getBoundingClientRect().height;
    if (nextHeight > 0 && Math.abs(nextHeight - cardHeight) > 2) {
      setCardHeight(nextHeight);
    }
  }, [open, stepIndex, targetRect, viewport.width, cardHeight]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (stepIndex < steps.length - 1) {
          setStepIndex((prev) => prev + 1);
        } else {
          onClose();
        }
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (stepIndex > 0) {
          setStepIndex((prev) => prev - 1);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, stepIndex, steps.length, onClose]);

  if (!open || !activeStep) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const progressPercent = ((stepIndex + 1) / steps.length) * 100;

  const cardWidth = Math.min(CARD_MAX_WIDTH, viewport.width - VIEWPORT_MARGIN * 2);

  let cardTop: number;
  let cardLeft: number;
  let spotlightStyle: React.CSSProperties | null = null;

  if (targetRect) {
    const sTop = Math.max(4, targetRect.top - SPOTLIGHT_PADDING);
    const sLeft = Math.max(4, targetRect.left - SPOTLIGHT_PADDING);
    const sWidth = Math.min(
      viewport.width - sLeft - 4,
      targetRect.width + SPOTLIGHT_PADDING * 2
    );
    const sHeight = Math.min(
      viewport.height - sTop - 4,
      targetRect.height + SPOTLIGHT_PADDING * 2
    );

    spotlightStyle = {
      top: sTop,
      left: sLeft,
      width: Math.max(0, sWidth),
      height: Math.max(0, sHeight),
    };

    const spaceBelow = viewport.height - (sTop + sHeight) - VIEWPORT_MARGIN;
    const spaceAbove = sTop - VIEWPORT_MARGIN;

    if (spaceBelow >= cardHeight + CARD_GAP) {
      cardTop = sTop + sHeight + CARD_GAP;
    } else if (spaceAbove >= cardHeight + CARD_GAP) {
      cardTop = sTop - cardHeight - CARD_GAP;
    } else {
      cardTop = Math.max(
        VIEWPORT_MARGIN,
        Math.min(
          viewport.height - cardHeight - VIEWPORT_MARGIN,
          viewport.height - cardHeight - VIEWPORT_MARGIN
        )
      );
    }

    const desiredLeft =
      sWidth >= cardWidth ? sLeft : sLeft + sWidth - cardWidth;
    cardLeft = Math.max(
      VIEWPORT_MARGIN,
      Math.min(desiredLeft, viewport.width - cardWidth - VIEWPORT_MARGIN)
    );
  } else {
    cardTop = Math.max(
      VIEWPORT_MARGIN,
      Math.round((viewport.height - cardHeight) / 2)
    );
    cardLeft = Math.max(
      VIEWPORT_MARGIN,
      Math.round((viewport.width - cardWidth) / 2)
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-step-title"
      className="fixed inset-0 z-50"
    >
      {/* Dimmed backdrop when target is not visible, or click-capture layer */}
      {spotlightStyle ? (
        <>
          <div
            onClick={onClose}
            className="fixed inset-0 bg-transparent cursor-pointer"
            aria-hidden="true"
          />
          <div
            aria-hidden="true"
            style={{
              ...spotlightStyle,
              boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.56)',
            }}
            className="fixed rounded-xl border-2 border-[#1e3a5f] pointer-events-none transition-[top,left,width,height] duration-200 ease-out"
          />
        </>
      ) : (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/56 cursor-pointer"
          aria-hidden="true"
        />
      )}

      {/* Guided tour popover card */}
      <div
        ref={cardRef}
        style={{
          top: cardTop,
          left: cardLeft,
          width: cardWidth,
        }}
        className="fixed bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden transition-[top,left] duration-200 ease-out"
      >
        <div className="h-1 w-full bg-slate-100">
          <div
            style={{ width: `${progressPercent}%` }}
            className="h-full bg-[#1e3a5f] transition-[width] duration-200 ease-out"
          />
        </div>

        <div className="p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500 tabular-nums">
                Langkah {stepIndex + 1} dari {steps.length}
              </p>
              <h3
                id="tour-step-title"
                className="text-base font-bold text-slate-900 mt-0.5"
              >
                {activeStep.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panduan"
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">
            {activeStep.description}
          </p>

          {activeStep.note && (
            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
              {activeStep.note}
            </p>
          )}

          <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 px-2 min-h-[40px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Lewati
            </button>

            <div className="flex items-center gap-2 shrink-0">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                  className="inline-flex items-center gap-1 px-3 min-h-[40px] text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Sebelumnya</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (isLast) {
                    onClose();
                  } else {
                    setStepIndex((prev) => prev + 1);
                  }
                }}
                className="inline-flex items-center gap-1 px-4 min-h-[40px] text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:bg-[#162d4a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{isLast ? 'Selesai' : 'Lanjut'}</span>
                {!isLast && <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
