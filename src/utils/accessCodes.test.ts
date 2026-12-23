import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CODE_LOCKOUT_DURATION_MS,
  MAX_CODE_ATTEMPTS,
  PURCHASE_CODE_WHATSAPP_URL,
  SKIPPED_CODE_UID_SESSION_KEY,
  buildStudentInviteLink,
  canAccessHiddenAdminEntry,
  clearCodeAttemptLockout,
  clearSkippedCodeForUid,
  evaluateAccessCodeForUser,
  formatCodeLockoutMessage,
  formatRemainingLockoutCountdown,
  generateDeviceId,
  generateRandomAccessCode,
  getCodeAttemptLockoutState,
  hasSkippedCodeForUid,
  isAdminEmail,
  isValidAccessCodeFormat,
  markSkippedCodeForUid,
  normalizeAccessCode,
  recordFailedCodeAttempt,
  type AccessCodeRecord,
} from './accessCodes.ts';

test('generateRandomAccessCode produces CHEM3-XXXXXX format matching Firestore ID rules', () => {
  for (let i = 0; i < 10; i++) {
    const code = generateRandomAccessCode();
    assert.match(code, /^CHEM3-[A-Z0-9]{6}$/);
    assert.equal(isValidAccessCodeFormat(code), true);
  }
});

test('normalizeAccessCode handles direct codes, whitespace, lowercase, and full invite URLs', () => {
  assert.equal(normalizeAccessCode('  chem3-ab12cd  '), 'CHEM3-AB12CD');
  assert.equal(
    normalizeAccessCode('https://mustafa-thalth.vercel.app/?code=chem3-xy99zt'),
    'CHEM3-XY99ZT'
  );
  assert.equal(buildStudentInviteLink('chem3-xy99zt'), 'https://mustafa-thalth.vercel.app/?code=CHEM3-XY99ZT');
  assert.equal(PURCHASE_CODE_WHATSAPP_URL, 'https://wa.me/ran_st');
});

test('isAdminEmail identifies administrator account case-insensitively', () => {
  assert.equal(isAdminEmail('m2012811@gmail.com'), true);
  assert.equal(isAdminEmail('  M2012811@GMAIL.COM '), true);
  assert.equal(isAdminEmail('student@gmail.com'), false);
  assert.equal(isAdminEmail(null), false);
});

test('canAccessHiddenAdminEntry allows only verified admin email', () => {
  assert.equal(canAccessHiddenAdminEntry(null), false);
  assert.equal(
    canAccessHiddenAdminEntry({ email: 'student@gmail.com', emailVerified: true }),
    false
  );
  assert.equal(
    canAccessHiddenAdminEntry({ email: 'm2012811@gmail.com', emailVerified: false }),
    false
  );
  assert.equal(
    canAccessHiddenAdminEntry({ email: '  M2012811@gmail.com ', emailVerified: true }),
    true
  );
});

test('evaluateAccessCodeForUser activates unused codes, allows matching account+device, and blocks mismatched uid or deviceId', () => {
  const unused: AccessCodeRecord = {
    code: 'CHEM3-TEST01',
    status: 'unused',
    uid: null,
    email: null,
    deviceId: null,
    createdAtMs: 1000,
  };
  assert.deepEqual(
    evaluateAccessCodeForUser({
      codeDoc: unused,
      currentUid: 'uid-student-1',
      currentDeviceId: 'dev_abc1234567',
    }),
    { action: 'activate_unused' }
  );

  const active: AccessCodeRecord = {
    code: 'CHEM3-TEST01',
    status: 'active',
    uid: 'uid-student-1',
    email: 'student1@gmail.com',
    deviceId: 'dev_abc1234567',
    createdAtMs: 1000,
  };

  // Same account + same device -> allowed
  assert.deepEqual(
    evaluateAccessCodeForUser({
      codeDoc: active,
      currentUid: 'uid-student-1',
      currentDeviceId: 'dev_abc1234567',
    }),
    { action: 'allow_active' }
  );

  // Different Google account -> denied with Arabic warning
  const diffUid = evaluateAccessCodeForUser({
    codeDoc: active,
    currentUid: 'uid-student-2',
    currentDeviceId: 'dev_abc1234567',
  });
  assert.equal(diffUid.action, 'deny');
  if (diffUid.action === 'deny') {
    assert.equal(diffUid.reason, 'already_bound');
    assert.match(diffUid.message, /مرتبط مسبقاً بحساب وجهاز آخر/);
  }

  // Same Google account but different phone/browser deviceId -> denied
  const diffDevice = evaluateAccessCodeForUser({
    codeDoc: active,
    currentUid: 'uid-student-1',
    currentDeviceId: 'dev_otherphone99',
  });
  assert.equal(diffDevice.action, 'deny');
  if (diffDevice.action === 'deny') {
    assert.equal(diffDevice.reason, 'already_bound');
  }

  // Non-existent code -> denied not_found
  const missing = evaluateAccessCodeForUser({
    codeDoc: null,
    currentUid: 'uid-student-1',
    currentDeviceId: 'dev_abc1234567',
  });
  assert.equal(missing.action, 'deny');
  if (missing.action === 'deny') {
    assert.equal(missing.reason, 'not_found');
  }

  assert.match(generateDeviceId(), /^dev_[a-zA-Z0-9_-]{8,}$/);
});

