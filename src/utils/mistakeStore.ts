import type { MistakeDeepLesson } from '../services/geminiService';

export interface MistakeExample {
  wrongEn: string;
  correctedEn: string;
  wrongExplainAr?: string;
  rightExplainAr?: string;
  timestamp: number;
}

export interface MistakeRecord {
  tag: string;
  count: number;
  examples: MistakeExample[];
  mastered?: boolean;
  lastSeenAt: number;
  cachedLesson?: MistakeDeepLesson;
}

const ERROR_RECORDS_KEY = 'smart_recall_error_records_v1';
const LEGACY_COUNTS_KEY = 'smart_recall_checker_mistakes_v1';

export function loadMistakeRecords(): MistakeRecord[] {
  try {
    const raw = localStorage.getItem(ERROR_RECORDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.sort((a, b) => {
          if (!!a.mastered !== !!b.mastered) return a.mastered ? 1 : -1;
          if (b.count !== a.count) return b.count - a.count;
          return b.lastSeenAt - a.lastSeenAt;
        });
      }
    }

    // Migrate legacy counts if first time
    const legacyRaw = localStorage.getItem(LEGACY_COUNTS_KEY);
    if (legacyRaw) {
      const counts = JSON.parse(legacyRaw) as Record<string, number>;
      const migrated: MistakeRecord[] = Object.entries(counts)
        .filter(([, cnt]) => cnt > 0)
        .map(([tag, count]) => ({
          tag,
          count,
          examples: [],
          mastered: false,
          lastSeenAt: Date.now(),
        }))
        .sort((a, b) => b.count - a.count);
      saveMistakeRecords(migrated);
      return migrated;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function saveMistakeRecords(records: MistakeRecord[]): void {
  try {
    localStorage.setItem(ERROR_RECORDS_KEY, JSON.stringify(records));
    const countsMap: Record<string, number> = {};
    for (const r of records) {
      countsMap[r.tag] = r.count;
    }
    localStorage.setItem(LEGACY_COUNTS_KEY, JSON.stringify(countsMap));
  } catch {
    // ignore storage errors
  }
}

export function recordMistakeOccurrence(params: {
  tag: string;
  wrongEn: string;
  correctedEn: string;
  wrongExplainAr?: string;
  rightExplainAr?: string;
}): MistakeRecord[] {
  const cleanTag = params.tag.trim();
  if (!cleanTag) return loadMistakeRecords();

  const records = loadMistakeRecords();
  const idx = records.findIndex((r) => r.tag.toLowerCase() === cleanTag.toLowerCase());
  const newExample: MistakeExample = {
    wrongEn: params.wrongEn,
    correctedEn: params.correctedEn,
    wrongExplainAr: params.wrongExplainAr,
    rightExplainAr: params.rightExplainAr,
    timestamp: Date.now(),
  };

  if (idx >= 0) {
    const existing = records[idx];
    records[idx] = {
      ...existing,
      count: existing.count + 1,
      mastered: false,
      lastSeenAt: Date.now(),
      examples: [newExample, ...existing.examples].slice(0, 12),
    };
  } else {
    records.unshift({
      tag: cleanTag,
      count: 1,
      examples: [newExample],
      mastered: false,
      lastSeenAt: Date.now(),
    });
  }

  saveMistakeRecords(records);
  return loadMistakeRecords();
}

export function updateMistakeLessonCache(tag: string, lesson: MistakeDeepLesson): MistakeRecord[] {
  const records = loadMistakeRecords();
  const next = records.map((r) => (r.tag === tag ? { ...r, cachedLesson: lesson } : r));
  saveMistakeRecords(next);
  return loadMistakeRecords();
}

export function toggleMistakeMastered(tag: string, mastered: boolean): MistakeRecord[] {
  const records = loadMistakeRecords();
  const next = records.map((r) => (r.tag === tag ? { ...r, mastered } : r));
  saveMistakeRecords(next);
  return loadMistakeRecords();
}

export function deleteMistakeRecord(tag: string): MistakeRecord[] {
  const records = loadMistakeRecords().filter((r) => r.tag !== tag);
  saveMistakeRecords(records);
  return loadMistakeRecords();
}
