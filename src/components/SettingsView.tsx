import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { Cloud, Download, KeyRound, LogOut, RefreshCw, Save, Sliders, Upload } from 'lucide-react';
import { exportBackupJSON, importBackupJSON, saveSettings } from '../db/database';
import {
  getCloudUser,
  getLastCloudSyncAt,
  getSupabaseClient,
  getSupabaseConfig,
  pullCloudSync,
  pushCloudSync,
  saveLocalSupabaseConfig,
  smartInitialCloudSync,
} from '../services/supabaseSync';
import type { AppSettings } from '../types/recall';

interface SettingsViewProps {
  settings: AppSettings;
  onSettingsChanged: (updated: AppSettings) => void;
  onDataImported: () => void;
}

export function SettingsView({
  settings,
  onSettingsChanged,
  onDataImported,
}: SettingsViewProps) {
  const [desiredRetention, setDesiredRetention] = useState(settings.desiredRetention);
  const [dailyReviewLimit, setDailyReviewLimit] = useState(settings.dailyReviewLimit || 50);
  const [learningStepsText, setLearningStepsText] = useState(settings.learningSteps.join(', '));
  const [geminiApiKey, setGeminiApiKey] = useState(settings.geminiApiKey);
  const [geminiModel, setGeminiModel] = useState(settings.geminiModel);
  const [speechRate, setSpeechRate] = useState(settings.speechRate);
  const [statusMsg, setStatusMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const initialSb = getSupabaseConfig();
  const [sbUrl, setSbUrl] = useState(initialSb.url);
  const [sbAnonKey, setSbAnonKey] = useState(initialSb.anonKey);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMsg, setCloudMsg] = useState('');
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(() => getLastCloudSyncAt());

  useEffect(() => {
    getCloudUser().then(setCloudUser);
  }, []);

  const handleSaveSupabaseKeys = () => {
    saveLocalSupabaseConfig(sbUrl, sbAnonKey);
    setCloudMsg('تم حفظ مفاتيح Supabase على هذا الجهاز.');
  };

  const handleCloudAuth = async (mode: 'signin' | 'signup') => {
    const client = getSupabaseClient();
    if (!client) {
      setCloudMsg('أدخل رابط Supabase ومفتاح Anon Key أولاً.');
      return;
    }
    if (!authEmail.trim() || authPassword.length < 6) {
      setCloudMsg('اكتب البريد الإلكتروني وكلمة مرور (6 أحرف على الأقل).');
      return;
    }
    setCloudBusy(true);
    setCloudMsg('');
    try {
      const res =
        mode === 'signin'
          ? await client.auth.signInWithPassword({
              email: authEmail.trim(),
              password: authPassword,
            })
          : await client.auth.signUp({
              email: authEmail.trim(),
              password: authPassword,
            });
      if (res.error) {
        setCloudMsg(res.error.message);
      } else if (res.data.user) {
        setCloudUser(res.data.user);
        const action = await smartInitialCloudSync();
        setLastSyncAt(getLastCloudSyncAt());
        if (action === 'pulled') {
          onDataImported();
          setCloudMsg('✓ تم تسجيل الدخول واسترجاع تقدمك من السحابة!');
        } else if (action === 'pushed') {
          setCloudMsg('✓ تم تسجيل الدخول ورفع تقدمك الحالي إلى السحابة!');
        } else {
          setCloudMsg('✓ تم تسجيل الدخول بنجاح.');
        }
      }
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudPush = async () => {
    setCloudBusy(true);
    const res = await pushCloudSync();
    setLastSyncAt(getLastCloudSyncAt());
    setCloudMsg(res.ok ? '✓ تم رفع أحدث تقدم إلى السحابة.' : res.error || 'تعذّر الرفع.');
    setCloudBusy(false);
  };

  const handleCloudPull = async () => {
    setCloudBusy(true);
    const res = await pullCloudSync();
    setLastSyncAt(getLastCloudSyncAt());
    if (res.ok && res.hasData) {
      onDataImported();
      setCloudMsg('✓ تم استرجاع التقدم من السحابة بنجاح.');
    } else if (res.ok) {
      setCloudMsg('لا توجد بيانات محفوظة في السحابة بعد.');
    } else {
      setCloudMsg(res.error || 'تعذّر الاسترجاع.');
    }
    setCloudBusy(false);
  };

  const handleCloudSignOut = async () => {
    const client = getSupabaseClient();
    if (client) await client.auth.signOut();
    setCloudUser(null);
    setCloudMsg('تم تسجيل الخروج.');
  };

  const handleGoogleSignIn = async () => {
    const client = getSupabaseClient();
    if (!client) {
      setCloudMsg('أدخل رابط Supabase ومفتاح Anon Key أولاً.');
      return;
    }
    setCloudBusy(true);
    setCloudMsg('');
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setCloudMsg(error.message);
      setCloudBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const steps = learningStepsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const updated = await saveSettings({
      desiredRetention,
      dailyReviewLimit: Math.max(5, Math.min(500, dailyReviewLimit)),
      learningSteps: steps.length ? steps : ['10m', '2h'],
      geminiApiKey: geminiApiKey.trim(),
      geminiModel: geminiModel.trim() || 'gemini-3.5-flash-lite',
      speechRate,
    });
    onSettingsChanged(updated);
    setStatusMsg('تم حفظ الإعدادات بنجاح.');
    setTimeout(() => setStatusMsg(''), 3000);
  };

  const handleExport = async () => {
    const json = await exportBackupJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-recall-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importBackupJSON(text);
      onDataImported();
      setStatusMsg(`تم استيراد ${res.importedCards} بطاقة بنجاح.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'فشل استيراد الملف.');
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="bg-slate-900/70 border border-emerald-500/30 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-extrabold text-white">
              المزامنة السحابية بين الموبايل والكمبيوتر
            </h2>
          </div>
          {cloudUser && (
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
              متصل ✓
            </span>
          )}
        </div>

        {!initialSb.fromEnv && (
          <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2.5">
            <div className="text-xs font-bold text-amber-300">
              إعداد اتصال Supabase (مرة واحدة أو عبر ملف .env)
            </div>
            <div className="grid grid-cols-1 gap-2">
              <input
                type="text"
                value={sbUrl}
                onChange={(e) => setSbUrl(e.target.value)}
                placeholder="Project URL (https://xxxx.supabase.co)"
                dir="ltr"
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              />
              <input
                type="password"
                value={sbAnonKey}
                onChange={(e) => setSbAnonKey(e.target.value)}
                placeholder="Anon Public Key"
                dir="ltr"
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveSupabaseKeys}
              className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
            >
              حفظ مفاتيح الاتصال
            </button>
          </div>
        )}

        {cloudUser ? (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="text-slate-400">الحساب المسجّل:</div>
                <div className="font-bold text-white" dir="ltr">
                  {cloudUser.email}
                </div>
              </div>
              {lastSyncAt && (
                <div className="text-[11px] text-emerald-300">
                  آخر مزامنة: {new Date(lastSyncAt).toLocaleTimeString('ar-EG')}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={cloudBusy}
                onClick={handleCloudPush}
                className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${cloudBusy ? 'animate-spin' : ''}`} />
                رفع التقدم الآن
              </button>
              <button
                type="button"
                disabled={cloudBusy}
                onClick={handleCloudPull}
                className="flex-1 py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                استرجاع من السحابة
              </button>
              <button
                type="button"
                onClick={handleCloudSignOut}
                className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-xs font-bold text-slate-300 flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                خروج
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-400">
              سجّل دخول بنفس الحساب على الموبايل والكمبيوتر لتتم مزامنة حفظك وتسميعك والآيات الصعبة
              تلقائياً بين الجهازين.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="البريد الإلكتروني"
                dir="ltr"
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
              />
              <input
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="كلمة المرور (6+ أحرف)"
                dir="ltr"
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => handleCloudAuth('signin')}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-extrabold text-white"
              >
                تسجيل الدخول
              </button>
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => handleCloudAuth('signup')}
                className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-extrabold text-white"
              >
                إنشاء حساب جديد
              </button>
            </div>
            <button
              type="button"
              disabled={cloudBusy}
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white flex items-center justify-center gap-2"
            >
              الدخول السريع بحساب Google (جيميل)
            </button>
          </div>
        )}

        {cloudMsg && <p className="text-xs font-bold text-emerald-300 text-center">{cloudMsg}</p>}
      </div>

      <form
        onSubmit={handleSave}
        className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-5"
      >
        <div className="flex items-center gap-2 text-base font-bold text-white border-b border-slate-800 pb-3">
          <Sliders className="w-5 h-5 text-indigo-400" />
          إعدادات خوارزمية FSRS والاسترجاع السريع
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1.5">
            نسبة التذكر المستهدفة (Desired Retention):{' '}
            <span className="font-bold text-indigo-400">{Math.round(desiredRetention * 100)}%</span>
          </label>
          <input
            type="range"
            min={0.8}
            max={0.97}
            step={0.01}
            value={desiredRetention}
            onChange={(e) => setDesiredRetention(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            القيمة الافتراضية 90% توازن بين قوة الحفظ وعدد المراجعات اليومية.
          </p>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1.5">
            الحد الأقصى للمراجعة اليومية (Smart Daily Cap):{' '}
            <span className="font-bold text-emerald-400">{dailyReviewLimit} عنصر</span>
          </label>
          <input
            type="number"
            min={5}
            max={500}
            value={dailyReviewLimit}
            onChange={(e) => setDailyReviewLimit(Number(e.target.value))}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            النظام يرتب أولوية العناصر الأكثر عرضة للنسيان ليختار لك أهم {dailyReviewLimit} عنصر يومياً.
          </p>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1.5">
            خطوات الاسترجاع السريع في نفس اليوم (Learning Steps)
          </label>
          <input
            dir="ltr"
            type="text"
            value={learningStepsText}
            onChange={(e) => setLearningStepsText(e.target.value)}
            placeholder="10m, 2h"
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white font-mono"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            مثال: 10m, 2h (مراجعة بعد 10 دقائق ثم ساعتين في نفس اليوم قبل الدخول في جدول الأيام).
          </p>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1.5">
            سرعة النطق الصوتي للإنجليزي: <span className="font-bold text-sky-400">{speechRate}x</span>
          </label>
          <input
            type="range"
            min={0.7}
            max={1.25}
            step={0.05}
            value={speechRate}
            onChange={(e) => setSpeechRate(Number(e.target.value))}
            className="w-full accent-sky-500"
          />
        </div>

        <div className="pt-3 border-t border-slate-800 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <KeyRound className="w-4 h-4 text-amber-400" />
            مفتاح الذكاء الاصطناعي (Gemini API - اختياري)
          </div>
          <input
            dir="ltr"
            type="password"
            value={geminiApiKey}
            onChange={(e) => setGeminiApiKey(e.target.value)}
            placeholder="AIzaSy..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white font-mono"
          />
          <div>
            <label className="block text-xs text-slate-400 mb-1">نموذج Gemini</label>
            <input
              dir="ltr"
              type="text"
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white font-mono"
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold text-white flex items-center justify-center gap-2 transition"
        >
          <Save className="w-4 h-4" />
          حفظ الإعدادات
        </button>

        {statusMsg && <p className="text-xs text-emerald-400 text-center font-semibold">{statusMsg}</p>}
      </form>

      {/* Backup & Restore */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-3">
        <h3 className="text-sm font-bold text-white">النسخ الاحتياطي (JSON)</h3>
        <p className="text-xs text-slate-400">
          جميع بياناتك محفوظة محلياً على جهازك (IndexedDB). يمكنك تصدير نسخة احتياطية أو استيرادها في أي وقت.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={handleExport}
            className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white flex items-center justify-center gap-2 transition"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            تصدير نسخة احتياطية
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white flex items-center justify-center gap-2 transition"
          >
            <Upload className="w-4 h-4 text-sky-400" />
            استيراد نسخة احتياطية
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleImport}
            className="hidden"
          />
        </div>
      </div>
    </div>
  );
}
