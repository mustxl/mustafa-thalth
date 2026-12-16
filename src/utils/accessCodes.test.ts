import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PURCHASE_CODE_WHATSAPP_URL,
  SKIPPED_CODE_UID_SESSION_KEY,
  buildStudentInviteLink,
  canAccessHiddenAdminEntry,
  clearSkippedCodeForUid,
  evaluateAccessCodeForUser,
  generateDeviceId,
  generateRandomAccessCode,
  hasSkippedCodeForUid,
  isAdminEmail,
  isValidAccessCodeFormat,
  markSkippedCodeForUid,
  normalizeAccessCode,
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

