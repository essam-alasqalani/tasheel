export function stripTashkeel(text: string, daggerAsAlif = false): string {
  let s = text
    // Uthmani ـٔ (tatweel + hamza above, e.g. هَنِيٓـًٔا -> هنيئا)
    .replace(/\u0640\u0654/g, 'ئ')
    // Uthmani middle-of-word ىٰ (e.g. أَلْهَىٰكُمُ -> ألهاكم) and وٰ (e.g. ٱلصَّلَوٰةِ -> الصلاة)
    .replace(/\u0649\u0670(?=[\u0621-\u064A])/g, 'ا')
    .replace(/\u0648\u0670/g, 'ا');

  if (daggerAsAlif) {
    // Convert remaining dagger-alef (e.g. ٱلْفَـٰحِشَةَ -> الفاحشة, خَـٰشِعُونَ -> خاشعون)
    s = s.replace(/\u0640?\u0670/g, 'ا');
  }

  return s
    // Remove Quranic small high rounded zero (ا۟ / و۟) and annotation marks + tashkeel
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/\u0640/g, '') // Tatweel (ـ)
    .replace(/[أإآٱ]/g, 'ا') // Including Alef Wasla (ٱ)
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function arabicWordsMatch(expectedWord: string, typedWord: string): boolean {
  const b = stripTashkeel(typedWord, false);
  const candidates = [
    stripTashkeel(expectedWord, false),
    stripTashkeel(expectedWord, true),
  ];

  for (const a of candidates) {
    if (a === b) return true;
    const aNoHamza = a.replace(/[ءئؤ]/g, '');
    const bNoHamza = b.replace(/[ءئؤ]/g, '');
    if (aNoHamza.length >= 2 && aNoHamza === bNoHamza) return true;
  }
  return false;
}

export function normalizeEnglish(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface WordDiffItem {
  word: string;
  status: 'match' | 'wrong' | 'missing';
  typed?: string;
}

export function compareRecallText(
  expected: string,
  actual: string,
  isArabic: boolean
): { items: WordDiffItem[]; accuracy: number } {
  const norm = isArabic ? stripTashkeel : normalizeEnglish;
  const expectedWords = expected
    .trim()
    .split(/\s+/)
    .filter((w) => norm(w).length > 0);
  const actualWords = actual
    .trim()
    .split(/\s+/)
    .filter((w) => norm(w).length > 0);

  let matches = 0;
  const items: WordDiffItem[] = expectedWords.map((word, idx) => {
    const typed = actualWords[idx];
    if (!typed) {
      return { word, status: 'missing' };
    }
    const isMatch = isArabic ? arabicWordsMatch(word, typed) : norm(word) === norm(typed);
    if (isMatch) {
      matches++;
      return { word, status: 'match', typed };
    }
    return { word, status: 'wrong', typed };
  });

  const accuracy =
    expectedWords.length > 0 ? Math.round((matches / expectedWords.length) * 100) : 0;
  return { items, accuracy };
}

export function createClozeSentence(sentence: string, targetWord?: string): {
  masked: string;
  answer: string;
} {
  if (targetWord && sentence.toLowerCase().includes(targetWord.toLowerCase())) {
    const regex = new RegExp(`\\b${targetWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    return {
      masked: sentence.replace(regex, '________'),
      answer: targetWord,
    };
  }
  const words = sentence.trim().split(/\s+/);
  if (words.length <= 2) {
    return { masked: '________', answer: sentence };
  }
  const longestIdx = words.reduce(
    (best, w, i) => (w.length > words[best].length ? i : best),
    0
  );
  const answer = words[longestIdx].replace(/[^\w'-]/g, '');
  const masked = words.map((w, i) => (i === longestIdx ? '________' : w)).join(' ');
  return { masked, answer };
}

export function maskQuranWords(
  ayahText: string,
  level: 'none' | 'half' | 'first-word' | 'all'
): string[] {
  const words = ayahText.trim().split(/\s+/).filter(Boolean);
  if (level === 'none') return words;
  if (level === 'first-word') {
    return words.map((w, i) => (i === 0 ? w : '••••'));
  }
  if (level === 'all') {
    return words.map(() => '••••');
  }
  // half: hide even-indexed words after the first word
  return words.map((w, i) => (i > 0 && i % 2 === 1 ? '••••' : w));
}

export function speakEnglish(text: string, rate = 0.95, audioUrl?: string): void {
  if (typeof window === 'undefined') return;
  if (audioUrl) {
    const audio = new Audio(audioUrl);
    audio.playbackRate = rate;
    audio.play().catch(() => {
      // Fallback to SpeechSynthesis if audio fails
      speakEnglish(text, rate);
    });
    return;
  }
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = rate;

  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    const preferred =
      voices.find((v) => v.lang.startsWith('en') && /natural|online|aria|jenny|guy|google/i.test(v.name)) ||
      voices.find((v) => v.lang.startsWith('en-US')) ||
      voices.find((v) => v.lang.startsWith('en'));
    if (preferred) utterance.voice = preferred;
  }

  window.speechSynthesis.speak(utterance);
}
