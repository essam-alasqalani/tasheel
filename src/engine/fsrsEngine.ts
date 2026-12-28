import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
  type RecordLogItem,
  type StepUnit,
} from 'ts-fsrs';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type RecallCard,
  type ReviewHistoryLog,
  type StudyMode,
} from '../types/recall';

export { Rating, State };

export function createScheduler(settings: AppSettings = DEFAULT_SETTINGS) {
  const params = generatorParameters({
    request_retention: settings.desiredRetention || 0.9,
    maximum_interval: 36500,
    enable_fuzz: true,
    enable_short_term: true,
    learning_steps: (settings.learningSteps?.length
      ? settings.learningSteps
      : ['10m', '2h']) as StepUnit[],
    relearning_steps: (settings.relearningSteps?.length
      ? settings.relearningSteps
      : ['10m']) as StepUnit[],
  });
  return fsrs(params);
}

export function createNewFsrsCard(now: Date = new Date()): Card {
  return createEmptyCard(now);
}

export interface RatingPreview {
  grade: Grade;
  label: string;
  sublabel: string;
  intervalText: string;
  dueAt: Date;
  record: RecordLogItem;
}

export function previewAllRatings(
  card: Card,
  settings: AppSettings,
  now: Date = new Date()
): RatingPreview[] {
  const scheduler = createScheduler(settings);
  const scheduling = scheduler.repeat(card, now);

  const grades: { grade: Grade; label: string; sublabel: string }[] = [
    { grade: Rating.Again, label: 'نسيت', sublabel: 'إعادة فورية' },
    { grade: Rating.Hard, label: 'صعب', sublabel: 'بمجهود كبير' },
    { grade: Rating.Good, label: 'جيد', sublabel: 'تذكرتها' },
    { grade: Rating.Easy, label: 'سهل', sublabel: 'بدون تفكير' },
  ];

  return grades.map(({ grade, label, sublabel }) => {
    const record = scheduling[grade];
    const dueAt = new Date(record.card.due);
    return {
      grade,
      label,
      sublabel,
      intervalText: formatIntervalAr(now, dueAt),
      dueAt,
      record,
    };
  });
}

export function applyCardReview(
  card: Card,
  grade: Grade,
  settings: AppSettings,
  now: Date = new Date()
): RecordLogItem {
  const scheduler = createScheduler(settings);
  return scheduler.next(card, now, grade);
}

export function getCardRetrievability(
  card: Card,
  settings: AppSettings,
  now: Date = new Date()
): number {
  if (card.state === State.New) return 100;
  try {
    const scheduler = createScheduler(settings);
    const r = scheduler.retrievability(card, now);
    if (typeof r === 'number' && !Number.isNaN(r)) {
      return Math.round(r * 100);
    }
  } catch {
    // Fallback to FSRS power forgetting curve if needed
  }
  if (!card.last_review || !card.stability) return 100;
  const elapsedDays = Math.max(
    0,
    (now.getTime() - new Date(card.last_review).getTime()) / 86400000
  );
  const r = Math.pow(1 + elapsedDays / (9 * card.stability), -1);
  return Math.round(r * 100);
}

export function isCardDue(card: Card, now: Date = new Date()): boolean {
  if (card.state === State.New) return true;
  return new Date(card.due).getTime() <= now.getTime();
}

export function isRecallCardDue(rc: RecallCard, now: Date = new Date()): boolean {
  if (rc.studied === false) return false;
  return isCardDue(rc.fsrsCard, now);
}

export function getStateLabelAr(state: State): string {
  switch (state) {
    case State.New:
      return 'جديدة';
    case State.Learning:
      return 'تعلّم سريع';
    case State.Review:
      return 'مراجعة';
    case State.Relearning:
      return 'إعادة تثبيت';
    default:
      return 'غير معروف';
  }
}

export function formatIntervalAr(from: Date, to: Date): string {
  const diffMs = Math.max(0, to.getTime() - from.getTime());
  const diffMin = Math.round(diffMs / 60000);
  if (diffMin < 1) return 'الآن';
  if (diffMin < 60) {
    if (diffMin === 1) return 'بعد دقيقة';
    if (diffMin === 2) return 'بعد دقيقتين';
    if (diffMin <= 10) return `بعد ${diffMin} دقائق`;
    return `بعد ${diffMin} دقيقة`;
  }
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) {
    if (diffHours === 1) return 'بعد ساعة';
    if (diffHours === 2) return 'بعد ساعتين';
    if (diffHours <= 10) return `بعد ${diffHours} ساعات`;
    return `بعد ${diffHours} ساعة`;
  }
  const diffDays = Math.round(diffHours / 24);
  if (diffDays === 1) return 'غداً';
  if (diffDays === 2) return 'بعد يومين';
  if (diffDays <= 10) return `بعد ${diffDays} أيام`;
  if (diffDays < 30) return `بعد ${diffDays} يوماً`;
  const diffMonths = Math.round(diffDays / 30);
  if (diffMonths === 1) return 'بعد شهر';
  if (diffMonths === 2) return 'بعد شهرين';
  if (diffMonths <= 10) return `بعد ${diffMonths} أشهر`;
  if (diffMonths < 12) return `بعد ${diffMonths} شهراً`;
  const diffYears = (diffDays / 365).toFixed(1);
  return `بعد ${diffYears} سنة`;
}

export function formatExactTimestampAr(ms: number): string {
  return new Intl.DateTimeFormat('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

export function getSmartTimerSeconds(reps: number): number {
  if (reps <= 0) return 10;
  if (reps === 1) return 7;
  if (reps === 2) return 4;
  return 3;
}

export function getReviewedTodayCount(
  logs: ReviewHistoryLog[],
  now: Date = new Date()
): number {
  const todayKey = now.toISOString().slice(0, 10);
  return logs.filter(
    (l) => new Date(l.reviewedAt).toISOString().slice(0, 10) === todayKey
  ).length;
}

export function buildSmartDailyQueue(
  cards: RecallCard[],
  logs: ReviewHistoryLog[],
  settings: AppSettings,
  modeFilter?: StudyMode,
  now: Date = new Date()
): { queue: RecallCard[]; reviewedToday: number; remainingBudget: number } {
  const reviewedToday = getReviewedTodayCount(logs, now);
  const dailyLimit = settings.dailyReviewLimit || 50;
  const remainingBudget = Math.max(0, dailyLimit - reviewedToday);

  const due = cards.filter(
    (c) => (!modeFilter || c.mode === modeFilter) && isRecallCardDue(c, now)
  );

  // Smart priority: short-term Learning/Relearning first, then lowest retrievability, then earliest due
  const scored = due.map((card) => {
    const isShortTerm =
      card.fsrsCard.state === State.Learning || card.fsrsCard.state === State.Relearning;
    const r = getCardRetrievability(card.fsrsCard, settings, now);
    const dueMs = new Date(card.fsrsCard.due).getTime();
    return { card, isShortTerm, r, dueMs };
  });

  scored.sort((a, b) => {
    if (a.isShortTerm !== b.isShortTerm) return a.isShortTerm ? -1 : 1;
    if (a.r !== b.r) return a.r - b.r;
    return a.dueMs - b.dueMs;
  });

  const sortedCards = scored.map((s) => s.card);
  const queue =
    remainingBudget > 0 ? sortedCards.slice(0, remainingBudget) : [];

  return { queue, reviewedToday, remainingBudget };
}
