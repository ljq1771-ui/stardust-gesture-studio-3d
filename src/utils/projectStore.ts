import type { CommercialConfig } from '../types';
import { DEFAULT_COMMERCIAL_CONFIG } from '../config/shapes';

const DB_NAME = 'stardust_exhibition_pro_db';
const STORE_NAME = 'config_store';
const CONFIG_KEY = 'active_commercial_config';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadCommercialConfig(): Promise<CommercialConfig> {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(CONFIG_KEY);
      req.onsuccess = () => {
        const saved = req.result as Partial<CommercialConfig> | undefined;
        if (!saved) {
          resolve(DEFAULT_COMMERCIAL_CONFIG);
          return;
        }
        const validBg =
          saved.backgroundMode === 'velvet' ||
          saved.backgroundMode === 'ink' ||
          saved.backgroundMode === 'aurora'
            ? saved.backgroundMode
            : 'velvet';
        resolve({
          ...DEFAULT_COMMERCIAL_CONFIG,
          ...saved,
          backgroundMode: validBg,
          brand: {
            ...DEFAULT_COMMERCIAL_CONFIG.brand,
            ...(saved.brand || {}),
          },
        });
      };
      req.onerror = () => resolve(DEFAULT_COMMERCIAL_CONFIG);
    });
  } catch {
    return DEFAULT_COMMERCIAL_CONFIG;
  }
}

export async function saveCommercialConfig(config: CommercialConfig): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(config, CONFIG_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Graceful degradation if storage is blocked
  }
}

export function exportConfigJson(config: CommercialConfig): void {
  const blob = new Blob([JSON.stringify(config, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = (config.brand.title || 'client').replace(/[^\w\u4e00-\u9fa5-]/g, '_');
  a.href = url;
  a.download = `stardust-config-${slug}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function parseImportedConfig(file: File): Promise<CommercialConfig> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Partial<CommercialConfig>;
  return {
    ...DEFAULT_COMMERCIAL_CONFIG,
    ...parsed,
    brand: {
      ...DEFAULT_COMMERCIAL_CONFIG.brand,
      ...(parsed.brand || {}),
    },
  };
}
