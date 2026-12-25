import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  Building2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  SquarePen,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { getFriendlyWriteErrorMessage } from '../lib/firebase';
import {
  ALLOWED_CURRENCIES,
  ALLOWED_INVENTORY_UNITS,
  buildExplicitCaisseNote,
  buildMapsHref,
  buildTelHref,
  buildWhatsAppUrl,
  deriveSupplierPaymentStatus,
  formatCurrencyCode,
  formatMoney,
  getLocalIsoDate,
  sanitizeSupplierPayload,
  sanitizeSupplierPurchasePayload,
} from '../lib/validation';
import type {
  CurrencyCode,
  ExpenseEntryData,
  InventoryItemData,
  InventoryItemRecord,
  InventoryUnit,
  SupplierData,
  SupplierPaymentStatus,
  SupplierPurchaseData,
  SupplierPurchaseRecord,
  SupplierRecord,
  UiLang,
} from '../types';
import { MapLocationPicker } from './MapLocationPicker';
import { SupplierDetailView } from './SupplierDetailView';
import { WhatsAppIcon } from './WhatsAppIcon';

export interface SuppliersViewProps {
  suppliers: SupplierRecord[];
  purchases: SupplierPurchaseRecord[];
  inventory: InventoryItemRecord[];
  ownerId: string;
  currency: CurrencyCode;
  uiLang: UiLang;
  initialTab?: 'purchases' | 'suppliers';
  initialStatusFilter?: SupplierPaymentStatus | 'all' | 'due';
  initialOpenPurchase?: boolean;
  onConsumeInitial?: () => void;
  onSaveSupplier: (data: SupplierData, existingId?: string) => Promise<string | undefined>;
  onDeleteSupplier: (supplier: SupplierRecord) => Promise<void>;
  onSavePurchase: (data: SupplierPurchaseData, existingId?: string) => Promise<void>;
  onPayPurchase: (
    purchase: SupplierPurchaseRecord,
    addPaymentAmount: number,
    note?: string,
  ) => Promise<void>;
  onDeletePurchase: (purchase: SupplierPurchaseRecord) => Promise<void>;
  onRecordExpense?: (data: ExpenseEntryData) => Promise<void>;
  onSyncStockFromPurchase?: (payload: {
    existingItem?: InventoryItemRecord;
    deltaQty: number;
    unitCost?: number;
    supplierName?: string;
    newItem?: InventoryItemData;
  }) => Promise<void>;
  onSyncFromInventory?: (defaultPaymentStatus: 'paid' | 'unpaid') => Promise<void>;
  onOpenStock?: () => void;
}

const UNIT_LABEL: Record<InventoryUnit, { fr: string; ar: string }> = {
  pcs: { fr: 'pcs', ar: 'قطعة' },
  kg: { fr: 'kg', ar: 'كغ' },
  bouteille: { fr: 'bouteille', ar: 'قارورة' },
  m: { fr: 'm', ar: 'متر' },
  lot: { fr: 'lot', ar: 'حزمة' },
};

const PAYMENT_STATUS_META: Record<
  SupplierPaymentStatus,
  { fr: string; ar: string; textClass: string; dotClass: string }
> = {
  paid: {
    fr: 'Payé',
    ar: 'مدفوع',
    textClass: 'text-emerald-700',
    dotClass: 'bg-emerald-600',
  },
  partial: {
    fr: 'Partiel',
    ar: 'دفع جزئي',
    textClass: 'text-amber-700',
    dotClass: 'bg-amber-500',
  },
  unpaid: {
    fr: 'Non payé',
    ar: 'غير مدفوع',
    textClass: 'text-rose-700',
    dotClass: 'bg-rose-600',
  },
};

function createEmptySupplier(ownerId: string): SupplierData {
  return {
    ownerId,
    name: '',
    phone: '',
    address: '',
    mapUrl: '',
    specialty: '',
    notes: '',
  };
}

function createEmptyPurchase(
  ownerId: string,
  currency: CurrencyCode,
  supplier?: SupplierRecord,
): SupplierPurchaseData {
  return {
    ownerId,
    supplierId: supplier?.id ?? '',
    supplierName: supplier?.name ?? '',
    date: getLocalIsoDate(),
    partName: '',
    quantity: 1,
    unit: 'pcs',
    unitPrice: 0,
    totalAmount: 0,
    paidAmount: 0,
    paymentStatus: 'unpaid',
    currency,
    invoiceRef: '',
    dueDate: '',
    notes: '',
  };
}

