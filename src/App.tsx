import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Building2,
  CalendarClock,
  ClipboardList,
  Globe,
  LayoutGrid,
  LogOut,
  Plus,
  QrCode,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import { BatchPrintView } from './components/BatchPrintView';
import { BusinessProfileView } from './components/BusinessProfileView';
import { type ClientPrefill, ClientsView } from './components/ClientsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinancesView } from './components/FinancesView';
import { LandingStudio } from './components/LandingStudio';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PrintPreviewModal } from './components/PrintPreviewModal';
import { QrScannerView } from './components/QrScannerView';
import { RemindersStatsView } from './components/RemindersStatsView';
import { TicketDetailModal } from './components/TicketDetailModal';
import { TicketEditorView } from './components/TicketEditorView';
import { TicketListView } from './components/TicketListView';
import { allocateNextTicketNumber } from './lib/counters';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import { UI_COPY } from './lib/i18n';
import {
  createDefaultBusinessProfile,
  createEmptyTicketDraft,
  createStarterTicketsForUser,
  normalizeLegacyTicket,
} from './lib/presets';
import {
  extractFicheRefFromQr,
  generateFallbackTicketNumber,
  sanitizeBusinessProfilePayload,
  sanitizeExpensePayload,
  sanitizeTicketPayload,
} from './lib/validation';
import type {
  BusinessProfileData,
  BusinessProfileRecord,
  ExpenseEntryData,
  ExpenseEntryRecord,
  PrintStickerMode,
  ServiceTicketData,
  ServiceTicketRecord,
  TicketStatus,
  UiLang,
  WorkspaceView,
} from './types';

