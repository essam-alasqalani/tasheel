import { useMemo, useState } from 'react';
import { BookOpen, Check, CheckCircle2, Clock, Search, Sliders, X } from 'lucide-react';
import { db } from '../../db/database';
import type { QuranSurahDeck } from '../../types/recall';
import { QURAN_RECITERS, getSavedReciter, setSavedReciter, type QuranReciterId } from '../../utils/quranAudio';

export const PRE_MEM_COUNT_KEY = 'tasheel_pre_mem_count_v1';
export const SETUP_QUIZ_DONE_KEY = 'tasheel_setup_quiz_done_v1';
export const SESSION_DEFAULT_MINS_KEY = 'tasheel_default_session_mins_v1';

export function getSavedPreMemCount(): number {
  try {
    const raw = Number(localStorage.getItem(PRE_MEM_COUNT_KEY));
    if (Number.isFinite(raw) && raw >= 0 && raw <= 50) return raw;
  } catch {
    // Ignore
  }
  return 20;
}

interface QuranSetupQuizModalProps {
  isOpen: boolean;
  surahs: QuranSurahDeck[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function QuranSetupQuizModal({
  isOpen,
  surahs,
  onClose,
  onSaved,
}: QuranSetupQuizModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const s of surahs) {
      if (s.isMemorizedFull) initial.add(String(s.id ?? s.name));
    }
    return initial;
  });
  const [sessionMins, setSessionMins] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(SESSION_DEFAULT_MINS_KEY));
      return Number.isFinite(saved) && saved >= 5 ? saved : 30;
    } catch {
      return 30;
    }
  });
  const [preMemCount, setPreMemCount] = useState<number>(() => getSavedPreMemCount());
  const [reciter, setReciter] = useState<QuranReciterId>(() => getSavedReciter());
  const [saving, setSaving] = useState(false);

  const filteredSurahs = useMemo(() => {
    const q = search.trim();
    if (!q) return surahs;
    return surahs.filter(
      (s) => s.name.includes(q) || (s.surahNumber && String(s.surahNumber) === q)
    );
  }, [surahs, search]);

  if (!isOpen) return null;

  const toggleSurah = (key: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectJuzAmma = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const s of surahs) {
        if ((s.surahNumber || 0) >= 78) next.add(String(s.id ?? s.name));
      }
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      for (const s of surahs) {
        const key = String(s.id ?? s.name);
        const shouldBeFull = selectedIds.has(key);
        if (s.id && Boolean(s.isMemorizedFull) !== shouldBeFull) {
          await db.surahs.update(s.id, {
            isMemorizedFull: shouldBeFull,
            currentIndex: shouldBeFull ? s.ayahs.length : s.currentIndex >= s.ayahs.length ? 0 : s.currentIndex,
            memorizedIndices: shouldBeFull
              ? s.ayahs.map((_, i) => i)
              : s.memorizedIndices || [],
          });
        }
      }
      try {
        localStorage.setItem(PRE_MEM_COUNT_KEY, String(preMemCount));
        localStorage.setItem(SESSION_DEFAULT_MINS_KEY, String(sessionMins));
        localStorage.setItem(SETUP_QUIZ_DONE_KEY, '1');
      } catch {
        // Ignore
      }
      setSavedReciter(reciter);
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-3xl bg-slate-900 border border-emerald-500/35 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-5 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">إعداد خطتك الشخصية</h3>
              <p className="text-[11px] text-slate-400">
                خطوة {step} من 2 — اضبط التطبيق حسب مستواك ووقتك
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.setItem(SETUP_QUIZ_DONE_KEY, '1');
              } catch {
                // Ignore
              }
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {step === 1 ? (
            <>
              <div className="space-y-1">
                <h4 className="text-sm font-extrabold text-emerald-300 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4" />
                  1. ما السور التي تحفظها بالكامل حالياً؟
                </h4>
                <p className="text-xs text-slate-400">
                  علّم على السور التي تحفظها لتدخل في جدول التسميع فوراً، أو اتركها فارغة إذا كنت تبدأ من الصفر.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="ابحث باسم السورة..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={selectJuzAmma}
                  className="px-3 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 text-xs font-bold"
                >
                  تحديد جزء عمّ
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                >
                  أبدأ من الصفر
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
                {filteredSurahs.map((s) => {
                  const key = String(s.id ?? s.name);
                  const checked = selectedIds.has(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleSurah(key)}
                      className={`p-2.5 rounded-xl border text-right text-xs font-bold flex items-center justify-between gap-2 transition ${
                        checked
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span className="truncate">{s.name}</span>
                      {checked && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="text-xs text-slate-400">
                المحدد حالياً: <strong className="text-emerald-300">{selectedIds.size}</strong> سورة
              </div>
            </>
          ) : (
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="text-sm font-extrabold text-emerald-300 flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  2. مدة جلستك اليومية المفضلة (بالدقائق)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {[15, 30, 45, 60, 90].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSessionMins(m)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
                        sessionMins === m
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : 'bg-slate-950 text-slate-300 border-slate-800'
                      }`}
                    >
                      {m} دقيقة
                    </button>
                  ))}
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={sessionMins}
                    onChange={(e) => setSessionMins(Math.max(5, Number(e.target.value) || 30))}
                    className="w-20 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-center text-white font-bold"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-extrabold text-amber-300">
                  3. عدد الآيات للمراجعة قبل الحفظ الجديد
                </label>
                <p className="text-xs text-slate-400">
                  قبل أن تحفظ آيات جديدة، كم آية سابقة تريد أن تسمّعها لتثبيت الربط؟ (الافتراضي: 20 آية)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {[0, 5, 10, 15, 20, 30].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPreMemCount(c)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
                        preMemCount === c
                          ? 'bg-amber-600 text-white border-amber-500'
                          : 'bg-slate-950 text-slate-300 border-slate-800'
                      }`}
                    >
                      {c === 0 ? 'بدون مراجعة' : `${c} آية`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-extrabold text-indigo-300">
                  4. القارئ المفضل للاستماع
                </label>
                <select
                  value={reciter}
                  onChange={(e) => setReciter(e.target.value as QuranReciterId)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white"
                >
                  {QURAN_RECITERS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-800 flex items-center justify-between gap-2 bg-slate-950/60">
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
            >
              السابق
            </button>
          ) : (
            <span />
          )}
          {step === 1 ? (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white"
            >
              التالي ←
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-extrabold text-white flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ الإعدادات والبدء'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
