import type { CardContent, StudyMode } from '../types/recall';

interface GeminiEvaluationResult {
  score: number;
  feedback: string;
  missingPoints: string[];
}

async function callGeminiJSON<T>(
  apiKey: string,
  model: string,
  prompt: string
): Promise<T> {
  if (!apiKey.trim()) {
    throw new Error('يرجى إضافة مفتاح Gemini API في الإعدادات أولاً.');
  }

  const primaryModel =
    !model ||
    model === 'gemini-2.5-flash' ||
    model === 'gemini-2.0-flash' ||
    model === 'gemini-1.5-flash'
      ? 'gemini-3.5-flash-lite'
      : model;

  const fallbackModels = [primaryModel, 'gemini-2.5-flash-lite', 'gemini-3-flash-preview'].filter(
    (v, i, a) => a.indexOf(v) === i
  );

  let lastError = 'تعذر الاتصال بخادم الذكاء الاصطناعي.';

  for (const m of fallbackModels) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      m
    )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          throw new Error('لم يتم استلام رد من الذكاء الاصطناعي.');
        }
        return JSON.parse(rawText) as T;
      }

      const errText = await res.text();
      if (res.status === 503 || res.status === 429) {
        lastError = 'السيرفر مزدحم لحظياً، جرب مرة أخرى بعد ثوانٍ.';
        await new Promise((r) => setTimeout(r, 900));
        continue;
      }
      if (res.status === 404) {
        lastError = `الموديل ${m} غير متاح حالياً.`;
        break; // try next fallback model
      }
      throw new Error(`خطأ من Gemini API (${res.status}): ${errText.slice(0, 180)}`);
    }
  }

  throw new Error(lastError);
}

export async function generateCardsWithAI(
  apiKey: string,
  model: string,
  mode: StudyMode,
  rawText: string
): Promise<CardContent[]> {
  const schemaInstruction: Record<StudyMode, string> = {
    english: `Return a JSON array of objects with shape:
{ "mode": "english", "sentence": string, "targetWord": string, "meaningAr": string, "phonetic": string, "notes": string }
Focus on natural English sentences, accurate Arabic translation, IPA phonetic for targetWord, and concise usage notes.`,
    quran: `Return a JSON array of objects with shape:
{ "mode": "quran", "surahName": string, "ayahRange": string, "ayahText": string, "tafsirHint": string, "mutashabihat": string }
Keep exact Quranic Arabic text with tashkeel if provided.`,
    programming: `Return a JSON array of objects with shape:
{ "mode": "programming", "prompt": string (Arabic question), "language": string, "codeSnippet": string, "explanation": string (Arabic), "pitfall": string (Arabic) }`,
    general: `Return a JSON array of objects with shape:
{ "mode": "general", "question": string (Arabic), "answer": string (Arabic), "keyPoints": string, "source": string }`,
  };

  const prompt = `أنت خبير في الاسترجاع النشط (Active Recall) وتصميم البطاقات التعليمية.
حوّل النص التالي إلى 2 إلى 5 بطاقات مركزة ومختصرة تناسب وضع "${mode}".
${schemaInstruction[mode]}

النص المدخل:
"""
${rawText}
"""`;

  const result = await callGeminiJSON<CardContent[]>(apiKey, model, prompt);
  if (!Array.isArray(result)) {
    throw new Error('الذكاء الاصطناعي لم يرجع قائمة بطاقات صالحة.');
  }
  return result.map((item) => ({ ...item, mode } as CardContent));
}

export async function evaluateRecallWithAI(
  apiKey: string,
  model: string,
  expectedAnswer: string,
  userAnswer: string,
  contextPrompt: string
): Promise<GeminiEvaluationResult> {
  const prompt = `أنت مصحح ذكي لاختبارات الاسترجاع النشط (Active Recall).
السؤال أو المفهوم: ${contextPrompt}
الإجابة النموذجية: ${expectedAnswer}
إجابة الطالب: ${userAnswer}

قيّم إجابة الطالب بدقة وأعد JSON فقط بالشكل التالي:
{
  "score": number (من 0 إلى 100),
  "feedback": string (تعليق مختصر ومشجع بالعربية يوضح مدى الدقة),
  "missingPoints": string[] (النقاط الناقصة أو الأخطاء إن وجدت، أو مصفوفة فارغة)
}`;

  return callGeminiJSON<GeminiEvaluationResult>(apiKey, model, prompt);
}

export interface TutorChatMessage {
  role: 'user' | 'tutor';
  text: string;
}

