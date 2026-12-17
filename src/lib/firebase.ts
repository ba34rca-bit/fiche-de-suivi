import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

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
  path: string | null,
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

export function isPermissionDeniedError(error: unknown): boolean {
  if (!error) return false;
  const code = (error as { code?: string })?.code;
  if (code === 'permission-denied') return true;
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return msg.includes('permission-denied') || msg.includes('missing or insufficient permissions');
}

export function getFriendlyWriteErrorMessage(error: unknown, uiLang: 'fr' | 'ar'): string {
  let rawMsg = error instanceof Error ? error.message : String(error ?? '');
  let parsedPath: string | null = null;
  let parsedUserId: string | null | undefined = auth.currentUser?.uid;
  let parsedEmailVerified: boolean | null | undefined = auth.currentUser?.emailVerified;

  try {
    const parsed = JSON.parse(rawMsg) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed === 'object' && typeof parsed.error === 'string') {
      rawMsg = parsed.error;
      parsedPath = parsed.path ?? null;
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
      ? 'تعذر الحفظ: تأكد من اتصال الإنترنت وحاول مجدداً.'
      : 'Échec de l’enregistrement : vérifiez votre connexion internet.';
  }
  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return uiLang === 'ar'
      ? 'تم بلوغ الحد اليومي لقاعدة البيانات. يرجى المحاولة لاحقاً.'
      : 'Quota quotidien de la base de données dépassé. Réessayez plus tard.';
  }
  if (lower.includes('permission') || lower.includes('missing or insufficient')) {
    const target = parsedPath ?? (uiLang === 'ar' ? 'قاعدة البيانات' : 'données');
    return uiLang === 'ar'
      ? `تعذر الحفظ (${target}): تأكد من صحة الحقول المطلوبة أو أعد تسجيل الدخول بحساب Google.`
      : `Enregistrement refusé (${target}) : vérifiez les champs obligatoires ou reconnectez-vous avec Google.`;
  }
  return uiLang === 'ar'
    ? 'حدث خطأ أثناء الحفظ. راجع البيانات وحاول مجدداً.'
    : 'Erreur lors de l’enregistrement. Vérifiez les champs et réessayez.';
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}
