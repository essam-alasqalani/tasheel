import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Brain,
  Calendar,
  Flame,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { db } from '../db/database';
import { getCardRetrievability, isCardDue } from '../engine/fsrsEngine';
import {
  MODE_CONFIG,
  type AppSettings,
  type HardAyahItem,
  type QuranSurahDeck,
  type RecallCard,
  type ReviewHistoryLog,
  type StudyMode,
} from '../types/recall';
import {
  getBestStreakDays,
  getPeriodStats,
  getStreakAndWeeklyStats,
} from '../utils/streakTracker';
import { ModeIcon } from './ModeBadge';

interface StatsViewProps {
  cards: RecallCard[];
  logs: ReviewHistoryLog[];
  settings: AppSettings;
}

const TOTAL_QURAN_AYAHS = 6236;

export function StatsView({ cards, logs, settings }: StatsViewProps) {
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [surahs, setSurahs] = useState<QuranSurahDeck[]>([]);
  const [hardAyahs, setHardAyahs] = useState<HardAyahItem[]>([]);

  useEffect(() => {
    let mounted = true;
    Promise.all([db.surahs.toArray(), db.hardAyahs.toArray()]).then(([sList, hList]) => {
      if (!mounted) return;
      setSurahs(sList);
      setHardAyahs(hList);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const now = useMemo(() => new Date(), []);
  const daysCount = period === 'week' ? 7 : 30;

  const periodStats = useMemo(() => getPeriodStats(daysCount), [daysCount, logs]);
  const streakInfo = useMemo(() => getStreakAndWeeklyStats(), [logs]);
  const bestStreak = useMemo(() => getBestStreakDays(), [logs]);

  const quranStats = useMemo(() => {
    let memorizedAyahs = 0;
    let completedSurahs = 0;
    let inProgressSurahs = 0;

    for (const s of surahs) {
      const memCount = s.isMemorizedFull
        ? s.ayahs.length
        : new Set(s.memorizedIndices || []).size;
      memorizedAyahs += memCount;
      if (s.isMemorizedFull || (s.ayahs.length > 0 && memCount >= s.ayahs.length)) {
        completedSurahs++;
      } else if (memCount > 0 || s.currentIndex > 0) {
        inProgressSurahs++;
      }
    }

    const quranPercent = Math.min(
      100,
      Number(((memorizedAyahs / TOTAL_QURAN_AYAHS) * 100).toFixed(2))
    );

    return {
      memorizedAyahs,
      completedSurahs,
      inProgressSurahs,
      hardAyahsCount: hardAyahs.length,
      quranPercent,
    };
  }, [surahs, hardAyahs]);

  const cardStats = useMemo(() => {
    const dueCount = cards.filter((c) => isCardDue(c.fsrsCard, now)).length;
    const avgRetention =
      cards.length > 0
        ? Math.round(
            cards.reduce((sum, c) => sum + getCardRetrievability(c.fsrsCard, settings, now), 0) /
              cards.length
          )
        : 100;

    const cutoffMs = now.getTime() - daysCount * 86400000;
    const periodLogs = logs.filter((l) => l.reviewedAt >= cutoffMs);
    const passedLogs = periodLogs.filter((l) => l.rating >= 3).length;
    const periodAccuracy =
      periodLogs.length > 0 ? Math.round((passedLogs / periodLogs.length) * 100) : null;

    return {
      dueCount,
      avgRetention,
      periodLogsCount: periodLogs.length,
      periodAccuracy,
    };
  }, [cards, logs, settings, now, daysCount]);

  const maxDayTotal = useMemo(
    () => Math.max(1, ...periodStats.days.map((d) => d.total)),
    [periodStats.days]
  );

  const deltaPercent = useMemo(() => {
    if (periodStats.prevTotalAll === 0) {
      return periodStats.totalAll > 0 ? 100 : 0;
    }
    return Math.round(
      ((periodStats.totalAll - periodStats.prevTotalAll) / periodStats.prevTotalAll) * 100
    );
  }, [periodStats.totalAll, periodStats.prevTotalAll]);

  return (
    <div className="space-y-6">
      {/* Period Switcher + Title */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-2xl p-4">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-indigo-400" />
            إحصائيات الأداء والتقدم الدقيقة
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            متابعة نشاط القرآن والإنجليزي والالتزام اليومي مقارنة بالفترة السابقة
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-950 p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => setPeriod('week')}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold transition ${
              period === 'week'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            أسبوعي (7 أيام)
          </button>
          <button
            type="button"
            onClick={() => setPeriod('month')}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold transition ${
              period === 'month'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            شهري (30 يوماً)
          </button>
        </div>
      </div>

      {/* Period KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          icon={<BookOpen className="w-5 h-5 text-emerald-400" />}
          label={period === 'week' ? 'نشاط القرآن (أسبوعي)' : 'نشاط القرآن (شهري)'}
          value={`${periodStats.totalQuran} آية`}
          sub={`إجمالي القرآن: ${quranStats.memorizedAyahs} آية محفوظة`}
        />
        <StatCard
          icon={<Brain className="w-5 h-5 text-indigo-400" />}
          label={period === 'week' ? 'نشاط الإنجليزي (أسبوعي)' : 'نشاط الإنجليزي (شهري)'}
          value={`${periodStats.totalEnglish} عنصر`}
          sub={
            cardStats.periodAccuracy !== null
              ? `دقة التذكر: ${cardStats.periodAccuracy}%`
              : `متوسط الذاكرة: ${cardStats.avgRetention}%`
          }
        />
        <StatCard
          icon={<Calendar className="w-5 h-5 text-amber-400" />}
          label="أيام الالتزام"
          value={`${periodStats.activeDays} / ${daysCount}`}
          sub={`المتوسط: ${periodStats.avgPerActiveDay} / يوم نشط`}
        />
        <StatCard
          icon={<Flame className="w-5 h-5 text-rose-400" />}
          label="سلسلة الالتزام الحالية"
          value={`${streakInfo.streakDays} يوم`}
          sub={`أطول سلسلة: ${bestStreak} يوم`}
        />
      </div>

      {/* Daily Stacked Bar Chart */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-200">
              {period === 'week'
                ? 'التوزيع اليومي خلال آخر 7 أيام'
                : 'التوزيع اليومي خلال آخر 30 يوماً'}
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                قرآن
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500 inline-block" />
                إنجليزي
              </span>
              {periodStats.totalOther > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                  أخرى
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {deltaPercent >= 0 ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-bold">
                <TrendingUp className="w-3.5 h-3.5" />+{deltaPercent}% عن الفترة السابقة
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30 text-xs font-bold">
                <TrendingDown className="w-3.5 h-3.5" />
                {deltaPercent}% عن الفترة السابقة
              </span>
            )}
          </div>
        </div>

        {/* Bars */}
        <div
          className={`grid items-end pt-4 pb-1 h-44 ${
            period === 'week' ? 'gap-3' : 'gap-1'
          }`}
          style={{
            gridTemplateColumns:
              period === 'week' ? 'repeat(7, minmax(0, 1fr))' : 'repeat(30, minmax(0, 1fr))',
          }}
        >
          {periodStats.days.map((d, idx) => {
            const totalPct = Math.round((d.total / maxDayTotal) * 100);
            const quranPct = d.total > 0 ? Math.round((d.quranCount / d.total) * 100) : 0;
            const englishPct = d.total > 0 ? Math.round((d.englishCount / d.total) * 100) : 0;
            const otherPct = Math.max(0, 100 - quranPct - englishPct);

            return (
              <div
                key={d.dateStr}
                className="flex flex-col items-center justify-end h-full gap-1.5 group"
                title={`${d.dateStr}\nقرآن: ${d.quranCount} | إنجليزي: ${d.englishCount} | الإجمالي: ${d.total}`}
              >
                <span className="text-[10px] font-bold text-slate-300 opacity-80 group-hover:opacity-100">
                  {d.total > 0 ? d.total : ''}
                </span>
                <div className="w-full flex-1 flex items-end justify-center bg-slate-950/60 rounded-lg overflow-hidden border border-slate-800/70">
                  {d.total > 0 && (
                    <div
                      className="w-full flex flex-col-reverse rounded-t-md overflow-hidden transition-all"
                      style={{ height: `${Math.max(8, totalPct)}%` }}
                    >
                      {d.quranCount > 0 && (
                        <div className="w-full bg-emerald-500" style={{ height: `${quranPct}%` }} />
                      )}
                      {d.englishCount > 0 && (
                        <div className="w-full bg-indigo-500" style={{ height: `${englishPct}%` }} />
                      )}
                      {d.otherCount > 0 && (
                        <div className="w-full bg-amber-500" style={{ height: `${otherPct}%` }} />
                      )}
                    </div>
                  )}
                </div>
                <span
                  className={`text-[10px] text-slate-400 truncate max-w-full ${
                    period === 'month' && idx % 5 !== 0 && idx !== periodStats.days.length - 1
                      ? 'hidden sm:block text-[9px]'
                      : ''
                  }`}
                >
                  {period === 'week'
                    ? d.shortLabel
                    : idx % 5 === 0 || idx === periodStats.days.length - 1
                    ? d.shortLabel
                    : ''}
                </span>
              </div>
            );
          })}
        </div>

        {periodStats.bestDay && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs text-slate-300">
            <span className="flex items-center gap-1.5">
              <Award className="w-4 h-4 text-amber-400" />
              أعلى يوم في هذه الفترة: <strong className="text-white">{periodStats.bestDay.dateStr}</strong> ({periodStats.bestDay.total} إنجاز)
            </span>
            <span className="text-slate-400">
              مقارنة بالفترة السابقة: {periodStats.totalAll} مقابل {periodStats.prevTotalAll}
            </span>
          </div>
        )}
      </div>

      {/* Quran Memorization Progress */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-200">تقدم حفظ القرآن الكريم الفعلي</h3>
          <span className="text-xs font-extrabold text-emerald-300">
            {quranStats.memorizedAyahs} / {TOTAL_QURAN_AYAHS} آية ({quranStats.quranPercent}%)
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-950 overflow-hidden border border-slate-800">
          <div
            className="h-full bg-gradient-to-l from-emerald-400 to-emerald-600 transition-all"
            style={{ width: `${Math.max(quranStats.memorizedAyahs > 0 ? 1 : 0, quranStats.quranPercent)}%` }}
          />
        </div>
        <div className="grid grid-cols-3 gap-3 pt-1">
          <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-center">
            <div className="text-lg font-extrabold text-emerald-300">{quranStats.completedSurahs}</div>
            <div className="text-[11px] text-slate-400">سور مكتملة</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-center">
            <div className="text-lg font-extrabold text-amber-300">{quranStats.inProgressSurahs}</div>
            <div className="text-[11px] text-slate-400">سور قيد الحفظ</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-center">
            <div className="text-lg font-extrabold text-rose-300">{quranStats.hardAyahsCount}</div>
            <div className="text-[11px] text-slate-400">آيات / أجزاء صعبة</div>
          </div>
        </div>
      </div>

      {/* Per-mode breakdown */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-200">توزيع بطاقات المراجعة ({cards.length})</h3>
          <span className="text-xs text-slate-400">مستحقة الآن: {cardStats.dueCount}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(Object.keys(MODE_CONFIG) as StudyMode[]).map((m) => {
            const meta = MODE_CONFIG[m];
            const modeCards = cards.filter((c) => c.mode === m);
            const modeDue = modeCards.filter((c) => isCardDue(c.fsrsCard, now)).length;
            return (
              <div
                key={m}
                className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl border ${meta.badgeClass}`}>
                    <ModeIcon mode={m} className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-white">{meta.label}</div>
                    <div className="text-xs text-slate-400">{modeCards.length} بطاقة</div>
                  </div>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-800 text-slate-200">
                  {modeDue} مستحقة
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-400">{label}</span>
        {icon}
      </div>
      <div className="text-xl sm:text-2xl font-extrabold text-white">{value}</div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}
