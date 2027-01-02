import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Flame,
  Home,
  Library,
  LogIn,
  LogOut,
  Play,
  Plus,
  Settings,
  User as UserIcon,
  UserPlus,
} from 'lucide-react';
import { AddCardModal } from './components/AddCardModal';
import {
  AuthPages,
  GuestSyncWarningModal,
  type AuthMode,
} from './components/auth/AuthPages';
import { ProfileView } from './components/auth/ProfileView';
import { CardLibraryView } from './components/CardLibraryView';
import { ModeIcon } from './components/ModeBadge';
import { OnboardingHelpButton, OnboardingModal } from './components/OnboardingModal';
import { QuranHub } from './components/quran/QuranHub';
import { ReviewSession, type PreferredEnglishMode } from './components/ReviewSession';
import { SettingsView } from './components/SettingsView';
import { StatsView } from './components/StatsView';
import { db, getSettings, seedStarterDataIfEmpty } from './db/database';
import { getReviewedTodayCount, isRecallCardDue } from './engine/fsrsEngine';
import {
  getCloudUser,
  getSupabaseClient,
  pushCloudSync,
  scheduleAutoSync,
  smartInitialCloudSync,
} from './services/supabaseSync';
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
  | 'quran-hub'
  | 'review'
  | 'library'
  | 'stats'
  | 'settings'
  | 'auth'
  | 'profile';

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
  const [addInitialMode, setAddInitialMode] = useState<StudyMode>('quran');
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [tabHistory, setTabHistory] = useState<ActiveTab[]>(['dashboard']);
  const [tabHistIdx, setTabHistIdx] = useState(0);
  const [guestAcked, setGuestAcked] = useState(false);
  const [showGuestWarning, setShowGuestWarning] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [showUserMenu, setShowUserMenu] = useState(false);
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
    getCloudUser()
      .then((u) => {
        setAuthUser(u);
        setAuthReady(true);
      })
      .catch(() => setAuthReady(true));
    const client = getSupabaseClient();
    const sub = client?.auth.onAuthStateChange((evt, session) => {
      const nextUser = session?.user ?? null;
      setAuthUser(nextUser);
      setAuthReady(true);
      if (nextUser && (evt === 'SIGNED_IN' || evt === 'INITIAL_SESSION')) {
        if (window.location.hash.includes('access_token') || window.location.search.includes('code=')) {
          window.history.replaceState({}, '', window.location.pathname);
        }
        smartInitialCloudSync()
          .then((res) => {
            if (res === 'pulled') loadAllData();
          })
          .catch(() => {});
      }
    });

    loadAllData().then(() => {
      smartInitialCloudSync()
        .then((res) => {
          if (res === 'pulled') loadAllData();
        })
        .catch(() => {});
    });

    return () => {
      sub?.data.subscription.unsubscribe();
    };
  }, [loadAllData]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        pushCloudSync().catch(() => {});
      } else if (document.visibilityState === 'visible') {
        smartInitialCloudSync()
          .then((res) => {
            if (res === 'pulled') loadAllData();
          })
          .catch(() => {});
      }
    };
    const onOnline = () => {
      smartInitialCloudSync()
        .then((res) => {
          if (res === 'pulled') loadAllData();
        })
        .catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [loadAllData]);

  const handleDataChanged = useCallback(async () => {
    await loadAllData();
    scheduleAutoSync();
  }, [loadAllData]);

  const now = new Date();
  const dueCards = useMemo(() => cards.filter((c) => isRecallCardDue(c, now)), [cards]);
  const reviewedToday = useMemo(() => getReviewedTodayCount(logs, now), [logs]);
  const streakStats = useMemo(() => getStreakAndWeeklyStats(), [cards, logs]);

  const pushTab = useCallback(
    (nextTab: ActiveTab) => {
      setTab(nextTab);
      setTabHistory((prev) => {
        const sliced = prev.slice(0, tabHistIdx + 1);
        if (sliced[sliced.length - 1] === nextTab) return sliced;
        const next = [...sliced, nextTab];
        setTabHistIdx(next.length - 1);
        return next;
      });
    },
    [tabHistIdx]
  );

  const canGoBackTab = tabHistIdx > 0;
  const canGoForwardTab = tabHistIdx < tabHistory.length - 1;
  const goBackTab = () => {
    if (!canGoBackTab) return;
    const nextIdx = tabHistIdx - 1;
    setTabHistIdx(nextIdx);
    setTab(tabHistory[nextIdx]);
  };
  const goForwardTab = () => {
    if (!canGoForwardTab) return;
    const nextIdx = tabHistIdx + 1;
    setTabHistIdx(nextIdx);
    setTab(tabHistory[nextIdx]);
  };

  const requireAuthOrGuest = (action: () => void) => {
    if (authUser || guestAcked || !authReady) {
      action();
      return;
    }
    setPendingAction(() => action);
    setShowGuestWarning(true);
  };

  const navigateTab = (nextTab: ActiveTab) => {
    if (nextTab === 'quran-hub' || nextTab === 'review') {
      requireAuthOrGuest(() => pushTab(nextTab));
      return;
    }
    pushTab(nextTab);
  };

  const startModeReview = (mode: StudyMode) => {
    requireAuthOrGuest(() => {
      const target = dueCards
        .filter((c) => c.mode === mode)
        .sort((a, b) => new Date(a.fsrsCard.due).getTime() - new Date(b.fsrsCard.due).getTime())
        .slice(0, settings.dailyReviewLimit || 50);
      setPreferredEnglishMode('auto');
      setReviewQueue(target);
      setTab('review');
    });
  };

  const startCustomReview = (
    customCards: RecallCard[],
    modePref: PreferredEnglishMode = 'auto'
  ) => {
    setPreferredEnglishMode(modePref);
    setReviewQueue(customCards);
    setTab('review');
  };

  const quranCards = useMemo(() => cards.filter((c) => c.mode === 'quran'), [cards]);
  const dueQuranCards = useMemo(() => dueCards.filter((c) => c.mode === 'quran'), [dueCards]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-300 text-sm">
        جاري تهيئة تسهيل...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-24 md:pb-10 touch-manipulation">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-slate-950/85 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-xl p-0.5">
              <button
                type="button"
                onClick={goBackTab}
                disabled={!canGoBackTab}
                title="رجوع"
                className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 disabled:opacity-30 transition"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goForwardTab}
                disabled={!canGoForwardTab}
                title="تقدم"
                className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 disabled:opacity-30 transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
            <button
              onClick={() => pushTab('dashboard')}
              className="flex items-center gap-2 text-right shrink-0"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/20">
                <BookOpen className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="font-extrabold text-sm sm:text-base text-white leading-tight">
                  تسهيل
                </div>
                <div className="text-[11px] text-slate-400">Tasheel</div>
              </div>
            </button>
          </div>

          {/* Desktop Nav */}
          <nav className="hidden lg:flex items-center gap-1 bg-slate-900/90 border border-slate-800 p-1 rounded-xl shrink-0">
            {[
              { id: 'dashboard', label: 'الرئيسية', icon: Home },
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
                  onClick={() => navigateTab(item.id as ActiveTab)}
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

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <OnboardingHelpButton onClick={() => setShowOnboarding(true)} />
            <div className="relative">
              {authUser ? (
                <button
                  type="button"
                  onClick={() => setShowUserMenu((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition ${
                    tab === 'profile'
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-800'
                  }`}
                  title="حسابي"
                >
                  <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-emerald-500 to-indigo-600 flex items-center justify-center text-[10px] font-extrabold text-white">
                    {(
                      (authUser.user_metadata?.full_name as string | undefined)?.trim() ||
                      authUser.email ||
                      'ت'
                    )
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                  <span className="max-w-[100px] truncate">
                    {(authUser.user_metadata?.full_name as string | undefined)?.trim() ||
                      authUser.email?.split('@')[0]}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowUserMenu((v) => !v)}
                  className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 flex items-center justify-center transition"
                  title="تسجيل الدخول / إنشاء حساب"
                >
                  <UserIcon className="w-4 h-4 text-emerald-300" />
                </button>
              )}

              {showUserMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowUserMenu(false)}
                  />
                  <div className="absolute left-0 mt-2 w-48 z-50 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-1.5 space-y-1">
                    {authUser ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setShowUserMenu(false);
                            setTab('profile');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-800 text-xs font-bold text-white flex items-center gap-2 text-right"
                        >
                          <UserIcon className="w-4 h-4 text-emerald-400" />
                          الملف الشخصي
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setShowUserMenu(false);
                            const client = getSupabaseClient();
                            if (client) await client.auth.signOut();
                            setAuthUser(null);
                            setTab('dashboard');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-rose-500/15 text-xs font-bold text-rose-300 flex items-center gap-2 text-right"
                        >
                          <LogOut className="w-4 h-4" />
                          تسجيل الخروج
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setShowUserMenu(false);
                            setAuthMode('login');
                            setTab('auth');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-800 text-xs font-bold text-emerald-300 flex items-center gap-2 text-right"
                        >
                          <LogIn className="w-4 h-4" />
                          تسجيل الدخول
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowUserMenu(false);
                            setAuthMode('register');
                            setTab('auth');
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-slate-800 text-xs font-bold text-indigo-300 flex items-center gap-2 text-right"
                        >
                          <UserPlus className="w-4 h-4" />
                          إنشاء حساب جديد
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
            <button
              onClick={() => requireAuthOrGuest(() => setShowAddModal(true))}
              className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white flex items-center gap-1 shadow-lg shadow-indigo-600/25 transition"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">إضافة</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {tab === 'dashboard' && (
          <>
            {authUser ? (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-emerald-200">
                  مرحباً{' '}
                  <strong>
                    {(authUser.user_metadata?.full_name as string | undefined)?.trim() ||
                      authUser.email?.split('@')[0]}
                  </strong>{' '}
                  — حسابك متصل ومزامَن مع السحابة ✓
                </p>
                <button
                  type="button"
                  onClick={() => setTab('profile')}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white flex items-center gap-1.5"
                >
                  <UserIcon className="w-3.5 h-3.5" />
                  الملف الشخصي
                </button>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-amber-200">
                  أنت تتصفح كزائر — <strong>سجّل الدخول</strong> لحفظ تقدمك ومزامنته بين الموبايل
                  والكمبيوتر.
                </p>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setTab('auth');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white"
                  >
                    تسجيل الدخول
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setTab('auth');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-extrabold text-white"
                  >
                    حساب جديد
                  </button>
                </div>
              </div>
            )}
            {/* Hero */}
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950/80 via-slate-900 to-slate-900 border border-emerald-500/30 p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                <div className="space-y-2 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-semibold border border-emerald-500/30">
                      <BookOpen className="w-3.5 h-3.5" />
                      حفظ وتثبيت القرآن الكريم (FSRS)
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/15 text-indigo-300 text-xs font-semibold border border-indigo-500/30">
                      إنجاز اليوم: {reviewedToday} / {settings.dailyReviewLimit || 50}
                    </span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
                    {dueQuranCards.length > 0
                      ? `لديك ${dueQuranCards.length} آية مستحقة للمراجعة اليوم`
                      : 'جاهز لجلستك القرآنية اليوم!'}
                  </h1>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    افتح قسم القرآن والذكر لبدء جلسة الحفظ أو التسميع الموزع أو مراجعة الآيات الصعبة.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                  <button
                    onClick={() => navigateTab('quran-hub')}
                    className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-extrabold text-sm text-white flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/30 transition"
                  >
                    <BookOpen className="w-4 h-4" />
                    دخول القرآن والذكر
                  </button>
                  <button
                    onClick={() => startModeReview('quran')}
                    disabled={dueQuranCards.length === 0}
                    className="px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 font-bold text-xs text-white flex items-center justify-center gap-1.5 transition"
                  >
                    <Play className="w-3.5 h-3.5" />
                    مراجعة المستحق ({dueQuranCards.length})
                  </button>
                </div>
              </div>
            </section>

            {/* Daily Streak & Weekly Summary Bar */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              <div className="p-4 rounded-2xl bg-slate-900/75 border border-amber-500/25">
                <div className="text-[11px] text-slate-400">أيام النشاط (7 أيام)</div>
                <div className="text-xl font-extrabold text-amber-300 mt-0.5">
                  {streakStats.weeklyActiveDays} / 7
                </div>
              </div>
            </section>

            {/* Quran Card Summary */}
            <section className="p-5 rounded-2xl bg-slate-900/75 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`p-3 rounded-xl border ${MODE_CONFIG.quran.badgeClass}`}>
                  <ModeIcon mode="quran" className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">بطاقات الاسترجاع القرآني</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    إجمالي البطاقات المحفوظة: <strong className="text-white">{quranCards.length}</strong> | مستحقة الآن:{' '}
                    <strong className="text-amber-300">{dueQuranCards.length}</strong>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  onClick={() => {
                    setAddInitialMode('quran');
                    setShowAddModal(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  إضافة آية
                </button>
                <button
                  onClick={() => setTab('stats')}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5"
                >
                  <BarChart3 className="w-4 h-4" />
                  الإحصائيات
                </button>
              </div>
            </section>
          </>
        )}

        {tab === 'quran-hub' && (
          <QuranHub
            cards={cards}
            onStartReview={startCustomReview}
            onSaved={handleDataChanged}
          />
        )}

        {tab === 'review' && (
          <ReviewSession
            queue={reviewQueue}
            settings={settings}
            preferredEnglishMode={preferredEnglishMode}
            onCardReviewed={handleDataChanged}
            onFinishSession={() => {
              handleDataChanged();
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

        {tab === 'auth' && (
          <AuthPages
            key={authMode}
            initialMode={authMode}
            onSuccess={async (user, syncAction) => {
              setAuthUser(user);
              if (syncAction === 'pulled') {
                await loadAllData();
              }
              if (pendingAction) {
                const act = pendingAction;
                setPendingAction(null);
                act();
              } else {
                setTab('dashboard');
              }
            }}
            onCancel={() => {
              setPendingAction(null);
              setTab('dashboard');
            }}
          />
        )}

        {tab === 'profile' && authUser && (
          <ProfileView
            user={authUser}
            onUserUpdated={setAuthUser}
            onDataSynced={loadAllData}
            onSignedOut={() => {
              setAuthUser(null);
              setTab('dashboard');
            }}
          />
        )}
      </main>

      {/* Mobile / Tablet Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 flex items-center justify-around py-2">
        {[
          { id: 'dashboard', label: 'الرئيسية', icon: Home },
          { id: 'quran-hub', label: 'القرآن', icon: BookOpen },
          { id: 'stats', label: 'الإحصائيات', icon: BarChart3 },
          { id: 'settings', label: 'إعدادات', icon: Settings },
          authUser
            ? { id: 'profile', label: 'حسابي', icon: UserIcon }
            : { id: 'auth', label: 'دخول', icon: LogIn },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => navigateTab(item.id as ActiveTab)}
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

      <GuestSyncWarningModal
        isOpen={showGuestWarning}
        onGoAuth={(mode) => {
          setShowGuestWarning(false);
          setAuthMode(mode);
          setTab('auth');
        }}
        onContinueAsGuest={() => {
          setGuestAcked(true);
          setShowGuestWarning(false);
          if (pendingAction) {
            const act = pendingAction;
            setPendingAction(null);
            act();
          }
        }}
        onClose={() => {
          setShowGuestWarning(false);
          setPendingAction(null);
        }}
      />
    </div>
  );
}

export default App;
