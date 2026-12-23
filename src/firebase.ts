import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  CONTROL_SLOTS_COUNT,
  sanitizeControlSlots,
  type ControlLinkSlot,
} from './utils/controlLinks';
import {
  ANNOUNCEMENT_AUTHOR_DEFAULT,
  sanitizeAnnouncementAuthor,
  sanitizeAnnouncementList,
  sanitizeAnnouncementMessage,
  type ChannelAnnouncement,
} from './utils/announcements';
import {
  clearCodeAttemptLockout,
  evaluateAccessCodeForUser,
  formatCodeLockoutMessage,
  isAdminEmail,
  isValidAccessCodeFormat,
  normalizeAccessCode,
  recordFailedCodeAttempt,
  getCodeAttemptLockoutState,
  setPendingSessionCode,
  type AccessCodeRecord,
} from './utils/accessCodes';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

const CONTROL_LINKS_REFRESH_COOLDOWN_MS = 180_000;

export function subscribeToControlLinks(
  onLinks: (links: ControlLinkSlot[]) => void,
  onError?: (err: Error) => void
): () => void {
  let cancelled = false;
  let inFlight = false;
  let lastFetchMs = 0;

  const fetchAllSlots = async (force = false) => {
    if (cancelled || inFlight) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const now = Date.now();
    if (!force && now - lastFetchMs < CONTROL_LINKS_REFRESH_COOLDOWN_MS) return;

    inFlight = true;
    try {
      const slotIndices = Array.from({ length: CONTROL_SLOTS_COUNT }, (_, idx) => idx + 1);
      const snaps = await Promise.all(
        slotIndices.map((slotId) => getDoc(doc(db, 'controlLinks', String(slotId))))
      );
      if (cancelled) return;

      lastFetchMs = Date.now();
      const ordered = snaps.map((snap, idx) => {
        const slotId = idx + 1;
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          return {
            id: slotId,
            url: typeof data.url === 'string' ? data.url : '',
            iconDataUrl: typeof data.iconDataUrl === 'string' ? data.iconDataUrl : '',
          };
        }
        return { id: slotId, url: '', iconDataUrl: '' };
      });
      onLinks(sanitizeControlSlots(ordered));
    } catch (error) {
      if (cancelled) return;
      try {
        handleFirestoreError(error, OperationType.GET, 'controlLinks');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    } finally {
      inFlight = false;
    }
  };

  void fetchAllSlots(true);

  const handleVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void fetchAllSlots(false);
    }
  };

  const handleOnline = () => {
    void fetchAllSlots(false);
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
  }

  return () => {
    cancelled = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnline);
    }
  };
}

