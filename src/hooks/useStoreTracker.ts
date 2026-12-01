import { useCallback, useEffect, useState } from 'react';
import {
  PARIS_DEFAULT_ORIGIN,
  type CallStatus,
  type OriginPoint,
  type StoreUserState,
  type TrackerExportPayload,
} from '../types/store';
import { parseAndClassifyPhone, type ParsedPhoneResult } from '../utils/phone';

const RECORDS_STORAGE_KEY = 'ps5-radar-idf:records:v1';
const ORIGIN_STORAGE_KEY = 'ps5-radar-idf:origin:v1';
const PREFS_STORAGE_KEY = 'ps5-radar-idf:prefs:v1';

export interface TrackerPrefs {
  hideCalled: boolean;
  freePhoneOnly: boolean;
  foundOnly: boolean;
  maxDistanceKm: number;
}

const DEFAULT_PREFS: TrackerPrefs = {
  hideCalled: false,
  freePhoneOnly: false,
  foundOnly: false,
  maxDistanceKm: 80,
};

export const DEFAULT_USER_STATE: StoreUserState = {
  status: 'todo',
  notes: '',
  updatedAt: '',
};

const VALID_STATUSES: Set<CallStatus> = new Set([
  'todo',
  'called_no_stock',
  'callback_delivery',
  'found',
]);

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or private browsing — fail gracefully without breaking UI
  }
}

