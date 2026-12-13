import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import type { EquipmentCategory, NumberingMode, TicketCounterData } from '../types';
import { OperationType, db, handleFirestoreError } from './firebase';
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

export async function allocateNextTicketNumber(
  uid: string,
  mode: NumberingMode,
  customPrefix: string,
  category: EquipmentCategory,
): Promise<string> {
  const ref = doc(db, 'counters', uid);
  const path = `counters/${uid}`;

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
        : {
            ownerId: uid,
            seq: 0,
            climSeq: 0,
            frigoSeq: 0,
            cfSeq: 0,
            vitSeq: 0,
            pacSeq: 0,
            autreSeq: 0,
          };

      let allocated: string;
      if (mode === 'category') {
        const key = CATEGORY_FIELD_MAP[category];
        const nextVal = base[key] + 1;
        base[key] = nextVal;
        allocated = formatSequentialNumber(CATEGORY_CODE_PREFIX[category], nextVal);
      } else {
        const nextVal = base.seq + 1;
        base.seq = nextVal;
        const safePrefix = (customPrefix || 'FC').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'FC';
        allocated = formatSequentialNumber(safePrefix, nextVal);
      }

      if (snap.exists()) {
        const { ownerId: _o, ...updatable } = base;
        tx.update(ref, { ...updatable, updatedAt: serverTimestamp() });
      } else {
        tx.set(ref, { ...base, updatedAt: serverTimestamp() });
      }
      return allocated;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
