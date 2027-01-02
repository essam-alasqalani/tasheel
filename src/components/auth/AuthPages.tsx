import { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  User as UserIcon,
  UserPlus,
} from 'lucide-react';
import { getSupabaseClient, smartInitialCloudSync } from '../../services/supabaseSync';
import { QURAN_RECITERS, setSavedReciter, type QuranReciterId } from '../../utils/quranAudio';

export type AuthMode = 'login' | 'register' | 'forgot';

interface AuthPagesProps {
  initialMode?: AuthMode;
  onSuccess: (user: User, syncAction: 'pulled' | 'pushed' | 'none') => void;
  onCancel?: () => void;
}

function translateAuthError(msg: string): string {
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (lower.includes('user already registered')) {
    return 'هذا البريد مسجّل بالفعل — جرّب تسجيل الدخول بدلاً من ذلك.';
  }
  if (lower.includes('email not confirmed')) {
    return 'يرجى تأكيد بريدك الإلكتروني أولاً.';
  }
  if (lower.includes('password should be at least')) {
    return 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.';
  }
  return msg;
}

export function AuthPages({ initialMode = 'login', onSuccess, onCancel }: AuthPagesProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [dailyGoal, setDailyGoal] = useState(30);
  const [reciter, setReciter] = useState<QuranReciterId>('husary');
  const [showPass, setShowPass] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg('');
    setInfoMsg('');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) {
      setErrorMsg('خدمة السحابة غير مهيأة حالياً.');
      return;
    }
    if (!email.trim() || !password) {
      setErrorMsg('أدخل البريد الإلكتروني وكلمة المرور.');
      return;
    }

    setBusy(true);
    setErrorMsg('');
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setErrorMsg(translateAuthError(error.message));
        return;
      }
      if (data.user) {
        const rec = data.user.user_metadata?.preferred_reciter as QuranReciterId | undefined;
        if (rec) setSavedReciter(rec);
        const action = await smartInitialCloudSync();
        onSuccess(data.user, action);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) {
      setErrorMsg('خدمة السحابة غير مهيأة حالياً.');
      return;
    }
    if (!fullName.trim()) {
      setErrorMsg('أدخل اسمك الكامل.');
      return;
    }
    if (!email.trim()) {
      setErrorMsg('أدخل البريد الإلكتروني.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('كلمتا المرور غير متطابقتين.');
      return;
    }

    setBusy(true);
    setErrorMsg('');
    try {
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            daily_goal_minutes: dailyGoal,
            preferred_reciter: reciter,
          },
        },
      });
      if (error) {
        setErrorMsg(translateAuthError(error.message));
        return;
      }
      if (data.user && !data.session) {
        setInfoMsg(
          '✓ تم إنشاء حسابك! افتح بريدك الإلكتروني واضغط رابط التفعيل ثم سجّل الدخول، أو استخدم الدخول السريع بحساب Google.'
        );
        return;
      }
      if (data.user) {
        setSavedReciter(reciter);
        const action = await smartInitialCloudSync();
        onSuccess(data.user, action);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) {
      setErrorMsg('خدمة السحابة غير مهيأة حالياً.');
      return;
    }
    if (!email.trim()) {
      setErrorMsg('أدخل بريدك الإلكتروني لإرسال رابط الاستعادة.');
      return;
    }

    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      });
      if (error) {
        setErrorMsg(translateAuthError(error.message));
      } else {
        setInfoMsg('✓ تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    const client = getSupabaseClient();
    if (!client) {
      setErrorMsg('خدمة السحابة غير مهيأة حالياً.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setErrorMsg(translateAuthError(error.message));
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="rounded-3xl bg-slate-900/90 border border-slate-800 overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-5">
        {/* Visual Side Panel */}
        <div className="md:col-span-2 relative bg-gradient-to-br from-emerald-950 via-slate-900 to-indigo-950 p-6 flex flex-col justify-between gap-6 border-b md:border-b-0 md:border-l border-slate-800">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-bold">
              <BookOpen className="w-3.5 h-3.5" />
              تسهيل | Tasheel
            </span>
            <h2 className="text-xl font-extrabold text-white leading-snug">
              احفظ القرآن وتابِع تقدمك من أي جهاز
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              عند تسجيل الدخول تُحفظ سورك، مواضع التسميع، والآيات الصعبة تلقائياً في السحابة لتكمل
              من الموبايل أو الكمبيوتر في أي وقت.
            </p>
          </div>

          <div className="rounded-2xl overflow-hidden border border-emerald-500/25">
            <img
              src="/tasheel-hero.jpg"
              alt="تسهيل"
              className="w-full h-36 object-cover opacity-90"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>

          <div className="space-y-1.5 text-[11px] text-slate-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              مزامنة فورية بين الموبايل والكمبيوتر
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              نسخ احتياطي آمن لحفظك مدى الحياة
            </div>
          </div>
        </div>

        {/* Form Side */}
        <div className="md:col-span-3 p-6 sm:p-8 space-y-5">
          {/* Top Mode Tabs */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition ${
                  mode === 'login'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                تسجيل الدخول
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition ${
                  mode === 'register'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                حساب جديد
              </button>
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                  mode === 'forgot'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                استعادة كلمة المرور
              </button>
            </div>

            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="text-xs font-bold text-slate-400 hover:text-white flex items-center gap-1"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                رجوع
              </button>
            )}
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-bold text-rose-200">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs font-bold text-emerald-200">
              {infoMsg}
            </div>
          )}

          {/* PAGE 1: LOGIN */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h3 className="text-lg font-extrabold text-white">أهلاً بعودتك</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  سجّل الدخول لاسترجاع تقدمك ومزامنة حفظك
                </p>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogle}
                className="w-full py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 text-xs font-extrabold shadow-sm transition"
              >
                الدخول السريع بضغطة واحدة عبر Google (جيميل)
              </button>

              <div className="relative py-0.5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-800" />
                </div>
                <div className="relative flex justify-center text-[11px]">
                  <span className="px-2 bg-slate-900 text-slate-500">أو بالبريد وكلمة المرور</span>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    البريد الإلكتروني
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                    <input
                      type="email"
                      required
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@gmail.com"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-300">كلمة المرور</label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[11px] text-amber-300 hover:underline"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-10 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute left-3 top-3 text-slate-400 hover:text-white"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-extrabold text-white shadow-lg shadow-emerald-900/30 transition"
              >
                {busy ? 'جاري تسجيل الدخول...' : 'تسجيل الدخول'}
              </button>

              <p className="text-center text-xs text-slate-400">
                ليس لديك حساب؟{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="text-indigo-300 font-bold hover:underline"
                >
                  أنشئ حساباً جديداً الآن
                </button>
              </p>
            </form>
          )}

          {/* PAGE 2: REGISTER */}
          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-indigo-400" />
                  إنشاء حساب جديد
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  احفظ تقدمك في السحابة وتابع من أي جهاز
                </p>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogle}
                className="w-full py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 text-xs font-extrabold shadow-sm transition"
              >
                التسجيل السريع بضغطة واحدة عبر Google (جيميل)
              </button>

              <div className="relative py-0.5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-800" />
                </div>
                <div className="relative flex justify-center text-[11px]">
                  <span className="px-2 bg-slate-900 text-slate-500">أو أنشئ حساباً بالبريد</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    الاسم الكامل
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="مثلاً: عصام إبراهيم"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    البريد الإلكتروني (Gmail)
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                    <input
                      type="email"
                      required
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@gmail.com"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    كلمة المرور (6+ أحرف)
                  </label>
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    تأكيد كلمة المرور
                  </label>
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    dir="ltr"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    الهدف اليومي (دقيقة)
                  </label>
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
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    القارئ المفضل
                  </label>
                  <select
                    value={reciter}
                    onChange={(e) => setReciter(e.target.value as QuranReciterId)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    {QURAN_RECITERS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-extrabold text-white shadow-lg shadow-indigo-900/30 transition"
              >
                {busy ? 'جاري إنشاء الحساب...' : 'إنشاء الحساب والبدء'}
              </button>

              <p className="text-center text-xs text-slate-400">
                لديك حساب بالفعل؟{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-emerald-300 font-bold hover:underline"
                >
                  سجّل الدخول
                </button>
              </p>
            </form>
          )}

          {/* PAGE 3: FORGOT PASSWORD */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgot} className="space-y-4">
              <div>
                <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-amber-400" />
                  استعادة كلمة المرور
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  أدخل بريدك الإلكتروني وسنرسل لك رابطاً لتعيين كلمة مرور جديدة
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  البريد الإلكتروني
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@gmail.com"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-10 pl-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-sm font-extrabold text-white transition"
              >
                {busy ? 'جاري الإرسال...' : 'إرسال رابط الاستعادة'}
              </button>

              <p className="text-center text-xs text-slate-400">
                تذكرت كلمة المرور؟{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-emerald-300 font-bold hover:underline"
                >
                  العودة لتسجيل الدخول
                </button>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

interface GuestSyncWarningModalProps {
  isOpen: boolean;
  onGoAuth: (mode: AuthMode) => void;
  onContinueAsGuest: () => void;
  onClose: () => void;
}

export function GuestSyncWarningModal({
  isOpen,
  onGoAuth,
  onContinueAsGuest,
  onClose,
}: GuestSyncWarningModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-amber-500/40 rounded-3xl p-6 space-y-4 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-amber-500/15 text-amber-300 border border-amber-500/30">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-white">لم تسجّل الدخول بعد</h3>
            <p className="text-xs text-amber-300 font-semibold">
              تقدمك لن يُحفظ إذا واصلت كزائر
            </p>
          </div>
        </div>

        <div className="space-y-2.5 text-xs sm:text-sm leading-relaxed">
          <p className="text-slate-200">
            للحفاظ على كل ما تحفظه وتسمّعه، يُفضّل تسجيل الدخول أو إنشاء حساب.
          </p>
          <p className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs leading-relaxed">
            إذا اخترت المتابعة كزائر فلن يُحفظ تقدمك، وقد يضيع عند مسح المتصفح أو تغيير الجهاز.
          </p>
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => onGoAuth('register')}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs sm:text-sm font-extrabold text-white shadow-lg shadow-emerald-900/30"
          >
            إنشاء حساب جديد وحفظ التقدم
          </button>
          <button
            type="button"
            onClick={() => onGoAuth('login')}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-extrabold text-white"
          >
            لدي حساب بالفعل — تسجيل الدخول
          </button>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onContinueAsGuest}
              className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300"
            >
              متابعة كزائر
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-slate-400 hover:text-white"
            >
              إلغاء
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
