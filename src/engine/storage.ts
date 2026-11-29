import { openDB, type IDBPDatabase } from 'idb';
import type { ApiConfig, ConceptProgress, KnowledgePack, VRChargeState } from '../types';

const DB_NAME = 'stepflow-db';
const DB_VERSION = 1;

interface StepFlowDB {
  progress: {
    key: string; // packId
    value: Record<string, ConceptProgress>;
  };
  customPacks: {
    key: string; // packId
    value: KnowledgePack;
  };
  settings: {
    key: string;
    value: unknown;
  };
}

let dbPromise: Promise<IDBPDatabase<StepFlowDB>> | null = null;

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<StepFlowDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('progress')) {
          db.createObjectStore('progress');
        }
        if (!db.objectStoreNames.contains('customPacks')) {
          db.createObjectStore('customPacks');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
      },
    });
  }
  return dbPromise;
}

export async function loadPackProgress(packId: string): Promise<Record<string, ConceptProgress> | null> {
  try {
    const db = await getDB();
    const data = await db.get('progress', packId);
    return data ?? null;
  } catch {
    return null;
  }
}

export async function savePackProgress(packId: string, progress: Record<string, ConceptProgress>): Promise<void> {
  try {
    const db = await getDB();
    await db.put('progress', progress, packId);
  } catch {
    // Graceful no-op in restricted browsing modes
  }
}

export async function clearPackProgress(packId: string): Promise<void> {
  try {
    const db = await getDB();
    await db.delete('progress', packId);
  } catch {
    // no-op
  }
}

export async function loadCustomPacks(): Promise<KnowledgePack[]> {
  try {
    const db = await getDB();
    return await db.getAll('customPacks');
  } catch {
    return [];
  }
}

export async function saveCustomPack(pack: KnowledgePack): Promise<void> {
  try {
    const db = await getDB();
    await db.put('customPacks', pack, pack.id);
  } catch {
    // no-op
  }
}

export async function deleteCustomPack(packId: string): Promise<void> {
  try {
    const db = await getDB();
    await db.delete('customPacks', packId);
    await db.delete('progress', packId);
  } catch {
    // no-op
  }
}

export async function loadSetting<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = await getDB();
    const val = await db.get('settings', key);
    return (val as T | undefined) ?? fallback;
  } catch {
    return fallback;
  }
}

export async function saveSetting<T>(key: string, value: T): Promise<void> {
  try {
    const db = await getDB();
    await db.put('settings', value, key);
  } catch {
    // no-op
  }
}

export const DEFAULT_API_CONFIG: ApiConfig = {
  provider: 'deepseek',
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  enabled: false,
};

export const DEFAULT_VR_CHARGE: VRChargeState = {
  current: 0,
  target: 5,
  totalBursts: 0,
  comboStreak: 0,
};
