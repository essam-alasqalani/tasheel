import fs from 'node:fs';

const dir = 'E:\\smart-recall\\public\\images\\english';
fs.mkdirSync(dir, { recursive: true });

// Rich, custom vector scene illustrations per category (no OS emoji dependency)
const scenes = {
  everyday: {
    color: '#0ea5e9',
    en: 'Everyday Life',
    ar: 'المحادثات اليومية',
    art: `<rect x="42" y="32" width="66" height="40" rx="12" fill="#0ea5e9" fill-opacity="0.25" stroke="#38bdf8" stroke-width="2"/><path d="M56 72 L48 86 L70 72" fill="#0ea5e9" fill-opacity="0.25" stroke="#38bdf8" stroke-width="2"/><circle cx="62" cy="52" r="4" fill="#e0f2fe"/><circle cx="75" cy="52" r="4" fill="#e0f2fe"/><circle cx="88" cy="52" r="4" fill="#e0f2fe"/><rect x="274" y="48" width="64" height="36" rx="10" fill="#38bdf8" fill-opacity="0.2" stroke="#7dd3fc" stroke-width="2"/><line x1="288" y1="62" x2="324" y2="62" stroke="#bae6fd" stroke-width="2.5" stroke-linecap="round"/><line x1="288" y1="71" x2="314" y2="71" stroke="#7dd3fc" stroke-width="2.5" stroke-linecap="round"/>`,
  },
  opinions: {
    color: '#8b5cf6',
    en: 'Opinions & Feelings',
    ar: 'الآراء والمشاعر',
    art: `<circle cx="72" cy="60" r="24" fill="#8b5cf6" fill-opacity="0.22" stroke="#a78bfa" stroke-width="2"/><path d="M64 84 L80 84 M66 90 L78 90" stroke="#c4b5fd" stroke-width="2.5" stroke-linecap="round"/><path d="M72 28 L72 20 M98 40 L104 34 M46 40 L40 34" stroke="#ddd6fe" stroke-width="2" stroke-linecap="round"/><path d="M305 64 C305 52, 322 52, 322 64 C322 76, 305 86, 305 86 C305 86, 288 76, 288 64 C288 52, 305 52, 305 64 Z" fill="#a78bfa" fill-opacity="0.28" stroke="#c4b5fd" stroke-width="2"/>`,
  },
  questions: {
    color: '#06b6d4',
    en: 'Questions & Social',
    ar: 'الأسئلة والتواصل',
    art: `<circle cx="70" cy="68" r="28" fill="#06b6d4" fill-opacity="0.2" stroke="#22d3ee" stroke-width="2"/><text x="70" y="79" text-anchor="middle" fill="#cffafe" font-family="sans-serif" font-size="32" font-weight="bold">?</text><circle cx="308" cy="54" r="14" fill="#22d3ee" fill-opacity="0.22" stroke="#67e8f9" stroke-width="2"/><circle cx="332" cy="78" r="14" fill="#06b6d4" fill-opacity="0.22" stroke="#22d3ee" stroke-width="2"/>`,
  },
  work: {
    color: '#3b82f6',
    en: 'Work & Meetings',
    ar: 'الشغل والاجتماعات',
    art: `<rect x="44" y="48" width="56" height="40" rx="8" fill="#3b82f6" fill-opacity="0.22" stroke="#60a5fa" stroke-width="2"/><path d="M60 48 L60 40 L84 40 L84 48" fill="none" stroke="#93c5fd" stroke-width="2"/><line x1="44" y1="64" x2="100" y2="64" stroke="#60a5fa" stroke-width="2"/><rect x="278" y="44" width="60" height="42" rx="6" fill="#3b82f6" fill-opacity="0.18" stroke="#60a5fa" stroke-width="2"/><path d="M290 74 L302 62 L312 68 L326 54" fill="none" stroke="#93c5fd" stroke-width="2.5" stroke-linecap="round"/>`,
  },
  study: {
    color: '#10b981',
    en: 'Study & Learning',
    ar: 'الدراسة والتعلم',
    art: `<path d="M44 46 L72 52 L72 90 L44 84 Z" fill="#10b981" fill-opacity="0.24" stroke="#34d399" stroke-width="2"/><path d="M100 46 L72 52 L72 90 L100 84 Z" fill="#10b981" fill-opacity="0.16" stroke="#34d399" stroke-width="2"/><polygon points="308,42 338,56 308,70 278,56" fill="#34d399" fill-opacity="0.25" stroke="#6ee7b7" stroke-width="2"/><path d="M290 64 L290 80 C290 86, 326 86, 326 80 L326 64" fill="none" stroke="#6ee7b7" stroke-width="2"/>`,
  },
  programming: {
    color: '#6366f1',
    en: 'Programming & Tech',
    ar: 'البرمجة والتقنية',
    art: `<rect x="38" y="38" width="70" height="52" rx="8" fill="#6366f1" fill-opacity="0.2" stroke="#818cf8" stroke-width="2"/><text x="73" y="70" text-anchor="middle" fill="#c7d2fe" font-family="monospace" font-size="20" font-weight="bold">&lt;/&gt;</text><rect x="276" y="44" width="62" height="44" rx="8" fill="#6366f1" fill-opacity="0.16" stroke="#818cf8" stroke-width="2"/><line x1="288" y1="58" x2="322" y2="58" stroke="#a5b4fc" stroke-width="2.5"/><line x1="288" y1="68" x2="312" y2="68" stroke="#818cf8" stroke-width="2.5"/><line x1="288" y1="78" x2="326" y2="78" stroke="#c7d2fe" stroke-width="2.5"/>`,
  },
  gaming: {
    color: '#ec4899',
    en: 'Gaming & Chat',
    ar: 'الجيمنج واللعب',
    art: `<rect x="40" y="48" width="66" height="38" rx="18" fill="#ec4899" fill-opacity="0.22" stroke="#f472b6" stroke-width="2"/><path d="M56 67 L68 67 M62 61 L62 73" stroke="#fbcfe8" stroke-width="2.5" stroke-linecap="round"/><circle cx="88" cy="63" r="3" fill="#fbcfe8"/><circle cx="94" cy="70" r="3" fill="#f472b6"/><polygon points="296,46 328,67 296,88" fill="#ec4899" fill-opacity="0.24" stroke="#f472b6" stroke-width="2"/>`,
  },
  anime: {
    color: '#f43f5e',
    en: 'Stories & Movies',
    ar: 'الأنمي والأفلام',
    art: `<rect x="42" y="42" width="64" height="48" rx="8" fill="#f43f5e" fill-opacity="0.2" stroke="#fb7185" stroke-width="2"/><polygon points="66,56 86,66 66,76" fill="#fecdd3"/><rect x="278" y="44" width="58" height="44" rx="6" fill="#f43f5e" fill-opacity="0.16" stroke="#fb7185" stroke-width="2"/><line x1="278" y1="56" x2="336" y2="56" stroke="#fb7185" stroke-width="2"/>`,
  },
  sports: {
    color: '#22c55e',
    en: 'Sports & Health',
    ar: 'الرياضة والصحة',
    art: `<rect x="42" y="54" width="10" height="28" rx="3" fill="#4ade80" fill-opacity="0.35" stroke="#4ade80" stroke-width="2"/><rect x="92" y="54" width="10" height="28" rx="3" fill="#4ade80" fill-opacity="0.35" stroke="#4ade80" stroke-width="2"/><line x1="52" y1="68" x2="92" y2="68" stroke="#86efac" stroke-width="4"/><polyline points="274,70 290,70 298,52 308,84 316,64 334,64" fill="none" stroke="#4ade80" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  podcasts: {
    color: '#f59e0b',
    en: 'Podcasts & B2',
    ar: 'البودكاست والنقاش',
    art: `<rect x="62" y="38" width="20" height="34" rx="10" fill="#f59e0b" fill-opacity="0.25" stroke="#fbbf24" stroke-width="2"/><path d="M52 64 C52 80, 92 80, 92 64 M72 80 L72 92 M60 92 L84 92" fill="none" stroke="#fcd34d" stroke-width="2" stroke-linecap="round"/><path d="M292 54 C300 46, 300 84, 292 76 M304 46 C318 36, 318 94, 304 84" fill="none" stroke="#fbbf24" stroke-width="2.5" stroke-linecap="round"/>`,
  },
  verbs: {
    color: '#38bdf8',
    en: 'Action Verbs',
    ar: 'الأفعال الأساسية',
    art: `<polygon points="74,34 54,68 70,68 64,96 92,58 74,58" fill="#38bdf8" fill-opacity="0.3" stroke="#7dd3fc" stroke-width="2"/><circle cx="308" cy="66" r="22" fill="#38bdf8" fill-opacity="0.16" stroke="#7dd3fc" stroke-width="2"/><polygon points="302,56 320,66 302,76" fill="#bae6fd"/>`,
  },
  adjectives: {
    color: '#a855f7',
    en: 'Adjectives',
    ar: 'الصفات الأساسية',
    art: `<polygon points="72,34 80,54 102,54 84,66 90,88 72,74 54,88 60,66 42,54 64,54" fill="#a855f7" fill-opacity="0.28" stroke="#c084fc" stroke-width="2"/><circle cx="298" cy="62" r="16" fill="#a855f7" fill-opacity="0.25" stroke="#c084fc" stroke-width="2"/><circle cx="318" cy="74" r="16" fill="#ec4899" fill-opacity="0.22" stroke="#f472b6" stroke-width="2"/>`,
  },
  nouns: {
    color: '#14b8a6',
    en: 'Core Nouns',
    ar: 'الأسماء الأساسية',
    art: `<polygon points="72,38 102,52 72,66 42,52" fill="#14b8a6" fill-opacity="0.28" stroke="#2dd4bf" stroke-width="2"/><polygon points="42,52 72,66 72,96 42,82" fill="#14b8a6" fill-opacity="0.18" stroke="#2dd4bf" stroke-width="2"/><polygon points="102,52 72,66 72,96 102,82" fill="#14b8a6" fill-opacity="0.12" stroke="#2dd4bf" stroke-width="2"/><rect x="282" y="48" width="48" height="36" rx="8" fill="#14b8a6" fill-opacity="0.2" stroke="#2dd4bf" stroke-width="2"/>`,
  },
  adverbs: {
    color: '#eab308',
    en: 'Adverbs & Flow',
    ar: 'الظروف والمحادثة',
    art: `<circle cx="72" cy="66" r="26" fill="#eab308" fill-opacity="0.18" stroke="#facc15" stroke-width="2"/><polygon points="72,46 80,66 72,86 64,66" fill="#fde047" fill-opacity="0.6"/><path d="M280 68 L328 68 M316 56 L328 68 L316 80" fill="none" stroke="#facc15" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  grammar: {
    color: '#fb7185',
    en: 'Connectors',
    ar: 'الضمائر والربط',
    art: `<rect x="40" y="54" width="36" height="22" rx="11" fill="none" stroke="#fda4af" stroke-width="3"/><rect x="66" y="54" width="36" height="22" rx="11" fill="none" stroke="#fb7185" stroke-width="3"/><circle cx="294" cy="65" r="10" fill="#fb7185" fill-opacity="0.3" stroke="#fda4af" stroke-width="2"/><circle cx="326" cy="65" r="10" fill="#fb7185" fill-opacity="0.3" stroke="#fda4af" stroke-width="2"/><line x1="304" y1="65" x2="316" y2="65" stroke="#fda4af" stroke-width="2"/>`,
  },
  prepositions: {
    color: '#60a5fa',
    en: 'Prepositions',
    ar: 'حروف الجر والكميات',
    art: `<path d="M72 38 C56 38, 48 50, 48 62 C48 78, 72 94, 72 94 C72 94, 96 78, 96 62 C96 50, 88 38, 72 38 Z" fill="#60a5fa" fill-opacity="0.25" stroke="#93c5fd" stroke-width="2"/><circle cx="72" cy="60" r="8" fill="#dbeafe"/><rect x="284" y="52" width="44" height="32" rx="6" fill="#60a5fa" fill-opacity="0.18" stroke="#93c5fd" stroke-width="2"/><circle cx="306" cy="68" r="7" fill="#93c5fd"/>`,
  },
};

for (const [id, c] of Object.entries(scenes)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="130" viewBox="0 0 400 130">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="${c.color}" stop-opacity="0.28"/>
    </linearGradient>
  </defs>
  <rect width="400" height="130" rx="20" fill="url(#bg)" stroke="${c.color}" stroke-opacity="0.55" stroke-width="2"/>
  ${c.art}
  <text x="200" y="64" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="18" font-weight="bold">${c.en}</text>
  <text x="200" y="92" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="13" font-weight="600">${c.ar}</text>
</svg>`;
  fs.writeFileSync(`${dir}\\${id}.svg`, svg, 'utf8');
}
console.log('Generated 16 illustrated vector SVGs.');