function WorkspaceApp() {
  const [uiLang, setUiLang] = useState<UiLang>('fr');
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [view, setView] = useState<WorkspaceView>('tickets');
  const [businessRecord, setBusinessRecord] = useState<BusinessProfileRecord | null>(null);
  const [tickets, setTickets] = useState<ServiceTicketRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntryRecord[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingRecord, setEditingRecord] = useState<ServiceTicketRecord | null>(null);
  const [editorDraft, setEditorDraft] = useState<ServiceTicketData | null>(null);
  const [detailTicket, setDetailTicket] = useState<ServiceTicketRecord | null>(null);
  const [printModalTicket, setPrintModalTicket] = useState<ServiceTicketRecord | null>(null);
  const [printModalMode, setPrintModalMode] = useState<PrintStickerMode | undefined>(undefined);
  const [quickLookup, setQuickLookup] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const pendingDeepLinkRef = useRef<string | null>(null);
  const quickLookupInputRef = useRef<HTMLInputElement | null>(null);

  const t = UI_COPY[uiLang];
  const isRtl = uiLang === 'ar';

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }, []);

  // Capture ?fiche=REF deep link on initial load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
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

  const uid = user?.uid ?? null;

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
        handleFirestoreError(error, OperationType.GET, path);
      }
    };
    loadProfile();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid]);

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
        rows.sort((a, b) => {
          const timeA = a.createdAt?.toMillis?.() ?? 0;
          const timeB = b.createdAt?.toMillis?.() ?? 0;
          return timeB - timeA;
        });
        setTickets(rows);
        setTicketsLoading(false);
      },
      (error) => {
        setTicketsLoading(false);
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return unsubscribe;
  }, [authReady, uid]);

  // Subscribe to per-user business expenses for Finances & accounting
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
        rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setExpenses(rows);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return unsubscribe;
  }, [authReady, uid]);

  const handleLookupByRef = useCallback(
    (rawRef: string) => {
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
    [tickets, view, showToast, t.quickLookupNotFound],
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
    setView('tickets');
  };

  const handleSaveBusiness = async (data: BusinessProfileData) => {
    if (!uid) return;
    setSaving(true);
    const path = `businessProfiles/${uid}`;
    const clean = sanitizeBusinessProfilePayload({ ...data, ownerId: uid });
    try {
      if (businessRecord?.createdAt) {
        const { ownerId: _o, ...updatable } = clean;
        await updateDoc(doc(db, 'businessProfiles', uid), {
          ...updatable,
          updatedAt: serverTimestamp(),
        });
        setBusinessRecord({ ...businessRecord, ...clean });
      } else {
        await setDoc(doc(db, 'businessProfiles', uid), {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const fresh = await getDoc(doc(db, 'businessProfiles', uid));
        if (fresh.exists()) {
          setBusinessRecord(fresh.data() as BusinessProfileRecord);
        }
      }
      showToast(t.savedSuccess);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      setSaving(false);
    }
  };

  const openNewTicketEditor = (prefill?: ClientPrefill) => {
    if (!uid) return;
    setDetailTicket(null);
    setEditingRecord(null);
    const placeholderRef =
      effectiveBusiness.numberingMode === 'manual'
        ? ''
        : generateFallbackTicketNumber(effectiveBusiness.ticketPrefix || 'FC');
    const base = createEmptyTicketDraft(uid, effectiveBusiness, placeholderRef);
    setEditorDraft(
      prefill
        ? {
            ...base,
            clientName: prefill.clientName,
            clientPhone: prefill.clientPhone,
            clientEmail: prefill.clientEmail,
            clientAddress: prefill.clientAddress,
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
    const fresh = createEmptyTicketDraft(
      uid,
      effectiveBusiness,
      generateFallbackTicketNumber(effectiveBusiness.ticketPrefix || 'FC'),
    );
    setEditorDraft({
      ...fresh,
      clientName: source.clientName,
      clientPhone: source.clientPhone,
      clientEmail: source.clientEmail,
      clientAddress: source.clientAddress,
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

  const handleSaveTicket = async (data: ServiceTicketData, printAfter: boolean) => {
    if (!uid) return;
    setSaving(true);
    try {
      let finalTicketNumber = data.ticketNumber;
      if (!editingRecord && effectiveBusiness.numberingMode !== 'manual') {
        finalTicketNumber = await allocateNextTicketNumber(
          uid,
          effectiveBusiness.numberingMode,
          effectiveBusiness.ticketPrefix || 'FC',
          data.equipmentCategory,
        );
      }

      const clean = sanitizeTicketPayload({
        ...data,
        ownerId: uid,
        ticketNumber: finalTicketNumber,
      });

      if (editingRecord) {
        const { ownerId: _o, ticketNumber: _t, ...updatable } = clean;
        await updateDoc(doc(db, 'tickets', editingRecord.id), {
          ...updatable,
          updatedAt: serverTimestamp(),
        });
        showToast(t.savedSuccess);
        if (printAfter) {
          setTimeout(() => window.print(), 120);
        } else {
          setView('tickets');
        }
      } else {
        const newRef = doc(collection(db, 'tickets'));
        const path = `tickets/${newRef.id}`;
        try {
          await setDoc(newRef, {
            ...clean,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (innerErr) {
          handleFirestoreError(innerErr, OperationType.CREATE, path);
        }
        showToast(`${t.savedSuccess} · ${clean.ticketNumber}`);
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
      handleFirestoreError(
        error,
        editingRecord ? OperationType.UPDATE : OperationType.CREATE,
        editingRecord ? `tickets/${editingRecord.id}` : 'tickets',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (ticket: ServiceTicketRecord, nextStatus: TicketStatus) => {
    if (ticket.status === 'delivered') return;
    const path = `tickets/${ticket.id}`;
    try {
      await updateDoc(doc(db, 'tickets', ticket.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      showToast(t.savedSuccess);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const handleDeleteTicket = async (ticket: ServiceTicketRecord) => {
    const path = `tickets/${ticket.id}`;
    try {
      await deleteDoc(doc(db, 'tickets', ticket.id));
      setSelectedIds((prev) => prev.filter((id) => id !== ticket.id));
      if (detailTicket?.id === ticket.id) setDetailTicket(null);
      showToast(t.savedSuccess);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleAddExpense = async (data: ExpenseEntryData) => {
    if (!uid) return;
    const clean = sanitizeExpensePayload({ ...data, ownerId: uid });
    try {
      await addDoc(collection(db, 'expenses'), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(t.savedSuccess);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'expenses');
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    try {
      await deleteDoc(doc(db, 'expenses', expenseId));
      showToast(t.savedSuccess);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `expenses/${expenseId}`);
    }
  };

  const handleCollectBalance = async (ticket: ServiceTicketRecord) => {
    if (ticket.status === 'delivered') return;
    try {
      await updateDoc(doc(db, 'tickets', ticket.id), {
        depositPaid: ticket.estimatedCost,
        updatedAt: serverTimestamp(),
      });
      showToast(uiLang === 'fr' ? 'Solde encaissé' : 'تم تحصيل الباقي بنجاح');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tickets/${ticket.id}`);
    }
  };

  const handleLoadSamples = async () => {
    if (!uid) return;
    setLoadingSamples(true);
    try {
      const batch = writeBatch(db);
      const samples = createStarterTicketsForUser(uid, effectiveBusiness);
      for (const item of samples) {
        const ref = doc(collection(db, 'tickets'));
        batch.set(ref, {
          ...sanitizeTicketPayload(item),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      showToast(t.savedSuccess);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'tickets');
    } finally {
      setLoadingSamples(false);
    }
  };

  const handleRestoreBackup = async (items: ServiceTicketData[]): Promise<number> => {
    if (!uid) return 0;
    const existingRefs = new Set(tickets.map((item) => item.ticketNumber.toUpperCase()));
    const toImport: ServiceTicketData[] = [];
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const cleaned = sanitizeTicketPayload({ ...raw, ownerId: uid });
      if (!cleaned.clientName || !cleaned.clientPhone || !cleaned.deviceType || !cleaned.reportedIssue) {
        continue;
      }
      if (existingRefs.has(cleaned.ticketNumber.toUpperCase())) continue;
      existingRefs.add(cleaned.ticketNumber.toUpperCase());
      toImport.push(cleaned);
    }
    if (toImport.length === 0) return 0;
    const chunkSize = 400;
    for (let i = 0; i < toImport.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const item of toImport.slice(i, i + chunkSize)) {
        const ref = doc(collection(db, 'tickets'));
        batch.set(ref, {
          ...item,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    showToast(t.savedSuccess);
    return toImport.length;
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

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-slate-300 border-t-blue-700 rounded-full animate-spin" />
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
          signingIn={signingIn}
          authError={authError}
        />
        <OfflineIndicator uiLang={uiLang} />
      </>
    );
  }

  const navItems: { key: WorkspaceView; label: string; icon: typeof ClipboardList }[] = [
    { key: 'tickets', label: t.menuTickets, icon: ClipboardList },
    { key: 'finance', label: uiLang === 'fr' ? 'Finances & Caisse' : 'الحسابات والمالية', icon: Wallet },
    { key: 'clients', label: uiLang === 'fr' ? 'Clients' : 'الزبائن', icon: Users },
    { key: 'reminders', label: uiLang === 'fr' ? 'Rappels & Stats' : 'التذكيرات والإحصاء', icon: CalendarClock },
    { key: 'scanner', label: t.menuScanner, icon: QrCode },
    { key: 'editor', label: t.menuNewSticker, icon: Plus },
    { key: 'batch', label: t.menuBatchPrint, icon: LayoutGrid },
    { key: 'business', label: t.menuBusiness, icon: Building2 },
  ];

  const mobileTabs: { key: WorkspaceView; label: string; icon: typeof ClipboardList }[] = [
    { key: 'tickets', label: t.menuTickets, icon: ClipboardList },
    { key: 'finance', label: uiLang === 'fr' ? 'Finances' : 'المالية', icon: Wallet },
    { key: 'scanner', label: uiLang === 'fr' ? 'Scanner' : 'مسح', icon: QrCode },
    { key: 'clients', label: uiLang === 'fr' ? 'Clients' : 'الزبائن', icon: Users },
    { key: 'editor', label: uiLang === 'fr' ? 'Créer' : 'جديد', icon: Plus },
  ];

  const handleNavClick = (key: WorkspaceView) => {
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
        <div className="h-16 px-6 border-b border-slate-100 flex items-center justify-between">
          <span className="font-display font-bold text-lg tracking-tight text-slate-950 whitespace-nowrap">
            {t.brandName}
          </span>
        </div>

        <nav className="flex-1 p-3.5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleNavClick(item.key)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-xl transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100/80 font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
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
            <span className="md:hidden font-display font-bold text-sm text-slate-900 whitespace-nowrap shrink-0">
              {t.brandName}
            </span>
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
                  className="w-full ps-8 pe-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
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
              onClick={() => setView('reminders')}
              className={`md:hidden p-2 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center ${
                view === 'reminders' ? 'text-white bg-slate-900' : 'text-slate-600 hover:bg-slate-100'
              }`}
              aria-label={uiLang === 'fr' ? 'Rappels' : 'تذكيرات'}
            >
              <CalendarClock className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setView('business')}
              className={`md:hidden p-2 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center ${
                view === 'business' ? 'text-white bg-slate-900' : 'text-slate-600 hover:bg-slate-100'
              }`}
              aria-label={t.menuBusiness}
            >
              <Building2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setUiLang(uiLang === 'fr' ? 'ar' : 'fr')}
              className="md:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="Language"
            >
              <Globe className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="md:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label={t.signOut}
            >
              <LogOut className="w-4 h-4" />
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
          className={`flex-1 p-4 pb-24 md:pb-8 sm:p-7 max-w-[1400px] w-full mx-auto ${
            printModalTicket || detailTicket ? 'no-print' : 'print-surface'
          }`}
        >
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
              onPrintTicket={(ticket, mode) => {
                setPrintModalMode(mode);
                setPrintModalTicket(ticket);
              }}
              onOpenBatchPrint={() => setView('batch')}
              onOpenBusinessProfile={() => setView('business')}
              onStatusChange={handleStatusChange}
              onDeleteTicket={handleDeleteTicket}
              onCreateWarrantyTicket={openWarrantyTicket}
              onLoadSamples={handleLoadSamples}
              loadingSamples={loadingSamples}
            />
          )}

          {view === 'finance' && uid && (
            <FinancesView
              tickets={tickets}
              expenses={expenses}
              business={effectiveBusiness}
              ownerId={uid}
              currency={effectiveBusiness.defaultCurrency}
              uiLang={uiLang}
              onAddExpense={handleAddExpense}
              onDeleteExpense={handleDeleteExpense}
              onCollectBalance={handleCollectBalance}
              onViewTicket={(ticket) => setDetailTicket(ticket)}
            />
          )}

          {view === 'clients' && (
            <ClientsView
              tickets={tickets}
              uiLang={uiLang}
              defaultCurrency={effectiveBusiness.defaultCurrency}
              onViewTicket={(ticket) => setDetailTicket(ticket)}
              onPrintTicket={(ticket) => {
                setPrintModalMode(undefined);
                setPrintModalTicket(ticket);
              }}
              onAddDeviceForClient={(prefill) => openNewTicketEditor(prefill)}
            />
          )}

          {view === 'reminders' && (
            <RemindersStatsView
              tickets={tickets}
              business={effectiveBusiness}
              uiLang={uiLang}
              defaultCurrency={effectiveBusiness.defaultCurrency}
              onViewTicket={(ticket) => setDetailTicket(ticket)}
              onRestoreBackup={handleRestoreBackup}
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

      {/* Mobile Thumb-Zone Bottom Tab Bar (Compact <= 15% cap, 44px+ hitboxes) */}
      <nav className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 backdrop-blur border-t border-slate-200 grid grid-cols-5 items-center">
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          const active = view === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleNavClick(item.key)}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-slate-950 font-semibold' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] leading-tight whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {detailTicket && uid && (
        <TicketDetailModal
          ticket={detailTicket}
          business={effectiveBusiness}
          ownerId={uid}
          uiLang={uiLang}
          onClose={() => setDetailTicket(null)}
          onStatusChange={async (ticket, nextStatus) => {
            await handleStatusChange(ticket, nextStatus);
            setDetailTicket((prev) => (prev && prev.id === ticket.id ? { ...prev, status: nextStatus } : prev));
          }}
          onPrint={(ticket, mode) => {
            setDetailTicket(null);
            setPrintModalMode(mode);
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
          initialMode={printModalMode}
          onClose={() => {
            setPrintModalTicket(null);
            setPrintModalMode(undefined);
          }}
          onEdit={(ticket) => openEditTicketEditor(ticket)}
        />
      )}

      <OfflineIndicator uiLang={uiLang} />

      {toast && (
        <div className="no-print fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg shadow-lg whitespace-nowrap">
          {toast}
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