export function SuppliersView({
  suppliers,
  purchases,
  inventory,
  ownerId,
  currency,
  uiLang,
  initialTab,
  initialStatusFilter,
  initialOpenPurchase,
  onConsumeInitial,
  onSaveSupplier,
  onDeleteSupplier,
  onSavePurchase,
  onPayPurchase,
  onDeletePurchase,
  onRecordExpense,
  onSyncStockFromPurchase,
  onSyncFromInventory,
  onOpenStock,
}: SuppliersViewProps) {
  const isFr = uiLang === 'fr';
  const today = getLocalIsoDate();
  const [syncingInventory, setSyncingInventory] = useState(false);

  const [activeTab, setActiveTab] = useState<'suppliers' | 'purchases'>(initialTab ?? 'suppliers');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SupplierPaymentStatus | 'all' | 'due'>(
    initialStatusFilter ?? 'all',
  );
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [supplierBalanceFilter, setSupplierBalanceFilter] = useState<'all' | 'due' | 'settled'>('all');
  const [supplierSort, setSupplierSort] = useState<'due_desc' | 'total_desc' | 'recent' | 'name'>('due_desc');

  // Supplier modal state
  const [supplierDraft, setSupplierDraft] = useState<SupplierData | null>(null);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supplierError, setSupplierError] = useState('');
  const [supplierNameError, setSupplierNameError] = useState('');
  const [savingSupplier, setSavingSupplier] = useState(false);

  // Purchase modal state
  const [purchaseDraft, setPurchaseDraft] = useState<SupplierPurchaseData | null>(null);
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [quickNewSupplierName, setQuickNewSupplierName] = useState('');
  const [quickNewSupplierPhone, setQuickNewSupplierPhone] = useState('');
  const [creatingInlineSupplier, setCreatingInlineSupplier] = useState(false);
  const [syncExpenseOnSave, setSyncExpenseOnSave] = useState(false);
  const [syncStockOnSave, setSyncStockOnSave] = useState(true);
  const [purchaseError, setPurchaseError] = useState('');
  const [purchaseFieldErrors, setPurchaseFieldErrors] = useState<
    Partial<Record<'supplier' | 'partName' | 'totalAmount', string>>
  >({});
  const [savingPurchase, setSavingPurchase] = useState(false);

  // Quick pay modal state
  const [payTarget, setPayTarget] = useState<SupplierPurchaseRecord | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payNote, setPayNote] = useState('');
  const [payRecordExpense, setPayRecordExpense] = useState(false);
  const [payError, setPayError] = useState('');
  const [paying, setPaying] = useState(false);

  // Delete confirmation modal state
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'supplier'; item: SupplierRecord }
    | { kind: 'purchase'; item: SupplierPurchaseRecord }
    | null
  >(null);

  useEffect(() => {
    if (!initialTab && !initialStatusFilter && !initialOpenPurchase) return;
    setSelectedSupplierId(null);
    if (initialTab) setActiveTab(initialTab);
    if (initialStatusFilter) setStatusFilter(initialStatusFilter);
    if (initialOpenPurchase) {
      setActiveTab('purchases');
      setEditingPurchaseId(null);
      setPurchaseError('');
      setPurchaseFieldErrors({});
      setSyncExpenseOnSave(false);
      setSyncStockOnSave(true);
      setQuickNewSupplierName('');
      setQuickNewSupplierPhone('');
      setCreatingInlineSupplier(suppliers.length === 0);
      setPurchaseDraft(createEmptyPurchase(ownerId, currency, suppliers[0]));
    }
    onConsumeInitial?.();
  }, [initialTab, initialStatusFilter, initialOpenPurchase, onConsumeInitial, ownerId, currency, suppliers]);

  const openNewSupplier = () => {
    setSupplierError('');
    setSupplierNameError('');
    setEditingSupplierId(null);
    setSupplierDraft(createEmptySupplier(ownerId));
  };

  const openEditSupplier = (s: SupplierRecord) => {
    setSupplierError('');
    setSupplierNameError('');
    setEditingSupplierId(s.id);
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = s;
    setSupplierDraft(rest);
  };

  const openNewPurchase = (preselect?: SupplierRecord) => {
    setPurchaseError('');
    setPurchaseFieldErrors({});
    setEditingPurchaseId(null);
    setSyncExpenseOnSave(false);
    setSyncStockOnSave(true);
    setQuickNewSupplierName('');
    setQuickNewSupplierPhone('');
    const useInline = suppliers.length === 0 && !preselect;
    setCreatingInlineSupplier(useInline);
    setPurchaseDraft(createEmptyPurchase(ownerId, currency, preselect ?? suppliers[0]));
  };

  const openEditPurchase = (p: SupplierPurchaseRecord) => {
    setPurchaseError('');
    setPurchaseFieldErrors({});
    setEditingPurchaseId(p.id);
    setSyncExpenseOnSave(false);
    setSyncStockOnSave(false);
    setCreatingInlineSupplier(false);
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = p;
    setPurchaseDraft(rest);
  };

  const openPayModal = (p: SupplierPurchaseRecord) => {
    const remaining = Math.max(0, Number((p.totalAmount - p.paidAmount).toFixed(2)));
    setPayTarget(p);
    setPayAmount(remaining);
    setPayNote('');
    setPayRecordExpense(false);
    setPayError('');
  };

  const kpis = useMemo(() => {
    const totalPurchased = purchases.reduce((sum, p) => sum + (p.totalAmount || 0), 0);
    const totalPaid = purchases.reduce((sum, p) => sum + (p.paidAmount || 0), 0);
    const totalDue = Math.max(0, Number((totalPurchased - totalPaid).toFixed(2)));
    const unpaidCount = purchases.filter((p) => p.paymentStatus !== 'paid').length;
    return {
      totalPurchased,
      totalPaid,
      totalDue,
      unpaidCount,
      supplierCount: suppliers.length,
    };
  }, [purchases, suppliers]);

  const inventorySyncSummary = useMemo(() => {
    const existingSupNames = new Set(suppliers.map((s) => s.name.trim().toLowerCase()).filter(Boolean));
    const purchaseKeys = new Set(
      purchases.map((p) => `${p.supplierName.trim().toLowerCase()}||${p.partName.trim().toLowerCase()}`),
    );
    const missingSupplierMap = new Map<string, string>();
    const unsyncedItems: InventoryItemRecord[] = [];
    const stockBySupplierName = new Map<string, { count: number; totalCost: number }>();

    for (const it of inventory) {
      const supRaw = (it.supplier || '').trim();
      if (!supRaw) continue;
      const supKey = supRaw.toLowerCase();
      const prev = stockBySupplierName.get(supKey) ?? { count: 0, totalCost: 0 };
      stockBySupplierName.set(supKey, {
        count: prev.count + 1,
        totalCost: prev.totalCost + Math.max(0, (it.quantity || 0) * (it.unitCost || 0)),
      });
      if (!existingSupNames.has(supKey) && !missingSupplierMap.has(supKey)) {
        missingSupplierMap.set(supKey, supRaw);
      }
      const partKey = `${supKey}||${(it.name || '').trim().toLowerCase()}`;
      if ((it.quantity || 0) > 0 && (it.unitCost || 0) > 0 && !purchaseKeys.has(partKey)) {
        unsyncedItems.push(it);
      }
    }

    return {
      missingSuppliers: Array.from(missingSupplierMap.values()),
      unsyncedItems,
      stockBySupplierName,
    };
  }, [inventory, suppliers, purchases]);

  const supplierStatsById = useMemo(() => {
    const idByNormName = new Map<string, string>();
    for (const s of suppliers) {
      const k = s.name.trim().toLowerCase();
      if (k) idByNormName.set(k, s.id);
    }
    const map = new Map<
      string,
      {
        count: number;
        total: number;
        paid: number;
        due: number;
        unpaidCount: number;
        overdueCount: number;
        lastDate: string;
      }
    >();
    for (const p of purchases) {
      const targetId =
        suppliers.some((s) => s.id === p.supplierId)
          ? p.supplierId
          : idByNormName.get(p.supplierName.trim().toLowerCase()) ?? p.supplierId;
      const prev = map.get(targetId) ?? {
        count: 0,
        total: 0,
        paid: 0,
        due: 0,
        unpaidCount: 0,
        overdueCount: 0,
        lastDate: '',
      };
      const due = Math.max(0, (p.totalAmount || 0) - (p.paidAmount || 0));
      const isOverdue = Boolean(due > 0.005 && p.dueDate && p.dueDate < today);
      map.set(targetId, {
        count: prev.count + 1,
        total: prev.total + (p.totalAmount || 0),
        paid: prev.paid + (p.paidAmount || 0),
        due: prev.due + due,
        unpaidCount: prev.unpaidCount + (p.paymentStatus !== 'paid' ? 1 : 0),
        overdueCount: prev.overdueCount + (isOverdue ? 1 : 0),
        lastDate: p.date && p.date > prev.lastDate ? p.date : prev.lastDate,
      });
    }
    return map;
  }, [purchases, suppliers, today]);

  const selectedSupplier = useMemo(
    () => (selectedSupplierId ? suppliers.find((s) => s.id === selectedSupplierId) ?? null : null),
    [selectedSupplierId, suppliers],
  );

  const selectedSupplierPurchases = useMemo(() => {
    if (!selectedSupplier) return [];
    const normName = selectedSupplier.name.trim().toLowerCase();
    return purchases.filter(
      (p) =>
        p.supplierId === selectedSupplier.id ||
        (Boolean(normName) && p.supplierName.trim().toLowerCase() === normName),
    );
  }, [selectedSupplier, purchases]);

  const selectedSupplierStock = useMemo(() => {
    if (!selectedSupplier) return [];
    const normName = selectedSupplier.name.trim().toLowerCase();
    if (!normName) return [];
    return inventory.filter((it) => (it.supplier || '').trim().toLowerCase() === normName);
  }, [selectedSupplier, inventory]);

  const findSupplierForPurchase = (p: SupplierPurchaseRecord): SupplierRecord | undefined => {
    const byId = suppliers.find((s) => s.id === p.supplierId);
    if (byId) return byId;
    const norm = p.supplierName.trim().toLowerCase();
    if (!norm) return undefined;
    return suppliers.find((s) => s.name.trim().toLowerCase() === norm);
  };

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    const selectedSupName =
      supplierFilter !== 'all'
        ? suppliers.find((s) => s.id === supplierFilter)?.name.trim().toLowerCase() ?? ''
        : '';
    return purchases.filter((p) => {
      if (statusFilter === 'due' && p.paymentStatus === 'paid') return false;
      if (statusFilter !== 'all' && statusFilter !== 'due' && p.paymentStatus !== statusFilter) {
        return false;
      }
      if (supplierFilter !== 'all') {
        const matchId = p.supplierId === supplierFilter;
        const matchName = Boolean(selectedSupName) && p.supplierName.trim().toLowerCase() === selectedSupName;
        if (!matchId && !matchName) return false;
      }
      if (!q) return true;
      return (
        p.partName.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.invoiceRef.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q)
      );
    });
  }, [purchases, search, statusFilter, supplierFilter, suppliers]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = suppliers.filter((s) => {
      const st = supplierStatsById.get(s.id);
      const due = st?.due ?? 0;
      if (supplierBalanceFilter === 'due' && due <= 0.005) return false;
      if (supplierBalanceFilter === 'settled' && due > 0.005) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.specialty.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q)
      );
    });
    return [...rows].sort((a, b) => {
      const sa = supplierStatsById.get(a.id);
      const sb = supplierStatsById.get(b.id);
      if (supplierSort === 'due_desc') {
        const diff = (sb?.due ?? 0) - (sa?.due ?? 0);
        if (Math.abs(diff) > 0.01) return diff;
        return (sb?.total ?? 0) - (sa?.total ?? 0);
      }
      if (supplierSort === 'total_desc') {
        return (sb?.total ?? 0) - (sa?.total ?? 0);
      }
      if (supplierSort === 'recent') {
        return (sb?.lastDate ?? '').localeCompare(sa?.lastDate ?? '');
      }
      return a.name.localeCompare(b.name);
    });
  }, [suppliers, search, supplierBalanceFilter, supplierSort, supplierStatsById]);

  const handleSaveSupplierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierDraft) return;
    setSupplierError('');
    setSupplierNameError('');
    if (!supplierDraft.name.trim()) {
      const msg = isFr
        ? 'Veuillez saisir le nom du fournisseur.'
        : 'يرجى إدخال اسم المورد.';
      setSupplierNameError(msg);
      setSupplierError(msg);
      setTimeout(() => document.getElementById('sup-field-name')?.focus(), 40);
      return;
    }
    setSavingSupplier(true);
    try {
      const clean = sanitizeSupplierPayload({ ...supplierDraft, ownerId });
      await onSaveSupplier(clean, editingSupplierId ?? undefined);
      setSupplierDraft(null);
      setEditingSupplierId(null);
    } catch (err) {
      setSupplierError(getFriendlyWriteErrorMessage(err, uiLang));
    } finally {
      setSavingSupplier(false);
    }
  };

  const handleSavePurchaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purchaseDraft) return;
    setPurchaseError('');
    const nextErrors: Partial<Record<'supplier' | 'partName' | 'totalAmount', string>> = {};

    const needsInlineCreate = creatingInlineSupplier || !purchaseDraft.supplierId;
    if (needsInlineCreate && !quickNewSupplierName.trim() && !purchaseDraft.supplierId) {
      nextErrors.supplier = isFr
        ? 'Sélectionnez ou ajoutez un fournisseur.'
        : 'اختر مورداً أو أضف اسم مورد جديد.';
    }
    if (!purchaseDraft.partName.trim()) {
      nextErrors.partName = isFr
        ? 'Saisissez le nom de la pièce ou du gaz.'
        : 'أدخل اسم القطعة أو الغاز.';
    }
    if (!Number.isFinite(purchaseDraft.totalAmount) || purchaseDraft.totalAmount <= 0) {
      nextErrors.totalAmount = isFr
        ? 'Le montant total doit être supérieur à 0.'
        : 'يجب أن يكون المبلغ الإجمالي أكبر من 0.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setPurchaseFieldErrors(nextErrors);
      setPurchaseError(Object.values(nextErrors)[0] ?? '');
      setTimeout(() => {
        const firstId = nextErrors.supplier
          ? 'pur-field-supplier'
          : nextErrors.partName
            ? 'pur-field-part'
            : 'pur-field-total';
        document.getElementById(firstId)?.focus();
      }, 40);
      return;
    }

    setPurchaseFieldErrors({});
    setSavingPurchase(true);
    try {
      let resolvedSupplierId = purchaseDraft.supplierId;
      let resolvedSupplierName = purchaseDraft.supplierName;

      if (creatingInlineSupplier && quickNewSupplierName.trim()) {
        const createdId = await onSaveSupplier(
          sanitizeSupplierPayload({
            ownerId,
            name: quickNewSupplierName.trim(),
            phone: quickNewSupplierPhone.trim(),
            address: '',
            mapUrl: '',
            specialty: '',
            notes: '',
          }),
        );
        if (!createdId) {
          throw new Error(
            isFr
              ? 'Impossible de créer le fournisseur.'
              : 'تعذر إنشاء المورد الجديد.',
          );
        }
        resolvedSupplierId = createdId;
        resolvedSupplierName = quickNewSupplierName.trim();
      } else {
        const matched = suppliers.find((s) => s.id === resolvedSupplierId);
        if (matched) resolvedSupplierName = matched.name;
      }

      const clean = sanitizeSupplierPurchasePayload({
        ...purchaseDraft,
        ownerId,
        supplierId: resolvedSupplierId,
        supplierName: resolvedSupplierName,
      });

      await onSavePurchase(clean, editingPurchaseId ?? undefined);

      // Optional expense sync on creation when paid > 0
      if (!editingPurchaseId && syncExpenseOnSave && onRecordExpense && clean.paidAmount > 0) {
        const label = `${isFr ? 'Fournisseur' : 'مورد'}: ${clean.supplierName} — ${clean.partName}`.slice(
          0,
          100,
        );
        await onRecordExpense({
          ownerId,
          date: clean.date,
          category: 'pieces',
          label,
          amount: clean.paidAmount,
          currency: clean.currency,
          note: buildExplicitCaisseNote(
            clean.invoiceRef
              ? `${isFr ? 'Facture' : 'فاتورة'} ${clean.invoiceRef}`
              : clean.notes,
          ),
        });
      }

      // Optional stock sync on creation
      if (
        !editingPurchaseId &&
        syncStockOnSave &&
        onSyncStockFromPurchase &&
        clean.quantity > 0
      ) {
        const normName = clean.partName.trim().toLowerCase();
        const combinedMeta = `${clean.partName} ${clean.notes || ''} ${clean.invoiceRef || ''}`.toLowerCase();
        const skuMatch = combinedMeta.match(/\bsku\s*[:#-]?\s*([a-z0-9._-]+)/i);
        const extractedSku = skuMatch?.[1]?.trim().toLowerCase() ?? '';
        const existingItem = inventory.find((it) => {
          const itemSku = (it.sku || '').trim().toLowerCase();
          if (itemSku && (extractedSku === itemSku || normName === itemSku)) return true;
          return it.name.trim().toLowerCase() === normName;
        });
        const resolvedUnitCost =
          clean.unitPrice > 0
            ? clean.unitPrice
            : clean.totalAmount > 0 && clean.quantity > 0
              ? Number((clean.totalAmount / clean.quantity).toFixed(2))
              : 0;
        if (existingItem) {
          await onSyncStockFromPurchase({
            existingItem,
            deltaQty: clean.quantity,
            unitCost: resolvedUnitCost > 0 ? resolvedUnitCost : undefined,
            supplierName: clean.supplierName,
          });
        } else {
          await onSyncStockFromPurchase({
            deltaQty: clean.quantity,
            newItem: {
              ownerId,
              sku: '',
              name: clean.partName.slice(0, 100),
              category: normName.includes('gaz') || normName.includes('غاز') ? 'gaz' : 'pieces',
              unit: clean.unit,
              quantity: clean.quantity,
              minThreshold: 2,
              unitCost: resolvedUnitCost,
              salePrice: 0,
              currency: clean.currency,
              supplier: clean.supplierName.slice(0, 80),
              note: clean.invoiceRef ? `Ref: ${clean.invoiceRef}` : '',
            },
          });
        }
      }

      setPurchaseDraft(null);
      setEditingPurchaseId(null);
    } catch (err) {
      setPurchaseError(getFriendlyWriteErrorMessage(err, uiLang));
    } finally {
      setSavingPurchase(false);
    }
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const remaining = Math.max(0, Number((payTarget.totalAmount - payTarget.paidAmount).toFixed(2)));
    setPayError('');
    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      setPayError(
        isFr
          ? 'Veuillez saisir un montant supérieur à 0.'
          : 'يرجى إدخال مبلغ دفع أكبر من 0.',
      );
      return;
    }
    const clampedAmount = Math.min(remaining, Number(payAmount.toFixed(2)));
    setPaying(true);
    try {
      await onPayPurchase(payTarget, clampedAmount, payNote.trim() || undefined);
      if (payRecordExpense && onRecordExpense && clampedAmount > 0) {
        const label = `${isFr ? 'Règlement' : 'تسديد مورد'}: ${payTarget.supplierName} — ${payTarget.partName}`.slice(
          0,
          100,
        );
        await onRecordExpense({
          ownerId,
          date: today,
          category: 'pieces',
          label,
          amount: clampedAmount,
          currency: payTarget.currency,
          note: buildExplicitCaisseNote(payNote.trim() || payTarget.invoiceRef || ''),
        });
      }
      setPayTarget(null);
    } catch (err) {
      setPayError(getFriendlyWriteErrorMessage(err, uiLang));
    } finally {
      setPaying(false);
    }
  };

  const handleSettleAllForSupplier = async (
    unpaidPurchases: SupplierPurchaseRecord[],
    recordExpense: boolean,
  ) => {
    if (unpaidPurchases.length === 0) return;
    let totalSettled = 0;
    const targetSupplierName = selectedSupplier?.name || unpaidPurchases[0].supplierName;
    for (const p of unpaidPurchases) {
      const remaining = Math.max(0, Number((p.totalAmount - p.paidAmount).toFixed(2)));
      if (remaining <= 0) continue;
      await onPayPurchase(
        p,
        remaining,
        isFr ? 'Règlement global du compte' : 'تسديد كلي للحساب',
      );
      totalSettled += remaining;
    }
    if (recordExpense && onRecordExpense && totalSettled > 0) {
      await onRecordExpense({
        ownerId,
        date: today,
        category: 'pieces',
        label: `${isFr ? 'Règlement global' : 'تسديد كلي لمورد'}: ${targetSupplierName}`.slice(
          0,
          100,
        ),
        amount: Number(totalSettled.toFixed(2)),
        currency,
        note: buildExplicitCaisseNote(
          `${unpaidPurchases.length} ${isFr ? 'facture(s) soldée(s)' : 'فاتورة مسددة'}`,
        ),
      });
    }
  };

  const handleTogglePurchasePaid = async (
    purchase: SupplierPurchaseRecord,
    target: 'paid' | 'unpaid',
  ) => {
    if (purchase.paymentStatus === target) return;
    const { id: _id, createdAt: _c, updatedAt: _u, ...fields } = purchase;
    const nextPaid = target === 'paid' ? purchase.totalAmount : 0;
    const clean = sanitizeSupplierPurchasePayload({
      ...fields,
      ownerId,
      paidAmount: nextPaid,
      paymentStatus: target,
    });
    await onSavePurchase(clean, purchase.id);
  };

  const handleImportStockItemForSupplier = async (
    item: InventoryItemRecord,
    status: 'paid' | 'unpaid',
  ) => {
    if (!selectedSupplier) return;
    const totalAmount = Number(((item.quantity || 0) * (item.unitCost || 0)).toFixed(2));
    if (totalAmount <= 0) return;
    const paidAmount = status === 'paid' ? totalAmount : 0;
    const createdDate = item.createdAt?.toDate
      ? getLocalIsoDate(item.createdAt.toDate())
      : today;
    const clean = sanitizeSupplierPurchasePayload({
      ownerId,
      supplierId: selectedSupplier.id,
      supplierName: selectedSupplier.name,
      date: createdDate,
      partName: item.name.slice(0, 100),
      quantity: item.quantity,
      unit: item.unit,
      unitPrice: item.unitCost,
      totalAmount,
      paidAmount,
      paymentStatus: status,
      currency: item.currency,
      invoiceRef: '',
      dueDate: '',
      notes: (item.sku
        ? `Stock · SKU: ${item.sku}`
        : isFr
          ? 'Importé depuis Stock'
          : 'مستورد من المخزون'
      ).slice(0, 240),
    });
    await onSavePurchase(clean);
  };

  const handleImportAllStockForSupplier = async (
    items: InventoryItemRecord[],
    status: 'paid' | 'unpaid',
  ) => {
    for (const it of items) {
      await handleImportStockItemForSupplier(it, status);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setConfirmDelete(null);
    if (target.kind === 'supplier') {
      if (selectedSupplierId === target.item.id) {
        setSelectedSupplierId(null);
      }
      await onDeleteSupplier(target.item);
    } else {
      await onDeletePurchase(target.item);
    }
  };

  const purchaseRemainingPreview = purchaseDraft
    ? Math.max(0, Number((purchaseDraft.totalAmount - purchaseDraft.paidAmount).toFixed(2)))
    : 0;
  const purchaseStatusPreview: SupplierPaymentStatus = purchaseDraft
    ? deriveSupplierPaymentStatus(purchaseDraft.paidAmount, purchaseDraft.totalAmount)
    : 'unpaid';

  const OpenChevron = isFr ? ChevronRight : ChevronLeft;

  return (
    <div className="space-y-5">
      {selectedSupplier ? (
        <SupplierDetailView
          supplier={selectedSupplier}
          purchases={selectedSupplierPurchases}
          linkedStock={selectedSupplierStock}
          currency={currency}
          uiLang={uiLang}
          today={today}
          onBack={() => setSelectedSupplierId(null)}
          onEditSupplier={openEditSupplier}
          onDeleteSupplier={(s) => setConfirmDelete({ kind: 'supplier', item: s })}
          onNewPurchase={openNewPurchase}
          onEditPurchase={openEditPurchase}
          onDeletePurchase={(p) => setConfirmDelete({ kind: 'purchase', item: p })}
          onPayPurchase={openPayModal}
          onTogglePurchasePaid={handleTogglePurchasePaid}
          onImportStockItem={handleImportStockItemForSupplier}
          onImportAllStock={handleImportAllStockForSupplier}
          onSettleAllDue={handleSettleAllForSupplier}
          onOpenStock={onOpenStock}
        />
      ) : (
      <>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-950">
            {isFr ? 'Fournisseurs & Pièces détachées' : 'الموردون ومشتريات قطع الغيار'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isFr
              ? 'Suivez vos achats, factures payées ou impayées et soldes dus par fournisseur.'
              : 'تتبّع مشتريات القطع والغاز، المبالغ المدفوعة وغير المدفوعة وديون كل مورد.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewSupplier}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
          >
            <Building2 className="w-3.5 h-3.5" />
            {isFr ? 'Nouveau fournisseur' : 'إضافة مورد'}
          </button>
          <button
            type="button"
            onClick={() => openNewPurchase()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {isFr ? 'Nouvel achat' : 'تسجيل مشتريات'}
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Total achats' : 'إجمالي المشتريات'}</div>
          <div dir="ltr" className="font-mono text-xl font-bold text-slate-950 tabular-nums mt-1 rtl:text-right">
            {formatMoney(kpis.totalPurchased, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
            {purchases.length} {isFr ? 'facture(s)' : 'عملية'}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Total payé' : 'المبلغ المدفوع'}</div>
          <div dir="ltr" className="font-mono text-xl font-bold text-emerald-700 tabular-nums mt-1 rtl:text-right">
            {formatMoney(kpis.totalPaid, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {isFr ? 'Réglé aux fournisseurs' : 'تم تسديده للموردين'}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500 flex items-center gap-1">
            {kpis.totalDue > 0 && <AlertCircle className="w-3.5 h-3.5 text-rose-600" />}
            {isFr ? 'Reste à payer (Dû)' : 'غير مدفوع (ديون)'}
          </div>
          <div
            dir="ltr"
            className={`font-mono text-xl font-bold tabular-nums mt-1 rtl:text-right ${
              kpis.totalDue > 0 ? 'text-rose-700' : 'text-slate-950'
            }`}
          >
            {formatMoney(kpis.totalDue, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
            {kpis.unpaidCount} {isFr ? 'en attente' : 'غير مسدّدة'}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Fournisseurs' : 'عدد الموردين'}</div>
          <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-1">
            {kpis.supplierCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {isFr ? 'Annuaire actif' : 'قائمة الموردين المسجلين'}
          </div>
        </div>
      </div>

      {/* Sync from Inventory Banner */}
      {onSyncFromInventory &&
        (inventorySyncSummary.missingSuppliers.length > 0 ||
          inventorySyncSummary.unsyncedItems.length > 0) && (
          <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <Package className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-blue-950">
                  {isFr
                    ? `Articles du stock liés à des fournisseurs non synchronisés (${inventorySyncSummary.missingSuppliers.length} fournisseur(s) · ${inventorySyncSummary.unsyncedItems.length} achat(s))`
                    : `تم العثور على أصناف في المخزون مرتبطة بموردين غير مزامنين (${inventorySyncSummary.missingSuppliers.length} مورد · ${inventorySyncSummary.unsyncedItems.length} مشتريات)`}
                </div>
                {inventorySyncSummary.missingSuppliers.length > 0 && (
                  <div className="text-[11px] text-blue-800 truncate mt-0.5">
                    {inventorySyncSummary.missingSuppliers.slice(0, 5).join(' · ')}
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={syncingInventory}
                onClick={async () => {
                  setSyncingInventory(true);
                  try {
                    await onSyncFromInventory('paid');
                  } finally {
                    setSyncingInventory(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingInventory ? 'animate-spin' : ''}`} />
                {isFr ? 'Importer (Payé)' : 'استيراد الكل (مدفوع)'}
              </button>
              <button
                type="button"
                disabled={syncingInventory}
                onClick={async () => {
                  setSyncingInventory(true);
                  try {
                    await onSyncFromInventory('unpaid');
                  } finally {
                    setSyncingInventory(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-rose-800 bg-white border border-rose-200 rounded-lg hover:bg-rose-50 disabled:opacity-60 whitespace-nowrap"
              >
                {isFr ? 'Importer (Non payé)' : 'استيراد (غير مدفوع)'}
              </button>
            </div>
          </div>
        )}

      {/* Segmented Tabs + Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-slate-200/70 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('suppliers')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'suppliers'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isFr ? 'Liste fournisseurs' : 'قائمة الموردين'}
            <span className="ms-1.5 font-mono text-[11px] text-slate-400">
              {suppliers.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('purchases')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'purchases'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isFr ? 'Tous les achats' : 'جميع المشتريات'}
            <span className="ms-1.5 font-mono text-[11px] text-slate-400">
              {purchases.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[240px]">
          <div className="relative flex-1 max-w-xs min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === 'purchases'
                  ? isFr
                    ? 'Pièce, fournisseur, facture...'
                    : 'بحث بالقطعة، المورد، رقم الفاتورة...'
                  : isFr
                    ? 'Nom, téléphone, spécialité...'
                    : 'بحث باسم المورد، الهاتف، التخصص...'
              }
              className="w-full ps-9 pe-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
            />
          </div>

          {activeTab === 'suppliers' && (
            <>
              <select
                value={supplierBalanceFilter}
                onChange={(e) =>
                  setSupplierBalanceFilter(e.target.value as 'all' | 'due' | 'settled')
                }
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
              >
                <option value="all">{isFr ? 'Tous les comptes' : 'كل الموردين'}</option>
                <option value="due">{isFr ? 'Avec solde dû' : 'لهم ديون غير مدفوعة'}</option>
                <option value="settled">{isFr ? 'Soldés / Sans dû' : 'خالصون (بدون دين)'}</option>
              </select>
              <select
                value={supplierSort}
                onChange={(e) =>
                  setSupplierSort(e.target.value as 'due_desc' | 'total_desc' | 'recent' | 'name')
                }
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
              >
                <option value="due_desc">{isFr ? 'Tri : Plus dû' : 'ترتيب: الأكثر ديناً'}</option>
                <option value="total_desc">{isFr ? 'Tri : Plus d’achats' : 'ترتيب: الأكثر مشتريات'}</option>
                <option value="recent">{isFr ? 'Tri : Dernier achat' : 'ترتيب: الأحدث شراءً'}</option>
                <option value="name">{isFr ? 'Tri : Nom (A-Z)' : 'ترتيب: الاسم'}</option>
              </select>
            </>
          )}

          {activeTab === 'purchases' && (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as SupplierPaymentStatus | 'all' | 'due')}
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
              >
                <option value="all">{isFr ? 'Tous statuts' : 'كل الحالات'}</option>
                <option value="due">{isFr ? 'À payer (Impayé & Partiel)' : 'مستحقة (غير مدفوع وجزئي)'}</option>
                <option value="unpaid">{isFr ? 'Non payé' : 'غير مدفوع'}</option>
                <option value="partial">{isFr ? 'Partiel' : 'دفع جزئي'}</option>
                <option value="paid">{isFr ? 'Payé' : 'مدفوع'}</option>
              </select>
              {suppliers.length > 0 && (
                <select
                  value={supplierFilter}
                  onChange={(e) => setSupplierFilter(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl max-w-[180px]"
                >
                  <option value="all">{isFr ? 'Tous fournisseurs' : 'كل الموردين'}</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>
      </div>

      {/* Purchases Tab */}
      {activeTab === 'purchases' && (
        filteredPurchases.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-3">
            <Truck className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900">
                {purchases.length === 0
                  ? isFr
                    ? 'Aucun achat fournisseur enregistré'
                    : 'لا توجد مشتريات مسجّلة بعد'
                  : isFr
                    ? 'Aucun résultat pour ces filtres'
                    : 'لا توجد نتائج تطابق البحث'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {isFr
                  ? 'Ajoutez vos achats de compresseurs, condensateurs, gaz et pièces avec suivi des paiements partiels ou complets.'
                  : 'سجّل فواتير قطع الغيار والغاز وتابع المبالغ المدفوعة وغير المدفوعة أو الدفعات الجزئية لكل مورد.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openNewPurchase()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" />
              {isFr ? 'Enregistrer un premier achat' : 'تسجيل أول فاتورة شراء'}
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-3 px-4 text-start font-semibold">{isFr ? 'Pièce / Gaz' : 'القطعة / الغاز'}</th>
                    <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Fournisseur' : 'المورد'}</th>
                    <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Date' : 'التاريخ'}</th>
                    <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Total' : 'الإجمالي'}</th>
                    <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Payé / Reste' : 'المدفوع / الباقي'}</th>
                    <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Statut' : 'الحالة'}</th>
                    <th className="py-3 px-4 text-end font-semibold">{isFr ? 'Actions' : 'إجراءات'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPurchases.map((p) => {
                    const remaining = Math.max(0, Number((p.totalAmount - p.paidAmount).toFixed(2)));
                    const meta = PAYMENT_STATUS_META[p.paymentStatus];
                    const isOverdue = p.dueDate && p.paymentStatus !== 'paid' && p.dueDate < today;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-950">{p.partName}</div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                            {p.quantity} {isFr ? UNIT_LABEL[p.unit].fr : UNIT_LABEL[p.unit].ar}
                            {p.unitPrice > 0 ? ` × ${formatMoney(p.unitPrice, p.currency)}` : ''}
                            {p.invoiceRef ? ` · ${p.invoiceRef}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-700 font-medium whitespace-nowrap">
                          {(() => {
                            const matched = findSupplierForPurchase(p);
                            return matched ? (
                              <button
                                type="button"
                                onClick={() => setSelectedSupplierId(matched.id)}
                                className="text-slate-800 font-semibold hover:text-blue-700 hover:underline text-start"
                              >
                                {p.supplierName}
                              </button>
                            ) : (
                              <span>{p.supplierName}</span>
                            );
                          })()}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          <div>{p.date}</div>
                          {p.dueDate && p.paymentStatus !== 'paid' && (
                            <div className={`text-[10px] ${isOverdue ? 'text-rose-600 font-semibold' : 'text-slate-400'}`}>
                              {isFr ? 'Éch:' : 'الاستحقاق:'} {p.dueDate}
                            </div>
                          )}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono font-bold text-slate-950 tabular-nums whitespace-nowrap">
                          {formatMoney(p.totalAmount, p.currency)}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono tabular-nums whitespace-nowrap">
                          <div className="text-emerald-700 font-medium">
                            {formatMoney(p.paidAmount, p.currency)}
                          </div>
                          {remaining > 0 && (
                            <div className="text-[11px] text-rose-700 font-semibold">
                              {isFr ? 'Reste:' : 'باقي:'} {formatMoney(remaining, p.currency)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 font-semibold ${meta.textClass}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                            {isFr ? meta.fr : meta.ar}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {remaining > 0 && (
                              <button
                                type="button"
                                onClick={() => openPayModal(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                                {isFr ? 'Payer' : 'تسديد'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditPurchase(p)}
                              className="p-1.5 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg"
                              aria-label={isFr ? 'Modifier' : 'تعديل'}
                            >
                              <SquarePen className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete({ kind: 'purchase', item: p })}
                              className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                              aria-label={isFr ? 'Supprimer' : 'حذف'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredPurchases.map((p) => {
                const remaining = Math.max(0, Number((p.totalAmount - p.paidAmount).toFixed(2)));
                const meta = PAYMENT_STATUS_META[p.paymentStatus];
                return (
                  <div key={p.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-950 truncate">{p.partName}</div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1">
                          {(() => {
                            const matched = findSupplierForPurchase(p);
                            return matched ? (
                              <button
                                type="button"
                                onClick={() => setSelectedSupplierId(matched.id)}
                                className="font-semibold text-slate-700 hover:text-blue-700 hover:underline"
                              >
                                {p.supplierName}
                              </button>
                            ) : (
                              <span>{p.supplierName}</span>
                            );
                          })()}
                          <span>·</span>
                          <span className="font-mono">{p.date}</span>
                        </div>
                      </div>
                      <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap ${meta.textClass}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                        {isFr ? meta.fr : meta.ar}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-slate-500">
                        {p.quantity} {isFr ? UNIT_LABEL[p.unit].fr : UNIT_LABEL[p.unit].ar}
                        {p.invoiceRef ? ` · ${p.invoiceRef}` : ''}
                      </span>
                      <div dir="ltr" className="text-end">
                        <span className="font-bold text-slate-950">{formatMoney(p.totalAmount, p.currency)}</span>
                        {remaining > 0 && (
                          <span className="text-rose-700 font-semibold ms-2">
                            -{formatMoney(remaining, p.currency)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      {remaining > 0 && (
                        <button
                          type="button"
                          onClick={() => openPayModal(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          {isFr ? 'Payer' : 'تسديد'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditPurchase(p)}
                        className="p-1.5 text-slate-600 bg-slate-100 rounded-lg"
                      >
                        <SquarePen className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'purchase', item: p })}
                        className="p-1.5 text-rose-600 bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      )}

      {/* Suppliers Directory Tab */}
      {activeTab === 'suppliers' && (
        filteredSuppliers.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-3">
            <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">
              {suppliers.length === 0
                ? isFr
                  ? 'Aucun fournisseur enregistré'
                  : 'لا يوجد موردون مسجلون حالياً'
                : isFr
                  ? 'Aucun fournisseur trouvé'
                  : 'لم يتم العثور على مورد'}
            </p>
            <button
              type="button"
              onClick={openNewSupplier}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl"
            >
              <Plus className="w-3.5 h-3.5" />
              {isFr ? 'Ajouter un fournisseur' : 'إضافة أول مورد'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredSuppliers.map((s) => {
              const st = supplierStatsById.get(s.id) ?? {
                count: 0,
                total: 0,
                paid: 0,
                due: 0,
                unpaidCount: 0,
                overdueCount: 0,
                lastDate: '',
              };
              const paidPercent =
                st.total > 0 ? Math.min(100, Math.round((st.paid / st.total) * 100)) : 0;
              const mapsHref = buildMapsHref(s.mapUrl, s.address);
              const waHref = s.phone
                ? buildWhatsAppUrl(
                    s.phone,
                    st.due > 0
                      ? isFr
                        ? `Bonjour ${s.name}, solde restant : ${formatMoney(st.due, currency)}.`
                        : `السلام عليكم ${s.name}، الباقي غير مدفوع: ${formatMoney(st.due, currency)}.`
                      : isFr
                        ? `Bonjour ${s.name}, concernant notre commande de pièces détachées.`
                        : `السلام عليكم ${s.name}، بخصوص طلبية قطع الغيار.`,
                  )
                : '';
              const linkedStock = inventorySyncSummary.stockBySupplierName.get(
                s.name.trim().toLowerCase(),
              );
              return (
                <div
                  key={s.id}
                  onClick={() => setSelectedSupplierId(s.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedSupplierId(s.id);
                    }
                  }}
                  className="group bg-white border border-slate-200/80 hover:border-slate-400 hover:shadow-xs rounded-2xl p-4 flex flex-col justify-between gap-3.5 transition-all cursor-pointer"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-sm font-bold text-slate-950 group-hover:text-blue-800 truncate transition-colors">
                            {s.name}
                          </h3>
                          <OpenChevron className="w-4 h-4 text-slate-300 group-hover:text-slate-700 shrink-0 transition-transform" />
                        </div>
                        {s.specialty && (
                          <p className="text-xs text-slate-500 truncate mt-0.5">{s.specialty}</p>
                        )}
                      </div>
                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openEditSupplier(s)}
                          className="p-1.5 text-slate-500 hover:text-slate-950 hover:bg-slate-100 rounded-lg"
                          aria-label={isFr ? 'Modifier' : 'تعديل'}
                        >
                          <SquarePen className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete({ kind: 'supplier', item: s })}
                          className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                          aria-label={isFr ? 'Supprimer' : 'حذف'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      {s.phone && (
                        <span dir="ltr" className="font-mono rtl:text-right">
                          {s.phone}
                        </span>
                      )}
                      {st.lastDate && (
                        <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {isFr ? 'Dernier :' : 'آخر شراء:'} {st.lastDate}
                        </span>
                      )}
                    </div>
                    {s.address && <div className="text-xs text-slate-500 truncate">{s.address}</div>}

                    <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-slate-100 text-xs">
                      <div>
                        <div className="text-[11px] text-slate-400">
                          {isFr ? `Achats (${st.count})` : `المشتريات (${st.count})`}
                        </div>
                        <div dir="ltr" className="font-mono font-semibold text-slate-900 tabular-nums rtl:text-right">
                          {formatMoney(st.total, currency)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1">
                          {st.overdueCount > 0 && (
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-600 shrink-0" />
                          )}
                          {isFr ? 'Reste dû' : 'الباقي غير مدفوع'}
                        </div>
                        <div
                          dir="ltr"
                          className={`font-mono font-bold tabular-nums rtl:text-right ${
                            st.due > 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatMoney(st.due, currency)}
                        </div>
                      </div>
                    </div>

                    {st.total > 0 && (
                      <div className="space-y-1">
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full transition-all"
                            style={{ width: `${paidPercent}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono tabular-nums">
                          <span>
                            {st.unpaidCount > 0
                              ? isFr
                                ? `${st.unpaidCount} non soldée(s)`
                                : `${st.unpaidCount} غير مسددة`
                              : isFr
                                ? 'Tout soldé'
                                : 'الكل مسدد'}
                          </span>
                          <span>{paidPercent}%</span>
                        </div>
                      </div>
                    )}

                    {linkedStock && linkedStock.count > 0 && (
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Package className="w-3.5 h-3.5 text-slate-400" />
                          {isFr
                            ? `Stock lié : ${linkedStock.count} article(s)`
                            : `أصناف في المخزون: ${linkedStock.count}`}
                        </span>
                        <span dir="ltr" className="font-mono text-slate-700 tabular-nums">
                          {formatMoney(linkedStock.totalCost, currency)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div
                    className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedSupplierId(s.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                    >
                      {isFr ? 'Voir achats' : 'معاينة المشتريات'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openNewPurchase(s)}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                      title={isFr ? 'Nouvel achat' : 'تسجيل شراء'}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {isFr ? 'Achat' : 'شراء'}
                    </button>
                    {buildTelHref(s.phone) && (
                      <a
                        href={buildTelHref(s.phone)}
                        className="p-1.5 text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                        title={isFr ? 'Appeler' : 'اتصال'}
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-emerald-700 bg-emerald-50 rounded-lg hover:bg-emerald-100"
                        title="WhatsApp"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {mapsHref && (
                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
                        title="Google Maps"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}
      </>
      )}

      {/* Supplier Create / Edit Modal */}
      {supplierDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 overflow-y-auto">
          <form
            onSubmit={handleSaveSupplierSubmit}
            noValidate
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-950">
                {editingSupplierId
                  ? isFr
                    ? 'Modifier le fournisseur'
                    : 'تعديل بيانات المورد'
                  : isFr
                    ? 'Nouveau fournisseur'
                    : 'إضافة مورد جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setSupplierDraft(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              {supplierError && (
                <div className="px-3.5 py-2.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
                  {supplierError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span
                    className={`block font-medium mb-1 ${
                      supplierNameError ? 'text-rose-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr ? 'Nom du fournisseur *' : 'اسم المورد *'}
                  </span>
                  <input
                    id="sup-field-name"
                    type="text"
                    required
                    value={supplierDraft.name}
                    onChange={(e) => {
                      if (supplierNameError) setSupplierNameError('');
                      setSupplierDraft({ ...supplierDraft, name: e.target.value });
                    }}
                    placeholder={isFr ? 'Ex: Froid Pièces Alger' : 'مثال: مؤسسة قطع التبريد'}
                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none ${
                      supplierNameError
                        ? 'border-rose-500 bg-rose-50/40 ring-2 ring-rose-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Téléphone' : 'الهاتف'}
                  </span>
                  <input
                    type="tel"
                    dir="ltr"
                    value={supplierDraft.phone}
                    onChange={(e) => setSupplierDraft({ ...supplierDraft, phone: e.target.value })}
                    placeholder="0550 00 00 00"
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </label>
              </div>
              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr ? 'Spécialité (Gaz, compresseurs, cartes...)' : 'التخصص (غاز، ضواغط، كروت إلكترونية...)'}
                </span>
                <input
                  type="text"
                  value={supplierDraft.specialty}
                  onChange={(e) => setSupplierDraft({ ...supplierDraft, specialty: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>
              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr ? 'Adresse' : 'العنوان'}
                </span>
                <input
                  type="text"
                  value={supplierDraft.address}
                  onChange={(e) => setSupplierDraft({ ...supplierDraft, address: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>
              <MapLocationPicker
                mapUrl={supplierDraft.mapUrl}
                address={supplierDraft.address}
                onChangeMapUrl={(nextUrl) => setSupplierDraft({ ...supplierDraft, mapUrl: nextUrl })}
                uiLang={uiLang}
              />
              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr ? 'Notes' : 'ملاحظات'}
                </span>
                <textarea
                  rows={2}
                  value={supplierDraft.notes}
                  onChange={(e) => setSupplierDraft({ ...supplierDraft, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSupplierDraft(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={savingSupplier}
                className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {savingSupplier ? '...' : isFr ? 'Enregistrer' : 'حفظ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Purchase Create / Edit Modal */}
      {purchaseDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 overflow-y-auto">
          <form
            onSubmit={handleSavePurchaseSubmit}
            noValidate
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl overflow-hidden shadow-xl my-auto"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-950">
                {editingPurchaseId
                  ? isFr
                    ? 'Modifier l’achat fournisseur'
                    : 'تعديل فاتورة الشراء'
                  : isFr
                    ? 'Nouvel achat de pièces / gaz'
                    : 'تسجيل شراء قطع غيار / غاز'}
              </h2>
              <button
                type="button"
                onClick={() => setPurchaseDraft(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs max-h-[75vh] overflow-y-auto">
              {purchaseError && (
                <div className="px-3.5 py-2.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
                  {purchaseError}
                </div>
              )}

              {/* Supplier selection or inline creation */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span
                    className={`font-medium ${
                      purchaseFieldErrors.supplier ? 'text-rose-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr ? 'Fournisseur *' : 'المورد *'}
                  </span>
                  {suppliers.length > 0 && !editingPurchaseId && (
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingInlineSupplier((v) => !v);
                        setPurchaseFieldErrors((prev) => ({ ...prev, supplier: undefined }));
                      }}
                      className="text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      {creatingInlineSupplier
                        ? isFr
                          ? 'Choisir un existant'
                          : 'اختيار من القائمة'
                        : isFr
                          ? '+ Nouveau fournisseur'
                          : '+ مورد جديد'}
                    </button>
                  )}
                </div>

                {creatingInlineSupplier ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      id="pur-field-supplier"
                      type="text"
                      value={quickNewSupplierName}
                      onChange={(e) => {
                        setPurchaseFieldErrors((prev) => ({ ...prev, supplier: undefined }));
                        setQuickNewSupplierName(e.target.value);
                      }}
                      placeholder={isFr ? 'Nom du nouveau fournisseur *' : 'اسم المورد الجديد *'}
                      className={`px-3 py-2 border rounded-lg focus:outline-none ${
                        purchaseFieldErrors.supplier
                          ? 'border-rose-500 bg-rose-50/40 ring-2 ring-rose-100'
                          : 'border-slate-200 focus:border-slate-900'
                      }`}
                    />
                    <input
                      type="tel"
                      dir="ltr"
                      value={quickNewSupplierPhone}
                      onChange={(e) => setQuickNewSupplierPhone(e.target.value)}
                      placeholder={isFr ? 'Téléphone (optionnel)' : 'الهاتف (اختياري)'}
                      className="px-3 py-2 font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                ) : (
                  <select
                    id="pur-field-supplier"
                    value={purchaseDraft.supplierId}
                    onChange={(e) => {
                      const picked = suppliers.find((s) => s.id === e.target.value);
                      setPurchaseFieldErrors((prev) => ({ ...prev, supplier: undefined }));
                      setPurchaseDraft({
                        ...purchaseDraft,
                        supplierId: e.target.value,
                        supplierName: picked?.name ?? '',
                      });
                    }}
                    className={`w-full px-3 py-2 bg-white border rounded-lg focus:outline-none ${
                      purchaseFieldErrors.supplier
                        ? 'border-rose-500 bg-rose-50/40 ring-2 ring-rose-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  >
                    <option value="">{isFr ? '— Sélectionner —' : '— اختر مورداً —'}</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block sm:col-span-2">
                  <span
                    className={`block font-medium mb-1 ${
                      purchaseFieldErrors.partName ? 'text-rose-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr ? 'Pièce / Article acheté *' : 'اسم القطعة / الغاز *'}
                  </span>
                  <input
                    id="pur-field-part"
                    type="text"
                    value={purchaseDraft.partName}
                    onChange={(e) => {
                      setPurchaseFieldErrors((prev) => ({ ...prev, partName: undefined }));
                      setPurchaseDraft({ ...purchaseDraft, partName: e.target.value });
                    }}
                    placeholder={isFr ? 'Ex: Compresseur 1.5HP, Gaz R410A...' : 'مثال: ضاغط 1.5 حصان، غاز R410A...'}
                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none ${
                      purchaseFieldErrors.partName
                        ? 'border-rose-500 bg-rose-50/40 ring-2 ring-rose-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Date d’achat' : 'تاريخ الشراء'}
                  </span>
                  <input
                    type="date"
                    dir="ltr"
                    value={purchaseDraft.date}
                    onChange={(e) => setPurchaseDraft({ ...purchaseDraft, date: e.target.value })}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Quantité' : 'الكمية'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={purchaseDraft.quantity === 0 ? '' : purchaseDraft.quantity}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => {
                      const qty = Math.max(0, Number(e.target.value) || 0);
                      const nextTotal =
                        purchaseDraft.unitPrice > 0
                          ? Number((qty * purchaseDraft.unitPrice).toFixed(2))
                          : purchaseDraft.totalAmount;
                      setPurchaseDraft({
                        ...purchaseDraft,
                        quantity: qty,
                        totalAmount: nextTotal,
                        paidAmount: Math.min(purchaseDraft.paidAmount, nextTotal),
                      });
                    }}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Unité' : 'الوحدة'}
                  </span>
                  <select
                    value={purchaseDraft.unit}
                    onChange={(e) =>
                      setPurchaseDraft({ ...purchaseDraft, unit: e.target.value as InventoryUnit })
                    }
                    className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
                  >
                    {ALLOWED_INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {isFr ? UNIT_LABEL[u].fr : UNIT_LABEL[u].ar}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Prix unitaire' : 'سعر الوحدة'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    placeholder="0"
                    value={purchaseDraft.unitPrice === 0 ? '' : purchaseDraft.unitPrice}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => {
                      const up = Math.max(0, Number(e.target.value) || 0);
                      const nextTotal = Number(((purchaseDraft.quantity || 1) * up).toFixed(2));
                      setPurchaseFieldErrors((prev) => ({ ...prev, totalAmount: undefined }));
                      setPurchaseDraft({
                        ...purchaseDraft,
                        unitPrice: up,
                        totalAmount: nextTotal,
                        paidAmount: Math.min(purchaseDraft.paidAmount, nextTotal),
                      });
                    }}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span
                    className={`block font-medium mb-1 ${
                      purchaseFieldErrors.totalAmount ? 'text-rose-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr
                      ? `Total (${formatCurrencyCode(purchaseDraft.currency)}) *`
                      : `الإجمالي (${formatCurrencyCode(purchaseDraft.currency)}) *`}
                  </span>
                  <input
                    id="pur-field-total"
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    placeholder="0"
                    value={purchaseDraft.totalAmount === 0 ? '' : purchaseDraft.totalAmount}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => {
                      const tot = Math.max(0, Number(e.target.value) || 0);
                      const derivedUnit =
                        purchaseDraft.quantity > 0 && tot > 0
                          ? Number((tot / purchaseDraft.quantity).toFixed(2))
                          : purchaseDraft.unitPrice;
                      setPurchaseFieldErrors((prev) => ({ ...prev, totalAmount: undefined }));
                      setPurchaseDraft({
                        ...purchaseDraft,
                        totalAmount: tot,
                        unitPrice: derivedUnit,
                        paidAmount: Math.min(purchaseDraft.paidAmount, tot),
                      });
                    }}
                    className={`w-full px-2.5 py-2 font-mono font-bold border rounded-lg focus:outline-none ${
                      purchaseFieldErrors.totalAmount
                        ? 'border-rose-500 bg-rose-50/40 ring-2 ring-rose-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                </label>
              </div>

              {/* Payment Status Controls */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    {isFr ? 'État du paiement' : 'حالة الدفع للمورد'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPurchaseDraft({ ...purchaseDraft, paidAmount: 0 })}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border ${
                        purchaseStatusPreview === 'unpaid'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {isFr ? 'Non payé' : 'غير مدفوع'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPurchaseDraft({
                          ...purchaseDraft,
                          paidAmount: purchaseDraft.totalAmount,
                        })
                      }
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border ${
                        purchaseStatusPreview === 'paid'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {isFr ? 'Payé' : 'مدفوع بالكامل'}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-end">
                  <label className="block">
                    <span className="block font-medium text-slate-600 mb-1">
                      {isFr ? 'Montant payé' : 'المبلغ المدفوع'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={purchaseDraft.totalAmount || undefined}
                      step="any"
                      dir="ltr"
                      placeholder="0"
                      value={purchaseDraft.paidAmount === 0 ? '' : purchaseDraft.paidAmount}
                      onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) => {
                        const raw = Math.max(0, Number(e.target.value) || 0);
                        const clamped = Math.min(purchaseDraft.totalAmount, raw);
                        setPurchaseDraft({ ...purchaseDraft, paidAmount: clamped });
                      }}
                      className="w-full px-2.5 py-2 font-mono bg-white border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="block font-medium text-slate-600 mb-1">
                      {isFr ? 'Échéance (si dû)' : 'تاريخ الاستحقاق'}
                    </span>
                    <input
                      type="date"
                      dir="ltr"
                      value={purchaseDraft.dueDate}
                      onChange={(e) => setPurchaseDraft({ ...purchaseDraft, dueDate: e.target.value })}
                      className="w-full px-2.5 py-2 font-mono bg-white border border-slate-200 rounded-lg"
                    />
                  </label>
                  <div className="col-span-2 sm:col-span-1 text-end">
                    <div className="text-[11px] text-slate-500">
                      {isFr ? 'Reste à payer' : 'الباقي غير مدفوع'}
                    </div>
                    <div
                      dir="ltr"
                      className={`font-mono text-sm font-bold tabular-nums ${
                        purchaseRemainingPreview > 0 ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatMoney(purchaseRemainingPreview, purchaseDraft.currency)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'N° Facture / Bon' : 'رقم الفاتورة / الوصل'}
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    value={purchaseDraft.invoiceRef}
                    onChange={(e) => setPurchaseDraft({ ...purchaseDraft, invoiceRef: e.target.value })}
                    placeholder="FAC-012"
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Devise' : 'العملة'}
                  </span>
                  <select
                    value={purchaseDraft.currency}
                    onChange={(e) =>
                      setPurchaseDraft({ ...purchaseDraft, currency: e.target.value as CurrencyCode })
                    }
                    className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg font-mono"
                  >
                    {ALLOWED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c === 'DZD' ? 'DA (DZD)' : c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Note' : 'ملاحظة'}
                  </span>
                  <input
                    type="text"
                    value={purchaseDraft.notes}
                    onChange={(e) => setPurchaseDraft({ ...purchaseDraft, notes: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              {/* Optional Sync Checkboxes (create only) */}
              {!editingPurchaseId && (
                <div className="space-y-2 pt-1">
                  {onRecordExpense && purchaseDraft.paidAmount > 0 && (
                    <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={syncExpenseOnSave}
                        onChange={(e) => setSyncExpenseOnSave(e.target.checked)}
                        className="mt-0.5 rounded border-slate-400 text-slate-900"
                      />
                      <span className="text-slate-700">
                        {isFr
                          ? `Déduire aussi (${formatMoney(purchaseDraft.paidAmount, purchaseDraft.currency)}) de la Caisse (optionnel)`
                          : `خصم المبلغ (${formatMoney(purchaseDraft.paidAmount, purchaseDraft.currency)}) أيضًا من الصندوق (اختياري)`}
                      </span>
                    </label>
                  )}
                  {onSyncStockFromPurchase && purchaseDraft.quantity > 0 && (
                    <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={syncStockOnSave}
                        onChange={(e) => setSyncStockOnSave(e.target.checked)}
                        className="mt-0.5 rounded border-blue-400 text-slate-900"
                      />
                      <span className="text-blue-950 font-medium">
                        {isFr
                          ? `Ajouter aussi (+${purchaseDraft.quantity}) dans le Stock`
                          : `إضافة الكمية (+${purchaseDraft.quantity}) تلقائياً إلى المخزون`}
                        {(() => {
                          const unitPreview =
                            purchaseDraft.unitPrice > 0
                              ? purchaseDraft.unitPrice
                              : purchaseDraft.totalAmount > 0 && purchaseDraft.quantity > 0
                                ? Number((purchaseDraft.totalAmount / purchaseDraft.quantity).toFixed(2))
                                : 0;
                          if (unitPreview <= 0) return null;
                          return (
                            <span dir="ltr" className="ms-1 font-mono text-[11px] text-blue-800">
                              ({formatMoney(unitPreview, purchaseDraft.currency)} / u)
                            </span>
                          );
                        })()}
                      </span>
                    </label>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPurchaseDraft(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={savingPurchase}
                className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {savingPurchase ? '...' : isFr ? 'Enregistrer' : 'حفظ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Payment Settlement Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5">
          <form
            onSubmit={handleConfirmPay}
            noValidate
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-950">
                  {isFr ? 'Régler un achat fournisseur' : 'تسديد دفعة للمورد'}
                </h2>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {payTarget.supplierName} · {payTarget.partName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              {payError && (
                <div className="px-3.5 py-2.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
                  {payError}
                </div>
              )}
              <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-center font-mono tabular-nums">
                <div>
                  <div className="text-[10px] text-slate-500 font-sans">{isFr ? 'Total' : 'الإجمالي'}</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {formatMoney(payTarget.totalAmount, payTarget.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-sans">{isFr ? 'Déjà payé' : 'مدفوع سابقاً'}</div>
                  <div className="font-semibold text-emerald-700 mt-0.5">
                    {formatMoney(payTarget.paidAmount, payTarget.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-sans">{isFr ? 'Reste dû' : 'المتبقي'}</div>
                  <div className="font-bold text-rose-700 mt-0.5">
                    {formatMoney(Math.max(0, payTarget.totalAmount - payTarget.paidAmount), payTarget.currency)}
                  </div>
                </div>
              </div>

              <label className="block">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium text-slate-600">
                    {isFr
                      ? `Montant versé (${formatCurrencyCode(payTarget.currency)})`
                      : `المبلغ المدفوع الآن (${formatCurrencyCode(payTarget.currency)})`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPayAmount(Math.max(0, Number((payTarget.totalAmount - payTarget.paidAmount).toFixed(2))))
                    }
                    className="text-[11px] font-semibold text-emerald-700 hover:underline"
                  >
                    {isFr ? 'Solder tout' : 'تسديد الكل'}
                  </button>
                </div>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, Number((payTarget.totalAmount - payTarget.paidAmount).toFixed(2)))}
                  step="any"
                  dir="ltr"
                  value={payAmount === 0 ? '' : payAmount}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => setPayAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 font-mono font-bold border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>

              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr ? 'Note (optionnel)' : 'ملاحظة (اختياري)'}
                </span>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder={isFr ? 'Ex: Espèces, virement...' : 'مثال: دفع نقداً، تحويل...'}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              {onRecordExpense && (
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={payRecordExpense}
                    onChange={(e) => setPayRecordExpense(e.target.checked)}
                    className="mt-0.5 rounded border-slate-400 text-slate-900"
                  />
                  <span className="text-slate-700">
                    {isFr
                      ? 'Déduire aussi ce règlement de la Caisse (optionnel)'
                      : 'خصم هذه الدفعة أيضًا من الصندوق (اختياري)'}
                  </span>
                </label>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={paying}
                className="px-5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
              >
                {paying ? '...' : isFr ? 'Valider le paiement' : 'تأكيد التسديد'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-950">
              {confirmDelete.kind === 'supplier'
                ? isFr
                  ? 'Supprimer ce fournisseur ?'
                  : 'حذف هذا المورد؟'
                : isFr
                  ? 'Supprimer cet achat ?'
                  : 'حذف هذه الفاتورة؟'}
            </h3>
            <p className="text-xs text-slate-600">
              {confirmDelete.kind === 'supplier'
                ? isFr
                  ? `Le fournisseur « ${confirmDelete.item.name} » sera retiré de l’annuaire. Les factures déjà enregistrées restent conservées.`
                  : `سيتم حذف المورد « ${confirmDelete.item.name} » من القائمة مع بقاء الفواتير المسجلة.`
                : isFr
                  ? `La ligne « ${confirmDelete.item.partName} » sera définitivement supprimée.`
                  : `سيتم حذف فاتورة « ${confirmDelete.item.partName} » نهائياً.`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800"
              >
                {isFr ? 'Supprimer' : 'حذف'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
