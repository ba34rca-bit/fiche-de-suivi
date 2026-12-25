import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type SetOptions,
  type WriteBatch,
  deleteDoc,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch (err) {
    console.warn('Persistent Firestore cache unavailable, falling back to memory cache:', err);
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope(GOOGLE_DRIVE_SCOPE);

// Strictly in-memory OAuth access token cache for Google Drive (never localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;

// Automatically clear in-memory Drive token when the user signs out
onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedDriveAccessToken = null;
  }
});

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && !navigator.onLine;
}

/**
 * Fires a Firestore write that persists immediately to the IndexedDB local cache.
 * When offline, Firestore queues the write and keeps the returned promise pending until
 * the server acknowledges it later; we resolve immediately once queued so the UI never hangs.
 */
async function settleOfflineSafe(promise: Promise<void>): Promise<void> {
  if (isOffline()) {
    promise.catch((err) => {
      console.warn('Queued offline write reported error upon sync:', err);
    });
    return;
  }
  await promise;
}

export async function setDocOfflineSafe(
  ref: DocumentReference<DocumentData>,
  data: DocumentData,
  options?: SetOptions,
): Promise<void> {
  const promise = options ? setDoc(ref, data, options) : setDoc(ref, data);
  return settleOfflineSafe(promise);
}

export async function updateDocOfflineSafe(
  ref: DocumentReference<DocumentData>,
  data: Record<string, unknown>,
): Promise<void> {
  return settleOfflineSafe(updateDoc(ref, data));
}

export async function deleteDocOfflineSafe(ref: DocumentReference<DocumentData>): Promise<void> {
  return settleOfflineSafe(deleteDoc(ref));
}

export async function addDocOfflineSafe(
  colRef: CollectionReference<DocumentData>,
  data: DocumentData,
): Promise<DocumentReference<DocumentData>> {
  const newRef = doc(colRef);
  await setDocOfflineSafe(newRef, data);
  return newRef;
}

export async function commitBatchOfflineSafe(batch: WriteBatch): Promise<void> {
  return settleOfflineSafe(batch.commit());
}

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
  diag?: string;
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
  path: string | null,
  diag?: string,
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
    ...(diag ? { diag } : {}),
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isPermissionDeniedError(error: unknown): boolean {
  if (!error) return false;
  const code = (error as { code?: string })?.code;
  if (code === 'permission-denied') return true;
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return msg.includes('permission-denied') || msg.includes('missing or insufficient permissions');
}

export function getFriendlyWriteErrorMessage(
  error: unknown,
  uiLang: 'fr' | 'ar',
  fallbackPath?: string | null,
  fallbackOp?: OperationType,
  fallbackDiag?: string | null,
): string {
  let rawMsg = error instanceof Error ? error.message : String(error ?? '');
  let parsedPath: string | null = fallbackPath ?? null;
  let parsedOp: string | null = fallbackOp ?? null;
  const rawDiag =
    typeof fallbackDiag === 'string' && fallbackDiag.trim()
      ? fallbackDiag.trim()
      : typeof (error as { diag?: unknown })?.diag === 'string' &&
          String((error as { diag?: unknown }).diag).trim()
        ? String((error as { diag?: unknown }).diag).trim()
        : null;
  let parsedDiag: string | null = rawDiag;
  let parsedUserId: string | null | undefined = auth.currentUser?.uid;
  let parsedEmailVerified: boolean | null | undefined = auth.currentUser?.emailVerified;

  try {
    const parsed = JSON.parse(rawMsg) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed === 'object' && typeof parsed.error === 'string') {
      rawMsg = parsed.error;
      if (parsed.path) parsedPath = parsed.path;
      if (parsed.operationType) parsedOp = parsed.operationType;
      if (typeof parsed.diag === 'string' && parsed.diag.trim()) parsedDiag = parsed.diag.trim();
      if (parsed.authInfo) {
        parsedUserId = parsed.authInfo.userId ?? auth.currentUser?.uid;
        parsedEmailVerified = parsed.authInfo.emailVerified ?? auth.currentUser?.emailVerified;
      }
    }
  } catch {
    // Plain error string
  }

  const lower = rawMsg.toLowerCase();
  if (!parsedUserId || lower.includes('no authenticated user') || lower.includes('unauthenticated')) {
    return uiLang === 'ar'
      ? 'انتهت جلسة تسجيل الدخول. يرجى تسجيل الدخول بحساب Google ثم إعادة المحاولة.'
      : 'Session Google expirée. Reconnectez-vous avec Google puis réessayez.';
  }
  if (parsedEmailVerified === false) {
    return uiLang === 'ar'
      ? 'حساب Google غير مفعّل (البريد الإلكتروني غير مؤكد).'
      : 'Votre adresse e-mail Google n’est pas vérifiée.';
  }
  if (
    lower.includes('offline') ||
    lower.includes('unavailable') ||
    lower.includes('network') ||
    lower.includes('failed to fetch')
  ) {
    return uiLang === 'ar'
      ? 'تعذر الاتصال حالياً: سيتم الحفظ والمزامنة عند عودة الإنترنت.'
      : 'Connexion indisponible : les données seront synchronisées au retour du réseau.';
  }
  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return uiLang === 'ar'
      ? 'تم بلوغ الحد اليومي لقاعدة البيانات. يرجى المحاولة لاحقاً.'
      : 'Quota quotidien de la base de données dépassé. Réessayez plus tard.';
  }
  if (lower.includes('permission') || lower.includes('missing or insufficient')) {
    const baseTarget = parsedPath ?? (uiLang === 'ar' ? 'قاعدة البيانات' : 'données');
    const parts = [baseTarget];
    if (parsedOp) parts.push(parsedOp);
    if (parsedDiag) parts.push(parsedDiag);
    const target = parts.join(' · ');
    return uiLang === 'ar'
      ? `تعذر الحفظ (${target}): تأكد من صحة الحقول المطلوبة أو أعد تسجيل الدخول بحساب Google.`
      : `Enregistrement refusé (${target}) : vérifiez les champs obligatoires ou reconnectez-vous avec Google.`;
  }
  return uiLang === 'ar'
    ? 'حدث خطأ أثناء الحفظ. راجع البيانات وحاول مجدداً.'
    : 'Erreur lors de l’enregistrement. Vérifiez les champs et réessayez.';
}

export async function testConnection(): Promise<void> {
  if (isOffline()) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore client is currently offline; using local cache.');
    }
  }
}

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedDriveAccessToken = credential.accessToken;
  }
  return result;
}

export async function requestGoogleDriveAccessToken(): Promise<string> {
  const driveProvider = new GoogleAuthProvider();
  driveProvider.addScope(GOOGLE_DRIVE_SCOPE);
  if (auth.currentUser?.email) {
    driveProvider.setCustomParameters({ login_hint: auth.currentUser.email });
  }
  const result = await signInWithPopup(auth, driveProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Failed to obtain Google Drive access token.');
  }
  cachedDriveAccessToken = credential.accessToken;
  return credential.accessToken;
}

export async function signOutUser() {
  cachedDriveAccessToken = null;
  return signOut(auth);
}
