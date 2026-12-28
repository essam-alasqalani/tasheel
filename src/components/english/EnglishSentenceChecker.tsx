import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  Lightbulb,
  PenLine,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  Zap,
} from 'lucide-react';
import { addRecallCard } from '../../db/database';
import {
  askAboutCorrectionWithAI,
  checkSentenceBeforeSendWithAI,
  type CorrectionQAItem,
  type SentenceCheckResult,
  type SentenceToneType,
} from '../../services/geminiService';
import type { AppSettings } from '../../types/recall';
import {
  loadMistakeRecords,
  recordMistakeOccurrence,
  saveMistakeRecords,
} from '../../utils/mistakeStore';
import { recordDailyActivity } from '../../utils/streakTracker';
import { normalizeEnglish, speakEnglish } from '../../utils/textMatch';
import { getArabicPhonetic } from '../../utils/englishPhonetics';

interface EnglishSentenceCheckerProps {
  settings: AppSettings;
  onCardAdded: () => void;
  onOpenErrorReview?: () => void;
}

type ToneType = SentenceToneType;

interface CheckerHistoryEntry {
  id: string;
  sentenceEn: string;
  intendedAr: string;
  tone: ToneType;
  result: SentenceCheckResult;
  repeatCount: number;
  createdAt: number;
}

const CHECKER_HISTORY_KEY = 'smart_recall_checker_history_v1';

const TONES: { id: ToneType; label: string }[] = [
  { id: 'neutral', label: 'عادي' },
  { id: 'casual', label: 'كاجوال وصحوبية' },
  { id: 'gaming', label: 'جيمنج' },
  { id: 'funny', label: 'هزار وضحك' },
  { id: 'sarcastic', label: 'تريقة واستهزاء' },
  { id: 'sad', label: 'حزن أو ضيق' },
  { id: 'excited', label: 'حماس وفرحة' },
  { id: 'formal', label: 'شغل ورسمي' },
];

