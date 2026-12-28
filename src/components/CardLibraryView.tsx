import { useMemo, useState } from 'react';
import { Clock, Play, Search, Trash2 } from 'lucide-react';
import { db } from '../db/database';
import {
  formatExactTimestampAr,
  formatIntervalAr,
  getCardRetrievability,
  isCardDue,
} from '../engine/fsrsEngine';
import { MODE_CONFIG, type AppSettings, type RecallCard, type StudyMode } from '../types/recall';
import { ModeBadge } from './ModeBadge';

interface CardLibraryViewProps {
  cards: RecallCard[];
  settings: AppSettings;
  onStartCustomReview: (cards: RecallCard[]) => void;
  onDeleted: () => void;
}

export function CardLibraryView({
  cards,
  settings,
  onStartCustomReview,
  onDeleted,
}: CardLibraryViewProps) {
  const [filterMode, setFilterMode] = useState<'all' | StudyMode>('all');
  const [query, setQuery] = useState('');
  const now = useMemo(() => new Date(), []);

  const filtered = useMemo(() => {
    return cards.filter((c) => {
      if (filterMode !== 'all' && c.mode !== filterMode) return false;
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return JSON.stringify(c.content).toLowerCase().includes(q) || c.deckName.toLowerCase().includes(q);
    });
  }, [cards, filterMode, query]);

  const handleDelete = async (id?: number) => {
    if (!id) return;
    await db.cards.delete(id);
    onDeleted();
  };

  const getCardTitle = (c: RecallCard) => {
    switch (c.content.mode) {
      case 'english':
        return c.content.sentence;
      case 'quran':
        return `${c.content.surahName} (${c.content.ayahRange}) — ${c.content.ayahText.slice(0, 60)}...`;
      case 'programming':
        return c.content.prompt;
      case 'general':
        return c.content.question;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث في البطاقات أو المجموعات..."
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setFilterMode('all')}
            className={`px-3 py-2 rounded-xl text-xs font-semibold ${
              filterMode === 'all'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-900 border border-slate-800 text-slate-400'
            }`}
          >
            الكل ({cards.length})
          </button>
          {(Object.keys(MODE_CONFIG) as StudyMode[]).map((m) => (
            <button
              key={m}
              onClick={() => setFilterMode(m)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold ${
                filterMode === m
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-900 border border-slate-800 text-slate-400'
              }`}
            >
              {MODE_CONFIG[m].shortLabel}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 text-center text-slate-400 bg-slate-900/50 border border-slate-800 rounded-2xl text-sm">
          لا توجد بطاقات مطابقة لبحثك.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((card) => {
            const due = isCardDue(card.fsrsCard, now);
            const r = getCardRetrievability(card.fsrsCard, settings, now);
            return (
              <div
                key={card.id}
                className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ModeBadge mode={card.mode} />
                    <span className="text-xs text-slate-400">{card.deckName}</span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                        due
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {due ? 'مستحقة الآن' : formatIntervalAr(now, new Date(card.fsrsCard.due))}
                    </span>
                    <span className="text-[11px] text-indigo-300">تذكر: {r}%</span>
                  </div>
                  <p
                    dir={card.mode === 'english' ? 'ltr' : 'rtl'}
                    className={`text-sm font-semibold text-slate-100 truncate ${
                      card.mode === 'english' ? 'text-left' : 'text-right'
                    }`}
                  >
                    {getCardTitle(card)}
                  </p>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    سُجلت: {formatExactTimestampAr(card.createdAt)}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => onStartCustomReview([card])}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-300 text-xs font-semibold flex items-center gap-1 border border-indigo-500/30"
                  >
                    <Play className="w-3.5 h-3.5" /> مراجعة
                  </button>
                  <button
                    onClick={() => handleDelete(card.id)}
                    className="p-2 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 transition"
                    title="حذف البطاقة"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
