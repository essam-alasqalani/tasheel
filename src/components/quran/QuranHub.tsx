import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  Lightbulb,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sliders,
  Timer,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { HelpTip } from './HelpTip';
import {
  getSavedPreMemCount,
  QuranSetupQuizModal,
  SETUP_QUIZ_DONE_KEY,
} from './QuranSetupQuizModal';
import { addRecallCard, db } from '../../db/database';
import { isCardDue } from '../../engine/fsrsEngine';
import type { DhikrItem, HardAyahItem, QuranSurahDeck, RecallCard } from '../../types/recall';
import {
  getSavedReciter,
  playQuranAyah,
  QURAN_RECITERS,
  setSavedReciter,
  stopQuranAudio,
  type QuranReciterId,
} from '../../utils/quranAudio';
import { recordDailyActivity } from '../../utils/streakTracker';
import { scheduleAutoSync } from '../../services/supabaseSync';
import {
  addHardLink,
  getAyahMistakeCount,
  getNextWaqfRevealCount,
  incrementAyahMistakeCount,
  incrementHardLinkSuccess,
  loadHardLinks,
  markRecentAyahsReviewedToday,
  markSurahRecitedToday,
  recordAyahMemorizedDate,
  removeHardLink,
  resetAyahMistakeCount,
  type HardLinkItem,
  type RecentMemorizedAyah,
} from '../../utils/quranProgressTracker';
import { compareRecallText, maskQuranWords, stripTashkeel, type WordDiffItem } from '../../utils/textMatch';
import { AyahThreeStageDrill } from './AyahThreeStageDrill';
import {
  getMemorizedCapForSurah,
  QuranSmartPlanner,
  type MultiSurahSlice,
  type PlannerHandle,
} from './QuranSmartPlanner';
import { QuranSpotlightTour, type SpotlightStep } from './QuranSpotlightTour';

interface QuranHubProps {
  cards: RecallCard[];
  onStartReview: (queue: RecallCard[]) => void;
  onSaved: () => void;
}

function splitSurahIntoAyahs(raw: string): string[] {
  const normalized = raw
    .replace(/﴿[\d٠-٩]+﴾/g, '\n')
    .replace(/\([\d٠-٩]+\)/g, '\n')
    .replace(/\[[\d٠-٩]+\]/g, '\n')
    .replace(/\s+[\d٠-٩]+(?=\s|$)/g, '\n');
  return normalized
    .split(/\n+/)
    .map((line) => line.replace(/^[\d٠-٩\s]+|[\d٠-٩\s]+$/g, '').trim())
    .filter((line) => line.length > 0);
}