export async function saveControlLinksToFirestore(
  slots: ControlLinkSlot[],
  user: User
): Promise<ControlLinkSlot[]> {
  const normalized = sanitizeControlSlots(slots);
  const path = 'controlLinks';
  try {
    const batch = writeBatch(db);
    for (const slot of normalized) {
      const ref = doc(db, 'controlLinks', String(slot.id));
      batch.set(ref, {
        slotNumber: slot.id,
        url: slot.url,
        iconDataUrl: slot.iconDataUrl,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToAnnouncements(
  onAnnouncements: (items: ChannelAnnouncement[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'announcements';
  const q = query(collection(db, path), where('visibility', '==', 'public'), limit(100));

  return onSnapshot(
    q,
    (snap) => {
      const items: ChannelAnnouncement[] = [];
      for (const docSnap of snap.docs) {
        const data = docSnap.data() as Record<string, unknown>;
        const rawCreatedAt = data.createdAt;
        let createdAtMs = Date.now();
        if (rawCreatedAt instanceof Timestamp) {
          createdAtMs = rawCreatedAt.toMillis();
        } else if (
          rawCreatedAt &&
          typeof rawCreatedAt === 'object' &&
          typeof (rawCreatedAt as { toMillis?: unknown }).toMillis === 'function'
        ) {
          createdAtMs = Number((rawCreatedAt as { toMillis: () => number }).toMillis()) || Date.now();
        }

        items.push({
          id: docSnap.id,
          message: typeof data.message === 'string' ? data.message : '',
          authorName:
            typeof data.authorName === 'string' ? data.authorName : ANNOUNCEMENT_AUTHOR_DEFAULT,
          createdAtMs,
        });
      }
      onAnnouncements(sanitizeAnnouncementList(items));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function publishAnnouncementToFirestore(
  rawMessage: string,
  user: User,
  rawAuthorName = ANNOUNCEMENT_AUTHOR_DEFAULT
): Promise<string> {
  const message = sanitizeAnnouncementMessage(rawMessage);
  if (!message) {
    throw new Error('يرجى كتابة نص الإشعار قبل الإرسال.');
  }
  const authorName = sanitizeAnnouncementAuthor(rawAuthorName);
  const ref = doc(collection(db, 'announcements'));
  const path = `announcements/${ref.id}`;

  try {
    await setDoc(ref, {
      message,
      authorName,
      visibility: 'public',
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAnnouncementFromFirestore(announcementId: string): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(announcementId)) {
    throw new Error('معرّف الإشعار غير صالح.');
  }
  const path = `announcements/${announcementId}`;
  try {
    await deleteDoc(doc(db, 'announcements', announcementId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToAuth(onUser: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, onUser);
}

export async function signInControlAdmin(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signOutControlAdmin(): Promise<void> {
  await signOut(auth);
}

export async function signInWithGoogleUser(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signInWithAppleUser(): Promise<User> {
  const credential = await signInWithPopup(auth, appleProvider);
  return credential.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function formatStudentAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('auth/operation-not-allowed')) {
    return 'مزوّد تسجيل الدخول هذا غير مفعّل حالياً في إعدادات Firebase Authentication. فعّله من لوحة Firebase Console.';
  }
  if (msg.includes('auth/account-exists-with-different-credential')) {
    return 'يوجد حساب مسجل مسبقاً بنفس البريد الإلكتروني عبر مزوّد آخر. جرّب الدخول بالمزوّد الذي سجلت به سابقاً.';
  }
  if (msg.includes('auth/popup-blocked')) {
    return 'المتصفح منع نافذة تسجيل الدخول المنبثقة. يرجى السماح بالنوافذ المنبثقة ثم المحاولة مجدداً.';
  }
  if (msg.includes('auth/popup-closed-by-user') || msg.includes('auth/cancelled-popup-request')) {
    return 'تم إلغاء نافذة تسجيل الدخول قبل إكمال العملية.';
  }
  if (msg.includes('auth/unauthorized-domain') && typeof window !== 'undefined') {
    return `يرجى إضافة النطاق الحالي (${window.location.hostname}) إلى Authorized domains في إعدادات Authentication داخل Firebase Console.`;
  }
  return 'تعذر تسجيل الدخول حالياً. تحقق من الاتصال بالإنترنت وحاول مرة أخرى.';
}

function parseTimestampMs(raw: unknown): number {
  if (raw instanceof Timestamp) return raw.toMillis();
  if (
    raw &&
    typeof raw === 'object' &&
    typeof (raw as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return Number((raw as { toMillis: () => number }).toMillis()) || 0;
  }
  return 0;
}

function mapAccessCodeSnap(id: string, data: Record<string, unknown>): AccessCodeRecord {
  const status = data.status === 'active' ? 'active' : 'unused';
  return {
    code: typeof data.code === 'string' ? data.code : id,
    status,
    uid: typeof data.uid === 'string' ? data.uid : null,
    email: typeof data.email === 'string' ? data.email : null,
    deviceId: typeof data.deviceId === 'string' ? data.deviceId : null,
    createdAtMs: parseTimestampMs(data.createdAt),
  };
}

export function subscribeToAccessCodes(
  onCodes: (codes: AccessCodeRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'access_codes';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));

  return onSnapshot(
    q,
    (snap) => {
      const items: AccessCodeRecord[] = snap.docs.map((docSnap) =>
        mapAccessCodeSnap(docSnap.id, docSnap.data() as Record<string, unknown>)
      );
      onCodes(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function createAccessCodeInFirestore(rawCode: string): Promise<AccessCodeRecord> {
  const code = normalizeAccessCode(rawCode);
  if (!isValidAccessCodeFormat(code)) {
    throw new Error(
      'صيغة الكود غير صالحة. استخدم حروفاً إنجليزية كبيرة وأرقاماً وشرطة (-) فقط (من 4 إلى 64 حرفاً).'
    );
  }

  const path = `access_codes/${code}`;
  const ref = doc(db, 'access_codes', code);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (existingSnap.exists()) {
    throw new Error('هذا الكود موجود مسبقاً. اختر رمزاً آخر أو اضغط توليد رمز عشوائي.');
  }

  try {
    await setDoc(ref, {
      code,
      status: 'unused',
      uid: null,
      email: null,
      deviceId: null,
      createdAt: serverTimestamp(),
    });
    return {
      code,
      status: 'unused',
      uid: null,
      email: null,
      deviceId: null,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resetAccessCodeInFirestore(
  code: string,
  previousUid?: string | null
): Promise<void> {
  const cleanCode = normalizeAccessCode(code);
  const path = `access_codes/${cleanCode}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'access_codes', cleanCode), {
      status: 'unused',
      uid: null,
      email: null,
      deviceId: null,
    });
    if (previousUid && previousUid.trim()) {
      batch.delete(doc(db, 'user_bindings', previousUid.trim()));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccessCodeFromFirestore(
  code: string,
  previousUid?: string | null
): Promise<void> {
  const cleanCode = normalizeAccessCode(code);
  const path = `access_codes/${cleanCode}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'access_codes', cleanCode));
    if (previousUid && previousUid.trim()) {
      batch.delete(doc(db, 'user_bindings', previousUid.trim()));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type StudentAccessVerificationResult =
  | { ok: true; code: string; isAdminBypass?: boolean }
  | {
      ok: false;
      reason: 'code_required' | 'not_found' | 'already_bound' | 'rate_limited';
      message: string;
      lockedUntilMs?: number | null;
    };

function buildFailedCodeResult(
  uid: string,
  reason: 'not_found' | 'already_bound',
  baseMessage: string
): StudentAccessVerificationResult {
  const nextState = recordFailedCodeAttempt(uid);
  if (nextState.isLocked) {
    return {
      ok: false,
      reason: 'rate_limited',
      message: formatCodeLockoutMessage(nextState.remainingMs),
      lockedUntilMs: nextState.lockedUntilMs,
    };
  }
  const attemptsHint =
    nextState.remainingAttempts === 1
      ? ' (محاولة أخيرة قبل الإيقاف لمدة 10 دقائق)'
      : ` (المتبقي: ${nextState.remainingAttempts} محاولات)`;
  return {
    ok: false,
    reason,
    message: `${baseMessage}${attemptsHint}`,
  };
}

export async function verifyAndBindStudentAccess(
  user: User,
  candidateCodeInput: string | null,
  deviceId: string
): Promise<StudentAccessVerificationResult> {
  if (user.emailVerified && isAdminEmail(user.email)) {
    return { ok: true, code: 'ADMIN_BYPASS', isAdminBypass: true };
  }

  const trimmedCandidate = candidateCodeInput?.trim() ?? '';
  if (trimmedCandidate.length > 0) {
    const lockState = getCodeAttemptLockoutState(user.uid);
    if (lockState.isLocked) {
      return {
        ok: false,
        reason: 'rate_limited',
        message: formatCodeLockoutMessage(lockState.remainingMs),
        lockedUntilMs: lockState.lockedUntilMs,
      };
    }
  }

  const result = await verifyStudentBindingOrCode(user, candidateCodeInput, deviceId);
  if (result.ok || result.reason !== 'code_required') {
    return result;
  }

  // Fallback for Firestore-provisioned admins without saving an extra read for bound students
  if (user.emailVerified) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      if (adminSnap.exists()) {
        return { ok: true, code: 'ADMIN_BYPASS', isAdminBypass: true };
      }
    } catch {
      // Non-admin users or offline errors fall back to code_required result
    }
  }

  return result;
}

async function verifyStudentBindingOrCode(
  user: User,
  candidateCodeInput: string | null,
  deviceId: string
): Promise<StudentAccessVerificationResult> {

  const trimmedInput = candidateCodeInput?.trim() ?? '';
  const candidateCode = trimmedInput ? normalizeAccessCode(trimmedInput) : '';

  if (trimmedInput && !isValidAccessCodeFormat(candidateCode)) {
    return buildFailedCodeResult(
      user.uid,
      'not_found',
      'رمز التفعيل غير صالح. تأكد من إدخال الرمز بشكل صحيح كما أرسله الأستاذ.'
    );
  }

  if (candidateCode) {
    const codePath = `access_codes/${candidateCode}`;
    let codeSnap;
    try {
      codeSnap = await getDoc(doc(db, 'access_codes', candidateCode));
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, codePath);
    }

    const codeDoc = codeSnap.exists()
      ? mapAccessCodeSnap(codeSnap.id, codeSnap.data() as Record<string, unknown>)
      : null;

    const evalResult = evaluateAccessCodeForUser({
      codeDoc,
      currentUid: user.uid,
      currentDeviceId: deviceId,
    });

    if (evalResult.action === 'deny') {
      return buildFailedCodeResult(user.uid, evalResult.reason, evalResult.message);
    }

    const bindingPath = `user_bindings/${user.uid}`;

    if (evalResult.action === 'allow_active') {
      try {
        const bindingSnap = await getDoc(doc(db, 'user_bindings', user.uid));
        if (
          !bindingSnap.exists() ||
          bindingSnap.data()?.code !== candidateCode ||
          bindingSnap.data()?.deviceId !== deviceId
        ) {
          await setDoc(doc(db, 'user_bindings', user.uid), {
            uid: user.uid,
            code: candidateCode,
            email: user.email ?? null,
            deviceId,
            boundAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, bindingPath);
      }
      setPendingSessionCode(null);
      clearCodeAttemptLockout(user.uid);
      return { ok: true, code: candidateCode };
    }

    // evalResult.action === 'activate_unused': check if user already has an active code on another device
    try {
      const bindingSnap = await getDoc(doc(db, 'user_bindings', user.uid));
      if (bindingSnap.exists()) {
        const bData = bindingSnap.data() as Record<string, unknown>;
        const prevCode = typeof bData.code === 'string' ? bData.code : '';
        const prevDeviceId = typeof bData.deviceId === 'string' ? bData.deviceId : '';
        if (prevCode && prevCode !== candidateCode) {
          const prevCodeSnap = await getDoc(doc(db, 'access_codes', prevCode));
          if (
            prevCodeSnap.exists() &&
            prevCodeSnap.data()?.status === 'active' &&
            prevCodeSnap.data()?.uid === user.uid &&
            prevDeviceId &&
            prevDeviceId !== deviceId
          ) {
            return {
              ok: false,
              reason: 'already_bound',
              message: 'هذا الرابط مستعمل ومرتبط مسبقاً بحساب وجهاز آخر ولا يمكن مشاركته',
            };
          }
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, bindingPath);
    }

    // Atomic activation batch on both access_codes/{code} and user_bindings/{uid}
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'access_codes', candidateCode), {
        status: 'active',
        uid: user.uid,
        email: user.email ?? null,
        deviceId,
      });
      batch.set(doc(db, 'user_bindings', user.uid), {
        uid: user.uid,
        code: candidateCode,
        email: user.email ?? null,
        deviceId,
        boundAt: serverTimestamp(),
      });
      await batch.commit();
      setPendingSessionCode(null);
      clearCodeAttemptLockout(user.uid);
      return { ok: true, code: candidateCode };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, codePath);
    }
  }

  // No code provided in URL/input: verify existing user_bindings/{uid}
  const bindingPath = `user_bindings/${user.uid}`;
  let bindingSnap;
  try {
    bindingSnap = await getDoc(doc(db, 'user_bindings', user.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, bindingPath);
  }

  if (!bindingSnap.exists()) {
    return {
      ok: false,
      reason: 'code_required',
      message: 'يرجى إدخال رمز التفعيل الخاص بك أو فتح الرابط المرسل من الأستاذ لتفعيل الحساب.',
    };
  }

  const bindingData = bindingSnap.data() as Record<string, unknown>;
  const boundCode = typeof bindingData.code === 'string' ? bindingData.code : '';
  const boundDeviceId = typeof bindingData.deviceId === 'string' ? bindingData.deviceId : '';

  if (!boundCode) {
    return {
      ok: false,
      reason: 'code_required',
      message: 'يرجى إدخال رمز التفعيل الخاص بك لتفعيل الدخول.',
    };
  }

  let codeSnap;
  try {
    codeSnap = await getDoc(doc(db, 'access_codes', boundCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `access_codes/${boundCode}`);
  }

  if (!codeSnap.exists() || codeSnap.data()?.status !== 'active') {
    return {
      ok: false,
      reason: 'code_required',
      message: 'تمت إعادة تعيين رمز التفعيل من قِبل المشرف. أدخل الرمز مجدداً أو افتح الرابط لتفعيل هذا الجهاز.',
    };
  }

  const codeData = codeSnap.data() as Record<string, unknown>;
  if (
    codeData.uid !== user.uid ||
    codeData.deviceId !== deviceId ||
    boundDeviceId !== deviceId
  ) {
    return {
      ok: false,
      reason: 'already_bound',
      message: 'هذا الرابط مستعمل ومرتبط مسبقاً بحساب وجهاز آخر ولا يمكن مشاركته',
    };
  }

  return { ok: true, code: boundCode };
}
