import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { db } from '../db/database';
import type { DhikrItem, HardAyahItem, RecallCard, ReviewHistoryLog } from '../types/recall';

const SUPABASE_URL_KEY = 'tasheel_supabase_url';
const SUPABASE_ANON_KEY = 'tasheel_supabase_anon_key';
const LAST_SYNC_AT_KEY = 'tasheel_last_cloud_sync_at';

const SYNC_LOCAL_KEYS = [
  'smart_recall_daily_activity_v1',
  'smart_recall_quran_recited_dates_v1',
  'smart_recall_quran_mem_dates_v1',
  'smart_recall_ayah_mistakes_v1',
  'smart_recall_hard_links_v1',
  'tasheel_collapsed_hard_surahs_v1',
  'tasheel_quran_timer_state_v1',
  'smart_recall_quran_reciter_v1',
  'tasheel_pre_mem_count_v1',
  'tasheel_setup_quiz_done_v1',
] as const;

export interface SurahProgressSnapshot {
  surahNumber?: number;
  name: string;
  currentIndex: number;
  reciteIndex?: number;
  targetEndIndex: number;
  memorizedIndices?: number[];
  isMemorizedFull?: boolean;
  lastRecitedAt?: number;
}

export interface TasheelCloudPayload {
  version: 1;
  updatedAt: number;
  surahProgress: SurahProgressSnapshot[];
  hardAyahs: Omit<HardAyahItem, 'id'>[];
  dhikrs: Omit<DhikrItem, 'id'>[];
  cards: Omit<RecallCard, 'id'>[];
  logs: Omit<ReviewHistoryLog, 'id'>[];
  localPrefs: Record<string, string>;
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigSig = '';
let autoSyncTimer: number | null = null;

export function getSupabaseConfig(): { url: string; anonKey: string; fromEnv: boolean } {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';
  if (envUrl && envKey) {
    return { url: envUrl, anonKey: envKey, fromEnv: true };
  }
  try {
    const localUrl = localStorage.getItem(SUPABASE_URL_KEY)?.trim() || '';
    const localKey = localStorage.getItem(SUPABASE_ANON_KEY)?.trim() || '';
    return { url: localUrl, anonKey: localKey, fromEnv: false };
  } catch {
    return { url: '', anonKey: '', fromEnv: false };
  }
}

export function saveLocalSupabaseConfig(url: string, anonKey: string): void {
  try {
    if (url.trim()) localStorage.setItem(SUPABASE_URL_KEY, url.trim());
    else localStorage.removeItem(SUPABASE_URL_KEY);
    if (anonKey.trim()) localStorage.setItem(SUPABASE_ANON_KEY, anonKey.trim());
    else localStorage.removeItem(SUPABASE_ANON_KEY);
    cachedClient = null;
    cachedConfigSig = '';
  } catch {
    // Ignore storage errors
  }
}

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) return null;
  const sig = `${url}|${anonKey}`;
  if (!cachedClient || cachedConfigSig !== sig) {
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storageKey: 'tasheel_supabase_auth_v1',
      },
    });
    cachedConfigSig = sig;
  }
  return cachedClient;
}

