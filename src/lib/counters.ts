import { doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import type { EquipmentCategory, NumberingMode, TicketCounterData } from '../types';
import {
  OperationType,
  auth,
  db,
  deleteDocOfflineSafe,
  handleFirestoreError,
  isOffline,
  isPermissionDeniedError,
  setDocOfflineSafe,
} from './firebase';
import { CATEGORY_CODE_PREFIX, formatSequentialNumber } from './validation';

const CATEGORY_FIELD_MAP: Record<
  EquipmentCategory,
  keyof Omit<TicketCounterData, 'ownerId' | 'seq'>
> = {
  clim: 'climSeq',
  frigo: 'frigoSeq',
  chambre_froide: 'cfSeq',
  vitrine: 'vitSeq',
  pac: 'pacSeq',
  autre: 'autreSeq',
};

export function createEmptyCounter(ownerId: string): TicketCounterData {
  return {
    ownerId,
    seq: 0,
    climSeq: 0,
    frigoSeq: 0,
    cfSeq: 0,
    vitSeq: 0,
    pacSeq: 0,
    autreSeq: 0,
  };
}

function getSafePrefix(customPrefix: string): string {
  return (customPrefix || 'FC').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'FC';
}

function getActivePrefix(
  mode: NumberingMode,
  customPrefix: string,
  category: EquipmentCategory,
): string {
  return mode === 'category' ? CATEGORY_CODE_PREFIX[category] : getSafePrefix(customPrefix);
}

/**
 * Finds the highest numeric sequence already used for a given prefix and current year.
 * Example: for prefix "CLIM" in 2026, ["CLIM-2026-0001", "CLIM-2026-0003"] => 3.
 */
export function getMaxExistingSequence(
  existingTicketNumbers: string[],
  prefix: string,
  year: number = new Date().getFullYear(),
): number {
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escapedPrefix}-${year}-(\\d+)$`, 'i');
  let max = 0;
  for (const raw of existingTicketNumbers) {
    const match = (raw || '').trim().match(pattern);
    if (!match) continue;
    const num = Number.parseInt(match[1], 10);
    if (Number.isFinite(num) && num > max && num <= 999999) {
      max = num;
    }
  }
  return max;
}

/**
 * Pure, zero-read preview of the exact next sequential ticket number to show in the editor
 * and on the live Bon de Reçu before saving.
 */
export function computeNextSequentialPreview(
  counter: TicketCounterData | null,
  existingTicketNumbers: string[],
  mode: NumberingMode,
  customPrefix: string,
  category: EquipmentCategory,
): string {
  if (mode === 'manual') return '';
  const prefix = getActivePrefix(mode, customPrefix, category);
  const year = new Date().getFullYear();
  const baseVal =
    mode === 'category'
      ? Number(counter?.[CATEGORY_FIELD_MAP[category]] ?? 0)
      : Number(counter?.seq ?? 0);
  const existingMax = getMaxExistingSequence(existingTicketNumbers, prefix, year);
  const nextVal = Math.max(baseVal, existingMax) + 1;
  return formatSequentialNumber(prefix, nextVal);
}

export async function allocateNextTicketNumber(
  uid: string,
  mode: NumberingMode,
  customPrefix: string,
  category: EquipmentCategory,
  existingTicketNumbers: string[] = [],
): Promise<{ allocated: string; counter: TicketCounterData }> {
  const ref = doc(db, 'counters', uid);
  const path = `counters/${uid}`;

  // Fast-path when offline: Firestore transactions require a server round-trip.
  // Queue a local counter update and return immediately from existing ticket numbers.
  if (isOffline()) {
    const prefix = getActivePrefix(mode, customPrefix, category);
    const existingMax = getMaxExistingSequence(existingTicketNumbers, prefix);
    const base = createEmptyCounter(uid);
    const nextVal = existingMax + 1;
    if (mode === 'category') {
      base[CATEGORY_FIELD_MAP[category]] = nextVal;
    } else {
      base.seq = nextVal;
    }
    void setDocOfflineSafe(ref, { ...base, updatedAt: serverTimestamp() }, { merge: true });
    return { allocated: formatSequentialNumber(prefix, nextVal), counter: base };
  }

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const base: TicketCounterData = snap.exists()
        ? {
            ownerId: uid,
            seq: Number(snap.data().seq ?? 0),
            climSeq: Number(snap.data().climSeq ?? 0),
            frigoSeq: Number(snap.data().frigoSeq ?? 0),
            cfSeq: Number(snap.data().cfSeq ?? 0),
            vitSeq: Number(snap.data().vitSeq ?? 0),
            pacSeq: Number(snap.data().pacSeq ?? 0),
            autreSeq: Number(snap.data().autreSeq ?? 0),
          }
        : createEmptyCounter(uid);

      const year = new Date().getFullYear();
      const prefix = getActivePrefix(mode, customPrefix, category);
      const existingMax = getMaxExistingSequence(existingTicketNumbers, prefix, year);

      let allocated: string;
      if (mode === 'category') {
        const key = CATEGORY_FIELD_MAP[category];
        const nextVal = Math.max(base[key], existingMax) + 1;
        base[key] = nextVal;
        allocated = formatSequentialNumber(prefix, nextVal);
      } else {
        const nextVal = Math.max(base.seq, existingMax) + 1;
        base.seq = nextVal;
        allocated = formatSequentialNumber(prefix, nextVal);
      }

      if (snap.exists()) {
        const { ownerId: _o, ...updatable } = base;
        tx.update(ref, { ...updatable, updatedAt: serverTimestamp() });
      } else {
        tx.set(ref, { ...base, updatedAt: serverTimestamp() });
      }
      return { allocated, counter: base };
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    const code = (error as { code?: string })?.code ?? '';
    if (
      code === 'unavailable' ||
      code === 'failed-precondition' ||
      code === 'permission-denied' ||
      msg.includes('offline') ||
      msg.includes('network') ||
      msg.includes('permission') ||
      msg.includes('insufficient')
    ) {
      const prefix = getActivePrefix(mode, customPrefix, category);
      const existingMax = getMaxExistingSequence(existingTicketNumbers, prefix);
      const base = createEmptyCounter(uid);
      const nextVal = existingMax + 1;
      if (mode === 'category') {
        base[CATEGORY_FIELD_MAP[category]] = nextVal;
      } else {
        base.seq = nextVal;
      }
      if (isPermissionDeniedError(error) && auth.currentUser?.uid === uid && auth.currentUser?.emailVerified) {
        try {
          const snap = await getDoc(ref);
          if (snap.exists() && (!snap.data()?.ownerId || snap.data()?.ownerId === uid)) {
            await deleteDocOfflineSafe(ref);
          }
          await setDocOfflineSafe(ref, { ...base, updatedAt: serverTimestamp() });
        } catch {
          // Best-effort counter repair; keep local allocation so ticket save proceeds
        }
      }
      return { allocated: formatSequentialNumber(prefix, nextVal), counter: base };
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