export interface TutorTurnResult {
  replyEn: string;
  replyArHint: string;
  correction?: {
    hasError: boolean;
    original: string;
    corrected: string;
    explanationAr: string;
    naturalAlternative?: string;
  };
  savedMistakeTag?: string;
  suggestedChunkToUse?: string;
}

const NO_GRAMMAR_JARGON_RULE = `IMPORTANT EXPLANATION STYLE:
- NEVER use technical grammar jargon in Arabic (forbidden words: الفاعل، المفعول به، المبتدأ، الخبر، المصدر، الضمير المستتر، فعل مساعد، حرف جر، اسم موصول، حال/ظرف، مضارع تام، ماضي بسيط).
- Instead, explain in plain everyday Egyptian Arabic using concrete word-order patterns and real-life examples (e.g., "قول الأول إنت بتتكلم عن مين (زي I)، وبعدين الكلمة اللي بتعبر عن الفعل/الشعور (زي want)، وبعدين الحاجة اللي بتحصل...").
- Teach like a smart friend explaining simply, NOT like a school grammar textbook.`;

export async function callEnglishTutorWithAI(params: {
  apiKey: string;
  model: string;
  level: 'A2' | 'B1' | 'B2';
  scenario: string;
  studiedChunks: string[];
  pastMistakes: string[];
  history: TutorChatMessage[];
  userMessage: string;
}): Promise<TutorTurnResult> {
  const {
    apiKey,
    model,
    level,
    scenario,
    studiedChunks,
    pastMistakes,
    history,
    userMessage,
  } = params;

  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.text}`)
    .join('\n');

  const prompt = `You are a warm, smart, practical personal English teacher & conversation partner for an Arabic-speaking student (Egyptian Arabic friendly).
${NO_GRAMMAR_JARGON_RULE}
Student level: ${level}
Scenario: ${scenario}
Student's recently studied chunks/words (encourage or weave these in naturally): ${
    studiedChunks.slice(0, 12).join(', ') || 'General everyday English'
  }
Student's recurring past mistakes (watch out for these and help them avoid repeating them): ${
    pastMistakes.slice(-8).join(' | ') || 'None logged yet'
  }

Recent conversation:
${recentHistory || '(Starting new conversation)'}

Latest student message:
"""
${userMessage}
"""

Instructions:
1. Respond naturally in English at ${level} level (2-3 sentences max) and end with an engaging follow-up question to keep them talking.
2. Provide a brief Arabic translation/hint of your reply in "replyArHint".
3. Carefully check the student's latest message for grammar, word choice, spelling, or unnatural phrasing:
   - If there IS any mistake or awkward phrasing (or if they wrote in Arabic/mixed Arabic-English), set "correction.hasError": true, provide "corrected", a clear friendly Arabic explanation ("explanationAr") explaining WHY so they don't repeat it, and a natural native alternative ("naturalAlternative"). Also set a short 2-5 word "savedMistakeTag" (e.g. "Missing 'to' after want", "Past tense with yesterday").
   - If their message is completely correct and natural, set "correction.hasError": false (and optionally give a native upgrade in "naturalAlternative" if helpful).
4. Suggest 1 useful chunk in "suggestedChunkToUse" (preferably from their studied list or fitting the next reply) that they can try using in their next message.

Return ONLY valid JSON matching:
{
  "replyEn": string,
  "replyArHint": string,
  "correction": {
    "hasError": boolean,
    "original": string,
    "corrected": string,
    "explanationAr": string,
    "naturalAlternative": string
  },
  "savedMistakeTag": string,
  "suggestedChunkToUse": string
}`;

  return callGeminiJSON<TutorTurnResult>(apiKey, model, prompt);
}

export interface CorrectionQAItem {
  role: 'user' | 'tutor';
  text: string;
}

export async function askAboutCorrectionWithAI(params: {
  apiKey: string;
  model: string;
  original: string;
  corrected: string;
  explanationAr: string;
  qaHistory: CorrectionQAItem[];
  question: string;
}): Promise<{ answerAr: string; exampleEn?: string }> {
  const { apiKey, model, original, corrected, explanationAr, qaHistory, question } = params;

  const prev = qaHistory
    .slice(-4)
    .map((m) => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.text}`)
    .join('\n');

  const prompt = `You are a helpful, patient English teacher answering a follow-up question from an Arabic-speaking student about a specific correction (separate from the main conversation).
${NO_GRAMMAR_JARGON_RULE}

Original student sentence: "${original}"
Corrected sentence: "${corrected}"
Initial explanation: "${explanationAr}"

Previous Q&A on this correction:
${prev || '(First question)'}

Student's question:
"""
${question}
"""

Answer clearly and concisely in friendly Egyptian Arabic, explaining the grammar/usage rule simply so they never repeat the mistake, and provide 1-2 short English examples if helpful.
Return ONLY valid JSON:
{
  "answerAr": string (clear Arabic explanation),
  "exampleEn": string (optional 1-2 short English example sentences separated by " | ")
}`;

  return callGeminiJSON<{ answerAr: string; exampleEn?: string }>(apiKey, model, prompt);
}

