import fs from 'node:fs';

const DECK_LABELS = {
  everyday: 'المحادثات اليومية',
  opinions: 'الآراء والمشاعر',
  questions: 'الأسئلة والتواصل',
  work: 'الشغل والاجتماعات',
  study: 'الدراسة والتعلم',
  programming: 'البرمجة والتقنية',
  gaming: 'الجيمنج واللعب',
  anime: 'الأنمي والأفلام والقصص',
  sports: 'الرياضة والجيم والصحة',
  podcasts: 'البودكاست ومستوى B2',
  verbs: 'أهم 100 فعل أساسي',
  adjectives: 'أهم 80 صفة أساسية',
  nouns: 'أهم 150 اسم أساسي',
  adverbs: 'أهم 70 ظرف ومحادثة',
  grammar: 'الضمائر وأدوات الربط (70)',
  prepositions: 'حروف الجر والكميات (30)',
};

const harvested = JSON.parse(fs.readFileSync('E:\\smart-recall\\scripts\\harvested-pron.json', 'utf8'));
const manual418 = JSON.parse(fs.readFileSync('E:\\smart-recall\\scripts\\pron-dict.json', 'utf8'));
const PRON_MAP = { ...harvested, ...manual418 };

function toArabicSyllables(text) {
  return text
    .trim()
    .split(/\s+/)
    .map((w) => {
      if (w === '...') return '...';
      const bare = w.toLowerCase().replace(/[^a-z']/g, '');
      if (!bare) return w;
      return PRON_MAP[bare] || w;
    })
    .join(' ');
}

const WORD_USAGE_NOTES = {
  into: 'تُستخدم للحركة للداخل (مثل: دخلت إلى الغرفة - walked into the room)',
  through: 'تُستخدم للمرور عبر شيء أو بسببه (مثل: من خلال النفق - through the tunnel)',
  during: 'تُستخدم للإشارة لمدة حدث معين (مثل: أثناء الاجتماع - during the meeting)',
  between: 'بين شيئين أو شخصين فقط',
  among: 'وسط مجموعة من ثلاثة أو أكثر',
  although: 'تربط بين جملتين متناقضتين بمعنى «بالرغم من أن»',
  unless: 'شرط منفي بمعنى «إلا إذا / ما لم»',
  whether: 'للاختيار أو الشك بين احتمالين بمعنى «ما إذا / سواء»',
  beyond: 'للمكان أو المستوى الأبعد بمعنى «ما وراء / أبعد من»',
  against: 'ضد أو مستند على شيء (مثل: ضد الفكرة / مستند على الحائط)',
  the: 'أداة تعريف تُوضع قبل الاسم المحدد (تقابل «الـ» في العربية)',
  a: 'أداة نكرة قبل الاسم المفرد المعدود المبدوء بصوت ساكن',
  an: 'أداة نكرة قبل الاسم المفرد المعدود المبدوء بصوت متحرك',
};

function makeCleanMeaning(ar) {
  return ar.trim();
}

const seenChunks = new Set();
const items = [];

// 1. 600 Chunks (human-written Arabic pronunciation)
const c600 = fs.readFileSync('E:\\smart-recall\\scripts\\raw-chunks-600.txt', 'utf8');
for (const line of c600.split(/\r?\n/)) {
  if (!line.trim()) continue;
  const [cat, en, phonetic, ar] = line.split('|');
  if (!en || !ar) continue;
  const key = en.trim().toLowerCase().replace(/[.!?]+$/, '');
  if (seenChunks.has(key)) continue;
  seenChunks.add(key);
  const firstWords = en.trim().split(/\s+/).slice(0, 2).join(' ');
  const finalPron = phonetic?.trim() || toArabicSyllables(en);
  items.push({
    deckName: DECK_LABELS[cat] || cat,
    subType: 'chunk',
    sentence: en.trim(),
    meaningAr: ar.trim(),
    phonetic: finalPron,
    imageUrl: `/images/english/${cat}.svg`,
    hints: [`النطق: ${finalPron}`, `تبدأ بـ: ${firstWords}...`],
  });
}

// 2. Unique items from 400 Chunks (100% verified dictionary pronunciation)
const c400 = fs.readFileSync('E:\\smart-recall\\scripts\\raw-chunks-400.txt', 'utf8');
for (const line of c400.split(/\r?\n/)) {
  if (!line.trim()) continue;
  const [cat, en, ar] = line.split('|');
  if (!en || !ar) continue;
  const key = en.trim().toLowerCase().replace(/[.!?]+$/, '');
  if (seenChunks.has(key)) continue;
  seenChunks.add(key);
  const firstWords = en.trim().split(/\s+/).slice(0, 2).join(' ');
  const pron = toArabicSyllables(en);
  items.push({
    deckName: DECK_LABELS[cat] || cat,
    subType: 'chunk',
    sentence: en.trim(),
    meaningAr: ar.trim(),
    phonetic: pron,
    imageUrl: `/images/english/${cat}.svg`,
    hints: [`النطق: ${pron}`, `تبدأ بـ: ${firstWords}...`],
  });
}

// 3. 500 Essential Words (100% verified dictionary pronunciation)
const seenWords = new Set();
const w500 = fs.readFileSync('E:\\smart-recall\\scripts\\raw-words-500.txt', 'utf8');
for (const line of w500.split(/\r?\n/)) {
  if (!line.trim()) continue;
  const [cat, en, ar] = line.split('|');
  if (!en || !ar) continue;
  const key = en.trim().toLowerCase();
  if (seenWords.has(key)) continue;
  seenWords.add(key);
  const pron = toArabicSyllables(en);
  const usageNote = WORD_USAGE_NOTES[key];
  items.push({
    deckName: DECK_LABELS[cat] || cat,
    subType: 'word',
    sentence: en.trim(),
    targetWord: en.trim(),
    meaningAr: makeCleanMeaning(ar),
    phonetic: pron,
    notes: usageNote,
    imageUrl: `/images/english/${cat}.svg`,
    hints: [
      ...(usageNote ? [usageNote] : []),
      `النطق: ${pron}`,
      `تبدأ بحرف ${en.trim()[0].toUpperCase()} (${en.trim().length} حروف)`,
    ],
  });
}

fs.writeFileSync('E:\\smart-recall\\src\\data\\englishPack.json', JSON.stringify(items), 'utf8');
console.log('Rebuilt englishPack.json -> Total:', items.length, 'Sample You can say that again:', items.find(x => x.sentence === 'You can say that again.')?.phonetic);
