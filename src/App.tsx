import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Brain,
  Flame,
  Home,
  Languages,
  Library,
  Play,
  Plus,
  Settings,
  Sparkles,
} from 'lucide-react';
import { AddCardModal } from './components/AddCardModal';
import { CardLibraryView } from './components/CardLibraryView';
import { EnglishHub } from './components/english/EnglishHub';
import { ModeIcon } from './components/ModeBadge';
import { OnboardingHelpButton, OnboardingModal } from './components/OnboardingModal';
import { QuranHub } from './components/quran/QuranHub';
import { ReviewSession, type PreferredEnglishMode } from './components/ReviewSession';
import { SettingsView } from './components/SettingsView';
import { StatsView } from './components/StatsView';
import { db, getSettings, seedStarterDataIfEmpty } from './db/database';
import { getReviewedTodayCount, isRecallCardDue } from './engine/fsrsEngine';
import { getStreakAndWeeklyStats } from './utils/streakTracker';
import {
  DEFAULT_SETTINGS,
  MODE_CONFIG,
  type AppSettings,
  type RecallCard,
  type ReviewHistoryLog,
  type StudyMode,
} from './types/recall';

type ActiveTab =
  | 'dashboard'
  | 'english-hub'
  | 'quran-hub'
  | 'review'
  | 'library'
  | 'stats'
  | 'settings';

