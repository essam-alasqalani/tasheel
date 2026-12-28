import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Headphones,
  HelpCircle,
  Lightbulb,
  Play,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { addRecallCard } from '../../db/database';
import {
  askAboutCorrectionWithAI,
  checkSentenceBeforeSendWithAI,
  evaluateListeningWithAI,
  generateListeningChallengeWithAI,
  generateSituationPromptWithAI,
  type CorrectionQAItem,
  type SentenceCheckResult,
} from '../../services/geminiService';
import type { AppSettings } from '../../types/recall';
import { getArabicPhonetic } from '../../utils/englishPhonetics';
import { loadMistakeRecords, recordMistakeOccurrence } from '../../utils/mistakeStore';
import { recordDailyActivity } from '../../utils/streakTracker';
import { speakEnglish } from '../../utils/textMatch';

interface EnglishFluencyLabProps {
  settings: AppSettings;
  onCardAdded: () => void;
  onOpenErrorReview?: () => void;
}

const TOPICS = [
  'Everyday life & conversations',
  'Gaming & chatting with friends',
  'Programming, tech & work',
  'Travel, food & social situations',
];

export function EnglishFluencyLab({
  settings,
  onCardAdded,
  onOpenErrorReview,
}: EnglishFluencyLabProps) {
  const [labMode, setLabMode] = useState<'express15' | 'listening'>('express15');
  const [level, setLevel] = useState<'A2' | 'B1' | 'B2'>('B1');
  const [topic, setTopic] = useState(TOPICS[0]);

  // --- MODE 1: 15-SECOND SILENT EXPRESSION DRILL ---
  const [thinkDuration, setThinkDuration] = useState(15);
  const [situationLoading, setSituationLoading] = useState(false);
  const [situationError, setSituationError] = useState('');
  const [situation, setSituation] = useState<{
    situationAr: string;
    hintChunkEn: string;
  } | null>(null);
  const [showSituationHint, setShowSituationHint] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'thinking' | 'typing' | 'checked'>('idle');
  const [secondsLeft, setSecondsLeft] = useState(15);
  const [typedDraft, setTypedDraft] = useState('');
  const [checkLoading, setCheckLoading] = useState(false);
  const [checkResult, setCheckResult] = useState<{
    res: SentenceCheckResult;
    repeatCount: number;
  } | null>(null);
  const [savedExpressCard, setSavedExpressCard] = useState(false);

  // Follow-up AI discussion on the 15s drill
  const [qaMessages, setQaMessages] = useState<
    { role: 'user' | 'tutor'; text: string; exampleEn?: string }[]
  >([]);
  const [qaInput, setQaInput] = useState('');
  const [qaLoading, setQaLoading] = useState(false);

  // --- MODE 2: LISTENING COMPREHENSION ---
  const [listenSpeed, setListenSpeed] = useState<1 | 1.15>(1);
  const [listenLoading, setListenLoading] = useState(false);
  const [listenError, setListenError] = useState('');
  const [listenChallenge, setListenChallenge] = useState<{
    sentenceEn: string;
    meaningAr: string;
    keyPhrase: string;
    tipAr: string;
  } | null>(null);
  const [listenInput, setListenInput] = useState('');
  const [listenEvalLoading, setListenEvalLoading] = useState(false);
  const [listenEval, setListenEval] = useState<{
    accurate: boolean;
    feedbackAr: string;
    missedPartAr: string;
  } | null>(null);
  const [listenRevealed, setListenRevealed] = useState(false);
  const [savedListenCard, setSavedListenCard] = useState(false);

  // Countdown for 15s silent thinking
  useEffect(() => {
    if (phase !== 'thinking') return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setPhase('typing');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  const startNew15sDrill = async () => {
    if (!settings.geminiApiKey.trim()) {
      setSituationError('يرجى إضافة مفتاح Gemini API في الإعدادات أولاً.');
      return;
    }
    setSituationError('');
    setSituationLoading(true);
    setCheckResult(null);
    setTypedDraft('');
    setShowSituationHint(false);
    setSavedExpressCard(false);
    setQaMessages([]);
    setQaInput('');

    const weakMistakes = loadMistakeRecords()
      .filter((r) => !r.mastered)
      .slice(0, 4)
      .map((r) => r.tag);

    try {
      const promptData = await generateSituationPromptWithAI({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        level,
        topic,
        weakMistakes,
      });
      setSituation(promptData);
      setSecondsLeft(thinkDuration);
      setPhase('thinking');
    } catch (err) {
      setSituationError(err instanceof Error ? err.message : 'تعذر تحضير الموقف.');
    } finally {
      setSituationLoading(false);
    }
  };

  const handleSubmit15sExpression = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedDraft.trim() || !situation || checkLoading) return;
    setCheckLoading(true);
    setSituationError('');

    const records = loadMistakeRecords();
    const countsMap: Record<string, number> = {};
    for (const r of records) countsMap[r.tag] = r.count;

    try {
      const res = await checkSentenceBeforeSendWithAI({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        sentenceEn: typedDraft.trim(),
        intendedAr: situation.situationAr,
        tone: topic.includes('Gaming') ? 'gaming' : topic.includes('work') ? 'formal' : 'casual',
        pastMistakeCounts: countsMap,
      });

      let repeatCount = 0;
      if (res.mistakeTag && res.verdict !== 'correct') {
        const updated = recordMistakeOccurrence({
          tag: res.mistakeTag,
          wrongEn: typedDraft.trim(),
          correctedEn: res.correctedEn,
          wrongExplainAr: res.wrongExplainAr,
          rightExplainAr: res.rightExplainAr,
        });
        const found = updated.find(
          (r) => r.tag.toLowerCase() === res.mistakeTag.toLowerCase()
        );
        repeatCount = found?.count || 1;
      }

      setCheckResult({ res, repeatCount });
      setPhase('checked');
      recordDailyActivity('english', 1);
    } catch (err) {
      setSituationError(err instanceof Error ? err.message : 'تعذر تقييم الجملة.');
    } finally {
      setCheckLoading(false);
    }
  };

  const handleAskFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = qaInput.trim();
    if (!q || !checkResult || qaLoading) return;
    const hist: CorrectionQAItem[] = qaMessages.map((m) => ({ role: m.role, text: m.text }));
    setQaMessages((p) => [...p, { role: 'user', text: q }]);
    setQaInput('');
    setQaLoading(true);
    try {
      const ans = await askAboutCorrectionWithAI({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        original: typedDraft.trim(),
        corrected: checkResult.res.correctedEn,
        explanationAr: checkResult.res.rightExplainAr || checkResult.res.explanationAr,
        qaHistory: hist,
        question: q,
      });
      setQaMessages((p) => [
        ...p,
        { role: 'tutor', text: ans.answerAr, exampleEn: ans.exampleEn },
      ]);
    } catch (err) {
      setQaMessages((p) => [
        ...p,
        { role: 'tutor', text: err instanceof Error ? err.message : 'تعذر الرد.' },
      ]);
    } finally {
      setQaLoading(false);
    }
  };

  const startNewListening = async () => {
    if (!settings.geminiApiKey.trim()) {
      setListenError('يرجى إضافة مفتاح Gemini API في الإعدادات أولاً.');
      return;
    }
    setListenError('');
    setListenLoading(true);
    setListenInput('');
    setListenEval(null);
    setListenRevealed(false);
    setSavedListenCard(false);
    try {
      const ch = await generateListeningChallengeWithAI({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        level,
        topic,
      });
      setListenChallenge(ch);
      speakEnglish(ch.sentenceEn, listenSpeed);
    } catch (err) {
      setListenError(err instanceof Error ? err.message : 'تعذر توليد تمرين الاستماع.');
    } finally {
      setListenLoading(false);
    }
  };

  const handleCheckListening = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!listenChallenge || !listenInput.trim() || listenEvalLoading) return;
    setListenEvalLoading(true);
    setListenError('');
    try {
      const ev = await evaluateListeningWithAI({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        sentenceEn: listenChallenge.sentenceEn,
        expectedMeaningAr: listenChallenge.meaningAr,
        userUnderstanding: listenInput.trim(),
      });
      setListenEval(ev);
      setListenRevealed(true);
      recordDailyActivity('english', 1);
    } catch (err) {
      setListenError(err instanceof Error ? err.message : 'تعذر تقييم الفهم.');
    } finally {
      setListenEvalLoading(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      {/* Mode Switcher + Level/Topic Bar */}
      <div className="bg-slate-900/80 border border-indigo-500/30 rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setLabMode('express15')}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              labMode === 'express15'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-950 text-slate-300 border border-slate-800'
            }`}
          >
            <Clock className="w-4 h-4" /> عبّر عن الفكرة في {thinkDuration}ث
          </button>
          <button
            type="button"
            onClick={() => setLabMode('listening')}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              labMode === 'listening'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-950 text-slate-300 border border-slate-800'
            }`}
          >
            <Headphones className="w-4 h-4" /> الاستماع السريع (بدون نص)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">المستوى:</span>
          {(['A2', 'B1', 'B2'] as const).map((lv) => (
            <button
              key={lv}
              type="button"
              onClick={() => setLevel(lv)}
              className={`px-2.5 py-1 rounded-lg font-bold ${
                level === lv
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-950 border border-slate-800 text-slate-400'
              }`}
            >
              {lv}
            </button>
          ))}

          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 mr-auto"
          >
            {TOPICS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ======================================================= */}
      {/* MODE 1: 15-SECOND SILENT EXPRESSION DRILL               */}
      {/* ======================================================= */}
      {labMode === 'express15' && (
        <div className="bg-slate-900/85 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-white">
                تدريب «عبّر في سرك خلال {thinkDuration} ثانية ثم اكتبها»
              </h3>
              <p className="text-[11px] text-slate-400">
                رتّب الجملة في دماغك أثناء المؤقت بدون ضغط الكتابة، وبعدها اكتبها براحتك ليصححها المعلم ويتابع أخطاءك المتكررة.
              </p>
            </div>
            <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
              {[10, 15, 20].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setThinkDuration(sec)}
                  className={`px-2 py-1 rounded-lg font-bold ${
                    thinkDuration === sec ? 'bg-indigo-600 text-white' : 'text-slate-400'
                  }`}
                >
                  {sec}ث
                </button>
              ))}
            </div>
          </div>

          {situationError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
              {situationError}
            </div>
          )}

          {phase === 'idle' && (
            <button
              type="button"
              disabled={situationLoading}
              onClick={startNew15sDrill}
              className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4" />
              {situationLoading ? 'جاري تحضير الموقف...' : 'ابدأ موقف جديد (مع مؤقت التفكير)'}
            </button>
          )}

          {situation && phase !== 'idle' && (
            <div className="space-y-4">
              <div className="p-5 rounded-xl bg-slate-950/85 border border-indigo-500/35 text-center space-y-2">
                <div className="text-[11px] font-bold text-indigo-300">الموقف (عبّر عنه بالإنجليزي):</div>
                <p className="text-base sm:text-lg font-extrabold text-white leading-relaxed">
                  {situation.situationAr}
                </p>
                {situation.hintChunkEn && (
                  <div>
                    {showSituationHint ? (
                      <span className="inline-block px-3 py-1 rounded-lg bg-amber-500/15 text-amber-300 text-xs font-bold" dir="ltr">
                        💡 {situation.hintChunkEn}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowSituationHint(true)}
                        className="text-[11px] text-amber-300 hover:underline"
                      >
                        تلميح ببداية التعبير
                      </button>
                    )}
                  </div>
                )}
              </div>

              {phase === 'thinking' && (
                <div className="p-5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-center space-y-3">
                  <div className="text-4xl font-mono font-extrabold text-amber-300">
                    {secondsLeft} ثانية
                  </div>
                  <p className="text-xs text-amber-100">
                    قل الجملة في سرك الآن... ستُفتح خانة الكتابة فور انتهاء المؤقت!
                  </p>
                  <button
                    type="button"
                    onClick={() => setPhase('typing')}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                  >
                    جاهز للكتابة الآن ←
                  </button>
                </div>
              )}

              {(phase === 'typing' || phase === 'checked') && (
                <form onSubmit={handleSubmit15sExpression} className="space-y-3">
                  <textarea
                    rows={2}
                    dir="ltr"
                    autoFocus
                    disabled={phase === 'checked'}
                    value={typedDraft}
                    onChange={(e) => setTypedDraft(e.target.value)}
                    placeholder="اكتب الآن الجملة التي كونتها في سرك..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 disabled:opacity-75"
                  />
                  {phase === 'typing' && (
                    <button
                      type="submit"
                      disabled={checkLoading || !typedDraft.trim()}
                      className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-sm font-extrabold text-white"
                    >
                      {checkLoading ? 'المعلم يصحح جملتك...' : 'صحّح جملتي يا معلم ✓'}
                    </button>
                  )}
                </form>
              )}

              {phase === 'checked' && checkResult && (
                <div className="space-y-3 pt-2 border-t border-slate-800">
                  {checkResult.repeatCount >= 2 && (
                    <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-bold text-rose-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-rose-400" />
                        تنبيه: تكرر هذا الخطأ {checkResult.repeatCount} مرات (
                        <span dir="ltr">{checkResult.res.mistakeTag}</span>)!
                      </span>
                      {onOpenErrorReview && (
                        <button
                          type="button"
                          onClick={onOpenErrorReview}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px]"
                        >
                          راجع الخطأ ←
                        </button>
                      )}
                    </div>
                  )}

                  <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-extrabold ${
                          checkResult.res.verdict === 'correct'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {checkResult.res.verdict === 'correct'
                          ? '✓ جملتك ممتازة!'
                          : '💡 التصحيح والتوضيح:'}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => speakEnglish(checkResult.res.correctedEn)}
                          className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-300 text-xs font-bold flex items-center gap-1"
                        >
                          <Volume2 className="w-3.5 h-3.5" /> اسمع
                        </button>
                        <button
                          type="button"
                          disabled={savedExpressCard}
                          onClick={async () => {
                            await addRecallCard(
                              'english',
                              'تشانكس وجمل من فاحص الأخطاء',
                              {
                                mode: 'english',
                                subType: 'chunk',
                                sentence:
                                  checkResult.res.nativeAlternative || checkResult.res.correctedEn,
                                meaningAr: situation.situationAr,
                                hints: [checkResult.res.rightExplainAr || checkResult.res.explanationAr],
                              },
                              false
                            );
                            setSavedExpressCard(true);
                            onCardAdded();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          {savedExpressCard ? 'في المذاكرة ✓' : 'احفظ للمذاكرة'}
                        </button>
                      </div>
                    </div>

                    <div className="text-base font-extrabold text-emerald-300" dir="ltr">
                      ✓ {checkResult.res.correctedEn}
                    </div>
                    <div className="inline-block px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-xs font-bold text-sky-300">
                      النطق: {getArabicPhonetic(checkResult.res.correctedEn)}
                    </div>

                    {checkResult.res.wrongExplainAr && (
                      <div className="p-2.5 rounded-lg bg-rose-950/30 border border-rose-500/25 text-xs text-rose-200">
                        <strong>❌ الغلط فين؟</strong> {checkResult.res.wrongExplainAr}
                      </div>
                    )}
                    <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/25 text-xs text-emerald-200">
                      <strong>✅ الصح ببساطة:</strong>{' '}
                      {checkResult.res.rightExplainAr || checkResult.res.explanationAr}
                    </div>
                    {checkResult.res.tipAr && (
                      <p className="text-xs text-amber-200">📌 {checkResult.res.tipAr}</p>
                    )}
                  </div>

                  {/* Discuss with AI */}
                  <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                    <div className="text-xs font-bold text-amber-300 flex items-center gap-1">
                      <HelpCircle className="w-3.5 h-3.5" /> ناقش المعلم في التصحيح:
                    </div>
                    {qaMessages.map((m, i) => (
                      <div
                        key={i}
                        className={`p-2.5 rounded-xl text-xs space-y-1 ${
                          m.role === 'user'
                            ? 'bg-indigo-600/25 text-white'
                            : 'bg-slate-900 text-slate-200'
                        }`}
                      >
                        <p>{m.text}</p>
                        {m.exampleEn && (
                          <div className="text-sky-300 flex items-center justify-between" dir="ltr">
                            <span>{m.exampleEn}</span>
                            <button type="button" onClick={() => speakEnglish(m.exampleEn!)}>
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                    <form onSubmit={handleAskFollowUp} className="flex gap-2">
                      <input
                        type="text"
                        value={qaInput}
                        onChange={(e) => setQaInput(e.target.value)}
                        placeholder="اسأل المعلم عن أي تفصيلة في الخطأ..."
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={qaLoading || !qaInput.trim()}
                        className="px-3.5 py-2 rounded-xl bg-amber-600 text-xs font-bold text-white flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" /> {qaLoading ? '...' : 'اسأل'}
                      </button>
                    </form>
                  </div>

                  <button
                    type="button"
                    disabled={situationLoading}
                    onClick={startNew15sDrill}
                    className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-extrabold text-white"
                  >
                    {situationLoading ? 'جاري التحضير...' : 'موقف جديد ←'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ======================================================= */}
      {/* MODE 2: LISTENING COMPREHENSION (AUDIO FIRST)           */}
      {/* ======================================================= */}
      {labMode === 'listening' && (
        <div className="bg-slate-900/85 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-white">
                تدريب «الاستماع السريع» (اسمع واكتب ماذا فهمت)
              </h3>
              <p className="text-[11px] text-slate-400">
                اسمع الجملة بالسرعة الطبيعية بدون نص، واكتب المعنى الذي فهمته لتدريب أذنك.
              </p>
            </div>
            <div className="flex gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
              {[
                { v: 1 as const, label: 'عادي 1×' },
                { v: 1.15 as const, label: 'سريع 1.15×' },
              ].map((s) => (
                <button
                  key={s.v}
                  type="button"
                  onClick={() => setListenSpeed(s.v)}
                  className={`px-2.5 py-1 rounded-lg font-bold ${
                    listenSpeed === s.v ? 'bg-sky-600 text-white' : 'text-slate-400'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {listenError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
              {listenError}
            </div>
          )}

          {!listenChallenge ? (
            <button
              type="button"
              disabled={listenLoading}
              onClick={startNewListening}
              className="w-full py-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2"
            >
              <Headphones className="w-4 h-4" />
              {listenLoading ? 'جاري تجهيز الجملة الصوتية...' : 'ابدأ الاستماع لجملة جديدة'}
            </button>
          ) : (
            <div className="space-y-4">
              <div className="p-5 rounded-xl bg-sky-950/30 border border-sky-500/35 text-center space-y-3">
                <button
                  type="button"
                  onClick={() => speakEnglish(listenChallenge.sentenceEn, listenSpeed)}
                  className="px-6 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-sm inline-flex items-center gap-2"
                >
                  <Volume2 className="w-5 h-5" /> إعادة الاستماع للجملة
                </button>
                {!listenRevealed && (
                  <p className="text-xs text-slate-400">
                    النص مخفي عمداً — ركز في السمع واكتب إيه اللي فهمته بالعربي أو الإنجليزي:
                  </p>
                )}
              </div>

              {!listenRevealed && (
                <form onSubmit={handleCheckListening} className="space-y-3">
                  <textarea
                    rows={2}
                    value={listenInput}
                    onChange={(e) => setListenInput(e.target.value)}
                    placeholder="اكتب ماذا فهمت من الجملة (بالعربي أو الإنجليزي)..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-sky-500"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={listenEvalLoading || !listenInput.trim()}
                      className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-sm font-bold text-white"
                    >
                      {listenEvalLoading ? 'جاري التقييم...' : 'تحقق من فهمي ✓'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setListenRevealed(true)}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                    >
                      إظهار النص
                    </button>
                  </div>
                </form>
              )}

              {listenEval && (
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                    listenEval.accurate
                      ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                      : 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                  }`}
                >
                  <div className="font-extrabold flex items-center gap-1.5">
                    {listenEval.accurate ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Lightbulb className="w-4 h-4 text-amber-400" />
                    )}
                    {listenEval.feedbackAr}
                  </div>
                  {listenEval.missedPartAr && <p>👂 {listenEval.missedPartAr}</p>}
                </div>
              )}

              {listenRevealed && (
                <div className="p-4 rounded-xl bg-slate-950/85 border border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-sky-300">النص الكامل:</span>
                    <button
                      type="button"
                      disabled={savedListenCard}
                      onClick={async () => {
                        await addRecallCard(
                          'english',
                          'تشانكس وجمل من فاحص الأخطاء',
                          {
                            mode: 'english',
                            subType: 'chunk',
                            sentence: listenChallenge.sentenceEn,
                            meaningAr: listenChallenge.meaningAr,
                            notes: listenChallenge.tipAr,
                          },
                          false
                        );
                        setSavedListenCard(true);
                        onCardAdded();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      {savedListenCard ? 'في المذاكرة ✓' : 'احفظ للمذاكرة'}
                    </button>
                  </div>
                  <p className="text-base font-extrabold text-white" dir="ltr">
                    {listenChallenge.sentenceEn}
                  </p>
                  <div className="inline-block px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-xs font-bold text-sky-300">
                    النطق: {getArabicPhonetic(listenChallenge.sentenceEn)}
                  </div>
                  <p className="text-xs text-emerald-300 font-bold">
                    المعنى: {listenChallenge.meaningAr}
                  </p>
                  {listenChallenge.tipAr && (
                    <p className="text-xs text-amber-200">
                      <Sparkles className="w-3.5 h-3.5 inline ml-1" />
                      {listenChallenge.tipAr}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={listenLoading}
                    onClick={startNewListening}
                    className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-extrabold text-white mt-2"
                  >
                    {listenLoading ? 'جاري التحميل...' : 'جملة استماع جديدة ←'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
