# Security Specification — Fiche de Suivi / Étiquette Pro

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `/businessProfiles/{userId}` document belongs exclusively to `userId == request.auth.uid`. Every `/tickets/{ticketId}` document stores `ownerId == request.auth.uid`.
2. **PII Protection**: Both `businessProfiles` (email, phone, address, taxId) and `tickets` (clientName, clientPhone, clientEmail, clientAddress) contain PII and MUST NEVER permit cross-user `get`, `list`, `create`, `update`, or `delete`.
3. **Verified Identity**: All authenticated read/write operations on private collections require `request.auth != null && request.auth.token.email_verified == true`.
4. **Immutable Fields**: `ownerId`, `createdAt`, and `ticketNumber` cannot be altered after document creation.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
6. **Terminal State Locking**: Once a ticket reaches `status == 'delivered'`, no further updates are permitted on that ticket document. Follow-up warranty work creates a new ticket referencing `parentTicketNumber`.
7. **Strict Schema & Bounds**: Exact key sets via `hasAll` and `hasOnly` on create, `affectedKeys().hasOnly(...)` on every action branch in update, `.size()` bounds on every string, bounded `accessories` array (`size() <= 10`), and ID/date/URL regex validation.

## 2. Dirty Dozen Malicious Payloads
1. **Unauthenticated read/write**: Calling `getDoc('/tickets/t1')` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified email spoof**: Authenticated user with `email_verified: false` creating a ticket -> `PERMISSION_DENIED`.
3. **Cross-user ownerId spoofing**: User A creates a ticket with `ownerId: 'user-B'` -> `PERMISSION_DENIED`.
4. **Cross-user profile read**: User A reads `/businessProfiles/user-B` -> `PERMISSION_DENIED`.
5. **Unbounded list scraping**: User A lists `/tickets` without `where('ownerId', '==', 'user-A')` -> `PERMISSION_DENIED`.
6. **Shadow field injection on create**: Ticket create includes unexpected ghost field `isAdmin: true` -> `PERMISSION_DENIED`.
7. **Shadow field injection on update**: Ticket update includes ghost field `verified: true` -> `PERMISSION_DENIED`.
8. **Immutable field tampering**: Ticket update attempts to modify `ownerId`, `createdAt`, or `ticketNumber` -> `PERMISSION_DENIED`.
9. **Client-forged timestamp**: Create or update passes a custom timestamp instead of `request.time` -> `PERMISSION_DENIED`.
10. **Terminal state bypass**: Attempting to update a ticket whose existing `status == 'delivered'` -> `PERMISSION_DENIED`.
11. **Resource / ID poisoning**: Document ID longer than 128 chars or containing invalid characters (`../hack`) or `reportedIssue` > 300 chars -> `PERMISSION_DENIED`.
12. **Array flooding & value poisoning**: Ticket with `accessories` length > 10, `estimatedCost: -50`, or non-HTTPS `logoUrl: "javascript:alert(1)"` -> `PERMISSION_DENIED`.

## 3. Verification Matrix
All 12 payloads are validated in `firestore.rules.test.ts` and audited against the Eight Pillars before promoting `DRAFT_firestore.rules` to `firestore.rules`.
