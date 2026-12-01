import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  CONTROL_SLOTS_COUNT,
  createEmptyControlSlots,
  sanitizeControlSlots,
  type ControlLinkSlot,
} from './utils/controlLinks';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