export function QuranHub({ cards, onStartReview, onSaved }: QuranHubProps) {
  const [subTab, setSubTab] = useState<'surahs' | 'hard' | 'memorize' | 'dhikr'>('surahs');
  const [hardAyahs, setHardAyahs] = useState<HardAyahItem[]>([]);
  const [hardDrillItem, setHardDrillItem] = useState<HardAyahItem | null>(null);

  // --- SURAH MODAL & SELECTION ---
  const [surahs, setSurahs] = useState<QuranSurahDeck[]>([]);
  const [surahSearch, setSurahSearch] = useState('');
  const [surahFilter, setSurahFilter] = useState<'all' | 'started'>('all');
  const [showAddSurahModal, setShowAddSurahModal] = useState(false);
  const [newSurahName, setNewSurahName] = useState('');
  const [newSurahText, setNewSurahText] = useState('');

  const [selectedSurah, setSelectedSurah] = useState<QuranSurahDeck | null>(null);
  const [surahActionMode, setSurahActionMode] = useState<
    | 'choose'
    | 'memorize-setup'
    | 'memorizing'
    | 'ayah-bridge-drill'
    | 'ayah-link-drill'
    | 'recite-setup'
    | 'reciting'
    | 'multi-reciting'
    | 'next-ayah-quiz'
    | 'recent-mem-review'
    | 'recent-relearn'
  >('choose');

  const [recentQueue, setRecentQueue] = useState<RecentMemorizedAyah[]>([]);
  const [recentPos, setRecentPos] = useState(0);
  const [recentHintWords, setRecentHintWords] = useState(3);
  const [recentRevealed, setRecentRevealed] = useState(false);
  const [recentHardQueue, setRecentHardQueue] = useState<RecentMemorizedAyah[]>([]);
  const [recentRelearnIdx, setRecentRelearnIdx] = useState(0);
  const [pendingMemSurah, setPendingMemSurah] = useState<QuranSurahDeck | null>(null);
  const [pendingMemStartIdx, setPendingMemStartIdx] = useState<number>(0);

  // Session stats & end-of-session modal
  const [sessionMemCount, setSessionMemCount] = useState(0);
  const [sessionReciteCount, setSessionReciteCount] = useState(0);
  const [sessionHardCount, setSessionHardCount] = useState(0);
  const [showSessionSummaryModal, setShowSessionSummaryModal] = useState(false);
  const [extraMinutes, setExtraMinutes] = useState(15);
  const [nextWordHintLevel, setNextWordHintLevel] = useState<0 | 1 | 2>(0);
  const [hardLinks, setHardLinks] = useState<HardLinkItem[]>(() => loadHardLinks());
  const [hardSubView, setHardSubView] = useState<'ayahs' | 'links'>('ayahs');
  const [ayahLinkSteps, setAyahLinkSteps] = useState<
    { label: string; startIdx: number; endIdx: number }[]
  >([]);
  const [ayahLinkStepPos, setAyahLinkStepPos] = useState(0);
  const [ayahLinkTapCount, setAyahLinkTapCount] = useState(0);
  const [ayahLinkTargetReps, setAyahLinkTargetReps] = useState(3);
  const [ayahLinkRevealed, setAyahLinkRevealed] = useState(false);
  const [ayahLinkHintWords, setAyahLinkHintWords] = useState(3);
  const [bridgeStage, setBridgeStage] = useState<1 | 2>(1);
  const [bridgeTapCount, setBridgeTapCount] = useState(0);
  const [bridgeTargetReps, setBridgeTargetReps] = useState(3);
  const [hardReciteItem, setHardReciteItem] = useState<HardAyahItem | null>(null);
  const [hardReciteRevealed, setHardReciteRevealed] = useState(false);
  const [hardReciteWordsCount, setHardReciteWordsCount] = useState(1);
  const [hardReciteWordHintLvl, setHardReciteWordHintLvl] = useState<0 | 1 | 2>(0);
  const [linkRevealMap, setLinkRevealMap] = useState<Record<string, boolean>>({});
  const [hardSnippetTarget, setHardSnippetTarget] = useState<{
    surahName: string;
    ayahNumber: number;
    ayahText: string;
    source: 'memorize' | 'recite';
  } | null>(null);
  const [snippetStartWord, setSnippetStartWord] = useState<number | null>(null);
  const [snippetEndWord, setSnippetEndWord] = useState<number | null>(null);
  const [snippetSavedMsg, setSnippetSavedMsg] = useState('');
  const [collapsedHardSurahs, setCollapsedHardSurahs] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('tasheel_collapsed_hard_surahs_v1');
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const toggleHardSurahCollapse = (surahName: string) => {
    setCollapsedHardSurahs((prev) => {
      const next = { ...prev, [surahName]: !prev[surahName] };
      try {
        localStorage.setItem('tasheel_collapsed_hard_surahs_v1', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };
  const [showQuranTour, setShowQuranTour] = useState(() => {
    try {
      return localStorage.getItem('tasheel_quran_tour_seen_v2') !== '1';
    } catch {
      return false;
    }
  });
  const [sectionTourKind, setSectionTourKind] = useState<'memorize' | 'recite' | 'hard' | null>(null);
  const [showSkipPreMemWarning, setShowSkipPreMemWarning] = useState(false);
  const [showSetupQuiz, setShowSetupQuiz] = useState(() => {
    try {
      return localStorage.getItem(SETUP_QUIZ_DONE_KEY) !== '1';
    } catch {
      return false;
    }
  });

  const buildLast20AyahsQueue = (surah: QuranSurahDeck, startIdx: number): RecentMemorizedAyah[] => {
    if (startIdx <= 0) return [];
    const limit = getSavedPreMemCount();
    if (limit <= 0) return [];
    const fromIdx = Math.max(0, startIdx - limit);
    const list: RecentMemorizedAyah[] = [];
    for (let i = fromIdx; i < startIdx; i++) {
      list.push({
        surahId: surah.id || 0,
        surahName: surah.name,
        ayahIdx: i,
        memorizedAt: Date.now(),
      });
    }
    return list;
  };

  useEffect(() => {
    if (showQuranTour) return;
    try {
      if (surahActionMode === 'memorizing' && localStorage.getItem('tasheel_tour_memorize_v1') !== '1') {
        setSectionTourKind('memorize');
      } else if (
        (surahActionMode === 'reciting' || surahActionMode === 'multi-reciting') &&
        localStorage.getItem('tasheel_tour_recite_v1') !== '1'
      ) {
        setSectionTourKind('recite');
      } else if (subTab === 'hard' && localStorage.getItem('tasheel_tour_hard_v1') !== '1') {
        setSectionTourKind('hard');
      }
    } catch {
      // Ignore storage errors
    }
  }, [surahActionMode, subTab, showQuranTour]);

  const handleCloseSectionTour = () => {
    try {
      if (sectionTourKind === 'memorize') localStorage.setItem('tasheel_tour_memorize_v1', '1');
      if (sectionTourKind === 'recite') localStorage.setItem('tasheel_tour_recite_v1', '1');
      if (sectionTourKind === 'hard') localStorage.setItem('tasheel_tour_hard_v1', '1');
    } catch {
      // Ignore storage errors
    }
    setSectionTourKind(null);
  };

  const handleCloseQuranTour = () => {
    setShowQuranTour(false);
    setSelectedSurah(null);
    setSurahActionMode('choose');
    try {
      localStorage.setItem('tasheel_quran_tour_seen_v2', '1');
    } catch {
      // Ignore storage errors
    }
  };

  const quranTourSteps: SpotlightStep[] = [
    {
      selector: '[data-tour="quran-first-surah"]',
      title: '1. علّم على ما تحفظه أولاً',
      description:
        'إذا كنت تحفظ سوراً أو أجزاءً من قبل، اضغط «حافظها» أو افتح السورة وحدد رقم الآية التي وصلت إليها لتدخل في التسميع اليومي. وإذا كنت ستبدأ من البداية فتخطَّ هذه الخطوة.',
      onBeforeEnter: () => {
        setSubTab('surahs');
        setSelectedSurah(null);
      },
    },
    {
      selector: '[data-tour="planner-duration"]',
      title: '2. حدد وقت جلستك اليومية',
      description:
        'اختر مدة جلستك (30، 45، 60، 90) أو اكتب أي رقم دقائق بيدك، وسيقسّم النظام وقتك تلقائياً على أقسامك.',
      tip: 'نصيحة ذهبية: زوّد دقيقة واحدة كل يوم (+1) عن اليوم اللي قبله — بعد شهر هتلاقي وقتك وقدرتك على الحفظ والمراجعة تضاعفت بدون ما تحس بتعب!',
    },
    {
      selector: '[data-tour="planner-modes"]',
      title: '3. اختر أقسام الجلسة',
      description:
        'تقدر تختار قسم واحد، اتنين، تلاتة، أو الكل: الآيات الصعبة، الربط الصعب، التسميع، والحفظ الجديد — والنظام هيوزع الدقائق على اللي اخترته بس.',
    },
    {
      selector: '[data-tour="planner-start"]',
      title: '4. ابدأ رحلتك من هنا',
      description:
        'اضغط «ابدأ الجلسة»! تبدأ الرحلة تلقائياً بـ: الآيات الصعبة (إن وُجدت) ← ثم الربط الصعب ← ثم التسميع ← وأخيراً الحفظ الجديد (بعد مراجعة آخر 20 آية).',
    },
    {
      selector: '[data-tour="quran-tab-hard"]',
      title: '5. قسم الآيات الصعبة والربط',
      description:
        'تتجمع هنا الآيات والأجزاء الصعبة ومواضع الربط التي أخطأت فيها لتثبيتها وتسميعها وحدها.',
    },
    {
      selector: '[data-tour="quran-tab-surahs"]',
      title: '6. قسم السور (كل المصحف 114 سورة)',
      description:
        'تصفّح أي سورة لبدء الحفظ، التسميع، أو اختبار الانتقال للآية التالية.',
    },
    {
      selector: '[data-tour="quran-tab-memorize"]',
      title: '7. حفظ آية مفردة',
      description:
        'لحفظ أي آية منفردة بمراحل الحفظ الثلاث (بالنظر ← غيباً ← كتابة) في أي وقت.',
    },
    {
      selector: '[data-tour="quran-tab-dhikr"]',
      title: '8. قسم الذكر والسبحة',
      description:
        'عدّاد ذكي للأذكار والاستغفار مع إمكانية ضبط سرعة التكرار التلقائي.',
    },
    {
      selector: '[data-tour="quran-review-btn"]',
      title: '9. مراجعة القرآن المستحقة',
      description:
        'يجمع الآيات التي حان موعد مراجعتها اليوم وفق خوارزمية التكرار المتباعد (FSRS).',
    },
  ];

  const memorizeSectionSteps: SpotlightStep[] = [
    {
      selector: '[data-tour="drill-audio"]',
      title: 'الاستماع وترديد الآية',
      description: 'اختر القارئ المفضل واسمع الآية مرة أو شغّل الترديد التلقائي 3× أو 5×.',
    },
    {
      selector: '[data-tour="drill-hard-btn"]',
      title: 'زر صعبة (0/2)',
      description: 'لو الآية صعبة اضغطه مرتين لتُحفظ في قسم الآيات الصعبة للمراجعة المركزة.',
    },
    {
      selector: '[data-tour="drill-reps-stepper"]',
      title: 'التحكم بعدد التكرار',
      description: 'زود أو أنقص عدد مرات القراءة بالنظر وغيباً حسب سهولة الآية عليك.',
    },
    {
      selector: '[data-tour="drill-stages"]',
      title: 'مراحل الحفظ الثلاث',
      description: '1) قراءة بالنظر ← 2) تكرار غيباً ← 3) تثبيت بالكتابة أو ترتيب الكلمات أو تخطي.',
    },
    {
      selector: '[data-tour="drill-counter-circle"]',
      title: 'دائرة العدّاد',
      description: 'اقرأ الآية واضغط داخل الدائرة بعد كل مرة حتى تكتمل المرحلة.',
    },
    {
      selector: '[data-tour="drill-finish-btn"]',
      title: 'حفظ التقدم والعودة',
      description: 'اضغط هنا في أي وقت لحفظ مكانك الحالي والعودة لاحقاً من نفس الآية.',
    },
  ];

  const reciteSectionSteps: SpotlightStep[] = [
    {
      selector: '[data-tour="recite-top-tools"]',
      title: 'أدوات الآية أثناء التسميع',
      description:
        'تقدر تسمع الآية، أو تضغط «غلطت فيها» (مرتين تنقلها للآيات الصعبة)، أو «ربط صعب» لحفظ انتقالها، أو «✂️ جزء صعب» لتحديد جملة واحدة فقط منها.',
    },
    {
      selector: '[data-tour="recite-hint-actions"]',
      title: 'التلميحات وإظهار الآية',
      description:
        'تسمّع جزءاً من الآية في سرك ثم تضغط «إظهار جزء (حتى الوقفة)» للتأكد، وهكذا حتى إتمام الآية والانتقال للتالية. وإذا استُصعبت عليك كلمة يمكنك الضغط على «تلميح (أول حرف)» لإظهار أول حرف، ثم أول 3 حروف، ثم الكلمة كاملة، أو «إظهار الآية كاملة».',
    },
  ];

  const hardSectionSteps: SpotlightStep[] = [
    {
      selector: '[data-tour="hard-tabs"]',
      title: 'الآيات الصعبة والربط الصعب',
      description:
        'بدّل هنا بين الآيات/الأجزاء الصعبة ومواضع الربط الصعب، واضغط اسم أي سورة لطيّها أو فتحها، وابدأ التسميع أو إعادة الحفظ حتى تتقنها 3 مرات.',
    },
  ];

  const openHardSnippetModal = (
    surahName: string,
    ayahNumber: number,
    ayahText: string,
    source: 'memorize' | 'recite'
  ) => {
    setHardSnippetTarget({ surahName, ayahNumber, ayahText, source });
    setSnippetStartWord(null);
    setSnippetEndWord(null);
    setSnippetSavedMsg('');
  };

  const [reciter, setReciter] = useState<QuranReciterId>(() => getSavedReciter());
  const [nextQuizIdx, setNextQuizIdx] = useState(0);
  const [nextQuizMaxIdx, setNextQuizMaxIdx] = useState(0);
  const [nextQuizInput, setNextQuizInput] = useState('');
  const [nextQuizStatus, setNextQuizStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [nextQuizHint, setNextQuizHint] = useState<0 | 1 | 2>(0);
  const [nextQuizScore, setNextQuizScore] = useState(0);
  const [nextQuizTotal, setNextQuizTotal] = useState(0);

  // Surah Memorize state
  const [memStartInput, setMemStartInput] = useState(1);
  const [linkEveryN, setLinkEveryN] = useState(3);
  const [surahMemSessionStartIdx, setSurahMemSessionStartIdx] = useState(0);
  const [surahMemIdx, setSurahMemIdx] = useState(0); // 0-based

  // Multi-Surah Distributed Recitation state
  const plannerRef = useRef<PlannerHandle>(null);
  const [multiQueue, setMultiQueue] = useState<{ surah: QuranSurahDeck; ayahIdx: number }[]>([]);
  const [multiPos, setMultiPos] = useState(0);
  const [surahTransitionInfo, setSurahTransitionInfo] = useState<{
    isInitialStart?: boolean;
    finishedSurah: string;
    finishedCount: number;
    nextSurah: string;
    nextAyahNumber: number;
    nextAyahText: string;
  } | null>(null);
  const [transitionHintWords, setTransitionHintWords] = useState(2);
  const [transitionShowFull, setTransitionShowFull] = useState(false);
  const [recitedSummary, setRecitedSummary] = useState<Record<string, number>>({});
  const [preMemLimit, setPreMemLimit] = useState<number>(1);
  const [phaseNotice, setPhaseNotice] = useState<string>('');

  // Surah Recite state
  const [reciteMode, setReciteMode] = useState<'typing' | 'silent' | 'anchor' | 'cloze'>('typing');
  const [silentRevealed, setSilentRevealed] = useState(false);
  const [revealedWordsCount, setRevealedWordsCount] = useState(0);
  const [ayahMistakeClicks, setAyahMistakeClicks] = useState(0);
  const [reciteQueueIndices, setReciteQueueIndices] = useState<number[]>([]);
  const [recitePos, setRecitePos] = useState(0);
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeEnd, setRangeEnd] = useState(1);
  const [reciteInput, setReciteInput] = useState('');
  const [reciteStatus, setReciteStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [reciteDiff, setReciteDiff] = useState<WordDiffItem[] | null>(null);
  const [completedAyahs, setCompletedAyahs] = useState<{ num: number; text: string }[]>([]);

  // --- TAB 2: SINGLE AYAH 3-STAGE MEMORIZATION ---
  const [singleSurah, setSingleSurah] = useState('');
  const [singleRange, setSingleRange] = useState('');
  const [singleAyah, setSingleAyah] = useState('');
  const [singleTafsir, setSingleTafsir] = useState('');
  const [singleHints, setSingleHints] = useState<string[]>(['']);
  const [singleDrillActive, setSingleDrillActive] = useState(false);
  const [singleDoneMsg, setSingleDoneMsg] = useState('');

  // --- TAB 3: DHIKR COUNTER ---
  const [dhikrs, setDhikrs] = useState<DhikrItem[]>([]);
  const [newDhikrName, setNewDhikrName] = useState('');
  const [selectedDhikr, setSelectedDhikr] = useState<DhikrItem | null>(null);
  const [autoRunning, setAutoRunning] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  const calibStartRef = useRef<number | null>(null);

  type QuranViewSnapshot = {
    subTab: 'surahs' | 'hard' | 'memorize' | 'dhikr';
    surahId: number | null;
    surahActionMode:
      | 'choose'
      | 'memorize-setup'
      | 'memorizing'
      | 'recite-setup'
      | 'reciting'
      | 'recent-mem-review'
      | 'recent-relearn'
      | 'multi-reciting'
      | 'next-ayah-quiz'
      | 'ayah-bridge-drill'
      | 'ayah-link-drill';
  };
  const [viewHistory, setViewHistory] = useState<QuranViewSnapshot[]>([
    { subTab: 'surahs', surahId: null, surahActionMode: 'choose' },
  ]);
  const [viewHistIdx, setViewHistIdx] = useState(0);
  const skipHistoryPushRef = useRef(false);

  useEffect(() => {
    if (skipHistoryPushRef.current) {
      skipHistoryPushRef.current = false;
      return;
    }
    const snap: QuranViewSnapshot = {
      subTab,
      surahId: selectedSurah?.id ?? null,
      surahActionMode,
    };
    setViewHistory((prev) => {
      const sliced = prev.slice(0, viewHistIdx + 1);
      const last = sliced[sliced.length - 1];
      if (
        last &&
        last.subTab === snap.subTab &&
        last.surahId === snap.surahId &&
        last.surahActionMode === snap.surahActionMode
      ) {
        return sliced;
      }
      const next = [...sliced, snap];
      setViewHistIdx(next.length - 1);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, selectedSurah?.id, surahActionMode]);

  const applyViewSnapshot = (snap: QuranViewSnapshot) => {
    skipHistoryPushRef.current = true;
    setSubTab(snap.subTab);
    if (snap.surahId) {
      const found = surahs.find((s) => s.id === snap.surahId) || null;
      setSelectedSurah(found);
    } else {
      setSelectedSurah(null);
    }
    setSurahActionMode(snap.surahActionMode);
  };

  const canGoBackQuran = viewHistIdx > 0;
  const canGoForwardQuran = viewHistIdx < viewHistory.length - 1;
  const goBackQuran = () => {
    if (!canGoBackQuran) return;
    const nextIdx = viewHistIdx - 1;
    setViewHistIdx(nextIdx);
    applyViewSnapshot(viewHistory[nextIdx]);
  };
  const goForwardQuran = () => {
    if (!canGoForwardQuran) return;
    const nextIdx = viewHistIdx + 1;
    setViewHistIdx(nextIdx);
    applyViewSnapshot(viewHistory[nextIdx]);
  };

  const filteredSurahs = useMemo(() => {
    return surahs.filter((s) => {
      if (surahFilter === 'started' && (s.memorizedIndices?.length || 0) === 0) return false;
      if (!surahSearch.trim()) return true;
      const q = surahSearch.trim();
      return s.name.includes(q) || String(s.surahNumber || '') === q;
    });
  }, [surahs, surahFilter, surahSearch]);

  const dueQuranCards = useMemo(
    () => cards.filter((c) => c.mode === 'quran' && isCardDue(c.fsrsCard)),
    [cards]
  );

  const loadQuranExtras = async (shouldSync = true) => {
    const [sListRaw, dList, hListRaw] = await Promise.all([
      db.surahs.toArray(),
      db.dhikrs.orderBy('createdAt').toArray(),
      db.hardAyahs.toArray(),
    ]);
    const sList = sListRaw.sort(
      (a, b) => (a.surahNumber ?? 999) - (b.surahNumber ?? 999)
    );
    // Smart sorting for Hard Ayahs: fewest reviews first, then oldest review/added timestamp
    const hList = hListRaw.sort((a, b) => {
      if (a.reviewCount !== b.reviewCount) return a.reviewCount - b.reviewCount;
      return (a.lastReviewedAt || a.addedAt) - (b.lastReviewedAt || b.addedAt);
    });
    setSurahs(sList);
    setDhikrs(dList);
    setHardAyahs(hList);
    if (selectedSurah?.id) {
      const refreshed = sList.find((s) => s.id === selectedSurah.id);
      if (refreshed) setSelectedSurah(refreshed);
    }
    if (shouldSync) {
      scheduleAutoSync();
    }
  };

  const markAyahAsHard = async (
    surahName: string,
    ayahNumber: number | undefined,
    ayahText: string,
    source: 'memorize' | 'recite'
  ) => {
    const existing = hardAyahs.find(
      (h) => h.surahName === surahName && h.ayahText === ayahText
    );
    if (existing) return;
    await db.hardAyahs.add({
      surahName,
      ayahNumber,
      ayahText,
      source,
      reviewCount: 0,
      addedAt: Date.now(),
    });
    await loadQuranExtras();
  };

  const isAyahMarkedHard = (surahName: string, ayahText: string) =>
    hardAyahs.some((h) => h.surahName === surahName && h.ayahText === ayahText);

  useEffect(() => {
    loadQuranExtras(false);
  }, []);

  useEffect(() => {
    if (!autoRunning || !selectedDhikr || !selectedDhikr.id) return;
    const ms = Math.max(300, selectedDhikr.durationMs || 1200);
    const interval = window.setInterval(() => {
      incrementDhikr(selectedDhikr.id!);
    }, ms);
    return () => window.clearInterval(interval);
  });

  // --- SURAH HANDLERS ---
  const handleAddSurah = async (e: React.FormEvent) => {
    e.preventDefault();
    const ayahs = splitSurahIntoAyahs(newSurahText);
    if (!newSurahName.trim() || ayahs.length === 0) return;
    const id = await db.surahs.add({
      name: newSurahName.trim(),
      ayahs,
      currentIndex: 0,
      targetEndIndex: ayahs.length,
      memorizedIndices: [],
      createdAt: Date.now(),
    });
    const created = await db.surahs.get(id);
    setNewSurahName('');
    setNewSurahText('');
    setShowAddSurahModal(false);
    await loadQuranExtras();
    if (created) {
      setSelectedSurah(created);
      setRangeStart(1);
      setRangeEnd(created.ayahs.length);
      setSurahActionMode('choose');
    }
  };

  const handleCompleteSurahAyah = async (wantsLink = false) => {
    if (!selectedSurah?.id) return;
    const ayahText = selectedSurah.ayahs[surahMemIdx];
    if (!ayahText) return;

    await addRecallCard('quran', selectedSurah.name, {
      mode: 'quran',
      surahName: selectedSurah.name,
      ayahRange: `الآية ${surahMemIdx + 1}`,
      ayahText,
    });

    const prevMem = selectedSurah.memorizedIndices || [];
    const updatedMem = prevMem.includes(surahMemIdx) ? prevMem : [...prevMem, surahMemIdx];
    const nextCheckpoint = Math.min(selectedSurah.ayahs.length, surahMemIdx + 1);
    await db.surahs.update(selectedSurah.id, {
      memorizedIndices: updatedMem,
      currentIndex: nextCheckpoint,
    });
    recordAyahMemorizedDate(selectedSurah.id, selectedSurah.name, surahMemIdx);
    recordDailyActivity('quran', 1);
    setSessionMemCount((c) => c + 1);
    await loadQuranExtras();
    onSaved();

    if (wantsLink && surahMemIdx > 0) {
      const anchorStartIdx = Math.max(0, surahMemSessionStartIdx - 2);
      const steps: { label: string; startIdx: number; endIdx: number }[] = [
        {
          label: `ربط الآية ${surahMemIdx} مع الآية ${surahMemIdx + 1}`,
          startIdx: Math.max(0, surahMemIdx - 1),
          endIdx: surahMemIdx,
        },
      ];
      if (surahMemIdx - anchorStartIdx >= 2) {
        steps.push({
          label: `ربط جميع الآيات (${anchorStartIdx + 1} ← ${surahMemIdx + 1})`,
          startIdx: anchorStartIdx,
          endIdx: surahMemIdx,
        });
      }
      setAyahLinkSteps(steps);
      setAyahLinkStepPos(0);
      setAyahLinkTapCount(0);
      setAyahLinkRevealed(false);
      setAyahLinkHintWords(3);
      setBridgeStage(1);
      setBridgeTapCount(0);
      setSurahActionMode('ayah-bridge-drill');
    } else if (surahMemIdx + 1 < selectedSurah.ayahs.length) {
      setSurahMemIdx((i) => i + 1);
    } else {
      setSurahActionMode('choose');
    }
  };

  const launchSurahRecitation = (indices: number[]) => {
    if (indices.length === 0) return;
    setReciteQueueIndices(indices);
    setRecitePos(0);
    setCompletedAyahs([]);
    setReciteInput('');
    setReciteStatus('idle');
    setHintLevel(0);
    setReciteDiff(null);
    setSilentRevealed(false);
    setRevealedWordsCount(0);
    setAyahMistakeClicks(0);
    setSurahActionMode('reciting');
  };

  const advanceReciteSuccess = async (ayahIdx: number, expected: string) => {
    setReciteStatus('correct');
    setReciteDiff(null);
    setHintLevel(0);
    setCompletedAyahs((prev) => [...prev, { num: ayahIdx + 1, text: expected }]);

    if (selectedSurah?.id) {
      const nextRecite = Math.min(selectedSurah.ayahs.length, ayahIdx + 1);
      await db.surahs.update(selectedSurah.id, {
        reciteIndex: nextRecite,
        lastRecitedAt: Date.now(),
      });
      recordDailyActivity('quran', 1);
      loadQuranExtras();
    }

    setTimeout(() => {
      setSilentRevealed(false);
      setRevealedWordsCount(0);
      setAyahMistakeClicks(0);
      if (recitePos + 1 < reciteQueueIndices.length) {
        setRecitePos((p) => p + 1);
        setReciteInput('');
        setReciteStatus('idle');
      }
    }, 500);
  };

  const handleReciteChange = (value: string) => {
    setReciteInput(value);
    if (reciteStatus === 'wrong') setReciteStatus('idle');
    if (!selectedSurah || !value.trim() || reciteStatus === 'correct') return;
    const ayahIdx = reciteQueueIndices[recitePos];
    const expected = selectedSurah.ayahs[ayahIdx];
    if (!expected) return;
    const diff = compareRecallText(expected, value, true);
    const isAllCorrect =
      diff.items.length > 0 && diff.items.every((item) => item.status === 'match');
    if (isAllCorrect) {
      advanceReciteSuccess(ayahIdx, expected);
    }
  };

  const handleCheckAyahRecite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSurah || !reciteInput.trim()) return;
    const ayahIdx = reciteQueueIndices[recitePos];
    const expected = selectedSurah.ayahs[ayahIdx];
    if (!expected) return;

    const diff = compareRecallText(expected, reciteInput, true);
    const isAllCorrect =
      diff.items.length > 0 && diff.items.every((item) => item.status === 'match');

    if (isAllCorrect) {
      advanceReciteSuccess(ayahIdx, expected);
    } else {
      setReciteStatus('wrong');
      setReciteDiff(diff.items);
    }
  };

  const handleReciteHint = () => {
    if (!selectedSurah) return;
    const ayahIdx = reciteQueueIndices[recitePos];
    const expected = selectedSurah.ayahs[ayahIdx];
    const diff = compareRecallText(expected, reciteInput, true);
    setReciteDiff(diff.items);
    setHintLevel((prev) => (prev === 0 ? 1 : 2));
  };

  // --- DHIKR HANDLERS ---
  const handleAddDhikr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDhikrName.trim()) return;
    const today = new Date().toISOString().slice(0, 10);
    await db.dhikrs.add({
      name: newDhikrName.trim(),
      durationMs: 1300,
      totalCount: 0,
      todayCount: 0,
      lastDate: today,
      createdAt: Date.now(),
    });
    setNewDhikrName('');
    await loadQuranExtras();
  };

  const incrementDhikr = async (id: number) => {
    const item = await db.dhikrs.get(id);
    if (!item) return;
    const today = new Date().toISOString().slice(0, 10);
    const todayCount = item.lastDate === today ? item.todayCount + 1 : 1;
    const updated: DhikrItem = {
      ...item,
      totalCount: item.totalCount + 1,
      todayCount,
      lastDate: today,
    };
    await db.dhikrs.put(updated);
    setSelectedDhikr(updated);
    setDhikrs((prev) => prev.map((d) => (d.id === id ? updated : d)));
  };

  const handleCalibrateClick = async () => {
    if (!selectedDhikr?.id) return;
    if (!calibrating) {
      calibStartRef.current = performance.now();
      setCalibrating(true);
    } else {
      const elapsed = Math.round(performance.now() - (calibStartRef.current || performance.now()));
      const clamped = Math.max(350, Math.min(15000, elapsed));
      await db.dhikrs.update(selectedDhikr.id, { durationMs: clamped });
      const updated = { ...selectedDhikr, durationMs: clamped };
      setSelectedDhikr(updated);
      setDhikrs((prev) => prev.map((d) => (d.id === selectedDhikr.id ? updated : d)));
      setCalibrating(false);
    }
  };

  const whatToDoNow = (() => {
    if (subTab === 'hard') {
      return hardAyahs.length === 0 && hardLinks.length === 0
        ? 'لا توجد آيات صعبة حالياً — انتقل إلى «قسم السور» أو اضغط «التسميع» في المنظم للمتابعة.'
        : 'راجع الآيات أو مواضع الربط الصعب وسمّعها 3 مرات حتى تثبت وتختفي من القائمة.';
    }
    if (subTab === 'dhikr') {
      return 'اختر ذكراً واضغط على العداد للتسبيح، أو فعّل التكرار التلقائي.';
    }
    if (subTab === 'memorize') {
      return 'أدخل اسم السورة ونص الآية لبدء الحفظ الثلاثي لآية واحدة.';
    }
    if (!selectedSurah) {
      return 'اضغط «ابدأ الجلسة» في منظم الوقت لبدء رحلتك بالترتيب، أو اختر سورة من القائمة بالأسفل.';
    }
    if (surahActionMode === 'choose') {
      return `أنت داخل ${selectedSurah.name} — اختر «1. حفظ السورة» لآيات جديدة، أو «2. تسميع السورة» للمراجعة، أو حدد ما تحفظه مسبقاً بالأسفل.`;
    }
    if (surahActionMode === 'memorize-setup') {
      return 'اختر البدء من آخر آية توقفت عندها أو من البداية ثم اضغط «ابدأ».';
    }
    if (surahActionMode === 'recent-mem-review') {
      return 'سمّع هذه الآيات السابقة لتنشيط الربط قبل الحفظ الجديد (أو اضغط «تخطي المراجعة»).';
    }
    if (surahActionMode === 'recent-relearn') {
      return 'أعد تثبيت الآية التي استُصعبت عليك ثم انتقل للحفظ الجديد.';
    }
    if (surahActionMode === 'memorizing') {
      return 'اقرأ الآية بالنظر ثم غيباً، واضغط داخل الدائرة بعد كل مرة حتى تكتمل المراحل وتنتقل للتالية.';
    }
    if (surahActionMode === 'recite-setup') {
      return 'اختر طريقة التسميع ونطاق الآيات ثم اضغط «بدء التسميع».';
    }
    if (surahActionMode === 'reciting' || surahActionMode === 'multi-reciting') {
      if (surahTransitionInfo) {
        return 'اقرأ تلميح البداية ثم اضغط الزر الأخضر لبدء التسميع من السورة والآية المحددة.';
      }
      return 'سمّع الآية في سرك ثم اضغط «إظهار جزء (حتى الوقفة)» أو «إظهار الآية كاملة» للتأكد وقيّم حفظك.';
    }
    if (surahActionMode === 'next-ayah-quiz') {
      return 'اقرأ نهاية الآية الظاهرة ثم اكتب أول 3 كلمات من الآية التالية لتثبيت الانتقال.';
    }
    return 'تدرب على ربط الآيات ببعضها واضغط التالي بعد إتقان الانتقال.';
  })();

  return (
    <div className="space-y-6">
      {/* Header & Quran-only Review CTA */}
      <div className="bg-slate-900/80 border border-emerald-500/30 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
              <span>وضع القرآن الكريم والذكر</span>
              <HelpTip
                title="وضع القرآن والذكر"
                text="اختر «قسم السور» للحفظ والتسميع، أو «الآيات الصعبة» لمراجعة ما أخطأت فيه، أو «قسم الذكر» للسبحة."
              />
            </h2>
            <p className="text-xs text-slate-400">
              أقسام السور (حفظ + تسميع)، الحفظ الثلاثي للآيات، وعدّاد الأذكار
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1">
            <button
              type="button"
              onClick={goBackQuran}
              disabled={!canGoBackQuran}
              className="px-2.5 py-1 rounded-lg text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-30 flex items-center gap-1 transition"
              title="رجوع للخطوة السابقة"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              رجوع
            </button>
            <button
              type="button"
              onClick={goForwardQuran}
              disabled={!canGoForwardQuran}
              className="px-2.5 py-1 rounded-lg text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-30 flex items-center gap-1 transition"
              title="تقدم للخطوة التالية"
            >
              تقدم
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowSetupQuiz(true)}
            className="px-3 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center gap-1.5 transition"
            title="تحديد السور المحفوظة ووقت الجلسة وعدد آيات المراجعة"
          >
            <Sliders className="w-3.5 h-3.5" />
            تخصيص خطتي
          </button>

          <button
            type="button"
            onClick={() => {
              setSubTab('surahs');
              setSelectedSurah(null);
              setShowQuranTour(true);
            }}
            className="px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold transition"
            title="إعادة جولة شرح أزرار القرآن"
          >
            ؟ جولة الأزرار
          </button>

          <button
            data-tour="quran-review-btn"
            onClick={() => onStartReview(dueQuranCards)}
            disabled={dueQuranCards.length === 0}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-bold text-white flex items-center gap-1.5 transition"
          >
            <Play className="w-3.5 h-3.5" />
            مراجعة القرآن المستحقة ({dueQuranCards.length})
          </button>

          <div className="flex gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
            {[
              { id: 'surahs', label: 'قسم السور' },
              { id: 'hard', label: `الآيات الصعبة (${hardAyahs.length})` },
              { id: 'memorize', label: 'حفظ آية مفردة' },
              { id: 'dhikr', label: 'قسم الذكر' },
            ].map((t) => (
              <button
                key={t.id}
                data-tour={`quran-tab-${t.id}`}
                onClick={() => {
                  setSubTab(t.id as typeof subTab);
                  setAutoRunning(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  subTab === t.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* CURRENT STEP GUIDE CARD */}
      <div className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2.5 text-xs sm:text-sm">
        <Lightbulb className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="font-extrabold text-amber-300 shrink-0">ماذا أفعل الآن؟</span>
        <span className="text-slate-200 font-medium leading-relaxed">{whatToDoNow}</span>
      </div>

      {/* SMART QURAN TIME & REVIEW PLANNER */}
      <div data-tour="quran-smart-planner">
      <QuranSmartPlanner
        ref={plannerRef}
        surahs={surahs}
        hardAyahs={hardAyahs}
        hardLinksCount={hardLinks.length}
        onGoHardAyahs={() => setSubTab('hard')}
        onGoHardLinks={() => {
          setSubTab('hard');
          setHardSubView('links');
        }}
        onEndSession={() => {
          setShowSessionSummaryModal(true);
        }}
        onPhaseTimeUp={(ended, next) => {
          if (next === null) {
            setShowSessionSummaryModal(true);
            setPhaseNotice('انتهى وقت الجلسة اليومية — تقبل الله!');
            setTimeout(() => setPhaseNotice(''), 7000);
          } else if (ended === 0) {
            setPhaseNotice('انتهى وقت الآيات الصعبة — انتقلنا الآن إلى التسميع الموزع!');
            setTimeout(() => setPhaseNotice(''), 7000);
          } else if (ended === 1) {
            setPhaseNotice(
              'انتهى وقت التسميع وتم حفظ تقدمك عند آخر آية — انتقلنا لمرحلة الحفظ!'
            );
            setTimeout(() => setPhaseNotice(''), 7000);
          }
        }}
        onGoMultiSurahRecite={(slices: MultiSurahSlice[]) => {
          const queue: { surah: QuranSurahDeck; ayahIdx: number }[] = [];
          for (const sl of slices) {
            for (let i = 0; i < sl.count; i++) {
              if (sl.startIdx + i < sl.surah.ayahs.length) {
                queue.push({ surah: sl.surah, ayahIdx: sl.startIdx + i });
              }
            }
          }
          if (queue.length > 0) {
            setSubTab('surahs');
            setSelectedSurah(queue[0].surah);
            setMultiQueue(queue);
            setMultiPos(0);
            setTransitionHintWords(3);
            setTransitionShowFull(false);
            setSurahTransitionInfo({
              isInitialStart: true,
              finishedSurah: '',
              finishedCount: 0,
              nextSurah: queue[0].surah.name,
              nextAyahNumber: queue[0].ayahIdx + 1,
              nextAyahText: queue[0].surah.ayahs[queue[0].ayahIdx] || '',
            });
            setRecitedSummary({});
            setSilentRevealed(false);
            setRevealedWordsCount(0);
            setAyahMistakeClicks(0);
            setSurahActionMode('multi-reciting');
          }
        }}
        onGoMemorizeSurah={(s) => {
          setSubTab('surahs');
          setSelectedSurah(s);
          const resumeIdx = Math.min(s.ayahs.length - 1, s.currentIndex || 0);
          const last20 = buildLast20AyahsQueue(s, resumeIdx);
          if (last20.length > 0) {
            setPendingMemSurah(s);
            setPendingMemStartIdx(resumeIdx);
            setRecentQueue(last20);
            setRecentPos(0);
            setRecentHintWords(3);
            setRecentRevealed(false);
            setRecentHardQueue([]);
            setRecentRelearnIdx(0);
            setSurahActionMode('recent-mem-review');
            return;
          }
          setSurahMemSessionStartIdx(resumeIdx);
          setSurahMemIdx(resumeIdx);
          setSurahActionMode('memorizing');
        }}
      />
      </div>

      {phaseNotice && (
        <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs sm:text-sm font-bold text-amber-200 text-center">
          ⏰ {phaseNotice}
        </div>
      )}

      {/* TAB 1: SURAHS HUB */}
      {subTab === 'surahs' && (
        <div className="space-y-5">
          {!selectedSurah ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
                  <input
                    type="text"
                    value={surahSearch}
                    onChange={(e) => setSurahSearch(e.target.value)}
                    placeholder="ابحث باسم السورة أو رقمها (مثلاً: البقرة، الكهف، 36)..."
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl pr-10 pl-4 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div data-tour="quran-surah-filters" className="flex items-center gap-2">
                  <button
                    onClick={() => setSurahFilter('all')}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold ${
                      surahFilter === 'all'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 border border-slate-800 text-slate-400'
                    }`}
                  >
                    كل السور ({surahs.length})
                  </button>
                  <button
                    onClick={() => setSurahFilter('started')}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold ${
                      surahFilter === 'started'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 border border-slate-800 text-slate-400'
                    }`}
                  >
                    بدأت حفظها
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredSurahs.map((s, surahCardIdx) => {
                  const memCount = s.isMemorizedFull
                    ? s.ayahs.length
                    : Math.max(s.memorizedIndices?.length || 0, s.currentIndex || 0);
                  const memPct = s.ayahs.length
                    ? Math.min(100, Math.round((memCount / s.ayahs.length) * 100))
                    : 0;
                  const reciteCount = s.reciteIndex || 0;
                  const recitePct = s.ayahs.length
                    ? Math.min(100, Math.round((reciteCount / s.ayahs.length) * 100))
                    : 0;

                  return (
                    <div
                      key={s.id}
                      data-tour={surahCardIdx === 0 ? 'quran-first-surah' : undefined}
                      onClick={() => {
                        setSelectedSurah(s);
                        setRangeStart(1);
                        setRangeEnd(s.ayahs.length);
                        setPreMemLimit(Math.max(1, getMemorizedCapForSurah(s)));
                        setSurahActionMode('choose');
                      }}
                      className="cursor-pointer p-4 rounded-2xl bg-slate-900/80 border border-emerald-500/25 hover:border-emerald-400/60 transition flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          {s.surahNumber && (
                            <span className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center justify-center text-xs font-bold shrink-0">
                              {s.surahNumber}
                            </span>
                          )}
                          <div>
                            <h4 className="font-bold text-base text-emerald-300">{s.name}</h4>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {s.ayahs.length} آية | حفظ: {memCount} | تسميع: {reciteCount}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            if (!s.id) return;
                            await db.surahs.update(s.id, {
                              isMemorizedFull: !s.isMemorizedFull,
                            });
                            loadQuranExtras();
                          }}
                          title="تحديد أني حافظ هذه السورة"
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition shrink-0 ${
                            s.isMemorizedFull
                              ? 'bg-emerald-600 text-white border-emerald-500'
                              : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-emerald-500/50'
                          }`}
                        >
                          {s.isMemorizedFull ? 'محفوظة ✓' : 'حافظها'}
                        </button>
                      </div>

                      {/* Dual Progress Bars: Green = Memorization, Yellow = Recitation */}
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-emerald-400 w-9">حفظ</span>
                          <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div className="h-full bg-emerald-500" style={{ width: `${memPct}%` }} />
                          </div>
                          <span className="text-[10px] text-slate-400 w-7 text-left">{memPct}%</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-amber-400 w-9">تسميع</span>
                          <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div className="h-full bg-amber-400" style={{ width: `${recitePct}%` }} />
                          </div>
                          <span className="text-[10px] text-slate-400 w-7 text-left">{recitePct}%</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Surah Top Breadcrumb */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-2xl px-4 py-3">
                <div>
                  <span className="font-bold text-emerald-300">{selectedSurah.name}</span>
                  <span className="text-xs text-slate-400 mr-2">
                    ({selectedSurah.ayahs.length} آية | محفوظ: {selectedSurah.memorizedIndices?.length || 0})
                  </span>
                </div>
                <div className="flex gap-2">
                  {surahActionMode !== 'choose' && (
                    <button
                      onClick={() => setSurahActionMode('choose')}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200"
                    >
                      خيارات السورة
                    </button>
                  )}
                  <button
                    onClick={() => setSelectedSurah(null)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-400"
                  >
                    كل السور
                  </button>
                </div>
              </div>

              {/* CHOICE 0: Memorize OR Recite + Pre-memorized Ayah Range */}
              {surahActionMode === 'choose' && (
                <div className="space-y-4 max-w-2xl mx-auto">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <button
                      data-tour="choose-memorize"
                      onClick={() => {
                        const nextUnmem = selectedSurah.ayahs.findIndex(
                          (_, i) => !(selectedSurah.memorizedIndices || []).includes(i)
                        );
                        setMemStartInput(nextUnmem >= 0 ? nextUnmem + 1 : 1);
                        setSurahActionMode('memorize-setup');
                      }}
                      className="p-5 rounded-2xl bg-slate-900/80 border border-emerald-500/30 hover:border-emerald-400 text-right space-y-2 transition"
                    >
                      <div className="text-base font-extrabold text-emerald-300">1. حفظ السورة (آية آية)</div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        تحفظ آية آية بالنظام الثلاثي مع التقسيم المرن وربط الآيات.
                      </p>
                    </button>

                    <button
                      data-tour="choose-recite"
                      onClick={() => setSurahActionMode('recite-setup')}
                      className="p-5 rounded-2xl bg-slate-900/80 border border-sky-500/30 hover:border-sky-400 text-right space-y-2 transition"
                    >
                      <div className="text-base font-extrabold text-sky-300">2. تسميع السورة</div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        اختر تسميع السورة كاملة، أو جزء معين، أو الآيات التي حفظتها فقط.
                      </p>
                    </button>

                    <button
                      data-tour="choose-next-quiz"
                      disabled={selectedSurah.ayahs.length < 2}
                      onClick={() => {
                        const cap = getMemorizedCapForSurah(selectedSurah);
                        const usableMax = cap >= 2 ? cap - 2 : selectedSurah.ayahs.length - 2;
                        setNextQuizIdx(0);
                        setNextQuizMaxIdx(Math.max(0, usableMax));
                        setNextQuizInput('');
                        setNextQuizStatus('idle');
                        setNextQuizHint(0);
                        setNextQuizScore(0);
                        setNextQuizTotal(0);
                        setSurahActionMode('next-ayah-quiz');
                      }}
                      className="p-5 rounded-2xl bg-slate-900/80 border border-amber-500/30 hover:border-amber-400 disabled:opacity-40 text-right space-y-2 transition"
                    >
                      <div className="text-base font-extrabold text-amber-300">3. اختبار الآية التالية</div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        يعرض نهاية آية وتكتب أول 3 كلمات من الآية التالية لعلاج نسيان الانتقال.
                      </p>
                    </button>
                  </div>

                  {/* Pre-memorized range setter (e.g. النساء لحد آية 22) */}
                  <div data-tour="choose-prememo" className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-300">
                      <strong>حافظ جزء من السورة مسبقاً؟</strong> حدد آخر آية تحفظها لتظهر في التسميع الذكي:
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">من 1 إلى آية:</span>
                      <input
                        type="number"
                        min={0}
                        max={selectedSurah.ayahs.length}
                        value={preMemLimit}
                        onChange={(e) => setPreMemLimit(Number(e.target.value))}
                        className="w-20 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-center text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!selectedSurah.id) return;
                          const clamped = Math.max(
                            0,
                            Math.min(selectedSurah.ayahs.length, preMemLimit)
                          );
                          const indices = Array.from({ length: clamped }, (_, i) => i);
                          await db.surahs.update(selectedSurah.id, {
                            memorizedIndices: indices,
                            currentIndex: clamped,
                            isMemorizedFull: clamped >= selectedSurah.ayahs.length,
                          });
                          await loadQuranExtras();
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                      >
                        حفظ التحديد ✓
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* MEMORIZE SETUP: Resume / From Start / Custom Ayah + Configurable N-Ayah Test */}
              {surahActionMode === 'memorize-setup' && (
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 max-w-lg mx-auto space-y-4">
                  <h3 className="font-bold text-base text-white">تريد أن تبدأ الحفظ من أين؟</h3>

                  <div data-tour="range-cumulative" className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-300 font-semibold">
                      عمل اختبار تراكمي كل كم آية؟
                    </span>
                    <div className="flex items-center gap-1.5">
                      {[2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setLinkEveryN(n)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                            linkEveryN === n
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {n} آيات
                        </button>
                      ))}
                    </div>
                  </div>

                  {(selectedSurah.currentIndex || 0) > 0 &&
                    (selectedSurah.currentIndex || 0) < selectedSurah.ayahs.length && (
                      <button
                        onClick={() => {
                          const resumeIdx = selectedSurah.currentIndex || 0;
                          const last20 = buildLast20AyahsQueue(selectedSurah, resumeIdx);
                          if (last20.length > 0) {
                            setPendingMemSurah(selectedSurah);
                            setPendingMemStartIdx(resumeIdx);
                            setRecentQueue(last20);
                            setRecentPos(0);
                            setRecentHintWords(3);
                            setRecentRevealed(false);
                            setRecentHardQueue([]);
                            setRecentRelearnIdx(0);
                            setSurahActionMode('recent-mem-review');
                            return;
                          }
                          setSurahMemSessionStartIdx(resumeIdx);
                          setSurahMemIdx(resumeIdx);
                          setSurahActionMode('memorizing');
                        }}
                        className="w-full p-4 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-sm font-bold text-amber-200 flex items-center justify-between"
                      >
                        <span>متابعة الحفظ من آخر نقطة توقفت عندها</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-xs">
                          الآية {(selectedSurah.currentIndex || 0) + 1}
                        </span>
                      </button>
                    )}

                  <div data-tour="range-start-options" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      onClick={() => {
                        setSurahMemSessionStartIdx(0);
                        setSurahMemIdx(0);
                        setSurahActionMode('memorizing');
                      }}
                      className="p-4 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-sm font-bold text-emerald-200"
                    >
                      من البداية (الآية 1)
                    </button>
                    <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                      <label className="block text-xs text-slate-400">من جزء معين (رقم الآية):</label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          min={1}
                          max={selectedSurah.ayahs.length}
                          value={memStartInput}
                          onChange={(e) => setMemStartInput(Number(e.target.value))}
                          className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-center text-white text-sm"
                        />
                        <button
                          onClick={() => {
                            const safe = Math.max(
                              0,
                              Math.min(selectedSurah.ayahs.length - 1, memStartInput - 1)
                            );
                            const last20 = buildLast20AyahsQueue(selectedSurah, safe);
                            if (last20.length > 0) {
                              setPendingMemSurah(selectedSurah);
                              setPendingMemStartIdx(safe);
                              setRecentQueue(last20);
                              setRecentPos(0);
                              setRecentHintWords(3);
                              setRecentRevealed(false);
                              setRecentHardQueue([]);
                              setRecentRelearnIdx(0);
                              setSurahActionMode('recent-mem-review');
                              return;
                            }
                            setSurahMemSessionStartIdx(safe);
                            setSurahMemIdx(safe);
                            setSurahActionMode('memorizing');
                          }}
                          className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                        >
                          ابدأ
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* MEMORIZING AYAH BY AYAH */}
              {surahActionMode === 'memorizing' && (
                <>
                  <AyahThreeStageDrill
                  key={`${selectedSurah.id}-${surahMemIdx}`}
                  surahName={selectedSurah.name}
                  surahNumber={selectedSurah.surahNumber}
                  ayahNumber={surahMemIdx + 1}
                  ayahNumberLabel={`الآية ${surahMemIdx + 1} من ${selectedSurah.ayahs.length}`}
                  ayahText={selectedSurah.ayahs[surahMemIdx] || ''}
                  isHard={isAyahMarkedHard(
                    selectedSurah.name,
                    selectedSurah.ayahs[surahMemIdx] || ''
                  )}
                  canLinkWithPrev={surahMemIdx > 0}
                  onMarkHard={() =>
                    markAyahAsHard(
                      selectedSurah.name,
                      surahMemIdx + 1,
                      selectedSurah.ayahs[surahMemIdx] || '',
                      'memorize'
                    )
                  }
                  onComplete={handleCompleteSurahAyah}
                  onCancel={async () => {
                    if (selectedSurah.id) {
                      await db.surahs.update(selectedSurah.id, { currentIndex: surahMemIdx });
                      await loadQuranExtras();
                    }
                    setSurahActionMode('choose');
                  }}
                />
                {(selectedSurah.ayahs[surahMemIdx] || '').trim().split(/\s+/).length > 5 && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() =>
                        openHardSnippetModal(
                          selectedSurah.name,
                          surahMemIdx + 1,
                          selectedSurah.ayahs[surahMemIdx] || '',
                          'memorize'
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold"
                    >
                      ✂️ تحديد جزء معين من الآية للآيات الصعبة (بدل الآية كلها)
                    </button>
                  </div>
                )}
                </>
              )}

              {/* BRIDGE DRILL: LAST PART OF PREV AYAH + FIRST PART OF NEW AYAH (3x VISIBLE + 3x BLIND) */}
              {surahActionMode === 'ayah-bridge-drill' && surahMemIdx > 0 && (
                (() => {
                  const prevTxt = selectedSurah.ayahs[surahMemIdx - 1] || '';
                  const currTxt = selectedSurah.ayahs[surahMemIdx] || '';
                  const prevW = prevTxt.trim().split(/\s+/).filter(Boolean);
                  const currW = currTxt.trim().split(/\s+/).filter(Boolean);
                  const tailPart = prevW.slice(-5).join(' ');
                  const headCount = getNextWaqfRevealCount(currW, 0);
                  const headPart = currW.slice(0, Math.min(6, headCount)).join(' ');

                  return (
                    <div className="bg-slate-900/85 border border-amber-500/35 rounded-2xl p-5 sm:p-6 max-w-2xl mx-auto space-y-5 text-center">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                        <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 text-xs font-bold border border-amber-500/30">
                          🌉 جسر الربط: نهاية الآية {surahMemIdx} + بداية الآية {surahMemIdx + 1}
                        </span>
                        <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs">
                          <span className="text-slate-400">التكرار:</span>
                          <button
                            type="button"
                            onClick={() => setBridgeTargetReps((n) => Math.max(1, n - 1))}
                            className="px-1.5 bg-slate-800 rounded text-slate-200"
                          >
                            -
                          </button>
                          <span className="font-bold text-amber-300">{bridgeTargetReps}</span>
                          <button
                            type="button"
                            onClick={() => setBridgeTargetReps((n) => Math.min(10, n + 1))}
                            className="px-1.5 bg-slate-800 rounded text-slate-200"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div
                          className={`py-2 rounded-xl border font-bold ${
                            bridgeStage === 1
                              ? 'bg-emerald-600 text-white border-emerald-500'
                              : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          }`}
                        >
                          1. قراءة بالنظر ({bridgeTargetReps}×)
                        </div>
                        <div
                          className={`py-2 rounded-xl border font-bold ${
                            bridgeStage === 2
                              ? 'bg-amber-600 text-white border-amber-500'
                              : 'bg-slate-950 text-slate-500 border-slate-800'
                          }`}
                        >
                          2. تكرار غيباً ({bridgeTargetReps}×)
                        </div>
                      </div>

                      {bridgeStage === 1 ? (
                        <div className="p-5 rounded-xl bg-slate-950/80 border border-emerald-500/25 space-y-2">
                          <div className="text-[11px] text-amber-300">
                            اقرأ الوصلة بين الآيتين متصلة بدون وقوف ({bridgeTargetReps} مرات):
                          </div>
                          <p className="font-quran text-2xl sm:text-3xl leading-loose">
                            <span className="text-amber-200">... {tailPart}</span>{' '}
                            <span className="text-emerald-300">{headPart} ...</span>
                          </p>
                        </div>
                      ) : (
                        <div className="p-5 rounded-xl bg-slate-950/50 border border-dashed border-slate-700 text-slate-400 text-sm">
                          الوصلة مخفية الآن — قلها غيباً متصلة {bridgeTargetReps} مرات
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          const next = bridgeTapCount + 1;
                          if (next >= bridgeTargetReps) {
                            setBridgeTapCount(0);
                            if (bridgeStage === 1) {
                              setBridgeStage(2);
                            } else {
                              setSurahActionMode('ayah-link-drill');
                            }
                          } else {
                            setBridgeTapCount(next);
                          }
                        }}
                        className={`w-36 h-36 mx-auto rounded-full border-4 bg-slate-950 active:scale-95 transition flex flex-col items-center justify-center shadow-xl ${
                          bridgeStage === 1
                            ? 'border-emerald-500/60 hover:border-emerald-400'
                            : 'border-amber-500/60 hover:border-amber-400'
                        }`}
                      >
                        <span className="text-3xl font-extrabold text-white">
                          {bridgeTapCount} / {bridgeTargetReps}
                        </span>
                        <span className="text-[11px] text-emerald-400 mt-1">
                          {bridgeStage === 1 ? 'قرأتها متصلة' : 'قلتها غيباً'}
                        </span>
                      </button>

                      <div className="flex flex-wrap gap-2">
                        {bridgeStage === 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              setBridgeStage(1);
                              setBridgeTapCount(0);
                            }}
                            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                          >
                            رجوع للنظر
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSurahActionMode('ayah-link-drill')}
                          className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-xs text-white"
                        >
                          تخطي إلى الربط الكامل ←
                        </button>
                      </div>
                    </div>
                  );
                })()
              )}

              {/* INTERACTIVE 2-STEP AYAH LINKING (Styled like Hard Links: Anchor -> Continuation) */}
              {surahActionMode === 'ayah-link-drill' && ayahLinkSteps[ayahLinkStepPos] && (
                (() => {
                  const curStep = ayahLinkSteps[ayahLinkStepPos];
                  const isPairStep = curStep.endIdx - curStep.startIdx === 1;
                  const prevAyahText = selectedSurah.ayahs[curStep.startIdx] || '';
                  const prevWords = prevAyahText.trim().split(/\s+/).filter(Boolean);
                  const hidePrevEnd = prevWords.length > 6 ? 4 : Math.max(1, Math.floor(prevWords.length / 2));
                  const prevCueStart = Math.max(0, prevWords.length - hidePrevEnd - 8);
                  const prevLeadCue = prevWords
                    .slice(prevCueStart, Math.max(1, prevWords.length - hidePrevEnd))
                    .join(' ');

                  const targetText = isPairStep
                    ? selectedSurah.ayahs[curStep.endIdx] || ''
                    : selectedSurah.ayahs
                        .slice(curStep.startIdx, curStep.endIdx + 1)
                        .join(' ');
                  const words = targetText.trim().split(/\s+/).filter(Boolean);
                  const shownCount = isPairStep ? Math.max(0, ayahLinkHintWords - 3) : ayahLinkHintWords;
                  const previewWords = words.slice(0, shownCount).join(' ');
                  const nextTailCount = words.length > 5 ? 4 : Math.max(1, Math.floor(words.length / 2));
                  const nextEndCue = words.slice(-nextTailCount).join(' ');

                  const finishLinkStep = () => {
                    stopQuranAudio();
                    setNextWordHintLevel(0);
                    if (ayahLinkStepPos + 1 < ayahLinkSteps.length) {
                      setAyahLinkStepPos((p) => p + 1);
                      setAyahLinkTapCount(0);
                      setAyahLinkRevealed(false);
                      setAyahLinkHintWords(3);
                    } else if (surahMemIdx + 1 < selectedSurah.ayahs.length) {
                      setSurahMemIdx((i) => i + 1);
                      setSurahActionMode('memorizing');
                    } else {
                      setSurahActionMode('choose');
                    }
                  };

                  return (
                    <div className="bg-slate-900/85 border border-indigo-500/35 rounded-2xl p-5 sm:p-6 max-w-2xl mx-auto space-y-4 text-center">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                        <span className="px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-bold border border-indigo-500/35">
                          🔗 الخطوة {ayahLinkStepPos + 1}/{ayahLinkSteps.length}: {curStep.label}
                        </span>
                        <div data-tour="quran-surah-filters" className="flex items-center gap-2">
                          {selectedSurah.surahNumber && (
                            <button
                              type="button"
                              onClick={() =>
                                playQuranAyah({
                                  surahNumber: selectedSurah.surahNumber!,
                                  ayahNumber: isPairStep ? curStep.endIdx + 1 : curStep.startIdx + 1,
                                  reciter,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-bold flex items-center gap-1"
                            >
                              <Volume2 className="w-3.5 h-3.5" /> اسمع
                            </button>
                          )}
                          <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs">
                            <span className="text-slate-400">التكرار:</span>
                            <button
                              type="button"
                              onClick={() => setAyahLinkTargetReps((n) => Math.max(1, n - 1))}
                              className="px-1.5 bg-slate-800 rounded text-slate-200"
                            >
                              -
                            </button>
                            <span className="font-bold text-emerald-300">{ayahLinkTargetReps}</span>
                            <button
                              type="button"
                              onClick={() => setAyahLinkTargetReps((n) => Math.min(10, n + 1))}
                              className="px-1.5 bg-slate-800 rounded text-slate-200"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Anchor Box (Same clear style as Hard Links) */}
                      {isPairStep ? (
                        <div className="p-4 rounded-xl bg-slate-950/75 border border-amber-500/30 space-y-1 text-right">
                          <div className="text-[11px] font-bold text-amber-300">
                            بداية ما قبل الانتقال من الآية ({curStep.startIdx + 1}) — كمّلها واربطها بالآية ({curStep.endIdx + 1}):
                          </div>
                          <p className="font-quran text-2xl text-amber-100 leading-loose text-center">
                            {prevCueStart > 0 ? '... ' : ''}
                            {prevLeadCue} .....
                          </p>
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl bg-slate-950/75 border border-amber-500/30 space-y-1 text-right">
                          <div className="text-[11px] font-bold text-amber-300">
                            بداية الربط الشامل — سمّع الآيات ({curStep.startIdx + 1} ← {curStep.endIdx + 1}) متصلة:
                          </div>
                          <p className="font-quran text-2xl text-amber-100 leading-loose text-center">
                            {prevWords.slice(0, 4).join(' ')} ...
                          </p>
                        </div>
                      )}

                      {/* Target Continuation / Revealed Labeled Ayahs */}
                      {ayahLinkRevealed ? (
                        <div className="space-y-2 text-right">
                          {selectedSurah.ayahs
                            .slice(curStep.startIdx, curStep.endIdx + 1)
                            .map((txt, idx) => (
                              <div
                                key={idx}
                                className="p-3.5 rounded-xl bg-emerald-950/25 border border-emerald-500/30"
                              >
                                <div className="text-[11px] font-bold text-emerald-300 mb-1">
                                  الآية {curStep.startIdx + idx + 1}:
                                </div>
                                <p className="font-quran text-2xl text-emerald-100 leading-loose">
                                  {txt}
                                </p>
                              </div>
                            ))}
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                          {shownCount > 0 || nextWordHintLevel > 0 ? (
                            <p className="font-quran text-2xl text-emerald-100 leading-loose">
                              {previewWords}
                              {nextWordHintLevel > 0 && words[shownCount] && (
                                <span className="text-amber-300 font-bold mr-1">
                                  {' '}
                                  {words[shownCount].slice(0, nextWordHintLevel === 1 ? 1 : 3)}...
                                </span>
                              )}
                              {nextWordHintLevel === 0 && words.length > shownCount ? ' ...' : ''}
                            </p>
                          ) : isPairStep ? (
                            <p className="font-quran text-2xl text-emerald-100 leading-loose text-center">
                              ..... {nextEndCue}
                            </p>
                          ) : (
                            <p className="text-xs text-slate-400 py-2">
                              سمّع الآية ({curStep.endIdx + 1}) متصلة بعد الآية ({curStep.startIdx + 1}) في سرك الآن...
                            </p>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          const next = ayahLinkTapCount + 1;
                          if (next >= ayahLinkTargetReps) {
                            finishLinkStep();
                          } else {
                            setAyahLinkTapCount(next);
                          }
                        }}
                        className="w-36 h-36 mx-auto rounded-full border-4 border-emerald-500/60 bg-slate-950 hover:border-emerald-400 active:scale-95 transition flex flex-col items-center justify-center shadow-xl"
                      >
                        <span className="text-3xl font-extrabold text-white">
                          {ayahLinkTapCount} / {ayahLinkTargetReps}
                        </span>
                        <span className="text-[11px] text-emerald-400 mt-1">ربطتها صح</span>
                      </button>

                      <div className="flex flex-wrap gap-2">
                        {!ayahLinkRevealed && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                if (nextWordHintLevel < 2) {
                                  setNextWordHintLevel((l) => (l + 1) as 0 | 1 | 2);
                                } else {
                                  setNextWordHintLevel(0);
                                  const nextShown = Math.min(words.length, shownCount + 1);
                                  setAyahLinkHintWords(isPairStep ? nextShown + 3 : nextShown);
                                }
                              }}
                              className="px-3 py-2.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-bold"
                            >
                              {nextWordHintLevel === 0
                                ? 'تلميح (أول حرف)'
                                : nextWordHintLevel === 1
                                ? 'تلميح (3 حروف)'
                                : 'إظهار الكلمة'}
                            </button>
                            {shownCount < words.length && (
                              <button
                                type="button"
                                onClick={() => {
                                  setNextWordHintLevel(0);
                                  const rawNext = getNextWaqfRevealCount(words, shownCount);
                                  const nextShown =
                                    shownCount === 0 && rawNext >= words.length && words.length > 3
                                      ? Math.max(2, Math.floor(words.length / 2))
                                      : Math.min(words.length, rawNext);
                                  setAyahLinkHintWords(isPairStep ? nextShown + 3 : nextShown);
                                }}
                                className="px-3 py-2.5 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs font-bold"
                              >
                                إظهار جزء (حتى الوقفة)
                              </button>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setAyahLinkRevealed((v) => !v)}
                          className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
                        >
                          {ayahLinkRevealed ? 'إخفاء الآيات' : 'إظهار الآيات للتأكد'}
                        </button>
                        <button
                          type="button"
                          onClick={finishLinkStep}
                          className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-xs sm:text-sm text-white"
                        >
                          ✓ تم الربط — انتقل للتالي
                        </button>
                      </div>
                    </div>
                  );
                })()
              )}

              {/* RECITE SETUP: Resume / Full / Custom Range / Memorized Only */}
              {surahActionMode === 'recite-setup' && (
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 max-w-xl mx-auto space-y-4">
                  <h3 className="font-bold text-base text-white">اختر نطاق التسميع</h3>

                  {(selectedSurah.reciteIndex || 0) > 0 &&
                    (selectedSurah.reciteIndex || 0) < selectedSurah.ayahs.length && (
                      <button
                        onClick={() => {
                          const start = selectedSurah.reciteIndex || 0;
                          const list: number[] = [];
                          for (let i = start; i < selectedSurah.ayahs.length; i++) list.push(i);
                          launchSurahRecitation(list);
                        }}
                        className="w-full p-4 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-right flex items-center justify-between"
                      >
                        <span className="font-bold text-sm text-amber-200">
                          متابعة التسميع من آخر نقطة توقفت عندها
                        </span>
                        <span className="text-xs text-amber-300 font-bold">
                          الآية {(selectedSurah.reciteIndex || 0) + 1}
                        </span>
                      </button>
                    )}

                  <button
                    onClick={() =>
                      launchSurahRecitation(selectedSurah.ayahs.map((_, i) => i))
                    }
                    className="w-full p-4 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-right flex items-center justify-between"
                  >
                    <span className="font-bold text-sm text-emerald-200">السورة كاملة</span>
                    <span className="text-xs text-slate-300">{selectedSurah.ayahs.length} آية</span>
                  </button>

                  <button
                    disabled={(selectedSurah.memorizedIndices?.length || 0) === 0}
                    onClick={() => {
                      const sorted = [...(selectedSurah.memorizedIndices || [])].sort(
                        (a, b) => a - b
                      );
                      launchSurahRecitation(sorted);
                    }}
                    className="w-full p-4 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 disabled:opacity-40 border border-indigo-500/40 text-right flex items-center justify-between"
                  >
                    <span className="font-bold text-sm text-indigo-200">الآيات التي حفظتها فقط</span>
                    <span className="text-xs text-slate-300">
                      {selectedSurah.memorizedIndices?.length || 0} آية محفوظة
                    </span>
                  </button>

                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                    <div className="font-bold text-sm text-slate-200">جزء معين من السورة</div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-slate-400">من آية:</span>
                      <input
                        type="number"
                        min={1}
                        max={selectedSurah.ayahs.length}
                        value={rangeStart}
                        onChange={(e) => setRangeStart(Number(e.target.value))}
                        className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-center text-white"
                      />
                      <span className="text-slate-400">إلى آية:</span>
                      <input
                        type="number"
                        min={rangeStart}
                        max={selectedSurah.ayahs.length}
                        value={rangeEnd}
                        onChange={(e) => setRangeEnd(Number(e.target.value))}
                        className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-center text-white"
                      />
                      <button
                        onClick={() => {
                          const s = Math.max(1, rangeStart);
                          const e = Math.min(selectedSurah.ayahs.length, Math.max(s, rangeEnd));
                          const list: number[] = [];
                          for (let i = s - 1; i < e; i++) list.push(i);
                          launchSurahRecitation(list);
                        }}
                        className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 font-bold text-white"
                      >
                        ابدأ التسميع
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* RECITING INTERACTIVE (4 MODES + HARD AYAH BUTTON) */}
              {surahActionMode === 'reciting' && (
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 max-w-3xl mx-auto">
                  {/* 4 Recitation Modes Bar + Mark Hard */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'typing', label: 'كتابة كاملة' },
                        { id: 'silent', label: 'في السر + كشف' },
                        { id: 'anchor', label: 'بداية الآية' },
                        { id: 'cloze', label: 'إخفاء متدرج' },
                      ].map((rm) => (
                        <button
                          key={rm.id}
                          type="button"
                          onClick={() => {
                            setReciteMode(rm.id as typeof reciteMode);
                            setSilentRevealed(false);
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                            reciteMode === rm.id
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                          }`}
                        >
                          {rm.label}
                        </button>
                      ))}
                    </div>

                    {!(reciteStatus === 'correct' && recitePos + 1 >= reciteQueueIndices.length) && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const idx = reciteQueueIndices[recitePos];
                            const nextClicks = ayahMistakeClicks + 1;
                            setAyahMistakeClicks(nextClicks);
                            if (nextClicks >= 2) {
                              await markAyahAsHard(
                                selectedSurah.name,
                                idx + 1,
                                selectedSurah.ayahs[idx] || '',
                                'recite'
                              );
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 border transition ${
                            ayahMistakeClicks >= 2 ||
                            isAyahMarkedHard(
                              selectedSurah.name,
                              selectedSurah.ayahs[reciteQueueIndices[recitePos]] || ''
                            )
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              : ayahMistakeClicks === 1
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                              : 'bg-slate-950 hover:bg-rose-500/15 text-slate-300 hover:text-rose-300 border-slate-800'
                          }`}
                        >
                          <AlertCircle className="w-3.5 h-3.5" />
                          {ayahMistakeClicks >= 2 ||
                          isAyahMarkedHard(
                            selectedSurah.name,
                            selectedSurah.ayahs[reciteQueueIndices[recitePos]] || ''
                          )
                            ? 'أضيفت للصعبة ✓'
                            : `غلطت فيها (${ayahMistakeClicks}/2)`}
                        </button>
                        {(selectedSurah.ayahs[reciteQueueIndices[recitePos]] || '')
                          .trim()
                          .split(/\s+/).length > 5 && (
                          <button
                            type="button"
                            onClick={() =>
                              openHardSnippetModal(
                                selectedSurah.name,
                                reciteQueueIndices[recitePos] + 1,
                                selectedSurah.ayahs[reciteQueueIndices[recitePos]] || '',
                                'recite'
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold"
                          >
                            ✂️ جزء صعب
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            if (selectedSurah.id) {
                              const idx = reciteQueueIndices[recitePos];
                              await db.surahs.update(selectedSurah.id, {
                                reciteIndex: idx,
                                lastRecitedAt: Date.now(),
                              });
                              await loadQuranExtras();
                            }
                            setSurahActionMode('choose');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200"
                        >
                          إنهاء وحفظ
                        </button>
                      </div>
                    )}
                  </div>

                  {completedAyahs.length > 0 && (
                    <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/20 max-h-40 overflow-y-auto space-y-1">
                      {completedAyahs.map((item, idx) => (
                        <span key={idx} className="font-quran text-lg text-emerald-400 ml-2">
                          {item.text} ﴿{item.num}﴾
                        </span>
                      ))}
                    </div>
                  )}

                  {reciteStatus === 'correct' && recitePos + 1 >= reciteQueueIndices.length ? (
                    <div className="p-6 text-center space-y-3">
                      <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                      <h4 className="text-lg font-bold text-white">
                        ما شاء الله! أتممت التسميع بنجاح ({reciteQueueIndices.length} آية)
                      </h4>
                      <button
                        onClick={() => setSurahActionMode('recite-setup')}
                        className="px-5 py-2 rounded-xl bg-emerald-600 text-sm font-bold text-white"
                      >
                        تسميع جزء آخر
                      </button>
                    </div>
                  ) : reciteMode === 'typing' ? (
                    <form onSubmit={handleCheckAyahRecite} className="space-y-4">
                      <div className="text-center">
                        <span className="inline-block px-4 py-1.5 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                          ابدأ — اكتب الآية رقم {reciteQueueIndices[recitePos] + 1} ({recitePos + 1} / {reciteQueueIndices.length})
                        </span>
                      </div>

                      <textarea
                        rows={3}
                        autoFocus
                        value={reciteInput}
                        onChange={(e) => handleReciteChange(e.target.value)}
                        placeholder="اكتب الآية هنا (تُقبل تلقائياً فور إتمامها صحيحة)..."
                        className={`w-full font-quran text-2xl bg-slate-950 border-2 rounded-xl px-4 py-3 transition focus:outline-none ${
                          reciteStatus === 'correct'
                            ? 'border-emerald-500 text-emerald-400'
                            : reciteStatus === 'wrong'
                            ? 'border-rose-500 text-rose-400'
                            : 'border-slate-700 text-white focus:border-emerald-500'
                        }`}
                      />

                      {reciteDiff && hintLevel >= 1 && (
                        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-slate-400">
                              {hintLevel === 1
                                ? 'الكلمات الخضراء صحيحة والحمراء فيها خطأ:'
                                : 'تم إظهار الكلمة التالية/الخاطئة فقط — اكتبها بنفسك:'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setHintLevel(0);
                                setReciteDiff(null);
                              }}
                              className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                            >
                              إخفاء التلميح
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-2 font-quran text-xl">
                            {(() => {
                              const firstBadIdx = reciteDiff.findIndex((x) => x.status !== 'match');
                              return reciteDiff.map((item, i) => {
                                if (item.status === 'missing') {
                                  if (hintLevel === 2 && i === firstBadIdx) {
                                    return (
                                      <span
                                        key={i}
                                        className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40"
                                      >
                                        {item.word}
                                      </span>
                                    );
                                  }
                                  return null;
                                }
                                if (item.status === 'match') {
                                  return (
                                    <span
                                      key={i}
                                      className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300"
                                    >
                                      {item.typed || item.word}
                                    </span>
                                  );
                                }
                                return (
                                  <span
                                    key={i}
                                    className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300"
                                  >
                                    {hintLevel === 2 && i === firstBadIdx
                                      ? item.word
                                      : item.typed || '؟؟؟'}
                                  </span>
                                );
                              });
                            })()}
                          </div>
                        </div>
                      )}

                      <div className="flex gap-2.5">
                        <button
                          type="submit"
                          className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-sm text-white transition"
                        >
                          فحص الآية
                        </button>
                        <button
                          type="button"
                          onClick={handleReciteHint}
                          className="px-4 py-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-xs flex items-center gap-1.5"
                        >
                          <Lightbulb className="w-4 h-4" />
                          {hintLevel === 0 ? 'تلميح (تحديد الخطأ)' : 'تلميح تاني (إظهار الكلمة)'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    (() => {
                      const ayahIdx = reciteQueueIndices[recitePos];
                      const ayahText = selectedSurah.ayahs[ayahIdx] || '';
                      const words = ayahText.trim().split(/\s+/);
                      const isChunkPartiallyRevealed =
                        reciteMode === 'silent' && revealedWordsCount > 0 && !silentRevealed;
                      const partialText = words.slice(0, revealedWordsCount).join(' ');
                      const cueText =
                        reciteMode === 'silent'
                          ? isChunkPartiallyRevealed
                            ? `${partialText} ...`
                            : 'سمّع الآية في سرك (كاملة أو جزءاً بجزء) ثم اضغط للتأكد...'
                          : reciteMode === 'anchor'
                          ? `${words.slice(0, Math.max(2, revealedWordsCount)).join(' ')} ...`
                          : maskQuranWords(ayahText, 'half').join(' ');

                      return (
                        <div className="space-y-5 text-center">
                          <span className="inline-block px-4 py-1.5 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                            الآية رقم {ayahIdx + 1} ({recitePos + 1} / {reciteQueueIndices.length})
                          </span>

                        <div className="p-6 rounded-2xl bg-slate-950/75 border border-emerald-500/25">
                          <p
                            className={
                              silentRevealed || isChunkPartiallyRevealed || reciteMode !== 'silent'
                                ? 'font-quran text-2xl sm:text-3xl text-emerald-100 leading-loose'
                                : 'text-sm text-slate-400 py-4'
                            }
                          >
                            {silentRevealed ? (
                              ayahText
                            ) : (
                              <>
                                {cueText}
                                {nextWordHintLevel > 0 && words[revealedWordsCount] && (
                                  <span className="text-amber-300 font-bold mr-1">
                                    {' '}
                                    {words[revealedWordsCount].slice(
                                      0,
                                      nextWordHintLevel === 1 ? 1 : 3
                                    )}
                                    ...
                                  </span>
                                )}
                              </>
                            )}
                          </p>
                        </div>

                        {!silentRevealed ? (
                          <div className="flex flex-wrap gap-2">
                            {(reciteMode === 'silent' || reciteMode === 'anchor') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (nextWordHintLevel < 2) {
                                      setNextWordHintLevel((l) => (l + 1) as 0 | 1 | 2);
                                    } else {
                                      setNextWordHintLevel(0);
                                      const next = revealedWordsCount + 1;
                                      if (next >= words.length) setSilentRevealed(true);
                                      else setRevealedWordsCount(next);
                                    }
                                  }}
                                  className="px-3.5 py-3.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold text-xs"
                                >
                                  {nextWordHintLevel === 0
                                    ? 'تلميح (أول حرف)'
                                    : nextWordHintLevel === 1
                                    ? 'تلميح (3 حروف)'
                                    : 'إظهار الكلمة كاملة'}
                                </button>
                                {words.length > 5 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setNextWordHintLevel(0);
                                      const base =
                                        revealedWordsCount === 0 && reciteMode === 'anchor'
                                          ? 2
                                          : revealedWordsCount;
                                      const nextCount = getNextWaqfRevealCount(words, base);
                                      if (nextCount >= words.length) {
                                        setSilentRevealed(true);
                                      } else {
                                        setRevealedWordsCount(nextCount);
                                      }
                                    }}
                                    className="px-4 py-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-xs"
                                  >
                                    إظهار جزء (حتى الوقفة)
                                  </button>
                                )}
                              </>
                            )}
                              <button
                                type="button"
                                onClick={() => setSilentRevealed(true)}
                                className="flex-1 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-sm text-white flex items-center justify-center gap-2"
                              >
                                <Eye className="w-4 h-4" /> إظهار الآية كاملة
                              </button>
                            </div>
                          ) : (
                            <div className="flex gap-2.5">
                              <button
                                type="button"
                                onClick={() => {
                                  markAyahAsHard(selectedSurah.name, ayahIdx + 1, ayahText, 'recite');
                                  advanceReciteSuccess(ayahIdx, ayahText);
                                }}
                                className="px-4 py-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-bold"
                              >
                                صعبة — أضفها للمراجعة والتالية
                              </button>
                              <button
                                type="button"
                                onClick={() => advanceReciteSuccess(ayahIdx, ayahText)}
                                className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-sm text-white"
                              >
                                صح، انتقل للآية التالية ✓
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()
                  )}
                </div>
              )}

              {/* NEXT-AYAH TRANSITION QUIZ */}
              {surahActionMode === 'next-ayah-quiz' && selectedSurah.ayahs.length >= 2 && (
                (() => {
                  const finished = nextQuizIdx > nextQuizMaxIdx;
                  if (finished) {
                    return (
                      <div className="bg-slate-900/85 border border-amber-500/30 rounded-2xl p-6 sm:p-8 text-center space-y-4 max-w-xl mx-auto">
                        <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                        <h4 className="text-lg font-extrabold text-white">
                          أحسنت! انتهيت من اختبار الآية التالية في {selectedSurah.name}
                        </h4>
                        <p className="text-sm text-emerald-300 font-bold">
                          النتيجة: {nextQuizScore} / {nextQuizTotal}
                        </p>
                        <button
                          type="button"
                          onClick={() => setSurahActionMode('choose')}
                          className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white"
                        >
                          العودة لخيارات السورة
                        </button>
                      </div>
                    );
                  }

                  const curAyah = selectedSurah.ayahs[nextQuizIdx] || '';
                  const nextAyah = selectedSurah.ayahs[nextQuizIdx + 1] || '';
                  const nextCleanWords = nextAyah
                    .trim()
                    .split(/\s+/)
                    .filter((w) => stripTashkeel(w).length > 0);
                  const expectedStart = nextCleanWords.slice(0, 3).join(' ');

                  const checkNextAyahQuiz = (typed: string) => {
                    const typedWords = typed
                      .trim()
                      .split(/\s+/)
                      .filter((w) => stripTashkeel(w).length > 0);
                    const targetCount = Math.min(3, nextCleanWords.length);
                    if (typedWords.length < targetCount) return false;
                    const typedSlice = typedWords.slice(0, targetCount).join(' ');
                    const diff = compareRecallText(expectedStart, typedSlice, true);
                    return (
                      stripTashkeel(expectedStart) === stripTashkeel(typedSlice) ||
                      (diff.items.length > 0 && diff.items.every((x) => x.status === 'match'))
                    );
                  };

                  const goNextQuizItem = (wasCorrect: boolean) => {
                    if (wasCorrect) {
                      setNextQuizScore((s) => s + 1);
                      recordDailyActivity('quran', 1);
                    }
                    setNextQuizTotal((t) => t + 1);
                    setNextQuizIdx((i) => i + 1);
                    setNextQuizInput('');
                    setNextQuizStatus('idle');
                    setNextQuizHint(0);
                    stopQuranAudio();
                  };

                  return (
                    <div className="bg-slate-900/85 border border-amber-500/30 rounded-2xl p-5 sm:p-6 space-y-5 max-w-2xl mx-auto text-center">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                        <span className="px-3 py-1 rounded-lg bg-amber-500/15 text-amber-300 text-xs font-bold border border-amber-500/30">
                          الآية {nextQuizIdx + 1} ← الآية {nextQuizIdx + 2} ({nextQuizIdx + 1} / {nextQuizMaxIdx + 1})
                        </span>
                        <div data-tour="quran-surah-filters" className="flex items-center gap-2">
                          {selectedSurah.surahNumber && (
                            <button
                              type="button"
                              onClick={() =>
                                playQuranAyah({
                                  surahNumber: selectedSurah.surahNumber!,
                                  ayahNumber: nextQuizIdx + 1,
                                  reciter,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1"
                            >
                              <Volume2 className="w-3.5 h-3.5" /> اسمع الآية {nextQuizIdx + 1}
                            </button>
                          )}
                          <span className="text-xs font-bold text-emerald-300">
                            النتيجة: {nextQuizScore}/{nextQuizTotal}
                          </span>
                        </div>
                      </div>

                      <div className="p-5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                        <div className="text-[11px] text-slate-400">الآية الحالية ({nextQuizIdx + 1}):</div>
                        <p className="font-quran text-2xl sm:text-3xl text-emerald-100 leading-loose">
                          {curAyah}
                        </p>
                      </div>

                      <div className="space-y-3">
                        <p className="text-xs font-bold text-amber-300">
                          اكتب أول {Math.min(3, nextCleanWords.length)} كلمات من الآية التالية (رقم {nextQuizIdx + 2}):
                        </p>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!nextQuizInput.trim()) return;
                            if (checkNextAyahQuiz(nextQuizInput)) {
                              setNextQuizStatus('correct');
                              setTimeout(() => goNextQuizItem(true), 450);
                            } else {
                              setNextQuizStatus('wrong');
                            }
                          }}
                          className="space-y-3"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={nextQuizInput}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNextQuizInput(val);
                              setNextQuizStatus('idle');
                              if (val.trim() && checkNextAyahQuiz(val)) {
                                setNextQuizStatus('correct');
                                setTimeout(() => goNextQuizItem(true), 450);
                              }
                            }}
                            placeholder="اكتب بداية الآية التالية..."
                            className={`w-full font-quran text-xl bg-slate-950 border rounded-xl px-4 py-3 text-center text-white focus:outline-none ${
                              nextQuizStatus === 'correct'
                                ? 'border-emerald-500 text-emerald-300'
                                : nextQuizStatus === 'wrong'
                                ? 'border-rose-500 text-rose-300'
                                : 'border-slate-700 focus:border-amber-500'
                            }`}
                          />

                          {nextQuizHint > 0 && (
                            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 font-quran text-xl text-amber-200">
                              {nextQuizHint === 1
                                ? `${nextCleanWords[0]} ...`
                                : expectedStart}
                            </div>
                          )}

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setNextQuizHint((h) => (h === 0 ? 1 : 2))}
                              className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1"
                            >
                              <Lightbulb className="w-4 h-4" />
                              {nextQuizHint === 0 ? 'تلميح (أول كلمة)' : 'إظهار البداية'}
                            </button>
                            <button
                              type="submit"
                              className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white"
                            >
                              تحقق
                            </button>
                            <button
                              type="button"
                              onClick={() => goNextQuizItem(false)}
                              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300"
                            >
                              تخطي ←
                            </button>
                          </div>
                        </form>
                      </div>
                    </div>
                  );
                })()
              )}

              {/* QUICK REVIEW OF YESTERDAY & DAY-BEFORE-YESTERDAY MEMORIZATION (PER-AYAH RATING) */}
              {surahActionMode === 'recent-mem-review' && recentQueue.length > 0 && (
                (() => {
                  const startNewMem = () => {
                    const target = pendingMemSurah || selectedSurah;
                    if (!target) return;
                    setSelectedSurah(target);
                    const resumeIdx = Math.min(
                      target.ayahs.length - 1,
                      pendingMemStartIdx || target.currentIndex || 0
                    );
                    setSurahMemSessionStartIdx(resumeIdx);
                    setSurahMemIdx(resumeIdx);
                    setSurahActionMode('memorizing');
                  };

                  const curItem = recentQueue[recentPos];
                  if (!curItem) {
                    if (recentHardQueue.length > 0) {
                      return (
                        <div className="bg-slate-900/85 border border-rose-500/40 rounded-2xl p-6 text-center space-y-4 max-w-xl mx-auto">
                          <AlertCircle className="w-12 h-12 text-rose-400 mx-auto" />
                          <h4 className="text-lg font-extrabold text-white">
                            لديك {recentHardQueue.length} آية من حفظ أمس كانت صعبة!
                          </h4>
                          <p className="text-xs text-slate-300">
                            سنعيد حفظها الآن لتثبيتها قبل أن نبدأ في الحفظ الجديد.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setRecentRelearnIdx(0);
                              setSurahActionMode('recent-relearn');
                            }}
                            className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-sm"
                          >
                            ابدأ إعادة حفظ الآيات الصعبة ({recentHardQueue.length}) ←
                          </button>
                        </div>
                      );
                    }
                    return (
                      <div className="bg-slate-900/85 border border-emerald-500/40 rounded-2xl p-6 text-center space-y-4 max-w-xl mx-auto">
                        <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                        <h4 className="text-lg font-extrabold text-white">
                          ما شاء الله! ثبتّ حفظ أمس وأول أمس بنجاح
                        </h4>
                        <button
                          type="button"
                          onClick={startNewMem}
                          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm"
                        >
                          ابدأ الحفظ الجديد الآن ←
                        </button>
                      </div>
                    );
                  }

                  const srcSurah = surahs.find((x) => x.id === curItem.surahId);
                  const ayahText = srcSurah?.ayahs[curItem.ayahIdx] || '';
                  const words = ayahText.trim().split(/\s+/).filter(Boolean);
                  const shownText = words.slice(0, recentHintWords).join(' ');
                  const sKey = srcSurah?.id || curItem.surahName;
                  const persistedClicks = getAyahMistakeCount(sKey, curItem.ayahIdx);
                  const alreadyHard = isAyahMarkedHard(curItem.surahName, ayahText);
                  const linkId = `${sKey}:${curItem.ayahIdx}`;
                  const alreadyLinked = hardLinks.some((l) => l.id === linkId);

                  const rateRecentAyah = (rating: 'hard' | 'good' | 'easy') => {
                    if (rating === 'hard') {
                      setRecentHardQueue((prev) => [...prev, curItem]);
                    } else {
                      markRecentAyahsReviewedToday([curItem]);
                    }
                    setRecentPos((p) => p + 1);
                    setRecentHintWords(0);
                    setRecentRevealed(false);
                    setNextWordHintLevel(0);
                  };

                  return (
                    <div className="bg-slate-900/80 border border-emerald-500/30 rounded-2xl p-5 sm:p-6 space-y-5 max-w-2xl mx-auto text-center">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                        <span className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                          مراجعة آخر {recentQueue.length} آية قبل الحفظ: {curItem.surahName} — الآية {curItem.ayahIdx + 1} ({recentPos + 1}/{recentQueue.length})
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowSkipPreMemWarning(true)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold"
                          >
                            تخطي المراجعة ⏭️
                          </button>
                          {srcSurah?.surahNumber && (
                            <>
                              <select
                                value={reciter}
                                onChange={(e) => {
                                  const next = e.target.value as QuranReciterId;
                                  setReciter(next);
                                  setSavedReciter(next);
                                  stopQuranAudio();
                                }}
                                className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs font-bold text-emerald-300"
                              >
                                {QURAN_RECITERS.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.label}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  playQuranAyah({
                                    surahNumber: srcSurah.surahNumber!,
                                    ayahNumber: curItem.ayahIdx + 1,
                                    reciter,
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1"
                              >
                                <Volume2 className="w-3.5 h-3.5" /> استماع
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              const nextClicks = incrementAyahMistakeCount(sKey, curItem.ayahIdx);
                              setAyahMistakeClicks(nextClicks);
                              if (nextClicks >= 2) {
                                await markAyahAsHard(
                                  curItem.surahName,
                                  curItem.ayahIdx + 1,
                                  ayahText,
                                  'recite'
                                );
                                resetAyahMistakeCount(sKey, curItem.ayahIdx);
                              }
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                              persistedClicks >= 2 || alreadyHard
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : persistedClicks === 1
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : 'bg-slate-950 text-slate-300 border-slate-800'
                            }`}
                          >
                            {alreadyHard ? 'في الصعبة ✓' : `غلطت فيها (${persistedClicks}/2)`}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!srcSurah) return;
                              const updated = addHardLink({
                                surahId: srcSurah.id,
                                surahName: srcSurah.name,
                                surahNumber: srcSurah.surahNumber,
                                prevAyahIdx: curItem.ayahIdx > 0 ? curItem.ayahIdx - 1 : undefined,
                                prevAyahText:
                                  curItem.ayahIdx > 0
                                    ? srcSurah.ayahs[curItem.ayahIdx - 1]
                                    : undefined,
                                currAyahIdx: curItem.ayahIdx,
                                currAyahText: ayahText,
                                nextAyahIdx:
                                  curItem.ayahIdx + 1 < srcSurah.ayahs.length
                                    ? curItem.ayahIdx + 1
                                    : undefined,
                                nextAyahText:
                                  curItem.ayahIdx + 1 < srcSurah.ayahs.length
                                    ? srcSurah.ayahs[curItem.ayahIdx + 1]
                                    : undefined,
                              });
                              setHardLinks(updated);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                              alreadyLinked
                                ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                                : 'bg-slate-950 hover:bg-indigo-500/15 text-slate-300 border-slate-800'
                            }`}
                          >
                            {alreadyLinked ? 'في الربط ✓' : 'ربط صعب'}
                          </button>
                          <button
                            type="button"
                            onClick={startNewMem}
                            className="text-[11px] text-slate-400 hover:text-slate-200 underline"
                          >
                            تخطي
                          </button>
                        </div>
                      </div>

                      <div className="p-6 rounded-2xl bg-slate-950/75 border border-emerald-500/25">
                        <p className="font-quran text-2xl sm:text-3xl text-emerald-100 leading-loose">
                          {recentRevealed ? (
                            ayahText
                          ) : recentHintWords === 0 && nextWordHintLevel === 0 ? (
                            <span className="text-base font-sans text-slate-400">
                              سمّع الآية من حفظك (ربطاً بالآية السابقة) ثم اضغط «إظهار جزء» أو «إظهار الآية كاملة» للتأكد...
                            </span>
                          ) : (
                            <>
                              {shownText}
                              {nextWordHintLevel > 0 && words[recentHintWords] && (
                                <span className="text-amber-300 font-bold mr-1">
                                  {' '}
                                  {words[recentHintWords].slice(
                                    0,
                                    nextWordHintLevel === 1 ? 1 : 3
                                  )}
                                  ...
                                </span>
                              )}
                              {nextWordHintLevel === 0 && words.length > recentHintWords ? ' ...' : ''}
                            </>
                          )}
                        </p>
                      </div>

                      {!recentRevealed && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (nextWordHintLevel < 2) {
                                setNextWordHintLevel((l) => (l + 1) as 0 | 1 | 2);
                              } else {
                                setNextWordHintLevel(0);
                                const next = recentHintWords + 1;
                                if (next >= words.length) setRecentRevealed(true);
                                else setRecentHintWords(next);
                              }
                            }}
                            className="px-3.5 py-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold"
                          >
                            {nextWordHintLevel === 0
                              ? 'تلميح (أول حرف)'
                              : nextWordHintLevel === 1
                              ? 'تلميح (3 حروف)'
                              : 'إظهار الكلمة كاملة'}
                          </button>
                          {words.length > 5 && (
                            <button
                              type="button"
                              onClick={() => {
                                setNextWordHintLevel(0);
                                const next = getNextWaqfRevealCount(words, recentHintWords);
                                if (next >= words.length) setRecentRevealed(true);
                                else setRecentHintWords(next);
                              }}
                              className="px-4 py-3 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs font-bold"
                            >
                              إظهار جزء (حتى الوقفة)
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setRecentRevealed(true)}
                            className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-sm text-white"
                          >
                            إظهار الآية كاملة
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={() => rateRecentAyah('hard')}
                          className="py-3 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 text-rose-200 border border-rose-500/40 font-extrabold text-xs"
                        >
                          صعب (أعد حفظها)
                        </button>
                        <button
                          type="button"
                          onClick={() => rateRecentAyah('good')}
                          className="py-3 rounded-xl bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-500/40 font-extrabold text-xs"
                        >
                          جيد ← التالية
                        </button>
                        <button
                          type="button"
                          onClick={() => rateRecentAyah('easy')}
                          className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs"
                        >
                          سهل ← التالية
                        </button>
                      </div>
                    </div>
                  );
                })()
              )}

              {/* RE-MEMORIZE HARD RECENT AYAHS BEFORE NEW MEMORIZATION */}
              {surahActionMode === 'recent-relearn' && recentHardQueue[recentRelearnIdx] && (
                (() => {
                  const item = recentHardQueue[recentRelearnIdx];
                  const src = surahs.find((x) => x.id === item.surahId);
                  const txt = src?.ayahs[item.ayahIdx] || '';
                  return (
                    <AyahThreeStageDrill
                      key={`relearn-${item.surahId}-${item.ayahIdx}`}
                      surahName={`${item.surahName} (إعادة تثبيت)`}
                      surahNumber={src?.surahNumber}
                      ayahNumber={item.ayahIdx + 1}
                      ayahNumberLabel={`الآية ${item.ayahIdx + 1} (${recentRelearnIdx + 1}/${recentHardQueue.length})`}
                      ayahText={txt}
                      onComplete={async () => {
                        markRecentAyahsReviewedToday([item]);
                        setSessionMemCount((c) => c + 1);
                        if (recentRelearnIdx + 1 < recentHardQueue.length) {
                          setRecentRelearnIdx((i) => i + 1);
                        } else {
                          const target = pendingMemSurah || selectedSurah;
                          if (target) {
                            setSelectedSurah(target);
                            const resumeIdx = Math.min(
                              target.ayahs.length - 1,
                              pendingMemStartIdx || target.currentIndex || 0
                            );
                            setSurahMemSessionStartIdx(resumeIdx);
                            setSurahMemIdx(resumeIdx);
                            setSurahActionMode('memorizing');
                          } else {
                            setSurahActionMode('choose');
                          }
                        }
                      }}
                      onCancel={() => setSurahActionMode('choose')}
                    />
                  );
                })()
              )}

              {/* MULTI-SURAH DISTRIBUTED RECITATION SESSION */}
              {surahActionMode === 'multi-reciting' && multiQueue.length > 0 && (
                (() => {
                  if (surahTransitionInfo) {
                    const nextWords = surahTransitionInfo.nextAyahText.trim().split(/\s+/).filter(Boolean);
                    const shownHint = transitionShowFull
                      ? surahTransitionInfo.nextAyahText
                      : nextWords.slice(0, transitionHintWords).join(' ') +
                        (nextWords.length > transitionHintWords ? ' ...' : '');
                    return (
                      <div className="bg-slate-900/85 border border-amber-500/40 rounded-2xl p-6 sm:p-8 text-center space-y-4 max-w-xl mx-auto">
                        <CheckCircle2 className="w-12 h-12 text-amber-400 mx-auto" />
                        <h4 className="text-lg font-extrabold text-white">
                          {surahTransitionInfo.isInitialStart
                            ? 'جاهز لبدء التسميع!'
                            : `أحسنت! خلّصت حصة ${surahTransitionInfo.finishedSurah} (${surahTransitionInfo.finishedCount} آيات)`}
                        </h4>
                        <div className="space-y-2">
                          <p className="text-sm text-slate-200">
                            {surahTransitionInfo.isInitialStart ? 'ستبدأ التسميع في: ' : 'السورة التالية في جولتك: '}
                            <strong className="text-emerald-300">{surahTransitionInfo.nextSurah}</strong>
                          </p>
                          <p className="text-xs font-bold text-amber-300">
                            ستبدأ التسميع من الآية رقم {surahTransitionInfo.nextAyahNumber}
                          </p>
                        </div>

                        <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                          <div className="text-[11px] text-slate-400">
                            تلميح أول {transitionHintWords} كلمات للانطلاق (ثم أكمل بعدها):
                          </div>
                          <p className="font-quran text-2xl text-emerald-200 leading-loose">
                            {shownHint}
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {!transitionShowFull && transitionHintWords < nextWords.length && (
                              <button
                                type="button"
                                onClick={() =>
                                  setTransitionHintWords((w) => Math.min(nextWords.length, w + 1))
                                }
                                className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold"
                              >
                                + زيادة كلمة
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setTransitionShowFull((v) => !v)}
                              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
                            >
                              {transitionShowFull ? 'إخفاء (العودة للتلميح)' : 'إظهار الآية كاملة'}
                            </button>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSurahTransitionInfo(null)}
                          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-sm text-white"
                        >
                          انتقل الآن إلى {surahTransitionInfo.nextSurah} (آية {surahTransitionInfo.nextAyahNumber}) ←
                        </button>
                      </div>
                    );
                  }

                  const cur = multiQueue[multiPos];
                  if (!cur) {
                    const remSecs = plannerRef.current?.getRemainingSeconds() || 0;
                    const activePh = plannerRef.current?.getActivePhase();
                    const summaryEntries = Object.entries(recitedSummary);

                    return (
                      <div className="bg-slate-900/80 border border-emerald-500/30 rounded-2xl p-6 sm:p-8 text-center space-y-5 max-w-xl mx-auto">
                        <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                        <h4 className="text-lg font-bold text-white">
                          ما شاء الله! أتممت جولة التسميع الموزعة
                        </h4>

                        {summaryEntries.length > 0 && (
                          <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2 text-right">
                            <div className="text-xs font-bold text-emerald-300">ملخص ما سمعته في هذه الجولة:</div>
                            <div className="flex flex-wrap gap-2">
                              {summaryEntries.map(([name, cnt]) => (
                                <span
                                  key={name}
                                  className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-200 text-xs font-bold border border-emerald-500/30"
                                >
                                  {name}: {cnt} آية
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {activePh === 1 && remSecs > 30 ? (
                          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-3">
                            <p className="text-xs font-bold text-amber-200">
                              ما زال متبقي {Math.ceil(remSecs / 60)} دقيقة من وقت التسميع! ماذا تفضل؟
                            </p>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const moreSlices =
                                    plannerRef.current?.continueReciteWithRemainingTime() || [];
                                  const q: { surah: QuranSurahDeck; ayahIdx: number }[] = [];
                                  for (const sl of moreSlices) {
                                    for (let i = 0; i < sl.count; i++) {
                                      if (sl.startIdx + i < sl.surah.ayahs.length) {
                                        q.push({ surah: sl.surah, ayahIdx: sl.startIdx + i });
                                      }
                                    }
                                  }
                                  if (q.length > 0) {
                                    setMultiQueue(q);
                                    setMultiPos(0);
                                    setSilentRevealed(false);
                                    setRevealedWordsCount(0);
                                    setAyahMistakeClicks(0);
                                  } else {
                                    setPhaseNotice(
                                      'أتممت كل السور المقررة لليوم! سننقلك الآن للحفظ أو مراجعة الصعبة.'
                                    );
                                    plannerRef.current?.redirectRemainingTimeToMemorizeOrHard(
                                      'memorize'
                                    );
                                  }
                                }}
                                className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                              >
                                1. استمر في التسميع بالوقت المتبقي
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  plannerRef.current?.redirectRemainingTimeToMemorizeOrHard('memorize')
                                }
                                className="flex-1 py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                              >
                                2. أضف الوقت للحفظ / الصعبة
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            onClick={() => setSurahActionMode('choose')}
                            className="px-5 py-2 rounded-xl bg-emerald-600 text-sm font-bold text-white"
                          >
                            العودة
                          </button>
                        )}
                      </div>
                    );
                  }
                  const ayahText = cur.surah.ayahs[cur.ayahIdx] || '';
                  const words = ayahText.trim().split(/\s+/);
                  const partialText = words.slice(0, revealedWordsCount).join(' ');

                  const handleMultiAdvance = async () => {
                    if (cur.surah.id) {
                      await db.surahs.update(cur.surah.id, {
                        reciteIndex: Math.min(cur.surah.ayahs.length, cur.ayahIdx + 1),
                        lastRecitedAt: Date.now(),
                      });
                      recordDailyActivity('quran', 1);
                    }
                    const nextRecited = {
                      ...recitedSummary,
                      [cur.surah.name]: (recitedSummary[cur.surah.name] || 0) + 1,
                    };
                    setRecitedSummary(nextRecited);

                    const nextItem = multiQueue[multiPos + 1];
                    if (cur.surah.id && (!nextItem || nextItem.surah.name !== cur.surah.name)) {
                      markSurahRecitedToday(cur.surah.id);
                    }
                    if (nextItem && nextItem.surah.name !== cur.surah.name) {
                      setTransitionHintWords(2);
                      setTransitionShowFull(false);
                      setSurahTransitionInfo({
                        finishedSurah: cur.surah.name,
                        finishedCount: nextRecited[cur.surah.name],
                        nextSurah: nextItem.surah.name,
                        nextAyahNumber: nextItem.ayahIdx + 1,
                        nextAyahText: nextItem.surah.ayahs[nextItem.ayahIdx] || '',
                      });
                      setSelectedSurah(nextItem.surah);
                    }

                    setSilentRevealed(false);
                    setRevealedWordsCount(0);
                    setNextWordHintLevel(0);
                    setAyahMistakeClicks(0);
                    setSessionReciteCount((c) => c + 1);
                    setMultiPos((p) => p + 1);
                    loadQuranExtras();
                  };

                  return (
                    <div className="bg-slate-900/80 border border-emerald-500/30 rounded-2xl p-5 sm:p-6 space-y-5 max-w-2xl mx-auto text-center">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                        <span className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                          {cur.surah.name} — الآية {cur.ayahIdx + 1}
                        </span>
                        <div data-tour="recite-top-tools" className="flex flex-wrap items-center gap-2">
                          {cur.surah.surahNumber && (
                            <>
                              <select
                                value={reciter}
                                onChange={(e) => {
                                  const next = e.target.value as QuranReciterId;
                                  setReciter(next);
                                  setSavedReciter(next);
                                  stopQuranAudio();
                                }}
                                aria-label="اختر القارئ"
                                className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs font-bold text-emerald-300"
                              >
                                {QURAN_RECITERS.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.label}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  playQuranAyah({
                                    surahNumber: cur.surah.surahNumber!,
                                    ayahNumber: cur.ayahIdx + 1,
                                    reciter,
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1"
                              >
                                <Volume2 className="w-3.5 h-3.5" /> استماع
                              </button>
                            </>
                          )}
                          {(() => {
                            const sKey = cur.surah.id || cur.surah.name;
                            const persistedClicks = getAyahMistakeCount(sKey, cur.ayahIdx);
                            const alreadyHard = isAyahMarkedHard(cur.surah.name, ayahText);
                            const linkId = `${sKey}:${cur.ayahIdx}`;
                            const alreadyLinked = hardLinks.some((l) => l.id === linkId);
                            return (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const nextClicks = incrementAyahMistakeCount(sKey, cur.ayahIdx);
                                    setAyahMistakeClicks(nextClicks);
                                    if (nextClicks >= 2) {
                                      await markAyahAsHard(
                                        cur.surah.name,
                                        cur.ayahIdx + 1,
                                        ayahText,
                                        'recite'
                                      );
                                      resetAyahMistakeCount(sKey, cur.ayahIdx);
                                      setSessionHardCount((c) => c + 1);
                                    }
                                  }}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 border transition ${
                                    persistedClicks >= 2 || alreadyHard
                                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                      : persistedClicks === 1
                                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                      : 'bg-slate-950 hover:bg-rose-500/15 text-slate-300 border-slate-800'
                                  }`}
                                >
                                  <AlertCircle className="w-3.5 h-3.5" />
                                  {persistedClicks >= 2 || alreadyHard
                                    ? 'في الصعبة ✓'
                                    : `غلطت فيها (${persistedClicks}/2)`}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const updated = addHardLink({
                                      surahId: cur.surah.id,
                                      surahName: cur.surah.name,
                                      surahNumber: cur.surah.surahNumber,
                                      prevAyahIdx: cur.ayahIdx > 0 ? cur.ayahIdx - 1 : undefined,
                                      prevAyahText:
                                        cur.ayahIdx > 0
                                          ? cur.surah.ayahs[cur.ayahIdx - 1]
                                          : undefined,
                                      currAyahIdx: cur.ayahIdx,
                                      currAyahText: ayahText,
                                      nextAyahIdx:
                                        cur.ayahIdx + 1 < cur.surah.ayahs.length
                                          ? cur.ayahIdx + 1
                                          : undefined,
                                      nextAyahText:
                                        cur.ayahIdx + 1 < cur.surah.ayahs.length
                                          ? cur.surah.ayahs[cur.ayahIdx + 1]
                                          : undefined,
                                    });
                                    setHardLinks(updated);
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                                    alreadyLinked
                                      ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                                      : 'bg-slate-950 hover:bg-indigo-500/15 text-slate-300 border-slate-800'
                                  }`}
                                >
                                  {alreadyLinked ? 'في الربط ✓' : 'ربط صعب'}
                                </button>
                                {ayahText.trim().split(/\s+/).length > 5 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openHardSnippetModal(
                                        cur.surah.name,
                                        cur.ayahIdx + 1,
                                        ayahText,
                                        'recite'
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold"
                                  >
                                    ✂️ جزء صعب
                                  </button>
                                )}
                              </>
                            );
                          })()}
                          <span className="text-xs text-slate-400">
                            {multiPos + 1} / {multiQueue.length}
                          </span>
                        </div>
                      </div>

                      <div className="p-6 rounded-2xl bg-slate-950/75 border border-emerald-500/25">
                        <p
                          className={
                            silentRevealed || revealedWordsCount > 0 || nextWordHintLevel > 0
                              ? 'font-quran text-2xl sm:text-3xl text-emerald-100 leading-loose'
                              : 'text-sm text-slate-400 py-4'
                          }
                        >
                          {silentRevealed ? (
                            ayahText
                          ) : revealedWordsCount > 0 || nextWordHintLevel > 0 ? (
                            <>
                              {partialText}
                              {nextWordHintLevel > 0 && words[revealedWordsCount] && (
                                <span className="text-amber-300 font-bold mr-1">
                                  {' '}
                                  {words[revealedWordsCount].slice(
                                    0,
                                    nextWordHintLevel === 1 ? 1 : 3
                                  )}
                                  ...
                                </span>
                              )}
                              {nextWordHintLevel === 0 ? ' ...' : ''}
                            </>
                          ) : (
                            'سمّع هذه الآية في سرك الآن ثم اضغط لإظهارها والتأكد...'
                          )}
                        </p>
                      </div>

                      {!silentRevealed ? (
                        <div data-tour="recite-hint-actions" className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (nextWordHintLevel < 2) {
                                setNextWordHintLevel((l) => (l + 1) as 0 | 1 | 2);
                              } else {
                                setNextWordHintLevel(0);
                                const next = revealedWordsCount + 1;
                                if (next >= words.length) setSilentRevealed(true);
                                else setRevealedWordsCount(next);
                              }
                            }}
                            className="px-3.5 py-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold"
                          >
                            {nextWordHintLevel === 0
                              ? 'تلميح (أول حرف)'
                              : nextWordHintLevel === 1
                              ? 'تلميح (3 حروف)'
                              : 'إظهار الكلمة كاملة'}
                          </button>
                          {words.length > 5 && (
                            <button
                              type="button"
                              onClick={() => {
                                setNextWordHintLevel(0);
                                const next = getNextWaqfRevealCount(words, revealedWordsCount);
                                if (next >= words.length) setSilentRevealed(true);
                                else setRevealedWordsCount(next);
                              }}
                              className="px-4 py-3 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs font-bold"
                            >
                              إظهار جزء (حتى الوقفة)
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSilentRevealed(true)}
                            className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-sm text-white"
                          >
                            إظهار الآية كاملة
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await markAyahAsHard(cur.surah.name, cur.ayahIdx + 1, ayahText, 'recite');
                              await handleMultiAdvance();
                            }}
                            className="px-4 py-3 rounded-xl bg-rose-500/15 text-rose-300 border border-rose-500/30 text-xs font-bold"
                          >
                            صعبة — أضفها والتالية
                          </button>
                          <button
                            type="button"
                            onClick={handleMultiAdvance}
                            className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-sm text-white"
                          >
                            صح، الآية التالية ✓
                          </button>
                        </div>
                      )}

                      {/* Tafsir Chat Placeholder (Coming Soon) */}
                      <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-3 text-right">
                        <div className="text-xs text-slate-400">
                          <strong className="text-amber-300">📖 تفسير الآية والشات الذكي:</strong>{' '}
                          تفسير الآية والسؤال عن معانيها
                        </div>
                        <span className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] font-bold">
                          متاح قريباً
                        </span>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB: HARD AYAHS & HARD LINKS REVIEW SECTION */}
      {subTab === 'hard' && (
        <div className="space-y-4">
          {!hardDrillItem && (
            <div data-tour="hard-tabs" className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/75 border border-slate-800 rounded-2xl p-2">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setHardSubView('ayahs')}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                    hardSubView === 'ayahs'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  الآيات الصعبة ({hardAyahs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHardSubView('links')}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                    hardSubView === 'links'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  🔗 الربط الصعب ({hardLinks.length})
                </button>
              </div>
              <span className="text-[11px] text-slate-400 px-2">
                {hardSubView === 'links'
                  ? 'مراجعة الانتقال بين الآية والتي قبلها والتي بعدها'
                  : 'سمّعها 3 مرات بنجاح لإتقانها'}
              </span>
            </div>
          )}

          {hardSubView === 'links' && !hardDrillItem ? (
            hardLinks.length === 0 ? (
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                <h3 className="font-bold text-white">لا توجد آيات في قسم الربط الصعب</h3>
                <p className="text-xs text-slate-400">
                  أثناء التسميع، اضغط على زر «ربط صعب» بجانب «غلطت فيها» ليُحفظ انتقال الآية مع ما قبلها وما بعدها هنا.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {hardLinks.map((lk) => {
                  const isRev = !!linkRevealMap[lk.id];
                  const prevWords = (lk.prevAyahText || '').trim().split(/\s+/).filter(Boolean);
                  const prevTail = prevWords.slice(-6).join(' ');
                  return (
                    <div
                      key={lk.id}
                      className="rounded-2xl bg-slate-900/75 border border-indigo-500/30 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                        <div data-tour="quran-surah-filters" className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 text-indigo-300 text-xs font-bold">
                            {lk.surahName} — ربط الآية {lk.currAyahIdx + 1}
                          </span>
                          <span className="text-xs text-emerald-300 font-bold">
                            إتقان: {lk.successCount}/3
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {lk.surahNumber && (
                            <button
                              type="button"
                              onClick={() =>
                                playQuranAyah({
                                  surahNumber: lk.surahNumber!,
                                  ayahNumber: lk.currAyahIdx + 1,
                                  reciter,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-bold flex items-center gap-1"
                            >
                              <Volume2 className="w-3.5 h-3.5" /> اسمع
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setLinkRevealMap((p) => ({ ...p, [lk.id]: !p[lk.id] }))
                            }
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                          >
                            {isRev ? 'إخفاء الآيات' : 'إظهار للتأكد'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setHardLinks(incrementHardLinkSuccess(lk.id))}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                          >
                            ربطتها صح ✓
                          </button>
                          <button
                            type="button"
                            onClick={() => setHardLinks(removeHardLink(lk.id))}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-300 text-xs font-bold"
                          >
                            إزالة
                          </button>
                        </div>
                      </div>

                      {prevTail && (
                        <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                          <div className="text-[11px] text-amber-300">
                            نهاية الآية السابقة ({(lk.prevAyahIdx ?? 0) + 1}) — كمّل بعدها:
                          </div>
                          <p className="font-quran text-xl text-amber-100 leading-loose">
                            ... {prevTail}
                          </p>
                        </div>
                      )}

                      {isRev && (
                        <div className="space-y-2">
                          <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/30">
                            <div className="text-[11px] text-emerald-300 mb-1">
                              الآية الحالية ({lk.currAyahIdx + 1}):
                            </div>
                            <p className="font-quran text-2xl text-emerald-100 leading-loose">
                              {lk.currAyahText}
                            </p>
                          </div>
                          {lk.nextAyahText && (
                            <div className="p-3 rounded-xl bg-sky-950/25 border border-sky-500/30">
                              <div className="text-[11px] text-sky-300 mb-1">
                                بداية الآية التالية ({(lk.nextAyahIdx ?? 0) + 1}):
                              </div>
                              <p className="font-quran text-xl text-sky-100 leading-loose">
                                {lk.nextAyahText}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : hardReciteItem ? (
            (() => {
              const words = hardReciteItem.ayahText.trim().split(/\s+/).filter(Boolean);
              const surahNumForItem = surahs.find(
                (s) => s.name === hardReciteItem.surahName
              )?.surahNumber;
              return (
                <div className="bg-slate-900/80 border border-sky-500/30 rounded-2xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="px-3 py-1 rounded-lg bg-rose-500/15 text-rose-300 text-xs font-bold border border-rose-500/30">
                        {hardReciteItem.surahName}
                        {hardReciteItem.ayahNumber ? ` — الآية ${hardReciteItem.ayahNumber}` : ''}
                      </span>
                      <span className="text-xs font-bold text-slate-400">
                        إتقان: {hardReciteItem.reviewCount}/3
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {surahNumForItem && hardReciteItem.ayahNumber && (
                        <button
                          type="button"
                          onClick={() =>
                            playQuranAyah({
                              surahNumber: surahNumForItem,
                              ayahNumber: hardReciteItem.ayahNumber!,
                              reciter,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1"
                        >
                          <Volume2 className="w-3.5 h-3.5" /> اسمع
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setHardReciteItem(null)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                      >
                        رجوع
                      </button>
                    </div>
                  </div>

                  <div className="p-6 rounded-2xl bg-slate-950/75 border border-emerald-500/25">
                    <p className="font-quran text-2xl sm:text-3xl text-emerald-100 leading-loose text-right">
                      {hardReciteRevealed ? (
                        hardReciteItem.ayahText
                      ) : (
                        <>
                          {words.slice(0, hardReciteWordsCount).join(' ')}
                          {hardReciteWordHintLvl > 0 && words[hardReciteWordsCount] && (
                            <span className="text-amber-300 font-bold mr-1">
                              {' '}
                              {words[hardReciteWordsCount].slice(
                                0,
                                hardReciteWordHintLvl === 1 ? 1 : 3
                              )}
                              ...
                            </span>
                          )}
                          {hardReciteWordHintLvl === 0 && words.length > hardReciteWordsCount
                            ? ' ...'
                            : ''}
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!hardReciteRevealed && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            if (hardReciteWordHintLvl < 2) {
                              setHardReciteWordHintLvl((l) => (l + 1) as 0 | 1 | 2);
                            } else {
                              setHardReciteWordHintLvl(0);
                              const nextCount = hardReciteWordsCount + 1;
                              if (nextCount >= words.length) setHardReciteRevealed(true);
                              else setHardReciteWordsCount(nextCount);
                            }
                          }}
                          className="px-4 py-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold text-xs"
                        >
                          {hardReciteWordHintLvl === 0
                            ? 'تلميح (أول حرف)'
                            : hardReciteWordHintLvl === 1
                            ? 'تلميح (3 حروف)'
                            : 'إظهار الكلمة'}
                        </button>
                        {words.length > 5 && (
                          <button
                            type="button"
                            onClick={() => {
                              setHardReciteWordHintLvl(0);
                              const nextCount = getNextWaqfRevealCount(words, hardReciteWordsCount);
                              if (nextCount >= words.length) setHardReciteRevealed(true);
                              else setHardReciteWordsCount(nextCount);
                            }}
                            className="px-4 py-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-xs"
                          >
                            إظهار جزء (حتى الوقفة)
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setHardReciteRevealed((v) => !v)}
                      className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-xs sm:text-sm text-white flex items-center justify-center gap-2"
                    >
                      <Eye className="w-4 h-4" />
                      {hardReciteRevealed ? 'إخفاء الآية' : 'إظهار الآية كاملة'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      if (hardReciteItem.id) {
                        await db.hardAyahs.update(hardReciteItem.id, {
                          reviewCount: hardReciteItem.reviewCount + 1,
                          lastReviewedAt: Date.now(),
                        });
                        setSessionHardCount((c) => c + 1);
                        await loadQuranExtras();
                      }
                      setHardReciteItem(null);
                    }}
                    className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-extrabold text-white"
                  >
                    ✓ سمّعتها صح — حفظ التقدم والرجوع
                  </button>
                </div>
              );
            })()
          ) : hardDrillItem ? (
            <AyahThreeStageDrill
              key={hardDrillItem.id}
              surahName={hardDrillItem.surahName}
              surahNumber={
                surahs.find((s) => s.name === hardDrillItem.surahName)?.surahNumber
              }
              ayahNumber={hardDrillItem.ayahNumber}
              ayahNumberLabel={
                hardDrillItem.ayahNumber ? `الآية ${hardDrillItem.ayahNumber}` : undefined
              }
              ayahText={hardDrillItem.ayahText}
              isHard
              onComplete={async () => {
                if (hardDrillItem.id) {
                  await db.hardAyahs.update(hardDrillItem.id, {
                    reviewCount: hardDrillItem.reviewCount + 1,
                    lastReviewedAt: Date.now(),
                  });
                }
                setHardDrillItem(null);
                await loadQuranExtras();
              }}
              onCancel={() => setHardDrillItem(null)}
            />
          ) : hardAyahs.length === 0 ? (
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <h3 className="font-bold text-white">لا توجد آيات صعبة حالياً</h3>
              <p className="text-xs text-slate-400">
                أثناء الحفظ أو التسميع، اضغط على زر «آية صعبة» لإضافة أي آية ضعيفة هنا ومراجعتها حتى تثبت.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {(() => {
                // Group Hard Ayahs by Surah, sorted by Mushaf surahNumber, and within each Surah by ayahNumber!
                const surahOrderMap = new Map(surahs.map((s) => [s.name, s.surahNumber ?? 999]));
                const groupsMap = new Map<string, HardAyahItem[]>();
                for (const h of hardAyahs) {
                  const arr = groupsMap.get(h.surahName) || [];
                  arr.push(h);
                  groupsMap.set(h.surahName, arr);
                }
                const sortedGroups = Array.from(groupsMap.entries()).sort(
                  (a, b) => (surahOrderMap.get(a[0]) ?? 999) - (surahOrderMap.get(b[0]) ?? 999)
                );

                return sortedGroups.map(([surahName, items]) => {
                  const sortedItems = [...items].sort(
                    (a, b) => (a.ayahNumber ?? 0) - (b.ayahNumber ?? 0)
                  );
                  const sNum = surahOrderMap.get(surahName);
                  const isCollapsed = Boolean(collapsedHardSurahs[surahName]);
                  return (
                    <div
                      key={surahName}
                      className="rounded-2xl bg-slate-900/60 border border-rose-500/25 p-4 space-y-3"
                    >
                      <button
                        type="button"
                        onClick={() => toggleHardSurahCollapse(surahName)}
                        className={`w-full flex items-center justify-between text-right transition ${
                          !isCollapsed ? 'border-b border-slate-800 pb-2.5' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {sNum && sNum < 999 && (
                            <span className="w-7 h-7 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30 flex items-center justify-center text-xs font-bold">
                              {sNum}
                            </span>
                          )}
                          <h3 className="font-bold text-base text-rose-200">{surahName}</h3>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-400">{sortedItems.length} آية</span>
                          <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-[11px] font-bold text-slate-300">
                            {isCollapsed ? '◀ فتح' : '▼ إغلاق'}
                          </span>
                        </div>
                      </button>

                      {!isCollapsed && (
                      <div className="space-y-2.5">
                        {sortedItems.map((item) => {
                          return (
                            <div
                              key={item.id}
                              className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-300 text-xs font-bold border border-rose-500/30">
                                    {item.ayahNumber ? `الآية ${item.ayahNumber}` : 'آية'}
                                  </span>
                                  <span
                                    className={`text-xs font-bold ${
                                      item.reviewCount >= 3 ? 'text-emerald-300' : 'text-slate-400'
                                    }`}
                                  >
                                    إتقان: {item.reviewCount}/3
                                    {item.reviewCount >= 3 ? ' (ممتاز! يمكنك إزالتها)' : ''}
                                  </span>
                                </div>

                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setHardReciteItem(item);
                                      setHardReciteRevealed(false);
                                      setHardReciteWordsCount(1);
                                      setHardReciteWordHintLvl(0);
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white"
                                  >
                                    تسميع
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setHardDrillItem(item)}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                                  >
                                    أعد حفظها
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (item.id) {
                                        await db.hardAyahs.delete(item.id);
                                        await loadQuranExtras();
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-bold"
                                  >
                                    إزالة ✓
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      )}
                    </div>
                  );
                });
              })()}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SINGLE AYAH 3-STAGE MEMORIZATION */}
      {subTab === 'memorize' && (
        <div>
          {!singleDrillActive ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!singleSurah.trim() || !singleAyah.trim()) return;
                setSingleDrillActive(true);
              }}
              className="bg-slate-900/75 border border-slate-800 rounded-2xl p-6 max-w-2xl mx-auto space-y-4"
            >
              <h3 className="text-base font-bold text-white">
                حفظ آية مفردة بالنظام الثلاثي (بالنظر + غيباً + كتابة)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={singleSurah}
                  onChange={(e) => setSingleSurah(e.target.value)}
                  placeholder="اسم السورة *"
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                />
                <input
                  type="text"
                  value={singleRange}
                  onChange={(e) => setSingleRange(e.target.value)}
                  placeholder="رقم الآية (اختياري)"
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
                />
              </div>
              <textarea
                rows={3}
                required
                value={singleAyah}
                onChange={(e) => setSingleAyah(e.target.value)}
                placeholder="اكتب الآية المراد حفظها..."
                className="w-full font-quran text-xl bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white"
              />
              <input
                type="text"
                value={singleTafsir}
                onChange={(e) => setSingleTafsir(e.target.value)}
                placeholder="التفسير (اختياري)"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
              />
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-amber-300 flex items-center gap-1">
                    <Lightbulb className="w-3.5 h-3.5" /> تلميحات متدرجة (اختياري)
                  </span>
                  <button
                    type="button"
                    onClick={() => setSingleHints((p) => [...p, ''])}
                    className="text-xs text-amber-300 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> إضافة تلميح
                  </button>
                </div>
                {singleHints.map((h, i) => (
                  <input
                    key={i}
                    type="text"
                    value={h}
                    onChange={(e) =>
                      setSingleHints((p) => p.map((v, idx) => (idx === i ? e.target.value : v)))
                    }
                    placeholder={`تلميح ${i + 1}...`}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white"
                  />
                ))}
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-sm text-white"
              >
                بدء نظام الحفظ الثلاثي
              </button>
              {singleDoneMsg && (
                <p className="text-xs text-emerald-400 text-center font-semibold flex items-center justify-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> {singleDoneMsg}
                </p>
              )}
            </form>
          ) : (
            <AyahThreeStageDrill
              surahName={singleSurah}
              ayahNumberLabel={singleRange || undefined}
              ayahText={singleAyah}
              onComplete={async () => {
                const cleanHints = singleHints.map((h) => h.trim()).filter(Boolean);
                await addRecallCard('quran', singleSurah.trim(), {
                  mode: 'quran',
                  surahName: singleSurah.trim(),
                  ayahRange: singleRange.trim() || '-',
                  ayahText: singleAyah.trim(),
                  tafsirHint: singleTafsir.trim() || undefined,
                  hints: cleanHints.length ? cleanHints : undefined,
                });
                onSaved();
                setSingleDrillActive(false);
                setSingleSurah('');
                setSingleRange('');
                setSingleAyah('');
                setSingleTafsir('');
                setSingleHints(['']);
                setSingleDoneMsg('ما شاء الله! تم حفظ الآية وإضافتها لجدول مراجعة القرآن.');
                setTimeout(() => setSingleDoneMsg(''), 3000);
              }}
              onCancel={() => setSingleDrillActive(false)}
            />
          )}
        </div>
      )}

      {/* TAB 3: DHIKR SMART COUNTER */}
      {subTab === 'dhikr' && (
        <div className="space-y-6">
          {!selectedDhikr ? (
            <div className="space-y-4">
              <form onSubmit={handleAddDhikr} className="flex gap-2 max-w-lg mx-auto">
                <input
                  type="text"
                  value={newDhikrName}
                  onChange={(e) => setNewDhikrName(e.target.value)}
                  placeholder="أضف ذكراً جديداً (مثلاً: سبحان الله وبحمده)..."
                  className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" /> إضافة
                </button>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {dhikrs.map((d) => (
                  <div
                    key={d.id}
                    onClick={() => {
                      setSelectedDhikr(d);
                      setAutoRunning(false);
                      setCalibrating(false);
                    }}
                    className="cursor-pointer p-5 rounded-2xl bg-slate-900/80 border border-emerald-500/25 hover:border-emerald-400/60 transition flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-quran text-2xl font-bold text-emerald-200">{d.name}</h3>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (d.id) {
                            await db.dhikrs.delete(d.id);
                            loadQuranExtras();
                          }
                        }}
                        className="p-1.5 rounded-lg bg-slate-800/80 text-slate-400 hover:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800">
                      <span>اليوم: <strong className="text-white">{d.todayCount}</strong></span>
                      <span>الإجمالي: <strong className="text-emerald-300">{d.totalCount}</strong></span>
                      <span>السرعة: {(d.durationMs / 1000).toFixed(2)}ث</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-md mx-auto bg-slate-900/85 border border-emerald-500/30 rounded-3xl p-6 text-center space-y-6">
              <div className="flex items-center justify-between">
                <button
                  onClick={() => {
                    setSelectedDhikr(null);
                    setAutoRunning(false);
                  }}
                  className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300"
                >
                  كل الأذكار
                </button>
                <span className="text-xs text-slate-400">
                  الإجمالي: <strong className="text-emerald-300">{selectedDhikr.totalCount}</strong>
                </span>
              </div>

              <h3 className="font-quran text-3xl font-bold text-emerald-200">
                {selectedDhikr.name}
              </h3>

              <button
                type="button"
                onClick={() => selectedDhikr.id && incrementDhikr(selectedDhikr.id)}
                className={`w-52 h-52 mx-auto rounded-full border-4 flex flex-col items-center justify-center transition active:scale-95 select-none shadow-2xl ${
                  autoRunning
                    ? 'border-emerald-400 bg-emerald-950/40 shadow-emerald-500/20'
                    : 'border-emerald-500/50 bg-slate-950 hover:border-emerald-400'
                }`}
              >
                <span className="text-5xl font-extrabold text-white">
                  {selectedDhikr.todayCount}
                </span>
                <span className="text-xs text-emerald-400 mt-2">اضغط داخل الدائرة للعد</span>
              </button>

              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAutoRunning((r) => !r)}
                  className={`w-full py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition ${
                    autoRunning
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  {autoRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {autoRunning
                    ? `إيقاف العد التلقائي (${(selectedDhikr.durationMs / 1000).toFixed(2)}ث)`
                    : `Start — تشغيل العد التلقائي (${(selectedDhikr.durationMs / 1000).toFixed(2)}ث)`}
                </button>

                <button
                  type="button"
                  onClick={handleCalibrateClick}
                  className={`w-full py-3 px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition ${
                    calibrating
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200 animate-pulse'
                      : 'bg-slate-950 border-slate-700 hover:border-emerald-500/50 text-slate-300'
                  }`}
                >
                  <Timer className="w-4 h-4 text-amber-400" />
                  {calibrating
                    ? 'جاري الحساب... قل الذكر ثم اضغط هنا عند الانتهاء'
                    : `احسب مدة الذكر بالميلي ثانية (الحالية: ${selectedDhikr.durationMs}ms)`}
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    if (!selectedDhikr.id) return;
                    await db.dhikrs.update(selectedDhikr.id, { todayCount: 0 });
                    setSelectedDhikr({ ...selectedDhikr, todayCount: 0 });
                    loadQuranExtras();
                  }}
                  className="text-xs text-slate-500 hover:text-slate-300 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> تصفير عداد اليوم
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ADD SURAH MODAL */}
      {showAddSurahModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddSurah}
            className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">إضافة سورة جديدة</h3>
              <button
                type="button"
                onClick={() => setShowAddSurahModal(false)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">اسم السورة *</label>
              <input
                type="text"
                required
                value={newSurahName}
                onChange={(e) => setNewSurahName(e.target.value)}
                placeholder="مثلاً: سورة البقرة"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                السورة كاملة (الصق النص هنا وسيتم تقسيمها آية آية تلقائياً) *
              </label>
              <textarea
                rows={7}
                required
                value={newSurahText}
                onChange={(e) => setNewSurahText(e.target.value)}
                placeholder="الصق السورة بالتشكيل هنا..."
                className="w-full font-quran text-lg bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-sm text-white"
            >
              حفظ السورة
            </button>
          </form>
        </div>
      )}

      {/* END-OF-SESSION SUMMARY & EXTEND TIME MODAL */}
      {showSessionSummaryModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-emerald-500/40 rounded-2xl p-6 space-y-5 shadow-2xl text-center">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <div className="space-y-1">
              <h3 className="text-lg font-extrabold text-white">انتهى وقت الجلسة — تقبل الله!</h3>
              <p className="text-xs text-slate-400">ملخص إنجازك في هذه الجلسة:</p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30">
                <div className="text-xl font-extrabold text-emerald-300">{sessionMemCount}</div>
                <div className="text-[11px] text-slate-400">آية حفظتها</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-sky-500/30">
                <div className="text-xl font-extrabold text-sky-300">{sessionReciteCount}</div>
                <div className="text-[11px] text-slate-400">آية سمّعتها</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-rose-500/30">
                <div className="text-xl font-extrabold text-rose-300">{sessionHardCount}</div>
                <div className="text-[11px] text-slate-400">آية صعبة</div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
              <div className="text-xs font-bold text-amber-300">
                عايز تزوّد وقت إضافي؟ اختر المدة والقسم:
              </div>
              <div className="flex justify-center gap-1.5">
                {[10, 15, 20, 30].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setExtraMinutes(m)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      extraMinutes === m
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    +{m} د
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowSessionSummaryModal(false);
                    plannerRef.current?.startExtraTime('distributed', extraMinutes);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                >
                  توزيع على الكل
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSessionSummaryModal(false);
                    plannerRef.current?.startExtraTime('memorize', extraMinutes);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                >
                  للحفظ فقط
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSessionSummaryModal(false);
                    plannerRef.current?.startExtraTime('recite', extraMinutes);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white"
                >
                  للتسميع فقط
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSessionSummaryModal(false);
                    plannerRef.current?.startExtraTime('hard', extraMinutes);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-xs font-bold text-white"
                >
                  للآيات الصعبة فقط
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowSessionSummaryModal(false)}
              className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-bold text-slate-200"
            >
              خلاص خلصت اليوم ✓
            </button>
          </div>
        </div>
      )}

      {/* Hard Ayah Snippet Selector Modal */}
      {hardSnippetTarget && (() => {
        const snippetWords = hardSnippetTarget.ayahText.trim().split(/\s+/).filter(Boolean);
        const selStart =
          snippetStartWord === null
            ? null
            : snippetEndWord === null
            ? snippetStartWord
            : Math.min(snippetStartWord, snippetEndWord);
        const selEnd =
          snippetStartWord === null
            ? null
            : snippetEndWord === null
            ? snippetStartWord
            : Math.max(snippetStartWord, snippetEndWord);
        const selectedPhrase =
          selStart !== null && selEnd !== null
            ? snippetWords.slice(selStart, selEnd + 1).join(' ')
            : '';

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-xl bg-slate-900 border border-rose-500/40 rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    ✂️ تحديد الجزء الصعب من الآية
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {hardSnippetTarget.surahName} — الآية {hardSnippetTarget.ayahNumber}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHardSnippetTarget(null)}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                اضغط على <strong>أول كلمة</strong> في الجملة التي تتلخبط فيها، ثم اضغط على{' '}
                <strong>آخر كلمة</strong> (أو كلمة واحدة فقط) ليُحفظ هذا الجزء وحده في الآيات الصعبة.
              </p>

              <div className="flex flex-wrap gap-2 p-4 rounded-2xl bg-slate-950/75 border border-slate-800 leading-loose">
                {snippetWords.map((w, idx) => {
                  const inRange =
                    selStart !== null && selEnd !== null && idx >= selStart && idx <= selEnd;
                  return (
                    <button
                      key={`${idx}-${w}`}
                      type="button"
                      onClick={() => {
                        setSnippetSavedMsg('');
                        if (snippetStartWord === null || snippetEndWord !== null) {
                          setSnippetStartWord(idx);
                          setSnippetEndWord(null);
                        } else {
                          setSnippetEndWord(idx);
                        }
                      }}
                      className={`font-quran text-xl px-2.5 py-1 rounded-xl border transition ${
                        inRange
                          ? 'bg-rose-600 text-white border-rose-400 shadow'
                          : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-800'
                      }`}
                    >
                      {w}
                    </button>
                  );
                })}
              </div>

              {selectedPhrase && (
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-1">
                  <div className="text-[11px] font-bold text-rose-300">
                    الجزء المحدد ({(selEnd ?? 0) - (selStart ?? 0) + 1} كلمة):
                  </div>
                  <p className="font-quran text-2xl text-white leading-loose text-center">
                    {selStart && selStart > 0 ? '... ' : ''}
                    {selectedPhrase}
                    {selEnd !== null && selEnd < snippetWords.length - 1 ? ' ...' : ''}
                  </p>
                </div>
              )}

              {snippetSavedMsg && (
                <div className="text-xs font-bold text-emerald-300 text-center">
                  {snippetSavedMsg}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!selectedPhrase}
                  onClick={async () => {
                    if (!selectedPhrase) return;
                    await markAyahAsHard(
                      hardSnippetTarget.surahName,
                      hardSnippetTarget.ayahNumber,
                      selectedPhrase,
                      hardSnippetTarget.source
                    );
                    setSessionHardCount((c) => c + 1);
                    setSnippetSavedMsg('✓ تمت إضافة الجزء المحدد إلى الآيات الصعبة!');
                    window.setTimeout(() => setHardSnippetTarget(null), 650);
                  }}
                  className="flex-1 py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-sm font-extrabold text-white"
                >
                  ✓ إضافة هذا الجزء للآيات الصعبة
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSnippetStartWord(null);
                    setSnippetEndWord(null);
                  }}
                  className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300"
                >
                  إعادة التحديد
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      <QuranSpotlightTour
        isOpen={showQuranTour && subTab === 'surahs'}
        steps={quranTourSteps}
        onClose={handleCloseQuranTour}
      />

      <QuranSpotlightTour
        isOpen={sectionTourKind !== null}
        steps={
          sectionTourKind === 'memorize'
            ? memorizeSectionSteps
            : sectionTourKind === 'recite'
            ? reciteSectionSteps
            : hardSectionSteps
        }
        onClose={handleCloseSectionTour}
      />

      {showSkipPreMemWarning && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-amber-500/40 rounded-3xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-amber-500/15 text-amber-300 border border-amber-500/30">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white">تحذير قبل التخطي</h3>
                <p className="text-xs text-amber-300 font-semibold">
                  مراجعة آخر 20 آية تثبّت الحفظ وتمنع النسيان
                </p>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              تخطي تسميع آخر 20 آية قبل الحفظ الجديد قد يُضعف ربط الآيات الجديدة بما قبلها. هل
              تريد المتابعة للحفظ الجديد مباشرة بدون مراجعة؟
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSkipPreMemWarning(false)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white"
              >
                إلغاء — أكمل المراجعة
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSkipPreMemWarning(false);
                  const target = pendingMemSurah || selectedSurah;
                  if (target) {
                    setSelectedSurah(target);
                    const resumeIdx = Math.min(
                      target.ayahs.length - 1,
                      pendingMemStartIdx || target.currentIndex || 0
                    );
                    setSurahMemSessionStartIdx(resumeIdx);
                    setSurahMemIdx(resumeIdx);
                    setSurahActionMode('memorizing');
                  }
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 text-rose-200 border border-rose-500/40 text-xs font-extrabold"
              >
                تأكيد التخطي وبدء الحفظ
              </button>
            </div>
          </div>
        </div>
      )}
      <QuranSetupQuizModal
        isOpen={showSetupQuiz}
        surahs={surahs}
        onClose={() => setShowSetupQuiz(false)}
        onSaved={() => loadQuranExtras(true)}
      />
    </div>
  );
}
