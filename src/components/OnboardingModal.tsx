import { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Languages,
  Layers,
  Link2,
  Scissors,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface StepDef {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  content: React.ReactNode;
}

export function OnboardingModal({ isOpen, onClose }: OnboardingModalProps) {
  const [stepIdx, setStepIdx] = useState(0);

  if (!isOpen) return null;

  const steps: StepDef[] = [
    {
      id: 'welcome',
      badge: 'مرحباً بك في تسهيل',
      title: 'تسهيل — رفيقك الذكي للحفظ والمراجعة',
      subtitle: 'نظام عملي لحفظ القرآن الكريم وتثبيته + إتقان الإنجليزية بالاسترجاع النشط',
      icon: <Sparkles className="w-5 h-5 text-emerald-300" />,
      content: (
        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-slate-900 via-indigo-950/60 to-emerald-950/50">
            <img
              src="/tasheel-hero.jpg"
              alt="تسهيل — نظام الحفظ الذكي"
              className="w-full h-44 sm:h-52 object-cover opacity-90"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <div className="p-4 bg-gradient-to-t from-slate-950 via-slate-950/85 to-transparent sm:absolute sm:inset-x-0 sm:bottom-0 flex items-center justify-between gap-3">
              <div>
                <div className="text-base font-extrabold text-white">تسهيل | Tasheel</div>
                <div className="text-xs text-emerald-300">
                  حفظ متقن · ربط آيات · مراجعة ذكية (FSRS)
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold">
                استرجاع نشط
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
              <div className="font-bold text-emerald-300">📖 القرآن الكريم</div>
              <p className="text-slate-400 leading-relaxed">
                حفظ الآيات على مراحل، تقسيم الآيات الطويلة عند الوقفات، ربط الآيات ببعضها، وتسميع ذكي.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
              <div className="font-bold text-indigo-300">🗣️ الإنجليزية</div>
              <p className="text-slate-400 leading-relaxed">
                تعلّم الجمل الجاهزة (Chunks) بالنطق العربي، فاحص الجمل بالـ AI، وتدريب الطلاقة.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
              <div className="font-bold text-amber-300">💾 خصوصية وأمان</div>
              <p className="text-slate-400 leading-relaxed">
                تقدمك محفوظ محلياً على جهازك فقط. تجنّب مسح بيانات المتصفح أو التصفح الخفي.
              </p>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'navigation',
      badge: 'الخطوة 1: التنقل والأزرار الرئيسية',
      title: 'تعرف على الشريط العلوي وأقسام الموقع',
      subtitle: 'كل قسم له وظيفة واضحة يمكنك الوصول إليها بضغطة واحدة',
      icon: <Layers className="w-5 h-5 text-indigo-300" />,
      content: (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <GuideRow
            pill="🏠 الرئيسية"
            pillClass="bg-indigo-600 text-white"
            desc="لوحة التحكم اليومية: تعرض سلسلة التزامك، بطاقات المراجعة المستحقة، وزر بدء المراجعة السريعة."
          />
          <GuideRow
            pill="📖 القرآن والذكر"
            pillClass="bg-emerald-600 text-white"
            desc="قلب التطبيق للقرآن: السور الكاملة، الحفظ، التسميع الموزع، الآيات الصعبة، والربط الصعب."
          />
          <GuideRow
            pill="🗣️ الإنجليزي"
            pillClass="bg-violet-600 text-white"
            desc="مذاكرة الكلمات والتشانكس، المراجعة المتباعدة، فاحص الجمل بالذكاء الاصطناعي، والمحادثة."
          />
          <GuideRow
            pill="📊 الإحصائيات"
            pillClass="bg-sky-600 text-white"
            desc="تقارير أسبوعية وشهرية دقيقة لإنجازك في القرآن والإنجليزي ونسبة تقدمك في حفظ المصحف."
          />
          <GuideRow
            pill="📚 المكتبة و ⚙️ الإعدادات"
            pillClass="bg-slate-800 text-slate-200"
            desc="تصفّح بطاقاتك أو عدّل القارئ (الحصري/المنشاوي/الدوسري)، سرعة الصوت، ومفتاح Gemini API."
          />
          <GuideRow
            pill="؟ دليل الاستخدام"
            pillClass="bg-amber-500/20 text-amber-300 border border-amber-500/40"
            desc="موجود دائماً في الشريط العلوي؛ اضغطه في أي وقت إذا أردت إعادة فتح هذا الشرح."
          />
        </div>
      ),
    },
    {
      id: 'quran-setup',
      badge: 'الخطوة 2: البدء في قسم القرآن',
      title: 'حدد ما تحفظه واستخدم المؤقت الذكي',
      subtitle: 'هكذا يرتب «تسهيل» جلستك اليومية تلقائياً حسب وقتك',
      icon: <Timer className="w-5 h-5 text-emerald-300" />,
      content: (
        <div className="space-y-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
            <div className="font-bold text-white flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">1</span>
              تحديد مستواك في السور
            </div>
            <p className="text-slate-300 leading-relaxed">
              من تبويب <strong>السور</strong>، افتح أي سورة واضغط{' '}
              <span className="px-2 py-0.5 rounded bg-emerald-600/30 text-emerald-200 font-bold">
                حفظ السورة
              </span>{' '}
              أو{' '}
              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 font-bold">
                أنا حافظ السورة
              </span>{' '}
              أو حدد رقم الآية التي وصلت إليها لتدخل في التسميع اليومي.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                الشريط الأخضر = تقدم الحفظ
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30">
                الشريط الأصفر = تقدم التسميع
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/75 border border-indigo-500/30 space-y-2">
            <div className="font-bold text-white flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300">2</span>
              زر «ابدأ جلسة القرآن» (المؤقت الذكي)
            </div>
            <p className="text-slate-300 leading-relaxed">
              اكتب الوقت المتاح لديك اليوم (مثلاً 30 أو 60 دقيقة) واضغط بدء. سيقسّم النظام وقتك
              تلقائياً بالترتيب:
            </p>
            <div className="flex flex-wrap items-center gap-1.5 font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300">
                1. الآيات الصعبة
              </span>
              <span className="text-slate-500">←</span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300">
                2. التسميع الموزع
              </span>
              <span className="text-slate-500">←</span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300">
                3. مراجعة أمس + الحفظ الجديد
              </span>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'memorize',
      badge: 'الخطوة 3: كيف تحفظ آية؟',
      title: 'مراحل الحفظ الثلاث وتقسيم الآيات الطويلة',
      subtitle: 'لا تحفظ الآية كلها دفعة واحدة إذا كانت طويلة — قسّمها عند الوقفات',
      icon: <BookOpen className="w-5 h-5 text-emerald-300" />,
      content: (
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="p-3 rounded-xl bg-slate-950/75 border border-emerald-500/30 space-y-1">
              <div className="font-extrabold text-emerald-300">1) بالنظر</div>
              <p className="text-slate-300">
                اقرأ المقطع وأنت تنظر واضغط داخل الدائرة بعد كل مرة (تقدر تغيّر عدد التكرار بـ + و -).
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/75 border border-amber-500/30 space-y-1">
              <div className="font-extrabold text-amber-300">2) غيباً</div>
              <p className="text-slate-300">
                يختفي النص وتسمّعه من ذاكرتك. لو نسيت اضغط <strong>رجوع للنظر</strong> لتعيده بهدوء.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/75 border border-indigo-500/30 space-y-1">
              <div className="font-extrabold text-indigo-300">3) التثبيت</div>
              <p className="text-slate-300">
                اختَر بين <strong>الكتابة غيباً</strong> أو <strong>ترتيب الكلمات</strong> (أو تخطي).
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-1.5">
            <div className="font-bold text-amber-300">✂️ تقسيم الآيات الطويلة والتحكم بالمقطع</div>
            <p className="text-slate-300 leading-relaxed">
              في الآيات الطويلة يظهر لك مقطع يقف عند أقرب وقفة قرآنية. يمكنك تعديل طول المقطع
              بأزرار <strong>+</strong> و<strong>-</strong> ليتوقف عند المعنى الصحيح، وبعد حفظ كل
              جزء تربطه بما قبله حتى تكتمل الآية، ثم تؤكد بـ <strong>«نعم، حفظتها»</strong>.
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'linking-recite',
      badge: 'الخطوة 4: الربط والتسميع',
      title: 'أقوى ميزة في تسهيل: ربط الآيات والتسميع التفاعلي',
      subtitle: 'لأن أكثر ما ينساه الحافظ هو الانتقال من نهاية آية إلى بداية التي تليها',
      icon: <Link2 className="w-5 h-5 text-indigo-300" />,
      content: (
        <div className="space-y-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-950/75 border border-indigo-500/30 space-y-1.5">
            <div className="font-bold text-indigo-300">🔗 ربط الآيات بعد الحفظ</div>
            <p className="text-slate-300 leading-relaxed">
              بعد حفظ الآية التالية، تتدرب أولاً على جسر الوصل بين الآيتين (3 مرات بالنظر + 3 غيباً)،
              ثم يظهر لك <strong>أول الآية السابقة مع إخفاء نهايتها</strong> و<strong>نهاية الآية التالية مع إخفاء بدايتها</strong> لتسمّع الانتقال بينهما من ذاكرتك!
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
            <div className="font-bold text-white">أدوات المساعدة أثناء التسميع والربط:</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <span className="font-bold text-amber-300">تلميح (أول حرف / 3 حروف):</span>
                <span className="text-slate-300"> يكشف لك الكلمة التي وقفت عندها تدريجياً.</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <span className="font-bold text-amber-300">إظهار جزء (حتى الوقفة):</span>
                <span className="text-slate-300"> يكشف مقطعاً واحداً فقط حتى أقرب وقفة.</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <span className="font-bold text-emerald-300">🔊 اسمع:</span>
                <span className="text-slate-300"> يشغّل تلاوة الآية بصوت القارئ الذي اخترته.</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <span className="font-bold text-slate-200">👁️ إظهار الآية للتأكد:</span>
                <span className="text-slate-300"> يعرض النص كاملاً لتراجع صحة تسميعك.</span>
              </div>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'hard-tools',
      badge: 'الخطوة 5: معالجة الأخطاء',
      title: 'الآيات الصعبة، ✂️ الجزء الصعب، و🔗 الربط الصعب',
      subtitle: 'لا تعيد حفظ سورة كاملة بسبب جملة واحدة تتلخبط فيها',
      icon: <Scissors className="w-5 h-5 text-rose-300" />,
      content: (
        <div className="space-y-2.5 text-xs">
          <GuideRow
            pill="⚠️ غلطت فيها (1/2 ← 2/2)"
            pillClass="bg-rose-500/20 text-rose-300 border border-rose-500/40"
            desc="عند الخطأ في آية اضغط هذا الزر. إذا تكرر خطؤك فيها مرتين (حتى في يومين مختلفين) تُنقل تلقائياً لقسم الآيات الصعبة."
          />
          <GuideRow
            pill="✂️ جزء صعب"
            pillClass="bg-rose-500/15 text-rose-200 border border-rose-500/30"
            desc="في الآيات الطويلة، اضغطه واختر أول كلمة وآخر كلمة من الجملة المتشابهة أو الصعبة ليتم حفظ هذا الجزء وحده في الآيات الصعبة."
          />
          <GuideRow
            pill="🔗 ربط صعب"
            pillClass="bg-indigo-500/20 text-indigo-300 border border-indigo-500/40"
            desc="إذا كنت تحفظ الآية جيداً لكن تنسى الانتقال بينها وبين ما قبلها أو بعدها، اضغطه ليُحفظ موضع الربط وتراجعه منفرداً."
          />
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200">
            عندما تتقن الآية أو الربط الصعب <strong>3 مرات متتالية بنجاح</strong>، يمكنك إزالته من
            قسم الصعبة بثقة.
          </div>
        </div>
      ),
    },
    {
      id: 'english-stats',
      badge: 'الخطوة 6: الإنجليزي والإحصائيات',
      title: 'تعلّم الإنجليزية بذكاء وتابع تقدمك الأسبوعي والشهري',
      subtitle: 'نظام متكامل للفهم والتحدث بدون حشو نظري',
      icon: <BarChart3 className="w-5 h-5 text-indigo-300" />,
      content: (
        <div className="space-y-2.5 text-xs">
          <div className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 space-y-1.5">
            <div className="font-bold text-indigo-300 flex items-center gap-1.5">
              <Languages className="w-4 h-4" /> قسم الإنجليزي
            </div>
            <ul className="space-y-1 text-slate-300 list-disc list-inside leading-relaxed">
              <li>
                <strong>المذاكرة:</strong> تشرح لك الموقف بالمصري مع النطق العربي، وتثبتها بالكتابة 3 مرات.
              </li>
              <li>
                <strong>المراجعة الذكية:</strong> 70% عربي ← إنجليزي (لتستخدمها في الكلام)، 20% إنجليزي ← عربي، 10% إكمال جمل.
              </li>
              <li>
                <strong>فاحص الجمل بالـ AI:</strong> اكتب أي جملة في بالك وسيخبرك ماذا سيفهم الأجنبي، يصححها لك، ويسجّل أخطاءك المتكررة لتتجاوزها.
              </li>
            </ul>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 space-y-1">
            <div className="font-bold text-sky-300 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4" /> صفحة الإحصائيات
            </div>
            <p className="text-slate-300 leading-relaxed">
              تعرض لك رسماً بيانياً يومياً لأداء آخر <strong>7 أيام</strong> أو آخر{' '}
              <strong>30 يوماً</strong> مع مقارنة بالفترة السابقة، وإجمالي الآيات المحفوظة من المصحف.
            </p>
          </div>
        </div>
      ),
    },
  ];

  const cur = steps[stepIdx];
  const isLast = stepIdx === steps.length - 1;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Progress & Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-xs font-bold">
              {cur.icon}
              {cur.badge}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-400">
                {stepIdx + 1} / {steps.length}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Step progress pills */}
          <div className="grid grid-cols-7 gap-1.5">
            {steps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIdx(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIdx
                    ? 'bg-emerald-400'
                    : idx < stepIdx
                    ? 'bg-emerald-600/70'
                    : 'bg-slate-800 hover:bg-slate-700'
                }`}
                title={s.title}
              />
            ))}
          </div>

          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white">{cur.title}</h2>
            <p className="text-xs text-slate-400 mt-0.5">{cur.subtitle}</p>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">{cur.content}</div>

        {/* Footer Controls */}
        <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-xl text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            تخطي الشرح
          </button>

          <div className="flex items-center gap-2">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1"
              >
                <ChevronRight className="w-4 h-4" />
                السابق
              </button>
            )}
            {!isLast ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs sm:text-sm font-extrabold text-white flex items-center gap-1 shadow-lg shadow-indigo-600/25"
              >
                التالي
                <ChevronLeft className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs sm:text-sm font-extrabold text-white flex items-center gap-1.5 shadow-lg shadow-emerald-600/25"
              >
                <CheckCircle2 className="w-4 h-4" />
                ابدأ الاستخدام الآن
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function GuideRow({
  pill,
  pillClass,
  desc,
}: {
  pill: string;
  pillClass: string;
  desc: string;
}) {
  return (
    <div className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 space-y-1.5">
      <span className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${pillClass}`}>
        {pill}
      </span>
      <p className="text-slate-300 leading-relaxed">{desc}</p>
    </div>
  );
}

export function OnboardingHelpButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="px-2.5 sm:px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5 transition"
      title="دليل استخدام تسهيل"
    >
      <HelpCircle className="w-4 h-4" />
      <span className="hidden sm:inline">دليل الاستخدام</span>
    </button>
  );
}
