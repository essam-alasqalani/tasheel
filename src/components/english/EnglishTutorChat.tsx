import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  HelpCircle,
  Languages,
  Lightbulb,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  User,
  Volume2,
  X,
} from 'lucide-react';
import { addRecallCard } from '../../db/database';
import {
  askAboutCorrectionWithAI,
  callEnglishTutorWithAI,
  type CorrectionQAItem,
  type TutorChatMessage,
  type TutorTurnResult,
} from '../../services/geminiService';
import type { AppSettings, RecallCard } from '../../types/recall';
import { recordDailyActivity } from '../../utils/streakTracker';
import { speakEnglish } from '../../utils/textMatch';

interface EnglishTutorChatProps {
  studiedCards: RecallCard[];
  settings: AppSettings;
  onCardAdded: () => void;
}

interface ChatItem {
  id: string;
  role: 'user' | 'tutor';
  text: string;
  arHint?: string;
  correction?: TutorTurnResult['correction'];
  suggestedChunk?: string;
  savedToDeck?: boolean;
}

const MISTAKES_STORAGE_KEY = 'smart_recall_tutor_mistakes_v1';
const CHAT_STORAGE_KEY = 'smart_recall_tutor_chat_v1';

const DEFAULT_WELCOME_MSG: ChatItem = {
  id: 'welcome',
  role: 'tutor',
  text: "Hey! I'm your personal English coach. Tell me about your day, or what you're working on right now — don't worry about making mistakes, I'll help you fix them and sound more natural!",
  arHint:
    'أهلاً! أنا معلمك الشخصي للإنجليزي. احكيلي عن يومك أو بتعمل إيه دلوقتي — ومتخافش من الأخطاء، هصلحهالك وأخليك تتكلم بشكل طبيعي أكتر!',
};

function loadSavedChat(): {
  messages: ChatItem[];
  level: 'A2' | 'B1' | 'B2';
  scenario: string;
  nextSuggestedChunk: string;
} {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        messages:
          Array.isArray(p.messages) && p.messages.length > 0
            ? p.messages.slice(-60)
            : [DEFAULT_WELCOME_MSG],
        level: p.level === 'A2' || p.level === 'B1' || p.level === 'B2' ? p.level : 'B1',
        scenario: typeof p.scenario === 'string' ? p.scenario : SCENARIOS[0].id,
        nextSuggestedChunk: typeof p.nextSuggestedChunk === 'string' ? p.nextSuggestedChunk : '',
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    messages: [DEFAULT_WELCOME_MSG],
    level: 'B1',
    scenario: SCENARIOS[0].id,
    nextSuggestedChunk: '',
  };
}

const SCENARIOS = [
  { id: 'Everyday life & friendly chat', label: 'محادثة يومية' },
  { id: 'Software programming, debugging & tech work', label: 'البرمجة والشغل' },
  { id: 'Gaming, anime & movies discussion', label: 'جيمنج وأنمي' },
  { id: 'Deep discussion, opinions & self-improvement', label: 'نقاش وتطوير' },
];

function loadPastMistakes(): string[] {
  try {
    const raw = localStorage.getItem(MISTAKES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-15) : [];
  } catch {
    return [];
  }
}

function savePastMistakes(list: string[]) {
  try {
    localStorage.setItem(MISTAKES_STORAGE_KEY, JSON.stringify(list.slice(-15)));
  } catch {
    // ignore storage errors
  }
}

