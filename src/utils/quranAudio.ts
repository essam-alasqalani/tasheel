export type QuranReciterId = 'husary' | 'minshawi' | 'dussary';

export interface QuranReciterOption {
  id: QuranReciterId;
  label: string;
  subtitle: string;
  folder: string;
}

export const QURAN_RECITERS: QuranReciterOption[] = [
  {
    id: 'husary',
    label: 'الحصري',
    subtitle: 'مرتل واضح للتعليم',
    folder: 'Husary_128kbps',
  },
  {
    id: 'minshawi',
    label: 'المنشاوي',
    subtitle: 'مجود خاشع',
    folder: 'Minshawy_Mujawwad_192kbps',
  },
  {
    id: 'dussary',
    label: 'ياسر الدوسري',
    subtitle: 'تلاوة مؤثرة',
    folder: 'Yasser_Ad-Dussary_128kbps',
  },
];

const RECITER_STORAGE_KEY = 'smart_recall_quran_reciter_v1';

export function getSavedReciter(): QuranReciterId {
  try {
    const val = localStorage.getItem(RECITER_STORAGE_KEY);
    if (val === 'husary' || val === 'minshawi' || val === 'dussary') {
      return val;
    }
  } catch {
    // ignore storage errors
  }
  return 'husary';
}

export function setSavedReciter(reciter: QuranReciterId): void {
  try {
    localStorage.setItem(RECITER_STORAGE_KEY, reciter);
  } catch {
    // ignore storage errors
  }
}

let activeAudio: HTMLAudioElement | null = null;
let repeatTimeoutId: number | null = null;
let activeSessionToken = 0;

export function getQuranAyahUrl(
  surahNumber: number,
  ayahNumber: number,
  reciter: QuranReciterId = getSavedReciter()
): string {
  const s = String(surahNumber).padStart(3, '0');
  const a = String(ayahNumber).padStart(3, '0');
  const opt = QURAN_RECITERS.find((r) => r.id === reciter) || QURAN_RECITERS[0];
  return `https://everyayah.com/data/${opt.folder}/${s}${a}.mp3`;
}

export function getHusaryAyahUrl(surahNumber: number, ayahNumber: number): string {
  return getQuranAyahUrl(surahNumber, ayahNumber, 'husary');
}

export function stopQuranAudio(): void {
  activeSessionToken++;
  if (repeatTimeoutId !== null) {
    window.clearTimeout(repeatTimeoutId);
    repeatTimeoutId = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
}

export const stopHusaryAudio = stopQuranAudio;

export interface PlayAyahRepeatOptions {
  surahNumber: number;
  ayahNumber: number;
  reciter?: QuranReciterId;
  repeatCount?: number;
  pauseMs?: number;
  startRatio?: number;
  endRatio?: number;
  onStateChange?: (playing: boolean, currentRep?: number, totalReps?: number) => void;
}

export function playQuranAyah({
  surahNumber,
  ayahNumber,
  reciter = getSavedReciter(),
  repeatCount = 1,
  pauseMs = 2800,
  startRatio,
  endRatio,
  onStateChange,
}: PlayAyahRepeatOptions): void {
  stopQuranAudio();
  const token = activeSessionToken;
  const url = getQuranAyahUrl(surahNumber, ayahNumber, reciter);
  const total = Math.max(1, repeatCount);
  const hasSegment =
    typeof startRatio === 'number' &&
    typeof endRatio === 'number' &&
    (startRatio > 0 || endRatio < 1);

  const playOnce = (rep: number) => {
    if (token !== activeSessionToken) return;
    const audio = new Audio(url);
    activeAudio = audio;
    onStateChange?.(true, rep, total);

    let segmentEndSec: number | null = null;
    let finishedSegment = false;

    const finishRep = () => {
      if (token !== activeSessionToken || finishedSegment) return;
      finishedSegment = true;
      audio.pause();
      if (activeAudio === audio) activeAudio = null;
      if (rep < total) {
        repeatTimeoutId = window.setTimeout(() => {
          repeatTimeoutId = null;
          playOnce(rep + 1);
        }, pauseMs);
      } else {
        onStateChange?.(false, total, total);
      }
    };

    if (hasSegment) {
      audio.onloadedmetadata = () => {
        if (token !== activeSessionToken) return;
        const dur = audio.duration || 0;
        if (dur > 0) {
          const sSec = Math.max(0, dur * (startRatio || 0) - ((startRatio || 0) > 0 ? 0.25 : 0));
          segmentEndSec = Math.min(dur, dur * (endRatio || 1) + 0.3);
          audio.currentTime = sSec;
        }
      };
      audio.ontimeupdate = () => {
        if (segmentEndSec !== null && audio.currentTime >= segmentEndSec) {
          finishRep();
        }
      };
    }

    audio.onended = finishRep;

    audio.onerror = () => {
      if (token !== activeSessionToken) return;
      if (activeAudio === audio) activeAudio = null;
      onStateChange?.(false);
    };

    audio.play().catch(() => {
      if (token !== activeSessionToken) return;
      if (activeAudio === audio) activeAudio = null;
      onStateChange?.(false);
    });
  };

  playOnce(1);
}

export function playHusaryAyah(
  surahNumber: number,
  ayahNumber: number,
  onStateChange?: (playing: boolean) => void
): void {
  playQuranAyah({
    surahNumber,
    ayahNumber,
    reciter: getSavedReciter(),
    repeatCount: 1,
    onStateChange: (playing) => onStateChange?.(playing),
  });
}
