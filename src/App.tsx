import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  type DocumentData,
  type DocumentReference,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  FileSignature,
  FileSpreadsheet,
  Globe,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MoreHorizontal,
  Package,
  PenLine,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AgendaView } from './components/AgendaView';
import { BatchPrintView } from './components/BatchPrintView';
import { BlankLabelsView } from './components/BlankLabelsView';
import { BusinessProfileView } from './components/BusinessProfileView';
import { type ClientPrefill, ClientsView } from './components/ClientsView';
import { ContractsView } from './components/ContractsView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinancesView, type FinanceStockSyncPayload } from './components/FinancesView';
import {
  InventoryView,
  type InventorySalePayload,
  type InventorySupplierSyncPayload,
} from './components/InventoryView';
import { LandingStudio } from './components/LandingStudio';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PrintPreviewModal } from './components/PrintPreviewModal';
import { PublicTrackingView } from './components/PublicTrackingView';
import { QrScannerView } from './components/QrScannerView';
import { QuotesView } from './components/QuotesView';
import { RemindersStatsView } from './components/RemindersStatsView';
import { SuppliersView } from './components/SuppliersView';
import { TicketDetailModal } from './components/TicketDetailModal';
import { TicketEditorView } from './components/TicketEditorView';
import { TicketListView } from './components/TicketListView';
import { type BackupMetaState, loadBackupMeta, snoozeBackupReminder } from './lib/backupMeta';
import { allocateNextTicketNumber, computeNextSequentialPreview } from './lib/counters';
import {
  OperationType,
  addDocOfflineSafe,
  auth,
  commitBatchOfflineSafe,
  db,
  deleteDocOfflineSafe,
  getFriendlyWriteErrorMessage,
  handleFirestoreError,
  isPermissionDeniedError,
  setDocOfflineSafe,
  signInWithGoogle,
  signOutUser,
  testConnection,
  updateDocOfflineSafe,
} from './lib/firebase';
import type { BackupRestoreCounts, FullBackupPayload } from './lib/googleDriveBackup';
import { UI_COPY } from './lib/i18n';
import {
  createDefaultBusinessProfile,
  createEmptyTicketDraft,
  createStarterTicketsForUser,
  normalizeLegacyTicket,
} from './lib/presets';
import {
  addMonthsToIsoDate,
  buildNoteWithTicketRef,
  buildStockOutNote,
  compareDatedNewestFirst,
  compareTicketsNewestFirst,
  computeWeightedAverageCost,
  extractFicheRefFromQr,
  extractTrackTokenFromQr,
  formatMoney,
  generateFallbackTicketNumber,
  generatePublicTrackingToken,
  getLocalIsoDate,
  getTicketPriceBreakdown,
  sanitizeAppointmentPayload,
  sanitizeBusinessProfilePayload,
  sanitizeContractPayload,
  sanitizeExpensePayload,
  sanitizeInventoryItemPayload,
  sanitizePublicSnapshotPayload,
  sanitizeQuotePayload,
  sanitizeSupplierPayload,
  sanitizeSupplierPurchasePayload,
  TICKET_ALLOWED_KEYS,
  diagnoseTicketPayload,
  sanitizeTicketPayload,
  toLegacyCompatibleTicketPayload,
  toMinimalLegacyTicketPayload,
} from './lib/validation';
import type {
  AppointmentData,
  AppointmentRecord,
  AppointmentStatus,
  BusinessProfileData,
  BusinessProfileRecord,
  ExpenseEntryData,
  ExpenseEntryRecord,
  InventoryItemData,
  InventoryItemRecord,
  MaintenanceContractData,
  MaintenanceContractRecord,
  PublicTicketSnapshotRecord,
  QuoteData,
  QuoteRecord,
  ServiceTicketData,
  ServiceTicketRecord,
  SupplierData,
  SupplierPaymentStatus,
  SupplierPurchaseData,
  SupplierPurchaseRecord,
  SupplierRecord,
  TicketCounterData,
  TicketStatus,
  UiLang,
  WorkspaceView,
} from './types';

