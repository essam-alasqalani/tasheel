export interface RecentMemorizedAyah {
  surahId: number;
  surahName: string;
  ayahIdx: number; // 0-based
  memorizedAt: number;
  lastReviewedDate?: string;
}

const RECITED_TODAY_KEY = 'smart_recall_quran_recited_dates_v1';
const MEM_DATES_KEY = 'smart_recall_quran_mem_dates_v1';

export function getTodayDateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function loadRecitedMap(): Record<number, string> {
  try {
    const raw = localStorage.getItem(RECITED_TODAY_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function markSurahRecitedToday(surahId: number): void {
  try {
    const map = loadRecitedMap();
    map[surahId] = getTodayDateKey();
    localStorage.setItem(RECITED_TODAY_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function isSurahRecitedToday(surahId?: number): boolean {
  if (!surahId) return false;
  const map = loadRecitedMap();
  return map[surahId] === getTodayDateKey();
}

export function getDaysSinceLastRecited(surahId?: number): number {
  if (!surahId) return 999;
  const map = loadRecitedMap();
  const lastKey = map[surahId];
  if (!lastKey) return 999;
  const lastDate = new Date(`${lastKey}T00:00:00`);
  const today = new Date(`${getTodayDateKey()}T00:00:00`);
  return Math.max(0, Math.round((today.getTime() - lastDate.getTime()) / 86400000));
}

function loadMemDates(): RecentMemorizedAyah[] {
  try {
    const raw = localStorage.getItem(MEM_DATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveMemDates(list: RecentMemorizedAyah[]): void {
  try {
    localStorage.setItem(MEM_DATES_KEY, JSON.stringify(list.slice(-300)));
  } catch {
    // ignore
  }
}

export function recordAyahMemorizedDate(
  surahId: number,
  surahName: string,
  ayahIdx: number
): void {
  const list = loadMemDates();
  const existingIdx = list.findIndex(
    (x) => x.surahId === surahId && x.ayahIdx === ayahIdx
  );
  const entry: RecentMemorizedAyah = {
    surahId,
    surahName,
    ayahIdx,
    memorizedAt: Date.now(),
  };
  if (existingIdx >= 0) {
    list[existingIdx] = entry;
  } else {
    list.push(entry);
  }
  saveMemDates(list);
}

/**
 * Returns ayahs memorized yesterday or the day before yesterday (1 to 2 calendar days ago)
 * that haven't been reviewed today yet.
 */
export function getRecentUnreviewedAyahs(): RecentMemorizedAyah[] {
  const todayKey = getTodayDateKey();
  const todayStart = new Date(`${todayKey}T00:00:00`).getTime();
  const twoDaysAgoStart = todayStart - 2 * 86400000;

  return loadMemDates()
    .filter(
      (item) =>
        item.memorizedAt >= twoDaysAgoStart &&
        item.memorizedAt < todayStart &&
        item.lastReviewedDate !== todayKey
    )
    .sort((a, b) => a.surahId - b.surahId || a.ayahIdx - b.ayahIdx);
}

export function markRecentAyahsReviewedToday(items: RecentMemorizedAyah[]): void {
  const todayKey = getTodayDateKey();
  const list = loadMemDates();
  const set = new Set(items.map((x) => `${x.surahId}:${x.ayahIdx}`));
  const updated = list.map((x) =>
    set.has(`${x.surahId}:${x.ayahIdx}`) ? { ...x, lastReviewedDate: todayKey } : x
  );
  saveMemDates(updated);
}

const AYAH_MISTAKES_KEY = 'smart_recall_ayah_mistakes_v1';

function loadAyahMistakeMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(AYAH_MISTAKES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getAyahMistakeCount(surahKey: string | number, ayahIdx: number): number {
  const map = loadAyahMistakeMap();
  return map[`${surahKey}:${ayahIdx}`] || 0;
}

export function incrementAyahMistakeCount(surahKey: string | number, ayahIdx: number): number {
  const map = loadAyahMistakeMap();
  const k = `${surahKey}:${ayahIdx}`;
  const next = (map[k] || 0) + 1;
  map[k] = next;
  try {
    localStorage.setItem(AYAH_MISTAKES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  return next;
}

export function resetAyahMistakeCount(surahKey: string | number, ayahIdx: number): void {
  const map = loadAyahMistakeMap();
  delete map[`${surahKey}:${ayahIdx}`];
  try {
    localStorage.setItem(AYAH_MISTAKES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

// --- HARD LINKS (الربط الصعب بين الآيات) ---
export interface HardLinkItem {
  id: string;
  surahId?: number;
  surahName: string;
  surahNumber?: number;
  prevAyahIdx?: number;
  prevAyahText?: string;
  currAyahIdx: number;
  currAyahText: string;
  nextAyahIdx?: number;
  nextAyahText?: string;
  successCount: number;
  addedAt: number;
}

const HARD_LINKS_KEY = 'smart_recall_quran_hard_links_v1';

export function loadHardLinks(): HardLinkItem[] {
  try {
    const raw = localStorage.getItem(HARD_LINKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHardLinks(list: HardLinkItem[]): void {
  try {
    localStorage.setItem(HARD_LINKS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function addHardLink(item: Omit<HardLinkItem, 'id' | 'successCount' | 'addedAt'>): HardLinkItem[] {
  const list = loadHardLinks();
  const id = `${item.surahId || item.surahName}:${item.currAyahIdx}`;
  if (list.some((x) => x.id === id)) return list;
  const next: HardLinkItem[] = [
    { ...item, id, successCount: 0, addedAt: Date.now() },
    ...list,
  ];
  saveHardLinks(next);
  return next;
}

export function incrementHardLinkSuccess(id: string): HardLinkItem[] {
  const next = loadHardLinks().map((x) =>
    x.id === id ? { ...x, successCount: x.successCount + 1 } : x
  );
  saveHardLinks(next);
  return next;
}

export function removeHardLink(id: string): HardLinkItem[] {
  const next = loadHardLinks().filter((x) => x.id !== id);
  saveHardLinks(next);
  return next;
}

const WAQF_STOP_REGEX = /[\u06D6\u06D7\u06D8\u06DA\u06DB]/;

/**
 * Returns the next reveal word count stopping at the nearest Quranic waqf mark,
 * or +5 words if no waqf mark is nearby.
 */
export function getNextWaqfRevealCount(words: string[], currentCount: number): number {
  if (currentCount >= words.length) return words.length;
  const minIdx = currentCount + 2;
  const maxIdx = Math.min(words.length - 1, currentCount + 10);
  for (let i = minIdx; i <= maxIdx; i++) {
    if (WAQF_STOP_REGEX.test(words[i])) {
      return i + 1;
    }
  }
  return Math.min(words.length, currentCount + 5);
}
