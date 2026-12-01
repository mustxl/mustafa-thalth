export interface ControlLinkSlot {
  id: number;
  url: string;
  iconDataUrl: string;
}

export const CONTROL_SLOTS_COUNT = 4;
export const CONTROL_LINKS_STORAGE_KEY = 'mustafa_chem_control_links_v1';
const MAX_ICON_DATA_URL_LENGTH = 280_000;
const SAFE_RASTER_IMAGE_DATA_URL_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function createEmptyControlSlots(): ControlLinkSlot[] {
  return Array.from({ length: CONTROL_SLOTS_COUNT }, (_, idx) => ({
    id: idx + 1,
    url: '',
    iconDataUrl: '',
  }));
}

/**
 * Normalizes and validates user-provided external URLs.
 * Allows empty string (slot cleared) or valid http(s) URLs only.
 * Rejects javascript:, data:, vbscript:, file:, or malformed URLs.
 */
export function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 2048) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isSafeImageDataUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  if (raw === '') return true;
  if (raw.length > MAX_ICON_DATA_URL_LENGTH) return false;
  return SAFE_RASTER_IMAGE_DATA_URL_RE.test(raw);
}

export function sanitizeControlSlots(input: unknown): ControlLinkSlot[] {
  const defaults = createEmptyControlSlots();
  if (!Array.isArray(input)) return defaults;

  return defaults.map((fallback, idx) => {
    const item = input[idx];
    if (!item || typeof item !== 'object') return fallback;

    const record = item as Record<string, unknown>;
    const cleanUrl = sanitizeHttpUrl(record.url);
    const cleanIcon =
      typeof record.iconDataUrl === 'string' && isSafeImageDataUrl(record.iconDataUrl)
        ? record.iconDataUrl
        : '';

    return {
      id: idx + 1,
      url: cleanUrl ?? '',
      iconDataUrl: cleanIcon,
    };
  });
}

export function loadControlLinksCache(): ControlLinkSlot[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyControlSlots();
    }
    const raw = window.localStorage.getItem(CONTROL_LINKS_STORAGE_KEY);
    if (!raw) return createEmptyControlSlots();
    return sanitizeControlSlots(JSON.parse(raw));
  } catch {
    return createEmptyControlSlots();
  }
}

export function saveControlLinksCache(slots: ControlLinkSlot[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      CONTROL_LINKS_STORAGE_KEY,
      JSON.stringify(sanitizeControlSlots(slots))
    );
  } catch {
    // Ignore storage quota errors
  }
}