function WorkspaceApp() {
  const [uiLang, setUiLang] = useState<UiLang>('fr');
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const uid = user?.uid ?? null;
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [view, setView] = useState<WorkspaceView>('dashboard');
  const [businessRecord, setBusinessRecord] = useState<BusinessProfileRecord | null>(null);
  const [tickets, setTickets] = useState<ServiceTicketRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntryRecord[]>([]);
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [inventory, setInventory] = useState<InventoryItemRecord[]>([]);
  const [contracts, setContracts] = useState<MaintenanceContractRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [supplierPurchases, setSupplierPurchases] = useState<SupplierPurchaseRecord[]>([]);
  const [backupMeta, setBackupMeta] = useState<BackupMetaState>(() => loadBackupMeta());
  const [suppliersLaunch, setSuppliersLaunch] = useState<{
    tab?: 'purchases' | 'suppliers';
    statusFilter?: SupplierPaymentStatus | 'all' | 'due';
    openPurchase?: boolean;
  } | null>(null);
  const [publicSnapshots, setPublicSnapshots] = useState<PublicTicketSnapshotRecord[]>([]);
  const [ticketCounter, setTicketCounter] = useState<TicketCounterData | null>(null);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingRecord, setEditingRecord] = useState<ServiceTicketRecord | null>(null);
  const [editorDraft, setEditorDraft] = useState<ServiceTicketData | null>(null);
  const [detailTicket, setDetailTicket] = useState<ServiceTicketRecord | null>(null);
  const [printModalTicket, setPrintModalTicket] = useState<ServiceTicketRecord | null>(null);
  const [quickLookup, setQuickLookup] = useState('');
  const [toast, setToast] = useState<{ text: string; variant: 'success' | 'error' } | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [publicTrackToken, setPublicTrackToken] = useState<string | null>(null);
  const [standaloneLabelsMode, setStandaloneLabelsMode] = useState(false);
  const [agendaPrefill, setAgendaPrefill] = useState<Partial<AppointmentData> | null>(null);

  const pendingDeepLinkRef = useRef<string | null>(null);
  const quickLookupInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const t = UI_COPY[uiLang];
  const isRtl = uiLang === 'ar';

  const showToast = useCallback((msg: string, variant: 'success' | 'error' = 'success') => {
    setToast({ text: msg, variant });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), variant === 'error' ? 5000 : 2800);
  }, []);

  const notifyWriteError = useCallback(
    (error: unknown, op: OperationType, path: string | null, diag?: string): never => {
      const resolvedDiag = diag ?? (error as { diag?: string })?.diag;
      const friendly = getFriendlyWriteErrorMessage(error, uiLang, path, op, resolvedDiag);
      showToast(friendly, 'error');
      return handleFirestoreError(error, op, path, resolvedDiag);
    },
    [showToast, uiLang],
  );

  const reportSyncError = useCallback(
    (error: unknown, op: OperationType, path: string | null) => {
      console.error(
        'Firestore sync error:',
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error),
          operationType: op,
          path,
          userId: auth.currentUser?.uid,
        }),
      );
      setSyncError(getFriendlyWriteErrorMessage(error, uiLang, path, op));
    },
    [uiLang],
  );

  const requireUid = useCallback(
    (path: string, op: OperationType = OperationType.WRITE): string => {
      const activeUid = uid ?? auth.currentUser?.uid ?? null;
      if (!activeUid) {
        return notifyWriteError(new Error('No authenticated user'), op, path);
      }
      return activeUid;
    },
    [uid, notifyWriteError],
  );

  const safeUpdateOrRepairDoc = useCallback(
    async <T extends object>({
      ref,
      patch,
      activeUid,
      fullClean,
      fullUpdatable,
    }: {
      ref: DocumentReference<DocumentData>;
      patch: Record<string, unknown>;
      activeUid: string;
      fullClean: T;
      fullUpdatable?: Record<string, unknown>;
    }): Promise<{ repaired: boolean }> => {
      try {
        await updateDocOfflineSafe(ref, {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        return { repaired: false };
      } catch (err) {
        if (
          !isPermissionDeniedError(err) ||
          auth.currentUser?.uid !== activeUid ||
          !auth.currentUser?.emailVerified
        ) {
          throw err;
        }
        if (fullUpdatable) {
          try {
            await updateDocOfflineSafe(ref, {
              ...fullUpdatable,
              updatedAt: serverTimestamp(),
            });
            return { repaired: true };
          } catch (fullErr) {
            if (!isPermissionDeniedError(fullErr)) {
              throw fullErr;
            }
          }
        }
        const snap = await getDoc(ref);
        if (snap.exists()) {
          // Never auto-delete an existing user document on update failure, as a subsequent
          // setDoc failure would permanently lose the record. Surface the error safely instead.
          throw err;
        }
        await setDocOfflineSafe(ref, {
          ...fullClean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { repaired: true };
      }
    },
    [],
  );

  const updateTicketDocResilient = useCallback(
    async ({
      ticketId,
      patch,
      activeUid,
      fullClean,
    }: {
      ticketId: string;
      patch: Record<string, unknown>;
      activeUid: string;
      fullClean: ServiceTicketData;
    }): Promise<void> => {
      const ref = doc(db, 'tickets', ticketId);
      const { ownerId: _o, ticketNumber: _t, ...fullUpdatable } = fullClean;
      try {
        await updateDocOfflineSafe(ref, {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        return;
      } catch (initialErr) {
        if (!isPermissionDeniedError(initialErr)) throw initialErr;

        let serverData: Record<string, unknown> = {};
        let docExists = true;
        let readSource = 'server';
        try {
          const snap = await getDocFromServer(ref);
          docExists = snap.exists();
          serverData = snap.exists() ? (snap.data() as Record<string, unknown>) : {};
        } catch (srvErr) {
          readSource = `srvErr:${(srvErr as { code?: string })?.code ?? 'fail'}`;
          try {
            const cacheSnap = await getDoc(ref);
            docExists = cacheSnap.exists();
            serverData = cacheSnap.exists() ? (cacheSnap.data() as Record<string, unknown>) : {};
            readSource += '/cache';
          } catch {
            readSource += '/noCache';
          }
        }

        if (!docExists) {
          try {
            await setDocOfflineSafe(ref, {
              ...fullClean,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            return;
          } catch (createErr) {
            if (!isPermissionDeniedError(createErr)) throw createErr;
          }

          const legacyClean = toLegacyCompatibleTicketPayload(fullClean);
          try {
            await setDocOfflineSafe(ref, {
              ...legacyClean,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            return;
          } catch (legacyCreateErr) {
            if (!isPermissionDeniedError(legacyCreateErr)) throw legacyCreateErr;
          }

          const minimalClean = toMinimalLegacyTicketPayload(fullClean);
          try {
            await setDocOfflineSafe(ref, {
              ...minimalClean,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            return;
          } catch (minimalCreateErr) {
            if (!isPermissionDeniedError(minimalCreateErr)) throw minimalCreateErr;
            const createIssues = diagnoseTicketPayload(
              { ...fullClean, createdAt: null },
              activeUid,
            ).filter((issue) => !issue.startsWith('createdAt:'));
            const diagText =
              createIssues.length > 0
                ? `missing:${createIssues.slice(0, 4).join(',')}`
                : `missing,src=${readSource},ver=${String(auth.currentUser?.emailVerified)},code=${(minimalCreateErr as { code?: string })?.code ?? 'deny'}`;
            throw Object.assign(
              minimalCreateErr instanceof Error
                ? minimalCreateErr
                : new Error(String(minimalCreateErr)),
              { diag: diagText },
            );
          }
        }

        const unknownKeys = Object.keys(serverData).filter((k) => !TICKET_ALLOWED_KEYS.has(k));
        const cleanupFields: Record<string, unknown> = {};
        for (const k of unknownKeys) {
          cleanupFields[k] = deleteField();
        }

        try {
          await updateDocOfflineSafe(ref, {
            ...fullUpdatable,
            ...cleanupFields,
            updatedAt: serverTimestamp(),
          });
          return;
        } catch (cleanErr) {
          if (!isPermissionDeniedError(cleanErr)) throw cleanErr;
        }

        const legacyClean = toLegacyCompatibleTicketPayload(fullClean);
        const { ownerId: _lo, ticketNumber: _lt, ...legacyUpdatable } = legacyClean;
        try {
          await updateDocOfflineSafe(ref, {
            ...legacyUpdatable,
            ...cleanupFields,
            updatedAt: serverTimestamp(),
          });
          return;
        } catch (legacyErr) {
          if (!isPermissionDeniedError(legacyErr)) throw legacyErr;
        }

        const minimalClean = toMinimalLegacyTicketPayload(fullClean);
        const { ownerId: _mo, ticketNumber: _mt, ...minimalUpdatable } = minimalClean;
        try {
          await updateDocOfflineSafe(ref, {
            ...minimalUpdatable,
            ...cleanupFields,
            updatedAt: serverTimestamp(),
          });
          return;
        } catch (minimalErr) {
          if (!isPermissionDeniedError(minimalErr)) throw minimalErr;
          const diagIssues = diagnoseTicketPayload(
            { ...serverData, ...fullUpdatable },
            activeUid,
            serverData,
          );
          const optMap: [string, string][] = [
            ['clientMapUrl', 'cm'],
            ['constat', 'cs'],
            ['warrantyTerms', 'wt'],
            ['serviceCost', 'sc'],
            ['partsCost', 'pc'],
          ];
          const missingOpt = optMap
            .filter(([key]) => !(key in serverData))
            .map(([, code]) => code)
            .join('|');
          const addedKeys = Object.keys(fullUpdatable).filter((k) => !(k in serverData));
          const changedKeys = Object.keys(fullUpdatable).filter((k) => {
            if (!(k in serverData)) return false;
            const prev = serverData[k];
            const next = (fullUpdatable as Record<string, unknown>)[k];
            if (Array.isArray(prev) && Array.isArray(next)) {
              return JSON.stringify(prev) !== JSON.stringify(next);
            }
            return prev !== next;
          });
          const abbr = (k: string) =>
            optMap.find(([full]) => full === k)?.[1] ?? k.slice(0, 6);
          let touchResult = 'skip';
          try {
            await updateDocOfflineSafe(ref, { updatedAt: serverTimestamp() });
            touchResult = 'ok';
          } catch (touchErr) {
            touchResult = isPermissionDeniedError(touchErr)
              ? 'deny'
              : `err:${(touchErr as { code?: string })?.code ?? 'x'}`;
          }
          const serverDiag = diagnoseTicketPayload(serverData, activeUid, serverData);
          const hasValidTs = (v: unknown) =>
            Boolean(v && typeof v === 'object' && typeof (v as { toMillis?: unknown }).toMillis === 'function');
          const caOk = hasValidTs(serverData.createdAt);
          const uaOk = hasValidTs(serverData.updatedAt);
          const mapVal = typeof serverData.clientMapUrl === 'string' ? serverData.clientMapUrl : '';
          const mapFlag = mapVal ? (mapVal.includes('\n') ? 'nl' : mapVal.startsWith('https://') ? 'ok' : 'bad') : '0';
          const notesLen = typeof serverData.notes === 'string' ? serverData.notes.length : -1;
          const accLen = Array.isArray(serverData.accessories) ? serverData.accessories.length : -1;
          const tnLen = typeof serverData.ticketNumber === 'string' ? serverData.ticketNumber.length : -1;
          const diagText =
            diagIssues.length > 0
              ? `${diagIssues.slice(0, 5).join(',')},t=${touchResult},src=${readSource}`
              : `t=${touchResult},m=${missingOpt || 'none'},a=${addedKeys.map(abbr).join('|') || '0'},c=${changedKeys.length}(${changedKeys.slice(0, 4).map(abbr).join('|')}),k=${Object.keys(serverData).length},ca=${caOk?1:0},ua=${uaOk?1:0},mp=${mapFlag},nl=${notesLen},ac=${accLen},tn=${tnLen},sd=${serverDiag.slice(0,2).join('|')||'0'}`;
          console.error('Ticket update rejected after all fallbacks:', {
            ticketId,
            readSource,
            docExists,
            unknownKeys,
            diagIssues,
            serverDiag,
            missingOpt: optMap.filter(([k]) => !(k in serverData)).map(([k]) => k),
            addedKeys,
            changedKeys,
            touchResult,
            serverKeys: Object.keys(serverData),
            serverDataSample: Object.fromEntries(
              Object.entries(serverData).map(([k, v]) => [
                k,
                typeof v === 'object' && v !== null && 'toMillis' in v
                  ? '[Timestamp]'
                  : v,
              ]),
            ),
            fullUpdatable,
          });
          throw Object.assign(
            minimalErr instanceof Error ? minimalErr : new Error(String(minimalErr)),
            { diag: diagText },
          );
        }
      }
    },
    [],
  );

  // Capture ?fiche=REF, ?track=TOKEN and ?mode=labels deep links on initial load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const trackParam = params.get('track');
    if (trackParam) {
      setPublicTrackToken(trackParam.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128));
    }
    if (params.get('mode') === 'labels') {
      setStandaloneLabelsMode(true);
    }
    const ficheParam = params.get('fiche');
    if (ficheParam) {
      pendingDeepLinkRef.current = extractFicheRefFromQr(ficheParam);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = uiLang;
    document.documentElement.dir = uiLang === 'ar' ? 'rtl' : 'ltr';
  }, [uiLang]);

  // Ctrl+K / Cmd+K quick N° Fiche lookup shortcut on PC
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        quickLookupInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !uid) {
      setBusinessRecord(null);
      return;
    }
    let cancelled = false;
    const loadProfile = async () => {
      const path = `businessProfiles/${uid}`;
      try {
        const snap = await getDoc(doc(db, 'businessProfiles', uid));
        if (!cancelled && snap.exists()) {
          const raw = snap.data() as Partial<BusinessProfileRecord>;
          const defaults = createDefaultBusinessProfile(uid);
          setBusinessRecord({
            ...defaults,
            ...raw,
            numberingMode: raw.numberingMode ?? defaults.numberingMode,
            ticketPrefix: raw.ticketPrefix ?? defaults.ticketPrefix,
            createdAt: raw.createdAt ?? null,
            updatedAt: raw.updatedAt ?? null,
          });
        }
      } catch (error) {
        reportSyncError(error, OperationType.GET, path);
      }
    };
    loadProfile();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, reportSyncError]);

  // Live subscription to per-user sequential numbering counter
  useEffect(() => {
    if (!authReady || !uid) {
      setTicketCounter(null);
      return;
    }
    const path = `counters/${uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'counters', uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setTicketCounter({
            ownerId: uid,
            seq: Number(d.seq ?? 0),
            climSeq: Number(d.climSeq ?? 0),
            frigoSeq: Number(d.frigoSeq ?? 0),
            cfSeq: Number(d.cfSeq ?? 0),
            vitSeq: Number(d.vitSeq ?? 0),
            pacSeq: Number(d.pacSeq ?? 0),
            autreSeq: Number(d.autreSeq ?? 0),
          });
        } else {
          setTicketCounter(null);
        }
      },
      (error) => {
        reportSyncError(error, OperationType.GET, path);
      },
    );
    return unsubscribe;
  }, [authReady, uid, reportSyncError]);

  useEffect(() => {
    if (!authReady || !uid) {
      setTickets([]);
      setTicketsLoading(false);
      return;
    }
    setTicketsLoading(true);
    const path = 'tickets';
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const rows: ServiceTicketRecord[] = snapshot.docs.map((docSnap) => {
          const raw = docSnap.data() as Record<string, unknown>;
          const normalized = normalizeLegacyTicket(raw, docSnap.id);
          return {
            ...normalized,
            createdAt: (raw.createdAt as ServiceTicketRecord['createdAt']) ?? null,
            updatedAt: (raw.updatedAt as ServiceTicketRecord['updatedAt']) ?? null,
          };
        });
        rows.sort(compareTicketsNewestFirst);
        setTickets(rows);
        setTicketsLoading(false);
      },
      (error) => {
        setTicketsLoading(false);
        reportSyncError(error, OperationType.LIST, path);
      },
    );
    return unsubscribe;
  }, [authReady, uid, reportSyncError]);

  // Subscribe to Appointments
  useEffect(() => {
    if (!authReady || !uid) {
      setAppointments([]);
      return;
    }
    const q = query(collection(db, 'appointments'), where('ownerId', '==', uid), limit(300));
    const unsubAppts = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AppointmentRecord, 'id'>),
        }));
        setAppointments(rows);
      },
      (err) => reportSyncError(err, OperationType.LIST, 'appointments'),
    );
    return unsubAppts;
  }, [authReady, uid, reportSyncError]);

  // Subscribe to business expenses
  useEffect(() => {
    if (!authReady || !uid) {
      setExpenses([]);
      return;
    }
    const path = 'expenses';
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(500));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const rows: ExpenseEntryRecord[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<ExpenseEntryRecord, 'id'>),
        }));
        rows.sort(compareDatedNewestFirst);
        setExpenses(rows);
      },
      (error) => {
        reportSyncError(error, OperationType.LIST, path);
      },
    );
    return unsubscribe;
  }, [authReady, uid, reportSyncError]);

  // Subscribe to Quotes, Inventory, Contracts, Suppliers & Public Links
  useEffect(() => {
    if (!authReady || !uid) {
      setQuotes([]);
      setInventory([]);
      setContracts([]);
      setSuppliers([]);
      setSupplierPurchases([]);
      setPublicSnapshots([]);
      return;
    }
    const unsubQuotes = onSnapshot(
      query(collection(db, 'quotes'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<QuoteRecord, 'id'>) }));
        rows.sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));
        setQuotes(rows);
      },
      (err) => reportSyncError(err, OperationType.LIST, 'quotes'),
    );
    const unsubInv = onSnapshot(
      query(collection(db, 'inventory'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<InventoryItemRecord, 'id'>),
        }));
        rows.sort((a, b) => a.name.localeCompare(b.name));
        setInventory(rows);
      },
      (err) => reportSyncError(err, OperationType.LIST, 'inventory'),
    );
    const unsubContracts = onSnapshot(
      query(collection(db, 'contracts'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MaintenanceContractRecord, 'id'>),
        }));
        rows.sort((a, b) => (a.nextVisitDate || '9999').localeCompare(b.nextVisitDate || '9999'));
        setContracts(rows);
      },
      (err) => reportSyncError(err, OperationType.LIST, 'contracts'),
    );
    const unsubSuppliers = onSnapshot(
      query(collection(db, 'suppliers'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SupplierRecord, 'id'>),
        }));
        rows.sort((a, b) => a.name.localeCompare(b.name));
        setSuppliers(rows);
      },
      (err) => reportSyncError(err, OperationType.LIST, 'suppliers'),
    );
    const unsubSupplierPurchases = onSnapshot(
      query(collection(db, 'supplierPurchases'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SupplierPurchaseRecord, 'id'>),
        }));
        rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setSupplierPurchases(rows);
      },
      (err) => reportSyncError(err, OperationType.LIST, 'supplierPurchases'),
    );
    const unsubPublic = onSnapshot(
      query(collection(db, 'publicTickets'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          token: d.id,
          ...(d.data() as Omit<PublicTicketSnapshotRecord, 'token'>),
        }));
        setPublicSnapshots(rows);
      },
      (err) => reportSyncError(err, OperationType.LIST, 'publicTickets'),
    );
    return () => {
      unsubQuotes();
      unsubInv();
      unsubContracts();
      unsubSuppliers();
      unsubSupplierPurchases();
      unsubPublic();
    };
  }, [authReady, uid, reportSyncError]);

  const handleLookupByRef = useCallback(
    (rawRef: string) => {
      const trackToken = extractTrackTokenFromQr(rawRef);
      if (trackToken) {
        const snap = publicSnapshots.find((s) => s.token.toUpperCase() === trackToken);
        const foundByToken = snap ? tickets.find((item) => item.id === snap.ticketId) : undefined;
        if (foundByToken) {
          setDetailTicket(foundByToken);
          setQuickLookup('');
          if (view === 'scanner') setView('tickets');
          return;
        }
        showToast(`${t.quickLookupNotFound} (${trackToken})`);
        return;
      }
      const clean = extractFicheRefFromQr(rawRef);
      if (!clean) return;
      const found = tickets.find((item) => item.ticketNumber.toUpperCase() === clean);
      if (found) {
        setDetailTicket(found);
        setQuickLookup('');
        if (view === 'scanner') setView('tickets');
      } else {
        showToast(`${t.quickLookupNotFound} (${clean})`);
      }
    },
    [publicSnapshots, tickets, view, showToast, t.quickLookupNotFound],
  );

  // Automatically open ?fiche=REF once tickets have loaded
  useEffect(() => {
    if (!uid || ticketsLoading || !pendingDeepLinkRef.current) return;
    const refToOpen = pendingDeepLinkRef.current;
    pendingDeepLinkRef.current = null;
    handleLookupByRef(refToOpen);
  }, [uid, ticketsLoading, handleLookupByRef]);

  const effectiveBusiness: BusinessProfileData = useMemo(() => {
    if (businessRecord) {
      const { createdAt: _c, updatedAt: _u, ...rest } = businessRecord;
      return rest;
    }
    return createDefaultBusinessProfile(uid ?? 'owner');
  }, [businessRecord, uid]);

  const handleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          uiLang === 'ar'
            ? `النطاق (${host}) غير مصرح به في Firebase. أضفه في Firebase Console ← Authentication ← Settings ← Authorized domains.`
            : `Domaine non autorisé (${host}). Ajoutez-le dans Firebase Console → Authentication → Settings → Authorized domains.`,
        );
      } else {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setSelectedIds([]);
    setEditingRecord(null);
    setEditorDraft(null);
    setDetailTicket(null);
    setPrintModalTicket(null);
    setView('dashboard');
  };

  const handleSaveBusiness = async (data: BusinessProfileData) => {
    const activeUid = requireUid(`businessProfiles/${uid ?? 'unknown'}`, OperationType.WRITE);
    setSaving(true);
    const path = `businessProfiles/${activeUid}`;
    const clean = sanitizeBusinessProfilePayload({ ...data, ownerId: activeUid });
    try {
      const bizRef = doc(db, 'businessProfiles', activeUid);
      const { ownerId: _o, ...updatable } = clean;
      await safeUpdateOrRepairDoc({
        ref: bizRef,
        patch: updatable,
        activeUid,
        fullClean: clean,
      });
      const fresh = await getDoc(bizRef);
      if (fresh.exists()) {
        const freshData = fresh.data() as Partial<BusinessProfileRecord>;
        setBusinessRecord({
          ...clean,
          ...freshData,
          ownerId: activeUid,
          createdAt: freshData.createdAt ?? null,
          updatedAt: freshData.updatedAt ?? null,
        });
      } else {
        setBusinessRecord({ ...clean, createdAt: null, updatedAt: null });
      }
      const activeSnaps = publicSnapshots.filter((s) => s.publicEnabled);
      for (const snap of activeSnaps) {
        try {
          await updateDocOfflineSafe(doc(db, 'publicTickets', snap.token), {
            companyName: clean.companyName || 'Service Froid & Clim',
            companyPhone: clean.phone,
            companyAddress: clean.address,
            companyMapUrl: clean.mapUrl ?? '',
            accentColor: clean.accentColor,
            updatedAt: serverTimestamp(),
          });
        } catch (syncErr) {
          console.warn('Public snapshot business sync warning:', syncErr);
        }
      }
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.WRITE, path);
    } finally {
      setSaving(false);
    }
  };

  const existingTicketNumbers = useMemo(
    () => tickets.map((item) => item.ticketNumber),
    [tickets],
  );

  const getPreviewTicketNumber = useCallback(
    (category: ServiceTicketData['equipmentCategory']) =>
      computeNextSequentialPreview(
        ticketCounter,
        existingTicketNumbers,
        effectiveBusiness.numberingMode,
        effectiveBusiness.ticketPrefix || 'FC',
        category,
      ),
    [
      ticketCounter,
      existingTicketNumbers,
      effectiveBusiness.numberingMode,
      effectiveBusiness.ticketPrefix,
    ],
  );

  const openAgendaWithPrefill = useCallback((prefill: Partial<AppointmentData>) => {
    setDetailTicket(null);
    setAgendaPrefill(prefill);
    setView('agenda');
  }, []);

  const openNewTicketEditor = (
    prefill?: Partial<
      ClientPrefill & {
        reportedIssue?: string;
        technicianName?: string;
        notes?: string;
        dueDate?: string;
        deviceType?: string;
        equipmentCategory?: ServiceTicketData['equipmentCategory'];
      }
    >,
  ) => {
    if (!uid) return;
    setDetailTicket(null);
    setEditingRecord(null);
    const category = prefill?.equipmentCategory ?? 'clim';
    const nextRef = getPreviewTicketNumber(category);
    const base = createEmptyTicketDraft(uid, effectiveBusiness, nextRef);
    setEditorDraft(
      prefill
        ? {
            ...base,
            equipmentCategory: category,
            clientName: prefill.clientName ?? base.clientName,
            clientPhone: prefill.clientPhone ?? base.clientPhone,
            clientEmail: prefill.clientEmail ?? base.clientEmail,
            clientAddress: prefill.clientAddress ?? base.clientAddress,
            clientMapUrl: prefill.clientMapUrl ?? base.clientMapUrl,
            reportedIssue: prefill.reportedIssue ?? base.reportedIssue,
            technicianName: prefill.technicianName ?? base.technicianName,
            notes: prefill.notes ?? base.notes,
            dueDate: prefill.dueDate ?? base.dueDate,
            deviceType: prefill.deviceType ?? base.deviceType,
          }
        : base,
    );
    setView('editor');
  };

  const openEditTicketEditor = (ticket: ServiceTicketRecord) => {
    setDetailTicket(null);
    setPrintModalTicket(null);
    setEditingRecord(ticket);
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = ticket;
    setEditorDraft(rest);
    setView('editor');
  };

  const openWarrantyTicket = (source: ServiceTicketRecord) => {
    if (!uid) return;
    setDetailTicket(null);
    setPrintModalTicket(null);
    setEditingRecord(null);
    const nextRef = getPreviewTicketNumber(source.equipmentCategory);
    const fresh = createEmptyTicketDraft(uid, effectiveBusiness, nextRef);
    setEditorDraft({
      ...fresh,
      clientName: source.clientName,
      clientPhone: source.clientPhone,
      clientEmail: source.clientEmail,
      clientAddress: source.clientAddress,
      clientMapUrl: source.clientMapUrl ?? '',
      equipmentCategory: source.equipmentCategory,
      deviceType: source.deviceType,
      deviceBrand: source.deviceBrand,
      deviceModel: source.deviceModel,
      capacity: source.capacity,
      refrigerantGas: source.refrigerantGas,
      serialNumber: source.serialNumber,
      currency: source.currency,
      stickerSize: source.stickerSize,
      stickerTheme: source.stickerTheme,
      stickerLang: source.stickerLang,
      parentTicketNumber: source.ticketNumber,
      priority: 'urgent',
    });
    setView('editor');
  };

  const handleSaveTicket = async (
    data: ServiceTicketData,
    printAfter: boolean,
    usedStock?: { item: InventoryItemRecord; qty: number; unitSalePrice?: number }[],
  ) => {
    const activeUid = requireUid(
      editingRecord ? `tickets/${editingRecord.id}` : 'tickets',
      editingRecord ? OperationType.UPDATE : OperationType.CREATE,
    );
    setSaving(true);
    try {
      let finalTicketNumber = data.ticketNumber;
      if (!editingRecord && effectiveBusiness.numberingMode !== 'manual') {
        const result = await allocateNextTicketNumber(
          activeUid,
          effectiveBusiness.numberingMode,
          effectiveBusiness.ticketPrefix || 'FC',
          data.equipmentCategory,
          existingTicketNumbers,
        );
        finalTicketNumber = result.allocated;
        setTicketCounter(result.counter);
      }

      const clean = sanitizeTicketPayload({
        ...data,
        ownerId: activeUid,
        ticketNumber: finalTicketNumber,
      });

      const deductUsedStock = async () => {
        if (!usedStock || usedStock.length === 0) return { deducted: false, costRecorded: 0 };
        let costRecorded = 0;
        const latestById = new Map<string, InventoryItemRecord>();
        try {
          for (const entry of usedStock) {
            if (entry.qty > 0) {
              const currentItem = latestById.get(entry.item.id) ?? entry.item;
              const recorded = await consumeStockForTicket(
                currentItem,
                entry.qty,
                clean.ticketNumber,
                clean.receivedDate || getLocalIsoDate(),
                entry.unitSalePrice,
              );
              latestById.set(currentItem.id, {
                ...currentItem,
                quantity: Math.max(0, Number((currentItem.quantity - entry.qty).toFixed(2))),
              });
              costRecorded += recorded;
            }
          }
          return { deducted: true, costRecorded: Number(costRecorded.toFixed(2)) };
        } catch (stockErr) {
          console.warn('Stock deduction warning after ticket save:', stockErr);
          return { deducted: false, costRecorded: 0 };
        }
      };

      if (editingRecord) {
        const { ownerId: _o, ticketNumber: _t, ...updatable } = clean;
        await updateTicketDocResilient({
          ticketId: editingRecord.id,
          patch: updatable,
          activeUid,
          fullClean: clean,
        });
        const stockResult = await deductUsedStock();
        const existingSnap = publicSnapshots.find((s) => s.ticketId === editingRecord.id);
        if (existingSnap && existingSnap.publicEnabled) {
          try {
            const synced = sanitizePublicSnapshotPayload({
              ownerId: activeUid,
              ticketId: editingRecord.id,
              ticketNumber: clean.ticketNumber,
              companyName: effectiveBusiness.companyName,
              companyPhone: effectiveBusiness.phone,
              companyAddress: effectiveBusiness.address,
              companyMapUrl: effectiveBusiness.mapUrl ?? '',
              accentColor: effectiveBusiness.accentColor,
              deviceType: clean.deviceType,
              deviceBrand: clean.deviceBrand,
              status: clean.status,
              receivedDate: clean.receivedDate,
              dueDate: clean.dueDate,
              nextMaintenanceDate: clean.nextMaintenanceDate,
              warrantyDays: clean.warrantyDays,
              warrantyTerms: clean.warrantyTerms ?? '',
              constat: clean.constat ?? '',
              serviceSummary: clean.servicePerformed || clean.reportedIssue,
              estimatedCost: clean.estimatedCost,
              depositPaid: clean.depositPaid,
              currency: clean.currency,
              publicEnabled: true,
            });
            const { ownerId: _so, ticketId: _st, ...syncUpdatable } = synced;
            await safeUpdateOrRepairDoc({
              ref: doc(db, 'publicTickets', existingSnap.token),
              patch: syncUpdatable,
              activeUid,
              fullClean: synced,
            });
          } catch (syncErr) {
            console.warn('Public snapshot ticket sync warning:', syncErr);
          }
        }
        showToast(
          stockResult.deducted
            ? stockResult.costRecorded > 0
              ? `${t.savedSuccess} · ${
                  uiLang === 'fr'
                    ? `Stock déduit & coût (${formatMoney(stockResult.costRecorded, clean.currency)}) lié`
                    : `تم خصم المخزون وربط التكلفة (${formatMoney(stockResult.costRecorded, clean.currency)})`
                }`
              : `${t.savedSuccess} · ${uiLang === 'fr' ? 'Stock déduit' : 'تم خصم المخزون'}`
            : t.savedSuccess,
        );
        if (printAfter) {
          setTimeout(() => window.print(), 120);
        } else {
          setView('tickets');
        }
      } else {
        const newRef = doc(collection(db, 'tickets'));
        try {
          await setDocOfflineSafe(newRef, {
            ...clean,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (createErr) {
          if (!isPermissionDeniedError(createErr)) throw createErr;
          const legacyClean = toLegacyCompatibleTicketPayload(clean);
          try {
            await setDocOfflineSafe(newRef, {
              ...legacyClean,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (legacyErr) {
            if (!isPermissionDeniedError(legacyErr)) throw legacyErr;
            const minimalClean = toMinimalLegacyTicketPayload(clean);
            await setDocOfflineSafe(newRef, {
              ...minimalClean,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        const stockResult = await deductUsedStock();
        showToast(
          stockResult.deducted
            ? stockResult.costRecorded > 0
              ? `${t.savedSuccess} · ${clean.ticketNumber} · ${
                  uiLang === 'fr'
                    ? `Stock déduit & coût (${formatMoney(stockResult.costRecorded, clean.currency)})`
                    : `تم خصم المخزون والتكلفة (${formatMoney(stockResult.costRecorded, clean.currency)})`
                }`
              : `${t.savedSuccess} · ${clean.ticketNumber} · ${uiLang === 'fr' ? 'Stock déduit' : 'تم خصم المخزون'}`
            : `${t.savedSuccess} · ${clean.ticketNumber}`,
        );
        if (printAfter) {
          setPrintModalTicket({
            ...clean,
            id: newRef.id,
            createdAt: null,
            updatedAt: null,
          });
          setView('tickets');
          setTimeout(() => window.print(), 200);
        } else {
          setView('tickets');
        }
      }
    } catch (error) {
      const diag = (error as { diag?: string })?.diag;
      notifyWriteError(
        error,
        editingRecord ? OperationType.UPDATE : OperationType.CREATE,
        editingRecord ? `tickets/${editingRecord.id}` : 'tickets',
        diag,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (ticket: ServiceTicketRecord, nextStatus: TicketStatus) => {
    const path = `tickets/${ticket.id}`;
    const activeUid = requireUid(path, OperationType.UPDATE);
    try {
      const { id: _id, createdAt: _c, updatedAt: _u, ...ticketFields } = ticket;
      const clean = sanitizeTicketPayload({
        ...ticketFields,
        ownerId: activeUid,
        status: nextStatus,
      });
      await updateTicketDocResilient({
        ticketId: ticket.id,
        patch: { status: nextStatus },
        activeUid,
        fullClean: clean,
      });
      const existingSnap = publicSnapshots.find((s) => s.ticketId === ticket.id);
      if (existingSnap && existingSnap.publicEnabled) {
        try {
          const synced = sanitizePublicSnapshotPayload({
            ownerId: activeUid,
            ticketId: ticket.id,
            ticketNumber: clean.ticketNumber,
            companyName: effectiveBusiness.companyName,
            companyPhone: effectiveBusiness.phone,
            companyAddress: effectiveBusiness.address,
            companyMapUrl: effectiveBusiness.mapUrl ?? '',
            accentColor: effectiveBusiness.accentColor,
            deviceType: clean.deviceType,
            deviceBrand: clean.deviceBrand,
            status: nextStatus,
            receivedDate: clean.receivedDate,
            dueDate: clean.dueDate,
            nextMaintenanceDate: clean.nextMaintenanceDate,
            warrantyDays: clean.warrantyDays,
            warrantyTerms: clean.warrantyTerms ?? '',
            constat: clean.constat ?? '',
            serviceSummary: clean.servicePerformed || clean.reportedIssue,
            estimatedCost: clean.estimatedCost,
            depositPaid: clean.depositPaid,
            currency: clean.currency,
            publicEnabled: true,
          });
          const { ownerId: _so, ticketId: _st, ...syncUpdatable } = synced;
          await safeUpdateOrRepairDoc({
            ref: doc(db, 'publicTickets', existingSnap.token),
            patch: {
              status: nextStatus,
              companyAddress: effectiveBusiness.address.trim().slice(0, 180),
              companyMapUrl: (effectiveBusiness.mapUrl ?? '').trim().slice(0, 400),
              warrantyTerms: (clean.warrantyTerms ?? '').trim().slice(0, 240),
              estimatedCost: clean.estimatedCost,
              depositPaid: clean.depositPaid,
              currency: clean.currency,
            },
            activeUid,
            fullClean: synced,
            fullUpdatable: syncUpdatable,
          });
        } catch (syncErr) {
          console.warn('Public snapshot status sync warning:', syncErr);
        }
      }
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.UPDATE, path);
    }
  };

  const handleDeleteTicket = async (ticket: ServiceTicketRecord) => {
    const path = `tickets/${ticket.id}`;
    requireUid(path, OperationType.DELETE);
    try {
      await deleteDocOfflineSafe(doc(db, 'tickets', ticket.id));
      const linkedSnap = publicSnapshots.find((s) => s.ticketId === ticket.id);
      if (linkedSnap) {
        await deleteDocOfflineSafe(doc(db, 'publicTickets', linkedSnap.token));
      }
      setSelectedIds((prev) => prev.filter((id) => id !== ticket.id));
      if (detailTicket?.id === ticket.id) setDetailTicket(null);
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.DELETE, path);
    }
  };

  const handleAddExpense = async (data: ExpenseEntryData) => {
    const activeUid = requireUid('expenses', OperationType.CREATE);
    const clean = sanitizeExpensePayload({ ...data, ownerId: activeUid });
    try {
      await addDocOfflineSafe(collection(db, 'expenses'), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.CREATE, 'expenses');
    }
  };

  const handleUpdateExpense = async (expenseId: string, data: ExpenseEntryData) => {
    const activeUid = requireUid(`expenses/${expenseId}`, OperationType.UPDATE);
    const clean = sanitizeExpensePayload({ ...data, ownerId: activeUid });
    const { ownerId: _o, ...updatable } = clean;
    try {
      await safeUpdateOrRepairDoc({
        ref: doc(db, 'expenses', expenseId),
        patch: updatable,
        activeUid,
        fullClean: clean,
      });
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.UPDATE, `expenses/${expenseId}`);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    requireUid(`expenses/${expenseId}`, OperationType.DELETE);
    try {
      await deleteDocOfflineSafe(doc(db, 'expenses', expenseId));
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.DELETE, `expenses/${expenseId}`);
    }
  };

  const handleCollectBalance = async (ticket: ServiceTicketRecord) => {
    const path = `tickets/${ticket.id}`;
    const activeUid = requireUid(path, OperationType.UPDATE);
    try {
      const { id: _id, createdAt: _c, updatedAt: _u, ...ticketFields } = ticket;
      const clean = sanitizeTicketPayload({
        ...ticketFields,
        ownerId: activeUid,
        depositPaid: ticket.estimatedCost,
      });
      await updateTicketDocResilient({
        ticketId: ticket.id,
        patch: { depositPaid: clean.estimatedCost },
        activeUid,
        fullClean: clean,
      });
      setDetailTicket((prev) =>
        prev && prev.id === ticket.id ? { ...prev, depositPaid: clean.estimatedCost } : prev,
      );
      const existingSnap = publicSnapshots.find((s) => s.ticketId === ticket.id);
      if (existingSnap && existingSnap.publicEnabled) {
        try {
          const synced = sanitizePublicSnapshotPayload({
            ownerId: activeUid,
            ticketId: ticket.id,
            ticketNumber: clean.ticketNumber,
            companyName: effectiveBusiness.companyName,
            companyPhone: effectiveBusiness.phone,
            companyAddress: effectiveBusiness.address,
            companyMapUrl: effectiveBusiness.mapUrl ?? '',
            accentColor: effectiveBusiness.accentColor,
            deviceType: clean.deviceType,
            deviceBrand: clean.deviceBrand,
            status: clean.status,
            receivedDate: clean.receivedDate,
            dueDate: clean.dueDate,
            nextMaintenanceDate: clean.nextMaintenanceDate,
            warrantyDays: clean.warrantyDays,
            warrantyTerms: clean.warrantyTerms ?? '',
            constat: clean.constat ?? '',
            serviceSummary: clean.servicePerformed || clean.reportedIssue,
            estimatedCost: clean.estimatedCost,
            depositPaid: clean.depositPaid,
            currency: clean.currency,
            publicEnabled: true,
          });
          const { ownerId: _so, ticketId: _st, ...syncUpdatable } = synced;
          await safeUpdateOrRepairDoc({
            ref: doc(db, 'publicTickets', existingSnap.token),
            patch: {
              companyAddress: effectiveBusiness.address.trim().slice(0, 180),
              companyMapUrl: (effectiveBusiness.mapUrl ?? '').trim().slice(0, 400),
              estimatedCost: clean.estimatedCost,
              depositPaid: clean.depositPaid,
              currency: clean.currency,
            },
            activeUid,
            fullClean: synced,
            fullUpdatable: syncUpdatable,
          });
        } catch (syncErr) {
          console.warn('Public snapshot balance sync warning:', syncErr);
        }
      }
      showToast(uiLang === 'fr' ? 'Solde encaissé' : 'تم تحصيل الباقي بنجاح');
    } catch (error) {
      notifyWriteError(error, OperationType.UPDATE, path);
    }
  };

  const handleAddCostToTicket = async (ticket: ServiceTicketRecord, addedAmount: number) => {
    if (addedAmount <= 0) return;
    const path = `tickets/${ticket.id}`;
    const activeUid = requireUid(path, OperationType.UPDATE);
    const currentSplit = getTicketPriceBreakdown(ticket);
    const nextPartsRaw = Number((currentSplit.partsCost + addedAmount).toFixed(2));
    const nextEstimatedRaw = Number((currentSplit.serviceCost + nextPartsRaw).toFixed(2));
    try {
      const { id: _id, createdAt: _c, updatedAt: _u, ...ticketFields } = ticket;
      const clean = sanitizeTicketPayload({
        ...ticketFields,
        ownerId: activeUid,
        serviceCost: currentSplit.serviceCost,
        partsCost: nextPartsRaw,
        estimatedCost: nextEstimatedRaw,
      });
      await updateTicketDocResilient({
        ticketId: ticket.id,
        patch: {
          serviceCost: clean.serviceCost,
          partsCost: clean.partsCost,
          estimatedCost: clean.estimatedCost,
        },
        activeUid,
        fullClean: clean,
      });
      setDetailTicket((prev) =>
        prev && prev.id === ticket.id
          ? {
              ...prev,
              serviceCost: clean.serviceCost,
              partsCost: clean.partsCost,
              estimatedCost: clean.estimatedCost,
            }
          : prev,
      );
      const existingSnap = publicSnapshots.find((s) => s.ticketId === ticket.id);
      if (existingSnap && existingSnap.publicEnabled) {
        try {
          const synced = sanitizePublicSnapshotPayload({
            ownerId: activeUid,
            ticketId: ticket.id,
            ticketNumber: clean.ticketNumber,
            companyName: effectiveBusiness.companyName,
            companyPhone: effectiveBusiness.phone,
            companyAddress: effectiveBusiness.address,
            companyMapUrl: effectiveBusiness.mapUrl ?? '',
            accentColor: effectiveBusiness.accentColor,
            deviceType: clean.deviceType,
            deviceBrand: clean.deviceBrand,
            status: clean.status,
            receivedDate: clean.receivedDate,
            dueDate: clean.dueDate,
            nextMaintenanceDate: clean.nextMaintenanceDate,
            warrantyDays: clean.warrantyDays,
            warrantyTerms: clean.warrantyTerms ?? '',
            constat: clean.constat ?? '',
            serviceSummary: clean.servicePerformed || clean.reportedIssue,
            estimatedCost: clean.estimatedCost,
            depositPaid: clean.depositPaid,
            currency: clean.currency,
            publicEnabled: true,
          });
          const { ownerId: _so, ticketId: _st, ...syncUpdatable } = synced;
          await safeUpdateOrRepairDoc({
            ref: doc(db, 'publicTickets', existingSnap.token),
            patch: {
              companyAddress: effectiveBusiness.address.trim().slice(0, 180),
              companyMapUrl: (effectiveBusiness.mapUrl ?? '').trim().slice(0, 400),
              estimatedCost: clean.estimatedCost,
              depositPaid: clean.depositPaid,
              currency: clean.currency,
            },
            activeUid,
            fullClean: synced,
            fullUpdatable: syncUpdatable,
          });
        } catch (syncErr) {
          console.warn('Public snapshot cost sync warning:', syncErr);
        }
      }
    } catch (error) {
      notifyWriteError(error, OperationType.UPDATE, path);
    }
  };

  // --- Quotes (Devis) ---
  const handleSaveQuote = async (data: QuoteData, existingId?: string) => {
    const path = existingId ? `quotes/${existingId}` : 'quotes';
    const activeUid = requireUid(path, existingId ? OperationType.UPDATE : OperationType.CREATE);
    const clean = sanitizeQuotePayload({ ...data, ownerId: activeUid });
    try {
      if (existingId) {
        const { ownerId: _o, ...updatable } = clean;
        await safeUpdateOrRepairDoc({
          ref: doc(db, 'quotes', existingId),
          patch: updatable,
          activeUid,
          fullClean: clean,
        });
      } else {
        await addDocOfflineSafe(collection(db, 'quotes'), {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const handleDeleteQuote = async (quote: QuoteRecord) => {
    requireUid(`quotes/${quote.id}`, OperationType.DELETE);
    try {
      await deleteDocOfflineSafe(doc(db, 'quotes', quote.id));
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.DELETE, `quotes/${quote.id}`);
    }
  };

  const handleConvertQuoteToTicket = async (quote: QuoteRecord) => {
    const activeUid = requireUid('tickets', OperationType.CREATE);
    try {
      let nextNum = generateFallbackTicketNumber(effectiveBusiness.ticketPrefix || 'FC');
      if (effectiveBusiness.numberingMode !== 'manual') {
        const result = await allocateNextTicketNumber(
          activeUid,
          effectiveBusiness.numberingMode,
          effectiveBusiness.ticketPrefix || 'FC',
          quote.equipmentCategory,
          existingTicketNumbers,
        );
        nextNum = result.allocated;
        setTicketCounter(result.counter);
      }
      // Match stock items referenced in quote lines BEFORE creating ticket so partsCost/serviceCost split is exact
      const deductions = new Map<
        string,
        { item: InventoryItemRecord; qty: number; lineRevenue: number }
      >();
      let rawMatchedRevenue = 0;
      for (const qLine of quote.items) {
        const labelNorm = qLine.label.trim().toLowerCase();
        if (!labelNorm || qLine.qty <= 0) continue;
        const matched = inventory.find((inv) => {
          const nameOnly = inv.name.trim().toLowerCase();
          const skuNorm = inv.sku.trim().toLowerCase();
          const withSku = skuNorm ? `${nameOnly} (${skuNorm})` : nameOnly;
          return (
            labelNorm === withSku ||
            labelNorm === nameOnly ||
            (skuNorm.length >= 2 && labelNorm.includes(`(${skuNorm})`))
          );
        });
        if (matched) {
          const lineRev = Math.max(0, Number(((qLine.unitPrice || 0) * qLine.qty).toFixed(2)));
          rawMatchedRevenue += lineRev;
          const prev = deductions.get(matched.id);
          deductions.set(matched.id, {
            item: matched,
            qty: Number(((prev?.qty ?? 0) + qLine.qty).toFixed(2)),
            lineRevenue: Number(((prev?.lineRevenue ?? 0) + lineRev).toFixed(2)),
          });
        }
      }
      const quoteSubtotalRef =
        quote.subtotal > 0
          ? quote.subtotal
          : quote.items.reduce((sum, i) => sum + Math.max(0, (i.unitPrice || 0) * (i.qty || 0)), 0);
      const revenueScale =
        quote.total > 0 && quoteSubtotalRef > 0 ? quote.total / quoteSubtotalRef : 1;
      const matchedPartsRevenue = Number(
        Math.min(Math.max(0, quote.total), Math.max(0, rawMatchedRevenue * revenueScale)).toFixed(2),
      );
      const matchedServiceRevenue = Number(
        Math.max(0, quote.total - matchedPartsRevenue).toFixed(2),
      );

      const baseDraft = createEmptyTicketDraft(activeUid, effectiveBusiness, nextNum);
      const summary = quote.items.map((i) => `${i.label} (${i.qty}×)`).join(', ');
      const ticketData = sanitizeTicketPayload({
        ...baseDraft,
        ticketNumber: nextNum,
        clientName: quote.clientName,
        clientPhone: quote.clientPhone || '0000000000',
        clientAddress: quote.clientAddress,
        equipmentCategory: quote.equipmentCategory,
        deviceType: quote.deviceSummary || 'Équipement Froid & Clim',
        reportedIssue: summary || quote.deviceSummary || `Devis ${quote.quoteNumber}`,
        serviceCost: matchedServiceRevenue,
        partsCost: matchedPartsRevenue,
        estimatedCost: quote.total,
        currency: quote.currency,
        notes: `Converti depuis devis ${quote.quoteNumber}`,
      });
      const newTicketRef = doc(collection(db, 'tickets'));
      try {
        await setDocOfflineSafe(newTicketRef, {
          ...ticketData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (ticketErr) {
        if (!isPermissionDeniedError(ticketErr)) throw ticketErr;
        try {
          await setDocOfflineSafe(newTicketRef, {
            ...toLegacyCompatibleTicketPayload(ticketData),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (legacyErr) {
          if (!isPermissionDeniedError(legacyErr)) throw legacyErr;
          await setDocOfflineSafe(newTicketRef, {
            ...toMinimalLegacyTicketPayload(ticketData),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      const { id: _qid, createdAt: _qc, updatedAt: _qu, ...quoteFields } = quote;
      const quoteClean = sanitizeQuotePayload({
        ...quoteFields,
        ownerId: activeUid,
        status: 'converted',
        convertedTicketNumber: ticketData.ticketNumber,
      });
      const { ownerId: _qo, ...quoteFullUpdatable } = quoteClean;
      await safeUpdateOrRepairDoc({
        ref: doc(db, 'quotes', quote.id),
        patch: {
          status: 'converted',
          convertedTicketNumber: ticketData.ticketNumber,
        },
        activeUid,
        fullClean: quoteClean,
        fullUpdatable: quoteFullUpdatable,
      });

      // Automatically deduct matching stock items referenced in quote lines with exact effective exit sale price
      for (const d of deductions.values()) {
        const effectiveUnitSalePrice =
          d.qty > 0 ? Number(((d.lineRevenue * revenueScale) / d.qty).toFixed(2)) : undefined;
        await consumeStockForTicket(
          d.item,
          d.qty,
          ticketData.ticketNumber,
          ticketData.receivedDate || getLocalIsoDate(),
          effectiveUnitSalePrice,
        );
      }

      const stockNote =
        deductions.size > 0
          ? uiLang === 'fr'
            ? ` · ${deductions.size} article(s) déduit(s) du Stock`
            : ` · تم خصم ${deductions.size} صنف من المخزون`
          : '';
      showToast(
        (uiLang === 'fr'
          ? `Converti en fiche ${ticketData.ticketNumber}`
          : `تم التحويل لتذكرة ${ticketData.ticketNumber}`) + stockNote,
      );
      setView('tickets');
    } catch (error) {
      notifyWriteError(error, OperationType.CREATE, 'tickets');
    }
  };

  // --- Inventory (Stock) ---
  const handleSaveInventoryItem = async (data: InventoryItemData, existingId?: string) => {
    const path = existingId ? `inventory/${existingId}` : 'inventory';
    const activeUid = requireUid(path, existingId ? OperationType.UPDATE : OperationType.CREATE);
    const clean = sanitizeInventoryItemPayload({ ...data, ownerId: activeUid });
    try {
      if (existingId) {
        const { ownerId: _o, ...updatable } = clean;
        await safeUpdateOrRepairDoc({
          ref: doc(db, 'inventory', existingId),
          patch: updatable,
          activeUid,
          fullClean: clean,
        });
      } else {
        await addDocOfflineSafe(collection(db, 'inventory'), {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const handleDeleteInventoryItem = async (item: InventoryItemRecord) => {
    requireUid(`inventory/${item.id}`, OperationType.DELETE);
    try {
      await deleteDocOfflineSafe(doc(db, 'inventory', item.id));
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.DELETE, `inventory/${item.id}`);
    }
  };

  const handleAdjustInventoryQty = async (item: InventoryItemRecord, delta: number) => {
    const path = `inventory/${item.id}`;
    const activeUid = requireUid(path, OperationType.UPDATE);
    const nextQty = Math.max(0, Number((item.quantity + delta).toFixed(2)));
    const { id: _id, createdAt: _c, updatedAt: _u, ...itemFields } = item;
    const clean = sanitizeInventoryItemPayload({
      ...itemFields,
      ownerId: activeUid,
      quantity: nextQty,
    });
    const { ownerId: _o, ...fullUpdatable } = clean;
    try {
      await safeUpdateOrRepairDoc({
        ref: doc(db, 'inventory', item.id),
        patch: { quantity: clean.quantity },
        activeUid,
        fullClean: clean,
        fullUpdatable,
      });
    } catch (error) {
      notifyWriteError(error, OperationType.UPDATE, path);
    }
  };

  /**
   * Deducts inventory quantity AND records the consumed part's unitCost * qty
   * as a linked [TICKET_NUMBER][STOCK] cost entry so per-client profitability
   * reflects exact COGS without double-counting cashflow purchases.
   */
  const consumeStockForTicket = async (
    item: InventoryItemRecord,
    qty: number,
    ticketNumber: string,
    date?: string,
    unitSalePrice?: number,
  ): Promise<number> => {
    if (qty <= 0) return 0;
    await handleAdjustInventoryQty(item, -qty);
    const unitCost = Math.max(0, Number(item.unitCost) || 0);
    const costTotal = Number((unitCost * qty).toFixed(2));
    const hasSalePrice =
      unitSalePrice !== undefined && Number.isFinite(unitSalePrice) && unitSalePrice >= 0;
    if (ticketNumber && (costTotal > 0 || (hasSalePrice && (unitSalePrice as number) > 0))) {
      const activeUid = requireUid('expenses', OperationType.CREATE);
      const cleanExp = sanitizeExpensePayload({
        ownerId: activeUid,
        date: date || getLocalIsoDate(),
        category: item.category === 'gaz' ? 'gaz' : 'pieces',
        label: `${item.name} (${qty} ${item.unit})`.slice(0, 100),
        amount: costTotal,
        currency: item.currency,
        note: buildStockOutNote(
          ticketNumber,
          uiLang === 'fr' ? 'Sortie Stock' : 'سحب من المخزون',
          item.sku,
          hasSalePrice ? unitSalePrice : undefined,
        ),
      });
      await addDocOfflineSafe(collection(db, 'expenses'), {
        ...cleanExp,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return costTotal;
    }
    return 0;
  };

  const handleSyncStockFromExpense = async (payload: FinanceStockSyncPayload) => {
    if (payload.existingItem && payload.deltaQty > 0) {
      await handleSyncStockFromPurchase({
        existingItem: payload.existingItem,
        deltaQty: payload.deltaQty,
        unitCost: payload.unitCost,
      });
    } else if (payload.newItem) {
      await handleSaveInventoryItem(payload.newItem);
    }
  };

  const handleSyncStockFromPurchase = async (payload: {
    existingItem?: InventoryItemRecord;
    deltaQty: number;
    unitCost?: number;
    supplierName?: string;
    newItem?: InventoryItemData;
  }) => {
    if (payload.existingItem && payload.deltaQty > 0) {
      const incomingCost = Number(payload.unitCost);
      const hasValidCost = Number.isFinite(incomingCost) && incomingCost > 0;
      const incomingSupplier = (payload.supplierName || '').trim().slice(0, 80);
      const shouldFillSupplier = Boolean(
        incomingSupplier && !(payload.existingItem.supplier || '').trim(),
      );
      if (hasValidCost || shouldFillSupplier) {
        const path = `inventory/${payload.existingItem.id}`;
        const activeUid = requireUid(path, OperationType.UPDATE);
        const { id: _id, createdAt: _c, updatedAt: _u, ...fields } = payload.existingItem;
        const oldQty = Math.max(0, payload.existingItem.quantity || 0);
        const newQty = Number((oldQty + payload.deltaQty).toFixed(2));
        const nextUnitCost = hasValidCost
          ? computeWeightedAverageCost(
              oldQty,
              payload.existingItem.unitCost,
              payload.deltaQty,
              incomingCost,
            )
          : payload.existingItem.unitCost;
        const clean = sanitizeInventoryItemPayload({
          ...fields,
          ownerId: activeUid,
          quantity: newQty,
          unitCost: nextUnitCost,
          supplier: shouldFillSupplier ? incomingSupplier : fields.supplier,
        });
        const { ownerId: _o, ...fullUpdatable } = clean;
        const patch: Record<string, unknown> = {
          quantity: clean.quantity,
          unitCost: clean.unitCost,
        };
        if (shouldFillSupplier) {
          patch.supplier = clean.supplier;
        }
        try {
          await safeUpdateOrRepairDoc({
            ref: doc(db, 'inventory', payload.existingItem.id),
            patch,
            activeUid,
            fullClean: clean,
            fullUpdatable,
          });
        } catch (error) {
          notifyWriteError(error, OperationType.UPDATE, path);
        }
      } else {
        await handleAdjustInventoryQty(payload.existingItem, payload.deltaQty);
      }
    } else if (payload.newItem) {
      await handleSaveInventoryItem(payload.newItem);
    }
  };

  const handleSellInventoryItem = async (payload: InventorySalePayload) => {
    const activeUid = requireUid('tickets', OperationType.CREATE);
    try {
      let nextNum = generateFallbackTicketNumber('VNT');
      if (effectiveBusiness.numberingMode !== 'manual') {
        const result = await allocateNextTicketNumber(
          activeUid,
          effectiveBusiness.numberingMode,
          effectiveBusiness.ticketPrefix || 'FC',
          'autre',
          existingTicketNumbers,
        );
        nextNum = result.allocated;
        setTicketCounter(result.counter);
      }
      const total = Math.max(0, Number((payload.qty * payload.unitPrice).toFixed(2)));
      const paid = Math.max(0, Math.min(total, Number(payload.paidAmount) || 0));
      const baseDraft = createEmptyTicketDraft(activeUid, effectiveBusiness, nextNum);
      const itemLabel = `${payload.item.name} (${payload.qty} ${payload.item.unit})`;
      const ticketData = sanitizeTicketPayload({
        ...baseDraft,
        ticketNumber: nextNum,
        status: 'delivered',
        equipmentCategory: 'autre',
        clientName: payload.clientName,
        clientPhone: payload.clientPhone,
        deviceType: payload.item.name.slice(0, 60),
        reportedIssue: `${uiLang === 'fr' ? 'Vente directe Stock' : 'بيع مباشر من المخزون'}: ${itemLabel}`.slice(0, 300),
        servicePerformed: `${payload.item.name} × ${payload.qty} ${payload.item.unit}`.slice(0, 300),
        serviceCost: 0,
        partsCost: total,
        estimatedCost: total,
        depositPaid: paid,
        warrantyDays: 0,
        warrantyTerms: '',
        currency: payload.item.currency,
        notes: (
          payload.note ||
          (uiLang === 'fr' ? 'Vente comptoir depuis Stock' : 'بيع مباشر من المخزون')
        ).slice(0, 240),
      });
      const newSaleRef = doc(collection(db, 'tickets'));
      try {
        await setDocOfflineSafe(newSaleRef, {
          ...ticketData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (saleErr) {
        if (!isPermissionDeniedError(saleErr)) throw saleErr;
        try {
          await setDocOfflineSafe(newSaleRef, {
            ...toLegacyCompatibleTicketPayload(ticketData),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (legacyErr) {
          if (!isPermissionDeniedError(legacyErr)) throw legacyErr;
          await setDocOfflineSafe(newSaleRef, {
            ...toMinimalLegacyTicketPayload(ticketData),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await consumeStockForTicket(
        payload.item,
        payload.qty,
        ticketData.ticketNumber,
        ticketData.receivedDate || getLocalIsoDate(),
        payload.unitPrice,
      );
      showToast(
        uiLang === 'fr'
          ? `Vente enregistrée (${ticketData.ticketNumber}) · Stock, coût & Finances mis à jour`
          : `تم تسجيل البيع (${ticketData.ticketNumber}) وتحديث المخزون والتكلفة والأرباح`,
      );
    } catch (error) {
      notifyWriteError(error, OperationType.CREATE, 'tickets');
    }
  };

  // --- Maintenance Contracts ---
  const handleSaveContract = async (data: MaintenanceContractData, existingId?: string) => {
    const path = existingId ? `contracts/${existingId}` : 'contracts';
    const activeUid = requireUid(path, existingId ? OperationType.UPDATE : OperationType.CREATE);
    const clean = sanitizeContractPayload({ ...data, ownerId: activeUid });
    try {
      if (existingId) {
        const { ownerId: _o, ...updatable } = clean;
        await safeUpdateOrRepairDoc({
          ref: doc(db, 'contracts', existingId),
          patch: updatable,
          activeUid,
          fullClean: clean,
        });
      } else {
        await addDocOfflineSafe(collection(db, 'contracts'), {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const handleDeleteContract = async (contract: MaintenanceContractRecord) => {
    requireUid(`contracts/${contract.id}`, OperationType.DELETE);
    try {
      await deleteDocOfflineSafe(doc(db, 'contracts', contract.id));
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.DELETE, `contracts/${contract.id}`);
    }
  };

  const handleLogContractVisit = async (contract: MaintenanceContractRecord) => {
    const path = `contracts/${contract.id}`;
    const activeUid = requireUid(path, OperationType.UPDATE);
    const freqMonths =
      contract.frequency === 'monthly'
        ? 1
        : contract.frequency === 'quarterly'
          ? 3
          : contract.frequency === 'semiannual'
            ? 6
            : 12;
    const today = new Date().toISOString().slice(0, 10);
    const nextVisit = addMonthsToIsoDate(contract.nextVisitDate || today, freqMonths);
    const { id: _id, createdAt: _c, updatedAt: _u, ...contractFields } = contract;
    const clean = sanitizeContractPayload({
      ...contractFields,
      ownerId: activeUid,
      visitsDone: contract.visitsDone + 1,
      nextVisitDate: nextVisit,
    });
    const { ownerId: _o, ...fullUpdatable } = clean;
    try {
      await safeUpdateOrRepairDoc({
        ref: doc(db, 'contracts', contract.id),
        patch: {
          visitsDone: clean.visitsDone,
          nextVisitDate: clean.nextVisitDate,
        },
        activeUid,
        fullClean: clean,
        fullUpdatable,
      });
      showToast(
        uiLang === 'fr'
          ? `Visite enregistrée · prochaine : ${nextVisit}`
          : `تم تسجيل الزيارة · القادمة: ${nextVisit}`,
      );
    } catch (error) {
      notifyWriteError(error, OperationType.UPDATE, path);
    }
  };

  const handleRenewContract = async (contract: MaintenanceContractRecord) => {
    const path = `contracts/${contract.id}`;
    const activeUid = requireUid(path, OperationType.UPDATE);
    const newEnd = addMonthsToIsoDate(contract.endDate, 12);
    const { id: _id, createdAt: _c, updatedAt: _u, ...contractFields } = contract;
    const clean = sanitizeContractPayload({
      ...contractFields,
      ownerId: activeUid,
      endDate: newEnd,
      status: 'active',
    });
    const { ownerId: _o, ...fullUpdatable } = clean;
    try {
      await safeUpdateOrRepairDoc({
        ref: doc(db, 'contracts', contract.id),
        patch: {
          endDate: clean.endDate,
          status: 'active',
        },
        activeUid,
        fullClean: clean,
        fullUpdatable,
      });
      showToast(uiLang === 'fr' ? `Renouvelé jusqu’au ${newEnd}` : `تم التجديد حتى ${newEnd}`);
    } catch (error) {
      notifyWriteError(error, OperationType.UPDATE, path);
    }
  };

  // --- Appointments (Agenda GPS) ---
  const handleSaveAppointment = async (data: AppointmentData, existingId?: string) => {
    const path = existingId ? `appointments/${existingId}` : 'appointments';
    const activeUid = requireUid(path, existingId ? OperationType.UPDATE : OperationType.CREATE);
    const clean = sanitizeAppointmentPayload({ ...data, ownerId: activeUid });
    try {
      if (existingId) {
        const { ownerId: _o, ...updatable } = clean;
        await safeUpdateOrRepairDoc({
          ref: doc(db, 'appointments', existingId),
          patch: updatable,
          activeUid,
          fullClean: clean,
        });
      } else {
        await addDocOfflineSafe(collection(db, 'appointments'), {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const handleDeleteAppointment = async (appt: AppointmentRecord) => {
    requireUid(`appointments/${appt.id}`, OperationType.DELETE);
    try {
      await deleteDocOfflineSafe(doc(db, 'appointments', appt.id));
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.DELETE, `appointments/${appt.id}`);
    }
  };

  const handleSetAppointmentStatus = async (appt: AppointmentRecord, status: AppointmentStatus) => {
    const path = `appointments/${appt.id}`;
    const activeUid = requireUid(path, OperationType.UPDATE);
    const { id: _id, createdAt: _c, updatedAt: _u, ...apptFields } = appt;
    const clean = sanitizeAppointmentPayload({
      ...apptFields,
      ownerId: activeUid,
      status,
    });
    const { ownerId: _o, ...fullUpdatable } = clean;
    try {
      await safeUpdateOrRepairDoc({
        ref: doc(db, 'appointments', appt.id),
        patch: { status },
        activeUid,
        fullClean: clean,
        fullUpdatable,
      });
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.UPDATE, path);
    }
  };

  // --- Public Tracking Link (Zero-PII Split Collection) ---
  const handleEnablePublicTracking = async (ticket: ServiceTicketRecord): Promise<string> => {
    const existingSnap = publicSnapshots.find((s) => s.ticketId === ticket.id);
    const token = existingSnap?.token || generatePublicTrackingToken();
    const path = `publicTickets/${token}`;
    const activeUid = requireUid(path, OperationType.WRITE);
    const payload = sanitizePublicSnapshotPayload({
      ownerId: activeUid,
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      companyName: effectiveBusiness.companyName,
      companyPhone: effectiveBusiness.phone,
      companyAddress: effectiveBusiness.address,
      companyMapUrl: effectiveBusiness.mapUrl ?? '',
      accentColor: effectiveBusiness.accentColor,
      deviceType: ticket.deviceType,
      deviceBrand: ticket.deviceBrand,
      status: ticket.status,
      receivedDate: ticket.receivedDate,
      dueDate: ticket.dueDate,
      nextMaintenanceDate: ticket.nextMaintenanceDate,
      warrantyDays: ticket.warrantyDays,
      warrantyTerms: ticket.warrantyTerms ?? '',
      constat: ticket.constat ?? '',
      serviceSummary: ticket.servicePerformed || ticket.reportedIssue,
      estimatedCost: ticket.estimatedCost,
      depositPaid: ticket.depositPaid,
      currency: ticket.currency,
      publicEnabled: true,
    });
    try {
      if (existingSnap) {
        const { ownerId: _o, ticketId: _tid, ...updatable } = payload;
        await safeUpdateOrRepairDoc({
          ref: doc(db, 'publicTickets', token),
          patch: updatable,
          activeUid,
          fullClean: payload,
        });
      } else {
        await setDocOfflineSafe(doc(db, 'publicTickets', token), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(
        uiLang === 'fr' ? 'Lien de suivi public activé & copié' : 'تم تفعيل ونسخ رابط التتبع العام',
      );
      return token;
    } catch (error) {
      notifyWriteError(error, OperationType.WRITE, path);
      return '';
    }
  };

  const handleDisablePublicTracking = async (token: string) => {
    const path = `publicTickets/${token}`;
    const activeUid = requireUid(path, OperationType.UPDATE);
    try {
      const existingSnap = publicSnapshots.find((s) => s.token === token);
      if (existingSnap) {
        const { token: _tk, createdAt: _c, updatedAt: _u, ...snapFields } = existingSnap;
        const clean = sanitizePublicSnapshotPayload({
          ...snapFields,
          ownerId: activeUid,
          publicEnabled: false,
        });
        const { ownerId: _o, ticketId: _tid, ...fullUpdatable } = clean;
        await safeUpdateOrRepairDoc({
          ref: doc(db, 'publicTickets', token),
          patch: { publicEnabled: false },
          activeUid,
          fullClean: clean,
          fullUpdatable,
        });
      } else {
        await updateDocOfflineSafe(doc(db, 'publicTickets', token), {
          publicEnabled: false,
          updatedAt: serverTimestamp(),
        });
      }
      showToast(uiLang === 'fr' ? 'Lien de suivi désactivé' : 'تم تعطيل رابط التتبع');
    } catch (error) {
      notifyWriteError(error, OperationType.UPDATE, path);
    }
  };

  // --- Suppliers & Spare Parts Purchases ---
  const handleSaveSupplier = async (
    data: SupplierData,
    existingId?: string,
  ): Promise<string | undefined> => {
    const path = existingId ? `suppliers/${existingId}` : 'suppliers';
    const activeUid = requireUid(path, existingId ? OperationType.UPDATE : OperationType.CREATE);
    const clean = sanitizeSupplierPayload({ ...data, ownerId: activeUid });
    try {
      if (existingId) {
        const { ownerId: _o, ...updatable } = clean;
        await safeUpdateOrRepairDoc({
          ref: doc(db, 'suppliers', existingId),
          patch: updatable,
          activeUid,
          fullClean: clean,
        });
        showToast(t.savedSuccess);
        return existingId;
      }
      const created = await addDocOfflineSafe(collection(db, 'suppliers'), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(t.savedSuccess);
      return created.id;
    } catch (error) {
      return notifyWriteError(
        error,
        existingId ? OperationType.UPDATE : OperationType.CREATE,
        path,
      );
    }
  };

  const handleDeleteSupplier = async (supplier: SupplierRecord) => {
    const path = `suppliers/${supplier.id}`;
    requireUid(path, OperationType.DELETE);
    try {
      await deleteDocOfflineSafe(doc(db, 'suppliers', supplier.id));
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.DELETE, path);
    }
  };

  const handleSaveSupplierPurchase = async (
    data: SupplierPurchaseData,
    existingId?: string,
  ) => {
    const path = existingId ? `supplierPurchases/${existingId}` : 'supplierPurchases';
    const activeUid = requireUid(path, existingId ? OperationType.UPDATE : OperationType.CREATE);
    const clean = sanitizeSupplierPurchasePayload({ ...data, ownerId: activeUid });
    try {
      if (existingId) {
        const { ownerId: _o, ...updatable } = clean;
        await safeUpdateOrRepairDoc({
          ref: doc(db, 'supplierPurchases', existingId),
          patch: updatable,
          activeUid,
          fullClean: clean,
        });
      } else {
        await addDocOfflineSafe(collection(db, 'supplierPurchases'), {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const handlePaySupplierPurchase = async (
    purchase: SupplierPurchaseRecord,
    addPaymentAmount: number,
    note?: string,
  ) => {
    const path = `supplierPurchases/${purchase.id}`;
    const activeUid = requireUid(path, OperationType.UPDATE);
    const { id: _id, createdAt: _c, updatedAt: _u, ...fields } = purchase;
    const nextPaid = Math.min(
      purchase.totalAmount,
      Number(((purchase.paidAmount || 0) + Math.max(0, addPaymentAmount)).toFixed(2)),
    );
    const appliedPayment = Math.max(0, Number((nextPaid - (purchase.paidAmount || 0)).toFixed(2)));
    const stamp =
      appliedPayment > 0
        ? `[${getLocalIsoDate()}: +${formatMoney(appliedPayment, purchase.currency)}]`
        : '';
    const manualNote = (note || '').trim();
    const combinedNotes = [purchase.notes, stamp, manualNote].filter(Boolean).join(' · ');
    const nextNotes = combinedNotes.length > 240 ? combinedNotes.slice(-240) : combinedNotes;
    const clean = sanitizeSupplierPurchasePayload({
      ...fields,
      ownerId: activeUid,
      paidAmount: nextPaid,
      notes: nextNotes,
    });
    const { ownerId: _o, ...fullUpdatable } = clean;
    try {
      await safeUpdateOrRepairDoc({
        ref: doc(db, 'supplierPurchases', purchase.id),
        patch: {
          paidAmount: clean.paidAmount,
          paymentStatus: clean.paymentStatus,
          notes: clean.notes,
        },
        activeUid,
        fullClean: clean,
        fullUpdatable,
      });
      showToast(
        clean.paymentStatus === 'paid'
          ? uiLang === 'fr'
            ? 'Facture fournisseur soldée'
            : 'تم تسديد الفاتورة بالكامل'
          : uiLang === 'fr'
            ? 'Paiement partiel enregistré'
            : 'تم تسجيل الدفعة الجزئية',
      );
    } catch (error) {
      notifyWriteError(error, OperationType.UPDATE, path);
    }
  };

  const handleDeleteSupplierPurchase = async (purchase: SupplierPurchaseRecord) => {
    const path = `supplierPurchases/${purchase.id}`;
    requireUid(path, OperationType.DELETE);
    try {
      await deleteDocOfflineSafe(doc(db, 'supplierPurchases', purchase.id));
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.DELETE, path);
    }
  };

  const ensureSupplierByName = async (
    rawName: string,
    specialty?: string,
  ): Promise<{ id: string; name: string } | null> => {
    const trimmed = rawName.trim();
    if (!trimmed) return null;
    const norm = trimmed.toLowerCase();
    const existing = suppliers.find((s) => s.name.trim().toLowerCase() === norm);
    if (existing) {
      return { id: existing.id, name: existing.name };
    }
    const activeUid = requireUid('suppliers', OperationType.CREATE);
    const clean = sanitizeSupplierPayload({
      ownerId: activeUid,
      name: trimmed.slice(0, 80),
      phone: '',
      address: '',
      mapUrl: '',
      specialty: (specialty || '').slice(0, 80),
      notes: '',
    });
    try {
      const created = await addDocOfflineSafe(collection(db, 'suppliers'), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { id: created.id, name: clean.name };
    } catch (error) {
      notifyWriteError(error, OperationType.CREATE, 'suppliers');
      return null;
    }
  };

  const handleSyncPurchaseFromInventory = async (payload: InventorySupplierSyncPayload) => {
    const resolved = await ensureSupplierByName(payload.supplierName, payload.specialty);
    if (!resolved) return;
    if (!Number.isFinite(payload.quantity) || payload.quantity <= 0) return;
    if (!Number.isFinite(payload.unitPrice) || payload.unitPrice <= 0) return;
    const totalAmount = Number((payload.quantity * payload.unitPrice).toFixed(2));
    const paidAmount = payload.paymentStatus === 'paid' ? totalAmount : 0;
    const activeUid = requireUid('supplierPurchases', OperationType.CREATE);
    const clean = sanitizeSupplierPurchasePayload({
      ownerId: activeUid,
      supplierId: resolved.id,
      supplierName: resolved.name,
      date: payload.date || getLocalIsoDate(),
      partName: payload.partName.slice(0, 100),
      quantity: payload.quantity,
      unit: payload.unit,
      unitPrice: payload.unitPrice,
      totalAmount,
      paidAmount,
      paymentStatus: payload.paymentStatus,
      currency: payload.currency,
      invoiceRef: '',
      dueDate: '',
      notes: (payload.note || (uiLang === 'fr' ? 'Synchronisé depuis Stock' : 'مزامنة من المخزون')).slice(
        0,
        240,
      ),
    });
    try {
      await addDocOfflineSafe(collection(db, 'supplierPurchases'), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      notifyWriteError(error, OperationType.CREATE, 'supplierPurchases');
    }
  };

  const handleImportInventorySuppliersToSuppliers = async (
    defaultPaymentStatus: 'paid' | 'unpaid',
  ) => {
    const activeUid = requireUid('suppliers', OperationType.WRITE);
    const supByNorm = new Map<string, { id: string; name: string }>();
    for (const s of suppliers) {
      const k = s.name.trim().toLowerCase();
      if (k) supByNorm.set(k, { id: s.id, name: s.name });
    }
    const existingPurchaseKeys = new Set(
      supplierPurchases.map(
        (p) => `${p.supplierName.trim().toLowerCase()}||${p.partName.trim().toLowerCase()}`,
      ),
    );

    const ops: { ref: DocumentReference<DocumentData>; data: Record<string, unknown> }[] = [];
    let createdSuppliers = 0;
    let createdPurchases = 0;

    for (const item of inventory) {
      const supRaw = (item.supplier || '').trim();
      if (!supRaw) continue;
      const supKey = supRaw.toLowerCase();
      let resolved = supByNorm.get(supKey);
      if (!resolved) {
        const supRef = doc(collection(db, 'suppliers'));
        const cleanSup = sanitizeSupplierPayload({
          ownerId: activeUid,
          name: supRaw.slice(0, 80),
          phone: '',
          address: '',
          mapUrl: '',
          specialty: item.category === 'gaz' ? (uiLang === 'fr' ? 'Gaz frigorigène' : 'غاز تبريد') : '',
          notes: '',
        });
        ops.push({
          ref: supRef,
          data: {
            ...cleanSup,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        resolved = { id: supRef.id, name: cleanSup.name };
        supByNorm.set(supKey, resolved);
        createdSuppliers += 1;
      }

      const partKey = `${supKey}||${(item.name || '').trim().toLowerCase()}`;
      if ((item.quantity || 0) > 0 && (item.unitCost || 0) > 0 && !existingPurchaseKeys.has(partKey)) {
        const totalAmount = Number((item.quantity * item.unitCost).toFixed(2));
        const paidAmount = defaultPaymentStatus === 'paid' ? totalAmount : 0;
        const createdDate = item.createdAt?.toDate
          ? getLocalIsoDate(item.createdAt.toDate())
          : getLocalIsoDate();
        const purRef = doc(collection(db, 'supplierPurchases'));
        const cleanPur = sanitizeSupplierPurchasePayload({
          ownerId: activeUid,
          supplierId: resolved.id,
          supplierName: resolved.name,
          date: createdDate,
          partName: item.name.slice(0, 100),
          quantity: item.quantity,
          unit: item.unit,
          unitPrice: item.unitCost,
          totalAmount,
          paidAmount,
          paymentStatus: defaultPaymentStatus,
          currency: item.currency,
          invoiceRef: '',
          dueDate: '',
          notes: (item.sku ? `Stock · SKU: ${item.sku}` : uiLang === 'fr' ? 'Importé depuis Stock' : 'مستورد من المخزون').slice(0, 240),
        });
        ops.push({
          ref: purRef,
          data: {
            ...cleanPur,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        existingPurchaseKeys.add(partKey);
        createdPurchases += 1;
      }
    }

    if (ops.length === 0) {
      showToast(
        uiLang === 'fr'
          ? 'Tous les fournisseurs du stock sont déjà synchronisés'
          : 'جميع موردي المخزون مزامنون بالفعل',
      );
      return;
    }

    try {
      for (let i = 0; i < ops.length; i += 400) {
        const slice = ops.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const op of slice) {
          batch.set(op.ref, op.data);
        }
        try {
          await commitBatchOfflineSafe(batch);
        } catch (batchErr) {
          // ownsSupplier() in Firestore rules checks exists() (pre-batch state), so write sequentially.
          console.warn('Supplier import batch failed, retrying sequentially:', batchErr);
          for (const op of slice) {
            await setDocOfflineSafe(op.ref, op.data);
          }
        }
      }
      showToast(
        uiLang === 'fr'
          ? `${createdSuppliers} fournisseur(s) et ${createdPurchases} achat(s) importés depuis le Stock`
          : `تمت مزامنة ${createdSuppliers} مورد و ${createdPurchases} مشتريات من المخزون`,
      );
    } catch (error) {
      notifyWriteError(error, OperationType.WRITE, 'supplierPurchases');
    }
  };

  const handleDeleteTicketsBulk = async (targets: ServiceTicketRecord[]) => {
    if (!uid || targets.length === 0) return;
    requireUid('tickets', OperationType.DELETE);
    try {
      const refs: DocumentReference<DocumentData>[] = [];
      for (const tk of targets) {
        refs.push(doc(db, 'tickets', tk.id));
        const linkedSnap = publicSnapshots.find((s) => s.ticketId === tk.id);
        if (linkedSnap) {
          refs.push(doc(db, 'publicTickets', linkedSnap.token));
        }
      }
      const chunkSize = 400;
      for (let i = 0; i < refs.length; i += chunkSize) {
        const batch = writeBatch(db);
        for (const r of refs.slice(i, i + chunkSize)) {
          batch.delete(r);
        }
        await commitBatchOfflineSafe(batch);
      }
      const deletedIds = new Set(targets.map((tk) => tk.id));
      setSelectedIds((prev) => prev.filter((id) => !deletedIds.has(id)));
      showToast(
        uiLang === 'fr'
          ? `${targets.length} fiche(s) supprimée(s).`
          : `تم حذف ${targets.length} بطاقة بنجاح.`,
      );
    } catch (error) {
      notifyWriteError(error, OperationType.DELETE, 'tickets');
    }
  };

  const handleLoadSamples = async () => {
    if (!uid || tickets.length > 0) return;
    setLoadingSamples(true);
    try {
      const samples = createStarterTicketsForUser(uid, effectiveBusiness).map((item) =>
        sanitizeTicketPayload(item),
      );
      const refs = samples.map(() => doc(collection(db, 'tickets')));
      const batch = writeBatch(db);
      for (let i = 0; i < samples.length; i += 1) {
        batch.set(refs[i], {
          ...samples[i],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await commitBatchOfflineSafe(batch);
      } catch (batchErr) {
        if (!isPermissionDeniedError(batchErr)) throw batchErr;
        for (let i = 0; i < samples.length; i += 1) {
          try {
            await setDocOfflineSafe(refs[i], {
              ...toLegacyCompatibleTicketPayload(samples[i]),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (legacyErr) {
            if (!isPermissionDeniedError(legacyErr)) throw legacyErr;
            await setDocOfflineSafe(refs[i], {
              ...toMinimalLegacyTicketPayload(samples[i]),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      showToast(t.savedSuccess);
    } catch (error) {
      notifyWriteError(error, OperationType.WRITE, 'tickets');
    } finally {
      setLoadingSamples(false);
    }
  };

  const handleRestoreFullBackup = async (
    payload: FullBackupPayload,
  ): Promise<BackupRestoreCounts> => {
    const counts: BackupRestoreCounts = {
      tickets: 0,
      inventory: 0,
      expenses: 0,
      quotes: 0,
      contracts: 0,
      appointments: 0,
      suppliers: 0,
      supplierPurchases: 0,
    };
    if (!uid) return counts;

    const ops: Array<{
      kind: keyof BackupRestoreCounts;
      ref: DocumentReference<DocumentData>;
      data: Record<string, unknown>;
    }> = [];

    // 1. Tickets
    const existingRefs = new Set(tickets.map((item) => item.ticketNumber.toUpperCase()));
    for (const raw of payload.tickets) {
      if (!raw || typeof raw !== 'object') continue;
      const cleaned = sanitizeTicketPayload({ ...raw, ownerId: uid });
      if (!cleaned.clientName || !cleaned.clientPhone || !cleaned.deviceType || !cleaned.reportedIssue) {
        continue;
      }
      if (existingRefs.has(cleaned.ticketNumber.toUpperCase())) continue;
      existingRefs.add(cleaned.ticketNumber.toUpperCase());
      ops.push({
        kind: 'tickets',
        ref: doc(collection(db, 'tickets')),
        data: { ...cleaned, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }

    // 2. Inventory
    const existingInvKeys = new Set(
      inventory.map((it) => `${it.name.trim().toLowerCase()}||${(it.sku || '').trim().toLowerCase()}`),
    );
    for (const raw of payload.inventory) {
      if (!raw || typeof raw !== 'object') continue;
      const cleaned = sanitizeInventoryItemPayload({ ...raw, ownerId: uid });
      if (!cleaned.name) continue;
      const key = `${cleaned.name.trim().toLowerCase()}||${(cleaned.sku || '').trim().toLowerCase()}`;
      if (existingInvKeys.has(key)) continue;
      existingInvKeys.add(key);
      ops.push({
        kind: 'inventory',
        ref: doc(collection(db, 'inventory')),
        data: { ...cleaned, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }

    // 3. Expenses
    const existingExpKeys = new Set(
      expenses.map((ex) => `${ex.date}||${ex.label.trim().toLowerCase()}||${ex.amount}`),
    );
    for (const raw of payload.expenses) {
      if (!raw || typeof raw !== 'object') continue;
      const cleaned = sanitizeExpensePayload({ ...raw, ownerId: uid });
      if (!cleaned.label || cleaned.amount <= 0) continue;
      const key = `${cleaned.date}||${cleaned.label.trim().toLowerCase()}||${cleaned.amount}`;
      if (existingExpKeys.has(key)) continue;
      existingExpKeys.add(key);
      ops.push({
        kind: 'expenses',
        ref: doc(collection(db, 'expenses')),
        data: { ...cleaned, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }

    // 4. Quotes
    const existingQuoteNums = new Set(quotes.map((q) => q.quoteNumber.toUpperCase()));
    for (const raw of payload.quotes) {
      if (!raw || typeof raw !== 'object') continue;
      const cleaned = sanitizeQuotePayload({ ...raw, ownerId: uid });
      if (!cleaned.clientName) continue;
      if (existingQuoteNums.has(cleaned.quoteNumber.toUpperCase())) continue;
      existingQuoteNums.add(cleaned.quoteNumber.toUpperCase());
      ops.push({
        kind: 'quotes',
        ref: doc(collection(db, 'quotes')),
        data: { ...cleaned, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }

    // 5. Contracts
    const existingContractNums = new Set(contracts.map((c) => c.contractNumber.toUpperCase()));
    for (const raw of payload.contracts) {
      if (!raw || typeof raw !== 'object') continue;
      const cleaned = sanitizeContractPayload({ ...raw, ownerId: uid });
      if (!cleaned.clientName) continue;
      if (existingContractNums.has(cleaned.contractNumber.toUpperCase())) continue;
      existingContractNums.add(cleaned.contractNumber.toUpperCase());
      ops.push({
        kind: 'contracts',
        ref: doc(collection(db, 'contracts')),
        data: { ...cleaned, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }

    // 6. Appointments
    const existingApptKeys = new Set(
      appointments.map(
        (a) => `${a.date}||${a.time}||${a.clientName.trim().toLowerCase()}||${a.purpose.trim().toLowerCase()}`,
      ),
    );
    for (const raw of payload.appointments) {
      if (!raw || typeof raw !== 'object') continue;
      const cleaned = sanitizeAppointmentPayload({ ...raw, ownerId: uid });
      if (!cleaned.clientName || !cleaned.date || !cleaned.purpose) continue;
      const key = `${cleaned.date}||${cleaned.time}||${cleaned.clientName.trim().toLowerCase()}||${cleaned.purpose.trim().toLowerCase()}`;
      if (existingApptKeys.has(key)) continue;
      existingApptKeys.add(key);
      ops.push({
        kind: 'appointments',
        ref: doc(collection(db, 'appointments')),
        data: { ...cleaned, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }

    // 7. Suppliers (track name -> id mapping so restored purchases stay linked)
    const supplierIdByName = new Map<string, string>();
    for (const s of suppliers) {
      const k = s.name.trim().toLowerCase();
      if (k) supplierIdByName.set(k, s.id);
    }
    for (const raw of payload.suppliers) {
      if (!raw || typeof raw !== 'object') continue;
      const cleaned = sanitizeSupplierPayload({ ...raw, ownerId: uid });
      const key = cleaned.name.trim().toLowerCase();
      if (!key || supplierIdByName.has(key)) continue;
      const supRef = doc(collection(db, 'suppliers'));
      supplierIdByName.set(key, supRef.id);
      ops.push({
        kind: 'suppliers',
        ref: supRef,
        data: { ...cleaned, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }

    // 8. Supplier Purchases
    const existingPurKeys = new Set(
      supplierPurchases.map(
        (p) => `${p.date}||${p.supplierName.trim().toLowerCase()}||${p.partName.trim().toLowerCase()}||${p.totalAmount}`,
      ),
    );
    for (const raw of payload.supplierPurchases) {
      if (!raw || typeof raw !== 'object') continue;
      const supKey = (raw.supplierName || '').trim().toLowerCase();
      const rawSupId = String(raw.supplierId || '').trim();
      const safeRawSupId = /^[a-zA-Z0-9_-]{1,128}$/.test(rawSupId) ? rawSupId : 'unknown';
      const mappedSupplierId = supplierIdByName.get(supKey) || safeRawSupId;
      const cleaned = sanitizeSupplierPurchasePayload({
        ...raw,
        ownerId: uid,
        supplierId: mappedSupplierId,
      });
      if (!cleaned.partName || !cleaned.supplierName) continue;
      const key = `${cleaned.date}||${cleaned.supplierName.trim().toLowerCase()}||${cleaned.partName.trim().toLowerCase()}||${cleaned.totalAmount}`;
      if (existingPurKeys.has(key)) continue;
      existingPurKeys.add(key);
      ops.push({
        kind: 'supplierPurchases',
        ref: doc(collection(db, 'supplierPurchases')),
        data: { ...cleaned, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      });
    }

    let failedCount = 0;
    let firstError: unknown = null;
    let firstErrorPath: string | null = null;
    const chunkSize = 400;
    for (let i = 0; i < ops.length; i += chunkSize) {
      const slice = ops.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const op of slice) {
        batch.set(op.ref, op.data);
      }
      try {
        await commitBatchOfflineSafe(batch);
        for (const op of slice) {
          counts[op.kind] += 1;
        }
      } catch (batchErr) {
        console.warn('Batch restore failed, retrying per document:', batchErr);
        for (const op of slice) {
          try {
            await setDocOfflineSafe(op.ref, op.data);
            counts[op.kind] += 1;
          } catch (itemErr) {
            if (op.kind === 'tickets' && isPermissionDeniedError(itemErr)) {
              try {
                const legacyPayload = toLegacyCompatibleTicketPayload(op.data);
                await setDocOfflineSafe(op.ref, {
                  ...legacyPayload,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                counts[op.kind] += 1;
                continue;
              } catch (legacyErr) {
                if (isPermissionDeniedError(legacyErr)) {
                  try {
                    const minimalPayload = toMinimalLegacyTicketPayload(op.data);
                    await setDocOfflineSafe(op.ref, {
                      ...minimalPayload,
                      createdAt: serverTimestamp(),
                      updatedAt: serverTimestamp(),
                    });
                    counts[op.kind] += 1;
                    continue;
                  } catch (minErr) {
                    failedCount += 1;
                    if (!firstError) {
                      firstError = minErr;
                      firstErrorPath = op.ref.path;
                    }
                    console.warn(`Restore skipped minimal legacy ticket (${op.ref.path}):`, minErr);
                    continue;
                  }
                }
                failedCount += 1;
                if (!firstError) {
                  firstError = legacyErr;
                  firstErrorPath = op.ref.path;
                }
                console.warn(`Restore skipped legacy ticket (${op.ref.path}):`, legacyErr);
                continue;
              }
            }
            failedCount += 1;
            if (!firstError) {
              firstError = itemErr;
              firstErrorPath = op.ref.path;
            }
            console.warn(`Restore skipped invalid ${op.kind} doc (${op.ref.path}):`, itemErr);
          }
        }
      }
    }

    const totalRestored =
      counts.tickets +
      counts.inventory +
      counts.expenses +
      counts.quotes +
      counts.contracts +
      counts.appointments +
      counts.suppliers +
      counts.supplierPurchases;

    if (totalRestored > 0) {
      showToast(
        failedCount > 0
          ? uiLang === 'fr'
            ? `${totalRestored} élément(s) restauré(s) (${failedCount} ignoré(s)).`
            : `تمت استعادة ${totalRestored} عنصر (تم تجاهل ${failedCount} عنصر غير صالح).`
          : t.savedSuccess,
      );
    } else if (failedCount > 0 && firstError) {
      handleFirestoreError(firstError, OperationType.CREATE, firstErrorPath);
    }
    return counts;
  };

  const handleRestoreBackup = async (items: ServiceTicketData[]): Promise<number> => {
    const counts = await handleRestoreFullBackup({
      app: 'ProAirsolutions',
      version: 3,
      exportedAt: new Date().toISOString(),
      tickets: items,
      inventory: [],
      expenses: [],
      quotes: [],
      contracts: [],
      appointments: [],
      suppliers: [],
      supplierPurchases: [],
    });
    return counts.tickets;
  };

  const handleQuickLookupSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!quickLookup.trim()) return;
    handleLookupByRef(quickLookup);
  };

  const selectedTickets = useMemo(
    () => tickets.filter((item) => selectedIds.includes(item.id)),
    [tickets, selectedIds],
  );

  const existingClients = useMemo(() => {
    const map = new Map<
      string,
      { name: string; phone: string; address: string; email?: string; mapUrl?: string }
    >();
    const addCandidate = (
      name: string,
      phone: string,
      address: string,
      email?: string,
      mapUrl?: string,
    ) => {
      const cleanName = (name || '').trim();
      const key = cleanName.toLowerCase();
      if (!key) return;
      const prev = map.get(key);
      if (prev) {
        if (!prev.phone && phone) prev.phone = phone.trim();
        if (!prev.address && address) prev.address = address.trim();
        if (!prev.email && email) prev.email = email.trim();
        if (!prev.mapUrl && mapUrl) prev.mapUrl = mapUrl.trim();
      } else {
        map.set(key, {
          name: cleanName,
          phone: (phone || '').trim(),
          address: (address || '').trim(),
          email: (email || '').trim(),
          mapUrl: (mapUrl || '').trim(),
        });
      }
    };
    for (const tk of tickets)
      addCandidate(tk.clientName, tk.clientPhone, tk.clientAddress, tk.clientEmail, tk.clientMapUrl);
    for (const q of quotes) addCandidate(q.clientName, q.clientPhone, q.clientAddress);
    for (const c of contracts)
      addCandidate(c.clientName, c.clientPhone, c.clientAddress, undefined, c.mapUrl);
    for (const a of appointments)
      addCandidate(a.clientName, a.clientPhone, a.address, undefined, a.mapUrl);
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [tickets, quotes, contracts, appointments]);

  // Public client status tracking route (accessible without login!)
  if (publicTrackToken) {
    return (
      <PublicTrackingView
        token={publicTrackToken}
        uiLang={uiLang}
        onToggleUiLang={setUiLang}
        onExitToApp={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('track');
          window.history.replaceState({}, '', url.toString());
          setPublicTrackToken(null);
        }}
      />
    );
  }

  // Standalone blank pen-fillable labels route (accessible WITHOUT login!)
  if (standaloneLabelsMode && !user) {
    return (
      <BlankLabelsView
        uiLang={uiLang}
        standalone
        onBack={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('mode');
          window.history.replaceState({}, '', url.toString());
          setStandaloneLabelsMode(false);
        }}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F5F7] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LandingStudio
          uiLang={uiLang}
          onToggleUiLang={setUiLang}
          onSignIn={handleSignIn}
          onOpenBlankLabels={() => setStandaloneLabelsMode(true)}
          signingIn={signingIn}
          authError={authError}
        />
        <OfflineIndicator uiLang={uiLang} />
      </>
    );
  }

  const lowStockCount = inventory.filter((i) => i.quantity <= i.minThreshold).length;
  const unpaidSuppliersCount = supplierPurchases.filter((p) => p.paymentStatus !== 'paid').length;

  const navGroups: {
    title: string;
    items: {
      key: WorkspaceView;
      label: string;
      icon: typeof ClipboardList;
      badge?: number;
      badgeTone?: 'amber' | 'rose';
    }[];
  }[] = [
    {
      title: uiLang === 'fr' ? 'Général' : 'نظرة عامة',
      items: [
        {
          key: 'dashboard',
          label: uiLang === 'fr' ? 'Tableau de bord' : 'لوحة التحكم',
          icon: LayoutDashboard,
        },
      ],
    },
    {
      title: uiLang === 'fr' ? 'Atelier' : 'الورشة والعمل',
      items: [
        { key: 'tickets', label: t.menuTickets, icon: ClipboardList },
        { key: 'editor', label: t.menuNewSticker, icon: Plus },
        {
          key: 'agenda',
          label: uiLang === 'fr' ? 'Agenda GPS' : 'الأجندة والمواعيد',
          icon: CalendarDays,
        },
        { key: 'scanner', label: t.menuScanner, icon: QrCode },
      ],
    },
    {
      title: uiLang === 'fr' ? 'Achats & Finance' : 'المشتريات والمالية',
      items: [
        {
          key: 'suppliers',
          label: uiLang === 'fr' ? 'Fournisseurs' : 'الموردون والقطع',
          icon: Truck,
          badge: unpaidSuppliersCount > 0 ? unpaidSuppliersCount : undefined,
          badgeTone: 'rose',
        },
        {
          key: 'inventory',
          label: uiLang === 'fr' ? 'Stock Gaz & Pièces' : 'المخزون والغاز',
          icon: Package,
          badge: lowStockCount > 0 ? lowStockCount : undefined,
          badgeTone: 'amber',
        },
        {
          key: 'finance',
          label: uiLang === 'fr' ? 'Finances & Caisse' : 'الحسابات والمالية',
          icon: Wallet,
        },
      ],
    },
    {
      title: uiLang === 'fr' ? 'Clients & Outils' : 'الزبائن والأدوات',
      items: [
        { key: 'clients', label: uiLang === 'fr' ? 'Clients' : 'الزبائن', icon: Users },
        {
          key: 'quotes',
          label: uiLang === 'fr' ? 'Devis PDF' : 'عروض الأسعار',
          icon: FileSpreadsheet,
        },
        {
          key: 'contracts',
          label: uiLang === 'fr' ? 'Contrats' : 'عقود الصيانة',
          icon: FileSignature,
        },
        {
          key: 'reminders',
          label: uiLang === 'fr' ? 'Rappels & Stats' : 'التذكيرات والإحصاء',
          icon: CalendarClock,
        },
        {
          key: 'blank_labels',
          label: uiLang === 'fr' ? 'Étiquettes (Stylo)' : 'ملصقات بالقلم',
          icon: PenLine,
        },
        { key: 'batch', label: t.menuBatchPrint, icon: LayoutGrid },
        { key: 'business', label: t.menuBusiness, icon: Building2 },
      ],
    },
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);

  const mobileTabs: { key: WorkspaceView | 'more'; label: string; icon: typeof ClipboardList }[] = [
    { key: 'dashboard', label: uiLang === 'fr' ? 'Accueil' : 'الرئيسية', icon: LayoutDashboard },
    { key: 'tickets', label: uiLang === 'fr' ? 'Fiches' : 'التذاكر', icon: ClipboardList },
    { key: 'suppliers', label: uiLang === 'fr' ? 'Fourn.' : 'الموردون', icon: Truck },
    { key: 'finance', label: uiLang === 'fr' ? 'Finance' : 'المالية', icon: Wallet },
    { key: 'more', label: uiLang === 'fr' ? 'Plus' : 'المزيد', icon: MoreHorizontal },
  ];

  const handleNavClick = (key: WorkspaceView) => {
    setMobileMenuOpen(false);
    if (key === 'editor') {
      openNewTicketEditor();
    } else {
      setView(key);
    }
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F4F5F7] flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:flex w-64 shrink-0 bg-white border-e border-slate-200/80 flex-col sticky top-0 h-screen">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-col items-start gap-1">
          <img
            src="./assets/aistudio/t_l_chargement_00cc8929.png"
            alt="ProAirsolutions — Climatisation, Réfrigération, Chauffage"
            className="h-11 w-auto max-w-full object-contain"
          />
          <a
            href="https://www.frigoriste34.net"
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className="text-[11px] font-semibold text-blue-700 hover:underline truncate max-w-full"
          >
            www.frigoriste34.net
          </a>
        </div>

        <nav className="flex-1 overflow-y-auto p-3.5 space-y-5">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-0.5">
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                {group.title}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = view === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleNavClick(item.key)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm rounded-xl transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100/80 font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                          item.badgeTone === 'rose'
                            ? active
                              ? 'bg-rose-400 text-slate-950'
                              : 'bg-rose-100 text-rose-800'
                            : active
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <PWAInstallButton uiLang={uiLang} />
          <div className="px-3 py-1.5">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {businessRecord?.companyName || user.displayName || user.email}
            </div>
            <div dir="ltr" className="text-[11px] text-slate-500 truncate rtl:text-right">
              {user.email}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setUiLang(uiLang === 'fr' ? 'ar' : 'fr')}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            {uiLang === 'fr' ? 'العربية' : 'Français'}
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.signOut}
          </button>
        </div>
      </aside>

      {/* Main Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar with Instant N° Fiche Lookup */}
        <header className="no-print h-14 sm:h-16 px-3 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0 flex-1 max-w-md">
            <div className="md:hidden min-w-0 flex flex-col items-start leading-tight">
              <img
                src="./assets/aistudio/t_l_chargement_00cc8929.png"
                alt="ProAirsolutions"
                className="h-7 w-auto max-w-[138px] object-contain"
              />
              <a
                href="https://www.frigoriste34.net"
                target="_blank"
                rel="noopener noreferrer"
                dir="ltr"
                className="block text-[9.5px] font-semibold text-blue-700 hover:underline leading-tight truncate max-w-[138px]"
              >
                www.frigoriste34.net
              </a>
            </div>
            <form onSubmit={handleQuickLookupSubmit} className="hidden sm:flex items-center gap-1.5 flex-1">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                <input
                  ref={quickLookupInputRef}
                  type="text"
                  dir="ltr"
                  value={quickLookup}
                  onChange={(e) => setQuickLookup(e.target.value)}
                  placeholder={`${t.quickLookupPlaceholder} (Ctrl+K)`}
                  className="w-full ps-8 pe-2.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-slate-900 transition-colors"
                />
              </div>
              <button
                type="submit"
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                {t.quickLookupBtn}
              </button>
            </form>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setView('scanner')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              {t.menuScanner}
            </button>
            <button
              type="button"
              onClick={() => setView('scanner')}
              className={`md:hidden p-2 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center ${
                view === 'scanner' ? 'text-white bg-slate-900' : 'text-slate-600 hover:bg-slate-100'
              }`}
              aria-label={t.menuScanner}
            >
              <QrCode className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setUiLang(uiLang === 'fr' ? 'ar' : 'fr')}
              className="md:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label={uiLang === 'fr' ? 'العربية' : 'Français'}
            >
              <Globe className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => openNewTicketEditor()}
              className="sm:hidden inline-flex items-center justify-center w-10 h-10 text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors shrink-0"
              aria-label={t.newTicketBtn}
            >
              <Plus className="w-4.5 h-4.5" />
            </button>
            <button
              type="button"
              onClick={() => openNewTicketEditor()}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {t.newTicketBtn}
            </button>
          </div>
        </header>

        {/* Mobile Direct N° Fiche Quick Lookup Bar */}
        <form
          onSubmit={handleQuickLookupSubmit}
          className="no-print sm:hidden px-3 py-2 bg-white border-b border-slate-200/80 flex items-center gap-1.5"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
            <input
              type="text"
              dir="ltr"
              value={quickLookup}
              onChange={(e) => setQuickLookup(e.target.value)}
              placeholder={uiLang === 'fr' ? 'N° Fiche (ex: CLIM-2026-0001)' : 'رقم Fiche للفتح السريع...'}
              className="w-full ps-8 pe-2.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg whitespace-nowrap"
          >
            {t.quickLookupBtn}
          </button>
        </form>

        <main
          className={`flex-1 p-3.5 sm:p-7 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8 max-w-[1400px] w-full mx-auto ${
            printModalTicket || detailTicket ? 'no-print' : 'print-surface'
          }`}
        >
          {syncError && (
            <div
              role="alert"
              className="mb-4 no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-bold">
                    {uiLang === 'fr' ? 'Problème de synchronisation' : 'تنبيه في مزامنة البيانات'}
                  </div>
                  <div className="text-amber-900 mt-0.5">{syncError}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {uiLang === 'fr' ? 'Recharger' : 'إعادة التحميل'}
                </button>
                <button
                  type="button"
                  onClick={() => setSyncError(null)}
                  aria-label={uiLang === 'fr' ? 'Fermer' : 'إغلاق'}
                  className="rounded-lg p-1 text-amber-800 hover:bg-amber-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
          {view === 'dashboard' && (
            <DashboardView
              companyName={businessRecord?.companyName || ''}
              currency={effectiveBusiness.defaultCurrency}
              uiLang={uiLang}
              tickets={tickets}
              expenses={expenses}
              inventory={inventory}
              contracts={contracts}
              appointments={appointments}
              supplierPurchases={supplierPurchases}
              backupMeta={backupMeta}
              onOpenBackup={() => setView('reminders')}
              onSnoozeBackup={() => setBackupMeta(snoozeBackupReminder(24))}
              onNavigate={(next) => setView(next)}
              onNewTicket={() => openNewTicketEditor()}
              onOpenNewPurchase={() => {
                setSuppliersLaunch({ tab: 'purchases', openPurchase: true });
                setView('suppliers');
              }}
              onOpenUnpaidSuppliers={() => {
                setSuppliersLaunch({ tab: 'purchases', statusFilter: 'due' });
                setView('suppliers');
              }}
              onViewTicket={(ticket) => setDetailTicket(ticket)}
              onCollectTicketBalance={handleCollectBalance}
              onPaySupplierPurchase={handlePaySupplierPurchase}
              onRecordExpense={uid ? (exp) => handleAddExpense({ ...exp, ownerId: uid }) : undefined}
            />
          )}

          {view === 'blank_labels' && (
            <BlankLabelsView
              uiLang={uiLang}
              business={effectiveBusiness}
            />
          )}

          {view === 'tickets' && (
            <TicketListView
              tickets={tickets}
              loading={ticketsLoading}
              uiLang={uiLang}
              defaultCurrency={effectiveBusiness.defaultCurrency}
              hasBusinessProfile={Boolean(businessRecord?.companyName)}
              selectedIds={selectedIds}
              onToggleSelect={(id) =>
                setSelectedIds((prev) =>
                  prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
                )
              }
              onSelectAll={(ids) => setSelectedIds(ids)}
              onClearSelection={() => setSelectedIds([])}
              onNewTicket={() => openNewTicketEditor()}
              onViewTicket={(ticket) => setDetailTicket(ticket)}
              onEditTicket={openEditTicketEditor}
              onPrintTicket={(ticket) => setPrintModalTicket(ticket)}
              onOpenBatchPrint={() => setView('batch')}
              onOpenBusinessProfile={() => setView('business')}
              onStatusChange={handleStatusChange}
              onCollectBalance={handleCollectBalance}
              onDeleteTicket={handleDeleteTicket}
              onDeleteTicketsBulk={handleDeleteTicketsBulk}
              onCreateWarrantyTicket={openWarrantyTicket}
              onLoadSamples={handleLoadSamples}
              loadingSamples={loadingSamples}
            />
          )}

          {view === 'agenda' && uid && (
            <AgendaView
              appointments={appointments}
              business={effectiveBusiness}
              ownerId={uid}
              uiLang={uiLang}
              existingClients={existingClients}
              prefillDraft={agendaPrefill}
              onConsumePrefill={() => setAgendaPrefill(null)}
              onSaveAppointment={handleSaveAppointment}
              onDeleteAppointment={handleDeleteAppointment}
              onSetStatus={handleSetAppointmentStatus}
              onCreateTicketFromAppointment={(appt) =>
                openNewTicketEditor({
                  clientName: appt.clientName,
                  clientPhone: appt.clientPhone,
                  clientAddress: appt.address,
                  clientEmail: '',
                  reportedIssue: appt.purpose,
                  technicianName: appt.technician,
                  notes: appt.notes,
                  dueDate: appt.date,
                })
              }
            />
          )}

          {view === 'quotes' && uid && (
            <QuotesView
              quotes={quotes}
              business={effectiveBusiness}
              ownerId={uid}
              currency={effectiveBusiness.defaultCurrency}
              uiLang={uiLang}
              inventory={inventory}
              existingClients={existingClients}
              onSaveQuote={handleSaveQuote}
              onDeleteQuote={handleDeleteQuote}
              onConvertQuoteToTicket={handleConvertQuoteToTicket}
            />
          )}

          {view === 'contracts' && uid && (
            <ContractsView
              contracts={contracts}
              business={effectiveBusiness}
              ownerId={uid}
              currency={effectiveBusiness.defaultCurrency}
              uiLang={uiLang}
              existingClients={existingClients}
              onSaveContract={handleSaveContract}
              onDeleteContract={handleDeleteContract}
              onLogVisit={handleLogContractVisit}
              onRenewContract={handleRenewContract}
              onCreateTicketFromContract={(c) =>
                openNewTicketEditor({
                  clientName: c.clientName,
                  clientPhone: c.clientPhone,
                  clientAddress: c.clientAddress,
                  clientEmail: '',
                  reportedIssue:
                    c.equipmentSummary ||
                    (uiLang === 'fr'
                      ? `Visite contrat ${c.contractNumber}`
                      : `زيارة عقد الصيانة ${c.contractNumber}`),
                  notes: c.notes,
                })
              }
              onScheduleVisit={(c) =>
                openAgendaWithPrefill({
                  clientName: c.clientName,
                  clientPhone: c.clientPhone,
                  address: c.clientAddress,
                  mapUrl: c.mapUrl,
                  date: c.nextVisitDate || getLocalIsoDate(),
                  purpose:
                    (uiLang === 'fr' ? 'Visite contrat ' : 'زيارة عقد ') +
                    c.contractNumber +
                    (c.siteName ? ` · ${c.siteName}` : ''),
                  notes: c.equipmentSummary,
                })
              }
            />
          )}

          {view === 'suppliers' && uid && (
            <SuppliersView
              suppliers={suppliers}
              purchases={supplierPurchases}
              inventory={inventory}
              ownerId={uid}
              currency={effectiveBusiness.defaultCurrency}
              uiLang={uiLang}
              initialTab={suppliersLaunch?.tab}
              initialStatusFilter={suppliersLaunch?.statusFilter}
              initialOpenPurchase={suppliersLaunch?.openPurchase}
              onConsumeInitial={() => setSuppliersLaunch(null)}
              onSaveSupplier={handleSaveSupplier}
              onDeleteSupplier={handleDeleteSupplier}
              onSavePurchase={handleSaveSupplierPurchase}
              onPayPurchase={handlePaySupplierPurchase}
              onDeletePurchase={handleDeleteSupplierPurchase}
              onRecordExpense={handleAddExpense}
              onSyncStockFromPurchase={handleSyncStockFromPurchase}
              onSyncFromInventory={handleImportInventorySuppliersToSuppliers}
              onOpenStock={() => setView('inventory')}
            />
          )}

          {view === 'inventory' && uid && (
            <InventoryView
              items={inventory}
              ownerId={uid}
              currency={effectiveBusiness.defaultCurrency}
              uiLang={uiLang}
              existingClients={existingClients}
              suppliers={suppliers}
              supplierPurchases={supplierPurchases}
              expenses={expenses}
              tickets={tickets}
              onSaveItem={handleSaveInventoryItem}
              onDeleteItem={handleDeleteInventoryItem}
              onAdjustQuantity={handleAdjustInventoryQty}
              onRecordExpense={handleAddExpense}
              onSellItem={handleSellInventoryItem}
              onSyncSupplierPurchase={handleSyncPurchaseFromInventory}
              onEnsureSupplier={ensureSupplierByName}
            />
          )}

          {view === 'finance' && uid && (
            <FinancesView
              tickets={tickets}
              expenses={expenses}
              inventory={inventory}
              business={effectiveBusiness}
              ownerId={uid}
              currency={effectiveBusiness.defaultCurrency}
              uiLang={uiLang}
              onAddExpense={handleAddExpense}
              onUpdateExpense={handleUpdateExpense}
              onDeleteExpense={handleDeleteExpense}
              onCollectBalance={handleCollectBalance}
              onViewTicket={(ticket) => setDetailTicket(ticket)}
              onSyncStockFromExpense={handleSyncStockFromExpense}
              onAdjustInventoryQty={handleAdjustInventoryQty}
              onOpenStock={() => setView('inventory')}
            />
          )}

          {view === 'clients' && (
            <ClientsView
              tickets={tickets}
              uiLang={uiLang}
              defaultCurrency={effectiveBusiness.defaultCurrency}
              onViewTicket={(ticket) => setDetailTicket(ticket)}
              onPrintTicket={(ticket) => setPrintModalTicket(ticket)}
              onAddDeviceForClient={(prefill) => openNewTicketEditor(prefill)}
              onScheduleForClient={(prefill) =>
                openAgendaWithPrefill({
                  clientName: prefill.clientName,
                  clientPhone: prefill.clientPhone,
                  address: prefill.clientAddress,
                  mapUrl: prefill.clientMapUrl ?? '',
                })
              }
            />
          )}

          {view === 'reminders' && (
            <RemindersStatsView
              tickets={tickets}
              business={effectiveBusiness}
              uiLang={uiLang}
              defaultCurrency={effectiveBusiness.defaultCurrency}
              inventory={inventory}
              contracts={contracts}
              expenses={expenses}
              quotes={quotes}
              appointments={appointments}
              suppliers={suppliers}
              supplierPurchases={supplierPurchases}
              onViewTicket={(ticket) => setDetailTicket(ticket)}
              onRestoreBackup={handleRestoreBackup}
              onRestoreFullBackup={handleRestoreFullBackup}
              onBackupCompleted={setBackupMeta}
              onOpenStock={() => setView('inventory')}
              onOpenContracts={() => setView('contracts')}
              onOpenUnpaidSuppliers={() => {
                setSuppliersLaunch({ tab: 'purchases', statusFilter: 'due' });
                setView('suppliers');
              }}
              onCollectBalance={handleCollectBalance}
              onScheduleAppointment={(tk) =>
                openAgendaWithPrefill({
                  clientName: tk.clientName,
                  clientPhone: tk.clientPhone,
                  address: tk.clientAddress,
                  mapUrl: tk.clientMapUrl ?? '',
                  date: tk.nextMaintenanceDate || getLocalIsoDate(),
                  purpose:
                    (uiLang === 'fr' ? 'Entretien ' : 'صيانة دورية ') +
                    `${tk.deviceType} (${tk.ticketNumber})`,
                  technician: tk.technicianName,
                  ticketNumber: tk.ticketNumber,
                })
              }
            />
          )}

          {view === 'scanner' && (
            <QrScannerView
              uiLang={uiLang}
              tickets={tickets}
              onLookupRef={handleLookupByRef}
            />
          )}

          {view === 'editor' && editorDraft && (
            <TicketEditorView
              initialDraft={editorDraft}
              editingRecord={editingRecord}
              business={effectiveBusiness}
              uiLang={uiLang}
              saving={saving}
              inventory={inventory}
              existingClients={existingClients}
              trackToken={
                editingRecord
                  ? publicSnapshots.find((s) => s.ticketId === editingRecord.id && s.publicEnabled)
                      ?.token
                  : undefined
              }
              getPreviewTicketNumber={getPreviewTicketNumber}
              onBack={() => setView('tickets')}
              onSave={handleSaveTicket}
              onCreateWarrantyTicket={openWarrantyTicket}
            />
          )}

          {view === 'batch' && (
            <BatchPrintView
              tickets={selectedTickets.length > 0 ? selectedTickets : tickets.slice(0, 6)}
              business={effectiveBusiness}
              uiLang={uiLang}
              trackTokensByTicketId={Object.fromEntries(
                publicSnapshots.filter((s) => s.publicEnabled).map((s) => [s.ticketId, s.token]),
              )}
              onBack={() => setView('tickets')}
            />
          )}

          {view === 'business' && (
            <BusinessProfileView
              profile={effectiveBusiness}
              uiLang={uiLang}
              saving={saving}
              onSave={handleSaveBusiness}
            />
          )}
        </main>
      </div>

      {/* Mobile Thumb-Zone Bottom Tab Bar */}
      <nav className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 grid grid-cols-5 items-stretch pb-[env(safe-area-inset-bottom)]">
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          const active = item.key === 'more' ? mobileMenuOpen : view === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                if (item.key === 'more') {
                  setMobileMenuOpen((v) => !v);
                } else {
                  handleNavClick(item.key);
                }
              }}
              className={`relative h-16 min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-slate-950 font-semibold' : 'text-slate-400'
              }`}
            >
              {active && (
                <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-slate-950" />
              )}
              <Icon className="w-5 h-5" />
              <span className="text-[10px] leading-tight whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile More Drawer */}
      {mobileMenuOpen && (
        <div
          className="no-print md:hidden fixed inset-0 z-40 bg-slate-900/50 flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto -mt-1 mb-1" />
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <div className="font-bold text-sm text-slate-950">
                  {uiLang === 'fr' ? 'Tous les modules' : 'جميع الأقسام'}
                </div>
                <div dir="ltr" className="text-[11px] text-slate-500 truncate rtl:text-right">
                  {businessRecord?.companyName || user.displayName || user.email}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-500 rounded-lg hover:bg-slate-100 min-h-[40px] min-w-[40px] flex items-center justify-center"
                aria-label={uiLang === 'fr' ? 'Fermer' : 'إغلاق'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {allNavItems.map((item) => {
                const Icon = item.icon;
                const active = view === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleNavClick(item.key)}
                    className={`flex items-center justify-between gap-2 p-3 rounded-xl text-xs font-semibold border transition-colors min-h-[46px] ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-800 border-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${
                          item.badgeTone === 'rose'
                            ? active
                              ? 'bg-rose-400 text-slate-950'
                              : 'bg-rose-100 text-rose-800'
                            : active
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <PWAInstallButton uiLang={uiLang} />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setUiLang(uiLang === 'fr' ? 'ar' : 'fr');
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 min-h-[42px]"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {uiLang === 'fr' ? 'العربية' : 'Français'}
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 min-h-[42px]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t.signOut}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {detailTicket && uid && (
        <TicketDetailModal
          ticket={detailTicket}
          business={effectiveBusiness}
          ownerId={uid}
          uiLang={uiLang}
          inventory={inventory}
          publicSnapshot={publicSnapshots.find((s) => s.ticketId === detailTicket.id) ?? null}
          onConsumeStock={async (item, qty, unitSalePrice) => {
            await consumeStockForTicket(
              item,
              qty,
              detailTicket.ticketNumber,
              detailTicket.receivedDate || getLocalIsoDate(),
              unitSalePrice,
            );
          }}
          onAddCostToTicket={handleAddCostToTicket}
          onCollectBalance={handleCollectBalance}
          onScheduleAppointment={(tk) =>
            openAgendaWithPrefill({
              clientName: tk.clientName,
              clientPhone: tk.clientPhone,
              address: tk.clientAddress,
              mapUrl: tk.clientMapUrl ?? '',
              purpose:
                (uiLang === 'fr' ? 'Intervention ' : 'تدخل تقني ') +
                `${tk.deviceType} (${tk.ticketNumber})`,
              technician: tk.technicianName,
              ticketNumber: tk.ticketNumber,
            })
          }
          onEnablePublicTracking={handleEnablePublicTracking}
          onDisablePublicTracking={handleDisablePublicTracking}
          onClose={() => setDetailTicket(null)}
          onStatusChange={async (ticket, nextStatus) => {
            await handleStatusChange(ticket, nextStatus);
            setDetailTicket((prev) => (prev && prev.id === ticket.id ? { ...prev, status: nextStatus } : prev));
          }}
          onPrint={(ticket) => {
            setDetailTicket(null);
            setPrintModalTicket(ticket);
          }}
          onEdit={openEditTicketEditor}
          onCreateWarrantyTicket={openWarrantyTicket}
        />
      )}

      {printModalTicket && (
        <PrintPreviewModal
          ticket={printModalTicket}
          business={effectiveBusiness}
          uiLang={uiLang}
          trackToken={
            publicSnapshots.find((s) => s.ticketId === printModalTicket.id && s.publicEnabled)
              ?.token
          }
          onClose={() => setPrintModalTicket(null)}
          onEdit={(ticket) => openEditTicketEditor(ticket)}
        />
      )}

      <OfflineIndicator uiLang={uiLang} />

      {toast && (
        <div
          className={`no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 text-xs font-semibold text-white rounded-lg shadow-lg max-w-[92vw] text-center ${
            toast.variant === 'error' ? 'bg-red-700' : 'bg-slate-900'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
