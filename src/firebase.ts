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
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  CONTROL_SLOTS_COUNT,
  createEmptyControlSlots,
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

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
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
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function subscribeToControlLinks(
  onLinks: (links: ControlLinkSlot[]) => void,
  onError?: (err: Error) => void
): () => void {
  const slotsMap = new Map<number, ControlLinkSlot>();
  for (const empty of createEmptyControlSlots()) {
    slotsMap.set(empty.id, empty);
  }

  const unsubscribes: Array<() => void> = [];

  for (let slotId = 1; slotId <= CONTROL_SLOTS_COUNT; slotId++) {
    const path = `controlLinks/${slotId}`;
    const ref = doc(db, 'controlLinks', String(slotId));
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          slotsMap.set(slotId, {
            id: slotId,
            url: typeof data.url === 'string' ? data.url : '',
            iconDataUrl: typeof data.iconDataUrl === 'string' ? data.iconDataUrl : '',
          });
        } else {
          slotsMap.set(slotId, { id: slotId, url: '', iconDataUrl: '' });
        }
        const ordered = Array.from({ length: CONTROL_SLOTS_COUNT }, (_, idx) => {
          return slotsMap.get(idx + 1) ?? { id: idx + 1, url: '', iconDataUrl: '' };
        });
        onLinks(sanitizeControlSlots(ordered));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, path);
        } catch (wrapped) {
          if (onError && wrapped instanceof Error) {
            onError(wrapped);
          }
        }
      }
    );
    unsubscribes.push(unsub);
  }

  return () => {
    for (const unsub of unsubscribes) {
      unsub();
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
  const q = query(collection(db, path), where('visibility', '==', 'public'));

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
