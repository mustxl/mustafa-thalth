export const ADMIN_EMAIL = 'm2012811@gmail.com';
export const STUDENT_PORTAL_URL = 'https://mustafa-thalth.vercel.app';
export const PURCHASE_CODE_WHATSAPP_URL = 'https://wa.me/ran_st';
export const DEVICE_ID_STORAGE_KEY = 'chem3_device_id_v1';
export const PENDING_CODE_SESSION_KEY = 'chem3_pending_access_code_v1';
export const SKIPPED_CODE_UID_SESSION_KEY = 'chem3_skipped_code_uid_v1';

export const ACCESS_CODE_REGEX = /^[A-Z0-9_-]{4,64}$/;
export const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

export type AccessCodeStatus = 'unused' | 'active';

export interface AccessCodeRecord {
  code: string;
  status: AccessCodeStatus;
  uid: string | null;
  email: string | null;
  deviceId: string | null;
  createdAtMs: number;
}

export interface UserBindingRecord {
  uid: string;
  code: string;
  email: string | null;
  deviceId: string;
  boundAtMs: number;
}

export interface AccessCodeEvaluationInput {
  codeDoc: AccessCodeRecord | null;
  currentUid: string;
  currentDeviceId: string;
}

export type AccessCodeEvaluationResult =
  | { action: 'allow_active' }
  | { action: 'activate_unused' }
  | { action: 'deny'; reason: 'not_found' | 'already_bound'; message: string };

const RANDOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let memoryDeviceIdFallback: string | null = null;
let memoryPendingCodeFallback: string | null = null;

export function isAdminEmail(email: string | null | undefined): boolean {
  return typeof email === 'string' && email.trim().toLowerCase() === ADMIN_EMAIL;
}

export function canAccessHiddenAdminEntry(
  user: { email?: string | null; emailVerified?: boolean } | null | undefined
): boolean {
  return Boolean(user?.emailVerified && isAdminEmail(user.email));
}

export function normalizeAccessCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Also support pasting full student URL like https://mustafa-thalth.vercel.app/?code=CHEM3-XXXXXX
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('code=')) {
    try {
      const parsed = trimmed.startsWith('http')
        ? new URL(trimmed)
        : new URL(`https://example.com/${trimmed.replace(/^[/?]+/, '')}`);
      const param = parsed.searchParams.get('code');
      if (param) {
        return param.trim().toUpperCase();
      }
    } catch {
      const match = trimmed.match(/[?&]code=([A-Za-z0-9_-]+)/i);
      if (match?.[1]) {
        return match[1].trim().toUpperCase();
      }
    }
  }

  return trimmed.toUpperCase();
}

export function isValidAccessCodeFormat(code: string): boolean {
  return ACCESS_CODE_REGEX.test(code);
}

export function generateRandomAccessCode(length = 6): string {
  const safeLen = Math.max(4, Math.min(16, length));
  let suffix = '';

  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const bytes = new Uint8Array(safeLen);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < safeLen; i++) {
      suffix += RANDOM_CODE_ALPHABET[bytes[i] % RANDOM_CODE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < safeLen; i++) {
      suffix +=
        RANDOM_CODE_ALPHABET[Math.floor(Math.random() * RANDOM_CODE_ALPHABET.length)];
    }
  }

  return `CHEM3-${suffix}`;
}

export function buildStudentInviteLink(code: string): string {
  const normalized = normalizeAccessCode(code);
  return `${STUDENT_PORTAL_URL}/?code=${encodeURIComponent(normalized)}`;
}

export function generateDeviceId(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return `dev_${globalThis.crypto.randomUUID().replace(/-/g, '')}`;
  }
  const partA = Math.random().toString(36).slice(2, 10);
  const partB = Date.now().toString(36);
  return `dev_${partB}${partA}`;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') {
    if (!memoryDeviceIdFallback) {
      memoryDeviceIdFallback = generateDeviceId();
    }
    return memoryDeviceIdFallback;
  }

  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY)?.trim() ?? '';
    if (DEVICE_ID_REGEX.test(existing)) {
      memoryDeviceIdFallback = existing;
      return existing;
    }
    const created = memoryDeviceIdFallback && DEVICE_ID_REGEX.test(memoryDeviceIdFallback)
      ? memoryDeviceIdFallback
      : generateDeviceId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    memoryDeviceIdFallback = created;
    return created;
  } catch {
    if (!memoryDeviceIdFallback) {
      memoryDeviceIdFallback = generateDeviceId();
    }
    return memoryDeviceIdFallback;
  }
}