export interface SentenceCheckResult {
  listenerUnderstandingAr: string;
  literalMeaningAr: string;
  predictedIntentAr: string;
  verdict: 'correct' | 'needs_fix' | 'can_improve';
  correctedEn: string;
  wrongExplainAr: string;
  rightExplainAr: string;
  explanationAr: string;
  mistakeTag: string;
  suggestedChunk: string;
  suggestedChunkAr: string;
  nativeAlternative: string;
  nativeAlternativeAr: string;
  tipAr: string;
}

export type SentenceToneType =
  | 'neutral'
  | 'casual'
  | 'gaming'
  | 'funny'
  | 'sarcastic'
  | 'sad'
  | 'excited'
  | 'formal';

export async function checkSentenceBeforeSendWithAI(params: {
  apiKey: string;
  model: string;
  sentenceEn?: string;
  intendedAr?: string;
  tone: SentenceToneType;
  pastMistakeCounts: Record<string, number>;
}): Promise<SentenceCheckResult> {
  const { apiKey, model, sentenceEn, intendedAr, tone, pastMistakeCounts } = params;

  const knownTags = Object.entries(pastMistakeCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([tag, cnt]) => `${tag} (${cnt}x)`)
    .join(', ');

  const toneLabel: Record<SentenceToneType, string> = {
    neutral: 'Natural everyday English',
    casual: 'Casual friendly chat with friends',
    gaming: 'Fast natural gaming voice/text chat (e.g. Valorant/Discord)',
    funny: 'Joking, playful, funny & lighthearted',
    sarcastic: 'Playful teasing, roasting, or sarcastic tone (between friends)',
    sad: 'Sad, disappointed, or upset tone',
    excited: 'Excited, happy, or enthusiastic tone',
    formal: 'Polite professional work/email English',
  };

  const hasEn = Boolean(sentenceEn?.trim());

  const prompt = hasEn
    ? `Fast, crystal-clear English sentence checker for an Arabic speaker (Egyptian Arabic friendly).
${NO_GRAMMAR_JARGON_RULE}
Tone target: ${toneLabel[tone]}
Student's English draft: "${sentenceEn!.trim()}"
Student's intended Arabic meaning: ${
        intendedAr?.trim() ? `"${intendedAr.trim()}"` : '(Not provided — predict what they meant)'
      }
Known past mistake tags: ${knownTags || 'None yet'}

Return ONLY compact JSON:
{
  "listenerUnderstandingAr": string (First: how a native listener perceives their raw English draft — clear, weird, or confusing — in Arabic),
  "literalMeaningAr": string (Exact Arabic translation of what their raw sentence literally says to a listener),
  "predictedIntentAr": string (If intended meaning wasn't given, what you predict they meant in Arabic; else brief confirmation),
  "verdict": "correct" | "needs_fix" | "can_improve",
  "correctedEn": string (Cleanest corrected English matching their intent & tone),
  "wrongExplainAr": string (Short, direct Arabic explanation of WHAT was wrong in their sentence, or "" if correct),
  "rightExplainAr": string (Short, smooth Arabic explanation of the RIGHT way and simple rule so they understand instantly),
  "explanationAr": string (1-line summary combining wrong+right),
  "mistakeTag": string (If error exists, reuse a matching tag from Known past mistake tags OR create a short 2-4 word tag; "" if verdict is "correct"),
  "suggestedChunk": string (A reusable pattern/chunk with "..." or key phrase they can reuse in other situations),
  "suggestedChunkAr": string (Arabic meaning/use case of suggestedChunk),
  "nativeAlternative": string (Complete ready-to-send natural native sentence for the selected tone),
  "nativeAlternativeAr": string (Arabic meaning of nativeAlternative),
  "tipAr": string (A concrete mental formula/trigger in Arabic so they never repeat this mistake)
}`
    : `Fast, crystal-clear Arabic-to-English coach for an Egyptian Arabic speaker who wants to say a sentence in English with a specific tone.
${NO_GRAMMAR_JARGON_RULE}
Tone target: ${toneLabel[tone]}
What the student wants to say in Arabic: "${intendedAr?.trim() || ''}"

Return ONLY compact JSON:
{
  "listenerUnderstandingAr": string (Explain in Arabic how a native speaker would feel/react to the suggested English phrasing in this ${toneLabel[tone]} tone),
  "literalMeaningAr": string (Brief confirmation of the exact meaning in Arabic),
  "predictedIntentAr": string (Same as intended meaning),
  "verdict": "correct",
  "correctedEn": string (Best clear English sentence expressing what they want in the ${toneLabel[tone]} tone),
  "wrongExplainAr": "",
  "rightExplainAr": string (Explain simply in Egyptian Arabic how to build this kind of sentence and why these words fit the ${toneLabel[tone]} tone),
  "explanationAr": string (1-line summary),
  "mistakeTag": "",
  "suggestedChunk": string (The key reusable English chunk/pattern with "..." from this sentence),
  "suggestedChunkAr": string (Arabic meaning/use case of suggestedChunk),
  "nativeAlternative": string (An even more natural/slang native way to say it in ${toneLabel[tone]} tone),
  "nativeAlternativeAr": string (Arabic meaning of nativeAlternative),
  "tipAr": string (A concrete formula/trigger in Arabic so they can say similar sentences on their own next time)
}`;

  return callGeminiJSON<SentenceCheckResult>(apiKey, model, prompt);
}

