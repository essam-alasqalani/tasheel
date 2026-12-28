import fs from 'node:fs';

const c600 = fs.readFileSync('E:\\smart-recall\\scripts\\raw-chunks-600.txt', 'utf8');
const harvested = {};
for (const line of c600.split(/\r?\n/)) {
  if (!line.trim()) continue;
  const [, en, pron] = line.split('|');
  if (!en || !pron) continue;
  const enWords = en.trim().split(/\s+/).map((w) => w.toLowerCase().replace(/[^a-z']/g, '')).filter(Boolean);
  const pronWords = pron.trim().split(/\s+/).filter(Boolean);
  if (enWords.length === pronWords.length) {
    for (let i = 0; i < enWords.length; i++) {
      if (!harvested[enWords[i]]) {
        harvested[enWords[i]] = pronWords[i].replace(/[؟!.،]/g, '');
      }
    }
  }
}

const pack = JSON.parse(fs.readFileSync('E:\\smart-recall\\src\\data\\englishPack.json', 'utf8'));
const allWords = new Set();
for (const item of pack) {
  for (const w of item.sentence.split(/\s+/)) {
    const clean = w.toLowerCase().replace(/[^a-z']/g, '');
    if (clean) allWords.add(clean);
  }
}

const missing = [...allWords].filter((w) => !harvested[w]).sort();
console.log('Harvested from 600:', Object.keys(harvested).length);
console.log('Total unique words:', allWords.size);
console.log('Missing count:', missing.length);
fs.writeFileSync('E:\\smart-recall\\scripts\\harvested-pron.json', JSON.stringify(harvested, null, 2), 'utf8');
fs.writeFileSync('E:\\smart-recall\\scripts\\missing-words.json', JSON.stringify(missing, null, 2), 'utf8');