export function getPendingSessionCode(): string | null {
  if (typeof window === 'undefined') return memoryPendingCodeFallback;
  try {
    const stored = window.sessionStorage.getItem(PENDING_CODE_SESSION_KEY);
    if (!stored) return null;
    const clean = normalizeAccessCode(stored);
    return isValidAccessCodeFormat(clean) ? clean : null;
  } catch {
    return memoryPendingCodeFallback;
  }
}

export function setPendingSessionCode(code: string | null): void {
  const clean = code ? normalizeAccessCode(code) : '';
  const valid = clean && isValidAccessCodeFormat(clean) ? clean : null;
  memoryPendingCodeFallback = valid;
  if (typeof window === 'undefined') return;
  try {
    if (valid) {
      window.sessionStorage.setItem(PENDING_CODE_SESSION_KEY, valid);
    } else {
      window.sessionStorage.removeItem(PENDING_CODE_SESSION_KEY);
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
}

export function captureAccessCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return getPendingSessionCode();
  try {
    const params = new URLSearchParams(window.location.search);
    const rawParam = params.get('code');
    if (rawParam) {
      const normalized = normalizeAccessCode(rawParam);
      if (isValidAccessCodeFormat(normalized)) {
        setPendingSessionCode(normalized);
        return normalized;
      }
    }
  } catch {
    // Ignore URL parsing issues
  }
  return getPendingSessionCode();
}

export function evaluateAccessCodeForUser(
  input: AccessCodeEvaluationInput
): AccessCodeEvaluationResult {
  const { codeDoc, currentUid, currentDeviceId } = input;
  if (!codeDoc) {
    return {
      action: 'deny',
      reason: 'not_found',
      message: 'رمز التفعيل غير موجود أو غير صحيح. تأكد من الرابط أو الرمز وحاول مجدداً.',
    };
  }

  if (codeDoc.status === 'unused') {
    return { action: 'activate_unused' };
  }

  if (
    codeDoc.status === 'active' &&
    codeDoc.uid === currentUid &&
    codeDoc.deviceId === currentDeviceId
  ) {
    return { action: 'allow_active' };
  }

  return {
    action: 'deny',
    reason: 'already_bound',
    message: 'هذا الرابط مستعمل ومرتبط مسبقاً بحساب وجهاز آخر ولا يمكن مشاركته',
  };
}

interface MinimalSessionStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

let memorySkippedUidFallback: string | null = null;

function resolveSkipStorage(explicit?: MinimalSessionStorage | null): MinimalSessionStorage | null {
  if (explicit) return explicit;
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function hasSkippedCodeForUid(
  uid: string | null | undefined,
  explicitStorage?: MinimalSessionStorage | null
): boolean {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid) return false;
  const store = resolveSkipStorage(explicitStorage);
  if (!store) {
    return memorySkippedUidFallback === cleanUid;
  }
  try {
    return store.getItem(SKIPPED_CODE_UID_SESSION_KEY) === cleanUid;
  } catch {
    return memorySkippedUidFallback === cleanUid;
  }
}

export function markSkippedCodeForUid(
  uid: string | null | undefined,
  explicitStorage?: MinimalSessionStorage | null
): void {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid) return;
  memorySkippedUidFallback = cleanUid;
  const store = resolveSkipStorage(explicitStorage);
  if (!store) return;
  try {
    store.setItem(SKIPPED_CODE_UID_SESSION_KEY, cleanUid);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearSkippedCodeForUid(
  explicitStorage?: MinimalSessionStorage | null
): void {
  memorySkippedUidFallback = null;
  const store = resolveSkipStorage(explicitStorage);
  if (!store) return;
  try {
    store.removeItem(SKIPPED_CODE_UID_SESSION_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

