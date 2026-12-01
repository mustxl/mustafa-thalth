import { sanitizeHttpUrl } from './controlLinks';

export interface ChannelAnnouncement {
  id: string;
  message: string;
  authorName: string;
  createdAtMs: number;
}

export const ANNOUNCEMENT_MESSAGE_MAX_LENGTH = 2000;
export const ANNOUNCEMENT_AUTHOR_MAX_LENGTH = 80;
export const ANNOUNCEMENT_AUTHOR_DEFAULT = 'الأستاذ مصطفى الأعرجي';
export const ANNOUNCEMENTS_SEEN_STORAGE_KEY = 'mustafa_chem_announcements_seen_v1';
export const ANNOUNCEMENTS_CACHE_STORAGE_KEY = 'mustafa_chem_announcements_cache_v1';

/**
 * Normalizes and validates an outgoing or incoming announcement message.
 * Strips ASCII control chars (except newline/tab) and enforces 1..2000 length.
 */
export function sanitizeAnnouncementMessage(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  if (!cleaned || cleaned.length > ANNOUNCEMENT_MESSAGE_MAX_LENGTH) {
    return null;
  }
  return cleaned;
}

export function sanitizeAnnouncementAuthor(raw: unknown): string {
  if (typeof raw !== 'string') return ANNOUNCEMENT_AUTHOR_DEFAULT;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, ANNOUNCEMENT_AUTHOR_MAX_LENGTH);
  return cleaned || ANNOUNCEMENT_AUTHOR_DEFAULT;
}

export function sortAnnouncementsChronological(
  items: ChannelAnnouncement[]
): ChannelAnnouncement[] {
  return [...items].sort((a, b) => {
    if (a.createdAtMs !== b.createdAtMs) {
      return a.createdAtMs - b.createdAtMs;
    }
    return a.id.localeCompare(b.id);
  });
}

export function sanitizeAnnouncementList(input: unknown): ChannelAnnouncement[] {
  if (!Array.isArray(input)) return [];
  const valid: ChannelAnnouncement[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(rec.id) ? rec.id : '';
    const message = sanitizeAnnouncementMessage(rec.message);
    if (!id || !message) continue;
    const authorName = sanitizeAnnouncementAuthor(rec.authorName);
    const createdAtMs =
      typeof rec.createdAtMs === 'number' && Number.isFinite(rec.createdAtMs) && rec.createdAtMs > 0
        ? Math.trunc(rec.createdAtMs)
        : 0;
    valid.push({ id, message, authorName, createdAtMs });
  }
  return sortAnnouncementsChronological(valid);
}

export function countUnreadAnnouncements(
  items: ChannelAnnouncement[],
  lastSeenMs: number
): number {
  const baseline = Number.isFinite(lastSeenMs) && lastSeenMs > 0 ? lastSeenMs : 0;
  let count = 0;
  for (const item of items) {
    if (item.createdAtMs > baseline) {
      count++;
    }
  }
  return count;
}

export function getLatestAnnouncementMs(items: ChannelAnnouncement[]): number {
  let latest = 0;
  for (const item of items) {
    if (item.createdAtMs > latest) {
      latest = item.createdAtMs;
    }
  }
  return latest;
}

export function loadLastSeenAnnouncementMs(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(ANNOUNCEMENTS_SEEN_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
  } catch {
    return 0;
  }
}

export function saveLastSeenAnnouncementMs(ms: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!Number.isFinite(ms) || ms <= 0) return;
    window.localStorage.setItem(ANNOUNCEMENTS_SEEN_STORAGE_KEY, String(Math.trunc(ms)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAnnouncementsCache(): ChannelAnnouncement[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(ANNOUNCEMENTS_CACHE_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeAnnouncementList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveAnnouncementsCache(items: ChannelAnnouncement[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      ANNOUNCEMENTS_CACHE_STORAGE_KEY,
      JSON.stringify(sanitizeAnnouncementList(items))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export interface TextSegment {
  type: 'text' | 'link';
  value: string;
  href?: string;
}

const URL_TOKEN_RE = /(https?:\/\/[^\s<>"']+)/gi;

export function splitAnnouncementTextSegments(text: string): TextSegment[] {
  const parts = text.split(URL_TOKEN_RE);
  const segments: TextSegment[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (/^https?:\/\//i.test(part)) {
      const cleanHref = sanitizeHttpUrl(part);
      if (cleanHref) {
        segments.push({ type: 'link', value: part, href: cleanHref });
        continue;
      }
    }
    segments.push({ type: 'text', value: part });
  }

  return segments;
}
