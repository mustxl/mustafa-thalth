import { MALZAMA_COVER_PAGE, MALZAMA_FIRST_PAGE, MALZAMA_LAST_PAGE, getMalzamaPageImage } from '../data/malzama/meta';

export const MALZAMA_PAGES_CACHE_NAME = 'malzama-pages-cache';
export const OFFLINE_VERIFIED_ACCESS_KEY = 'chem3_verified_access_offline_v1';
export const OFFLINE_DOWNLOAD_CONCURRENCY = 4;

export const MALZAMA_DIAGRAM_FILES = [
  'page-5.jpg',
  'page-9.jpg',
  'page-10.jpg',
  'page-12.jpg',
  'page-13.jpg',
  'page-14.jpg',
  'page-15.jpg',
  'page-16.jpg',
  'page-17.jpg',
  'page-18.jpg',
  'page-26.jpg',
  'page-29.jpg',
  'page-43.jpg',
  'page-47.jpg',
  'page-54.jpg',
  'page-89.jpg',
  'page-90.jpg',
  'page-92.jpg',
  'page-98.jpg',
  'page-99.jpg',
  'page-104.jpg',
  'page-106.jpg',
  'page-107.jpg',
  'page-109.jpg',
  'page-120.jpg',
  'page-124.jpg',
  'page-136.jpg',
  'page-137.jpg',
  'page-140.jpg',
  'page-145.jpg',
] as const;

export interface OfflineCacheStatus {
  cachedCount: number;
  totalCount: number;
  isComplete: boolean;
}

export interface OfflineDownloadProgress {
  cachedCount: number;
  totalCount: number;
  failedCount: number;
  percent: number;
}

export interface OfflineDownloadResult extends OfflineDownloadProgress {
  aborted: boolean;
  isComplete: boolean;
}

export interface OfflineVerifiedGrant {
  uid: string;
  deviceId: string;
  verifiedAtMs: number;
}

interface MinimalStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export function getMalzamaOfflineUrls(): string[] {
  const urls: string[] = [getMalzamaPageImage(MALZAMA_COVER_PAGE)];
  for (let p = MALZAMA_FIRST_PAGE; p <= MALZAMA_LAST_PAGE; p++) {
    urls.push(getMalzamaPageImage(p));
  }
  for (const file of MALZAMA_DIAGRAM_FILES) {
    urls.push(`/malzama-diagrams/${file}`);
  }
  return urls;
}

export function computeDownloadPercent(cachedCount: number, totalCount: number): number {
  if (totalCount <= 0) return 0;
  const clamped = Math.max(0, Math.min(totalCount, cachedCount));
  return Math.round((clamped / totalCount) * 100);
}

export function isCacheStorageSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.caches !== 'undefined';
}