function loadHistory(): CheckerHistoryEntry[] {
  try {
    const raw = localStorage.getItem(CHECKER_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function EnglishSentenceChecker({
  settings,
  onCardAdded,
  onOpenErrorReview,
}: EnglishSentenceCheckerProps) {
  const [sentenceEn, setSentenceEn] = useState('');
  const [intendedAr, setIntendedAr] = useState('');
  const [tone, setTone] = useState<ToneType>('casual');
  const [handPracticeEnabled, setHandPracticeEnabled] = useState(true);

  const [mistakeRecords, setMistakeRecords] = useState(() => loadMistakeRecords());
  const [history, setHistory] = useState<CheckerHistoryEntry[]>(() => loadHistory());
  const [activeEntry, setActiveEntry] = useState<CheckerHistoryEntry | null>(null);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedCardKeys, setSavedCardKeys] = useState<Record<string, boolean>>({});

  // Hand practice state
  const [handInput, setHandInput] = useState('');
  const [handDone, setHandDone] = useState(false);

  // Inline follow-up Q&A state
  const [qaMessages, setQaMessages] = useState<
    { role: 'user' | 'tutor'; text: string; exampleEn?: string }[]
  >([]);
  const [qaInput, setQaInput] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaError, setQaError] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(CHECKER_HISTORY_KEY, JSON.stringify(history.slice(0, 20)));
    } catch {
      // ignore
    }
  }, [history]);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const en = sentenceEn.trim();
    const ar = intendedAr.trim();
    if ((!en && !ar) || loading) return;

    if (!settings.geminiApiKey.trim()) {
      setErrorMsg('يرجى إضافة مفتاح Gemini API المجاني من صفحة «الإعدادات» أولاً.');
      return;
    }

    setErrorMsg('');
    setLoading(true);
    setHandInput('');
    setHandDone(false);
    setQaMessages([]);
    setQaInput('');
    setQaError('');

    const countsMap: Record<string, number> = {};
    for (const r of mistakeRecords) {
      countsMap[r.tag] = r.count;
    }

    try {
      const res = await checkSentenceBeforeSendWithAI({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        sentenceEn: en || undefined,
        intendedAr: ar || undefined,
        tone,
        pastMistakeCounts: countsMap,
      });

      let repeatCount = 0;
      if (en && res.mistakeTag && res.verdict !== 'correct') {
        const updatedRecords = recordMistakeOccurrence({
          tag: res.mistakeTag,
          wrongEn: en,
          correctedEn: res.correctedEn,
          wrongExplainAr: res.wrongExplainAr,
          rightExplainAr: res.rightExplainAr,
        });
        setMistakeRecords(updatedRecords);
        const found = updatedRecords.find(
          (r) => r.tag.toLowerCase() === res.mistakeTag.toLowerCase()
        );
        repeatCount = found?.count || 1;
      }

      const entry: CheckerHistoryEntry = {
        id: `chk-${Date.now()}`,
        sentenceEn: en || ar,
        intendedAr: ar,
        tone,
        result: res,
        repeatCount,
        createdAt: Date.now(),
      };

      setActiveEntry(entry);
      setHistory((prev) => [entry, ...prev].slice(0, 20));
      recordDailyActivity('english', 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر فحص الجملة.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveToStudy = async (
    key: string,
    sentence: string,
    meaningAr: string,
    notes?: string,
    hint?: string
  ) => {
    await addRecallCard(
      'english',
      'تشانكس وجمل من فاحص الأخطاء',
      {
        mode: 'english',
        subType: 'chunk',
        sentence,
        meaningAr,
        notes,
        hints: hint ? [hint] : undefined,
      },
      false // studied = false -> goes directly to المذاكرة tab!
    );
    setSavedCardKeys((prev) => ({ ...prev, [key]: true }));
    onCardAdded();
  };

  const submitFollowUpQuestion = async (qText: string) => {
    const q = qText.trim();
    if (!q || !activeEntry || qaLoading) return;
    setQaError('');
    const hist: CorrectionQAItem[] = qaMessages.map((m) => ({
      role: m.role,
      text: m.text,
    }));
    setQaMessages((prev) => [...prev, { role: 'user', text: q }]);
    setQaInput('');
    setQaLoading(true);
    try {
      const res = await askAboutCorrectionWithAI({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        original: activeEntry.sentenceEn,
        corrected: activeEntry.result.correctedEn,
        explanationAr:
          activeEntry.result.rightExplainAr || activeEntry.result.explanationAr,
        qaHistory: hist,
        question: q,
      });
      setQaMessages((prev) => [
        ...prev,
        { role: 'tutor', text: res.answerAr, exampleEn: res.exampleEn },
      ]);
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'تعذر إرسال السؤال.');
    } finally {
      setQaLoading(false);
    }
  };

  const topRepeatedMistakes = mistakeRecords
    .filter((r) => !r.mastered && r.count >= 2)
    .slice(0, 6);

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      {/* Input Card */}
      <form
        onSubmit={handleCheck}
        className="bg-slate-900/85 border border-emerald-500/30 rounded-2xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">
                فاحص الجمل السريع (قبل الإرسال)
              </h3>
              <p className="text-[11px] text-slate-400">
                اكتب جملتك بالإنجليزي واعرف المتلقي هيفهم إيه، والتصحيح، والـ Chunk الأنسب
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setHandPracticeEnabled((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition ${
              handPracticeEnabled
                ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                : 'bg-slate-950 text-slate-400 border-slate-800'
            }`}
          >
            <PenLine className="w-3.5 h-3.5" />
            {handPracticeEnabled ? 'تثبيت بالكتابة: مفعّل' : 'تثبيت بالكتابة: معطّل'}
          </button>
        </div>

        {/* Tone Options */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">النبرة / الموقف:</span>
          {TONES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTone(t.id)}
              className={`px-3 py-1.5 rounded-xl font-bold transition ${
                tone === t.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              جملتك بالإنجليزي (أو سيبها فاضية واكتب بالعربي تحت لو مش عارف تصيغها)
            </label>
            <textarea
              rows={2}
              dir="ltr"
              value={sentenceEn}
              onChange={(e) => setSentenceEn(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleCheck(e);
                }
              }}
              placeholder="Write your English sentence (optional if you write in Arabic below)..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              قصدك بالعربي (اكتب هنا لو مش عارف تقولها بالإنجليزي، أو اكتب قصدك للتأكد)
            </label>
            <input
              type="text"
              value={intendedAr}
              onChange={(e) => setIntendedAr(e.target.value)}
              placeholder="مثلاً: عايز أتريق على صاحبي إنه اتأخر علينا..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={loading || (!sentenceEn.trim() && !intendedAr.trim())}
            className="flex-1 py-2.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Zap className="w-4 h-4" />
            {loading
              ? 'جاري الفحص...'
              : sentenceEn.trim()
              ? 'افحص جملتي الآن'
              : 'حوّلها لإنجليزي وعلّمني الآن'}
          </button>
          {(sentenceEn || intendedAr) && (
            <button
              type="button"
              onClick={() => {
                setSentenceEn('');
                setIntendedAr('');
              }}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
            >
              مسح
            </button>
          )}
        </div>
      </form>

      {/* Top Repeated Mistakes Radar */}
      {topRepeatedMistakes.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-rose-950/25 border border-rose-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-rose-300 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> أخطاء متكررة:
            </span>
            {topRepeatedMistakes.map((r) => (
              <span
                key={r.tag}
                className={`px-2 py-0.5 rounded-lg border ${
                  r.count >= 3
                    ? 'bg-rose-500/20 text-rose-200 border-rose-500/40'
                    : 'bg-amber-500/15 text-amber-200 border-amber-500/30'
                }`}
                dir="ltr"
              >
                {r.tag} ({r.count}×)
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {onOpenErrorReview && (
              <button
                type="button"
                onClick={onOpenErrorReview}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px]"
              >
                افتح قسم مراجعة الأخطاء ←
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                saveMistakeRecords([]);
                setMistakeRecords([]);
              }}
              className="text-[11px] text-slate-400 hover:text-rose-300 flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" /> تصفير
            </button>
          </div>
        </div>
      )}

      {/* Active Result Card */}
      {activeEntry && (
        <div className="bg-slate-900/90 border border-slate-700 rounded-2xl p-5 space-y-4">
          {/* 1. First: What the listener understands + Literal translation */}
          <div className="p-4 rounded-xl bg-sky-950/35 border border-sky-500/30 space-y-2">
            <div className="text-xs font-extrabold text-sky-300">
              👂 لو بعتّ الجملة دي زي ما هي، اللي قدامك هيفهم:
            </div>
            <p className="text-sm font-bold text-white leading-relaxed">
              «{activeEntry.result.listenerUnderstandingAr}»
            </p>
            {activeEntry.result.literalMeaningAr && (
              <div className="p-2.5 rounded-lg bg-slate-950/60 border border-sky-500/20 text-xs text-sky-200">
                <strong>المعنى الحرفي اللي هيوصله:</strong> «{activeEntry.result.literalMeaningAr}»
              </div>
            )}
            {!activeEntry.intendedAr && activeEntry.result.predictedIntentAr && (
              <p className="text-[11px] text-sky-200/80">
                🤖 توقّعي لقصدك: {activeEntry.result.predictedIntentAr}
              </p>
            )}
          </div>

          {/* Repeat mistake alert */}
          {activeEntry.repeatCount >= 2 && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-bold text-rose-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>
                  تنبيه: دي المرة رقم {activeEntry.repeatCount} اللي تغلط فيها في نقطة (
                  <span dir="ltr">{activeEntry.result.mistakeTag}</span>)!
                </span>
              </div>
              {onOpenErrorReview && (
                <button
                  type="button"
                  onClick={onOpenErrorReview}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px]"
                >
                  تعلّم الخطأ بالكامل ←
                </button>
              )}
            </div>
          )}

          {/* 2. Verdict + Corrected Sentence + 2-Step Explanation */}
          <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`px-3 py-1 rounded-lg text-xs font-extrabold flex items-center gap-1.5 ${
                  activeEntry.result.verdict === 'correct'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : activeEntry.result.verdict === 'can_improve'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {activeEntry.result.verdict === 'correct' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" /> جملتك صحيحة 100%!
                  </>
                ) : activeEntry.result.verdict === 'can_improve' ? (
                  <>
                    <Sparkles className="w-4 h-4" /> مفهومة، لكن تتقال أحسن كده:
                  </>
                ) : (
                  <>
                    <Lightbulb className="w-4 h-4" /> فيها خطأ — التصحيح:
                  </>
                )}
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => speakEnglish(activeEntry.result.correctedEn)}
                  className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-bold flex items-center gap-1"
                >
                  <Volume2 className="w-3.5 h-3.5" /> اسمع
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(activeEntry.result.correctedEn, 'cor')}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1"
                >
                  {copiedId === 'cor' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedId === 'cor' ? 'اتنسخت' : 'نسخ'}
                </button>
                <button
                  type="button"
                  disabled={savedCardKeys[`cor-${activeEntry.id}`]}
                  onClick={() =>
                    handleSaveToStudy(
                      `cor-${activeEntry.id}`,
                      activeEntry.result.correctedEn,
                      activeEntry.intendedAr ||
                        activeEntry.result.predictedIntentAr ||
                        activeEntry.result.literalMeaningAr,
                      `تصحيح من جملتي: ${activeEntry.sentenceEn}`,
                      activeEntry.result.rightExplainAr || activeEntry.result.explanationAr
                    )
                  }
                  className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 disabled:opacity-50 text-indigo-300 text-xs font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {savedCardKeys[`cor-${activeEntry.id}`] ? 'في المذاكرة ✓' : 'احفظ للمذاكرة'}
                </button>
              </div>
            </div>

            {activeEntry.result.verdict !== 'correct' && (
              <div className="text-xs text-rose-300/90 line-through" dir="ltr">
                {activeEntry.sentenceEn}
              </div>
            )}

            <div className="text-base sm:text-lg font-extrabold text-emerald-300" dir="ltr">
              ✓ {activeEntry.result.correctedEn}
            </div>
            {getArabicPhonetic(activeEntry.result.correctedEn) && (
              <div className="inline-block px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-xs font-bold text-sky-300">
                النطق: {getArabicPhonetic(activeEntry.result.correctedEn)}
              </div>
            )}

            {/* Clear 2-step explanation: Wrong vs Right */}
            {activeEntry.result.wrongExplainAr || activeEntry.result.rightExplainAr ? (
              <div className="space-y-2 pt-1 text-xs sm:text-sm">
                {activeEntry.result.wrongExplainAr && (
                  <div className="p-2.5 rounded-lg bg-rose-950/30 border border-rose-500/25 text-rose-200 leading-relaxed">
                    <strong>❌ الغلط فين؟</strong> {activeEntry.result.wrongExplainAr}
                  </div>
                )}
                {activeEntry.result.rightExplainAr && (
                  <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/25 text-emerald-200 leading-relaxed">
                    <strong>✅ الصح والقاعدة ببساطة:</strong> {activeEntry.result.rightExplainAr}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                💡 {activeEntry.result.explanationAr}
              </p>
            )}
          </div>

          {/* 3. Stacked Full-Width Cards: Natural Alternative ABOVE, Reusable Chunk BELOW */}
          {activeEntry.result.nativeAlternative && (
            <div className="p-4 rounded-xl bg-indigo-950/30 border border-indigo-500/35 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-extrabold text-indigo-300">
                    ✨ صياغة طبيعية أكتر (جملة كاملة جاهزة للموقف ده)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => speakEnglish(activeEntry.result.nativeAlternative)}
                    className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-bold flex items-center gap-1"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> اسمع
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(activeEntry.result.nativeAlternative, 'nat')}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1"
                  >
                    {copiedId === 'nat' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedId === 'nat' ? 'اتنسخت' : 'نسخ'}
                  </button>
                  <button
                    type="button"
                    disabled={savedCardKeys[`nat-${activeEntry.id}`]}
                    onClick={() =>
                      handleSaveToStudy(
                        `nat-${activeEntry.id}`,
                        activeEntry.result.nativeAlternative,
                        activeEntry.result.nativeAlternativeAr ||
                          activeEntry.intendedAr ||
                          activeEntry.result.predictedIntentAr,
                        'صياغة طبيعية من فاحص الأخطاء'
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    {savedCardKeys[`nat-${activeEntry.id}`] ? 'في المذاكرة ✓' : 'احفظ للمذاكرة'}
                  </button>
                </div>
              </div>
              <p className="text-base font-extrabold text-white" dir="ltr">
                {activeEntry.result.nativeAlternative}
              </p>
              {getArabicPhonetic(activeEntry.result.nativeAlternative) && (
                <div className="inline-block px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-xs font-bold text-sky-300">
                  النطق: {getArabicPhonetic(activeEntry.result.nativeAlternative)}
                </div>
              )}
              {activeEntry.result.nativeAlternativeAr && (
                <p className="text-xs text-indigo-200/80">{activeEntry.result.nativeAlternativeAr}</p>
              )}
            </div>
          )}

          {activeEntry.result.suggestedChunk && (
            <div className="p-4 rounded-xl bg-amber-950/25 border border-amber-500/35 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-extrabold text-amber-300">
                    🧩 Chunk مفيد (قالب ثابت تحفظه وتركّب عليه جمل كتير)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => speakEnglish(activeEntry.result.suggestedChunk)}
                    className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-bold flex items-center gap-1"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> اسمع
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(activeEntry.result.suggestedChunk, 'chk')}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1"
                  >
                    {copiedId === 'chk' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedId === 'chk' ? 'اتنسخت' : 'نسخ'}
                  </button>
                  <button
                    type="button"
                    disabled={savedCardKeys[`chk-${activeEntry.id}`]}
                    onClick={() =>
                      handleSaveToStudy(
                        `chk-${activeEntry.id}`,
                        activeEntry.result.suggestedChunk,
                        activeEntry.result.suggestedChunkAr ||
                          activeEntry.intendedAr ||
                          activeEntry.result.predictedIntentAr,
                        `مثال كامل: ${activeEntry.result.correctedEn}`
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    {savedCardKeys[`chk-${activeEntry.id}`] ? 'في المذاكرة ✓' : 'احفظ للمذاكرة'}
                  </button>
                </div>
              </div>
              <p className="text-base font-extrabold text-white" dir="ltr">
                {activeEntry.result.suggestedChunk}
              </p>
              {getArabicPhonetic(activeEntry.result.suggestedChunk) && (
                <div className="inline-block px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-xs font-bold text-sky-300">
                  النطق: {getArabicPhonetic(activeEntry.result.suggestedChunk)}
                </div>
              )}
              {activeEntry.result.suggestedChunkAr && (
                <p className="text-xs text-amber-200/80">{activeEntry.result.suggestedChunkAr}</p>
              )}
            </div>
          )}

          {activeEntry.result.tipAr && (
            <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/30 text-xs sm:text-sm text-emerald-100 leading-relaxed">
              📌 <strong className="text-emerald-300">القاعدة الذهبية عشان متغلطش فيها تاني:</strong>{' '}
              {activeEntry.result.tipAr}
            </div>
          )}

          {/* 4. Optional Hand Practice (Type corrected sentence once) */}
          {handPracticeEnabled && activeEntry.result.verdict !== 'correct' && (
            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-indigo-500/30 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-indigo-300">
                  ✍️ اكتب الجملة الصح بإيدك مرة واحدة لتثبيتها:
                </span>
                {handDone && (
                  <span className="text-emerald-400 font-bold">ممتاز! اتثبتت ✓</span>
                )}
              </div>
              {!handDone && (
                <input
                  type="text"
                  dir="ltr"
                  value={handInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setHandInput(val);
                    if (
                      normalizeEnglish(val) === normalizeEnglish(activeEntry.result.correctedEn) ||
                      (activeEntry.result.nativeAlternative &&
                        normalizeEnglish(val) ===
                          normalizeEnglish(activeEntry.result.nativeAlternative))
                    ) {
                      setHandDone(true);
                    }
                  }}
                  placeholder={activeEntry.result.correctedEn}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              )}
            </div>
          )}

          {/* 5. Inline Follow-up Question on this correction */}
          <div className="pt-2 border-t border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-300 flex items-center gap-1">
                <HelpCircle className="w-3.5 h-3.5" /> استفسار عن نفس الجملة دي فقط؟
              </span>
              <div className="flex flex-wrap gap-1.5">
                {['ليه كده؟', 'أمثلة تانية', 'طريقة أسهل؟'].map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={qaLoading}
                    onClick={() => submitFollowUpQuestion(q)}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/30 text-[11px] font-bold"
                  >
                    {q}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setSentenceEn('');
                    setIntendedAr('');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold"
                >
                  + فحص جملة جديدة ↑
                </button>
              </div>
            </div>

            {qaMessages.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {qaMessages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`p-2.5 rounded-xl text-xs space-y-1 ${
                      m.role === 'user'
                        ? 'bg-indigo-600/25 border border-indigo-500/30 text-white'
                        : 'bg-slate-950 border border-slate-800 text-slate-200'
                    }`}
                  >
                    <p className="leading-relaxed">{m.text}</p>
                    {m.exampleEn && (
                      <div className="flex items-center justify-between gap-2 text-sky-300" dir="ltr">
                        <span>{m.exampleEn}</span>
                        <button
                          type="button"
                          onClick={() => speakEnglish(m.exampleEn!)}
                          className="shrink-0"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {qaError && <div className="text-xs text-rose-300">{qaError}</div>}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitFollowUpQuestion(qaInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={qaInput}
                onChange={(e) => setQaInput(e.target.value)}
                placeholder="اسأل عن هذا التصحيح فقط (لفحص جملة جديدة اضغط + فحص جملة جديدة ↑)..."
                className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={qaLoading || !qaInput.trim()}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1"
              >
                <Send className="w-3.5 h-3.5" /> {qaLoading ? '...' : 'اسأل'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Past Checked Sentences History */}
      {history.length > 0 && (
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-300">
              آخر جمل فحصتها ({history.length})
            </span>
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                setActiveEntry(null);
              }}
              className="text-[11px] text-slate-400 hover:text-rose-300"
            >
              مسح السجل
            </button>
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {history.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  setActiveEntry(h);
                  setHandInput('');
                  setHandDone(false);
                  setQaMessages([]);
                }}
                className="w-full text-right p-2.5 rounded-xl bg-slate-950/70 hover:bg-slate-800/70 border border-slate-800 flex items-center justify-between gap-2 text-xs"
              >
                <span className="text-slate-200 truncate" dir="ltr">
                  {h.sentenceEn}
                </span>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold ${
                    h.result.verdict === 'correct'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {h.result.verdict === 'correct' ? 'صحيحة' : 'تم التصحيح'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
