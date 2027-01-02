import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import { BookOpen, Clock, Pause, Play, RotateCcw } from 'lucide-react';
import { HelpTip } from './HelpTip';
import type { HardAyahItem, QuranSurahDeck } from '../../types/recall';
import {
  getDaysSinceLastRecited,
  isSurahRecitedToday,
} from '../../utils/quranProgressTracker';

export interface MultiSurahSlice {
  surah: QuranSurahDeck;
  startIdx: number;
  count: number;
  minutes: number;
}

export interface PlannerHandle {
  getRemainingSeconds: () => number;
  getActivePhase: () => 0 | 1 | 2 | null;
  continueReciteWithRemainingTime: () => MultiSurahSlice[];
  redirectRemainingTimeToMemorizeOrHard: (target: 'memorize' | 'hard') => void;
  startExtraTime: (mode: 'distributed' | 'hard' | 'recite' | 'memorize', minutes: number) => void;
}

interface QuranSmartPlannerProps {
  surahs: QuranSurahDeck[];
  hardAyahs: HardAyahItem[];
  hardLinksCount?: number;
  onGoHardAyahs: () => void;
  onGoHardLinks?: () => void;
  onGoMultiSurahRecite: (slices: MultiSurahSlice[]) => void;
  onGoMemorizeSurah: (surah: QuranSurahDeck) => void;
  onPhaseTimeUp?: (endedPhase: 0 | 1 | 2, nextPhase: 0 | 1 | 2 | null) => void;
  onEndSession?: () => void;
}

interface SelectedPlannerModes {
  hard: boolean;
  hardLinks?: boolean;
  recite: boolean;
  memorize: boolean;
}

interface PersistedPlannerState {
  totalMinutes: number;
  selectedModes: SelectedPlannerModes;
  activePhase: 0 | 1 | 2 | null;
  secondsLeft: number;
  paused: boolean;
  savedAt: number;
}

const PLANNER_STORAGE_KEY = 'tasheel_quran_timer_state_v1';

