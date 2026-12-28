import { useState } from 'react';
import { Lightbulb, Plus, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import { addRecallCard } from '../db/database';
import { generateCardsWithAI } from '../services/geminiService';
import {
  MODE_CONFIG,
  type AppSettings,
  type CardContent,
  type StudyMode,
} from '../types/recall';
import { ModeIcon } from './ModeBadge';

interface AddCardModalProps {
  initialMode?: StudyMode;
  settings: AppSettings;
  onClose: () => void;
  onAdded: () => void;
}

export function AddCardModal({
  initialMode = 'english',
  settings,
  onClose,
  onAdded,
}: AddCardModalProps) {
  const [mode, setMode] = useState<StudyMode>(initialMode);
  const [tab, setTab] = useState<'manual' | 'ai'>('manual');
  const [deckName, setDeckName] = useState('المجموعة الرئيسية');
  const [saving, setSaving] = useState(false);

  // Dynamic progressive hints (shared across all 4 modes)
  const [hints, setHints] = useState<string[]>(['']);

  // English fields
  const [enSubType, setEnSubType] = useState<'word' | 'chunk'>('chunk');
  const [sentence, setSentence] = useState('');
  const [meaningAr, setMeaningAr] = useState('');
  const [phonetic, setPhonetic] = useState('');
  const [examples, setExamples] = useState<string[]>(['']);
  const [enNotes, setEnNotes] = useState('');

  // Quran fields
  const [surahName, setSurahName] = useState('');
  const [ayahRange, setAyahRange] = useState('');
  const [ayahText, setAyahText] = useState('');
  const [tafsirHint, setTafsirHint] = useState('');
  const [mutashabihat, setMutashabihat] = useState('');

  // Programming fields
  const [progPrompt, setProgPrompt] = useState('');
  const [language, setLanguage] = useState('typescript');
  const [codeSnippet, setCodeSnippet] = useState('');
  const [explanation, setExplanation] = useState('');
  const [pitfall, setPitfall] = useState('');

  // General fields
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [keyPoints, setKeyPoints] = useState('');
  const [source, setSource] = useState('');

  // AI tab
  const [aiRawText, setAiRawText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiPreview, setAiPreview] = useState<CardContent[]>([]);

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const cleanHints = hints.map((h) => h.trim()).filter(Boolean);
    try {
      let content: CardContent;
      if (mode === 'english') {
        if (!sentence.trim() || !meaningAr.trim()) return;
        const cleanExamples = examples.map((ex) => ex.trim()).filter(Boolean);
        content = {
          mode: 'english',
          subType: enSubType,
          sentence: sentence.trim(),
          targetWord: enSubType === 'word' ? sentence.trim() : undefined,
          meaningAr: meaningAr.trim(),
          phonetic: phonetic.trim() || undefined,
          examples: cleanExamples.length ? cleanExamples : undefined,
          notes: enNotes.trim() || undefined,
          hints: cleanHints.length ? cleanHints : undefined,
        };
      } else if (mode === 'quran') {
        if (!surahName.trim() || !ayahText.trim()) return;
        content = {
          mode: 'quran',
          surahName: surahName.trim(),
          ayahRange: ayahRange.trim() || '-',
          ayahText: ayahText.trim(),
          tafsirHint: tafsirHint.trim() || undefined,
          mutashabihat: mutashabihat.trim() || undefined,
          hints: cleanHints.length ? cleanHints : undefined,
        };
      } else if (mode === 'programming') {
        if (!progPrompt.trim() || !explanation.trim()) return;
        content = {
          mode: 'programming',
          prompt: progPrompt.trim(),
          language: language.trim() || 'code',
          codeSnippet: codeSnippet.trim(),
          explanation: explanation.trim(),
          pitfall: pitfall.trim() || undefined,
          hints: cleanHints.length ? cleanHints : undefined,
        };
      } else {
        if (!question.trim() || !answer.trim()) return;
        content = {
          mode: 'general',
          question: question.trim(),
          answer: answer.trim(),
          keyPoints: keyPoints.trim() || undefined,
          source: source.trim() || undefined,
          hints: cleanHints.length ? cleanHints : undefined,
        };
      }

      await addRecallCard(mode, deckName, content);
      onAdded();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateAI = async () => {
    if (!aiRawText.trim()) return;
    setAiLoading(true);
    setAiError('');
    try {
      const cards = await generateCardsWithAI(
        settings.geminiApiKey,
        settings.geminiModel,
        mode,
        aiRawText
      );
      setAiPreview(cards);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'حدث خطأ أثناء التوليد.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveAICards = async () => {
    if (aiPreview.length === 0) return;
    setSaving(true);
    try {
      for (const content of aiPreview) {
        await addRecallCard(mode, deckName, content);
      }
      onAdded();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl p-5 sm:p-6 space-y-5 my-8 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">إضافة بطاقة جديدة (تسجيل الوقت تلقائياً)</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode selector */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(Object.keys(MODE_CONFIG) as StudyMode[]).map((m) => {
            const meta = MODE_CONFIG[m];
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setAiPreview([]);
                }}
                className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  active
                    ? `${meta.badgeClass} border-current`
                    : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <ModeIcon mode={m} className="w-4 h-4" />
                {meta.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Manual vs AI Tabs */}
        <div className="flex gap-2 bg-slate-950/70 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setTab('manual')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold transition ${
              tab === 'manual' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            إدخال يدوي دقيق
          </button>
          <button
            type="button"
            onClick={() => setTab('ai')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
              tab === 'ai' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            توليد ذكي بالـ AI
          </button>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">اسم المجموعة / التصنيف</label>
          <input
            type="text"
            value={deckName}
            onChange={(e) => setDeckName(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        {tab === 'manual' ? (
          <form onSubmit={handleSaveManual} className="space-y-4">
            {mode === 'english' && (
              <>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEnSubType('chunk')}
                    className={`flex-1 py-2 rounded-xl text-xs font-semibold border transition ${
                      enSubType === 'chunk'
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    تشانك (Chunk / تعبير)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEnSubType('word')}
                    className={`flex-1 py-2 rounded-xl text-xs font-semibold border transition ${
                      enSubType === 'word'
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    كلمة (Word + أمثلة)
                  </button>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    {enSubType === 'chunk' ? 'التشانك بالإنجليزية *' : 'الكلمة بالإنجليزية *'}
                  </label>
                  <input
                    dir="ltr"
                    type="text"
                    required
                    value={sentence}
                    onChange={(e) => setSentence(e.target.value)}
                    placeholder={enSubType === 'chunk' ? 'e.g. To make a long story short' : 'e.g. Resilient'}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      {enSubType === 'chunk' ? 'التشانك بالعربية *' : 'الترجمة بالعربية *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={meaningAr}
                      onChange={(e) => setMeaningAr(e.target.value)}
                      placeholder="المعنى بالعربية"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">النطق (اختياري)</label>
                    <input
                      dir="ltr"
                      type="text"
                      value={phonetic}
                      onChange={(e) => setPhonetic(e.target.value)}
                      placeholder="/rɪˈzɪl.jənt/"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                {enSubType === 'word' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs text-slate-400">جمل أمثلة (مثال أو 2 أو 3)</label>
                      <button
                        type="button"
                        onClick={() => setExamples((prev) => [...prev, ''])}
                        className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> إضافة مثال
                      </button>
                    </div>
                    {examples.map((ex, idx) => (
                      <div key={idx} className="flex gap-2">
                        <input
                          dir="ltr"
                          type="text"
                          value={ex}
                          onChange={(e) =>
                            setExamples((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                          }
                          placeholder={`Example ${idx + 1}...`}
                          className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                        />
                        {examples.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setExamples((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-2 rounded-xl bg-slate-800 text-rose-300"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <label className="block text-xs text-slate-400 mb-1">ملاحظات إضافية</label>
                  <input
                    type="text"
                    value={enNotes}
                    onChange={(e) => setEnNotes(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </>
            )}

            {mode === 'quran' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">اسم السورة / المتن *</label>
                    <input
                      type="text"
                      required
                      value={surahName}
                      onChange={(e) => setSurahName(e.target.value)}
                      placeholder="سورة الملك"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">أرقام الآيات</label>
                    <input
                      type="text"
                      value={ayahRange}
                      onChange={(e) => setAyahRange(e.target.value)}
                      placeholder="١ - ٥"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">نص الآية *</label>
                  <textarea
                    rows={3}
                    required
                    value={ayahText}
                    onChange={(e) => setAyahText(e.target.value)}
                    placeholder="تَبَارَكَ الَّذِي بِيَدِهِ الْمُلْكُ..."
                    className="w-full font-quran text-lg bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">التفسير (اختياري)</label>
                  <input
                    type="text"
                    value={tafsirHint}
                    onChange={(e) => setTafsirHint(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">تنبيه متشابهات (اختياري)</label>
                  <input
                    type="text"
                    value={mutashabihat}
                    onChange={(e) => setMutashabihat(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </>
            )}

            {mode === 'programming' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">السؤال أو المفهوم *</label>
                    <input
                      type="text"
                      required
                      value={progPrompt}
                      onChange={(e) => setProgPrompt(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">اللغة</label>
                    <input
                      dir="ltr"
                      type="text"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">الكود (Code Snippet)</label>
                  <textarea
                    dir="ltr"
                    rows={3}
                    value={codeSnippet}
                    onChange={(e) => setCodeSnippet(e.target.value)}
                    className="w-full font-mono-code bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">الشرح والإجابة *</label>
                  <textarea
                    rows={2}
                    required
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">أخطاء شائعة / ملاحظات</label>
                  <input
                    type="text"
                    value={pitfall}
                    onChange={(e) => setPitfall(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </>
            )}

            {mode === 'general' && (
              <>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">السؤال *</label>
                  <textarea
                    rows={2}
                    required
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">الإجابة *</label>
                  <textarea
                    rows={3}
                    required
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">نقاط مفتاحية</label>
                    <input
                      type="text"
                      value={keyPoints}
                      onChange={(e) => setKeyPoints(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">المصدر</label>
                    <input
                      type="text"
                      value={source}
                      onChange={(e) => setSource(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                    />
                  </div>
                </div>
              </>
            )}

            {/* Dynamic Progressive Hints (Available for ALL 4 modes) */}
            <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/25 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Lightbulb className="w-4 h-4" />
                  خانات التلميحات المتدرجة (تظهر تلقائياً عند انتهاء المؤقت)
                </span>
                <button
                  type="button"
                  onClick={() => setHints((prev) => [...prev, ''])}
                  className="text-xs px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> إضافة تلميح
                </button>
              </div>
              {hints.map((hint, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={hint}
                    onChange={(e) =>
                      setHints((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={
                      idx === 0
                        ? 'تلميح 1 (مساعدة بسيطة)...'
                        : `تلميح ${idx + 1} (مساعدة أسهل)...`
                    }
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs sm:text-sm text-white"
                  />
                  {hints.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setHints((prev) => prev.filter((_, i) => i !== idx))}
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
              disabled={saving}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-sm text-white flex items-center justify-center gap-2 transition disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ البطاقة وبدء جدولتها'}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-slate-400">
              الصق نصاً وسيستخرج الذكاء الاصطناعي بطاقات مناسبة لوضع{' '}
              <span className="text-indigo-300 font-semibold">{MODE_CONFIG[mode].shortLabel}</span>.
            </p>
            <textarea
              rows={5}
              value={aiRawText}
              onChange={(e) => setAiRawText(e.target.value)}
              placeholder="الصق النص هنا..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white"
            />
            {aiError && <p className="text-xs text-rose-400">{aiError}</p>}

            <button
              type="button"
              disabled={aiLoading || !aiRawText.trim()}
              onClick={handleGenerateAI}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Wand2 className="w-4 h-4" />
              {aiLoading ? 'جاري التوليد...' : 'توليد البطاقات بالذكاء الاصطناعي'}
            </button>

            {aiPreview.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-800">
                <div className="text-xs font-semibold text-emerald-400">
                  تم توليد {aiPreview.length} بطاقات:
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveAICards}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white"
                >
                  {saving ? 'جاري الحفظ...' : `حفظ جميع البطاقات (${aiPreview.length})`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
