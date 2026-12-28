import Dexie, { type Table } from 'dexie';
import englishPack from '../data/englishPack.json';
import quran114 from '../data/quran114.json';
import { createNewFsrsCard } from '../engine/fsrsEngine';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type CardContent,
  type DhikrItem,
  type HardAyahItem,
  type QuranSurahDeck,
  type RecallCard,
  type ReviewHistoryLog,
  type StudyMode,
} from '../types/recall';

class SmartRecallDB extends Dexie {
  cards!: Table<RecallCard, number>;
  logs!: Table<ReviewHistoryLog, number>;
  settings!: Table<AppSettings, string>;
  dhikrs!: Table<DhikrItem, number>;
  surahs!: Table<QuranSurahDeck, number>;
  hardAyahs!: Table<HardAyahItem, number>;

  constructor() {
    super('SmartRecallDB');
    this.version(1).stores({
      cards: '++id, mode, deckName, createdAt, updatedAt',
      logs: '++id, cardId, mode, reviewedAt',
      settings: 'id',
    });
    this.version(2).stores({
      cards: '++id, mode, deckName, createdAt, updatedAt',
      logs: '++id, cardId, mode, reviewedAt',
      settings: 'id',
      dhikrs: '++id, name, createdAt',
      surahs: '++id, name, createdAt',
    });
    this.version(3).stores({
      cards: '++id, mode, deckName, createdAt, updatedAt',
      logs: '++id, cardId, mode, reviewedAt',
      settings: 'id',
      dhikrs: '++id, name, createdAt',
      surahs: '++id, name, createdAt',
      hardAyahs: '++id, surahName, addedAt',
    });
  }
}

export const db = new SmartRecallDB();

export async function getSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('default');
  if (existing) {
    return { ...DEFAULT_SETTINGS, ...existing };
  }
  await db.settings.put(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

export async function saveSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const next: AppSettings = { ...current, ...partial, id: 'default' };
  await db.settings.put(next);
  return next;
}

export async function addRecallCard(
  mode: StudyMode,
  deckName: string,
  content: CardContent,
  studied = true
): Promise<number> {
  const now = Date.now();
  const fsrsCard = createNewFsrsCard(new Date(now));
  return db.cards.add({
    mode,
    deckName: deckName.trim() || 'عام',
    content,
    studied,
    createdAt: now,
    updatedAt: now,
    fsrsCard,
  });
}

