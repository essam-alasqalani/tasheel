import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Languages,
  Lightbulb,
  PenLine,
  Play,
  Plus,
  Send,
  Shuffle,
  SkipForward,
  Sparkles,
  Trash2,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { addRecallCard, db } from '../../db/database';
import { isRecallCardDue, State } from '../../engine/fsrsEngine';
import {
  explainEnglishCardWithAI,
  verifyMistakeTransferSentenceWithAI,
  type CorrectionQAItem,
} from '../../services/geminiService';
import type { AppSettings, RecallCard } from '../../types/recall';
import { loadMistakeRecords } from '../../utils/mistakeStore';
import { recordDailyActivity } from '../../utils/streakTracker';
import { normalizeEnglish, speakEnglish } from '../../utils/textMatch';
import { getArabicPhonetic } from '../../utils/englishPhonetics';
import type { PreferredEnglishMode } from '../ReviewSession';
import { EnglishErrorReview } from './EnglishErrorReview';
import { EnglishFluencyLab } from './EnglishFluencyLab';
import { EnglishSentenceChecker } from './EnglishSentenceChecker';
import { EnglishTutorChat } from './EnglishTutorChat';

interface EnglishHubProps {
  cards: RecallCard[];
  settings: AppSettings;
  onStartReview: (queue: RecallCard[], preferredMode: PreferredEnglishMode) => void;
  onSaved: () => Promise<void> | void;
}