function resolveLocalStorage(explicit?: MinimalStorage | null): MinimalStorage | null {
  if (explicit) return explicit;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function saveVerifiedOfflineGrant(
  uid: string | null | undefined,
  deviceId: string | null | undefined,
  explicitStorage?: MinimalStorage | null
): void {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  const cleanDeviceId = typeof deviceId === 'string' ? deviceId.trim() : '';
  if (!cleanUid || !cleanDeviceId) return;
  const store = resolveLocalStorage(explicitStorage);
  if (!store) return;
  const payload: OfflineVerifiedGrant = {
    uid: cleanUid,
    deviceId: cleanDeviceId,
    verifiedAtMs: Date.now(),
  };
  try {
    store.setItem(OFFLINE_VERIFIED_ACCESS_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or privacy restrictions
  }
}

export function hasVerifiedOfflineGrant(
  uid: string | null | undefined,
  deviceId: string | null | undefined,
  explicitStorage?: MinimalStorage | null
): boolean {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  const cleanDeviceId = typeof deviceId === 'string' ? deviceId.trim() : '';
  if (!cleanUid || !cleanDeviceId) return false;
  const store = resolveLocalStorage(explicitStorage);
  if (!store) return false;
  try {
    const raw = store.getItem(OFFLINE_VERIFIED_ACCESS_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<OfflineVerifiedGrant>;
    return (
      parsed?.uid === cleanUid &&
      parsed?.deviceId === cleanDeviceId &&
      typeof parsed?.verifiedAtMs === 'number' &&
      Number.isFinite(parsed.verifiedAtMs)
    );
  } catch {
    return false;
  }
}

export function clearVerifiedOfflineGrant(explicitStorage?: MinimalStorage | null): void {
  const store = resolveLocalStorage(explicitStorage);
  if (!store) return;
  try {
    store.removeItem(OFFLINE_VERIFIED_ACCESS_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

async function getCachedPathnames(cache: Cache): Promise<Set<string>> {
  const keys = await cache.keys();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pathSet = new Set<string>();
  for (const request of keys) {
    try {
      const parsed = new URL(request.url, origin || 'http://localhost');
      pathSet.add(parsed.pathname);
    } catch {
      pathSet.add(request.url);
    }
  }
  return pathSet;
}

export async function getOfflineMalzamaStatus(
  urls: string[] = getMalzamaOfflineUrls()
): Promise<OfflineCacheStatus> {
  if (!isCacheStorageSupported()) {
    return { cachedCount: 0, totalCount: urls.length, isComplete: false };
  }
  const cache = await window.caches.open(MALZAMA_PAGES_CACHE_NAME);
  const cachedPaths = await getCachedPathnames(cache);
  let cachedCount = 0;
  for (const url of urls) {
    if (cachedPaths.has(url)) {
      cachedCount += 1;
    }
  }
  return {
    cachedCount,
    totalCount: urls.length,
    isComplete: urls.length > 0 && cachedCount >= urls.length,
  };
}

export async function downloadMalzamaForOffline(options: {
  urls?: string[];
  concurrency?: number;
  signal?: AbortSignal;
  onProgress?: (progress: OfflineDownloadProgress) => void;
}): Promise<OfflineDownloadResult> {
  const urls = options.urls ?? getMalzamaOfflineUrls();
  const totalCount = urls.length;
  if (!isCacheStorageSupported()) {
    return {
      cachedCount: 0,
      totalCount,
      failedCount: totalCount,
      percent: 0,
      aborted: false,
      isComplete: false,
    };
  }

  const cache = await window.caches.open(MALZAMA_PAGES_CACHE_NAME);
  const cachedPaths = await getCachedPathnames(cache);
  const missingUrls: string[] = [];
  let cachedCount = 0;

  if (options.signal?.aborted) {
    return {
      cachedCount: 0,
      totalCount,
      failedCount: 0,
      percent: 0,
      aborted: true,
      isComplete: false,
    };
  }

  for (const url of urls) {
    if (cachedPaths.has(url)) {
      cachedCount += 1;
    } else {
      missingUrls.push(url);
    }
  }

  let failedCount = 0;
  const emit = () => {
    options.onProgress?.({
      cachedCount,
      totalCount,
      failedCount,
      percent: computeDownloadPercent(cachedCount, totalCount),
    });
  };
  emit();

  if (missingUrls.length > 0) {
    const workerCount = Math.max(
      1,
      Math.min(options.concurrency ?? OFFLINE_DOWNLOAD_CONCURRENCY, missingUrls.length)
    );
    let cursor = 0;

    const worker = async () => {
      while (cursor < missingUrls.length) {
        if (options.signal?.aborted) return;
        const idx = cursor;
        cursor += 1;
        const url = missingUrls[idx];
        try {
          const response = await fetch(url, {
            method: 'GET',
            credentials: 'same-origin',
            signal: options.signal,
          });
          if (!response.ok) {
            failedCount += 1;
          } else {
            await cache.put(url, response);
            cachedCount += 1;
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          failedCount += 1;
        }
        emit();
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  }

  const aborted = Boolean(options.signal?.aborted);
  return {
    cachedCount,
    totalCount,
    failedCount,
    percent: computeDownloadPercent(cachedCount, totalCount),
    aborted,
    isComplete: !aborted && failedCount === 0 && cachedCount >= totalCount,
  };
}

export async function clearOfflineMalzamaCache(): Promise<void> {
  if (!isCacheStorageSupported()) return;
  await window.caches.delete(MALZAMA_PAGES_CACHE_NAME);
}