function sanitizeRecords(input: unknown): Record<string, StoreUserState> {
  if (!input || typeof input !== 'object') return {};
  const out: Record<string, StoreUserState> = {};

  for (const [id, val] of Object.entries(input as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const rec = val as Record<string, unknown>;
    const status = VALID_STATUSES.has(rec.status as CallStatus)
      ? (rec.status as CallStatus)
      : 'todo';
    const notes = typeof rec.notes === 'string' ? rec.notes : '';
    const updatedAt = typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString();
    const calledAt = typeof rec.calledAt === 'string' ? rec.calledAt : undefined;
    const checkedOnlineAt =
      typeof rec.checkedOnlineAt === 'string' ? rec.checkedOnlineAt : undefined;

    let customPhone: string | undefined;
    let customPhoneTel: string | undefined;
    if (typeof rec.customPhone === 'string' && rec.customPhone.trim()) {
      const checked = parseAndClassifyPhone(rec.customPhone);
      if (checked.status === 'free' && checked.display && checked.tel) {
        customPhone = checked.display;
        customPhoneTel = checked.tel;
      }
    }

    out[id] = {
      status,
      notes,
      updatedAt,
      ...(calledAt ? { calledAt } : {}),
      ...(checkedOnlineAt ? { checkedOnlineAt } : {}),
      ...(customPhone ? { customPhone, customPhoneTel } : {}),
    };
  }

  return out;
}

export function useStoreTracker() {
  const [records, setRecords] = useState<Record<string, StoreUserState>>(() =>
    sanitizeRecords(readJsonStorage<Record<string, StoreUserState>>(RECORDS_STORAGE_KEY, {})),
  );

  const [origin, setOriginState] = useState<OriginPoint>(() => {
    const stored = readJsonStorage<OriginPoint | null>(ORIGIN_STORAGE_KEY, null);
    if (
      stored &&
      typeof stored.lat === 'number' &&
      typeof stored.lon === 'number' &&
      typeof stored.label === 'string'
    ) {
      return stored;
    }
    return PARIS_DEFAULT_ORIGIN;
  });

  const [prefs, setPrefsState] = useState<TrackerPrefs>(() => {
    const stored = readJsonStorage<Partial<TrackerPrefs>>(PREFS_STORAGE_KEY, {});
    return {
      hideCalled: Boolean(stored.hideCalled),
      freePhoneOnly: Boolean(stored.freePhoneOnly),
      foundOnly: Boolean(stored.foundOnly),
      maxDistanceKm:
        typeof stored.maxDistanceKm === 'number' &&
        stored.maxDistanceKm >= 5 &&
        stored.maxDistanceKm <= 80
          ? stored.maxDistanceKm
          : 80,
    };
  });

  useEffect(() => {
    writeJsonStorage(RECORDS_STORAGE_KEY, records);
  }, [records]);

  useEffect(() => {
    writeJsonStorage(ORIGIN_STORAGE_KEY, origin);
  }, [origin]);

  useEffect(() => {
    writeJsonStorage(PREFS_STORAGE_KEY, prefs);
  }, [prefs]);

  const getStoreState = useCallback(
    (storeId: string): StoreUserState => records[storeId] ?? DEFAULT_USER_STATE,
    [records],
  );

  const setStoreStatus = useCallback((storeId: string, status: CallStatus) => {
    const now = new Date().toISOString();
    setRecords((prev) => {
      const existing = prev[storeId] ?? DEFAULT_USER_STATE;
      const next: StoreUserState = {
        ...existing,
        status,
        updatedAt: now,
        calledAt: status === 'todo' ? undefined : now,
      };
      return { ...prev, [storeId]: next };
    });
  }, []);

  const markCheckedOnline = useCallback((storeId: string) => {
    const now = new Date().toISOString();
    setRecords((prev) => {
      const existing = prev[storeId] ?? DEFAULT_USER_STATE;
      return {
        ...prev,
        [storeId]: {
          ...existing,
          checkedOnlineAt: now,
          updatedAt: now,
        },
      };
    });
  }, []);

  const setStoreNotes = useCallback((storeId: string, notes: string) => {
    const now = new Date().toISOString();
    setRecords((prev) => {
      const existing = prev[storeId] ?? DEFAULT_USER_STATE;
      return {
        ...prev,
        [storeId]: {
          ...existing,
          notes,
          updatedAt: now,
        },
      };
    });
  }, []);

  const saveCustomPhone = useCallback((storeId: string, rawInput: string): ParsedPhoneResult => {
    const parsed = parseAndClassifyPhone(rawInput);
    if (parsed.status !== 'free' || !parsed.display || !parsed.tel) {
      return parsed;
    }

    const now = new Date().toISOString();
    setRecords((prev) => {
      const existing = prev[storeId] ?? DEFAULT_USER_STATE;
      return {
        ...prev,
        [storeId]: {
          ...existing,
          customPhone: parsed.display!,
          customPhoneTel: parsed.tel!,
          updatedAt: now,
        },
      };
    });

    return parsed;
  }, []);

  const clearCustomPhone = useCallback((storeId: string) => {
    const now = new Date().toISOString();
    setRecords((prev) => {
      const existing = prev[storeId];
      if (!existing) return prev;
      const { customPhone: _cp, customPhoneTel: _ct, ...rest } = existing;
      return {
        ...prev,
        [storeId]: {
          ...rest,
          updatedAt: now,
        },
      };
    });
  }, []);

  const setOrigin = useCallback((nextOrigin: OriginPoint) => {
    setOriginState(nextOrigin);
  }, []);

  const resetOrigin = useCallback(() => {
    setOriginState(PARIS_DEFAULT_ORIGIN);
  }, []);

  const updatePrefs = useCallback((patch: Partial<TrackerPrefs>) => {
    setPrefsState((prev) => ({ ...prev, ...patch }));
  }, []);

  const exportToJson = useCallback(() => {
    const payload: TrackerExportPayload = {
      app: 'ps5-radar-idf',
      version: 1,
      exportedAt: new Date().toISOString(),
      origin,
      records,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ps5-radar-idf-backup-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [origin, records]);

  const importFromJson = useCallback(
    (rawText: string): { ok: boolean; importedCount: number; error?: string } => {
      try {
        const parsed = JSON.parse(rawText) as Partial<TrackerExportPayload> & {
          records?: Record<string, unknown>;
        };
        if (!parsed || typeof parsed !== 'object') {
          return { ok: false, importedCount: 0, error: 'Fichier JSON invalide.' };
        }

        const rawRecords = parsed.records && typeof parsed.records === 'object' ? parsed.records : parsed;
        const clean = sanitizeRecords(rawRecords);
        const count = Object.keys(clean).length;

        if (count === 0 && !parsed.origin) {
          return {
            ok: false,
            importedCount: 0,
            error: 'Aucune donnée de suivi reconnue dans ce fichier.',
          };
        }

        setRecords((prev) => ({ ...prev, ...clean }));

        if (
          parsed.origin &&
          typeof parsed.origin.lat === 'number' &&
          typeof parsed.origin.lon === 'number' &&
          typeof parsed.origin.label === 'string'
        ) {
          setOriginState(parsed.origin);
        }

        return { ok: true, importedCount: count };
      } catch {
        return { ok: false, importedCount: 0, error: 'Impossible de lire le fichier JSON.' };
      }
    },
    [],
  );

  const resetAll = useCallback(() => {
    setRecords({});
    setOriginState(PARIS_DEFAULT_ORIGIN);
    setPrefsState(DEFAULT_PREFS);
    try {
      window.localStorage.removeItem(RECORDS_STORAGE_KEY);
      window.localStorage.removeItem(ORIGIN_STORAGE_KEY);
      window.localStorage.removeItem(PREFS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  return {
    records,
    origin,
    prefs,
    getStoreState,
    setStoreStatus,
    markCheckedOnline,
    setStoreNotes,
    saveCustomPhone,
    clearCustomPhone,
    setOrigin,
    resetOrigin,
    updatePrefs,
    exportToJson,
    importFromJson,
    resetAll,
  };
}