export async function seedStarterDataIfEmpty(): Promise<void> {
  const count = await db.cards.count();
  if (count === 0) {
    const now = Date.now();
    const starterCards: Omit<RecallCard, 'id'>[] = [
      {
        mode: 'english',
        deckName: 'تشانكس يومية',
        createdAt: now,
        updatedAt: now,
        fsrsCard: createNewFsrsCard(new Date(now)),
        content: {
          mode: 'english',
          subType: 'chunk',
          sentence: 'To make a long story short',
          meaningAr: 'وباختصار شديد / خلاصة القول',
          hints: ['تستخدم لاختصار قصة طويلة', 'تبدأ بـ To make a long...'],
        },
      },
      {
        mode: 'english',
        deckName: 'كلمات أساسية',
        createdAt: now,
        updatedAt: now,
        fsrsCard: createNewFsrsCard(new Date(now)),
        content: {
          mode: 'english',
          subType: 'word',
          sentence: 'Resilient',
          targetWord: 'Resilient',
          meaningAr: 'مرن / قادر على التعافي بسرعة',
          phonetic: '/rɪˈzɪl.jənt/',
          examples: [
            'She is remarkably resilient in the face of adversity.',
            'Resilient systems recover quickly from failures.',
          ],
          hints: ['صفة تعني القدرة على النهوض بعد الصعوبات', 'تبدأ بحرف R'],
        },
      },
      {
        mode: 'quran',
        deckName: 'جزء عمّ',
        createdAt: now,
        updatedAt: now,
        fsrsCard: createNewFsrsCard(new Date(now)),
        content: {
          mode: 'quran',
          surahName: 'سورة العصر',
          ayahRange: '١ - ٣',
          ayahText:
            'وَالْعَصْرِ إِنَّ الْإِنسَانَ لَفِي خُسْرٍ إِلَّا الَّذِينَ آمَنُوا وَعَمِلُوا الصَّالِحَاتِ وَتَوَاصَوْا بِالْحَقِّ وَتَوَاصَوْا بِالصَّبْرِ',
          tafsirHint: 'أربعة شروط للنجاة من الخسران: الإيمان، العمل الصالح، التواصي بالحق، التواصي بالصبر.',
          hints: ['تبدأ بالقسم بالزمان', 'تختم بالتواصي بالحق والصبر'],
        },
      },
      {
        mode: 'programming',
        deckName: 'JavaScript & React',
        createdAt: now,
        updatedAt: now,
        fsrsCard: createNewFsrsCard(new Date(now)),
        content: {
          mode: 'programming',
          prompt: 'ما الفرق بين useMemo و useCallback في React؟',
          language: 'tsx',
          codeSnippet: `const memoizedValue = useMemo(() => compute(a, b), [a, b]);\nconst memoizedFn = useCallback(() => doSomething(a), [a]);`,
          explanation:
            'useMemo تحفظ قيمة ناتجة عن دالة، بينما useCallback تحفظ مرجع الدالة نفسها لمنع إعادة إنشائها في كل render.',
          pitfall: 'الإفراط في استخدامهما دون قياس الأداء قد يزيد استهلاك الذاكرة بلا فائدة.',
          hints: ['واحدة تحفظ قيمة والأخرى تحفظ دالة'],
        },
      },
      {
        mode: 'general',
        deckName: 'علوم التعلم',
        createdAt: now,
        updatedAt: now,
        fsrsCard: createNewFsrsCard(new Date(now)),
        content: {
          mode: 'general',
          question: 'ما هو الاسترجاع النشط (Active Recall) ولماذا يتفوق على إعادة القراءة؟',
          answer:
            'هو إجبار الدماغ على استخراج المعلومة من الذاكرة دون النظر للمصدر، مما يقوي المسارات العصبية ويقلل وهم الإتقان.',
          keyPoints: 'اختبار النفس، تغذية راجعة فورية، FSRS',
          source: 'Make It Stick',
          hints: ['يعتمد على اختبار نفسك بدلاً من القراءة السلبية'],
        },
      },
    ];
    await db.cards.bulkAdd(starterCards);
  }

  const dhikrCount = await db.dhikrs.count();
  if (dhikrCount === 0) {
    const today = new Date().toISOString().slice(0, 10);
    const now = Date.now();
    await db.dhikrs.bulkAdd([
      { name: 'سبحان الله وبحمده', durationMs: 1400, totalCount: 0, todayCount: 0, lastDate: today, createdAt: now },
      { name: 'الحمد لله', durationMs: 1000, totalCount: 0, todayCount: 0, lastDate: today, createdAt: now },
      { name: 'لا إله إلا الله', durationMs: 1500, totalCount: 0, todayCount: 0, lastDate: today, createdAt: now },
      { name: 'أستغفر الله العظيم', durationMs: 1300, totalCount: 0, todayCount: 0, lastDate: today, createdAt: now },
    ]);
  }

  const existingEnglish = await db.cards.where('mode').equals('english').toArray();
  const packMap = new Map(
    (englishPack as Array<{
      deckName: string;
      subType: 'word' | 'chunk';
      sentence: string;
      targetWord?: string;
      meaningAr: string;
      phonetic?: string;
      notes?: string;
      imageUrl?: string;
      hints?: string[];
    }>).map((item) => [item.sentence.trim().toLowerCase(), item])
  );

  if (existingEnglish.length < 100) {
    const existingEnKeys = new Set(
      existingEnglish.map((c) =>
        c.content.mode === 'english' ? c.content.sentence.trim().toLowerCase() : ''
      )
    );
    const baseTime = Date.now();
    const toInsert: Omit<RecallCard, 'id'>[] = [];
    let idx = 0;
    for (const [key, item] of packMap.entries()) {
      idx++;
      if (existingEnKeys.has(key)) continue;
      toInsert.push({
        mode: 'english',
        deckName: item.deckName,
        studied: false,
        createdAt: baseTime + idx,
        updatedAt: baseTime + idx,
        fsrsCard: createNewFsrsCard(new Date(baseTime)),
        content: {
          mode: 'english',
          subType: item.subType,
          sentence: item.sentence,
          targetWord: item.targetWord,
          meaningAr: item.meaningAr,
          phonetic: item.phonetic,
          notes: item.notes,
          imageUrl: item.imageUrl,
          hints: item.hints,
        },
      });
    }
    if (toInsert.length > 0) {
      await db.cards.bulkAdd(toInsert);
    }
  } else {
    // Sync unstudied pack cards with updated situational Arabic, syllable phonetics, and SVGs
    const updates: RecallCard[] = [];
    for (const card of existingEnglish) {
      if (card.content.mode !== 'english') continue;
      const packItem = packMap.get(card.content.sentence.trim().toLowerCase());
      if (!packItem) continue;
      const needsStudiedFlag = card.studied === undefined && card.fsrsCard.reps === 0;
      const needsContentSync =
        card.content.meaningAr !== packItem.meaningAr ||
        card.content.phonetic !== packItem.phonetic ||
        card.content.imageUrl !== packItem.imageUrl;

      if (needsStudiedFlag || needsContentSync) {
        updates.push({
          ...card,
          studied: needsStudiedFlag ? false : (card.studied ?? true),
          content: {
            ...card.content,
            meaningAr: packItem.meaningAr,
            phonetic: packItem.phonetic,
            notes: packItem.notes,
            imageUrl: packItem.imageUrl,
            hints: packItem.hints,
          },
        });
      }
    }
    if (updates.length > 0) {
      await db.cards.bulkPut(updates);
    }
  }

  const existingSurahs = await db.surahs.toArray();
  const hasFull114 = existingSurahs.some((s) => s.surahNumber === 114);
  if (!hasFull114) {
    // Remove old demo Fatiha if present and seed all 114 Surahs cleanly
    const existingByName = new Map(existingSurahs.map((s) => [s.name, s]));
    const demoId = existingByName.get('سورة الفاتحة (نموذج تجريبي)')?.id;
    if (demoId) await db.surahs.delete(demoId);

    const baseTime = Date.now();
    const toInsert: Omit<QuranSurahDeck, 'id'>[] = [];
    for (const s of quran114 as { number: number; name: string; ayahs: string[] }[]) {
      const match = existingByName.get(s.name);
      if (match?.id) {
        await db.surahs.update(match.id, { surahNumber: s.number });
      } else {
        toInsert.push({
          surahNumber: s.number,
          name: s.name,
          ayahs: s.ayahs,
          currentIndex: 0,
          targetEndIndex: s.ayahs.length,
          memorizedIndices: [],
          createdAt: baseTime + s.number,
        });
      }
    }
    if (toInsert.length > 0) {
      await db.surahs.bulkAdd(toInsert);
    }
  }

  // One-time cleanup of robotic deck-level prefixes on existing English cards
  const cleanMigrationKey = 'smart_recall_clean_meanings_v2';
  if (!localStorage.getItem(cleanMigrationKey)) {
    const badPrefixes = [
      'لو عايز تعبر عن الاتجاه أو المكان أو الكمية بمعنى:',
      'لو عايز تستخدم أداة أو ضمير في الجملة بمعنى:',
      'لو عايز توضح التوقيت أو الأسلوب في كلامك بمعنى:',
      'لو عايز توصف حاجة أو شخص بأنه:',
      'لو عايز تقول الفعل:',
      'لو عايز تقول كلمة:',
    ];
    const englishCards = await db.cards.where('mode').equals('english').toArray();
    const toUpdate: RecallCard[] = [];
    for (const c of englishCards) {
      if (c.content.mode !== 'english') continue;
      let m = (c.content.meaningAr || '').trim();
      for (const p of badPrefixes) {
        if (m.startsWith(p)) {
          m = m.slice(p.length).trim();
          if (m.startsWith('«') && m.endsWith('»')) {
            m = m.slice(1, -1).trim();
          }
          toUpdate.push({
            ...c,
            content: { ...c.content, meaningAr: m },
          });
          break;
        }
      }
    }
    if (toUpdate.length > 0) {
      await db.cards.bulkPut(toUpdate);
    }
    localStorage.setItem(cleanMigrationKey, '1');
  }
}