function loadPlannerState(): Partial<PersistedPlannerState> {
  try {
    const raw = localStorage.getItem(PLANNER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedPlannerState;
    if (
      parsed.activePhase !== null &&
      parsed.activePhase !== undefined &&
      !parsed.paused &&
      parsed.savedAt
    ) {
      const elapsedSec = Math.max(0, Math.floor((Date.now() - parsed.savedAt) / 1000));
      parsed.secondsLeft = Math.max(1, (parsed.secondsLeft || 0) - elapsedSec);
    }
    return parsed;
  } catch {
    return {};
  }
}

export function getMemorizedCapForSurah(s: QuranSurahDeck): number {
  if (s.isMemorizedFull) return s.ayahs.length;
  const maxIdx = s.memorizedIndices?.length ? Math.max(...s.memorizedIndices) + 1 : 0;
  return Math.max(maxIdx, s.currentIndex || 0);
}

export const QuranSmartPlanner = forwardRef<PlannerHandle, QuranSmartPlannerProps>(
  function QuranSmartPlanner(
    {
      surahs,
      hardAyahs,
      hardLinksCount = 0,
      onGoHardAyahs,
      onGoHardLinks,
      onGoMultiSurahRecite,
      onGoMemorizeSurah,
      onPhaseTimeUp,
      onEndSession,
    },
    ref
  ) {
    const initial = useMemo(() => loadPlannerState(), []);

    const [totalMinutes, setTotalMinutes] = useState<number>(initial.totalMinutes || 60);
    const [minutesDraft, setMinutesDraft] = useState<string>(String(initial.totalMinutes || 60));
    const [selectedModes, setSelectedModes] = useState<SelectedPlannerModes>(
      initial.selectedModes || { hard: true, hardLinks: false, recite: true, memorize: true }
    );
    const [activePhase, setActivePhase] = useState<0 | 1 | 2 | null>(
      initial.activePhase !== undefined ? initial.activePhase : null
    );
    const [secondsLeft, setSecondsLeft] = useState<number>(initial.secondsLeft || 0);
    const [paused, setPaused] = useState<boolean>(Boolean(initial.paused));

    useEffect(() => {
      try {
        const state: PersistedPlannerState = {
          totalMinutes,
          selectedModes,
          activePhase,
          secondsLeft,
          paused,
          savedAt: Date.now(),
        };
        localStorage.setItem(PLANNER_STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Ignore storage errors
      }
    }, [totalMinutes, selectedModes, activePhase, secondsLeft, paused]);

    const applyMinutes = (val: number) => {
      const clamped = Math.max(1, Math.min(300, Math.round(val) || 1));
      setTotalMinutes(clamped);
      setMinutesDraft(String(clamped));
    };

    const toggleMode = (key: keyof SelectedPlannerModes) => {
      setSelectedModes((prev) => {
        const next = { ...prev, [key]: !prev[key] };
        const hasAny =
          next.hard || next.hardLinks || next.recite || next.memorize;
        return hasAny ? next : prev;
      });
    };

    const summary = useMemo(() => {
      let fullSurahs = 0;
      let totalMemAyahs = 0;

      for (const s of surahs) {
        const memCount = getMemorizedCapForSurah(s);
        totalMemAyahs += memCount;
        if (s.isMemorizedFull || (s.ayahs.length > 0 && memCount >= s.ayahs.length)) {
          fullSurahs++;
        }
      }

      const recitableSurahs = surahs
        .filter((s) => getMemorizedCapForSurah(s) > 0)
        .sort((a, b) => (a.lastRecitedAt || 0) - (b.lastRecitedAt || 0));

      const inProgressMem = surahs.find(
        (s) =>
          !s.isMemorizedFull &&
          (s.currentIndex || 0) > 0 &&
          (s.currentIndex || 0) < s.ayahs.length
      );
      const recommendedMemSurah =
        inProgressMem || surahs.find((s) => !s.isMemorizedFull) || surahs[0];

      const useHard =
        (selectedModes.hard && hardAyahs.length > 0) ||
        (Boolean(selectedModes.hardLinks) && hardLinksCount > 0);
      const useRecite = selectedModes.recite;
      const useMem = selectedModes.memorize;

      const weights = {
        hard: useHard ? 18 : 0,
        recite: useRecite ? (recitableSurahs.length > 0 ? 45 : 25) : 0,
        mem: useMem ? 37 : 0,
      };
      const weightSum = Math.max(1, weights.hard + weights.recite + weights.mem);

      const hardMins = useHard
        ? !useRecite && !useMem
          ? totalMinutes
          : Math.max(1, Math.min(20, Math.round((totalMinutes * weights.hard) / weightSum)))
        : 0;

      const afterHard = Math.max(0, totalMinutes - hardMins);
      let reciteMins = 0;
      let memMins = 0;

      if (useRecite && useMem) {
        const rWeight = weights.recite / (weights.recite + weights.mem);
        reciteMins = Math.max(1, Math.round(afterHard * rWeight));
        memMins = Math.max(1, afterHard - reciteMins);
      } else if (useRecite) {
        reciteMins = Math.max(1, afterHard);
      } else if (useMem) {
        memMins = Math.max(1, afterHard);
      }

      const buildSlicesForMinutes = (
        minsBudget: number,
        excludeRecitedToday = true
      ): MultiSurahSlice[] => {
        const candidates = recitableSurahs.filter((s) =>
          excludeRecitedToday ? !isSurahRecitedToday(s.id) : true
        );
        const basePool =
          candidates.length > 0
            ? candidates
            : excludeRecitedToday
            ? []
            : [surahs[0]].filter(Boolean);
        if (basePool.length === 0) return [];

        const longSurahs = basePool.filter((s) => s.ayahs.length >= 40);
        const shortSurahs = basePool.filter((s) => s.ayahs.length < 40);

        const spacedShorts =
          longSurahs.length > 0
            ? shortSurahs.filter((s) => getDaysSinceLastRecited(s.id) >= 3)
            : shortSurahs;

        const orderedPool = [...longSurahs, ...spacedShorts];
        const finalPool = orderedPool.length > 0 ? orderedPool : basePool;

        const dailyTargetTotal = Math.max(40, Math.min(250, Math.round(minsBudget * 7.5)));
        const longCount = finalPool.filter((s) => s.ayahs.length >= 40).length;
        const perLongMin =
          longCount > 0 ? Math.max(50, Math.round(dailyTargetTotal / longCount)) : 20;

        const minsPerSurah = Math.max(1, Math.floor(minsBudget / Math.max(1, finalPool.length)));

        return finalPool
          .map((s) => {
            const cap = Math.min(
              s.ayahs.length,
              Math.max(1, getMemorizedCapForSurah(s) || s.ayahs.length)
            );
            const cur = s.reciteIndex || 0;
            const startIdx = cur >= cap ? 0 : cur;
            const available = Math.max(0, cap - startIdx);
            const desiredCount =
              s.ayahs.length >= 40 ? perLongMin : Math.min(available, s.ayahs.length);
            return {
              surah: s,
              startIdx,
              count: Math.min(available, desiredCount),
              minutes: minsPerSurah,
            };
          })
          .filter((sl) => sl.count > 0);
      };

      const reciteSlices = useRecite ? buildSlicesForMinutes(reciteMins) : [];

      return {
        fullSurahs,
        totalMemAyahs,
        hardMins,
        reciteMins,
        memMins,
        reciteSlices,
        recommendedMemSurah,
        buildSlicesForMinutes,
      };
    }, [surahs, hardAyahs.length, totalMinutes, selectedModes]);

    const phases = useMemo(() => {
      const list: {
        id: 0 | 1 | 2;
        title: string;
        mins: number;
        action: () => void;
        detail: string;
      }[] = [];

      if (
        ((selectedModes.hard && hardAyahs.length > 0) ||
          (selectedModes.hardLinks && hardLinksCount > 0)) &&
        summary.hardMins > 0
      ) {
        const bothLabel =
          selectedModes.hard && hardAyahs.length > 0 && selectedModes.hardLinks && hardLinksCount > 0
            ? 'الآيات الصعبة والربط'
            : selectedModes.hardLinks && hardLinksCount > 0
            ? 'الربط الصعب'
            : 'الآيات الصعبة';
        list.push({
          id: 0,
          title: bothLabel,
          mins: summary.hardMins,
          action: () => {
            if (selectedModes.hardLinks && (!selectedModes.hard || hardAyahs.length === 0) && onGoHardLinks) {
              onGoHardLinks();
            } else {
              onGoHardAyahs();
            }
          },
          detail: `${hardAyahs.length} آية صعبة • ${hardLinksCount} ربط صعب`,
        });
      }

      if (selectedModes.recite && summary.reciteMins > 0) {
        const sliceSummary =
          summary.reciteSlices.length > 1
            ? `موزع على ${summary.reciteSlices.length} سور (${summary.reciteSlices
                .map((sl) => `${sl.surah.name.replace('سورة ', '')}: ${sl.count} آيات`)
                .join(' • ')})`
            : summary.reciteSlices[0]
            ? `${summary.reciteSlices[0].surah.name} (من آية ${summary.reciteSlices[0].startIdx + 1})`
            : 'اختر سورة للتسميع';

        list.push({
          id: 1,
          title: 'التسميع الموزع على المحفوظ',
          mins: summary.reciteMins,
          action: () =>
            summary.reciteSlices.length > 0 && onGoMultiSurahRecite(summary.reciteSlices),
          detail: sliceSummary,
        });
      }

      if (selectedModes.memorize && summary.memMins > 0) {
        list.push({
          id: 2,
          title: 'الحفظ الجديد',
          mins: summary.memMins,
          action: () =>
            summary.recommendedMemSurah && onGoMemorizeSurah(summary.recommendedMemSurah),
          detail: summary.recommendedMemSurah
            ? `${summary.recommendedMemSurah.name} (من الآية ${(summary.recommendedMemSurah.currentIndex || 0) + 1})`
            : 'اختر سورة للحفظ',
        });
      }

      return list.map((item, idx) => ({
        ...item,
        title: `${idx + 1}. ${item.title}`,
      }));
    }, [summary, hardAyahs.length, hardLinksCount, selectedModes]);

    useImperativeHandle(ref, () => ({
      getRemainingSeconds: () => secondsLeft,
      getActivePhase: () => activePhase,
      continueReciteWithRemainingTime: () => {
        const remMins = Math.max(2, Math.round(secondsLeft / 60));
        return summary.buildSlicesForMinutes(remMins);
      },
      redirectRemainingTimeToMemorizeOrHard: (target: 'memorize' | 'hard') => {
        const targetPhaseId: 0 | 2 = target === 'hard' && summary.hardMins > 0 ? 0 : 2;
        const baseSecs = (targetPhaseId === 0 ? summary.hardMins : summary.memMins) * 60;
        setActivePhase(targetPhaseId);
        setSecondsLeft(baseSecs + secondsLeft);
        setPaused(false);
        if (targetPhaseId === 0) onGoHardAyahs();
        else if (summary.recommendedMemSurah) onGoMemorizeSurah(summary.recommendedMemSurah);
      },
      startExtraTime: (mode, minutes) => {
        const mins = Math.max(1, minutes);
        if (mode === 'distributed') {
          applyMinutes(mins);
          const first = phases[0];
          if (first) {
            setActivePhase(first.id);
            setSecondsLeft(Math.max(60, Math.round((mins / phases.length) * 60)));
            setPaused(false);
            first.action();
          }
          return;
        }
        const phaseMap: Record<'hard' | 'recite' | 'memorize', 0 | 1 | 2> = {
          hard: 0,
          recite: 1,
          memorize: 2,
        };
        const targetId = phaseMap[mode];
        setActivePhase(targetId);
        setSecondsLeft(mins * 60);
        setPaused(false);
        if (targetId === 0) onGoHardAyahs();
        else if (targetId === 1) {
          const sl = summary.buildSlicesForMinutes(mins, false);
          if (sl.length > 0) onGoMultiSurahRecite(sl);
        } else if (summary.recommendedMemSurah) {
          onGoMemorizeSurah(summary.recommendedMemSurah);
        }
      },
    }));

    useEffect(() => {
      if (activePhase === null || paused) return;
      const id = window.setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev > 1) return prev - 1;
          const curIdx = phases.findIndex((p) => p.id === activePhase);
          const nextP = curIdx >= 0 && curIdx + 1 < phases.length ? phases[curIdx + 1] : null;
          onPhaseTimeUp?.(activePhase, nextP ? nextP.id : null);
          if (nextP) {
            setActivePhase(nextP.id);
            nextP.action();
            return nextP.mins * 60;
          }
          setActivePhase(null);
          return 0;
        });
      }, 1000);
      return () => window.clearInterval(id);
    }, [activePhase, paused, phases, onPhaseTimeUp]);

    const formatMMSS = (sec: number) => {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    const currentPhaseObj = phases.find((p) => p.id === activePhase);

    useEffect(() => {
      if (activePhase !== null && !currentPhaseObj) {
        setActivePhase(null);
        setSecondsLeft(0);
        setPaused(false);
      }
    }, [activePhase, currentPhaseObj]);

    return (
      <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/40 border border-emerald-500/30 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-300">
              <BookOpen className="w-4 h-4" />
              <span>منظم وقت الجلسة (توزيع التسميع على كل المحفوظ)</span>
              <HelpTip
                title="منظم وقت الجلسة"
                text="يوزع وقت جلستك تلقائياً بين الآيات الصعبة، الربط، التسميع، والحفظ الجديد. اضغط «ابدأ الجلسة» أو بدّل بين الأقسام بحرية."
              />
            </div>
          </div>

          <div data-tour="planner-duration" className="flex flex-wrap items-center gap-1.5">
            {[30, 45, 60, 90].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => applyMinutes(m)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  totalMinutes === m
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-950 text-slate-400 border border-slate-800'
                }`}
              >
                {m} د
              </button>
            ))}

            <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => applyMinutes(totalMinutes - 1)}
                className="px-2 py-1 text-xs font-bold text-slate-300 hover:bg-slate-800"
                title="نقص دقيقة"
              >
                -1
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={300}
                value={minutesDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setMinutesDraft(raw);
                  const n = Number(raw);
                  if (Number.isFinite(n) && n >= 1 && n <= 300) {
                    setTotalMinutes(Math.round(n));
                  }
                }}
                onBlur={() => applyMinutes(Number(minutesDraft))}
                className="w-14 bg-transparent py-1 text-center text-xs font-bold text-white focus:outline-none"
                title="اكتب عدد الدقائق (مثلاً 65)"
              />
              <button
                type="button"
                onClick={() => applyMinutes(totalMinutes + 1)}
                className="px-2 py-1 text-xs font-bold text-emerald-300 hover:bg-slate-800"
                title="زود دقيقة"
              >
                +1
              </button>
            </div>
          </div>
        </div>

        {/* Mode selection */}
        {activePhase === null && (
          <div data-tour="planner-modes" className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400 font-semibold">اختر أقسام الجلسة:</span>
            <button
              type="button"
              onClick={() => toggleMode('hard')}
              className={`px-3 py-1.5 rounded-xl font-bold border transition ${
                selectedModes.hard
                  ? 'bg-rose-500/20 text-rose-200 border-rose-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              {selectedModes.hard ? '✓ ' : ''}الآيات الصعبة ({hardAyahs.length})
            </button>
            <button
              type="button"
              onClick={() => toggleMode('hardLinks')}
              className={`px-3 py-1.5 rounded-xl font-bold border transition ${
                selectedModes.hardLinks
                  ? 'bg-indigo-500/20 text-indigo-200 border-indigo-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              {selectedModes.hardLinks ? '✓ ' : ''}الربط الصعب
            </button>
            <button
              type="button"
              onClick={() => toggleMode('recite')}
              className={`px-3 py-1.5 rounded-xl font-bold border transition ${
                selectedModes.recite
                  ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              {selectedModes.recite ? '✓ ' : ''}التسميع
            </button>
            <button
              type="button"
              onClick={() => toggleMode('memorize')}
              className={`px-3 py-1.5 rounded-xl font-bold border transition ${
                selectedModes.memorize
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              {selectedModes.memorize ? '✓ ' : ''}الحفظ الجديد
            </button>
            <button
              type="button"
              onClick={() =>
                setSelectedModes({ hard: true, hardLinks: true, recite: true, memorize: true })
              }
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200"
            >
              الكل
            </button>
          </div>
        )}

        {activePhase !== null && currentPhaseObj ? (
          <div className="space-y-3">
            {/* Session Phase Switcher Tabs */}
            <div className="flex flex-wrap gap-1.5 bg-slate-950/80 p-1.5 rounded-xl border border-slate-800">
              {[
                {
                  id: 'hard-ayahs',
                  label: `الآيات الصعبة (${hardAyahs.length})`,
                  active: activePhase === 0,
                  onClick: () => {
                    if (hardAyahs.length > 0) {
                      setActivePhase(0);
                      setSecondsLeft((summary.hardMins || 10) * 60);
                    }
                    onGoHardAyahs();
                  },
                },
                {
                  id: 'hard-links',
                  label: `الربط الصعب (${hardLinksCount})`,
                  active: false,
                  onClick: () => {
                    if (onGoHardLinks) onGoHardLinks();
                    else onGoHardAyahs();
                  },
                },
                {
                  id: 'recite',
                  label: 'التسميع',
                  active: activePhase === 1,
                  onClick: () => {
                    const p = phases.find((x) => x.id === 1);
                    setActivePhase(1);
                    setSecondsLeft((p?.mins || summary.reciteMins || 15) * 60);
                    if (p) p.action();
                    else {
                      const sl = summary.buildSlicesForMinutes(summary.reciteMins || 15, false);
                      if (sl.length > 0) onGoMultiSurahRecite(sl);
                    }
                  },
                },
                {
                  id: 'memorize',
                  label: 'الحفظ',
                  active: activePhase === 2,
                  onClick: () => {
                    const p = phases.find((x) => x.id === 2);
                    setActivePhase(2);
                    setSecondsLeft((p?.mins || summary.memMins || 20) * 60);
                    if (p) p.action();
                    else if (summary.recommendedMemSurah) onGoMemorizeSurah(summary.recommendedMemSurah);
                  },
                },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={t.onClick}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${
                    t.active
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-4 rounded-xl bg-slate-950/85 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Clock className="w-5 h-5 text-emerald-400 animate-pulse" />
                <div>
                  <div className="text-xs text-emerald-300 font-bold">
                    {currentPhaseObj.title} {paused ? '(متوقف مؤقتاً)' : ''}
                  </div>
                  <div className="text-[11px] text-slate-400">{currentPhaseObj.detail}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-between md:justify-end">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xl font-extrabold text-white px-2">
                    {formatMMSS(secondsLeft)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPaused((p) => !p)}
                    className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                    title={paused ? 'استئناف' : 'إيقاف مؤقت'}
                  >
                    {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePhase(null);
                      setSecondsLeft(0);
                      setPaused(false);
                    }}
                    className="p-2 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-300"
                    title="إعادة ضبط الخطة"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={currentPhaseObj.action}
                    className="flex-1 sm:flex-initial px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white text-center"
                  >
                    افتح القسم
                  </button>
                  {phases.findIndex((p) => p.id === activePhase) < phases.length - 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const curIdx = phases.findIndex((p) => p.id === activePhase);
                        const nextP = phases[curIdx + 1];
                        if (!nextP) return;
                        const remainingCount = phases.length - (curIdx + 1);
                        const bonusPerPhase = Math.floor(secondsLeft / Math.max(1, remainingCount));
                        setActivePhase(nextP.id);
                        setSecondsLeft(nextP.mins * 60 + bonusPerPhase);
                        setPaused(false);
                        nextP.action();
                      }}
                      className="flex-1 sm:flex-initial px-3 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 text-xs font-bold text-center"
                      title="تخطي هذا القسم وتوزيع وقته على الأقسام المتبقية"
                    >
                      تخطي القسم ⏭️
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActivePhase(null);
                      setSecondsLeft(0);
                      setPaused(false);
                      onEndSession?.();
                    }}
                    className="flex-1 sm:flex-initial px-3 py-2 rounded-lg bg-rose-600/25 hover:bg-rose-600/40 text-rose-200 border border-rose-500/40 text-xs font-extrabold text-center"
                  >
                    إنهاء الجلسة
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div data-tour="planner-start" className="space-y-3">
            {phases.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const first = phases[0];
                  setActivePhase(first.id);
                  setSecondsLeft(first.mins * 60);
                  setPaused(false);
                  first.action();
                }}
                className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-sm shadow-lg shadow-emerald-900/30 flex items-center justify-center gap-2 transition"
              >
                <Play className="w-4 h-4 fill-current" />
                ابدأ الجلسة ({totalMinutes} دقيقة):{' '}
                {phases.map((p) => p.title.replace(/^\d+\.\s*/, '')).join(' ← ')}
              </button>
            )}
            <div
              className={`grid grid-cols-1 gap-2.5 ${
                phases.length === 1
                  ? 'md:grid-cols-1'
                  : phases.length === 2
                  ? 'md:grid-cols-2'
                  : 'md:grid-cols-3'
              }`}
            >
              {phases.map((p) => (
                <div
                  key={p.id}
                  onClick={() => {
                    setActivePhase(p.id);
                    setSecondsLeft(p.mins * 60);
                    setPaused(false);
                    p.action();
                  }}
                  className="cursor-pointer p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-emerald-500/40 transition flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">{p.title}</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-bold">
                      {p.mins} دقيقة
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{p.detail}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }
);
