import type { Card } from 'ts-fsrs';

export type StudyMode = 'english' | 'quran' | 'programming' | 'general';

export interface ModeMeta {
  id: StudyMode;
  label: string;
  shortLabel: string;
  description: string;
  accentClass: string;
  badgeClass: string;
  borderClass: string;
}

export const MODE_CONFIG: Record<StudyMode, ModeMeta> = {
  english: {
    id: 'english',
    label: 'الإنجليزي واللغات',
    shortLabel: 'إنجليزي',
    description: 'حفظ كلمات (5x)، تشانكس، أمثلة متعددة، نطق صوتي، وتسميع ذكي',
    accentClass: 'text-sky-400',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    borderClass: 'border-sky-500/30 hover:border-sky-400/50',
  },
  quran: {
    id: 'quran',
    label: 'القرآن الكريم والذكر',
    shortLabel: 'قرآن وذكر',
    description: 'تسميع سور كاملة بالكتابة، حفظ الآيات (5x)، وعدّاد الذكر الذكي',
    accentClass: 'text-emerald-400',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    borderClass: 'border-emerald-500/30 hover:border-emerald-400/50',
  },
  programming: {
    id: 'programming',
    label: 'البرمجة والتقنية',
    shortLabel: 'برمجة',
    description: 'مفاهيم، أكواد LTR، تلميحات متدرجة، ومؤقت استرجاع ذكي',
    accentClass: 'text-violet-400',
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    borderClass: 'border-violet-500/30 hover:border-violet-400/50',
  },
  general: {
    id: 'general',
    label: 'معلومات عامة ومذاكرة',
    shortLabel: 'مذاكرة عامة',
    description: 'أسئلة استرجاع نشط، تلميحات متدرجة، وتقييم الفهم بالذكاء الاصطناعي',
    accentClass: 'text-amber-400',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    borderClass: 'border-amber-500/30 hover:border-amber-400/50',
  },
};

export interface EnglishContent {
  mode: 'english';
  subType?: 'word' | 'chunk';
  sentence: string; // For word: the word itself or main sentence; for chunk: English chunk
  targetWord?: string;
  meaningAr: string; // For chunk: Arabic chunk; for word: Arabic translation
  phonetic?: string;
  examples?: string[]; // 1 to 3+ example sentences
  notes?: string;
  hints?: string[]; // Dynamic progressive hints
  imageUrl?: string;
  audioUrl?: string;
}

export interface QuranContent {
  mode: 'quran';
  surahName: string;
  ayahRange: string;
  ayahText: string;
  tafsirHint?: string;
  mutashabihat?: string;
  hints?: string[];
}

export interface ProgrammingContent {
  mode: 'programming';
  prompt: string;
  language: string;
  codeSnippet: string;
  explanation: string;
  pitfall?: string;
  hints?: string[];
}

export interface GeneralContent {
  mode: 'general';
  question: string;
  answer: string;
  keyPoints?: string;
  source?: string;
  hints?: string[];
}

export type CardContent =
  | EnglishContent
  | QuranContent
  | ProgrammingContent
  | GeneralContent;

export interface RecallCard {
  id?: number;
  mode: StudyMode;
  deckName: string;
  content: CardContent;
  studied?: boolean; // false for unstudied library pack items until studied
  createdAt: number;
  updatedAt: number;
  fsrsCard: Card;
}

export interface ReviewHistoryLog {
  id?: number;
  cardId: number;
  mode: StudyMode;
  rating: number;
  stateBefore: number;
  stateAfter: number;
  reviewedAt: number;
  scheduledDays: number;
  elapsedDays: number;
  responseTimeMs: number;
}

export interface DhikrItem {
  id?: number;
  name: string;
  durationMs: number; // Personal calibrated pace in milliseconds (e.g. 1500ms)
  totalCount: number;
  todayCount: number;
  lastDate: string; // YYYY-MM-DD
  createdAt: number;
}

export interface QuranSurahDeck {
  id?: number;
  surahNumber?: number;
  name: string;
  ayahs: string[];
  currentIndex: number;
  reciteIndex?: number; // 0-based index of recitation progress
  targetEndIndex: number; // 1-based inclusive end index
  memorizedIndices?: number[]; // 0-based indices of memorized ayahs
  isMemorizedFull?: boolean;
  lastRecitedAt?: number;
  createdAt: number;
}

export interface HardAyahItem {
  id?: number;
  surahName: string;
  ayahNumber?: number;
  ayahText: string;
  source: 'memorize' | 'recite';
  reviewCount: number;
  lastReviewedAt?: number;
  addedAt: number;
}

export interface AppSettings {
  id: 'default';
  desiredRetention: number;
  learningSteps: string[];
  relearningSteps: string[];
  dailyReviewLimit: number; // Default 50 items/day
  geminiApiKey: string;
  geminiModel: string;
  speechRate: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  desiredRetention: 0.9,
  learningSteps: ['10m', '2h'],
  relearningSteps: ['10m'],
  dailyReviewLimit: 50,
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  speechRate: 0.95,
};
