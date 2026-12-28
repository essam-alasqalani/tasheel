export interface DailyActivityRecord {
  quranCount: number;
  englishCount: number;
  otherCount: number;
  quranMemorized?: number;
  quranRecited?: number;
}

const STORAGE_KEY = 'smart_recall_daily_activity_v1';

function getTodayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadActivityMap(): Record<string, DailyActivityRecord> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, DailyActivityRecord>;
  } catch {
    return {};
  }
}

export function recordDailyActivity(
  category: 'quran' | 'english' | 'other',
  amount = 1,
  subType?: 'memorize' | 'recite'
): void {
  try {
    const map = loadActivityMap();
    const key = getTodayKey();
    const cur = map[key] || { quranCount: 0, englishCount: 0, otherCount: 0 };
    if (category === 'quran') {
      cur.quranCount += amount;
      if (subType === 'memorize') cur.quranMemorized = (cur.quranMemorized || 0) + amount;
      if (subType === 'recite') cur.quranRecited = (cur.quranRecited || 0) + amount;
    } else if (category === 'english') {
      cur.englishCount += amount;
    } else {
      cur.otherCount += amount;
    }
    map[key] = cur;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export interface DayStatPoint {
  dateStr: string;
  shortLabel: string;
  quranCount: number;
  englishCount: number;
  otherCount: number;
  total: number;
}

export interface PeriodRangeStats {
  days: DayStatPoint[];
  totalQuran: number;
  totalEnglish: number;
  totalOther: number;
  totalAll: number;
  prevTotalAll: number;
  activeDays: number;
  avgPerActiveDay: number;
  bestDay: DayStatPoint | null;
}

export function getPeriodStats(daysCount: number): PeriodRangeStats {
  const map = loadActivityMap();
  const now = new Date();
  const arabicDays = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  const days: DayStatPoint[] = [];
  let totalQuran = 0;
  let totalEnglish = 0;
  let totalOther = 0;
  let activeDays = 0;
  let bestDay: DayStatPoint | null = null;

  for (let i = daysCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = getTodayKey(d);
    const rec = map[key];
    const quranCount = rec?.quranCount || 0;
    const englishCount = rec?.englishCount || 0;
    const otherCount = rec?.otherCount || 0;
    const total = quranCount + englishCount + otherCount;

    const shortLabel =
      daysCount <= 7
        ? arabicDays[d.getDay()]
        : `${d.getDate()}/${d.getMonth() + 1}`;

    const point: DayStatPoint = {
      dateStr: key,
      shortLabel,
      quranCount,
      englishCount,
      otherCount,
      total,
    };
    days.push(point);

    totalQuran += quranCount;
    totalEnglish += englishCount;
    totalOther += otherCount;
    if (total > 0) activeDays++;
    if (!bestDay || total > bestDay.total) bestDay = point;
  }

  let prevTotalAll = 0;
  for (let i = daysCount * 2 - 1; i >= daysCount; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const rec = map[getTodayKey(d)];
    if (rec) {
      prevTotalAll += rec.quranCount + rec.englishCount + rec.otherCount;
    }
  }

  const totalAll = totalQuran + totalEnglish + totalOther;
  const avgPerActiveDay = activeDays > 0 ? Math.round(totalAll / activeDays) : 0;

  return {
    days,
    totalQuran,
    totalEnglish,
    totalOther,
    totalAll,
    prevTotalAll,
    activeDays,
    avgPerActiveDay,
    bestDay: bestDay && bestDay.total > 0 ? bestDay : null,
  };
}

export function getBestStreakDays(): number {
  const map = loadActivityMap();
  const keys = Object.keys(map).filter((k) => {
    const r = map[k];
    return r && r.quranCount + r.englishCount + r.otherCount > 0;
  });
  if (keys.length === 0) return 0;
  const set = new Set(keys);
  let best = 0;
  for (const k of keys) {
    const [y, m, d] = k.split('-').map(Number);
    const prev = new Date(y, m - 1, d - 1);
    if (!set.has(getTodayKey(prev))) {
      let len = 0;
      let cur = new Date(y, m - 1, d);
      while (set.has(getTodayKey(cur))) {
        len++;
        cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
      }
      if (len > best) best = len;
    }
  }
  return best;
}

export function getStreakAndWeeklyStats(): {
  streakDays: number;
  todayTotal: number;
  weeklyQuran: number;
  weeklyEnglish: number;
  weeklyActiveDays: number;
} {
  const map = loadActivityMap();
  const now = new Date();
  const todayKey = getTodayKey(now);
  const todayRec = map[todayKey];
  const todayTotal = todayRec
    ? todayRec.quranCount + todayRec.englishCount + todayRec.otherCount
    : 0;

  // Compute consecutive streak (including today if >0, or up to yesterday if today is 0)
  let streakDays = 0;
  const startOffset = todayTotal > 0 ? 0 : 1;
  for (let i = startOffset; i < 3650; i++) {
    const d = new Date(now.getTime() - i * 86400000);
    const k = getTodayKey(d);
    const rec = map[k];
    const total = rec ? rec.quranCount + rec.englishCount + rec.otherCount : 0;
    if (total > 0) streakDays++;
    else break;
  }

  let weeklyQuran = 0;
  let weeklyEnglish = 0;
  let weeklyActiveDays = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getTime() - i * 86400000);
    const k = getTodayKey(d);
    const rec = map[k];
    if (rec) {
      weeklyQuran += rec.quranCount;
      weeklyEnglish += rec.englishCount;
      if (rec.quranCount + rec.englishCount + rec.otherCount > 0) {
        weeklyActiveDays++;
      }
    }
  }

  return {
    streakDays,
    todayTotal,
    weeklyQuran,
    weeklyEnglish,
    weeklyActiveDays,
  };
}
