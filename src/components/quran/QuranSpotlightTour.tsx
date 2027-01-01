import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Lightbulb, Sparkles, X } from 'lucide-react';

export interface SpotlightStep {
  selector: string;
  title: string;
  description: string;
  tip?: string;
  onBeforeEnter?: () => void;
}

interface QuranSpotlightTourProps {
  isOpen: boolean;
  steps: SpotlightStep[];
  onClose: () => void;
}

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function QuranSpotlightTour({ isOpen, steps, onClose }: QuranSpotlightTourProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);

  useEffect(() => {
    if (isOpen) setStepIdx(0);
  }, [isOpen]);

  const measureCurrent = useCallback(() => {
    if (!isOpen || !steps[stepIdx]) return;
    const el = document.querySelector(steps[stepIdx].selector) as HTMLElement | null;
    if (!el) {
      setTargetRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setTargetRect({
      top: r.top,
      left: r.left,
      width: r.width,
      height: r.height,
    });
  }, [isOpen, steps, stepIdx]);

  useLayoutEffect(() => {
    if (!isOpen || !steps[stepIdx]) return;
    steps[stepIdx].onBeforeEnter?.();
    const t0 = window.setTimeout(() => {
      const el = document.querySelector(steps[stepIdx].selector) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
      measureCurrent();
    }, 90);
    const t1 = window.setTimeout(measureCurrent, 220);
    const t2 = window.setTimeout(measureCurrent, 460);
    return () => {
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isOpen, stepIdx, steps, measureCurrent]);

  useEffect(() => {
    if (!isOpen) return;
    const onUpdate = () => measureCurrent();
    window.addEventListener('resize', onUpdate);
    window.addEventListener('scroll', onUpdate, true);
    return () => {
      window.removeEventListener('resize', onUpdate);
      window.removeEventListener('scroll', onUpdate, true);
    };
  }, [isOpen, measureCurrent]);

  if (!isOpen || !steps[stepIdx]) return null;

  const cur = steps[stepIdx];
  const isLast = stepIdx === steps.length - 1;
  const pad = 6;

  // Compute callout position relative to viewport
  const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
  const cardWidth = Math.min(340, vw - 24);

  let cardTop = Math.max(16, vh / 2 - 110);
  let cardLeft = Math.max(12, (vw - cardWidth) / 2);
  let arrowDirection: 'up' | 'down' | 'none' = 'none';
  let arrowLeftInCard = cardWidth / 2;

  if (targetRect) {
    const spaceBelow = vh - (targetRect.top + targetRect.height + pad);
    const preferBelow = spaceBelow >= 210 || targetRect.top < 220;

    if (preferBelow) {
      cardTop = Math.min(vh - 210, targetRect.top + targetRect.height + pad + 14);
      arrowDirection = 'up';
    } else {
      cardTop = Math.max(12, targetRect.top - pad - 14 - 190);
      arrowDirection = 'down';
    }

    const targetCenterX = targetRect.left + targetRect.width / 2;
    cardLeft = Math.max(12, Math.min(vw - cardWidth - 12, targetCenterX - cardWidth / 2));
    arrowLeftInCard = Math.max(20, Math.min(cardWidth - 20, targetCenterX - cardLeft));
  }

  return (
    <div className="fixed inset-0 z-[60] pointer-events-auto">
      {/* Clickable backdrop when target not found */}
      {!targetRect && (
        <div
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-[2px]"
          onClick={onClose}
        />
      )}

      {/* Spotlight Cutout Ring */}
      {targetRect && (
        <div
          className="fixed rounded-2xl border-2 border-emerald-400 pointer-events-none transition-all duration-300"
          style={{
            top: targetRect.top - pad,
            left: targetRect.left - pad,
            width: targetRect.width + pad * 2,
            height: targetRect.height + pad * 2,
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.80), 0 0 24px rgba(16, 185, 129, 0.45)',
          }}
        />
      )}

      {/* Floating Callout Tooltip */}
      <div
        className="fixed z-[61] bg-slate-900 border border-emerald-500/50 rounded-2xl p-4 shadow-2xl space-y-3 transition-all duration-300"
        style={{
          top: cardTop,
          left: cardLeft,
          width: cardWidth,
        }}
      >
        {arrowDirection === 'up' && (
          <div
            className="absolute -top-2 w-4 h-4 bg-slate-900 border-t border-l border-emerald-500/50 rotate-45"
            style={{ left: arrowLeftInCard - 8 }}
          />
        )}
        {arrowDirection === 'down' && (
          <div
            className="absolute -bottom-2 w-4 h-4 bg-slate-900 border-b border-r border-emerald-500/50 rotate-45"
            style={{ left: arrowLeftInCard - 8 }}
          />
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 bg-emerald-500/15 px-2.5 py-0.5 rounded-full border border-emerald-500/30">
            <Sparkles className="w-3 h-3" />
            جولة الأزرار ({stepIdx + 1} / {steps.length})
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white"
            title="تخطي الجولة"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <h4 className="text-sm font-extrabold text-white">{cur.title}</h4>
          <p className="text-xs text-slate-300 leading-relaxed">{cur.description}</p>
          {cur.tip && (
            <div className="mt-2 p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-start gap-2 leading-relaxed">
              <Lightbulb className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>{cur.tip}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] font-bold text-slate-400 hover:text-white px-2 py-1"
          >
            تخطي
          </button>
          <div className="flex items-center gap-1.5">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1"
              >
                <ChevronRight className="w-3.5 h-3.5" />
                السابق
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) onClose();
                else setStepIdx((i) => i + 1);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white flex items-center gap-1 shadow-lg shadow-emerald-600/25"
            >
              {isLast ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  فهمت — ابدأ
                </>
              ) : (
                <>
                  فهمت — التالي
                  <ChevronLeft className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
