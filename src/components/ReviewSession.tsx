import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Lightbulb,
  Pause,
  Play,
  Sparkles,
  Timer,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { Grade } from 'ts-fsrs';
import {
  applyCardReview,
  formatExactTimestampAr,
  getCardRetrievability,
  getSmartTimerSeconds,
  getStateLabelAr,
  previewAllRatings,
} from '../engine/fsrsEngine';
import { db } from '../db/database';
import { evaluateRecallWithAI } from '../services/geminiService';
import type { AppSettings, RecallCard } from '../types/recall';
import {
  compareRecallText,
  createClozeSentence,
  maskQuranWords,
  normalizeEnglish,
  speakEnglish,
  type WordDiffItem,
} from '../utils/textMatch';
import { ModeBadge } from './ModeBadge';
import { EnglishLeechDrill } from './english/EnglishLeechDrill';
import { recordDailyActivity } from '../utils/streakTracker';
import { getArabicPhonetic } from '../utils/englishPhonetics';

export type PreferredEnglishMode = 'auto' | 'ar-to-en' | 'en-to-ar' | 'cloze' | 'dictation';

interface ReviewSessionProps {
  queue: RecallCard[];
  settings: AppSettings;
  preferredEnglishMode?: PreferredEnglishMode;
  onCardReviewed: (updated: RecallCard) => void;
  onFinishSession: () => void;
}

