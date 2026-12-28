const WORD_PHONETIC_MAP: Record<string, string> = {
  i: 'آي',
  "i'm": 'آيم',
  im: 'آيم',
  "i've": 'آيف',
  "i'll": 'آيل',
  "i'd": 'آيد',
  you: 'يو',
  "you're": 'يور',
  "you've": 'يوڤ',
  "you'll": 'يول',
  your: 'يور',
  he: 'هي',
  "he's": 'هيز',
  she: 'شي',
  "she's": 'شيز',
  it: 'إت',
  "it's": 'إتس',
  its: 'إتس',
  we: 'وي',
  "we're": 'وير',
  "we've": 'ويڤ',
  they: 'ذاي',
  "they're": 'ذير',
  their: 'ذير',
  them: 'ذِم',
  me: 'مي',
  my: 'ماي',
  his: 'هيز',
  her: 'هير',
  our: 'آور',
  us: 'أَس',
  a: 'أَ',
  an: 'أن',
  the: 'ذَ',
  this: 'ذِس',
  that: 'ذات',
  "that's": 'ذاتس',
  these: 'ذيز',
  those: 'ذوز',
  is: 'إز',
  are: 'آر',
  am: 'آم',
  was: 'واز',
  were: 'وير',
  be: 'بي',
  been: 'بِن',
  being: 'بي-ينج',
  do: 'دو',
  does: 'داز',
  did: 'دِد',
  done: 'دَن',
  doing: 'دو-ينج',
  "don't": 'دونت',
  "doesn't": 'دازِنت',
  "didn't": 'ديدِنت',
  have: 'هاف',
  has: 'هاز',
  had: 'هاد',
  "haven't": 'هافِنت',
  "hasn't": 'هازِنت',
  can: 'كان',
  "can't": 'كانت',
  could: 'كود',
  "couldn't": 'كودِنت',
  will: 'وِل',
  "won't": 'وونت',
  would: 'وود',
  "wouldn't": 'وودِنت',
  should: 'شُد',
  "shouldn't": 'شُدِنت',
  may: 'ماي',
  might: 'مايت',
  must: 'مَست',
  what: 'وات',
  "what's": 'واتس',
  where: 'وير',
  when: 'وِن',
  why: 'واي',
  who: 'هو',
  how: 'هاو',
  "how's": 'هاوز',
  which: 'وِتش',
  any: 'إني',
  some: 'سَم',
  many: 'مِني',
  much: 'مَتش',
  more: 'مور',
  most: 'موست',
  all: 'أول',
  no: 'نو',
  not: 'نوت',
  yes: 'يِس',
  in: 'إن',
  on: 'أون',
  at: 'أت',
  to: 'تو',
  from: 'فرَم',
  for: 'فور',
  with: 'وِذ',
  without: 'وِ-ذاوت',
  about: 'أ-باوت',
  of: 'أُف',
  by: 'باي',
  into: 'إن-تو',
  onto: 'أون-تو',
  out: 'آوت',
  up: 'أپ',
  down: 'داون',
  over: 'أو-ڤَر',
  under: 'أن-دَر',
  between: 'بِت-وين',
  through: 'ثرو',
  before: 'بِ-فور',
  after: 'آف-تَر',
  during: 'ديو-رينج',
  until: 'أن-تِل',
  since: 'سِنس',
  while: 'وايل',
  because: 'بي-كوز',
  if: 'إف',
  so: 'سو',
  but: 'بَت',
  and: 'أند',
  or: 'أور',
  as: 'أز',
  than: 'ذان',
  then: 'ذِن',
  now: 'ناو',
  here: 'هير',
  there: 'ذير',
  "there's": 'ذيرز',
  very: 'ڤيري',
  really: 'ريلي',
  just: 'جَست',
  only: 'أونلي',
  also: 'أولسو',
  too: 'تو',
  already: 'أول-ريدي',
  still: 'ستِل',
  never: 'ني-ڤَر',
  always: 'أول-ويز',
  often: 'أوفِن',
  sometimes: 'سَم-تايمز',
  usually: 'يو-جوالي',
  again: 'أ-جين',
  ever: 'إي-ڤَر',
  even: 'إي-ڤِن',
  want: 'وونت',
  need: 'نيد',
  like: 'لايك',
  love: 'لَڤ',
  feel: 'فيل',
  think: 'ثينك',
  know: 'نو',
  understand: 'أن-دَر-ستاند',
  mean: 'مين',
  say: 'ساي',
  said: 'سِد',
  tell: 'تِل',
  talk: 'توك',
  speak: 'سپيك',
  ask: 'آسك',
  answer: 'آن-سَر',
  help: 'هِلپ',
  make: 'ميك',
  made: 'ميد',
  get: 'جِت',
  got: 'جات',
  go: 'جو',
  going: 'جو-ينج',
  gonna: 'جونا',
  wanna: 'وونا',
  come: 'كَم',
  came: 'كيم',
  take: 'تيك',
  took: 'توك',
  give: 'جيف',
  gave: 'جيف',
  find: 'فايند',
  found: 'فاوند',
  look: 'لوك',
  see: 'سي',
  saw: 'سو',
  watch: 'واتش',
  hear: 'هير',
  listen: 'لِسِن',
  try: 'تراي',
  use: 'يوز',
  work: 'وِرك',
  play: 'پلاي',
  start: 'ستارت',
  stop: 'ستاپ',
  keep: 'كيپ',
  let: 'لِت',
  "let's": 'لِتس',
  put: 'پُت',
  show: 'شو',
  turn: 'تيرن',
  happen: 'ها-پِن',
  happened: 'ها-پِند',
  sure: 'شور',
  right: 'رايت',
  wrong: 'رونج',
  good: 'جود',
  better: 'بِ-تَر',
  best: 'بِست',
  bad: 'باد',
  new: 'نيو',
  old: 'أولد',
  big: 'بِج',
  small: 'سمول',
  long: 'لونج',
  short: 'شورت',
  high: 'هاي',
  low: 'لو',
  easy: 'إيزي',
  hard: 'هارْد',
  fast: 'فاست',
  slow: 'سلو',
  late: 'ليت',
  early: 'إيرلي',
  ready: 'رِدي',
  busy: 'بيزي',
  free: 'فري',
  time: 'تايم',
  day: 'داي',
  today: 'تو-داي',
  tomorrow: 'تو-مارو',
  yesterday: 'يِس-تَر-داي',
  tonight: 'تو-نايت',
  week: 'ويك',
  way: 'واي',
  thing: 'ثينج',
  things: 'ثينجز',
  something: 'سَم-ثينج',
  anything: 'إني-ثينج',
  nothing: 'نَ-ثينج',
  everything: 'إڤ-ري-ثينج',
  someone: 'سَم-وَن',
  anyone: 'إني-وَن',
  everyone: 'إڤ-ري-وَن',
  people: 'پي-پُل',
  friend: 'فرِند',
  friends: 'فرِندز',
  guys: 'جايز',
  idea: 'آي-ديا',
  ideas: 'آي-دياز',
  question: 'كويس-تشن',
  problem: 'پراب-لِم',
  example: 'إج-زام-پُل',
  architecture: 'آر-كي-تيك-تشر',
  sorry: 'ساري',
  please: 'پليز',
  thanks: 'ثانكس',
  thank: 'ثانك',
  okay: 'أو-كي',
  ok: 'أو-كي',
  actually: 'آك-تشو-الي',
  probably: 'پراب-أب-لي',
  maybe: 'ماي-بي',
  definitely: 'دِ-فِ-نِت-لي',
  especially: 'إس-پِ-شَلي',
  situation: 'سِت-شو-اي-شَن',
  opinion: 'أ-پين-يَن',
  experience: 'إكس-پي-ري-أنس',
  important: 'إم-پور-تَنت',
  different: 'دِف-رَنت',
  possible: 'پا-سِ-بُل',
  enough: 'إ-نَف',
};

