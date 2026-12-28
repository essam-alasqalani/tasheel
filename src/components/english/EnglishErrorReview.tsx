import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  HelpCircle,
  Lightbulb,
  Send,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  askAboutCorrectionWithAI,
  generateMistakeLessonWithAI,
  verifyMistakeTransferSentenceWithAI,
  type CorrectionQAItem,
  type MistakeDeepLesson,
} from '../../services/geminiService';
import type { AppSettings } from '../../types/recall';
import {
  deleteMistakeRecord,
  loadMistakeRecords,
  toggleMistakeMastered,
  updateMistakeLessonCache,
  type MistakeRecord,
} from '../../utils/mistakeStore';
import { recordDailyActivity } from '../../utils/streakTracker';
import { normalizeEnglish, speakEnglish } from '../../utils/textMatch';

interface EnglishErrorReviewProps {
  settings: AppSettings;
}

export function EnglishErrorReview({ settings }: EnglishErrorReviewProps) {
  const [records, setRecords] = useState<MistakeRecord[]>(() => loadMistakeRecords());
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const [lessonLoading, setLessonLoading] = useState(false);
  const [lessonError, setLessonError] = useState('');

  // Spot-the-error drill state
  const [drillInputs, setDrillInputs] = useState<Record<number, string>>({});
  const [drillDone, setDrillDone] = useState<Record<number, boolean>>({});
  const [drillHints, setDrillHints] = useState<Record<number, boolean>>({});

  // Active transfer sentence test state
  const [transferInput, setTransferInput] = useState('');
  const [transferLoading, setTransferLoading] = useState(false);
  const [transferResult, setTransferResult] = useState<{
    passed: boolean;
    feedbackAr: string;
    betterVersion?: string;
  } | null>(null);

  // Free discussion with AI on this mistake
  const [qaMessages, setQaMessages] = useState<
    { role: 'user' | 'tutor'; text: string; exampleEn?: string }[]
  >([]);
  const [qaInput, setQaInput] = useState('');
  const [qaLoading, setQaLoading] = useState(false);

  const selectedRecord = records.find((r) => r.tag === selectedTag) || null;

  const openMistakePage = (rec: MistakeRecord) => {
    setSelectedTag(rec.tag);
    setLessonError('');
    setDrillInputs({});
    setDrillDone({});
    setDrillHints({});
    setTransferInput('');
    setTransferResult(null);
    setQaMessages([]);
    setQaInput('');
  };

  const loadOrGenerateLesson = async (rec: MistakeRecord, forceRefresh = false) => {
    if (!forceRefresh && rec.cachedLesson) return;
    if (!settings.geminiApiKey.trim()) {
      setLessonError('يرجى إضافة مفتاح Gemini API في الإعدادات أولاً لتوليد الدرس العميق.');
      return;
    }
    setLessonLoading(true);
    setLessonError('');
    try {
      const lesson: MistakeDeepLesson = await generateMistakeLessonWithAI({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        mistakeTag: rec.tag,
        examples: rec.examples.map((e) => ({
          wrongEn: e.wrongEn,
          correctedEn: e.correctedEn,
        })),
      });
      const updated = updateMistakeLessonCache(rec.tag, lesson);
      setRecords(updated);
    } catch (err) {
      setLessonError(err instanceof Error ? err.message : 'تعذر توليد الدرس العميق.');
    } finally {
      setLessonLoading(false);
    }
  };

  useEffect(() => {
    if (selectedRecord && !selectedRecord.cachedLesson && settings.geminiApiKey.trim()) {
      loadOrGenerateLesson(selectedRecord);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTag]);

  const handleTransferCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord || !transferInput.trim() || transferLoading) return;
    setTransferLoading(true);
    setTransferResult(null);
    try {
      const res = await verifyMistakeTransferSentenceWithAI({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        mistakeTag: selectedRecord.tag,
        userSentence: transferInput.trim(),
      });
      setTransferResult(res);
      if (res.passed) {
        recordDailyActivity('english', 1);
      }
    } catch (err) {
      setTransferResult({
        passed: false,
        feedbackAr: err instanceof Error ? err.message : 'تعذر التحقق من الجملة.',
      });
    } finally {
      setTransferLoading(false);
    }
  };

  const handleAskAI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord || !qaInput.trim() || qaLoading) return;
    const q = qaInput.trim();
    const hist: CorrectionQAItem[] = qaMessages.map((m) => ({
      role: m.role,
      text: m.text,
    }));
    setQaMessages((prev) => [...prev, { role: 'user', text: q }]);
    setQaInput('');
    setQaLoading(true);
    try {
      const latestEx = selectedRecord.examples[0];
      const res = await askAboutCorrectionWithAI({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        original: latestEx?.wrongEn || selectedRecord.tag,
        corrected: latestEx?.correctedEn || selectedRecord.tag,
        explanationAr:
          selectedRecord.cachedLesson?.goldenRuleAr ||
          latestEx?.rightExplainAr ||
          selectedRecord.tag,
        qaHistory: hist,
        question: q,
      });
      setQaMessages((prev) => [
        ...prev,
        { role: 'tutor', text: res.answerAr, exampleEn: res.exampleEn },
      ]);
    } catch (err) {
      setQaMessages((prev) => [
        ...prev,
        {
          role: 'tutor',
          text: err instanceof Error ? err.message : 'تعذر الاتصال بالمعلم.',
        },
      ]);
    } finally {
      setQaLoading(false);
    }
  };

  // --- DEDICATED MISTAKE MASTERY PAGE ---
  if (selectedRecord) {
    const lesson = selectedRecord.cachedLesson;
    return (
      <div className="space-y-5 max-w-3xl mx-auto">
        {/* Header */}
        <div className="bg-slate-900/85 border border-rose-500/35 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedTag(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1"
              >
                <ArrowRight className="w-3.5 h-3.5" /> قائمة الأخطاء
              </button>
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-extrabold ${
                  selectedRecord.mastered
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : selectedRecord.count >= 3
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                تكرر {selectedRecord.count} مرات
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-white pt-1" dir="ltr">
              {selectedRecord.tag}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setRecords(toggleMistakeMastered(selectedRecord.tag, !selectedRecord.mastered))
              }
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition ${
                selectedRecord.mastered
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {selectedRecord.mastered ? 'تم الإتقان ✓' : 'تحديد كمُتقَن'}
            </button>
            <button
              type="button"
              onClick={() => {
                setRecords(deleteMistakeRecord(selectedRecord.tag));
                setSelectedTag(null);
              }}
              className="p-2 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
              title="حذف الخطأ"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 1. Student's Actual Past Occurrences */}
        {selectedRecord.examples.length > 0 && (
          <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-4 space-y-2.5">
            <h4 className="text-xs font-extrabold text-slate-300">
              📝 جُملك السابقة التي ظهر فيها هذا الخطأ:
            </h4>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {selectedRecord.examples.map((ex, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-xs space-y-1"
                >
                  <div className="text-rose-300 line-through" dir="ltr">
                    ✗ {ex.wrongEn}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-emerald-300 font-bold" dir="ltr">
                      ✓ {ex.correctedEn}
                    </span>
                    <button
                      type="button"
                      onClick={() => speakEnglish(ex.correctedEn)}
                      className="text-sky-300 hover:text-sky-200"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 2. Cognitive Psychology Deep Lesson */}
        <div className="bg-slate-900/85 border border-indigo-500/35 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-extrabold text-indigo-300 flex items-center gap-2">
              <Brain className="w-4 h-4" /> شرح كامل للخطأ (التحليل المقارن وعلم النفس اللغوي)
            </h4>
            <button
              type="button"
              disabled={lessonLoading}
              onClick={() => loadOrGenerateLesson(selectedRecord, true)}
              className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 text-xs font-bold"
            >
              {lessonLoading ? 'جاري التحضير...' : lesson ? 'تحديث التمارين' : 'توليد الدرس الآن'}
            </button>
          </div>

          {lessonError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {lessonError}
            </div>
          )}

          {lessonLoading && (
            <div className="text-xs text-indigo-300 flex items-center gap-2 py-4">
              <Sparkles className="w-4 h-4 animate-pulse" /> المعلم يجهز لك درساً كاملاً وتمارين مخصصة لهذا الخطأ...
            </div>
          )}

          {lesson && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-rose-950/25 border border-rose-500/25 text-xs sm:text-sm text-rose-100 leading-relaxed">
                <strong className="text-rose-300 block mb-1">🧠 ليه مخنا بيغلط الغلطة دي؟</strong>
                {lesson.whyArabicSpeakersMakeItAr}
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-950/25 border border-emerald-500/30 text-xs sm:text-sm text-emerald-100 leading-relaxed">
                <strong className="text-emerald-300 block mb-1">⭐ القاعدة الذهبية (احفظها):</strong>
                {lesson.goldenRuleAr}
              </div>

              {/* Contrastive Pairs */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-300">
                  ⚖️ مقارنة مباشرة (الغلط مقابل الصح):
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {lesson.contrastivePairs.map((pair, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1 text-xs"
                    >
                      <div className="text-rose-300 line-through" dir="ltr">
                        ✗ {pair.wrong}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-emerald-300 font-bold text-sm" dir="ltr">
                          ✓ {pair.right}
                        </span>
                        <button
                          type="button"
                          onClick={() => speakEnglish(pair.right)}
                          className="text-sky-300"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="text-slate-400">{pair.noteAr}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3. Spot & Fix the Error Drill */}
              <div className="space-y-3 pt-2 border-t border-slate-800">
                <div className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                  <Lightbulb className="w-4 h-4" /> تمرين 1: اكتشف الغلط في الجمل دي وصلّحه بنفسك:
                </div>
                {lesson.spotErrorDrills.map((d, idx) => {
                  const isDone = drillDone[idx];
                  return (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-rose-300" dir="ltr">
                          {d.brokenSentence}
                        </span>
                        <button
                          type="button"
                          onClick={() => setDrillHints((p) => ({ ...p, [idx]: !p[idx] }))}
                          className="text-[11px] text-amber-300 hover:underline shrink-0"
                        >
                          {drillHints[idx] ? 'إخفاء التلميح' : 'تلميح'}
                        </button>
                      </div>
                      {drillHints[idx] && (
                        <p className="text-[11px] text-amber-200/80">💡 {d.hintAr}</p>
                      )}
                      {isDone ? (
                        <div className="text-xs font-bold text-emerald-300" dir="ltr">
                          ✓ ممتاز! {d.fixedSentence}
                        </div>
                      ) : (
                        <input
                          type="text"
                          dir="ltr"
                          value={drillInputs[idx] || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDrillInputs((p) => ({ ...p, [idx]: val }));
                            if (normalizeEnglish(val) === normalizeEnglish(d.fixedSentence)) {
                              setDrillDone((p) => ({ ...p, [idx]: true }));
                              recordDailyActivity('english', 1);
                            }
                          }}
                          placeholder="اكتب الجملة بعد التصحيح..."
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 4. Active Transfer Test: Write your own new sentence */}
              <form
                onSubmit={handleTransferCheck}
                className="space-y-2.5 pt-2 border-t border-slate-800"
              >
                <div className="text-xs font-extrabold text-sky-300">
                  ✍️ تمرين 2: ألّف جملة جديدة من دماغك تطبق القاعدة الصح:
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={transferInput}
                    onChange={(e) => setTransferInput(e.target.value)}
                    placeholder="Write a new English sentence using this rule..."
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    disabled={transferLoading || !transferInput.trim()}
                    className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-xs font-bold text-white"
                  >
                    {transferLoading ? '...' : 'اختبر جملتي'}
                  </button>
                </div>
                {transferResult && (
                  <div
                    className={`p-3 rounded-xl text-xs space-y-1 border ${
                      transferResult.passed
                        ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                        : 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                    }`}
                  >
                    <p className="font-bold">
                      {transferResult.passed ? '🎉 ممتاز!' : '⚠️ قريب جداً:'}{' '}
                      {transferResult.feedbackAr}
                    </p>
                    {transferResult.betterVersion && (
                      <p className="text-sky-300" dir="ltr">
                        ✨ {transferResult.betterVersion}
                      </p>
                    )}
                  </div>
                )}
              </form>
            </div>
          )}
        </div>

        {/* 5. Free Discussion with AI on this specific mistake */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
            <HelpCircle className="w-4 h-4" /> عندك أي استفسار أو نقاش مع المعلم عن هذا الخطأ؟
          </div>

          {qaMessages.length > 0 && (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {qaMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl text-xs space-y-1 ${
                    m.role === 'user'
                      ? 'bg-indigo-600/25 border border-indigo-500/30 text-white'
                      : 'bg-slate-950 border border-slate-800 text-slate-200'
                  }`}
                >
                  <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                  {m.exampleEn && (
                    <div className="flex items-center justify-between gap-2 text-sky-300" dir="ltr">
                      <span>{m.exampleEn}</span>
                      <button type="button" onClick={() => speakEnglish(m.exampleEn!)}>
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAskAI} className="flex gap-2">
            <input
              type="text"
              value={qaInput}
              onChange={(e) => setQaInput(e.target.value)}
              placeholder="ناقش المعلم أو اسأله عن أي تفصيلة في هذا الخطأ..."
              className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={qaLoading || !qaInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-bold text-white flex items-center gap-1"
            >
              <Send className="w-3.5 h-3.5" /> {qaLoading ? '...' : 'اسأل'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // --- PRIORITY LIST OF ERRORS ---
  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <div className="bg-slate-900/80 border border-rose-500/30 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400" /> قسم مراجعة الأخطاء (مرتب بالأولوية)
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            الأخطاء المتكررة كثيراً تظهر بالأحمر في المقدمة — اضغط على أي خطأ لتتعلمه بالكامل وتمارين عدم تكراره
          </p>
        </div>
        <span className="text-xs font-bold text-slate-300">
          الإجمالي: {records.filter((r) => !r.mastered).length} نشط
        </span>
      </div>

      {records.length === 0 ? (
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
          <p className="text-sm font-bold text-white">لا توجد أخطاء مسجلة حتى الآن!</p>
          <p className="text-xs text-slate-400">
            أي خطأ يكتشفه «فاحص الجمل» سيتم تسجيله هنا تلقائياً لترجعه وتتقنه.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {records.map((rec) => {
            const isCritical = !rec.mastered && rec.count >= 3;
            const isWarning = !rec.mastered && rec.count === 2;
            const latest = rec.examples[0];

            return (
              <button
                key={rec.tag}
                type="button"
                onClick={() => openMistakePage(rec)}
                className={`w-full text-right p-4 rounded-2xl border transition flex flex-col gap-2 ${
                  rec.mastered
                    ? 'bg-emerald-950/20 border-emerald-500/30 opacity-75 hover:opacity-100'
                    : isCritical
                    ? 'bg-rose-950/35 border-rose-500/60 hover:border-rose-400'
                    : isWarning
                    ? 'bg-amber-950/25 border-amber-500/40 hover:border-amber-400'
                    : 'bg-slate-900/75 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-sm text-white" dir="ltr">
                    {rec.tag}
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold ${
                        rec.mastered
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : isCritical
                          ? 'bg-rose-600 text-white'
                          : isWarning
                          ? 'bg-amber-500/25 text-amber-200'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {rec.mastered
                        ? 'تم الإتقان ✓'
                        : isCritical
                        ? `أولوية قصوى • ${rec.count}×`
                        : `تكرر ${rec.count}×`}
                    </span>
                    <span className="text-xs text-sky-300 font-bold">افتح الدرس ←</span>
                  </div>
                </div>

                {latest && (
                  <div className="text-xs space-y-0.5" dir="ltr">
                    <div className="text-rose-300/90 line-through truncate">✗ {latest.wrongEn}</div>
                    <div className="text-emerald-300 truncate">✓ {latest.correctedEn}</div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