export function ReviewSession({
  queue,
  settings,
  preferredEnglishMode = 'auto',
  onCardReviewed,
  onFinishSession,
}: ReviewSessionProps) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [cardStartTime, setCardStartTime] = useState(() => Date.now());

  const [sessionQueue, setSessionQueue] = useState<RecallCard[]>(queue);

  useEffect(() => {
    setSessionQueue(queue);
  }, [queue]);

  // Smart adaptive timer & progressive hints
  const currentCard = sessionQueue[index];
  const initialSeconds = currentCard
    ? getSmartTimerSeconds(currentCard.fsrsCard.reps)
    : 10;
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);
  const [timerPaused, setTimerPaused] = useState(false);
  const [revealedHintsCount, setRevealedHintsCount] = useState(0);

  // Mode-specific interactive states
  const [englishStyle, setEnglishStyle] = useState<'ar-to-en' | 'en-to-ar' | 'cloze' | 'dictation'>('ar-to-en');
  const [quranMask, setQuranMask] = useState<'half' | 'first-word' | 'all' | 'none'>('half');
  const [quranMode, setQuranMode] = useState<'mask' | 'type'>('mask');
  const [codeCloze, setCodeCloze] = useState(false);

  const [userInput, setUserInput] = useState('');
  const [diffResult, setDiffResult] = useState<{ items: WordDiffItem[]; accuracy: number } | null>(
    null
  );
  const [aiEvalLoading, setAiEvalLoading] = useState(false);
  const [aiEvalError, setAiEvalError] = useState('');
  const [aiEvalResult, setAiEvalResult] = useState<{
    score: number;
    feedback: string;
    missingPoints: string[];
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [leechDrillCard, setLeechDrillCard] = useState<RecallCard | null>(null);
  const [pendingAdvanceAfterLeech, setPendingAdvanceAfterLeech] = useState(false);
  const [sessionMisses, setSessionMisses] = useState<Record<number, number>>({});
  const [quickDrillCard, setQuickDrillCard] = useState<RecallCard | null>(null);
  const [quickDrillInput, setQuickDrillInput] = useState('');
  const [quickDrillError, setQuickDrillError] = useState(false);

  const hints = useMemo(() => currentCard?.content.hints?.filter(Boolean) || [], [currentCard]);

  useEffect(() => {
    setRevealed(false);
    setUserInput('');
    setDiffResult(null);
    setAiEvalResult(null);
    setAiEvalError('');
    setRevealedHintsCount(0);
    setTimerPaused(false);
    setSecondsLeft(
      currentCard ? getSmartTimerSeconds(currentCard.fsrsCard.reps) : 10
    );
    setCardStartTime(Date.now());

    // Respect user's chosen English mode, or use 70/20/10 when set to 'auto'
    if (currentCard?.mode === 'english') {
      if (preferredEnglishMode !== 'auto') {
        setEnglishStyle(preferredEnglishMode);
      } else {
        const r = Math.random();
        if (r < 0.7) setEnglishStyle('ar-to-en');
        else if (r < 0.9) setEnglishStyle('en-to-ar');
        else setEnglishStyle('cloze');
      }
    }
  }, [index, currentCard?.id, preferredEnglishMode]);

  // Smart countdown tick -> auto-reveal hint -> next hint -> answer
  useEffect(() => {
    if (!currentCard || revealed || timerPaused) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        // Time hit 0!
        if (revealedHintsCount < hints.length) {
          setRevealedHintsCount((h) => h + 1);
          return getSmartTimerSeconds(currentCard.fsrsCard.reps);
        } else {
          setRevealed(true);
          return 0;
        }
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [currentCard, revealed, timerPaused, revealedHintsCount, hints.length]);

  const ratingsPreview = useMemo(() => {
    if (!currentCard) return [];
    return previewAllRatings(currentCard.fsrsCard, settings, new Date());
  }, [currentCard, settings]);

  const retrievability = useMemo(() => {
    if (!currentCard) return 100;
    return getCardRetrievability(currentCard.fsrsCard, settings, new Date());
  }, [currentCard, settings]);

  const handleRate = async (grade: Grade) => {
    if (!currentCard || !currentCard.id) return;
    const now = new Date();
    const result = applyCardReview(currentCard.fsrsCard, grade, settings, now);
    const updatedCard: RecallCard = {
      ...currentCard,
      updatedAt: now.getTime(),
      fsrsCard: result.card,
    };

    await db.transaction('rw', db.cards, db.logs, async () => {
      await db.cards.put(updatedCard);
      await db.logs.add({
        cardId: currentCard.id!,
        mode: currentCard.mode,
        rating: grade,
        stateBefore: currentCard.fsrsCard.state,
        stateAfter: result.card.state,
        reviewedAt: now.getTime(),
        scheduledDays: result.card.scheduled_days,
        elapsedDays: currentCard.fsrsCard.last_review
          ? Math.max(
              0,
              (now.getTime() - new Date(currentCard.fsrsCard.last_review).getTime()) / 86400000
            )
          : 0,
        responseTimeMs: Date.now() - cardStartTime,
      });
    });

    onCardReviewed(updatedCard);
    recordDailyActivity(
      currentCard.mode === 'quran'
        ? 'quran'
        : currentCard.mode === 'english'
        ? 'english'
        : 'other',
      1
    );

    // If user forgot an English card (Again):
    // 1st miss -> re-queue shortly in this session; 2nd miss -> launch Quick Consolidation Drill!
    if (currentCard.mode === 'english' && grade === 1) {
      const cid = currentCard.id || index;
      const nextMisses = (sessionMisses[cid] || 0) + 1;
      setSessionMisses((prev) => ({ ...prev, [cid]: nextMisses }));

      if (nextMisses >= 2) {
        const textToSpeak =
          updatedCard.content.mode === 'english'
            ? updatedCard.content.sentence || updatedCard.content.targetWord || ''
            : '';
        if (textToSpeak) {
          speakEnglish(textToSpeak);
        }
        setQuickDrillInput('');
        setQuickDrillError(false);
        setQuickDrillCard(updatedCard);
        setPendingAdvanceAfterLeech(true);
        return;
      }

      // Re-insert 2 cards ahead so user gets another chance in this session
      setSessionQueue((prev) => {
        const copy = [...prev];
        const insertAt = Math.min(copy.length, index + 3);
        copy.splice(insertAt, 0, updatedCard);
        return copy;
      });
    }

    if (index + 1 < sessionQueue.length) {
      setIndex((i) => i + 1);
    } else {
      onFinishSession();
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space' && !revealed) {
        e.preventDefault();
        setRevealed(true);
        return;
      }
      if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        const preview = ratingsPreview[idx];
        if (preview) {
          e.preventDefault();
          handleRate(preview.grade);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!currentCard) {
    return (
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-8 text-center">
        <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
        <h3 className="text-xl font-bold mb-2">أحسنت! لا توجد بطاقات مستحقة الآن</h3>
        <p className="text-slate-400 text-sm mb-4">
          كل البطاقات مجدولة بدقة وفق خوارزمية FSRS وستظهر لك في وقتها المثالي قبل النسيان.
        </p>
        <button
          onClick={onFinishSession}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold text-sm transition"
        >
          العودة للوحة التحكم
        </button>
      </div>
    );
  }

  const handleCheckTextRecall = (expected: string, isArabic: boolean) => {
    if (!userInput.trim()) return;
    setDiffResult(compareRecallText(expected, userInput, isArabic));
    setRevealed(true);
  };

  const handleAIEvaluate = async (expected: string, contextPrompt: string) => {
    if (!userInput.trim()) return;
    setAiEvalLoading(true);
    setAiEvalError('');
    try {
      const res = await evaluateRecallWithAI(
        settings.geminiApiKey,
        settings.geminiModel,
        expected,
        userInput,
        contextPrompt
      );
      setAiEvalResult(res);
      setRevealed(true);
    } catch (err) {
      setAiEvalError(err instanceof Error ? err.message : 'تعذر التقييم بالذكاء الاصطناعي.');
    } finally {
      setAiEvalLoading(false);
    }
  };

  const renderProgressiveHints = () => {
    if (hints.length === 0) return null;
    const shown = revealed ? hints : hints.slice(0, revealedHintsCount);
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs text-amber-300 font-semibold flex items-center gap-1.5">
            <Lightbulb className="w-4 h-4" />
            التلميحات ({shown.length} / {hints.length})
          </span>
          {!revealed && revealedHintsCount < hints.length && (
            <button
              type="button"
              onClick={() => {
                setRevealedHintsCount((h) => h + 1);
                setSecondsLeft(getSmartTimerSeconds(currentCard.fsrsCard.reps));
              }}
              className="text-xs px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 transition"
            >
              إظهار التلميح التالي
            </button>
          )}
        </div>
        {shown.length > 0 && (
          <div className="space-y-1.5">
            {shown.map((hint, i) => (
              <div
                key={i}
                className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs sm:text-sm text-amber-200"
              >
                <span className="font-bold text-amber-400">تلميح {i + 1}: </span>
                {hint}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderCardBody = () => {
    const c = currentCard.content;

    if (c.mode === 'english') {
      const isChunk = c.subType === 'chunk';
      const clozeSource =
        isChunk || !c.examples?.length ? c.sentence : c.examples[0];
      const cloze = createClozeSentence(clozeSource, c.targetWord || c.sentence);
      return (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2.5 py-1 rounded-md bg-sky-500/10 text-sky-300 text-[11px] font-bold border border-sky-500/25">
                {isChunk ? 'تشانك (Chunk)' : 'كلمة'}
              </span>
              {[
                { id: 'ar-to-en', label: 'عربي ← إنجليزي (70%)' },
                { id: 'en-to-ar', label: 'إنجليزي ← عربي (20%)' },
                { id: 'cloze', label: 'إكمال جملة (10%)' },
                { id: 'dictation', label: 'استماع وإملاء' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    setEnglishStyle(m.id as typeof englishStyle);
                    setDiffResult(null);
                    setUserInput('');
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${
                    englishStyle === m.id
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'bg-slate-800/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {(revealed || englishStyle === 'en-to-ar' || englishStyle === 'dictation') && (
              <button
                onClick={() => speakEnglish(c.sentence, settings.speechRate, c.audioUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 text-xs font-semibold border border-sky-500/30 transition"
              >
                <Volume2 className="w-4 h-4" />
                نطق
              </button>
            )}
          </div>

          {c.imageUrl && (
            <div className="flex justify-center">
              <img
                src={c.imageUrl}
                alt={c.meaningAr}
                className="max-h-44 rounded-xl border border-slate-800 object-contain bg-slate-950/60"
              />
            </div>
          )}

          {englishStyle === 'ar-to-en' && (
            <div className="p-5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-4 text-center">
              <div className="text-xs font-semibold text-sky-400">
                استرجع {isChunk ? 'التعبير' : 'الكلمة'} بالإنجليزية:
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold text-white leading-relaxed">
                {c.meaningAr}
              </p>
              {!revealed && (
                <div className="flex gap-2 pt-1">
                  <input
                    dir="ltr"
                    type="text"
                    value={userInput}
                    onFocus={() => setTimerPaused(true)}
                    onChange={(e) => setUserInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && userInput.trim()) {
                        e.preventDefault();
                        setTimerPaused(false);
                        handleCheckTextRecall(c.sentence, false);
                        speakEnglish(c.sentence, settings.speechRate, c.audioUrl);
                      }
                    }}
                    placeholder="اكتبها بالإنجليزية (يوقف المؤقت تلقائياً أثناء الكتابة)..."
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-sky-500"
                  />
                  {userInput.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setTimerPaused(false);
                        handleCheckTextRecall(c.sentence, false);
                        speakEnglish(c.sentence, settings.speechRate, c.audioUrl);
                      }}
                      className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-sm font-bold text-white transition shrink-0"
                    >
                      تم — تحقق ✓
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {englishStyle === 'en-to-ar' && (
            <div className="p-5 rounded-xl bg-slate-950/60 border border-slate-800 text-center space-y-2.5">
              <div className="flex flex-wrap items-center justify-center gap-3">
                <p dir="ltr" className="text-xl sm:text-2xl font-bold text-white leading-relaxed">
                  {c.sentence}
                </p>
                {getArabicPhonetic(c.sentence, c.phonetic) && (
                  <span className="px-3 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sm font-bold text-sky-300">
                    النطق: {getArabicPhonetic(c.sentence, c.phonetic)}
                  </span>
                )}
              </div>
            </div>
          )}

          {englishStyle === 'cloze' && (
            <div className="p-5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>أكمل الجملة في السياق:</span>
                <span className="text-sky-300 font-semibold">{c.meaningAr}</span>
              </div>
              <p dir="ltr" className="text-xl font-semibold text-white text-center leading-relaxed">
                {revealed ? clozeSource : cloze.masked}
              </p>
              <div className="flex gap-2">
                <input
                  dir="ltr"
                  type="text"
                  value={userInput}
                  onFocus={() => setTimerPaused(true)}
                  onChange={(e) => setUserInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && userInput.trim()) {
                      e.preventDefault();
                      setTimerPaused(false);
                      handleCheckTextRecall(cloze.answer, false);
                    }
                  }}
                  placeholder="Type missing word..."
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-sky-500"
                />
                <button
                  onClick={() => {
                    setTimerPaused(false);
                    handleCheckTextRecall(cloze.answer, false);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-sm font-bold text-white transition"
                >
                  تم — تحقق ✓
                </button>
              </div>
            </div>
          )}

          {englishStyle === 'dictation' && (
            <div className="p-5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-400">استمع ثم اكتب ما سمعته:</p>
                <button
                  onClick={() => speakEnglish(c.sentence, settings.speechRate, c.audioUrl)}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Volume2 className="w-4 h-4" /> تشغيل
                </button>
              </div>
              <textarea
                dir="ltr"
                rows={2}
                value={userInput}
                onFocus={() => setTimerPaused(true)}
                onChange={(e) => setUserInput(e.target.value)}
                placeholder="Write what you heard..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-sky-500"
              />
              <button
                onClick={() => {
                  setTimerPaused(false);
                  handleCheckTextRecall(c.sentence, false);
                }}
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-sm font-bold text-white transition"
              >
                تم — تصحيح الإملاء ✓
              </button>
            </div>
          )}

          {diffResult && <WordDiffView result={diffResult} dir="ltr" />}

          {revealed && (
            <div className="p-5 rounded-xl bg-sky-950/25 border border-sky-500/30 space-y-3">
              {englishStyle === 'ar-to-en' || englishStyle === 'cloze' || englishStyle === 'dictation' ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-sky-400">بالإنجليزية والنطق</div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <p dir="ltr" className="text-xl font-bold text-white">
                        {c.sentence}
                      </p>
                      {getArabicPhonetic(c.sentence, c.phonetic) && (
                        <span className="px-3 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sm font-bold text-sky-300">
                          النطق: {getArabicPhonetic(c.sentence, c.phonetic)}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => speakEnglish(c.sentence, settings.speechRate, c.audioUrl)}
                    className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white flex items-center gap-1.5 shrink-0"
                  >
                    <Volume2 className="w-4 h-4" /> استماع
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingAdvanceAfterLeech(false);
                      setLeechDrillCard(currentCard);
                    }}
                    className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-bold shrink-0"
                  >
                    صعبة — تثبيت
                  </button>
                </div>
              ) : (
                <div>
                  <div className="text-xs font-semibold text-sky-400">
                    {isChunk ? 'التشانك بالعربية' : 'الترجمة والمعنى'}
                  </div>
                  <p className="text-lg font-bold text-slate-100 mt-1">{c.meaningAr}</p>
                </div>
              )}

              {c.examples && c.examples.length > 0 && (
                <div className="pt-2 border-t border-sky-500/20 space-y-1.5">
                  <div className="text-xs font-semibold text-sky-300">أمثلة:</div>
                  {c.examples.map((ex, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 bg-slate-950/50 px-3 py-2 rounded-lg">
                      <p dir="ltr" className="text-sm text-slate-200">{ex}</p>
                      <button
                        onClick={() => speakEnglish(ex, settings.speechRate)}
                        className="p-1 text-sky-400 hover:text-sky-300 shrink-0"
                        title="استماع"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {c.notes && <p className="text-sm text-slate-300">💡 {c.notes}</p>}
            </div>
          )}
        </div>
      );
    }

    if (c.mode === 'quran') {
      const maskedWords = maskQuranWords(c.ayahText, revealed ? 'none' : quranMask);
      return (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                {c.surahName}
              </span>
              <span className="text-xs text-slate-400">الآيات: {c.ayahRange}</span>
            </div>
            <div className="flex gap-1.5">
              <button
                onClick={() => setQuranMode('mask')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  quranMode === 'mask'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-800/60 text-slate-400'
                }`}
              >
                إخفاء تدريجي
              </button>
              <button
                onClick={() => setQuranMode('type')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  quranMode === 'type'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-800/60 text-slate-400'
                }`}
              >
                تسميع كتابي
              </button>
            </div>
          </div>

          {quranMode === 'mask' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5 justify-center">
                {[
                  { id: 'first-word', label: 'أول كلمة فقط' },
                  { id: 'half', label: 'إخفاء النصف' },
                  { id: 'all', label: 'إخفاء كامل' },
                  { id: 'none', label: 'إظهار الكل' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setQuranMask(opt.id as typeof quranMask)}
                    className={`px-2.5 py-1 rounded-md text-xs transition ${
                      quranMask === opt.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="p-6 rounded-xl bg-slate-950/70 border border-emerald-500/20 text-center">
                <p className="font-quran text-2xl sm:text-3xl text-emerald-100 leading-loose">
                  {maskedWords.join(' ')}
                </p>
              </div>
            </div>
          ) : (
            <div className="p-5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
              <p className="text-xs text-slate-400">
                اكتب الآيات غيباً (بدون تشكيل عادي):
              </p>
              <textarea
                rows={3}
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                placeholder="اكتب ما تحفظه هنا..."
                className="w-full font-quran text-xl bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                onClick={() => handleCheckTextRecall(c.ayahText, true)}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold transition"
              >
                فحص التسميع
              </button>
            </div>
          )}

          {diffResult && <WordDiffView result={diffResult} dir="rtl" isQuran />}

          {revealed && (
            <div className="p-5 rounded-xl bg-emerald-950/25 border border-emerald-500/30 space-y-2">
              {quranMode === 'type' && (
                <p className="font-quran text-2xl text-emerald-100 pb-2 border-b border-emerald-500/20">
                  {c.ayahText}
                </p>
              )}
              {c.tafsirHint && (
                <p className="text-sm text-slate-200">
                  <span className="text-emerald-400 font-semibold">التفسير: </span>
                  {c.tafsirHint}
                </p>
              )}
              {c.mutashabihat && (
                <p className="text-sm text-amber-300">
                  <span className="font-semibold">المتشابهات: </span>
                  {c.mutashabihat}
                </p>
              )}
            </div>
          )}
        </div>
      );
    }

    if (c.mode === 'programming') {
      const lines = c.codeSnippet.split('\n');
      const maskedCode =
        codeCloze && !revealed && lines.length > 1
          ? lines
              .map((line, i) => (i === Math.floor(lines.length / 2) ? '// ??? [تذكر هذا السطر] ???' : line))
              .join('\n')
          : c.codeSnippet;

      return (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <span dir="ltr" className="px-2.5 py-1 rounded-md bg-violet-500/15 text-violet-300 text-xs font-mono border border-violet-500/30">
              {c.language || 'code'}
            </span>
            <button
              onClick={() => setCodeCloze((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                codeCloze
                  ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40'
                  : 'bg-slate-800/60 text-slate-400'
              }`}
            >
              {codeCloze ? 'إخفاء سطر الكود: مفعل' : 'تفعيل إخفاء سطر من الكود'}
            </button>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
            <h3 className="text-lg sm:text-xl font-bold text-white mb-3">{c.prompt}</h3>
            {c.codeSnippet && (
              <div className="relative rounded-xl bg-[#0d1117] border border-slate-800 p-4 overflow-x-auto">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(c.codeSnippet);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1500);
                  }}
                  className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs"
                  title="نسخ الكود"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                {copiedCode && (
                  <span className="absolute top-3 right-11 text-[11px] text-emerald-400">تم النسخ</span>
                )}
                <pre className="font-mono-code text-xs sm:text-sm text-slate-200 leading-relaxed">
                  <code>{maskedCode}</code>
                </pre>
              </div>
            )}
          </div>

          {!revealed && (
            <div className="space-y-2">
              <textarea
                rows={2}
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                placeholder="اختياري: اكتب شرحك أو توقعك للمخرجات..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
              />
              {settings.geminiApiKey && userInput.trim() && (
                <button
                  disabled={aiEvalLoading}
                  onClick={() => handleAIEvaluate(c.explanation, c.prompt)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  {aiEvalLoading ? 'جاري التقييم...' : 'تقييم إجابتي بالذكاء الاصطناعي'}
                </button>
              )}
            </div>
          )}

          {aiEvalError && <p className="text-xs text-rose-400">{aiEvalError}</p>}
          {aiEvalResult && <AIEvalCard result={aiEvalResult} />}

          {revealed && (
            <div className="p-5 rounded-xl bg-violet-950/25 border border-violet-500/30 space-y-2">
              <div className="text-xs font-semibold text-violet-400">الشرح والحل</div>
              <p className="text-sm sm:text-base text-slate-100 leading-relaxed">{c.explanation}</p>
              {c.pitfall && (
                <div className="flex items-start gap-2 pt-2 text-xs sm:text-sm text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{c.pitfall}</span>
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <div className="p-5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
          {c.source && <div className="text-xs text-amber-400/90">المصدر: {c.source}</div>}
          <h3 className="text-xl font-bold text-white leading-relaxed">{c.question}</h3>
        </div>

        {!revealed && (
          <div className="space-y-2">
            <textarea
              rows={3}
              value={userInput}
              onChange={(e) => setUserInput(e.target.value)}
              placeholder="اكتب ما تتذكره بأسلوبك..."
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
            />
            {settings.geminiApiKey && userInput.trim() && (
              <button
                disabled={aiEvalLoading}
                onClick={() => handleAIEvaluate(c.answer, c.question)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-slate-950 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {aiEvalLoading ? 'جاري التقييم...' : 'تقييم إجابتي بالذكاء الاصطناعي'}
              </button>
            )}
          </div>
        )}

        {aiEvalError && <p className="text-xs text-rose-400">{aiEvalError}</p>}
        {aiEvalResult && <AIEvalCard result={aiEvalResult} />}

        {revealed && (
          <div className="p-5 rounded-xl bg-amber-950/20 border border-amber-500/30 space-y-2">
            <div className="text-xs font-semibold text-amber-400">الإجابة النموذجية</div>
            <p className="text-base text-slate-100 leading-relaxed">{c.answer}</p>
            {c.keyPoints && (
              <p className="text-xs text-slate-300 pt-2 border-t border-amber-500/20">
                📌 نقاط مفتاحية: {c.keyPoints}
              </p>
            )}
          </div>
        )}
      </div>
    );
  };

  const timerTotal = getSmartTimerSeconds(currentCard.fsrsCard.reps);
  const timerPct = Math.round((secondsLeft / timerTotal) * 100);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Progress & FSRS Telemetry */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-slate-800 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-2.5">
          <ModeBadge mode={currentCard.mode} />
          <span className="text-xs text-slate-400">{currentCard.deckName}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1 text-indigo-300 font-semibold">
            <Brain className="w-3.5 h-3.5" />
            التذكر اللحظي: {retrievability}%
          </span>
          <span>الحالة: {getStateLabelAr(currentCard.fsrsCard.state)}</span>
          <span className="font-semibold text-slate-200">
            {index + 1} / {sessionQueue.length}
          </span>
        </div>
      </div>

      {/* Smart Adaptive Timer Bar */}
      {!revealed && (
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl px-4 py-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
              <Timer className="w-4 h-4 text-indigo-400" />
              مؤقت الاسترجاع الذكي ({timerTotal}ث):{' '}
              <span className={secondsLeft <= 2 ? 'text-rose-400 font-bold' : 'text-indigo-300 font-bold'}>
                {secondsLeft} ثانية
              </span>
            </span>
            <button
              type="button"
              onClick={() => setTimerPaused((p) => !p)}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 inline-flex items-center gap-1"
            >
              {timerPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {timerPaused ? 'استئناف' : 'إيقاف مؤقت'}
            </button>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-700 ${
                secondsLeft <= 2 ? 'bg-rose-500' : 'bg-indigo-500'
              }`}
              style={{ width: `${timerPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Main Card */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-xl space-y-6">
        {renderCardBody()}

        {renderProgressiveHints()}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-800/70">
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            أُضيفت: {formatExactTimestampAr(currentCard.createdAt)}
          </span>
          <span>
            المراجعات السابقة: {currentCard.fsrsCard.reps} | مرات النسيان: {currentCard.fsrsCard.lapses}
          </span>
        </div>

        {!revealed ? (
          <button
            onClick={() => setRevealed(true)}
            className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-white flex items-center justify-center gap-2 transition shadow-lg shadow-indigo-600/20"
          >
            <Eye className="w-5 h-5" />
            إظهار الإجابة وتقييم الذاكرة (Space)
          </button>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">
                قيّم مدى سهولة استرجاعك للمعلومة:
              </span>
              <button
                onClick={() => setRevealed(false)}
                className="text-xs text-slate-400 hover:text-slate-200 inline-flex items-center gap-1"
              >
                <EyeOff className="w-3.5 h-3.5" /> إخفاء
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {ratingsPreview.map((r, idx) => {
                const styles = [
                  'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/40 text-rose-200',
                  'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-200',
                  'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-200',
                  'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-200',
                ][idx];
                return (
                  <button
                    key={r.grade}
                    onClick={() => handleRate(r.grade)}
                    className={`p-3 rounded-xl border text-center transition flex flex-col items-center gap-1 ${styles}`}
                  >
                    <span className="font-bold text-sm">
                      {r.label} <span className="opacity-60 text-xs">({idx + 1})</span>
                    </span>
                    <span className="text-xs font-semibold opacity-90">{r.intervalText}</span>
                    <span className="text-[10px] opacity-70">{r.sublabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {leechDrillCard && (
        <EnglishLeechDrill
          card={leechDrillCard}
          settings={settings}
          onComplete={(updated) => {
            onCardReviewed(updated);
            setLeechDrillCard(null);
            if (pendingAdvanceAfterLeech) {
              setPendingAdvanceAfterLeech(false);
              if (index + 1 < sessionQueue.length) setIndex((i) => i + 1);
              else onFinishSession();
            }
          }}
          onClose={() => {
            setLeechDrillCard(null);
            if (pendingAdvanceAfterLeech) {
              setPendingAdvanceAfterLeech(false);
              if (index + 1 < sessionQueue.length) setIndex((i) => i + 1);
              else onFinishSession();
            }
          }}
        />
      )}

      {quickDrillCard && quickDrillCard.content.mode === 'english' && (
        (() => {
          const eng = quickDrillCard.content;
          const expected = eng.sentence || eng.targetWord || '';
          const finishQuickDrill = () => {
            setQuickDrillCard(null);
            setQuickDrillInput('');
            setQuickDrillError(false);
            if (pendingAdvanceAfterLeech) {
              setPendingAdvanceAfterLeech(false);
              if (index + 1 < sessionQueue.length) setIndex((i) => i + 1);
              else onFinishSession();
            }
          };

          return (
            <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-lg bg-slate-900 border border-amber-500/40 rounded-2xl p-6 space-y-5 shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <span className="text-sm font-extrabold text-amber-300 flex items-center gap-2">
                    <Sparkles className="w-4 h-4" /> جولة تثبيت سريعة (بعد نسيان مرتين)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const cardRef = quickDrillCard;
                      setQuickDrillCard(null);
                      setLeechDrillCard(cardRef);
                    }}
                    className="text-xs text-indigo-300 hover:underline"
                  >
                    تثبيت عميق (4 خطوات)
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2 text-center">
                  <div className="text-xs text-slate-400">الموقف والمعنى:</div>
                  <p className="text-base font-bold text-amber-200">{eng.meaningAr}</p>
                </div>

                <div className="p-4 rounded-xl bg-sky-950/30 border border-sky-500/30 space-y-2 text-center" dir="ltr">
                  <p className="text-xl font-extrabold text-white">{expected}</p>
                  {getArabicPhonetic(expected, eng.phonetic) && (
                    <p className="text-sm text-sky-300" dir="rtl">
                      النطق: {getArabicPhonetic(expected, eng.phonetic)}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => speakEnglish(expected)}
                    className="mx-auto px-4 py-1.5 rounded-xl bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Volume2 className="w-4 h-4" /> اسمع النطق مرة أخرى
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (normalizeEnglish(quickDrillInput) === normalizeEnglish(expected)) {
                      finishQuickDrill();
                    } else {
                      setQuickDrillError(true);
                    }
                  }}
                  className="space-y-3"
                >
                  <label className="block text-xs font-bold text-emerald-300 text-center">
                    اكتبها مرة واحدة من الذاكرة لتثبيتها:
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    autoFocus
                    value={quickDrillInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickDrillInput(val);
                      setQuickDrillError(false);
                      if (normalizeEnglish(val) === normalizeEnglish(expected)) {
                        finishQuickDrill();
                      }
                    }}
                    placeholder="Type it once..."
                    className={`w-full bg-slate-950 border rounded-xl px-4 py-3 text-center text-white focus:outline-none ${
                      quickDrillError
                        ? 'border-rose-500'
                        : 'border-slate-700 focus:border-emerald-500'
                    }`}
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white"
                    >
                      تثبيت والمتابعة ✓
                    </button>
                    <button
                      type="button"
                      onClick={finishQuickDrill}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
                    >
                      تخطي
                    </button>
                  </div>
                </form>
              </div>
            </div>
          );
        })()
      )}
    </div>
  );
}

function WordDiffView({
  result,
  dir,
  isQuran = false,
}: {
  result: { items: WordDiffItem[]; accuracy: number };
  dir: 'ltr' | 'rtl';
  isQuran?: boolean;
}) {
  return (
    <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-400">نتيجة المطابقة:</span>
        <span
          className={`font-bold ${
            result.accuracy >= 85
              ? 'text-emerald-400'
              : result.accuracy >= 60
              ? 'text-amber-400'
              : 'text-rose-400'
          }`}
        >
          دقة {result.accuracy}%
        </span>
      </div>
      <div
        dir={dir}
        className={`flex flex-wrap gap-1.5 leading-relaxed ${
          isQuran ? 'font-quran text-xl' : 'text-sm font-mono'
        }`}
      >
        {result.items.map((item, idx) => (
          <span
            key={idx}
            className={`px-1.5 py-0.5 rounded ${
              item.status === 'match'
                ? 'bg-emerald-500/20 text-emerald-300'
                : item.status === 'wrong'
                ? 'bg-rose-500/20 text-rose-300 underline decoration-wavy'
                : 'bg-amber-500/20 text-amber-300'
            }`}
            title={item.typed ? `كتبت: ${item.typed}` : 'كلمة ناقصة'}
          >
            {item.word}
          </span>
        ))}
      </div>
    </div>
  );
}

function AIEvalCard({
  result,
}: {
  result: { score: number; feedback: string; missingPoints: string[] };
}) {
  return (
    <div className="p-4 rounded-xl bg-indigo-950/30 border border-indigo-500/30 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-indigo-300 flex items-center gap-1.5">
          <Sparkles className="w-4 h-4" /> تقييم الذكاء الاصطناعي
        </span>
        <span className="text-sm font-bold text-indigo-200">{result.score}%</span>
      </div>
      <p className="text-sm text-slate-200">{result.feedback}</p>
      {result.missingPoints.length > 0 && (
        <ul className="space-y-1 pt-1">
          {result.missingPoints.map((pt, i) => (
            <li key={i} className="text-xs text-amber-300 flex items-start gap-1.5">
              <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{pt}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