export function EnglishTutorChat({
  studiedCards,
  settings,
  onCardAdded,
}: EnglishTutorChatProps) {
  const initialSaved = useMemo(() => loadSavedChat(), []);
  const [level, setLevel] = useState<'A2' | 'B1' | 'B2'>(initialSaved.level);
  const [scenario, setScenario] = useState(initialSaved.scenario);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [pastMistakes, setPastMistakes] = useState<string[]>(() => loadPastMistakes());
  const [showMistakesPanel, setShowMistakesPanel] = useState(false);

  const [messages, setMessages] = useState<ChatItem[]>(initialSaved.messages);
  const [shownArIds, setShownArIds] = useState<Record<string, boolean>>({});
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [failedRetryItem, setFailedRetryItem] = useState<ChatItem | null>(null);
  const [nextSuggestedChunk, setNextSuggestedChunk] = useState<string>(
    initialSaved.nextSuggestedChunk
  );

  useEffect(() => {
    try {
      localStorage.setItem(
        CHAT_STORAGE_KEY,
        JSON.stringify({
          messages: messages.slice(-60),
          level,
          scenario,
          nextSuggestedChunk,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [messages, level, scenario, nextSuggestedChunk]);
  const [qaTargetMsg, setQaTargetMsg] = useState<ChatItem | null>(null);
  const [qaMessages, setQaMessages] = useState<
    { role: 'user' | 'tutor'; text: string; exampleEn?: string }[]
  >([]);
  const [qaInput, setQaInput] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaError, setQaError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const openCorrectionQA = (msg: ChatItem) => {
    setQaTargetMsg(msg);
    setQaMessages([]);
    setQaInput('');
    setQaError('');
  };

  const submitCorrectionQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || !qaTargetMsg?.correction || qaLoading) return;
    setQaError('');
    const historyForApi: CorrectionQAItem[] = qaMessages.map((m) => ({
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
        original: qaTargetMsg.correction.original || qaTargetMsg.text,
        corrected: qaTargetMsg.correction.corrected || qaTargetMsg.text,
        explanationAr: qaTargetMsg.correction.explanationAr || '',
        qaHistory: historyForApi,
        question: q,
      });
      setQaMessages((prev) => [
        ...prev,
        { role: 'tutor', text: res.answerAr, exampleEn: res.exampleEn },
      ]);
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'تعذر إرسال الاستفسار.');
    } finally {
      setQaLoading(false);
    }
  };

  const studiedChunksList = useMemo(() => {
    const items: string[] = [];
    for (const c of studiedCards) {
      if (c.content.mode === 'english') {
        items.push(c.content.sentence || c.content.targetWord || '');
      }
      if (items.length >= 20) break;
    }
    return items.filter(Boolean);
  }, [studiedCards]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendTutorRequest = async (userItem: ChatItem, baseMessages: ChatItem[]) => {
    setErrorMsg('');
    setFailedRetryItem(null);
    setLoading(true);

    const historyForApi: TutorChatMessage[] = baseMessages
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({ role: m.role, text: m.text }));

    try {
      const res = await callEnglishTutorWithAI({
        apiKey: settings.geminiApiKey,
        model: settings.geminiModel,
        level,
        scenario,
        studiedChunks: studiedChunksList,
        pastMistakes,
        history: historyForApi,
        userMessage: userItem.text,
      });

      if (res.correction) {
        setMessages((prev) =>
          prev.map((m) => (m.id === userItem.id ? { ...m, correction: res.correction } : m))
        );
      }

      if (res.savedMistakeTag && res.correction?.hasError) {
        setPastMistakes((prev) => {
          if (prev.includes(res.savedMistakeTag!)) return prev;
          const updated = [...prev, res.savedMistakeTag!].slice(-15);
          savePastMistakes(updated);
          return updated;
        });
      }

      const tutorItem: ChatItem = {
        id: `t-${Date.now()}`,
        role: 'tutor',
        text: res.replyEn,
        arHint: res.replyArHint,
        suggestedChunk: res.suggestedChunkToUse,
      };
      setMessages((prev) => [...prev, tutorItem]);
      setNextSuggestedChunk(res.suggestedChunkToUse || '');
      recordDailyActivity('english', 1);

      if (autoSpeak && res.replyEn) {
        speakEnglish(res.replyEn);
      }
    } catch (err) {
      setFailedRetryItem(userItem);
      setErrorMsg(err instanceof Error ? err.message : 'تعذر الاتصال بالمعلم الذكي.');
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;

    if (!settings.geminiApiKey.trim()) {
      setErrorMsg('يرجى إضافة مفتاح Gemini API المجاني من صفحة «الإعدادات» أولاً.');
      return;
    }

    const userItem: ChatItem = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    const prevMsgs = messages;
    setMessages((prev) => [...prev, userItem]);
    setInput('');
    await sendTutorRequest(userItem, prevMsgs);
  };

  const handleSaveCorrectionCard = async (item: ChatItem) => {
    if (!item.correction) return;
    const sentence =
      item.correction.naturalAlternative || item.correction.corrected || item.text;
    await addRecallCard('english', 'أخطائي وتصحيحات المعلم', {
      mode: 'english',
      subType: 'chunk',
      sentence,
      meaningAr: item.correction.explanationAr,
      notes: `بدلاً من: ${item.correction.original}`,
      hints: [item.correction.explanationAr],
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === item.id ? { ...m, savedToDeck: true } : m))
    );
    onCardAdded();
  };

  const handleResetChat = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'tutor',
        text: "Let's start fresh! How's it going today? Tell me anything in English and I'll coach you step by step.",
        arHint: 'يلا نبدأ محادثة جديدة! أخبارك إيه النهارده؟ احكيلي أي حاجة بالإنجليزي وأنا هتابع معاك خطوة بخطوة.',
      },
    ]);
    setNextSuggestedChunk('');
    setErrorMsg('');
  };

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      {/* Setup & Controls Bar */}
      <div className="bg-slate-900/80 border border-sky-500/30 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-sky-300">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">المعلم الذكي للمحادثة</h3>
              <p className="text-[11px] text-slate-400">
                يصحح أخطاءك، يتذكر نقاط ضعفك، ويدربك على الـ Chunks التي درستها
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMistakesPanel((v) => !v)}
              className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              ملف أخطائي ({pastMistakes.length})
            </button>
            <button
              type="button"
              onClick={() => setAutoSpeak((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1 ${
                autoSpeak
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              {autoSpeak ? 'نطق تلقائي' : 'صامت'}
            </button>
            <button
              type="button"
              onClick={handleResetChat}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> محادثة جديدة
            </button>
          </div>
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
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-950 border border-slate-800 text-slate-400'
              }`}
            >
              {lv}
            </button>
          ))}

          <span className="text-slate-400 mr-2">الموضوع:</span>
          <select
            value={scenario}
            onChange={(e) => setScenario(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
          >
            {SCENARIOS.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.label}
              </option>
            ))}
          </select>
        </div>

        {showMistakesPanel && (
          <div className="p-3.5 rounded-xl bg-slate-950/85 border border-amber-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-300">
                الأخطاء المتكررة التي يراقبها المعلم لك:
              </span>
              {pastMistakes.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPastMistakes([]);
                    savePastMistakes([]);
                  }}
                  className="text-[11px] text-rose-400 hover:underline flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> مسح السجل
                </button>
              )}
            </div>
            {pastMistakes.length === 0 ? (
              <p className="text-xs text-slate-400">
                لا توجد أخطاء مسجلة بعد — ابدأ المحادثة وسيتعرف المعلم على نقاط ضعفك تلقائياً.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {pastMistakes.map((m, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200"
                    dir="ltr"
                  >
                    {m}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Missing API Key Banner */}
      {!settings.geminiApiKey.trim() && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 space-y-2 text-xs text-amber-100">
          <div className="font-extrabold text-amber-300 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4" /> لتشغيل المعلم الذكي مجاناً:
          </div>
          <ol className="list-decimal list-inside space-y-1 text-slate-200">
            <li>افتح Google AI Studio (`aistudio.google.com`) وسجل بحساب جوجل.</li>
            <li>اضغط **Get API key** ثم **Create API key** (مجاني تماماً).</li>
            <li>افتح تبويب **الإعدادات** في البرنامج والصق المفتاح ثم اضغط حفظ.</li>
          </ol>
        </div>
      )}

      {/* Chat Messages Area */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-4 max-h-[55vh] overflow-y-auto">
        {messages.map((msg) => (
          <div key={msg.id} className="space-y-2">
            <div
              className={`flex items-start gap-2.5 ${
                msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  msg.role === 'tutor'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                    : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                }`}
              >
                {msg.role === 'tutor' ? (
                  <Bot className="w-4 h-4" />
                ) : (
                  <User className="w-4 h-4" />
                )}
              </div>

              <div
                className={`max-w-[85%] rounded-2xl p-3.5 space-y-2 ${
                  msg.role === 'tutor'
                    ? 'bg-slate-950/90 border border-slate-800 text-slate-100'
                    : 'bg-indigo-600/25 border border-indigo-500/40 text-white'
                }`}
              >
                <p className="text-sm leading-relaxed" dir="ltr">
                  {msg.text}
                </p>

                {msg.role === 'tutor' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => speakEnglish(msg.text)}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 flex items-center gap-1"
                    >
                      <Volume2 className="w-3 h-3" /> استماع
                    </button>
                    {msg.arHint && (
                      <button
                        type="button"
                        onClick={() =>
                          setShownArIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                        }
                        className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center gap-1"
                      >
                        <Languages className="w-3 h-3" />
                        {shownArIds[msg.id] ? 'إخفاء الترجمة' : 'ترجمة الرد'}
                      </button>
                    )}
                  </div>
                )}

                {msg.role === 'tutor' && msg.arHint && shownArIds[msg.id] && (
                  <p className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded-xl p-2.5">
                    {msg.arHint}
                  </p>
                )}
              </div>
            </div>

            {/* Correction Feedback Box for User Message */}
            {msg.role === 'user' && msg.correction && (
              <div
                className={`mr-10 rounded-xl p-3.5 border text-xs space-y-2 ${
                  msg.correction.hasError
                    ? 'bg-amber-950/30 border-amber-500/35'
                    : 'bg-emerald-950/25 border-emerald-500/30'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`font-bold flex items-center gap-1.5 ${
                      msg.correction.hasError ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    {msg.correction.hasError ? (
                      <>
                        <Lightbulb className="w-3.5 h-3.5" /> تصحيح المعلم:
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" /> جملتك صحيحة وممتازة!
                      </>
                    )}
                  </span>

                  {(msg.correction.hasError || msg.correction.naturalAlternative) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openCorrectionQA(msg)}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-bold flex items-center gap-1"
                      >
                        <HelpCircle className="w-3 h-3" />
                        اسأل عن التصحيح
                      </button>
                      <button
                        type="button"
                        disabled={msg.savedToDeck}
                        onClick={() => handleSaveCorrectionCard(msg)}
                        className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-50 text-sky-300 font-bold flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        {msg.savedToDeck ? 'أُضيفت للمراجعة ✓' : 'أضف للمراجعة'}
                      </button>
                    </div>
                  )}
                </div>

                {msg.correction.hasError && (
                  <div className="space-y-1" dir="ltr">
                    <div className="text-rose-300 line-through text-xs">
                      {msg.correction.original}
                    </div>
                    <div className="text-emerald-300 font-bold text-sm">
                      ✓ {msg.correction.corrected}
                    </div>
                  </div>
                )}

                {msg.correction.explanationAr && (
                  <p className="text-slate-200 leading-relaxed">
                    💡 {msg.correction.explanationAr}
                  </p>
                )}

                {msg.correction.naturalAlternative && (
                  <div className="pt-1 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sky-300" dir="ltr">
                      ✨ Natural: <strong>{msg.correction.naturalAlternative}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => speakEnglish(msg.correction!.naturalAlternative!)}
                      className="text-[11px] text-sky-300 hover:underline flex items-center gap-1"
                    >
                      <Volume2 className="w-3 h-3" /> اسمعها
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-sky-300 px-2">
            <Sparkles className="w-4 h-4 animate-pulse" />
            المعلم يقرأ رسالتك ويجهز الرد والتصحيح...
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Suggested Chunk Hint + Input */}
      {nextSuggestedChunk && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-xs">
          <span className="text-indigo-200">
            💡 جرّب تستخدم في ردك:{' '}
            <strong className="text-white" dir="ltr">
              {nextSuggestedChunk}
            </strong>
          </span>
          <button
            type="button"
            onClick={() =>
              setInput((prev) =>
                prev ? `${prev} ${nextSuggestedChunk.replace(/\.\.\.$/, '')}` : nextSuggestedChunk.replace(/\.\.\.$/, '')
              )
            }
            className="px-2.5 py-1 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 font-bold"
          >
            استخدمها
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 flex flex-wrap items-center justify-between gap-2">
          <span>{errorMsg}</span>
          {failedRetryItem && !loading && (
            <button
              type="button"
              onClick={() =>
                sendTutorRequest(
                  failedRetryItem,
                  messages.filter((m) => m.id !== failedRetryItem.id)
                )
              }
              className="px-3 py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 text-white font-bold"
            >
              إعادة المحاولة الآن
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSend} className="flex gap-2">
        <input
          type="text"
          dir="ltr"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Write your reply in English (or ask a question)..."
          className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-sky-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="px-5 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-bold text-sm flex items-center gap-1.5"
        >
          <Send className="w-4 h-4" /> إرسال
        </button>
      </form>

      {/* Separate Correction Q&A Modal */}
      {qaTargetMsg && qaTargetMsg.correction && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-amber-500/40 rounded-2xl p-5 space-y-4 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="text-sm font-extrabold text-amber-300 flex items-center gap-2">
                <HelpCircle className="w-4 h-4" /> استفسار عن التصحيح (منفصل عن المحادثة)
              </span>
              <button
                type="button"
                onClick={() => setQaTargetMsg(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-xs space-y-1.5">
              {qaTargetMsg.correction.hasError && (
                <div className="text-rose-300 line-through" dir="ltr">
                  {qaTargetMsg.correction.original}
                </div>
              )}
              <div className="text-emerald-300 font-bold" dir="ltr">
                ✓ {qaTargetMsg.correction.corrected || qaTargetMsg.text}
              </div>
              {qaTargetMsg.correction.explanationAr && (
                <div className="text-slate-300">{qaTargetMsg.correction.explanationAr}</div>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                'ليه التصحيح كده؟',
                'اديني 3 أمثلة تانية عليها',
                'إيه الفرق بينها وبين جملتي؟',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={qaLoading}
                  onClick={() => submitCorrectionQuestion(q)}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/30 text-[11px] font-bold"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 min-h-[120px] max-h-[35vh] pr-1">
              {qaMessages.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  اسأل أي سؤال بالعربي أو الإنجليزي عن هذا الخطأ أو القاعدة، ولن يؤثر على المحادثة الرئيسية.
                </p>
              ) : (
                qaMessages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl text-xs space-y-2 ${
                      m.role === 'user'
                        ? 'bg-indigo-600/25 border border-indigo-500/30 text-white mr-6'
                        : 'bg-slate-950 border border-slate-800 text-slate-200 ml-6'
                    }`}
                  >
                    <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                    {m.exampleEn && (
                      <div className="p-2 rounded-lg bg-sky-950/40 border border-sky-500/25 flex items-center justify-between gap-2">
                        <span className="text-sky-200 font-semibold" dir="ltr">
                          {m.exampleEn}
                        </span>
                        <button
                          type="button"
                          onClick={() => speakEnglish(m.exampleEn!)}
                          className="text-sky-300 hover:text-sky-200 shrink-0"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
              {qaLoading && (
                <div className="text-xs text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 animate-pulse" /> المعلم يكتب التوضيح...
                </div>
              )}
            </div>

            {qaError && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
                {qaError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitCorrectionQuestion(qaInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={qaInput}
                onChange={(e) => setQaInput(e.target.value)}
                placeholder="اسأل عن الخطأ أو القاعدة بالعربي أو الإنجليزي..."
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={qaLoading || !qaInput.trim()}
                className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1"
              >
                <Send className="w-3.5 h-3.5" /> اسأل
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
