import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Layers,
  Lightbulb,
  Mic,
  Minus,
  PenLine,
  Plus,
  Repeat,
  Shuffle,
  Square,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  getSavedReciter,
  playQuranAyah,
  QURAN_RECITERS,
  setSavedReciter,
  stopQuranAudio,
  type QuranReciterId,
} from '../../utils/quranAudio';
import { compareRecallText, stripTashkeel, type WordDiffItem } from '../../utils/textMatch';

interface AyahThreeStageDrillProps {
  surahName: string;
  surahNumber?: number;
  ayahNumber?: number;
  ayahNumberLabel?: string;
  ayahText: string;
  initialReps?: number;
  isHard?: boolean;
  canLinkWithPrev?: boolean;
  onMarkHard?: () => Promise<void> | void;
  onComplete: (wantsLink?: boolean) => Promise<void> | void;
  onCancel?: () => void;
}

function getCleanWords(ayahText: string): string[] {
  const rawTokens = ayahText.trim().split(/\s+/).filter(Boolean);
  const words: string[] = [];
  let pendingPrefix = '';
  for (const tok of rawTokens) {
    if (stripTashkeel(tok).length === 0) {
      if (words.length > 0) {
        words[words.length - 1] += ' ' + tok;
      } else {
        pendingPrefix = pendingPrefix ? `${pendingPrefix} ${tok}` : tok;
      }
    } else {
      words.push(pendingPrefix ? `${pendingPrefix} ${tok}` : tok);
      pendingPrefix = '';
    }
  }
  return words;
}

const WAQF_STOP_REGEX = /[\u06D6\u06D7\u06D8\u06DA\u06DB]/;

function getSmartDefaultChunkLength(words: string[], startIndex: number): number {
  const remaining = words.length - startIndex;
  if (remaining <= 0) return 1;
  if (remaining <= 7) return remaining;

  const maxScanEnd = Math.min(words.length - 1, startIndex + 10);
  for (let i = startIndex + 2; i <= maxScanEnd; i++) {
    if (WAQF_STOP_REGEX.test(words[i])) {
      const len = i - startIndex + 1;
      const leftAfter = words.length - (i + 1);
      if (leftAfter > 0 && leftAfter <= 2) {
        return remaining;
      }
      return len;
    }
  }
  return Math.min(5, remaining);
}

function renderLetterDiff(expectedWord: string, typedWord: string) {
  const exp = stripTashkeel(expectedWord);
  const typ = stripTashkeel(typedWord);
  const maxLen = Math.max(exp.length, typ.length);
  const chars: { ch: string; ok: boolean }[] = [];
  for (let i = 0; i < maxLen; i++) {
    const tCh = typ[i];
    const eCh = exp[i];
    if (tCh === undefined) {
      chars.push({ ch: 'ـ', ok: false });
    } else {
      chars.push({ ch: tCh, ok: tCh === eCh });
    }
  }
  return (
    <span className="inline-flex px-1.5 py-0.5 rounded bg-slate-900 border border-rose-500/40">
      {chars.map((c, idx) => (
        <span key={idx} className={c.ok ? 'text-emerald-300' : 'text-rose-400 font-bold underline'}>
          {c.ch}
        </span>
      ))}
    </span>
  );
}

