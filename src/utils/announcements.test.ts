import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANNOUNCEMENT_MESSAGE_MAX_LENGTH,
  countUnreadAnnouncements,
  getLatestAnnouncementMs,
  sanitizeAnnouncementList,
  sanitizeAnnouncementMessage,
  splitAnnouncementTextSegments,
  type ChannelAnnouncement,
} from './announcements.ts';

test('sanitizeAnnouncementMessage rejects empty/oversized inputs and preserves newlines', () => {
  assert.equal(sanitizeAnnouncementMessage(''), null);
  assert.equal(sanitizeAnnouncementMessage('   \n  '), null);
  assert.equal(sanitizeAnnouncementMessage('x'.repeat(ANNOUNCEMENT_MESSAGE_MAX_LENGTH + 1)), null);
  assert.equal(
    sanitizeAnnouncementMessage('  تنبيه مهم\nالامتحان غداً الساعة 8  '),
    'تنبيه مهم\nالامتحان غداً الساعة 8'
  );
});

test('countUnreadAnnouncements counts messages newer than lastSeenMs accurately', () => {
  const list: ChannelAnnouncement[] = sanitizeAnnouncementList([
    { id: 'a2', message: 'ثاني إشعار', authorName: 'الأستاذ مصطفى الأعرجي', createdAtMs: 2000 },
    { id: 'a1', message: 'أول إشعار', authorName: 'الأستاذ مصطفى الأعرجي', createdAtMs: 1000 },
  ]);

  assert.equal(list[0].id, 'a1');
  assert.equal(list[1].id, 'a2');
  assert.equal(countUnreadAnnouncements(list, 0), 2);
  assert.equal(countUnreadAnnouncements(list, 1000), 1);
  assert.equal(countUnreadAnnouncements(list, getLatestAnnouncementMs(list)), 0);
});

test('splitAnnouncementTextSegments linkifies https URLs safely and ignores non-http schemes', () => {
  const segs = splitAnnouncementTextSegments(
    'راجعوا الدرس على https://t.me/chem_iraq ولا تنسوا javascript:alert(1)'
  );
  assert.equal(segs.some((s) => s.type === 'link' && s.href === 'https://t.me/chem_iraq'), true);
  assert.equal(segs.some((s) => s.type === 'link' && s.value.includes('javascript:')), false);
});
