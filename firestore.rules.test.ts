/**
 * Security rules test specification for Fiche de Suivi / Étiquette Pro.
 * Covers the Dirty Dozen payloads defined in security_spec.md.
 * Run with @firebase/rules-unit-testing against the Firestore emulator.
 */

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated read on /tickets/t1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email creating a ticket', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Cross-user ownerId spoofing on ticket create', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Cross-user read on /businessProfiles/otherUid', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Unbounded list query without ownerId filter', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Shadow field isAdmin injected on ticket create', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Shadow field verified injected on ticket update', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Immutable ownerId/createdAt/ticketNumber tampered on update', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Client-forged createdAt/updatedAt timestamp', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Updating a ticket already in delivered terminal state', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'ID poisoning or reportedIssue > 300 chars', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Accessories > 10, negative cost, or non-HTTPS logoUrl', expected: 'PERMISSION_DENIED' },
] as const;

export function makeValidTicketPayload(ownerId: string, now: unknown) {
  return {
    ownerId,
    ticketNumber: 'FS-2026-0001',
    status: 'received',
    priority: 'normal',
    clientName: 'Youssef El Amrani',
    clientPhone: '+212 600 123 456',
    clientEmail: 'youssef@example.com',
    clientAddress: 'Casablanca',
    deviceType: 'Laptop',
    deviceBrand: 'HP',
    deviceModel: 'EliteBook 840',
    serialNumber: '5CD1234ABC',
    conditionNotes: 'Minor scratches on lid',
    accessories: ['Charger'],
    reportedIssue: 'No power on startup',
    servicePerformed: '',
    technicianName: 'Karim',
    receivedDate: '2026-12-13',
    dueDate: '2026-12-16',
    warrantyDays: 30,
    estimatedCost: 450,
    depositPaid: 100,
    currency: 'MAD',
    notes: 'Call before replacing battery',
    stickerSize: '100x150',
    stickerTheme: 'classic',
    stickerLang: 'bilingual',
    parentTicketNumber: '',
    createdAt: now,
    updatedAt: now,
  };
}