export function AyahThreeStageDrill({
  surahName,
  surahNumber,
  ayahNumber,
  ayahNumberLabel,
  ayahText,
  initialReps = 5,
  isHard = false,
  canLinkWithPrev = false,
  onMarkHard,
  onComplete,
  onCancel,
}: AyahThreeStageDrillProps) {
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [reciter, setReciter] = useState<QuranReciterId>(() => getSavedReciter());
  const [repeatProgress, setRepeatProgress] = useState<{ cur: number; total: number } | null>(null);

  useEffect(() => {
    return () => stopQuranAudio();
  }, []);
  const allWords = useMemo(() => getCleanWords(ayahText), [ayahText]);
  const wordCount = allWords.length;

  const [targetReps, setTargetReps] = useState(initialReps);
  const [linkReps, setLinkReps] = useState(3);
  const [chunkMode, setChunkMode] = useState(wordCount > 7);
  const [segmentStart, setSegmentStart] = useState(0);
  const [segmentStarts, setSegmentStarts] = useState<number[]>([0]);
  const [segmentWordCount, setSegmentWordCount] = useState(() =>
    getSmartDefaultChunkLength(allWords, 0)
  );
  const [completedSegmentsCount, setCompletedSegmentsCount] = useState(0);
  const [linkingMode, setLinkingMode] = useState<'none' | 'local' | 'full'>('none');
  const linkingChunksMode = linkingMode !== 'none';
  const isLongAyah = wordCount > 20;

  const [mistakeClicks, setMistakeClicks] = useState(0);

  const remainingWords = Math.max(1, wordCount - segmentStart);
  const effectiveChunkCount = chunkMode ? Math.min(segmentWordCount, remainingWords) : wordCount;
  const segmentEnd = chunkMode ? Math.min(wordCount, segmentStart + effectiveChunkCount) : wordCount;

  const localLinkStartIdx = useMemo(() => {
    if (!isLongAyah || completedSegmentsCount <= 0) return 0;
    const prevStart = segmentStarts[Math.max(0, completedSegmentsCount - 1)] ?? 0;
    if (segmentEnd - prevStart >= 14) return prevStart;
    return segmentStarts[Math.max(0, completedSegmentsCount - 2)] ?? 0;
  }, [isLongAyah, completedSegmentsCount, segmentStarts, segmentEnd]);

  const activeLinkStart = linkingMode === 'full' ? 0 : localLinkStartIdx;

  const activeText = useMemo(() => {
    if (!chunkMode) return ayahText.trim();
    if (linkingChunksMode) {
      return allWords.slice(activeLinkStart, segmentEnd).join(' ');
    }
    return allWords.slice(segmentStart, segmentEnd).join(' ');
  }, [chunkMode, linkingChunksMode, allWords, activeLinkStart, segmentStart, segmentEnd, ayahText]);

  const activeWordCount = useMemo(() => getCleanWords(activeText).length, [activeText]);

  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const [stage3Tab, setStage3Tab] = useState<'mic' | 'picker' | 'typing'>('picker');
  const [writeReps, setWriteReps] = useState(1);
  const [tapCount, setTapCount] = useState(0);
  const [typeCount, setTypeCount] = useState(0);
  const [typedInput, setTypedInput] = useState('');
  const [errorDiff, setErrorDiff] = useState<WordDiffItem[] | null>(null);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [saving, setSaving] = useState(false);
  const [awaitingConfirm, setAwaitingConfirm] = useState(false);

  // Word-order picker state
  const activeWords = useMemo(() => getCleanWords(activeText), [activeText]);
  const [shuffledPool, setShuffledPool] = useState<{ id: number; word: string; used: boolean }[]>([]);
  const [pickedCount, setPickedCount] = useState(0);
  const [pickerWrongId, setPickerWrongId] = useState<number | null>(null);
  const [pickerWrongStreak, setPickerWrongStreak] = useState(0);

  const initWordPicker = (words: string[]) => {
    const items = words.map((word, id) => ({ id, word, used: false }));
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    setShuffledPool(items);
    setPickedCount(0);
    setPickerWrongId(null);
    setPickerWrongStreak(0);
  };

  useEffect(() => {
    initWordPicker(activeWords);
  }, [activeWords, stage]);

  useEffect(() => {
    setChunkMode(wordCount > 7);
    setSegmentStart(0);
    setSegmentStarts([0]);
    setSegmentWordCount(getSmartDefaultChunkLength(allWords, 0));
    setCompletedSegmentsCount(0);
    setLinkingMode('none');
    setStage(1);
    setTapCount(0);
    setTypeCount(0);
    setTypedInput('');
    setErrorDiff(null);
    setWrongAttempts(0);
    setMistakeClicks(0);
    setAwaitingConfirm(false);
  }, [ayahText, wordCount, allWords]);

  const resetStageCounters = (nextStage: 1 | 2 | 3 = 1) => {
    setStage(nextStage);
    setTapCount(0);
    setTypeCount(0);
    setTypedInput('');
    setErrorDiff(null);
    setWrongAttempts(0);
    setAwaitingConfirm(false);
  };

  const advanceToNextSegment = (nextStart: number, nextCompletedCount: number) => {
    setSegmentStart(nextStart);
    setSegmentStarts((prev) =>
      prev.includes(nextStart) ? prev : [...prev, nextStart]
    );
    setSegmentWordCount(getSmartDefaultChunkLength(allWords, nextStart));
    setCompletedSegmentsCount(nextCompletedCount);
    setLinkingMode('none');
    resetStageCounters(1);
  };

  const activeReps = linkingChunksMode ? linkReps : targetReps;

  const handleTapCircle = () => {
    const next = tapCount + 1;
    if (next >= activeReps) {
      setTapCount(0);
      setStage((s) => (s === 1 ? 2 : 3));
    } else {
      setTapCount(next);
    }
  };

  const handleGoBackStage = () => {
    setTapCount(0);
    setTypeCount(0);
    setTypedInput('');
    setErrorDiff(null);
    setWrongAttempts(0);
    setStage((s) => (s === 3 ? 2 : 1));
  };

  const checkMatch = (value: string) => {
    const diff = compareRecallText(activeText, value, true);
    const isMatch =
      stripTashkeel(activeText) === stripTashkeel(value) ||
      (diff.items.length > 0 && diff.items.every((x) => x.status === 'match'));
    return { diff, isMatch };
  };

  const finishCurrentSegmentOrAyah = () => {
    if (!chunkMode) {
      setAwaitingConfirm(true);
      return;
    }

    if (linkingMode === 'full') {
      setAwaitingConfirm(true);
      return;
    }

    if (linkingMode === 'local') {
      if (segmentEnd < wordCount) {
        advanceToNextSegment(segmentEnd, completedSegmentsCount + 1);
      } else if (activeLinkStart > 0) {
        // Finished final local link on a long ayah -> do one final full-ayah link (0..wordCount)
        setLinkingMode('full');
        resetStageCounters(1);
      } else {
        setAwaitingConfirm(true);
      }
      return;
    }

    if (completedSegmentsCount > 0) {
      setLinkingMode('local');
      resetStageCounters(1);
    } else if (segmentEnd < wordCount) {
      advanceToNextSegment(segmentEnd, 1);
    } else {
      setAwaitingConfirm(true);
    }
  };

  const advanceTypingSuccess = async () => {
    const next = typeCount + 1;
    setTypeCount(next);
    setTypedInput('');
    setErrorDiff(null);
    setWrongAttempts(0);

    if (next < writeReps) return;
    finishCurrentSegmentOrAyah();
  };

  const handlePickWord = (poolItem: { id: number; word: string; used: boolean }) => {
    if (poolItem.used) return;
    const expectedWord = activeWords[pickedCount] || '';
    if (stripTashkeel(poolItem.word) === stripTashkeel(expectedWord)) {
      setShuffledPool((prev) =>
        prev.map((x) => (x.id === poolItem.id ? { ...x, used: true } : x))
      );
      const nextPicked = pickedCount + 1;
      setPickedCount(nextPicked);
      setPickerWrongId(null);
      setPickerWrongStreak(0);
      if (nextPicked >= activeWords.length) {
        finishCurrentSegmentOrAyah();
      }
    } else {
      setPickerWrongId(poolItem.id);
      setPickerWrongStreak((s) => s + 1);
    }
  };

  const handleTypingChange = async (value: string) => {
    setTypedInput(value);
    if (!value.trim() || saving) return;
    const { isMatch } = checkMatch(value);
    if (isMatch) {
      await advanceTypingSuccess();
    }
  };

  const handleTypingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedInput.trim() || saving) return;

    const { diff, isMatch } = checkMatch(typedInput);

    if (isMatch) {
      await advanceTypingSuccess();
    } else {
      setErrorDiff(diff.items);
      setWrongAttempts((w) => w + 1);
    }
  };

  return (
    <div className="bg-slate-900/85 border border-emerald-500/30 rounded-2xl p-5 sm:p-6 space-y-5 max-w-2xl mx-auto">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
        <div>
          <span className="text-sm font-bold text-emerald-300">{surahName}</span>
          {ayahNumberLabel && (
            <span className="text-xs text-slate-400 mr-2">({ayahNumberLabel})</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {surahNumber && ayahNumber && (
            <div data-tour="drill-audio" className="flex flex-wrap items-center gap-1.5">
              <select
                value={reciter}
                onChange={(e) => {
                  const next = e.target.value as QuranReciterId;
                  setReciter(next);
                  setSavedReciter(next);
                  if (audioPlaying) {
                    stopQuranAudio();
                    setAudioPlaying(false);
                    setRepeatProgress(null);
                  }
                }}
                aria-label="اختر القارئ"
                className="bg-slate-950 border border-slate-800 rounded-xl px-2 py-1.5 text-xs font-bold text-emerald-300 focus:outline-none focus:border-emerald-500"
              >
                {QURAN_RECITERS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} ({r.subtitle})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  if (audioPlaying) {
                    stopQuranAudio();
                    setAudioPlaying(false);
                    setRepeatProgress(null);
                  } else {
                    playQuranAyah({
                      surahNumber,
                      ayahNumber,
                      reciter,
                      repeatCount: 1,
                      onStateChange: (playing) => {
                        setAudioPlaying(playing);
                        if (!playing) setRepeatProgress(null);
                      },
                    });
                  }
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition ${
                  audioPlaying && !repeatProgress
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {audioPlaying ? <Square className="w-3 h-3" /> : <Volume2 className="w-3.5 h-3.5" />}
                {audioPlaying
                  ? repeatProgress
                    ? `إيقاف (${repeatProgress.cur}/${repeatProgress.total})`
                    : 'إيقاف'
                  : chunkMode
                  ? 'الآية كاملة'
                  : 'استماع'}
              </button>

              {chunkMode && !audioPlaying && wordCount > 0 && (
                <button
                  type="button"
                  title="تشغيل المقطع الحالي فقط ويتوقف تلقائياً عند نهايته"
                  onClick={() => {
                    const startR = linkingChunksMode ? activeLinkStart / wordCount : segmentStart / wordCount;
                    const endR = segmentEnd / wordCount;
                    playQuranAyah({
                      surahNumber,
                      ayahNumber,
                      reciter,
                      repeatCount: 1,
                      startRatio: startR,
                      endRatio: endR,
                      onStateChange: (playing) => {
                        setAudioPlaying(playing);
                        if (!playing) setRepeatProgress(null);
                      },
                    });
                  }}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 transition"
                >
                  <Volume2 className="w-3.5 h-3.5" /> المقطع الحالي
                </button>
              )}

              {!audioPlaying && (
                <>
                  <button
                    type="button"
                    title="ترديد تلقائي 3 مرات مع فاصل زمني"
                    onClick={() => {
                      playQuranAyah({
                        surahNumber,
                        ayahNumber,
                        reciter,
                        repeatCount: 3,
                        pauseMs: 2800,
                        onStateChange: (playing, cur, total) => {
                          setAudioPlaying(playing);
                          setRepeatProgress(
                            playing && cur && total ? { cur, total } : null
                          );
                        },
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 transition"
                  >
                    <Repeat className="w-3 h-3" /> 3×
                  </button>
                  <button
                    type="button"
                    title="ترديد تلقائي 5 مرات مع فاصل زمني"
                    onClick={() => {
                      playQuranAyah({
                        surahNumber,
                        ayahNumber,
                        reciter,
                        repeatCount: 5,
                        pauseMs: 2800,
                        onStateChange: (playing, cur, total) => {
                          setAudioPlaying(playing);
                          setRepeatProgress(
                            playing && cur && total ? { cur, total } : null
                          );
                        },
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 transition"
                  >
                    <Repeat className="w-3 h-3" /> 5×
                  </button>
                </>
              )}
            </div>
          )}
          {onMarkHard && (
            <button
              type="button"
              data-tour="drill-hard-btn"
              onClick={async () => {
                const next = mistakeClicks + 1;
                setMistakeClicks(next);
                if (next >= 2) {
                  await onMarkHard();
                }
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 border transition ${
                isHard || mistakeClicks >= 2
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  : mistakeClicks === 1
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-slate-950 hover:bg-rose-500/15 text-slate-300 hover:text-rose-300 border-slate-800'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5" />
              {isHard || mistakeClicks >= 2
                ? 'في الآيات الصعبة ✓'
                : `صعبة (${mistakeClicks}/2)`}
            </button>
          )}

          <div data-tour="drill-reps-stepper" className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1">
            <span className="text-xs text-slate-400">الحفظ:</span>
            <button
              type="button"
              onClick={() => setTargetReps((n) => Math.max(1, n - 1))}
              className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="font-bold text-xs text-emerald-300 w-4 text-center">{targetReps}</span>
            <button
              type="button"
              onClick={() => setTargetReps((n) => Math.min(20, n + 1))}
              className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {chunkMode && (
            <div className="flex items-center gap-1.5 bg-slate-950 border border-amber-500/30 rounded-xl px-2.5 py-1">
              <span className="text-xs text-amber-300">الربط:</span>
              <button
                type="button"
                onClick={() => setLinkReps((n) => Math.max(1, n - 1))}
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="font-bold text-xs text-amber-300 w-4 text-center">{linkReps}</span>
              <button
                type="button"
                onClick={() => setLinkReps((n) => Math.min(20, n + 1))}
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Long Ayah Dynamic Chunking Bar */}
      {wordCount > 5 && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setChunkMode((m) => !m);
              setSegmentStart(0);
              setSegmentStarts([0]);
              setSegmentWordCount(getSmartDefaultChunkLength(allWords, 0));
              setCompletedSegmentsCount(0);
              setLinkingMode('none');
              resetStageCounters(1);
            }}
            className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition ${
              chunkMode
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {chunkMode
              ? `تقسيم مرن (${wordCount} كلمة)`
              : `تقسيم الآية (${wordCount} كلمة)`}
          </button>

          {chunkMode && (
            <div className="flex flex-wrap items-center gap-2">
              {!linkingChunksMode && (
                <>
                  <span className="text-slate-400">كلمات المقطع:</span>
                  <button
                    type="button"
                    disabled={effectiveChunkCount <= 1}
                    onClick={() => {
                      setSegmentWordCount(Math.max(1, effectiveChunkCount - 1));
                      resetStageCounters(1);
                    }}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="font-bold text-indigo-300 min-w-[1.5rem] text-center">
                    {effectiveChunkCount}
                  </span>
                  <button
                    type="button"
                    disabled={effectiveChunkCount >= remainingWords}
                    onClick={() => {
                      setSegmentWordCount(Math.min(remainingWords, effectiveChunkCount + 1));
                      resetStageCounters(1);
                    }}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </>
              )}
              <span className="text-emerald-300 font-bold mr-1">
                {linkingChunksMode
                  ? `ربط من البداية (${segmentEnd}/${wordCount} كلمة)`
                  : `مقطع ${completedSegmentsCount + 1} (${effectiveChunkCount} كلمة • متبقي ${remainingWords - effectiveChunkCount})`}
              </span>
            </div>
          )}
        </div>
      )}

      {linkingChunksMode && (
        <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs font-bold text-amber-300 text-center">
          {linkingMode === 'full'
            ? `🔗 الربط الشامل الأخير: احفظ الآية كاملة من البداية حتى النهاية (${activeWordCount} كلمة)`
            : isLongAyah && activeLinkStart > 0
            ? `🔗 ربط قريب (النافذة الذكية): اربط المقاطع الأخيرة معاً (${activeWordCount} كلمة) قبل الربط الشامل`
            : `🔗 مرحلة الربط: احفظ المقاطع السابقة مع المقطع الجديد متصلة (${activeWordCount} كلمة)`}
        </div>
      )}

      {/* Stage Stepper */}
      <div data-tour="drill-stages" className="grid grid-cols-3 gap-2 text-xs text-center">
          {[
            { id: 1, label: '1. قراءة بالنظر', icon: Eye },
            { id: 2, label: '2. تكرار غيباً', icon: EyeOff },
            { id: 3, label: '3. تثبيت واختبار', icon: PenLine },
          ].map((st) => {
            const Icon = st.icon;
            const active = stage === st.id;
            const done = stage > st.id;
            return (
              <div
                key={st.id}
                className={`py-2 px-2 rounded-xl border font-semibold flex items-center justify-center gap-1.5 ${
                  done
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : active
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-slate-950/60 border-slate-800 text-slate-500'
                }`}
              >
                {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
                <span>{st.label}</span>
              </div>
            );
          })}
        </div>

      {/* STAGE 1: Visible + Circular Counter */}
      {stage === 1 && (
        <div className="space-y-5 text-center">
          <div className="p-5 rounded-xl bg-slate-950/80 border border-emerald-500/20">
            <p className="font-quran text-2xl sm:text-3xl text-emerald-100 leading-loose">
              {activeText}
            </p>
          </div>
          <p className="text-xs text-slate-300">
            اقرأ {chunkMode ? 'هذا المقطع' : 'الآية'} وأنت تنظر{' '}
            <strong className="text-emerald-300">{activeReps} مرات</strong> واضغط داخل الدائرة:
          </p>
          <button
            type="button"
            data-tour="drill-counter-circle"
            onClick={handleTapCircle}
            className="w-40 h-40 mx-auto rounded-full border-4 border-emerald-500/60 bg-slate-950 hover:border-emerald-400 active:scale-95 transition flex flex-col items-center justify-center shadow-xl"
          >
            <span className="text-4xl font-extrabold text-white">
              {tapCount} / {activeReps}
            </span>
            <span className="text-[11px] text-emerald-400 mt-1">اضغط هنا</span>
          </button>
        </div>
      )}

      {/* STAGE 2: Hidden + Circular Counter + Back Button */}
      {stage === 2 && (
        <div className="space-y-5 text-center">
          <div className="p-5 rounded-xl bg-slate-950/50 border border-dashed border-slate-700 text-slate-500 text-sm">
            {linkingChunksMode
              ? 'مقطع الربط مخفي'
              : chunkMode
              ? 'المقطع مخفي'
              : 'الآية مخفية'}{' '}
            الآن — قلها غيباً {activeReps} مرات
          </div>
          <button
            type="button"
            data-tour="drill-counter-circle"
            onClick={handleTapCircle}
            className="w-40 h-40 mx-auto rounded-full border-4 border-amber-500/60 bg-slate-950 hover:border-amber-400 active:scale-95 transition flex flex-col items-center justify-center shadow-xl"
          >
            <span className="text-4xl font-extrabold text-white">
              {tapCount} / {activeReps}
            </span>
            <span className="text-[11px] text-amber-400 mt-1">قلتُها غيباً</span>
          </button>
          <button
            type="button"
            onClick={handleGoBackStage}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            نسيت؟ رجوع للقراءة بالنظر
          </button>
        </div>
      )}

      {/* EXPLICIT CONFIRMATION GATE BEFORE SAVING AYAH */}
      {awaitingConfirm ? (
        <div className="p-6 rounded-2xl bg-slate-950/85 border border-emerald-500/40 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
          <h4 className="text-base sm:text-lg font-extrabold text-white">
            هل تأكدت أنك حفظت هذه الآية جيداً؟
          </h4>
          <p className="text-xs text-slate-400">
            لن تُسجّل الآية كمحفوظة إلا بعد ضغطك على زر التأكيد بالأسفل، وإذا أردت إعادتها ستبدأ من نفس الآية.
          </p>
          <div className="flex flex-col gap-2.5 pt-2">
            {canLinkWithPrev ? (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await onComplete(true);
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-extrabold text-sm text-white"
                >
                  {saving ? 'جاري الحفظ...' : '🔗 نعم، حفظتها — ابدأ الربط مع ما قبلها الآن'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await onComplete(false);
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-500/40 disabled:opacity-50 font-bold text-xs sm:text-sm"
                >
                  ⏭️ نعم، حفظتها — أكمل حفظ الآية التالية بدون ربط
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onComplete(false);
                  } finally {
                    setSaving(false);
                  }
                }}
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-extrabold text-sm text-white"
              >
                {saving ? 'جاري الحفظ...' : '✓ نعم، حفظتها — سجّلها وانتقل للتالية'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setAwaitingConfirm(false);
                setSegmentStart(0);
                setSegmentStarts([0]);
                setSegmentWordCount(getSmartDefaultChunkLength(allWords, 0));
                setCompletedSegmentsCount(0);
                setLinkingMode('none');
                resetStageCounters(1);
              }}
              className="w-full px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
            >
              🔄 لا، أعد التدريب عليها
            </button>
          </div>
        </div>
      ) : stage === 3 && (
        <div className="space-y-4">
          {/* Stage 3 Tabs: Mic (Soon) | Word Picker | Typing */}
          <div className="grid grid-cols-3 gap-1.5 bg-slate-950 p-1.5 rounded-xl border border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setStage3Tab('mic')}
              className={`py-2 px-2 rounded-lg font-bold flex items-center justify-center gap-1 transition ${
                stage3Tab === 'mic'
                  ? 'bg-slate-800 text-amber-300 border border-amber-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Mic className="w-3.5 h-3.5" /> بالصوت (قريباً)
            </button>
            <button
              type="button"
              onClick={() => setStage3Tab('picker')}
              className={`py-2 px-2 rounded-lg font-bold flex items-center justify-center gap-1 transition ${
                stage3Tab === 'picker'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5" /> ترتيب الكلمات
            </button>
            <button
              type="button"
              onClick={() => setStage3Tab('typing')}
              className={`py-2 px-2 rounded-lg font-bold flex items-center justify-center gap-1 transition ${
                stage3Tab === 'typing'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <PenLine className="w-3.5 h-3.5" /> كتابة ({writeReps}×)
            </button>
          </div>

          {/* TAB 1: MIC (COMING SOON) */}
          {stage3Tab === 'mic' && (
            <div className="p-6 rounded-2xl bg-slate-950/75 border border-amber-500/30 text-center space-y-3">
              <Mic className="w-10 h-10 text-amber-400 mx-auto opacity-80" />
              <div className="text-sm font-extrabold text-amber-300">
                ميزة التسميع بالمايك ستُفعّل قريباً!
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                هذه الميزة مقفولة حالياً وسيتم تشغيلها في التحديث القادم لتسمع بصوتك مباشرة. يمكنك الآن استخدام تبويب <strong>«ترتيب الكلمات»</strong> أو <strong>«الكتابة»</strong>.
              </p>
              <button
                type="button"
                onClick={() => setStage3Tab('picker')}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
              >
                انتقل إلى ترتيب الكلمات ←
              </button>
            </div>
          )}

          {/* TAB 2: SHUFFLED WORD PICKER */}
          {stage3Tab === 'picker' && (
            <div className="space-y-4 text-center">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  اضغط الكلمات بالترتيب الصحيح ({pickedCount} / {activeWords.length}):
                </span>
                <button
                  type="button"
                  onClick={() => initWordPicker(activeWords)}
                  className="text-sky-300 hover:underline flex items-center gap-1"
                >
                  <Shuffle className="w-3 h-3" /> إعادة خلط
                </button>
              </div>

              {/* Built sentence so far */}
              <div className="min-h-[68px] p-4 rounded-xl bg-slate-950/85 border border-emerald-500/30 flex flex-wrap justify-center gap-2 font-quran text-2xl">
                {pickedCount === 0 ? (
                  <span className="text-xs font-sans text-slate-500 self-center">
                    اختر أول كلمة من الأسفل لتظهر هنا...
                  </span>
                ) : (
                  activeWords.slice(0, pickedCount).map((w, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-200 border border-emerald-500/30"
                    >
                      {w}
                    </span>
                  ))
                )}
              </div>

              {pickerWrongStreak > 0 && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-bold ${
                    pickerWrongStreak >= 3
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
                      : 'bg-rose-500/15 text-rose-300 border border-rose-500/35'
                  }`}
                >
                  {pickerWrongStreak === 1
                    ? '❌ كلمة خاطئة — حاول مرة أخرى!'
                    : pickerWrongStreak === 2
                    ? '⚠️ خطأ للمرة الثانية — ركّز في الكلمة التالية!'
                    : '💡 المحاولة 3: الكلمة الصحيحة محددة باللون الأصفر — اضغطها!'}
                </div>
              )}

              {/* Shuffled buttons */}
              <div className="flex flex-wrap justify-center gap-2">
                {shuffledPool.map((item) => {
                  if (item.used) return null;
                  const isExpectedHint =
                    pickerWrongStreak >= 3 &&
                    stripTashkeel(item.word) === stripTashkeel(activeWords[pickedCount] || '');
                  const isWrongFlash = pickerWrongId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handlePickWord(item)}
                      className={`px-3.5 py-2 rounded-xl font-quran text-xl border transition active:scale-95 ${
                        isExpectedHint
                          ? 'bg-amber-500/25 text-amber-200 border-amber-400 animate-pulse'
                          : isWrongFlash
                          ? 'bg-rose-600/30 text-rose-200 border-rose-500'
                          : 'bg-slate-950 hover:bg-slate-800 text-slate-100 border-slate-700'
                      }`}
                    >
                      {item.word}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap justify-between gap-2">
                <button
                  type="button"
                  onClick={handleGoBackStage}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1"
                >
                  <ArrowRight className="w-3.5 h-3.5" /> رجوع
                </button>
                <button
                  type="button"
                  onClick={finishCurrentSegmentOrAyah}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-300"
                >
                  تخطي الترتيب ←
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: OPTIONAL TYPING (Default 1x + Skip) */}
          {stage3Tab === 'typing' && (
        <form onSubmit={handleTypingSubmit} className="space-y-4 text-center">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {Array.from({ length: writeReps }).map((_, i) => (
                <div
                  key={i}
                  className={`w-8 h-2 rounded-full ${
                    i < typeCount ? 'bg-emerald-500' : 'bg-slate-800'
                  }`}
                />
              ))}
              <span className="text-xs font-bold text-emerald-300 mr-1">
                ({typeCount} / {writeReps})
              </span>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1 text-xs">
              <span className="text-slate-400">مرات الكتابة:</span>
              <button
                type="button"
                onClick={() => setWriteReps((n) => Math.max(1, n - 1))}
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="font-bold text-sky-300 w-4 text-center">{writeReps}</span>
              <button
                type="button"
                onClick={() => setWriteReps((n) => Math.min(5, n + 1))}
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          <textarea
            rows={3}
            autoFocus
            value={typedInput}
            onChange={(e) => handleTypingChange(e.target.value)}
            placeholder="اكتب من ذاكرتك (تُقبل تلقائياً فور إتمامها صحيحة)..."
            className="w-full font-quran text-xl bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500"
          />

          {errorDiff && wrongAttempts > 0 && (
            <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/30 space-y-2">
              <p className="text-xs text-rose-300 flex items-center justify-center gap-1">
                <XCircle className="w-4 h-4" />
                {wrongAttempts === 1
                  ? 'المحاولة 1: خطأ في الكلمات الحمراء — عدّلها وحاول تاني:'
                  : wrongAttempts === 2
                  ? 'المحاولة 2: تم تحديد الحروف الخاطئة بالأحمر — راجعها وأعد الكتابة:'
                  : 'المحاولة 3: هذه هي الكلمة الصحيحة — اكتبها بنفسك لتثبيتها:'}
              </p>
              <div className="flex flex-wrap justify-center gap-2 font-quran text-xl">
                {errorDiff.map((it, idx) => {
                  if (it.status === 'match') {
                    return (
                      <span key={idx} className="px-1.5 rounded text-emerald-300">
                        {it.typed || it.word}
                      </span>
                    );
                  }
                  if (wrongAttempts >= 3) {
                    return (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40"
                      >
                        {it.word}
                      </span>
                    );
                  }
                  if (wrongAttempts === 2 && it.typed) {
                    return <span key={idx}>{renderLetterDiff(it.word, it.typed)}</span>;
                  }
                  return (
                    <span key={idx} className="px-2 py-0.5 rounded bg-rose-500/25 text-rose-300">
                      {it.typed || '؟؟؟'}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleGoBackStage}
              className="px-3.5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1"
            >
              <ArrowRight className="w-3.5 h-3.5" /> رجوع
            </button>
            <button
              type="button"
              onClick={finishCurrentSegmentOrAyah}
              className="px-3.5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-300"
            >
              تخطي الكتابة ←
            </button>
            {errorDiff && wrongAttempts > 0 && wrongAttempts < 3 && (
              <button
                type="button"
                onClick={() => setWrongAttempts((w) => Math.min(3, w + 1))}
                className="px-3.5 py-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1"
              >
                <Lightbulb className="w-4 h-4" /> تلميح إضافي
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-sm text-white disabled:opacity-50"
            >
              {saving ? 'جاري الحفظ...' : 'تأكيد الكتابة'}
            </button>
          </div>
        </form>
          )}
        </div>
      )}

      {/* Tafsir Chat Placeholder (Coming Soon) */}
      <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-3">
        <div className="text-xs text-slate-400">
          <strong className="text-amber-300">📖 تفسير الآية والشات الذكي:</strong>{' '}
          اسأل عن معاني الكلمات وأسباب النزول لهذه الآية
        </div>
        <span className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] font-bold">
          متاح قريباً
        </span>
      </div>

      {onCancel && (
        <div className="pt-2 border-t border-slate-800 text-center">
          <button
            type="button"
            data-tour="drill-finish-btn"
            onClick={onCancel}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
          >
            انتهيت الآن — حفظ التقدم والعودة
          </button>
        </div>
      )}
    </div>
  );
}