function transliterateWordToArabic(rawWord: string): string {
  const cleaned = rawWord.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, '');
  if (!cleaned) return '';
  if (WORD_PHONETIC_MAP[cleaned]) return WORD_PHONETIC_MAP[cleaned];

  let w = cleaned;
  // Common endings & digraphs
  w = w
    .replace(/tion$/g, 'شَن')
    .replace(/sion$/g, 'جَن')
    .replace(/ness$/g, 'نِس')
    .replace(/ment$/g, 'مِنت')
    .replace(/able$/g, 'أَبُل')
    .replace(/ible$/g, 'إبُل')
    .replace(/ing$/g, 'ينج')
    .replace(/igh/g, 'آي')
    .replace(/ough/g, 'أو')
    .replace(/ph/g, 'ف')
    .replace(/sh/g, 'ش')
    .replace(/ch/g, 'تش')
    .replace(/th/g, 'ث')
    .replace(/wh/g, 'و')
    .replace(/qu/g, 'كو')
    .replace(/ck/g, 'ك')
    .replace(/ee/g, 'ي')
    .replace(/ea/g, 'ي')
    .replace(/oo/g, 'و')
    .replace(/ou/g, 'آو')
    .replace(/ow/g, 'او')
    .replace(/ai/g, 'أي')
    .replace(/ay/g, 'أي')
    .replace(/ar/g, 'آر')
    .replace(/er$/g, 'َر')
    .replace(/or$/g, 'ور')
    .replace(/e$/g, '');

  const charMap: Record<string, string> = {
    a: 'ا',
    b: 'ب',
    c: 'ك',
    d: 'د',
    e: 'ي',
    f: 'ف',
    g: 'ج',
    h: 'ه',
    i: 'ي',
    j: 'ج',
    k: 'ك',
    l: 'ل',
    m: 'م',
    n: 'ن',
    o: 'و',
    p: 'پ',
    r: 'ر',
    s: 'س',
    t: 'ت',
    u: 'أ',
    v: 'ڤ',
    w: 'و',
    x: 'كس',
    y: 'ي',
    z: 'ز',
    "'": '',
  };

  let out = '';
  for (const ch of w) {
    out += charMap[ch] !== undefined ? charMap[ch] : ch;
  }

  // Split long transliterated words (>= 7 chars) into readable chunks with hyphens
  if (cleaned.length >= 8 && !out.includes('-') && out.length >= 6) {
    const parts: string[] = [];
    for (let i = 0; i < out.length; i += 3) {
      parts.push(out.slice(i, i + 3));
    }
    return parts.join('-');
  }

  return out;
}

/**
 * Returns Arabic phonetic transcription for an English word or sentence.
 * Uses existingPhonetic if provided, otherwise generates readable Arabic phonetics
 * (splitting long words into syllables with hyphens).
 */
export function getArabicPhonetic(englishText: string, existingPhonetic?: string): string {
  if (existingPhonetic && existingPhonetic.trim()) {
    return existingPhonetic.trim();
  }
  const tokens = englishText
    .replace(/\.\.\./g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return '';

  const converted = tokens.map(transliterateWordToArabic).filter(Boolean);
  return converted.join(' ');
}
