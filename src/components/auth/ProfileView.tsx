import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Cloud,
  Download,
  Flame,
  LogOut,
  RefreshCw,
  Save,
  Target,
  User as UserIcon,
} from 'lucide-react';
import { db } from '../../db/database';
import {
  getLastCloudSyncAt,
  getSupabaseClient,
  pullCloudSync,
  pushCloudSync,
} from '../../services/supabaseSync';
import { QURAN_RECITERS, setSavedReciter, type QuranReciterId } from '../../utils/quranAudio';
import { getStreakAndWeeklyStats } from '../../utils/streakTracker';

interface ProfileViewProps {
  user: User;
  onUserUpdated: (user: User) => void;
  onDataSynced: () => void;
  onSignedOut: () => void;
}

export function ProfileView({
  user,
  onUserUpdated,
  onDataSynced,
  onSignedOut,
}: ProfileViewProps) {
  const meta = user.user_metadata || {};
  const [fullName, setFullName] = useState<string>(meta.full_name || '');
  const [dailyGoal, setDailyGoal] = useState<number>(Number(meta.daily_goal_minutes) || 30);
  const [reciter, setReciter] = useState<QuranReciterId>(
    (meta.preferred_reciter as QuranReciterId) || 'husary'
  );
  const [memorizationGoal, setMemorizationGoal] = useState<string>(
    meta.memorization_goal || ''
  );

  const [saving, setSaving] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [syncMsg, setSyncMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(() => getLastCloudSyncAt());
  const [quranCounts, setQuranCounts] = useState({
    memorizedAyahs: 0,
    completedSurahs: 0,
    hardAyahsCount: 0,
  });

  const streakStats = getStreakAndWeeklyStats();

  const refreshQuranCounts = () => {
    Promise.all([db.surahs.toArray(), db.hardAyahs.toArray()]).then(([surahs, hardList]) => {
      let memorizedAyahs = 0;
      let completedSurahs = 0;
      for (const s of surahs) {
        const cnt = s.isMemorizedFull
          ? s.ayahs.length
          : new Set(s.memorizedIndices || []).size;
        memorizedAyahs += cnt;
        if (s.isMemorizedFull || (s.ayahs.length > 0 && cnt >= s.ayahs.length)) {
          completedSurahs++;
        }
      }
      setQuranCounts({
        memorizedAyahs,
        completedSurahs,
        hardAyahsCount: hardList.length,
      });
    });
  };

  useEffect(() => {
    refreshQuranCounts();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) return;
    setSaving(true);
    setStatusMsg('');
    try {
      const { data, error } = await client.auth.updateUser({
        data: {
          full_name: fullName.trim(),
          daily_goal_minutes: dailyGoal,
          preferred_reciter: reciter,
          memorization_goal: memorizationGoal.trim(),
        },
      });
      if (error) {
        setStatusMsg(error.message);
      } else if (data.user) {
        setSavedReciter(reciter);
        onUserUpdated(data.user);
        setStatusMsg('✓ تم حفظ بيانات الملف الشخصي.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handlePush = async () => {
    setSyncBusy(true);
    setSyncMsg(null);
    const res = await pushCloudSync();
    setLastSyncAt(getLastCloudSyncAt());
    setSyncMsg({
      ok: res.ok,
      text: res.ok ? '✓ تم رفع أحدث تقدم إلى السحابة بنجاح.' : res.error || 'فشل الرفع.',
    });
    setSyncBusy(false);
  };

  const handlePull = async () => {
    setSyncBusy(true);
    setSyncMsg(null);
    const res = await pullCloudSync();
    setLastSyncAt(getLastCloudSyncAt());
    if (res.ok && res.hasData) {
      await onDataSynced();
      refreshQuranCounts();
      setSyncMsg({ ok: true, text: '✓ تم استرجاع التقدم من السحابة وتحديث البيانات.' });
    } else if (res.ok) {
      setSyncMsg({ ok: false, text: 'لا توجد بيانات محفوظة في السحابة لهذا الحساب بعد.' });
    } else {
      setSyncMsg({ ok: false, text: res.error || 'فشل الاسترجاع.' });
    }
    setSyncBusy(false);
  };

  const handleSignOut = async () => {
    const client = getSupabaseClient();
    if (client) await client.auth.signOut();
    onSignedOut();
  };

  const displayName = fullName.trim() || user.email?.split('@')[0] || 'حافظ القرآن';
  const initials = displayName.slice(0, 2).toUpperCase();
  const joinedDate = user.created_at
    ? new Date(user.created_at).toLocaleDateString('ar-EG', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '';

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header Card */}
      <div className="rounded-3xl bg-gradient-to-br from-emerald-950/70 via-slate-900 to-slate-900 border border-emerald-500/30 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-500 to-indigo-600 flex items-center justify-center text-xl font-extrabold text-white shadow-lg">
            {initials}
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white">{displayName}</h1>
            <p className="text-xs text-slate-400" dir="ltr">
              {user.email}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
                <Cloud className="w-3 h-3" /> متزامن مع السحابة
              </span>
              {joinedDate && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Calendar className="w-3 h-3" /> عضو منذ {joinedDate}
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-xs font-bold text-slate-200 hover:text-rose-200 border border-slate-700 flex items-center gap-1.5"
        >
          <LogOut className="w-4 h-4" />
          تسجيل الخروج
        </button>
      </div>

      {/* Mini Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-slate-900/75 border border-emerald-500/25 text-center space-y-1">
          <BookOpen className="w-5 h-5 text-emerald-400 mx-auto" />
          <div className="text-lg font-extrabold text-white">{quranCounts.memorizedAyahs}</div>
          <div className="text-[11px] text-slate-400">آية محفوظة</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/75 border border-indigo-500/25 text-center space-y-1">
          <Target className="w-5 h-5 text-indigo-400 mx-auto" />
          <div className="text-lg font-extrabold text-white">{quranCounts.completedSurahs}</div>
          <div className="text-[11px] text-slate-400">سورة مكتملة</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/75 border border-rose-500/25 text-center space-y-1">
          <AlertCircle className="w-5 h-5 text-rose-400 mx-auto" />
          <div className="text-lg font-extrabold text-white">{quranCounts.hardAyahsCount}</div>
          <div className="text-[11px] text-slate-400">آية صعبة</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/75 border border-amber-500/25 text-center space-y-1">
          <Flame className="w-5 h-5 text-amber-400 mx-auto" />
          <div className="text-lg font-extrabold text-white">{streakStats.streakDays} يوم</div>
          <div className="text-[11px] text-slate-400">سلسلة الالتزام</div>
        </div>
      </div>

      {/* Cloud Sync Controls */}
      <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Cloud className="w-4 h-4 text-emerald-400" />
            حالة المزامنة السحابية
          </h2>
          {lastSyncAt && (
            <span className="text-[11px] text-emerald-300">
              آخر مزامنة: {new Date(lastSyncAt).toLocaleString('ar-EG')}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={syncBusy}
            onClick={handlePush}
            className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
            رفع التقدم للسحابة الآن
          </button>
          <button
            type="button"
            disabled={syncBusy}
            onClick={handlePull}
            className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            استرجاع من السحابة
          </button>
        </div>
        {syncMsg && (
          <div
            className={`p-3 rounded-xl text-xs font-bold text-center border ${
              syncMsg.ok
                ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-200 border-rose-500/30'
            }`}
          >
            {syncMsg.text}
          </div>
        )}
      </div>

      {/* Editable Profile Details */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-slate-900/75 border border-slate-800 rounded-2xl p-6 space-y-4"
      >
        <h2 className="text-sm font-extrabold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
          <UserIcon className="w-4 h-4 text-indigo-400" />
          بيانات الحساب وأهداف الحفظ
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1">الاسم الكامل</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="اكتب اسمك"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">الهدف اليومي (دقيقة)</label>
            <input
              type="number"
              min={10}
              max={240}
              value={dailyGoal}
              onChange={(e) => setDailyGoal(Math.max(10, Number(e.target.value) || 30))}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">القارئ المفضل</label>
            <select
              value={reciter}
              onChange={(e) => setReciter(e.target.value as QuranReciterId)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
            >
              {QURAN_RECITERS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">هدفك الحالي في الحفظ</label>
            <input
              type="text"
              value={memorizationGoal}
              onChange={(e) => setMemorizationGoal(e.target.value)}
              placeholder="مثلاً: إتقان البقرة وآل عمران"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-extrabold text-white flex items-center justify-center gap-2"
        >
          <Save className="w-4 h-4" />
          {saving ? 'جاري الحفظ...' : 'حفظ بيانات الملف الشخصي'}
        </button>

        {statusMsg && (
          <p className="text-xs font-bold text-emerald-300 text-center">{statusMsg}</p>
        )}
      </form>
    </div>
  );
}