export async function exportBackupJSON(): Promise<string> {
  const [cards, logs, settings, dhikrs, surahs] = await Promise.all([
    db.cards.toArray(),
    db.logs.toArray(),
    getSettings(),
    db.dhikrs.toArray(),
    db.surahs.toArray(),
  ]);
  return JSON.stringify(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      cards,
      logs,
      dhikrs,
      surahs,
      settings: { ...settings, geminiApiKey: '' },
    },
    null,
    2
  );
}

export async function importBackupJSON(jsonString: string): Promise<{ importedCards: number }> {
  const parsed = JSON.parse(jsonString);
  if (!parsed || !Array.isArray(parsed.cards)) {
    throw new Error('ملف النسخة الاحتياطية غير صالح.');
  }

  const sanitizedCards: RecallCard[] = parsed.cards.map((c: RecallCard) => ({
    ...c,
    id: undefined,
    fsrsCard: {
      ...c.fsrsCard,
      due: new Date(c.fsrsCard.due),
      last_review: c.fsrsCard.last_review ? new Date(c.fsrsCard.last_review) : undefined,
    },
  }));

  await db.transaction('rw', db.cards, db.dhikrs, db.surahs, async () => {
    await db.cards.bulkAdd(sanitizedCards);
    if (Array.isArray(parsed.dhikrs)) {
      await db.dhikrs.bulkAdd(parsed.dhikrs.map((d: DhikrItem) => ({ ...d, id: undefined })));
    }
    if (Array.isArray(parsed.surahs)) {
      await db.surahs.bulkAdd(parsed.surahs.map((s: QuranSurahDeck) => ({ ...s, id: undefined })));
    }
  });

  return { importedCards: sanitizedCards.length };
}
