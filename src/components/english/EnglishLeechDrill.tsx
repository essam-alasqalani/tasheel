import { useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Lightbulb,
  PenLine,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { db } from '../../db/database';
import type { AppSettings, RecallCard } from '../../types/recall';
import { createClozeSentence, normalizeEnglish, speakEnglish } from '../../utils/textMatch';

interface EnglishLeechDrillProps {
  card: RecallCard;
  settings: AppSettings;
  onComplete: (updatedCard: RecallCard) => void;
  onClose: () => void;
}

/**
 * 4-Step Cognitive Psychology Recovery Protocol for Forgotten/Hard English Cards:
 * 1. Deconstruction + Audio + Syllable Pronunciation
 * 2. Self-Reference Encoding (Personal memory cue / sentence saved to card)
 * 3. Cloze Generation Effect (Fill in the blank)
 * 4. 2x Blind Production (Type from memory without seeing English)
 */
export function EnglishLeechDrill({
  card,
  settings,
  onComplete,
  onClose,
}: EnglishLeechDrillProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const content = card.content.mode === 'english' ? card.content : null;

  const [personalCue, setPersonalCue] = useState(content?.notes || '');
  const [clozeInput, setClozeInput] = useState('');
  const [clozeError, setClozeError] = useState('');
  const [blindCount, setBlindCount] = useState(0);
  const [blindInput, setBlindInput] = useState('');
  const [blindError, setBlindError] = useState('');

  if (!content) return null;

  const cloze = createClozeSentence(content.sentence, content.targetWord);

  const handleSavePersonalCue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (card.id && personalCue.trim()) {
      const updated: RecallCard = {
        ...card,
        updatedAt: Date.now(),
        content: { ...content, notes: personalCue.trim() },
      };
      await db.cards.put(updated);
    }
    setStep(3);
  };

  const handleCheckCloze = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clozeInput.trim()) return;
    if (normalizeEnglish(clozeInput) === normalizeEnglish(cloze.answer)) {
      setClozeError('');
      setStep(4);
    } else {
      setClozeError(`قريب جداً! الكلمة الصحيحة تبدأ بـ "${cloze.answer[0]}" (${cloze.answer.length} حروف).`);
    }
  };

  const handleBlindChange = async (val: string) => {
    setBlindInput(val);
    setBlindError('');
    if (normalizeEnglish(val) === normalizeEnglish(content.sentence)) {
      const next = blindCount + 1;
      setBlindInput('');
      if (next >= 2) {
        const updated: RecallCard = {
          ...card,
          updatedAt: Date.now(),
          content: {
            ...content,
            notes: personalCue.trim() || content.notes,
          },
        };
        if (card.id) await db.cards.put(updated);
        onComplete(updated);
      } else {
        setBlindCount(next);
      }
    }
  };

  const handleBlindSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (normalizeEnglish(blindInput) === normalizeEnglish(content.sentence)) {
      await handleBlindChange(blindInput);
    } else {
      setBlindError(`غير مطابقة — تأكد من الحروف (${content.sentence})`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-rose-500/40 rounded-2xl w-full max-w-xl p-5 sm:p-6 space-y-5 shadow-2xl my-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-rose-300 font-bold text-sm">
            <Brain className="w-5 h-5" />
            نظام تثبيت الجمل الصعبة (علم النفس المعرفي)
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4-Step Progress */}
        <div className="grid grid-cols-4 gap-1.5 text-[11px] text-center">
          {[
            { id: 1, label: '1. تفكيك وصوت' },
            { id: 2, label: '2. ربط شخصي' },
            { id: 3, label: '3. إكمال فراغ' },
            { id: 4, label: '4. كتابة غيباً' },
          ].map((s) => (
            <div
              key={s.id}
              className={`py-1.5 px-1 rounded-lg font-bold border ${
                step > s.id
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                  : step === s.id
                  ? 'bg-rose-600 border-rose-500 text-white'
                  : 'bg-slate-950 border-slate-800 text-slate-500'
              }`}
            >
              {s.label}
            </div>
          ))}
        </div>

        {/* STEP 1: Deconstruction & Audio */}
        {step === 1 && (
          <div className="space-y-4 text-center">
            <p className="text-xs text-slate-400">
              الخطوة 1 (التفكيك والترميز المزدوج): اسمع النطق، اقرأ المقاطع، واربطها بالمعنى:
            </p>
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <p className="text-base font-bold text-amber-300">{content.meaningAr}</p>
              <p dir="ltr" className="text-xl sm:text-2xl font-extrabold text-white">
                {content.sentence}
              </p>
              {content.phonetic && (
                <div className="inline-block px-3 py-1 rounded-lg bg-sky-500/15 text-sky-300 text-sm font-bold border border-sky-500/30">
                  النطق: {content.phonetic}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => speakEnglish(content.sentence, settings.speechRate, content.audioUrl)}
              className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white inline-flex items-center gap-2"
            >
              <Volume2 className="w-4 h-4" /> استمع وكرر بصوت عالٍ
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 font-bold text-sm text-white"
            >
              التالي: اربطها بموقف شخصي ←
            </button>
          </div>
        )}

        {/* STEP 2: Self-Reference Encoding */}
        {step === 2 && (
          <form onSubmit={handleSavePersonalCue} className="space-y-4">
            <div className="flex items-start gap-2 text-xs text-slate-300 bg-indigo-950/30 border border-indigo-500/30 p-3 rounded-xl">
              <Sparkles className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
              <span>
                <strong>تأثير المرجعية الذاتية (Self-Reference):</strong> الدماغ يثبّت الجملة أسرع 3 مرات لما تربطها بموقف في حياتك أو صورة ذهنية مضحكة!
              </span>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                اكتب موقفاً من حياتك أو جملة قصيرة تفكرك بـ «{content.sentence}» (تُحفظ مع البطاقة):
              </label>
              <textarea
                rows={3}
                value={personalCue}
                onChange={(e) => setPersonalCue(e.target.value)}
                placeholder="مثلاً: بقولها لصاحبي لما نكون متأخرين عن التمرين..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 text-xs text-slate-300"
              >
                تخطي
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 font-bold text-sm text-white"
              >
                حفظ الرابط والانتقال للاختبار ←
              </button>
            </div>
          </form>
        )}

        {/* STEP 3: Cloze Generation Effect */}
        {step === 3 && (
          <form onSubmit={handleCheckCloze} className="space-y-4 text-center">
            <p className="text-xs text-slate-400">
              الخطوة 3 (تأثير التوليد): أكمل الجزء الناقص من ذاكرتك:
            </p>
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="text-xs text-amber-300">{content.meaningAr}</div>
              <p dir="ltr" className="text-xl font-bold text-white">
                {cloze.masked}
              </p>
            </div>
            <input
              dir="ltr"
              type="text"
              autoFocus
              value={clozeInput}
              onChange={(e) => setClozeInput(e.target.value)}
              placeholder="Type missing word..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-center text-sm text-white focus:outline-none focus:border-sky-500"
            />
            {clozeError && (
              <p className="text-xs text-amber-300 flex items-center justify-center gap-1">
                <Lightbulb className="w-3.5 h-3.5" /> {clozeError}
              </p>
            )}
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 font-bold text-sm text-white"
            >
              تحقق والانتقال للكتابة غيباً
            </button>
          </form>
        )}

        {/* STEP 4: 2x Blind Production */}
        {step === 4 && (
          <form onSubmit={handleBlindSubmit} className="space-y-4 text-center">
            <div className="flex items-center justify-center gap-2 text-xs text-emerald-300 font-bold">
              <PenLine className="w-4 h-4" />
              الخطوة الأخيرة: اكتبها كاملة غيباً مرتين ({blindCount} / 2)
            </div>
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
              <p className="text-lg font-bold text-white">{content.meaningAr}</p>
              {personalCue && (
                <p className="text-xs text-indigo-300">💡 رابطك: {personalCue}</p>
              )}
            </div>
            <input
              dir="ltr"
              type="text"
              autoFocus
              value={blindInput}
              onChange={(e) => handleBlindChange(e.target.value)}
              placeholder="Write the full English sentence/word..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-center text-sm text-white focus:outline-none focus:border-emerald-500"
            />
            {blindError && <p className="text-xs text-rose-400">{blindError}</p>}
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-sm text-white flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" /> تأكيد وتثبيت الجملة
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