export function EnglishHub({
  cards,
  settings,
  onStartReview,
  onSaved,
}: EnglishHubProps) {
  const [subTab, setSubTab] = useState<
    'study' | 'recall' | 'practice' | 'checker' | 'errors' | 'tutor' | 'add'
  >('study');
  const [addSubMode, setAddSubMode] = useState<'word' | 'chunk'>('chunk');

  // --- STUDY TAB STATE ---
  const [studyDeckFilter, setStudyDeckFilter] = useState<string>('all');
  const [studyRepsTarget, setStudyRepsTarget] = useState<number>(3);
  const [studyCurrentRep, setStudyCurrentRep] = useState<number>(0);
  const [studyHideEn, setStudyHideEn] = useState<boolean>(false);
  const [studyTyped, setStudyTyped] = useState<string>('');
  const [studyError, setStudyError] = useState<string>('');
  const [editingMeaning, setEditingMeaning] = useState(false);
  const [meaningDraft, setMeaningDraft] = useState('');
  const [meaningSavedMsg, setMeaningSavedMsg] = useState(false);
  const [optimisticMeaning, setOptimisticMeaning] = useState<{ id: number; text: string } | null>(
    null
  );
  const [showStudyAI, setShowStudyAI] = useState(false);
  const [studyAIMessages, setStudyAIMessages] = useState<
    { role: 'user' | 'tutor'; text: string; examplesEn?: string[]; suggestedShortMeaningAr?: string }[]
  >([]);
  const [studyAIInput, setStudyAIInput] = useState('');
  const [studyAILoading, setStudyAILoading] = useState(false);
  const [studyAIError, setStudyAIError] = useState('');

  // --- RECALL SENTENCE CHALLENGE & SMART ERROR ALERT ---
  const [challengeIdx, setChallengeIdx] = useState(0);
  const [challengeInput, setChallengeInput] = useState('');
  const [challengeLoading, setChallengeLoading] = useState(false);
  const [challengeResult, setChallengeResult] = useState<{
    passed: boolean;
    feedbackAr: string;
    betterVersion?: string;
  } | null>(null);

  // --- RECALL TAB STATE ---
  const [selectedReviewMode, setSelectedReviewMode] = useState<PreferredEnglishMode>('ar-to-en');

  // --- WORD 5x DRILL STATE ---
  const [word, setWord] = useState('');
  const [phonetic, setPhonetic] = useState('');
  const [meaningAr, setMeaningAr] = useState('');
  const [examples, setExamples] = useState<string[]>(['']);
  const [wordHints, setWordHints] = useState<string[]>(['']);
  const [drillStage, setDrillStage] = useState<'setup' | 'typing' | 'sentence' | 'done'>('setup');
  const [drillCount, setDrillCount] = useState(0);
  const [typedAttempt, setTypedAttempt] = useState('');
  const [drillError, setDrillError] = useState('');
  const [drillHintStep, setDrillHintStep] = useState(0);
  const [userSentence, setUserSentence] = useState('');

  // --- CHUNK ADD STATE ---
  const [chunkAr, setChunkAr] = useState('');
  const [chunkEn, setChunkEn] = useState('');
  const [chunkPhonetic, setChunkPhonetic] = useState('');
  const [chunkHints, setChunkHints] = useState<string[]>(['']);
  const [chunkSavedMsg, setChunkSavedMsg] = useState('');

  const englishCards = useMemo(() => cards.filter((c) => c.mode === 'english'), [cards]);
  const unstudiedCards = useMemo(
    () => englishCards.filter((c) => c.studied === false),
    [englishCards]
  );
  const studiedCards = useMemo(
    () => englishCards.filter((c) => c.studied !== false),
    [englishCards]
  );
  const dueStudied = useMemo(
    () => studiedCards.filter((c) => isRecallCardDue(c)),
    [studiedCards]
  );
  const dueWords = useMemo(
    () => dueStudied.filter((c) => c.content.mode === 'english' && c.content.subType !== 'chunk'),
    [dueStudied]
  );
  const dueChunks = useMemo(
    () => dueStudied.filter((c) => c.content.mode === 'english' && c.content.subType === 'chunk'),
    [dueStudied]
  );

  const studyDecks = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of unstudiedCards) {
      map.set(c.deckName, (map.get(c.deckName) || 0) + 1);
    }
    return Array.from(map.entries());
  }, [unstudiedCards]);

  const activeStudyList = useMemo(() => {
    if (studyDeckFilter === 'all') return unstudiedCards;
    return unstudiedCards.filter((c) => c.deckName === studyDeckFilter);
  }, [unstudiedCards, studyDeckFilter]);

  const currentStudyCard = activeStudyList[0];

  const markCardStudied = async (card: RecallCard) => {
    if (!card.id) return;
    await db.cards.update(card.id, {
      studied: true,
      updatedAt: Date.now(),
    });
    setStudyCurrentRep(0);
    setStudyTyped('');
    setStudyError('');
    setStudyHideEn(false);
    onSaved();
  };

  const skipKnownCard = async (card: RecallCard) => {
    if (!card.id) return;
    const thirtyDaysLater = new Date(Date.now() + 30 * 86400000);
    await db.cards.update(card.id, {
      studied: true,
      updatedAt: Date.now(),
      fsrsCard: {
        ...card.fsrsCard,
        state: State.Review,
        due: thirtyDaysLater,
        scheduled_days: 30,
        reps: Math.max(1, card.fsrsCard.reps + 1),
        last_review: new Date(),
      },
    });
    setStudyCurrentRep(0);
    setStudyTyped('');
    setStudyError('');
    setStudyHideEn(false);
    setEditingMeaning(false);
    await onSaved();
  };

  const handleStudyTypingChange = async (val: string) => {
    setStudyTyped(val);
    setStudyError('');
    if (!currentStudyCard || currentStudyCard.content.mode !== 'english') return;
    if (normalizeEnglish(val) === normalizeEnglish(currentStudyCard.content.sentence)) {
      const next = studyCurrentRep + 1;
      setStudyTyped('');
      if (next >= studyRepsTarget) {
        await markCardStudied(currentStudyCard);
      } else {
        setStudyCurrentRep(next);
      }
    }
  };

  const handleStudySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStudyCard || currentStudyCard.content.mode !== 'english' || !studyTyped.trim()) {
      return;
    }
    if (normalizeEnglish(studyTyped) === normalizeEnglish(currentStudyCard.content.sentence)) {
      const next = studyCurrentRep + 1;
      setStudyTyped('');
      setStudyError('');
      if (next >= studyRepsTarget) {
        await markCardStudied(currentStudyCard);
      } else {
        setStudyCurrentRep(next);
      }
    } else {
      setStudyError(`غير مطابقة — تأكد من الحروف (${currentStudyCard.content.sentence})`);
    }
  };

  // --- WORD 5x DRILL HANDLERS ---
  const startWordDrill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim() || !meaningAr.trim()) return;
    setDrillStage('typing');
    setDrillCount(0);
    setTypedAttempt('');
    setDrillError('');
    setDrillHintStep(0);
  };

  const submitDrillAttempt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedAttempt.trim()) return;
    if (normalizeEnglish(typedAttempt) === normalizeEnglish(word)) {
      const next = drillCount + 1;
      setDrillCount(next);
      setTypedAttempt('');
      setDrillError('');
      setDrillHintStep(0);
      if (next >= 5) {
        setDrillStage('sentence');
      }
    } else {
      setDrillError(`غير مطابقة! كتبت "${typedAttempt}" — أعد المحاولة من ذاكرتك.`);
      setTypedAttempt('');
    }
  };

  const getAutoWordMask = (w: string, revealEdges: boolean) => {
    const clean = w.trim();
    if (clean.length <= 2) return '_ '.repeat(clean.length).trim();
    return clean
      .split('')
      .map((ch, idx) => {
        if (ch === ' ') return '  ';
        if (idx === 0) return ch;
        if (revealEdges && (idx === 1 || idx === clean.length - 1)) return ch;
        return '_';
      })
      .join(' ');
  };

  const finishAndSaveWord = async () => {
    const cleanExamples = [
      ...examples.map((x) => x.trim()).filter(Boolean),
      ...(userSentence.trim() ? [userSentence.trim()] : []),
    ];
    const cleanHints = wordHints.map((h) => h.trim()).filter(Boolean);

    await addRecallCard('english', 'كلمات محفوظة (5x)', {
      mode: 'english',
      subType: 'word',
      sentence: word.trim(),
      targetWord: word.trim(),
      meaningAr: meaningAr.trim(),
      phonetic: phonetic.trim() || undefined,
      examples: cleanExamples.length ? cleanExamples : undefined,
      hints: cleanHints.length ? cleanHints : undefined,
      imageUrl: '/images/english/verbs.svg',
    });

    onSaved();
    setDrillStage('done');
    setTimeout(() => {
      setWord('');
      setPhonetic('');
      setMeaningAr('');
      setExamples(['']);
      setWordHints(['']);
      setUserSentence('');
      setDrillStage('setup');
    }, 1800);
  };

  const handleSaveChunk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chunkEn.trim() || !chunkAr.trim()) return;
    const cleanHints = chunkHints.map((h) => h.trim()).filter(Boolean);
    await addRecallCard('english', 'تشانكس (Chunks)', {
      mode: 'english',
      subType: 'chunk',
      sentence: chunkEn.trim(),
      meaningAr: chunkAr.trim(),
      phonetic: chunkPhonetic.trim() || undefined,
      hints: cleanHints.length ? cleanHints : undefined,
      imageUrl: '/images/english/everyday.svg',
    });
    onSaved();
    setChunkEn('');
    setChunkAr('');
    setChunkPhonetic('');
    setChunkHints(['']);
    setChunkSavedMsg('تم حفظ التشانك بنجاح ودخوله قسم المراجعة!');
    setTimeout(() => setChunkSavedMsg(''), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-tabs */}
      <div className="bg-slate-900/80 border border-sky-500/30 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-xl bg-sky-500/15 text-sky-300 border border-sky-500/30">
            <Languages className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-white">وضع الإنجليزي الذكي</h2>
            <p className="text-xs text-slate-400">
              ذاكرت: <strong className="text-emerald-300">{studiedCards.length}</strong> | في انتظار المذاكرة:{' '}
              <strong className="text-sky-300">{unstudiedCards.length}</strong> | مستحق للمراجعة:{' '}
              <strong className="text-amber-300">{dueStudied.length}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
          {[
            { id: 'study', label: `المذاكرة (${unstudiedCards.length})` },
            { id: 'recall', label: `التسميع والمراجعة (${dueStudied.length})` },
            { id: 'practice', label: 'تدريب عملي 🎯' },
            { id: 'checker', label: 'فاحص الجمل ⚡' },
            { id: 'errors', label: 'مراجعة الأخطاء 🔴' },
            { id: 'tutor', label: 'المعلم الذكي 🤖' },
            { id: 'add', label: '+ إضافة' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition ${
                subTab === t.id
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: STUDY FIRST (المذاكرة) */}
      {subTab === 'study' && (
        <div className="space-y-5">
          {/* Deck Filter Bar */}
          <div className="flex flex-wrap items-center gap-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-3">
            <span className="text-xs text-slate-400 px-2 flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5" /> اختر القسم:
            </span>
            <select
              value={studyDeckFilter}
              onChange={(e) => {
                setStudyDeckFilter(e.target.value);
                setStudyCurrentRep(0);
                setStudyTyped('');
              }}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500"
            >
              <option value="all">كل الأقسام ({unstudiedCards.length})</option>
              {studyDecks.map(([name, count]) => (
                <option key={name} value={name}>
                  {name} ({count})
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 mr-auto text-xs">
              <span className="text-slate-400">مرات الكتابة للتثبيت:</span>
              {[1, 3, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    setStudyRepsTarget(n);
                    setStudyCurrentRep(0);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-bold ${
                    studyRepsTarget === n
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {n}x
                </button>
              ))}
            </div>
          </div>

          {!currentStudyCard || currentStudyCard.content.mode !== 'english' ? (
            <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
              <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
              <h3 className="text-lg font-bold text-white">أتممت مذاكرة هذا القسم بالكامل!</h3>
              <p className="text-xs text-slate-400">
                كل الكلمات والتشانكس التي ذاكرتها انتقلت تلقائياً إلى تبويب «التسميع والمراجعة».
              </p>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto bg-slate-900/85 border border-sky-500/30 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl">
              {/* Top Meta */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-300 text-xs font-bold border border-sky-500/30">
                    {currentStudyCard.deckName}
                  </span>
                  <span className="text-xs text-slate-400">
                    متبقي في القسم: {activeStudyList.length}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowStudyAI(true);
                      setStudyAIMessages([]);
                      setStudyAIInput('');
                      setStudyAIError('');
                    }}
                    className="px-3 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-500/35 text-xs font-bold flex items-center gap-1"
                  >
                    <Bot className="w-3.5 h-3.5" /> اسأل الـ AI
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudyHideEn((h) => !h)}
                    className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1"
                  >
                    {studyHideEn ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    {studyHideEn ? 'إظهار الإنجليزي' : 'إخفاء الإنجليزي للاختبار'}
                  </button>
                </div>
              </div>

              {/* Visual Image */}
              {currentStudyCard.content.imageUrl && (
                <div className="flex justify-center">
                  <img
                    src={currentStudyCard.content.imageUrl}
                    alt={currentStudyCard.deckName}
                    className="max-h-36 rounded-xl border border-slate-800 object-contain"
                  />
                </div>
              )}

              {/* Situational Arabic (Editable!) */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 text-center space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-amber-300">المعنى والموقف:</span>
                  <div className="flex items-center gap-2">
                    {meaningSavedMsg && (
                      <span className="text-[11px] font-bold text-emerald-400">تم الحفظ ✓</span>
                    )}
                    {!editingMeaning && (
                      <button
                        type="button"
                        onClick={() => {
                          const currentText =
                            optimisticMeaning && optimisticMeaning.id === currentStudyCard.id
                              ? optimisticMeaning.text
                              : currentStudyCard.content.mode === 'english'
                              ? currentStudyCard.content.meaningAr
                              : '';
                          setMeaningDraft(currentText);
                          setEditingMeaning(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 flex items-center gap-1"
                      >
                        <PenLine className="w-3 h-3" /> تعديل الموقف
                      </button>
                    )}
                  </div>
                </div>

                {editingMeaning ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const nextText = meaningDraft.trim();
                      if (!nextText || !currentStudyCard.id) return;
                      if (currentStudyCard.content.mode === 'english') {
                        await db.cards.put({
                          ...currentStudyCard,
                          content: {
                            ...currentStudyCard.content,
                            meaningAr: nextText,
                          },
                          updatedAt: Date.now(),
                        });
                        setOptimisticMeaning({ id: currentStudyCard.id, text: nextText });
                        setEditingMeaning(false);
                        setMeaningSavedMsg(true);
                        setTimeout(() => setMeaningSavedMsg(false), 2000);
                        await onSaved();
                      }
                    }}
                    className="space-y-2"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={meaningDraft}
                      onChange={(e) => setMeaningDraft(e.target.value)}
                      placeholder="اكتب معنى أو موقف أقرب لفهمك..."
                      className="w-full bg-slate-900 border border-amber-500/50 rounded-xl px-3.5 py-2 text-sm text-white text-center focus:outline-none"
                    />
                    <div className="flex justify-center gap-2">
                      <button
                        type="submit"
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                      >
                        حفظ التعديل ✓
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingMeaning(false)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300"
                      >
                        إلغاء
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="text-lg sm:text-xl font-bold text-white leading-relaxed">
                    {optimisticMeaning && optimisticMeaning.id === currentStudyCard.id
                      ? optimisticMeaning.text
                      : currentStudyCard.content.meaningAr}
                  </p>
                )}
              </div>

              {/* English + Syllable Pronunciation Box + Audio */}
              {!studyHideEn && (
                <div className="p-4 rounded-xl bg-sky-950/25 border border-sky-500/30 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="space-y-1.5 text-center sm:text-right">
                    <p dir="ltr" className="text-2xl font-extrabold text-white">
                      {currentStudyCard.content.sentence}
                    </p>
                    {getArabicPhonetic(
                      currentStudyCard.content.sentence,
                      currentStudyCard.content.phonetic
                    ) && (
                      <div className="inline-block px-3 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sm font-bold text-sky-300">
                        النطق:{' '}
                        {getArabicPhonetic(
                          currentStudyCard.content.sentence,
                          currentStudyCard.content.phonetic
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      currentStudyCard.content.mode === 'english' &&
                      speakEnglish(
                        currentStudyCard.content.sentence,
                        settings.speechRate,
                        currentStudyCard.content.audioUrl
                      )
                    }
                    className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white flex items-center gap-1.5 shrink-0"
                  >
                    <Volume2 className="w-4 h-4" /> استماع للنطق
                  </button>
                </div>
              )}

              {/* Study Typing Practice */}
              <form onSubmit={handleStudySubmit} className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-semibold">
                    اكتبها لتثبيتها ({studyCurrentRep} / {studyRepsTarget}):
                  </span>
                  <div className="flex gap-1">
                    {Array.from({ length: studyRepsTarget }).map((_, i) => (
                      <div
                        key={i}
                        className={`w-6 h-2 rounded-full ${
                          i < studyCurrentRep ? 'bg-emerald-500' : 'bg-slate-800'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <input
                  dir="ltr"
                  type="text"
                  value={studyTyped}
                  onChange={(e) => handleStudyTypingChange(e.target.value)}
                  placeholder="Type here (auto-advances when matched)..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-sky-500"
                />

                {studyError && <p className="text-xs text-rose-400">{studyError}</p>}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 font-bold text-xs sm:text-sm text-white"
                  >
                    تأكيد الكتابة
                  </button>
                  <button
                    type="button"
                    onClick={() => markCardStudied(currentStudyCard)}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/30 text-xs font-bold"
                  >
                    ذاكرتها — أضف للمراجعة ✓
                  </button>
                  <button
                    type="button"
                    title="لو كلمة بسيطة وعارفها أصلاً، اتخطاها ومش هتظهرلك قريب"
                    onClick={() => skipKnownCard(currentStudyCard)}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1"
                  >
                    <SkipForward className="w-3.5 h-3.5" /> عارفها — تخطي
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: RECALL / REVIEW (ONLY STUDIED CARDS + SMART ERROR ALERT + SENTENCE CHALLENGE) */}
      {subTab === 'recall' && (
        <div className="space-y-5">
          {/* Smart Error Alert from Error Review */}
          {(() => {
            const topErr = loadMistakeRecords().find((r) => !r.mastered && r.count >= 3);
            if (!topErr) return null;
            return (
              <div className="p-4 rounded-2xl bg-rose-950/35 border border-rose-500/45 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-extrabold text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> تنبيه ذكي قبل المراجعة: عندك خطأ تكرر {topErr.count} مرات!
                  </div>
                  <div className="text-xs text-slate-200">
                    نقطة: <strong className="text-white" dir="ltr">{topErr.tag}</strong>
                    {topErr.examples[0] && (
                      <span className="text-emerald-300 mr-2" dir="ltr">
                        (الصح: {topErr.examples[0].correctedEn})
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('errors')}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white shrink-0"
                >
                  تدريب سريع على الخطأ ←
                </button>
              </div>
            );
          })()}

          <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="text-center space-y-1">
              <h3 className="text-lg font-bold text-white">
                مراجعة ما ذاكرته فقط ({dueStudied.length} بطاقة مستحقة)
              </h3>
              <p className="text-xs text-slate-400">
                اختر أسلوب المراجعة الذي تريده قبل البدء (لن يغيّر النظام الأسلوب إلا إذا اخترت «تلقائي ذكي»):
              </p>
            </div>

            {/* User chooses mode BEFORE starting */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                { id: 'ar-to-en', label: 'عربي ← إنجليزي (100%)' },
                { id: 'en-to-ar', label: 'إنجليزي ← عربي (100%)' },
                { id: 'cloze', label: 'إكمال جملة (Cloze)' },
                { id: 'dictation', label: 'استماع وإملاء' },
                { id: 'auto', label: 'تلقائي ذكي (70/20/10)' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedReviewMode(m.id as PreferredEnglishMode)}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition ${
                    selectedReviewMode === m.id
                      ? 'bg-sky-600 text-white border-sky-500'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {dueStudied.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 text-center text-xs text-slate-400">
                لا توجد بطاقات مراجعة مستحقة الآن — اذهب إلى تبويب <strong>«المذاكرة»</strong> لذاكرة كلمات أو تشانكس جديدة وستظهر هنا للمراجعة!
              </div>
            ) : (
              <div className="flex flex-wrap justify-center gap-2.5">
                <button
                  onClick={() => onStartReview(dueStudied.slice(0, 15), selectedReviewMode)}
                  className="px-6 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 font-bold text-sm text-white flex items-center gap-2"
                >
                  <Play className="w-4 h-4" />
                  ابدأ مراجعة الكل ({Math.min(15, dueStudied.length)})
                </button>
                <button
                  onClick={() => onStartReview(dueChunks.slice(0, 15), selectedReviewMode)}
                  disabled={dueChunks.length === 0}
                  className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 font-semibold text-xs text-slate-200"
                >
                  التشانكس فقط ({dueChunks.length})
                </button>
                <button
                  onClick={() => onStartReview(dueWords.slice(0, 15), selectedReviewMode)}
                  disabled={dueWords.length === 0}
                  className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 font-semibold text-xs text-slate-200"
                >
                  الكلمات فقط ({dueWords.length})
                </button>
              </div>
            )}
          </div>

          {/* Use-It-In-A-Sentence Challenge */}
          {studiedCards.length > 0 && (
            (() => {
              const targetCard = studiedCards[challengeIdx % studiedCards.length];
              if (!targetCard || targetCard.content.mode !== 'english') return null;
              const chunkTxt = targetCard.content.sentence;
              const chunkAr = targetCard.content.meaningAr;

              return (
                <div className="bg-slate-900/80 border border-indigo-500/35 rounded-2xl p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-extrabold text-indigo-300 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4" /> تحدي «استخدمها في جملة من حياتك»
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        اكتب جملة من يومك تستخدم فيها التعبير ده والذكاء الاصطناعي يصححها لك فوراً:
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => speakEnglish(chunkTxt, settings.speechRate)}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 text-sky-300 text-xs font-bold flex items-center gap-1"
                      >
                        <Volume2 className="w-3.5 h-3.5" /> اسمع
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setChallengeIdx((i) => (i + 1) % studiedCards.length);
                          setChallengeInput('');
                          setChallengeResult(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1"
                      >
                        <Shuffle className="w-3.5 h-3.5" /> تغيير
                      </button>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-base font-extrabold text-white" dir="ltr">
                      {chunkTxt}
                    </span>
                    <span className="text-xs text-amber-300">{chunkAr}</span>
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!challengeInput.trim() || challengeLoading) return;
                      if (!settings.geminiApiKey.trim()) {
                        setChallengeResult({
                          passed: false,
                          feedbackAr: 'يرجى إضافة مفتاح Gemini API في الإعدادات أولاً.',
                        });
                        return;
                      }
                      setChallengeLoading(true);
                      setChallengeResult(null);
                      try {
                        const res = await verifyMistakeTransferSentenceWithAI({
                          apiKey: settings.geminiApiKey,
                          model: settings.geminiModel,
                          mistakeTag: `Using "${chunkTxt}" naturally`,
                          userSentence: challengeInput.trim(),
                        });
                        setChallengeResult(res);
                        if (res.passed) recordDailyActivity('english', 1);
                      } catch (err) {
                        setChallengeResult({
                          passed: false,
                          feedbackAr: err instanceof Error ? err.message : 'تعذر الفحص.',
                        });
                      } finally {
                        setChallengeLoading(false);
                      }
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      dir="ltr"
                      value={challengeInput}
                      onChange={(e) => setChallengeInput(e.target.value)}
                      placeholder={`Write a sentence using "${chunkTxt.replace(/\.\.\.$/, '')}"...`}
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="submit"
                      disabled={challengeLoading || !challengeInput.trim()}
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-bold text-white"
                    >
                      {challengeLoading ? '...' : 'تحقق ⚡'}
                    </button>
                  </form>

                  {challengeResult && (
                    <div
                      className={`p-3 rounded-xl text-xs space-y-1 border ${
                        challengeResult.passed
                          ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                          : 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                      }`}
                    >
                      <p className="font-bold">
                        {challengeResult.passed ? '🎉 ممتاز!' : '💡 ملاحظة:'}{' '}
                        {challengeResult.feedbackAr}
                      </p>
                      {challengeResult.betterVersion && (
                        <p className="text-sky-300" dir="ltr">
                          ✨ {challengeResult.betterVersion}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* TAB 3: UNIFIED ADD (+ إضافة: كلمة 5x أو تشانك) */}
      {subTab === 'add' && (
        <div className="space-y-4">
          <div className="flex justify-center gap-2 bg-slate-900/80 border border-slate-800 rounded-xl p-1.5 max-w-md mx-auto">
            <button
              type="button"
              onClick={() => setAddSubMode('chunk')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition ${
                addSubMode === 'chunk'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              إضافة تشانك (Chunk)
            </button>
            <button
              type="button"
              onClick={() => setAddSubMode('word')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition ${
                addSubMode === 'word'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              إضافة كلمة (حفظ 5x)
            </button>
          </div>
        </div>
      )}

      {/* Word 5x Blind Drill (inside + إضافة) */}
      {subTab === 'add' && addSubMode === 'word' && (
        <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-6 max-w-2xl mx-auto">
          {drillStage === 'setup' && (
            <form onSubmit={startWordDrill} className="space-y-4">
              <h3 className="text-base font-bold text-white">
                نظام حفظ الكلمات (تختفي وتكتبها 5 مرات غيباً)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">الكلمة (English) *</label>
                  <input
                    dir="ltr"
                    type="text"
                    required
                    value={word}
                    onChange={(e) => setWord(e.target.value)}
                    placeholder="e.g. Perseverance"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">النطق بالمقاطع (اختياري)</label>
                  <input
                    type="text"
                    value={phonetic}
                    onChange={(e) => setPhonetic(e.target.value)}
                    placeholder="پير-سِ-ڤير-َنس"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">المعنى والموقف بالعربية *</label>
                <input
                  type="text"
                  required
                  value={meaningAr}
                  onChange={(e) => setMeaningAr(e.target.value)}
                  placeholder="لو عايز تقول المثابرة والإصرار"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-slate-400">أمثلة (1 أو 2 أو 3 جمل)</label>
                  <button
                    type="button"
                    onClick={() => setExamples((prev) => [...prev, ''])}
                    className="text-xs text-sky-400 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> إضافة مثال
                  </button>
                </div>
                {examples.map((ex, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      dir="ltr"
                      type="text"
                      value={ex}
                      onChange={(e) =>
                        setExamples((prev) => prev.map((v, idx) => (idx === i ? e.target.value : v)))
                      }
                      placeholder={`Example sentence ${i + 1}...`}
                      className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                    />
                    {examples.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setExamples((prev) => prev.filter((_, idx) => idx !== i))}
                        className="p-2 rounded-xl bg-slate-800 text-rose-300"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-amber-300 flex items-center gap-1">
                    <Lightbulb className="w-3.5 h-3.5" /> تلميحات متدرجة (اختياري)
                  </span>
                  <button
                    type="button"
                    onClick={() => setWordHints((p) => [...p, ''])}
                    className="text-xs text-amber-300 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> تلميح
                  </button>
                </div>
                {wordHints.map((h, i) => (
                  <input
                    key={i}
                    type="text"
                    value={h}
                    onChange={(e) =>
                      setWordHints((p) => p.map((v, idx) => (idx === i ? e.target.value : v)))
                    }
                    placeholder={`تلميح ${i + 1}...`}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white"
                  />
                ))}
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 font-bold text-sm text-white transition"
              >
                إخفاء الكلمة وبدء الحفظ (5 مرات)
              </button>
            </form>
          )}

          {drillStage === 'typing' && (
            <form onSubmit={submitDrillAttempt} className="space-y-5 text-center">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">المعنى: <strong className="text-white">{meaningAr}</strong></span>
                <button
                  type="button"
                  onClick={() => speakEnglish(word, settings.speechRate)}
                  className="px-3 py-1 rounded-lg bg-sky-600/20 text-sky-300 text-xs flex items-center gap-1"
                >
                  <Volume2 className="w-4 h-4" /> سماع النطق
                </button>
              </div>

              <div className="flex justify-center gap-2">
                {[0, 1, 2, 3, 4].map((step) => (
                  <div
                    key={step}
                    className={`w-10 h-2.5 rounded-full transition ${
                      step < drillCount ? 'bg-emerald-500' : 'bg-slate-800'
                    }`}
                  />
                ))}
              </div>
              <p className="text-sm font-bold text-sky-300">
                اكتب الكلمة من ذاكرتك بدون أن تراها ({drillCount} / 5)
              </p>

              <input
                dir="ltr"
                type="text"
                autoFocus
                value={typedAttempt}
                onChange={(e) => setTypedAttempt(e.target.value)}
                placeholder="Type the word..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-center text-lg font-bold text-white focus:outline-none focus:border-sky-500"
              />

              {drillHintStep > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1.5 text-right">
                  {wordHints
                    .filter(Boolean)
                    .slice(0, drillHintStep)
                    .map((h, i) => (
                      <div key={i}>
                        <span className="font-bold text-amber-400">تلميح {i + 1}: </span>
                        {h}
                      </div>
                    ))}
                  <div dir="ltr" className="text-center font-mono text-sm text-amber-300 pt-1">
                    {getAutoWordMask(word, drillHintStep >= 2)} ({word.trim().length} حروف)
                  </div>
                </div>
              )}

              {drillError && (
                <p className="text-xs text-rose-400 flex items-center justify-center gap-1">
                  <XCircle className="w-4 h-4" /> {drillError}
                </p>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDrillStage('setup')}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 text-xs text-slate-300"
                >
                  رجوع
                </button>
                <button
                  type="button"
                  onClick={() => setDrillHintStep((s) => s + 1)}
                  className="px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1"
                >
                  <Lightbulb className="w-4 h-4" /> تلميح
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-sm font-bold text-white"
                >
                  تأكيد المحاولة
                </button>
              </div>
            </form>
          )}

          {drillStage === 'sentence' && (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
              <h3 className="text-lg font-bold text-white">أحسنت! كتبتها 5 مرات بشكل صحيح</h3>
              <p className="text-sm text-slate-300">
                قبل الحفظ في نظام التكرار المتباعد: كوّن جملة باستخدام كلمة{' '}
                <span dir="ltr" className="text-sky-400 font-bold">{word}</span> (في سرك أو اكتبها هنا اختيارياً):
              </p>
              <input
                dir="ltr"
                type="text"
                value={userSentence}
                onChange={(e) => setUserSentence(e.target.value)}
                placeholder="Optional: write your own sentence..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white"
              />
              <button
                onClick={finishAndSaveWord}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-sm text-white"
              >
                حفظ الكلمة في نظام التسميع الذكي
              </button>
            </div>
          )}

          {drillStage === 'done' && (
            <div className="py-8 text-center space-y-2">
              <Sparkles className="w-10 h-10 text-emerald-400 mx-auto" />
              <p className="font-bold text-white">تم حفظ الكلمة وجدولتها بنجاح!</p>
            </div>
          )}
        </div>
      )}

      {/* Chunks (inside + إضافة) */}
      {subTab === 'add' && addSubMode === 'chunk' && (
        <form
          onSubmit={handleSaveChunk}
          className="bg-slate-900/75 border border-slate-800 rounded-2xl p-6 max-w-2xl mx-auto space-y-4"
        >
          <h3 className="text-base font-bold text-white">إضافة تشانك (Chunk) مع تلميحات متدرجة</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">التشانك بالإنجليزية *</label>
              <input
                dir="ltr"
                type="text"
                required
                value={chunkEn}
                onChange={(e) => setChunkEn(e.target.value)}
                placeholder="e.g. On the other hand"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">النطق بالعربي (اختياري)</label>
              <input
                type="text"
                value={chunkPhonetic}
                onChange={(e) => setChunkPhonetic(e.target.value)}
                placeholder="أون ذي أذَر هاند"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">التشانك بالعربية *</label>
            <input
              type="text"
              required
              value={chunkAr}
              onChange={(e) => setChunkAr(e.target.value)}
              placeholder="ومن ناحية أخرى"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/25 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Lightbulb className="w-4 h-4" /> خانات المساعدة (تظهر تلقائياً حسب المؤقت)
              </span>
              <button
                type="button"
                onClick={() => setChunkHints((p) => [...p, ''])}
                className="text-xs px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> إضافة مساعدة
              </button>
            </div>
            {chunkHints.map((h, i) => (
              <div key={i} className="flex gap-2">
                <input
                  type="text"
                  value={h}
                  onChange={(e) =>
                    setChunkHints((p) => p.map((v, idx) => (idx === i ? e.target.value : v)))
                  }
                  placeholder={i === 0 ? 'مساعدة بسيطة...' : `مساعدة أسهل (${i + 1})...`}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white"
                />
                {chunkHints.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setChunkHints((p) => p.filter((_, idx) => idx !== i))}
                    className="p-1.5 rounded-lg bg-slate-800 text-rose-300"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 font-bold text-sm text-white"
          >
            حفظ التشانك في قسم المراجعة
          </button>
          {chunkSavedMsg && (
            <p className="text-xs text-emerald-400 text-center font-semibold">{chunkSavedMsg}</p>
          )}
        </form>
      )}

      {/* TAB 5: AI ENGLISH TUTOR CHAT */}
      {subTab === 'tutor' && (
        <EnglishTutorChat
          studiedCards={studiedCards}
          settings={settings}
          onCardAdded={onSaved}
        />
      )}

      {/* TAB: FLUENCY LAB (15s Expression + Listening Comprehension) */}
      {subTab === 'practice' && (
        <EnglishFluencyLab
          settings={settings}
          onCardAdded={onSaved}
          onOpenErrorReview={() => setSubTab('errors')}
        />
      )}

      {/* TAB 6: FAST SENTENCE CHECKER */}
      {subTab === 'checker' && (
        <EnglishSentenceChecker
          settings={settings}
          onCardAdded={onSaved}
          onOpenErrorReview={() => setSubTab('errors')}
        />
      )}

      {/* TAB 7: ERROR REVIEW LAB */}
      {subTab === 'errors' && <EnglishErrorReview settings={settings} />}

      {/* STUDY CARD AI ASSISTANT MODAL */}
      {showStudyAI && currentStudyCard && currentStudyCard.content.mode === 'english' && (
        (() => {
          const engContent = currentStudyCard.content;
          const askCardAI = async (questionText: string) => {
            const q = questionText.trim();
            if (!q || studyAILoading) return;
            if (!settings.geminiApiKey.trim()) {
              setStudyAIError('يرجى إضافة مفتاح Gemini API في الإعدادات أولاً.');
              return;
            }
            setStudyAIError('');
            const hist: CorrectionQAItem[] = studyAIMessages.map((m) => ({
              role: m.role,
              text: m.text,
            }));
            setStudyAIMessages((prev) => [...prev, { role: 'user', text: q }]);
            setStudyAIInput('');
            setStudyAILoading(true);
            try {
              const res = await explainEnglishCardWithAI({
                apiKey: settings.geminiApiKey,
                model: settings.geminiModel,
                englishText: engContent.sentence,
                currentMeaningAr: engContent.meaningAr,
                question: q,
                history: hist,
              });
              setStudyAIMessages((prev) => [
                ...prev,
                {
                  role: 'tutor',
                  text: res.answerAr,
                  examplesEn: res.examplesEn,
                  suggestedShortMeaningAr: res.suggestedShortMeaningAr,
                },
              ]);
            } catch (err) {
              setStudyAIError(err instanceof Error ? err.message : 'تعذر الاتصال بالـ AI.');
            } finally {
              setStudyAILoading(false);
            }
          };

          return (
            <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-lg bg-slate-900 border border-indigo-500/40 rounded-2xl p-5 space-y-4 shadow-2xl max-h-[88vh] flex flex-col">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <span className="text-sm font-extrabold text-indigo-300 flex items-center gap-1.5">
                      <Bot className="w-4 h-4" /> اسأل الـ AI عن:{' '}
                      <span className="text-white" dir="ltr">
                        {engContent.sentence}
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowStudyAI(false)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    'اشرحها بالمصري + أمثلة',
                    'امتى وإزاي أستخدمها؟',
                    'الفرق بينها وبين كلمات قريبة',
                  ].map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={studyAILoading}
                      onClick={() => askCardAI(q)}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 border border-indigo-500/30 text-[11px] font-bold"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto space-y-3 min-h-[140px] max-h-[42vh] pr-1">
                  {studyAIMessages.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">
                      اسألني عن معناها بالمصري، استخدامها، أمثلة عليها، أو أي حاجة مش واضحة فيها!
                    </p>
                  ) : (
                    studyAIMessages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl text-xs space-y-2 ${
                          m.role === 'user'
                            ? 'bg-indigo-600/25 border border-indigo-500/30 text-white mr-6'
                            : 'bg-slate-950 border border-slate-800 text-slate-200 ml-6'
                        }`}
                      >
                        <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                        {m.examplesEn && m.examplesEn.length > 0 && (
                          <div className="space-y-1">
                            {m.examplesEn.map((ex, i) => (
                              <div
                                key={i}
                                className="p-2 rounded-lg bg-sky-950/40 border border-sky-500/25 flex items-center justify-between gap-2"
                              >
                                <span className="text-sky-200 font-semibold" dir="ltr">
                                  {ex}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => speakEnglish(ex)}
                                  className="text-sky-300 shrink-0"
                                >
                                  <Volume2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        {m.suggestedShortMeaningAr && currentStudyCard.id && (
                          <button
                            type="button"
                            onClick={async () => {
                              await db.cards.put({
                                ...currentStudyCard,
                                content: {
                                  ...engContent,
                                  meaningAr: m.suggestedShortMeaningAr!,
                                },
                                updatedAt: Date.now(),
                              });
                              setOptimisticMeaning({
                                id: currentStudyCard.id!,
                                text: m.suggestedShortMeaningAr!,
                              });
                              setMeaningSavedMsg(true);
                              setTimeout(() => setMeaningSavedMsg(false), 2000);
                              await onSaved();
                            }}
                            className="w-full py-1.5 px-3 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/30 font-bold text-[11px]"
                          >
                            ✓ اعتمد ده كموقف للبطاقة: «{m.suggestedShortMeaningAr}»
                          </button>
                        )}
                      </div>
                    ))
                  )}
                  {studyAILoading && (
                    <div className="text-xs text-indigo-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 animate-pulse" /> الـ AI بيكتب الشرح والأمثلة...
                    </div>
                  )}
                </div>

                {studyAIError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
                    {studyAIError}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    askCardAI(studyAIInput);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={studyAIInput}
                    onChange={(e) => setStudyAIInput(e.target.value)}
                    placeholder="اسأل عن معناها بالمصري أو أمثلة أو استخدامها..."
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={studyAILoading || !studyAIInput.trim()}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" /> اسأل
                  </button>
                </form>
              </div>
            </div>
          );
        })()
      )}
    </div>
  );
}