test('skip-code session helpers bind per UID and clear cleanly', () => {
  const mem = new Map<string, string>();
  const mockStore = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
  };

  assert.equal(hasSkippedCodeForUid('uid-1', mockStore), false);
  markSkippedCodeForUid('uid-1', mockStore);
  assert.equal(mem.get(SKIPPED_CODE_UID_SESSION_KEY), 'uid-1');
  assert.equal(hasSkippedCodeForUid('uid-1', mockStore), true);
  assert.equal(hasSkippedCodeForUid('uid-2', mockStore), false);

  clearSkippedCodeForUid(mockStore);
  assert.equal(hasSkippedCodeForUid('uid-1', mockStore), false);
});

test('code attempt lockout blocks user for 10 minutes after 5 failed attempts and resets after expiry or success', () => {
  const mem = new Map<string, string>();
  const mockStore = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
  };

  assert.equal(MAX_CODE_ATTEMPTS, 5);
  assert.equal(CODE_LOCKOUT_DURATION_MS, 10 * 60 * 1000);

  const t0 = 1_700_000_000_000;
  for (let i = 1; i <= 4; i++) {
    const st = recordFailedCodeAttempt('uid-a', t0 + i * 1000, mockStore);
    assert.equal(st.isLocked, false);
    assert.equal(st.failures, i);
    assert.equal(st.remainingAttempts, 5 - i);
  }

  // Different UID stays unlocked
  assert.equal(getCodeAttemptLockoutState('uid-b', t0 + 5000, mockStore).isLocked, false);

  // 5th failed attempt locks for 10 minutes
  const locked = recordFailedCodeAttempt('uid-a', t0 + 5000, mockStore);
  assert.equal(locked.isLocked, true);
  assert.equal(locked.remainingAttempts, 0);
  assert.equal(locked.remainingMs, CODE_LOCKOUT_DURATION_MS);
  assert.equal(formatRemainingLockoutCountdown(locked.remainingMs), '10:00');
  assert.match(formatCodeLockoutMessage(locked.remainingMs), /انتظر 10 دقائق/);

  // Still locked after 9 minutes 59 seconds
  const almostExpired = getCodeAttemptLockoutState(
    'uid-a',
    t0 + 5000 + CODE_LOCKOUT_DURATION_MS - 1000,
    mockStore
  );
  assert.equal(almostExpired.isLocked, true);
  assert.equal(formatRemainingLockoutCountdown(almostExpired.remainingMs), '00:01');

  // Unlocks automatically after 10 minutes
  const expired = getCodeAttemptLockoutState(
    'uid-a',
    t0 + 5000 + CODE_LOCKOUT_DURATION_MS,
    mockStore
  );
  assert.equal(expired.isLocked, false);
  assert.equal(expired.failures, 0);
  assert.equal(expired.remainingAttempts, 5);

  // Clearing lockout after a valid code resets counter immediately
  recordFailedCodeAttempt('uid-c', t0, mockStore);
  recordFailedCodeAttempt('uid-c', t0 + 1000, mockStore);
  clearCodeAttemptLockout('uid-c', mockStore);
  const afterClear = getCodeAttemptLockoutState('uid-c', t0 + 2000, mockStore);
  assert.equal(afterClear.isLocked, false);
  assert.equal(afterClear.failures, 0);
  assert.equal(afterClear.remainingAttempts, 5);

  // Stale partial failures expire after 10 minutes without locking
  recordFailedCodeAttempt('uid-d', t0, mockStore);
  recordFailedCodeAttempt('uid-d', t0 + 1000, mockStore);
  const stale = getCodeAttemptLockoutState('uid-d', t0 + CODE_LOCKOUT_DURATION_MS + 2000, mockStore);
  assert.equal(stale.failures, 0);
  assert.equal(stale.isLocked, false);
});