export function App() {
  const [tab, setTab] = useState<ActiveTab>('dashboard');
  const [cards, setCards] = useState<RecallCard[]>([]);
  const [logs, setLogs] = useState<ReviewHistoryLog[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  const [reviewQueue, setReviewQueue] = useState<RecallCard[]>([]);
  const [preferredEnglishMode, setPreferredEnglishMode] =
    useState<PreferredEnglishMode>('auto');
  const [showAddModal, setShowAddModal] = useState(false);
  const [addInitialMode, setAddInitialMode] = useState<StudyMode>('english');
  const [showOnboarding, setShowOnboarding] = useState(() => {
    try {
      return localStorage.getItem('tasheel_onboarding_seen_v1') !== '1';
    } catch {
      return false;
    }
  });

  const handleCloseOnboarding = () => {
    setShowOnboarding(false);
    try {
      localStorage.setItem('tasheel_onboarding_seen_v1', '1');
    } catch {
      // Ignore storage errors
    }
  };

  const loadAllData = useCallback(async () => {
    await seedStarterDataIfEmpty();
    const [allCards, allLogs, loadedSettings] = await Promise.all([
      db.cards.orderBy('createdAt').reverse().toArray(),
      db.logs.toArray(),
      getSettings(),
    ]);
    setCards(allCards);
    setLogs(allLogs);
    setSettings(loadedSettings);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  const now = new Date();
  const dueCards = useMemo(() => cards.filter((c) => isRecallCardDue(c, now)), [cards]);
  const reviewedToday = useMemo(() => getReviewedTodayCount(logs, now), [logs]);
  const streakStats = useMemo(() => getStreakAndWeeklyStats(), [cards, logs]);

  const startModeReview = (mode: StudyMode) => {
    const target = dueCards
      .filter((c) => c.mode === mode)
      .sort((a, b) => new Date(a.fsrsCard.due).getTime() - new Date(b.fsrsCard.due).getTime())
      .slice(0, settings.dailyReviewLimit || 50);
    setPreferredEnglishMode('auto');
    setReviewQueue(target);
    setTab('review');
  };

  const startCustomReview = (
    customCards: RecallCard[],
    modePref: PreferredEnglishMode = 'auto'
  ) => {
    setPreferredEnglishMode(modePref);
    setReviewQueue(customCards);
    setTab('review');
  };

  const openAddForMode = (mode: StudyMode) => {
    setAddInitialMode(mode);
    setShowAddModal(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-300 text-sm">
        جاري تهيئة محرك الذاكرة الذكي...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-24 md:pb-10 touch-manipulation">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-slate-950/85 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <button
            onClick={() => setTab('dashboard')}
            className="flex items-center gap-2.5 text-right"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Brain className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-extrabold text-sm sm:text-base text-white leading-tight">
                تسهيل
              </div>
              <div className="text-[11px] text-slate-400">Tasheel · الحفظ الذكي</div>
            </div>
          </button>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-900/90 border border-slate-800 p-1 rounded-xl">
            {[
              { id: 'dashboard', label: 'الرئيسية', icon: Home },
              { id: 'english-hub', label: 'الإنجليزي', icon: Languages },
              { id: 'quran-hub', label: 'القرآن والذكر', icon: BookOpen },
              { id: 'library', label: 'المكتبة', icon: Library },
              { id: 'stats', label: 'الإحصائيات', icon: BarChart3 },
              { id: 'settings', label: 'الإعدادات', icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as ActiveTab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    active ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <OnboardingHelpButton onClick={() => setShowOnboarding(true)} />
            <button
              onClick={() => setShowAddModal(true)}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs sm:text-sm font-bold text-white flex items-center gap-1.5 shadow-lg shadow-indigo-600/25 transition"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة بطاقة</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {tab === 'dashboard' && (
          <>
            {/* Hero / 50-Item Smart Daily Cap */}
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950/90 via-slate-900 to-slate-900 border border-indigo-500/30 p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                <div className="space-y-2 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/15 text-indigo-300 text-xs font-semibold border border-indigo-500/30">
                      <Sparkles className="w-3.5 h-3.5" />
                      جدولة ذكية (FSRS v6)
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-semibold border border-emerald-500/30">
                      إنجاز اليوم: {reviewedToday} / {settings.dailyReviewLimit || 50}
                    </span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
                    {dueCards.length > 0
                      ? `لديك ${dueCards.length} عنصر مستحق — كل قسم منفصل`
                      : 'أنت مواكب لجدولك بالكامل اليوم!'}
                  </h1>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    تم فصل تسميع كل قسم عن الآخر (الإنجليزي، القرآن، البرمجة، المعلومات العامة)؛ اختر القسم الذي تريد مراجعته الآن:
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 shrink-0">
                  {(Object.keys(MODE_CONFIG) as StudyMode[]).map((m) => {
                    const cnt = dueCards.filter((c) => c.mode === m).length;
                    return (
                      <button
                        key={m}
                        onClick={() => startModeReview(m)}
                        disabled={cnt === 0}
                        className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 font-bold text-xs text-white flex items-center justify-center gap-1.5 transition"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {MODE_CONFIG[m].shortLabel} ({cnt})
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Daily Streak & Weekly Summary Bar */}
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-slate-900/75 border border-rose-500/25 flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-slate-400">سلسلة الالتزام</div>
                  <div className="text-xl font-extrabold text-white mt-0.5">
                    {streakStats.streakDays} يوم
                  </div>
                </div>
                <Flame className="w-6 h-6 text-rose-400" />
              </div>
              <div className="p-4 rounded-2xl bg-slate-900/75 border border-emerald-500/25">
                <div className="text-[11px] text-slate-400">القرآن هذا الأسبوع</div>
                <div className="text-xl font-extrabold text-emerald-300 mt-0.5">
                  {streakStats.weeklyQuran} آية
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-slate-900/75 border border-sky-500/25">
                <div className="text-[11px] text-slate-400">الإنجليزي هذا الأسبوع</div>
                <div className="text-xl font-extrabold text-sky-300 mt-0.5">
                  {streakStats.weeklyEnglish} بطاقة
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-slate-900/75 border border-amber-500/25">
                <div className="text-[11px] text-slate-400">أيام النشاط (7 أيام)</div>
                <div className="text-xl font-extrabold text-amber-300 mt-0.5">
                  {streakStats.weeklyActiveDays} / 7
                </div>
              </div>
            </section>

            {/* 4 Modes Grid */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-200">أوضاع المذاكرة والحفظ المتخصصة</h2>
                <span className="text-xs text-slate-400">اختر وضعاً لفتح أدواته أو مراجعته</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(Object.keys(MODE_CONFIG) as StudyMode[]).map((m) => {
                  const meta = MODE_CONFIG[m];
                  const modeTotal = cards.filter((c) => c.mode === m).length;
                  const modeDue = dueCards.filter((c) => c.mode === m).length;
                  const hasHub = m === 'english' || m === 'quran';

                  return (
                    <div
                      key={m}
                      className={`p-5 rounded-2xl bg-slate-900/75 border transition flex flex-col justify-between gap-4 ${meta.borderClass}`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`p-3 rounded-xl border ${meta.badgeClass}`}>
                          <ModeIcon mode={m} className="w-6 h-6" />
                        </div>
                        <div>
                          <h3 className="font-bold text-base text-white">{meta.label}</h3>
                          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                            {meta.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-slate-800/80">
                        <div className="text-xs text-slate-400">
                          الكل: <span className="text-slate-200 font-bold">{modeTotal}</span> | مستحقة:{' '}
                          <span className="text-amber-300 font-bold">{modeDue}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => openAddForMode(m)}
                            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
                            title="إضافة بطاقة"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                          {hasHub ? (
                            <button
                              onClick={() =>
                                setTab(m === 'english' ? 'english-hub' : 'quran-hub')
                              }
                              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition"
                            >
                              دخول القسم
                            </button>
                          ) : (
                            <button
                              onClick={() => startModeReview(m)}
                              disabled={modeDue === 0}
                              className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-indigo-600 disabled:opacity-40 text-xs font-semibold text-white transition flex items-center gap-1.5"
                            >
                              <Play className="w-3.5 h-3.5" />
                              مراجعة ({modeDue})
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {tab === 'english-hub' && (
          <EnglishHub
            cards={cards}
            settings={settings}
            onStartReview={startCustomReview}
            onSaved={loadAllData}
          />
        )}

        {tab === 'quran-hub' && (
          <QuranHub
            cards={cards}
            onStartReview={startCustomReview}
            onSaved={loadAllData}
          />
        )}

        {tab === 'review' && (
          <ReviewSession
            queue={reviewQueue}
            settings={settings}
            preferredEnglishMode={preferredEnglishMode}
            onCardReviewed={loadAllData}
            onFinishSession={() => {
              loadAllData();
              setTab('dashboard');
            }}
          />
        )}

        {tab === 'library' && (
          <CardLibraryView
            cards={cards}
            settings={settings}
            onStartCustomReview={startCustomReview}
            onDeleted={loadAllData}
          />
        )}

        {tab === 'stats' && <StatsView cards={cards} logs={logs} settings={settings} />}

        {tab === 'settings' && (
          <SettingsView
            settings={settings}
            onSettingsChanged={(s) => setSettings(s)}
            onDataImported={loadAllData}
          />
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 flex items-center justify-around py-2">
        {[
          { id: 'dashboard', label: 'الرئيسية', icon: Home },
          { id: 'english-hub', label: 'إنجليزي', icon: Languages },
          { id: 'quran-hub', label: 'قرآن', icon: BookOpen },
          { id: 'library', label: 'المكتبة', icon: Library },
          { id: 'settings', label: 'إعدادات', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as ActiveTab)}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-semibold ${
                active ? 'text-indigo-400' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {showAddModal && (
        <AddCardModal
          initialMode={addInitialMode}
          settings={settings}
          onClose={() => setShowAddModal(false)}
          onAdded={loadAllData}
        />
      )}

      <OnboardingModal isOpen={showOnboarding} onClose={handleCloseOnboarding} />
    </div>
  );
}

export default App;