export interface MistakeDeepLesson {
  whyArabicSpeakersMakeItAr: string;
  goldenRuleAr: string;
  contrastivePairs: { wrong: string; right: string; noteAr: string }[];
  spotErrorDrills: { brokenSentence: string; fixedSentence: string; hintAr: string }[];
}

export async function generateMistakeLessonWithAI(params: {
  apiKey: string;
  model: string;
  mistakeTag: string;
  examples: { wrongEn: string; correctedEn: string }[];
}): Promise<MistakeDeepLesson> {
  const { apiKey, model, mistakeTag, examples } = params;
  const exText = examples
    .slice(-4)
    .map((e, i) => `${i + 1}. Wrong: "${e.wrongEn}" -> Right: "${e.correctedEn}"`)
    .join('\n');

  const prompt = `You are a cognitive-psychology-informed English teacher helping an Arabic speaker permanently eliminate a recurring mistake.
${NO_GRAMMAR_JARGON_RULE}
Mistake category: "${mistakeTag}"
Student's actual past errors:
${exText || '(General practice for this rule)'}

Use Contrastive Analysis (comparing Arabic interference vs English structure) and Error Discrimination drills.
Return ONLY valid JSON:
{
  "whyArabicSpeakersMakeItAr": string (Friendly Egyptian Arabic explanation of WHY their brain falls into this trap),
  "goldenRuleAr": string (1-2 ultra-clear, memorable rules or formulas so they never repeat it),
  "contrastivePairs": [
    { "wrong": string, "right": string, "noteAr": string }
  ] (exactly 3 pairs),
  "spotErrorDrills": [
    { "brokenSentence": string, "fixedSentence": string, "hintAr": string }
  ] (exactly 3 short sentences containing this exact type of mistake for the student to fix)
}`;

  return callGeminiJSON<MistakeDeepLesson>(apiKey, model, prompt);
}

export async function verifyMistakeTransferSentenceWithAI(params: {
  apiKey: string;
  model: string;
  mistakeTag: string;
  userSentence: string;
}): Promise<{ passed: boolean; feedbackAr: string; betterVersion?: string }> {
  const { apiKey, model, mistakeTag, userSentence } = params;
  const prompt = `Check if the student's new English sentence avoids their recurring mistake "${mistakeTag}" and is grammatically natural.
Student's new sentence: "${userSentence}"
Return ONLY JSON:
{
  "passed": boolean,
  "feedbackAr": string (Encouraging, specific feedback in Egyptian Arabic),
  "betterVersion": string (Optional natural polish if needed, else "")
}`;

  return callGeminiJSON<{ passed: boolean; feedbackAr: string; betterVersion?: string }>(
    apiKey,
    model,
    prompt
  );
}