export function getLastCloudSyncAt(): number | null {
  try {
    const raw = localStorage.getItem(LAST_SYNC_AT_KEY);
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

export async function buildCloudPayload(): Promise<TasheelCloudPayload> {
  const [surahs, hardAyahs, dhikrs, cards, logs] = await Promise.all([
    db.surahs.toArray(),
    db.hardAyahs.toArray(),
    db.dhikrs.toArray(),
    db.cards.toArray(),
    db.logs.toArray(),
  ]);

  const surahProgress: SurahProgressSnapshot[] = surahs
    .filter(
      (s) =>
        s.currentIndex > 0 ||
        (s.reciteIndex || 0) > 0 ||
        (s.memorizedIndices?.length || 0) > 0 ||
        Boolean(s.isMemorizedFull)
    )
    .map((s) => ({
      surahNumber: s.surahNumber,
      name: s.name,
      currentIndex: s.currentIndex,
      reciteIndex: s.reciteIndex,
      targetEndIndex: s.targetEndIndex,
      memorizedIndices: s.memorizedIndices,
      isMemorizedFull: s.isMemorizedFull,
      lastRecitedAt: s.lastRecitedAt,
    }));

  const localPrefs: Record<string, string> = {};
  for (const k of SYNC_LOCAL_KEYS) {
    try {
      const v = localStorage.getItem(k);
      if (v !== null) localPrefs[k] = v;
    } catch {
      // Ignore
    }
  }

  return {
    version: 1,
    updatedAt: Date.now(),
    surahProgress,
    hardAyahs: hardAyahs.map(({ id: _id, ...rest }) => rest),
    dhikrs: dhikrs.map(({ id: _id, ...rest }) => rest),
    cards: cards.map(({ id: _id, ...rest }) => rest),
    logs: logs.slice(-500).map(({ id: _id, ...rest }) => rest),
    localPrefs,
  };
}

export async function applyCloudPayload(payload: TasheelCloudPayload): Promise<void> {
  await db.transaction(
    'rw',
    db.surahs,
    db.hardAyahs,
    db.dhikrs,
    db.cards,
    db.logs,
    async () => {
      // Merge surah progress cleanly without duplicating the 114 surahs
      const existingSurahs = await db.surahs.toArray();
      const byNum = new Map(
        existingSurahs.filter((s) => s.surahNumber).map((s) => [s.surahNumber!, s])
      );
      const byName = new Map(existingSurahs.map((s) => [s.name, s]));

      for (const sp of payload.surahProgress || []) {
        const match = (sp.surahNumber ? byNum.get(sp.surahNumber) : undefined) || byName.get(sp.name);
        if (match?.id) {
          await db.surahs.update(match.id, {
            currentIndex: sp.currentIndex,
            reciteIndex: sp.reciteIndex,
            targetEndIndex: sp.targetEndIndex,
            memorizedIndices: sp.memorizedIndices || [],
            isMemorizedFull: sp.isMemorizedFull,
            lastRecitedAt: sp.lastRecitedAt,
          });
        }
      }

      if (Array.isArray(payload.hardAyahs)) {
        await db.hardAyahs.clear();
        if (payload.hardAyahs.length > 0) {
          await db.hardAyahs.bulkAdd(payload.hardAyahs);
        }
      }

      if (Array.isArray(payload.dhikrs) && payload.dhikrs.length > 0) {
        await db.dhikrs.clear();
        await db.dhikrs.bulkAdd(payload.dhikrs);
      }

      if (Array.isArray(payload.cards)) {
        await db.cards.clear();
        if (payload.cards.length > 0) {
          const restoredCards = payload.cards.map((c) => ({
            ...c,
            fsrsCard: {
              ...c.fsrsCard,
              due: new Date(c.fsrsCard.due),
              last_review: c.fsrsCard.last_review ? new Date(c.fsrsCard.last_review) : undefined,
            },
          }));
          await db.cards.bulkAdd(restoredCards);
        }
      }

      if (Array.isArray(payload.logs)) {
        await db.logs.clear();
        if (payload.logs.length > 0) {
          await db.logs.bulkAdd(payload.logs);
        }
      }
    }
  );

  if (payload.localPrefs) {
    for (const [k, v] of Object.entries(payload.localPrefs)) {
      try {
        localStorage.setItem(k, v);
      } catch {
        // Ignore
      }
    }
  }
}

export async function getCloudUser(): Promise<User | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  // Read locally persisted session first so reopening the app doesn't lose auth offline
  const { data: sessionData } = await client.auth.getSession();
  if (sessionData.session?.user) {
    return sessionData.session.user;
  }
  const { data } = await client.auth.getUser();
  return data.user ?? null;
}

export async function pushCloudSync(): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase غير مهيأ' };
  const user = await getCloudUser();
  if (!user) return { ok: false, error: 'غير مسجّل الدخول' };

  const payload = await buildCloudPayload();
  const { error } = await client.from('tasheel_user_state').upsert({
    user_id: user.id,
    payload,
    updated_at: new Date(payload.updatedAt).toISOString(),
  });

  if (error) return { ok: false, error: error.message };
  try {
    localStorage.setItem(LAST_SYNC_AT_KEY, String(payload.updatedAt));
  } catch {
    // Ignore
  }
  return { ok: true };
}

export async function pullCloudSync(): Promise<{
  ok: boolean;
  hasData: boolean;
  updatedAt?: number;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, hasData: false, error: 'Supabase غير مهيأ' };
  const user = await getCloudUser();
  if (!user) return { ok: false, hasData: false, error: 'غير مسجّل الدخول' };

  const { data, error } = await client
    .from('tasheel_user_state')
    .select('payload, updated_at')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) return { ok: false, hasData: false, error: error.message };
  if (!data?.payload) return { ok: true, hasData: false };

  const payload = data.payload as TasheelCloudPayload;
  await applyCloudPayload(payload);
  try {
    localStorage.setItem(LAST_SYNC_AT_KEY, String(payload.updatedAt || Date.now()));
  } catch {
    // Ignore
  }
  return { ok: true, hasData: true, updatedAt: payload.updatedAt };
}

export async function smartInitialCloudSync(): Promise<'pulled' | 'pushed' | 'none'> {
  const client = getSupabaseClient();
  if (!client) return 'none';
  const user = await getCloudUser();
  if (!user) return 'none';

  const { data, error } = await client
    .from('tasheel_user_state')
    .select('payload')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) return 'none';

  const localPayload = await buildCloudPayload();
  const localHasProgress =
    localPayload.surahProgress.length > 0 || localPayload.hardAyahs.length > 0;

  if (data?.payload) {
    const cloudPayload = data.payload as TasheelCloudPayload;
    const lastLocalSync = getLastCloudSyncAt() || 0;
    if (!localHasProgress || (cloudPayload.updatedAt || 0) > lastLocalSync) {
      await applyCloudPayload(cloudPayload);
      try {
        localStorage.setItem(LAST_SYNC_AT_KEY, String(cloudPayload.updatedAt || Date.now()));
      } catch {
        // Ignore
      }
      return 'pulled';
    }
  }

  if (localHasProgress) {
    await pushCloudSync();
    return 'pushed';
  }
  return 'none';
}

export function scheduleAutoSync(): void {
  const client = getSupabaseClient();
  if (!client) return;
  if (autoSyncTimer) window.clearTimeout(autoSyncTimer);
  autoSyncTimer = window.setTimeout(() => {
    pushCloudSync().catch(() => {});
  }, 1500);
}