export async function explainEnglishCardWithAI(params: {
  apiKey: string;
  model: string;
  englishText: string;
  currentMeaningAr: string;
  question: string;
  history: CorrectionQAItem[];
}): Promise<{ answerAr: string; examplesEn?: string[]; suggestedShortMeaningAr?: string }> {
  const { apiKey, model, englishText, currentMeaningAr, question, history } = params;
  const prev = history
    .slice(-4)
    .map((m) => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.text}`)
    .join('\n');

  const prompt = `You are a friendly Egyptian-Arabic English tutor helping a student understand an English word or chunk while studying.
${NO_GRAMMAR_JARGON_RULE}
English word/chunk: "${englishText}"
Current Arabic meaning shown on card: "${currentMeaningAr}"

Previous questions on this card:
${prev || '(First question)'}

Student's question:
"""
${question}
"""

Explain clearly in simple Egyptian Arabic:
- What it really means in everyday life
- When & how to use it (and common pitfalls if any)
- 2 short natural English examples with their Egyptian Arabic meaning
- Also provide a super clear, concise Arabic meaning/situation ("suggestedShortMeaningAr") that the student can optionally save on the card instead of the confusing one.

Return ONLY valid JSON:
{
  "answerAr": string,
  "examplesEn": string[] (1-3 short English examples),
  "suggestedShortMeaningAr": string (short clear Egyptian Arabic situation/meaning)
}`;

  return callGeminiJSON<{
    answerAr: string;
    examplesEn?: string[];
    suggestedShortMeaningAr?: string;
  }>(apiKey, model, prompt);
}

export async function generateListeningChallengeWithAI(params: {
  apiKey: string;
  model: string;
  level: 'A2' | 'B1' | 'B2';
  topic: string;
}): Promise<{ sentenceEn: string; meaningAr: string; keyPhrase: string; tipAr: string }> {
  const { apiKey, model, level, topic } = params;
  const prompt = `Generate 1 natural, realistic spoken English sentence (10-18 words) at ${level} level about "${topic}" for listening comprehension training.
${NO_GRAMMAR_JARGON_RULE}
Return ONLY valid JSON:
{
  "sentenceEn": string (natural spoken English),
  "meaningAr": string (clear Egyptian Arabic translation),
  "keyPhrase": string (the most important chunk/phrase in the sentence),
  "tipAr": string (1 short listening tip in Egyptian Arabic about how it's spoken fast)
}`;

  return callGeminiJSON<{
    sentenceEn: string;
    meaningAr: string;
    keyPhrase: string;
    tipAr: string;
  }>(apiKey, model, prompt);
}

export async function evaluateListeningWithAI(params: {
  apiKey: string;
  model: string;
  sentenceEn: string;
  expectedMeaningAr: string;
  userUnderstanding: string;
}): Promise<{ accurate: boolean; feedbackAr: string; missedPartAr: string }> {
  const { apiKey, model, sentenceEn, expectedMeaningAr, userUnderstanding } = params;
  const prompt = `Evaluate what the Arabic-speaking student understood from hearing this English sentence:
Sentence: "${sentenceEn}"
True meaning: "${expectedMeaningAr}"
What student understood: "${userUnderstanding}"
${NO_GRAMMAR_JARGON_RULE}

Return ONLY JSON:
{
  "accurate": boolean,
  "feedbackAr": string (friendly Egyptian Arabic feedback),
  "missedPartAr": string (if they missed or misheard any word/part, explain it clearly in Egyptian Arabic; else "")
}`;

  return callGeminiJSON<{ accurate: boolean; feedbackAr: string; missedPartAr: string }>(
    apiKey,
    model,
    prompt
  );
}

export async function generateSituationPromptWithAI(params: {
  apiKey: string;
  model: string;
  level: 'A2' | 'B1' | 'B2';
  topic: string;
  weakMistakes: string[];
}): Promise<{ situationAr: string; hintChunkEn: string }> {
  const { apiKey, model, level, topic, weakMistakes } = params;
  const prompt = `Create 1 short, realistic everyday situation in Egyptian Arabic (1-2 sentences) where the student needs to say something in English (${level} level, topic: "${topic}").
${
  weakMistakes.length > 0
    ? `Try to create a situation that naturally tests avoiding their recurring mistakes: ${weakMistakes
        .slice(0, 4)
        .join(', ')}`
    : ''
}
Return ONLY JSON:
{
  "situationAr": string (clear Egyptian Arabic prompt, e.g. "صاحبك اتأخر على الماتش وعايز تسأله اتأخر ليه وتقوله يلا نبدأ"),
  "hintChunkEn": string (optional 1 helpful English starter chunk like "Why are you..." or "Let's get started")
}`;

  return callGeminiJSON<{ situationAr: string; hintChunkEn: string }>(apiKey, model, prompt);
}
