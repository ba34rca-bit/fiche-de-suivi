import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Minus,
  PackagePlus,
  Plus,
  Search,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { getFriendlyWriteErrorMessage } from '../lib/firebase';
import {
  ALLOWED_CURRENCIES,
  ALLOWED_INVENTORY_CATEGORIES,
  ALLOWED_INVENTORY_UNITS,
  buildExplicitCaisseNote,
  computeWeightedAverageCost,
  extractLinkedTicketNumber,
  extractStockSaleUnitPriceFromNote,
  formatCurrencyCode,
  formatMoney,
  getLocalIsoDate,
  isStockAllocationNote,
  sanitizeInventoryItemPayload,
} from '../lib/validation';
import type {
  CurrencyCode,
  ExpenseCategory,
  ExpenseEntryData,
  ExpenseEntryRecord,
  InventoryCategory,
  InventoryItemData,
  InventoryItemRecord,
  InventoryUnit,
  ServiceTicketRecord,
  SupplierPurchaseRecord,
  SupplierRecord,
  UiLang,
} from '../types';

export interface InventorySalePayload {
  item: InventoryItemRecord;
  qty: number;
  unitPrice: number;
  paidAmount: number;
  clientName: string;
  clientPhone: string;
  note: string;
}

export interface InventorySupplierSyncPayload {
  supplierName: string;
  partName: string;
  quantity: number;
  unit: InventoryUnit;
  unitPrice: number;
  currency: CurrencyCode;
  date?: string;
  paymentStatus: 'paid' | 'unpaid';
  note?: string;
  specialty?: string;
}

interface InventoryViewProps {
  items: InventoryItemRecord[];
  ownerId: string;
  currency: CurrencyCode;
  uiLang: UiLang;
  existingClients?: { name: string; phone: string; address: string }[];
  suppliers?: SupplierRecord[];
  supplierPurchases?: SupplierPurchaseRecord[];
  expenses?: ExpenseEntryRecord[];
  tickets?: ServiceTicketRecord[];
  onSaveItem: (data: InventoryItemData, existingId?: string) => Promise<void>;
  onDeleteItem: (item: InventoryItemRecord) => Promise<void>;
  onAdjustQuantity: (item: InventoryItemRecord, delta: number) => Promise<void>;
  onRecordExpense?: (data: ExpenseEntryData) => Promise<void>;
  onSellItem?: (payload: InventorySalePayload) => Promise<void>;
  onSyncSupplierPurchase?: (payload: InventorySupplierSyncPayload) => Promise<void>;
  onEnsureSupplier?: (supplierName: string, specialty?: string) => Promise<{ id: string; name: string } | null>;
}

function mapInventoryCategoryToExpense(cat: InventoryCategory): ExpenseCategory {
  if (cat === 'gaz') return 'gaz';
  if (cat === 'pieces') return 'pieces';
  if (cat === 'outillage') return 'outillage';
  return 'autre';
}

const CAT_LABEL: Record<InventoryCategory, { fr: string; ar: string }> = {
  gaz: { fr: 'Gaz frigorigène', ar: 'غاز تبريد' },
  pieces: { fr: 'Pièces détachées', ar: 'قطع غيار' },
  consommable: { fr: 'Consommables', ar: 'مستهلكات' },
  outillage: { fr: 'Outillage', ar: 'أدوات ومعدات' },
  autre: { fr: 'Autre', ar: 'أخرى' },
};

const UNIT_LABEL: Record<InventoryUnit, { fr: string; ar: string }> = {
  pcs: { fr: 'pcs', ar: 'قطعة' },
  kg: { fr: 'kg', ar: 'كغ' },
  bouteille: { fr: 'bouteille', ar: 'قارورة' },
  m: { fr: 'm', ar: 'متر' },
  lot: { fr: 'lot', ar: 'حزمة' },
};

function createEmptyItem(ownerId: string, currency: CurrencyCode): InventoryItemData {
  return {
    ownerId,
    sku: '',
    name: '',
    category: 'gaz',
    unit: 'bouteille',
    quantity: 1,
    minThreshold: 2,
    unitCost: 0,
    salePrice: 0,
    currency,
    supplier: '',
    note: '',
  };
}

export function InventoryView({
  items,
  ownerId,
  currency,
  uiLang,
  existingClients = [],
  suppliers = [],
  supplierPurchases = [],
  expenses = [],
  tickets = [],
  onSaveItem,
  onDeleteItem,
  onAdjustQuantity,
  onRecordExpense,
  onSellItem,
  onSyncSupplierPurchase,
  onEnsureSupplier,
}: InventoryViewProps) {
  const isFr = uiLang === 'fr';
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<InventoryCategory | 'all'>('all');
  const [lowOnly, setLowOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [originalQty, setOriginalQty] = useState<number>(0);
  const [draft, setDraft] = useState<InventoryItemData | null>(null);
  const [syncExpenseOnSave, setSyncExpenseOnSave] = useState(false);
  const [syncSupplierOnSave, setSyncSupplierOnSave] = useState(true);
  const [supplierPaymentMode, setSupplierPaymentMode] = useState<'paid' | 'unpaid'>('paid');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<'name', string>>>({});

  // Quick restock modal state
  const [restockItem, setRestockItem] = useState<InventoryItemRecord | null>(null);
  const [restockQty, setRestockQty] = useState<number>(1);
  const [restockUnitCost, setRestockUnitCost] = useState<number>(0);
  const [restockSupplier, setRestockSupplier] = useState<string>('');
  const [restockSyncSupplier, setRestockSyncSupplier] = useState<boolean>(true);
  const [restockPaymentMode, setRestockPaymentMode] = useState<'paid' | 'unpaid'>('paid');
  const [restockRecordExpense, setRestockRecordExpense] = useState<boolean>(false);
  const [restocking, setRestocking] = useState(false);
  const [restockError, setRestockError] = useState('');
  const [restockFieldError, setRestockFieldError] = useState('');

  // Quick direct sale modal state (Stock -> Finances & Archive)
  const [sellItem, setSellItem] = useState<InventoryItemRecord | null>(null);
  const [sellQty, setSellQty] = useState<number>(1);
  const [sellUnitPrice, setSellUnitPrice] = useState<number>(0);
  const [sellPaidFull, setSellPaidFull] = useState<boolean>(true);
  const [sellPaidAmount, setSellPaidAmount] = useState<number>(0);
  const [sellClientName, setSellClientName] = useState<string>('');
  const [sellClientPhone, setSellClientPhone] = useState<string>('');
  const [sellNote, setSellNote] = useState<string>('');
  const [selling, setSelling] = useState(false);
  const [sellError, setSellError] = useState('');
  const [sellFieldError, setSellFieldError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      if (lowOnly && item.quantity > item.minThreshold) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.supplier.toLowerCase().includes(q)
      );
    });
  }, [items, search, catFilter, lowOnly]);

  const kpis = useMemo(() => {
    const lowCount = items.filter((it) => it.quantity <= it.minThreshold).length;
    const stockCostValue = items.reduce((sum, it) => sum + Math.max(0, it.quantity) * Math.max(0, it.unitCost), 0);
    const potentialSaleValue = items.reduce((sum, it) => sum + Math.max(0, it.quantity) * Math.max(0, it.salePrice), 0);

    // Map inventory items by normalized name for purchase/outflow matching
    const itemByNorm = new Map<string, InventoryItemRecord>();
    for (const it of items) {
      const k = it.name.trim().toLowerCase();
      if (k) itemByNorm.set(k, it);
    }

    // Map direct-sale tickets by ticketNumber so we use the exact sale price charged
    const directSaleByTicket = new Map<string, number>();
    for (const tk of tickets) {
      const issue = (tk.reportedIssue || '').trim().toLowerCase();
      if (
        issue.startsWith('vente directe stock') ||
        issue.startsWith('بيع مباشر من المخزون')
      ) {
        directSaleByTicket.set(tk.ticketNumber.toUpperCase(), Math.max(0, tk.estimatedCost || 0));
      }
    }

    // Sum total outflows (Sorties) from [STOCK] expense records + any unmatched direct-sale tickets
    const outflowCostByNorm = new Map<string, number>();
    const countedDirectTickets = new Set<string>();
    let totalOutflowSale = 0;
    const qtyRe = /\(([0-9]+(?:\.[0-9]+)?)\s*[^)]*\)\s*$/;

    for (const ex of expenses) {
      if (!isStockAllocationNote(ex.note || '')) continue;
      const rawLabel = (ex.label || '').trim();
      const labelLower = rawLabel.toLowerCase();
      const linkedRef = extractLinkedTicketNumber(ex.note || '').toUpperCase();

      // Match against known inventory item name (longest prefix match)
      let matchedItem: InventoryItemRecord | undefined;
      for (const [normName, it] of itemByNorm.entries()) {
        if (labelLower === normName || labelLower.startsWith(`${normName} (`)) {
          if (!matchedItem || normName.length > matchedItem.name.length) {
            matchedItem = it;
          }
        }
      }
      if (matchedItem) {
        const k = matchedItem.name.trim().toLowerCase();
        outflowCostByNorm.set(k, (outflowCostByNorm.get(k) ?? 0) + Math.max(0, ex.amount || 0));
      }

      if (linkedRef && directSaleByTicket.has(linkedRef)) {
        if (!countedDirectTickets.has(linkedRef)) {
          totalOutflowSale += directSaleByTicket.get(linkedRef) ?? 0;
          countedDirectTickets.add(linkedRef);
        }
      } else {
        const m = rawLabel.match(qtyRe);
        const qty = m?.[1] ? Number(m[1]) : 0;
        const recordedExitUnitPrice = extractStockSaleUnitPriceFromNote(ex.note || '');
        if (recordedExitUnitPrice !== null && qty > 0) {
          totalOutflowSale += qty * recordedExitUnitPrice;
        } else if (matchedItem) {
          const billUnit =
            matchedItem.salePrice > 0
              ? matchedItem.salePrice
              : matchedItem.unitCost > 0
                ? matchedItem.unitCost
                : 0;
          if (qty > 0 && billUnit > 0) {
            totalOutflowSale += qty * billUnit;
          } else {
            totalOutflowSale += Math.max(0, ex.amount || 0);
          }
        } else {
          totalOutflowSale += Math.max(0, ex.amount || 0);
        }
      }
    }

    // Add any direct-sale ticket that didn't have a [STOCK] expense record (e.g., older entries)
    for (const [ticketNum, amount] of directSaleByTicket.entries()) {
      if (!countedDirectTickets.has(ticketNum)) {
        totalOutflowSale += amount;
      }
    }

    // Sum total inflows (Entrées / Valeur d'achat) from supplierPurchases + unlinked stock items
    const purchaseTotalByNorm = new Map<string, number>();
    let totalInflowCost = 0;
    for (const p of supplierPurchases) {
      const amt = Math.max(0, p.totalAmount || 0);
      totalInflowCost += amt;
      const k = (p.partName || '').trim().toLowerCase();
      if (k) {
        purchaseTotalByNorm.set(k, (purchaseTotalByNorm.get(k) ?? 0) + amt);
      }
    }
    for (const it of items) {
      const k = it.name.trim().toLowerCase();
      if ((purchaseTotalByNorm.get(k) ?? 0) > 0) continue;
      const remCost = Math.max(0, it.quantity) * Math.max(0, it.unitCost);
      const outCost = outflowCostByNorm.get(k) ?? 0;
      totalInflowCost += remCost + outCost;
    }

    return {
      totalRefs: items.length,
      lowCount,
      stockCostValue: Number(stockCostValue.toFixed(2)),
      potentialSaleValue: Number(potentialSaleValue.toFixed(2)),
      totalInflowCost: Number(totalInflowCost.toFixed(2)),
      totalOutflowSale: Number(totalOutflowSale.toFixed(2)),
    };
  }, [items, supplierPurchases, expenses, tickets]);

  const addedQtyPreview = draft
    ? editingId
      ? Math.max(0, Number((draft.quantity - originalQty).toFixed(2)))
      : Math.max(0, Number(draft.quantity || 0))
    : 0;
  const purchaseTotalPreview = draft
    ? Number((addedQtyPreview * (draft.unitCost || 0)).toFixed(2))
    : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setFormError('');
    setFieldErrors({});
    if (!draft.name.trim()) {
      const msg = isFr ? 'Veuillez saisir la désignation de l’article.' : 'يرجى إدخال اسم الصنف.';
      setFieldErrors({ name: msg });
      setFormError(msg);
      setTimeout(() => {
        const el = document.getElementById('inv-field-name');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        }
      }, 40);
      return;
    }
    setSaving(true);
    try {
      const clean = sanitizeInventoryItemPayload({ ...draft, ownerId });
      await onSaveItem(clean, editingId ?? undefined);
      const supplierTrimmed = clean.supplier.trim();
      const willRecordSupplierPurchase =
        Boolean(supplierTrimmed) &&
        syncSupplierOnSave &&
        Boolean(onSyncSupplierPurchase) &&
        addedQtyPreview > 0 &&
        clean.unitCost > 0;

      if (willRecordSupplierPurchase && onSyncSupplierPurchase) {
        await onSyncSupplierPurchase({
          supplierName: supplierTrimmed,
          partName: clean.name,
          quantity: addedQtyPreview,
          unit: clean.unit,
          unitPrice: clean.unitCost,
          currency: clean.currency,
          date: getLocalIsoDate(),
          paymentStatus: supplierPaymentMode,
          note: clean.sku ? `SKU: ${clean.sku}` : clean.note,
          specialty: isFr ? CAT_LABEL[clean.category].fr : CAT_LABEL[clean.category].ar,
        });
      } else if (supplierTrimmed && onEnsureSupplier) {
        await onEnsureSupplier(
          supplierTrimmed,
          isFr ? CAT_LABEL[clean.category].fr : CAT_LABEL[clean.category].ar,
        );
      }

      const shouldRecordCashExpense =
        syncExpenseOnSave &&
        Boolean(onRecordExpense) &&
        addedQtyPreview > 0 &&
        clean.unitCost > 0 &&
        (!willRecordSupplierPurchase || supplierPaymentMode === 'paid');

      if (shouldRecordCashExpense && onRecordExpense) {
        const expAmount = Number((addedQtyPreview * clean.unitCost).toFixed(2));
        if (expAmount > 0) {
          await onRecordExpense({
            ownerId,
            date: getLocalIsoDate(),
            category: mapInventoryCategoryToExpense(clean.category),
            label: `${isFr ? 'Achat stock' : 'شراء مخزون'}: ${clean.name} (${addedQtyPreview} ${clean.unit})`.slice(0, 100),
            amount: expAmount,
            currency: clean.currency,
            note: buildExplicitCaisseNote(
              clean.supplier || (clean.sku ? `SKU: ${clean.sku}` : ''),
            ),
          });
        }
      }
      setDraft(null);
      setEditingId(null);
      setOriginalQty(0);
    } catch (err) {
      setFormError(getFriendlyWriteErrorMessage(err, uiLang));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockItem) return;
    setRestockError('');
    setRestockFieldError('');
    if (restockQty <= 0) {
      const msg = isFr
        ? 'La quantité ajoutée doit être supérieure à 0.'
        : 'يجب أن تكون الكمية أكبر من 0.';
      setRestockFieldError(msg);
      setRestockError(msg);
      setTimeout(() => document.getElementById('inv-field-restockQty')?.focus(), 40);
      return;
    }
    setRestocking(true);
    try {
      const resolvedSupplier = restockSupplier.trim() || restockItem.supplier.trim();
      const supplierChanged = resolvedSupplier !== restockItem.supplier.trim();
      const nextUnitCost =
        restockUnitCost > 0
          ? computeWeightedAverageCost(
              restockItem.quantity,
              restockItem.unitCost,
              restockQty,
              restockUnitCost,
            )
          : restockItem.unitCost;
      if (nextUnitCost !== restockItem.unitCost || supplierChanged) {
        const { id, createdAt: _c, updatedAt: _u, ...rest } = restockItem;
        await onSaveItem(
          sanitizeInventoryItemPayload({
            ...rest,
            ownerId,
            supplier: resolvedSupplier,
            quantity: Number((restockItem.quantity + restockQty).toFixed(2)),
            unitCost: nextUnitCost,
          }),
          id,
        );
      } else {
        await onAdjustQuantity(restockItem, restockQty);
      }

      const willRecordSupplierPurchase =
        Boolean(resolvedSupplier) &&
        restockSyncSupplier &&
        Boolean(onSyncSupplierPurchase) &&
        restockUnitCost > 0;

      if (willRecordSupplierPurchase && onSyncSupplierPurchase) {
        await onSyncSupplierPurchase({
          supplierName: resolvedSupplier,
          partName: restockItem.name,
          quantity: restockQty,
          unit: restockItem.unit,
          unitPrice: restockUnitCost,
          currency: restockItem.currency,
          date: getLocalIsoDate(),
          paymentStatus: restockPaymentMode,
          note: restockItem.sku ? `SKU: ${restockItem.sku}` : '',
          specialty: isFr ? CAT_LABEL[restockItem.category].fr : CAT_LABEL[restockItem.category].ar,
        });
      } else if (resolvedSupplier && onEnsureSupplier) {
        await onEnsureSupplier(
          resolvedSupplier,
          isFr ? CAT_LABEL[restockItem.category].fr : CAT_LABEL[restockItem.category].ar,
        );
      }

      const shouldRecordExpense =
        restockRecordExpense &&
        Boolean(onRecordExpense) &&
        restockUnitCost > 0 &&
        (!willRecordSupplierPurchase || restockPaymentMode === 'paid');

      if (shouldRecordExpense && onRecordExpense) {
        const total = Number((restockQty * restockUnitCost).toFixed(2));
        if (total > 0) {
          await onRecordExpense({
            ownerId,
            date: getLocalIsoDate(),
            category: mapInventoryCategoryToExpense(restockItem.category),
            label: `${isFr ? 'Réappro stock' : 'تزويد المخزون'}: ${restockItem.name} (+${restockQty} ${restockItem.unit})`.slice(0, 100),
            amount: total,
            currency: restockItem.currency,
            note: buildExplicitCaisseNote(
              resolvedSupplier || (restockItem.sku ? `SKU: ${restockItem.sku}` : ''),
            ),
          });
        }
      }
      setRestockItem(null);
    } catch (err) {
      setRestockError(getFriendlyWriteErrorMessage(err, uiLang));
    } finally {
      setRestocking(false);
    }
  };

  const handleConfirmSell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellItem || !onSellItem) return;
    setSellError('');
    setSellFieldError('');
    if (sellQty <= 0) {
      const msg = isFr
        ? 'La quantité vendue doit être supérieure à 0.'
        : 'يجب أن تكون الكمية المباعة أكبر من 0.';
      setSellFieldError(msg);
      setSellError(msg);
      setTimeout(() => document.getElementById('inv-field-sellQty')?.focus(), 40);
      return;
    }
    setSelling(true);
    try {
      const total = Number((sellQty * Math.max(0, sellUnitPrice)).toFixed(2));
      const paid = sellPaidFull
        ? total
        : Math.max(0, Math.min(total, Number(sellPaidAmount) || 0));
      await onSellItem({
        item: sellItem,
        qty: sellQty,
        unitPrice: Math.max(0, sellUnitPrice),
        paidAmount: paid,
        clientName: sellClientName.trim() || (isFr ? 'Client comptoir' : 'زبون المحل'),
        clientPhone: sellClientPhone.trim() || '0000000000',
        note: sellNote.trim(),
      });
      setSellItem(null);
    } catch (err) {
      setSellError(getFriendlyWriteErrorMessage(err, uiLang));
    } finally {
      setSelling(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-950">
            {isFr ? 'Stock Gaz & Pièces' : 'مخزون الغاز وقطع الغيار'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isFr
              ? 'Suivez vos bouteilles de gaz, compresseurs, condensateurs et alertes de rupture.'
              : 'تتبّع قارورات الغاز والضواغط والمكثفات مع تنبيه تلقائي عند قرب نفاد الكمية.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError('');
            setFieldErrors({});
            setEditingId(null);
            setOriginalQty(0);
            setSyncExpenseOnSave(false);
            setSyncSupplierOnSave(true);
            setSupplierPaymentMode('paid');
            setDraft(createEmptyItem(ownerId, currency));
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {isFr ? 'Ajouter un article' : 'إضافة صنف للمخزون'}
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Références' : 'عدد الأصناف'}</div>
          <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-1">
            {kpis.totalRefs}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500 flex items-center gap-1">
            {kpis.lowCount > 0 && <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
            {isFr ? 'Stock faible' : 'تنبيه نفاد'}
          </div>
          <div className={`font-mono text-2xl font-bold tabular-nums mt-1 ${kpis.lowCount > 0 ? 'text-amber-600' : 'text-slate-950'}`}>
            {kpis.lowCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">
            {isFr ? 'Valeur d’achat (Entrées)' : 'قيمة الشراء (الداخل)'}
          </div>
          <div dir="ltr" className="font-mono text-xl font-bold text-slate-950 tabular-nums mt-1 rtl:text-right">
            {formatMoney(kpis.totalInflowCost, currency)}
          </div>
          <div dir="ltr" className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5 rtl:text-right">
            {isFr ? 'En stock :' : 'المتبقي حالياً:'} {formatMoney(kpis.stockCostValue, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">
            {isFr ? 'Valeur vente (Sorties)' : 'قيمة البيع (الخارج)'}
          </div>
          <div dir="ltr" className="font-mono text-xl font-bold text-emerald-700 tabular-nums mt-1 rtl:text-right">
            {formatMoney(kpis.totalOutflowSale, currency)}
          </div>
          <div dir="ltr" className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5 rtl:text-right">
            {isFr ? 'En stock :' : 'المتبقي حالياً:'} {formatMoney(kpis.potentialSaleValue, currency)}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isFr ? 'Rechercher R410A, condensateur, SKU...' : 'بحث عن غاز، قطعة غيار، مورد...'}
            className="w-full ps-9 pe-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as InventoryCategory | 'all')}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
        >
          <option value="all">{isFr ? 'Toutes catégories' : 'كل الفئات'}</option>
          {ALLOWED_INVENTORY_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {isFr ? CAT_LABEL[c].fr : CAT_LABEL[c].ar}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setLowOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors ${
            lowOnly
              ? 'bg-amber-600 text-white border-amber-600'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          {isFr ? 'Rupture / Bas' : 'قارب النفاد'}
        </button>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-500">
            {isFr ? 'Aucun article dans le stock.' : 'لا توجد أصناف مسجّلة في المخزون.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setFieldErrors({});
              setEditingId(null);
              setOriginalQty(0);
              setSyncExpenseOnSave(false);
              setDraft(createEmptyItem(ownerId, currency));
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl"
          >
            <Plus className="w-3.5 h-3.5" />
            {isFr ? 'Ajouter un premier article' : 'إضافة أول صنف'}
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {filtered.map((item) => {
              const isLow = item.quantity <= item.minThreshold;
              return (
                <div key={item.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-950 flex items-center gap-1.5">
                        <span className="truncate">{item.name}</span>
                        {isLow && (
                          <AlertTriangle
                            className="w-3.5 h-3.5 text-amber-600 shrink-0"
                            aria-label={isFr ? 'Stock faible' : 'مخزون منخفض'}
                          />
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                        <span>{isFr ? CAT_LABEL[item.category].fr : CAT_LABEL[item.category].ar}</span>
                        {item.supplier && <span>· {item.supplier}</span>}
                        {item.sku && (
                          <span dir="ltr" className="font-mono text-slate-400">
                            · {item.sku}
                          </span>
                        )}
                      </div>
                    </div>
                    <div dir="ltr" className="text-end font-mono tabular-nums shrink-0">
                      <div className="text-xs font-bold text-slate-950">
                        {formatMoney(item.salePrice, item.currency)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {isFr ? 'Achat:' : 'شراء:'} {formatMoney(item.unitCost, item.currency)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onAdjustQuantity(item, -1)}
                        className="w-8 h-8 flex items-center justify-center text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                        aria-label="Decrease"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span
                        dir="ltr"
                        className={`min-w-[60px] text-center font-mono text-xs font-bold tabular-nums ${
                          isLow ? 'text-amber-700' : 'text-slate-950'
                        }`}
                      >
                        {item.quantity} {isFr ? UNIT_LABEL[item.unit].fr : UNIT_LABEL[item.unit].ar}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAdjustQuantity(item, 1)}
                        className="w-8 h-8 flex items-center justify-center text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                        aria-label="Increase"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      {onSellItem && (
                        <button
                          type="button"
                          onClick={() => {
                            setSellError('');
                            setSellFieldError('');
                            setSellItem(item);
                            setSellQty(1);
                            setSellUnitPrice(item.salePrice || item.unitCost || 0);
                            setSellPaidFull(true);
                            setSellPaidAmount(item.salePrice || item.unitCost || 0);
                            setSellClientName('');
                            setSellClientPhone('');
                            setSellNote('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          {isFr ? 'Vendre' : 'بيع'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setRestockError('');
                          setRestockFieldError('');
                          setRestockItem(item);
                          setRestockQty(1);
                          setRestockUnitCost(item.unitCost || 0);
                          setRestockSupplier(item.supplier || '');
                          setRestockSyncSupplier(true);
                          setRestockPaymentMode('paid');
                          setRestockRecordExpense(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                        {isFr ? 'Achat' : 'شراء'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormError('');
                          setFieldErrors({});
                          const { id, createdAt: _c, updatedAt: _u, ...rest } = item;
                          setEditingId(id);
                          setOriginalQty(item.quantity);
                          setSyncExpenseOnSave(false);
                          setSyncSupplierOnSave(true);
                          setSupplierPaymentMode('paid');
                          setDraft(rest);
                        }}
                        aria-label={isFr ? 'Modifier' : 'تعديل'}
                        className="p-2 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg"
                      >
                        <SquarePen className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteItem(item)}
                        aria-label={isFr ? 'Supprimer' : 'حذف'}
                        className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-3 px-4 text-start font-semibold">{isFr ? 'Article' : 'الصنف'}</th>
                  <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Catégorie' : 'الفئة'}</th>
                  <th className="py-3 px-3 text-center font-semibold">{isFr ? 'Quantité' : 'الكمية'}</th>
                  <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Achat / Vente' : 'الشراء / البيع'}</th>
                  <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Fournisseur' : 'المورد'}</th>
                  <th className="py-3 px-4 text-end font-semibold">{isFr ? 'Actions' : 'إجراءات'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => {
                  const isLow = item.quantity <= item.minThreshold;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-950 flex items-center gap-1.5">
                          {item.name}
                          {isLow && (
                            <AlertTriangle
                              className="w-3.5 h-3.5 text-amber-600 shrink-0"
                              aria-label={isFr ? 'Stock faible' : 'مخزون منخفض'}
                            />
                          )}
                        </div>
                        {item.sku && (
                          <div dir="ltr" className="font-mono text-[10px] text-slate-400 rtl:text-right">
                            {item.sku}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {isFr ? CAT_LABEL[item.category].fr : CAT_LABEL[item.category].ar}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onAdjustQuantity(item, -1)}
                            className="p-1 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md"
                            aria-label="Decrease"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span
                            dir="ltr"
                            className={`min-w-[68px] text-center font-mono font-bold tabular-nums ${
                              isLow ? 'text-amber-700' : 'text-slate-950'
                            }`}
                          >
                            {item.quantity} {isFr ? UNIT_LABEL[item.unit].fr : UNIT_LABEL[item.unit].ar}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAdjustQuantity(item, 1)}
                            className="p-1 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md"
                            aria-label="Increase"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td dir="ltr" className="py-3 px-3 text-end font-mono whitespace-nowrap tabular-nums">
                        <div className="text-slate-900 font-semibold">
                          {formatMoney(item.salePrice, item.currency)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {isFr ? 'Achat:' : 'شراء:'} {formatMoney(item.unitCost, item.currency)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {item.supplier || '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {onSellItem && (
                            <button
                              type="button"
                              onClick={() => {
                                setSellError('');
                                setSellFieldError('');
                                setSellItem(item);
                                setSellQty(1);
                                setSellUnitPrice(item.salePrice || item.unitCost || 0);
                                setSellPaidFull(true);
                                setSellPaidAmount(item.salePrice || item.unitCost || 0);
                                setSellClientName('');
                                setSellClientPhone('');
                                setSellNote('');
                              }}
                              title={isFr ? 'Vendre pièce / gaz (- stock, + caisse)' : 'بيع قطعة / غاز (خصم من المخزون + تسجيل في الحسابات)'}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              {isFr ? 'Vendre' : 'بيع'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRestockError('');
                              setRestockFieldError('');
                              setRestockItem(item);
                              setRestockQty(1);
                              setRestockUnitCost(item.unitCost || 0);
                              setRestockSupplier(item.supplier || '');
                              setRestockSyncSupplier(true);
                              setRestockPaymentMode('paid');
                              setRestockRecordExpense(false);
                            }}
                            title={isFr ? 'Réapprovisionner (+ stock & fournisseur)' : 'شراء / تزويد الكمية (+ المخزون والمورد)'}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                            {isFr ? 'Achat' : 'شراء'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFormError('');
                              setFieldErrors({});
                              const { id, createdAt: _c, updatedAt: _u, ...rest } = item;
                              setEditingId(id);
                              setOriginalQty(item.quantity);
                              setSyncExpenseOnSave(false);
                              setSyncSupplierOnSave(true);
                              setSupplierPaymentMode('paid');
                              setDraft(rest);
                            }}
                            className="p-1.5 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg"
                          >
                            <SquarePen className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item)}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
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
        </div>
      )}

      {/* Modal */}
      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 overflow-y-auto">
          <form
            onSubmit={handleSave}
            noValidate
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-950">
                  {editingId
                    ? isFr ? 'Modifier l’article' : 'تعديل الصنف'
                    : isFr ? 'Nouvel article de stock' : 'إضافة صنف جديد'}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isFr
                    ? 'Les articles ajoutés sont directement importables dans vos Devis avec leur prix de vente.'
                    : 'الأصناف المسجّلة هنا تصبح متاحة مباشرة للإدراج في عروض الأسعار (Devis) بسعر البيع.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              {formError && (
                <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block sm:col-span-2">
                  <span
                    className={`block font-medium mb-1 ${
                      fieldErrors.name ? 'text-red-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr ? 'Désignation *' : 'اسم الصنف *'}
                  </span>
                  <input
                    id="inv-field-name"
                    type="text"
                    required
                    value={draft.name}
                    onChange={(e) => {
                      if (fieldErrors.name) setFieldErrors({});
                      setDraft({ ...draft, name: e.target.value });
                    }}
                    placeholder={isFr ? 'Ex: Gaz R410A (11.3kg), Condensateur 35µF...' : 'مثال: غاز R410A، مكثف 35µF...'}
                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none ${
                      fieldErrors.name
                        ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {fieldErrors.name && (
                    <span className="block text-[11px] font-medium text-red-600 mt-1">
                      {fieldErrors.name}
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Réf / SKU' : 'الرمز'}</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.sku}
                    onChange={(e) => setDraft({ ...draft, sku: e.target.value.toUpperCase() })}
                    placeholder="R410-11K"
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="block col-span-2">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Catégorie' : 'الفئة'}</span>
                  <select
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value as InventoryCategory })}
                    className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
                  >
                    {ALLOWED_INVENTORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {isFr ? CAT_LABEL[c].fr : CAT_LABEL[c].ar}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block col-span-2">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Unité' : 'الوحدة'}</span>
                  <select
                    value={draft.unit}
                    onChange={(e) => setDraft({ ...draft, unit: e.target.value as InventoryUnit })}
                    className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
                  >
                    {ALLOWED_INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {isFr ? UNIT_LABEL[u].fr : UNIT_LABEL[u].ar}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Quantité' : 'الكمية'}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={draft.quantity}
                    onChange={(e) => setDraft({ ...draft, quantity: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Seuil alerte' : 'حد التنبيه'}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={draft.minThreshold}
                    onChange={(e) => setDraft({ ...draft, minThreshold: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Prix achat' : 'سعر الشراء'}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    placeholder="0"
                    value={draft.unitCost === 0 ? '' : draft.unitCost}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setDraft({ ...draft, unitCost: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Prix vente' : 'سعر البيع'}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    placeholder="0"
                    value={draft.salePrice === 0 ? '' : draft.salePrice}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setDraft({ ...draft, salePrice: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                  <span className="block text-[10px] text-slate-400 mt-0.5">
                    {isFr ? 'Repris dans les Devis.' : 'يُستعمل في Devis.'}
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Fournisseur' : 'المورد'}</span>
                  <input
                    type="text"
                    list="inv-suppliers-datalist"
                    value={draft.supplier}
                    onChange={(e) => setDraft({ ...draft, supplier: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  {suppliers.length > 0 && (
                    <datalist id="inv-suppliers-datalist">
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                  )}
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Devise' : 'العملة'}</span>
                  <select
                    value={draft.currency}
                    onChange={(e) => setDraft({ ...draft, currency: e.target.value as CurrencyCode })}
                    className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg font-mono"
                  >
                    {ALLOWED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c === 'DZD' ? 'DA (DZD)' : c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Note' : 'ملاحظة'}</span>
                <input
                  type="text"
                  value={draft.note}
                  onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              {onSyncSupplierPurchase && draft.supplier.trim() && addedQtyPreview > 0 && draft.unitCost > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={syncSupplierOnSave}
                      onChange={(e) => setSyncSupplierOnSave(e.target.checked)}
                      className="mt-0.5 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-900">
                        {isFr
                          ? `Ajouter automatiquement dans Fournisseurs (${draft.supplier.trim()})`
                          : `إضافة المشتريات تلقائياً للمورد (${draft.supplier.trim()})`}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {isFr
                          ? 'Le fournisseur et cette facture apparaîtront dans le module Fournisseurs.'
                          : 'سيظهر اسم المورد وهذه الفاتورة آلياً في قائمة الموردين.'}
                      </div>
                    </div>
                  </label>
                  {syncSupplierOnSave && (
                    <div className="inline-flex bg-slate-200/80 p-0.5 rounded-lg text-[11px] font-semibold ms-6">
                      <button
                        type="button"
                        onClick={() => setSupplierPaymentMode('paid')}
                        className={`px-2.5 py-1 rounded-md transition-colors ${
                          supplierPaymentMode === 'paid' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {isFr ? 'Payé' : 'مدفوع'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSupplierPaymentMode('unpaid')}
                        className={`px-2.5 py-1 rounded-md transition-colors ${
                          supplierPaymentMode === 'unpaid' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {isFr ? 'Non payé (Crédit)' : 'غير مدفوع (دين)'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {onRecordExpense &&
                addedQtyPreview > 0 &&
                draft.unitCost > 0 &&
                (!draft.supplier.trim() || !syncSupplierOnSave || supplierPaymentMode === 'paid') && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={syncExpenseOnSave}
                    onChange={(e) => setSyncExpenseOnSave(e.target.checked)}
                    className="mt-0.5 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
                  />
                  <div className="space-y-0.5">
                    <div className="font-medium text-slate-800">
                      {isFr
                        ? 'Déduire aussi de la caisse (optionnel)'
                        : 'خصم المبلغ أيضًا من الصندوق (اختياري)'}
                    </div>
                    <div dir="ltr" className="text-[11px] font-mono text-slate-500 rtl:text-right">
                      {addedQtyPreview} × {formatMoney(draft.unitCost, draft.currency)} ={' '}
                      <strong>{formatMoney(purchaseTotalPreview, draft.currency)}</strong>
                    </div>
                    <div className="text-[10.5px] text-slate-500">
                      {isFr
                        ? 'Non coché par défaut : le Stock et les Fournisseurs restent séparés de la Caisse.'
                        : 'غير مفعّل تلقائيًا: تبقى مشتريات المخزون والموردين منفصلة عن الصندوق.'}
                    </div>
                  </div>
                </label>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? (isFr ? 'Enregistrement...' : 'جارٍ الحفظ...') : isFr ? 'Enregistrer' : 'حفظ'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Quick Restock + Finance Expense Modal */}
      {restockItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 overflow-y-auto">
          <form
            onSubmit={handleConfirmRestock}
            noValidate
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-950">
                  {isFr ? 'Réapprovisionner le stock' : 'تزويد المخزون (شراء جديد)'}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">{restockItem.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setRestockItem(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              {restockError && (
                <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {restockError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span
                    className={`block font-medium mb-1 ${
                      restockFieldError ? 'text-red-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr ? `Quantité ajoutée (${restockItem.unit}) *` : `الكمية المضافة (${UNIT_LABEL[restockItem.unit].ar}) *`}
                  </span>
                  <input
                    id="inv-field-restockQty"
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    required
                    value={restockQty}
                    onChange={(e) => {
                      if (restockFieldError) setRestockFieldError('');
                      setRestockQty(Math.max(0, Number(e.target.value) || 0));
                    }}
                    className={`w-full px-3 py-2 font-mono border rounded-lg focus:outline-none ${
                      restockFieldError
                        ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {restockFieldError && (
                    <span className="block text-[11px] font-medium text-red-600 mt-1">
                      {restockFieldError}
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr
                      ? `Prix d'achat / u (${formatCurrencyCode(restockItem.currency)})`
                      : `سعر الشراء للوحدة (${formatCurrencyCode(restockItem.currency)})`}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    placeholder="0"
                    value={restockUnitCost === 0 ? '' : restockUnitCost}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setRestockUnitCost(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr ? 'Fournisseur (optionnel)' : 'المورد (اختياري)'}
                </span>
                <input
                  type="text"
                  list="inv-suppliers-datalist"
                  value={restockSupplier}
                  onChange={(e) => setRestockSupplier(e.target.value)}
                  placeholder={isFr ? 'Nom du fournisseur...' : 'اسم المورد...'}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              {onSyncSupplierPurchase && restockSupplier.trim() && restockUnitCost > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={restockSyncSupplier}
                      onChange={(e) => setRestockSyncSupplier(e.target.checked)}
                      className="mt-0.5 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
                    />
                    <div className="font-semibold text-slate-900">
                      {isFr
                        ? `Synchroniser dans Fournisseurs (${restockSupplier.trim()})`
                        : `تسجيل العملية في الموردين (${restockSupplier.trim()})`}
                    </div>
                  </label>
                  {restockSyncSupplier && (
                    <div className="inline-flex bg-slate-200/80 p-0.5 rounded-lg text-[11px] font-semibold ms-6">
                      <button
                        type="button"
                        onClick={() => setRestockPaymentMode('paid')}
                        className={`px-2.5 py-1 rounded-md transition-colors ${
                          restockPaymentMode === 'paid' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {isFr ? 'Payé' : 'مدفوع'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRestockPaymentMode('unpaid')}
                        className={`px-2.5 py-1 rounded-md transition-colors ${
                          restockPaymentMode === 'unpaid' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {isFr ? 'Non payé (Crédit)' : 'غير مدفوع (دين)'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {onRecordExpense &&
                restockUnitCost > 0 &&
                (!restockSupplier.trim() || !restockSyncSupplier || restockPaymentMode === 'paid') && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={restockRecordExpense}
                    onChange={(e) => setRestockRecordExpense(e.target.checked)}
                    className="mt-0.5 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
                  />
                  <div className="space-y-0.5">
                    <div className="font-medium text-slate-800">
                      {isFr
                        ? 'Déduire aussi de la caisse (optionnel)'
                        : 'خصم المبلغ أيضًا من الصندوق (اختياري)'}
                    </div>
                    <div dir="ltr" className="text-[11px] font-mono text-slate-500 rtl:text-right">
                      {isFr ? 'Total :' : 'المجموع:'}{' '}
                      <strong>{formatMoney(restockQty * restockUnitCost, restockItem.currency)}</strong>
                    </div>
                    <div className="text-[10.5px] text-slate-500">
                      {isFr
                        ? 'Non coché par défaut : ne réduit pas le bénéfice net (caisse).'
                        : 'غير مفعّل تلقائيًا: لا ينقص من صافي الصندوق.'}
                    </div>
                  </div>
                </label>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestockItem(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={restocking}
                className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {restocking ? '...' : isFr ? 'Valider l’entrée' : 'تأكيد الإضافة'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Direct Sale Modal (Stock -> Finances & Archive) */}
      {sellItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 overflow-y-auto">
          <form
            onSubmit={handleConfirmSell}
            noValidate
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-950">
                  {isFr ? 'Vente directe (Stock → Caisse)' : 'بيع مباشر من المخزون (مخزن ← صندوق)'}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {sellItem.name} ·{' '}
                  <span dir="ltr" className="font-mono">
                    {isFr ? 'Dispo:' : 'المتوفر:'} {sellItem.quantity} {sellItem.unit}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSellItem(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              {sellError && (
                <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {sellError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span
                    className={`block font-medium mb-1 ${
                      sellFieldError ? 'text-red-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr
                      ? `Quantité vendue (${sellItem.unit}) *`
                      : `الكمية المباعة (${UNIT_LABEL[sellItem.unit].ar}) *`}
                  </span>
                  <input
                    id="inv-field-sellQty"
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    required
                    value={sellQty}
                    onChange={(e) => {
                      if (sellFieldError) setSellFieldError('');
                      setSellQty(Math.max(0, Number(e.target.value) || 0));
                    }}
                    className={`w-full px-3 py-2 font-mono border rounded-lg focus:outline-none ${
                      sellFieldError
                        ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {sellFieldError && (
                    <span className="block text-[11px] font-medium text-red-600 mt-1">
                      {sellFieldError}
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr
                      ? `Prix de vente / u (${formatCurrencyCode(sellItem.currency)})`
                      : `سعر البيع للوحدة (${formatCurrencyCode(sellItem.currency)})`}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    required
                    placeholder="0"
                    value={sellUnitPrice === 0 ? '' : sellUnitPrice}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setSellUnitPrice(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              {sellQty > sellItem.quantity && (
                <div className="flex items-center gap-1.5 text-[11px] text-amber-700 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isFr
                      ? `Quantité supérieure au stock (${sellItem.quantity}) — le stock passera à 0.`
                      : `الكمية أكبر من المتوفر (${sellItem.quantity}) — سيصبح المخزون 0.`}
                  </span>
                </div>
              )}

              {existingClients.length > 0 && (
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Client existant (optionnel)' : 'اختيار زبون مسجّل (اختياري)'}
                  </span>
                  <select
                    value=""
                    onChange={(e) => {
                      const found = existingClients.find((c) => c.name === e.target.value);
                      if (!found) return;
                      setSellClientName(found.name);
                      setSellClientPhone(found.phone);
                    }}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="">
                      {isFr ? 'Client comptoir / passage...' : 'زبون المحل (بيع مباشر)...'}
                    </option>
                    {existingClients.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Nom client (optionnel)' : 'اسم الزبون (اختياري)'}
                  </span>
                  <input
                    type="text"
                    value={sellClientName}
                    onChange={(e) => setSellClientName(e.target.value)}
                    placeholder={isFr ? 'Client comptoir' : 'زبون المحل'}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Téléphone (optionnel)' : 'الهاتف (اختياري)'}
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    value={sellClientPhone}
                    onChange={(e) => setSellClientPhone(e.target.value)}
                    placeholder="0000000000"
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-blue-950">
                    {isFr ? 'Total vente :' : 'إجمالي البيع:'}
                  </span>
                  <span dir="ltr" className="font-mono text-sm font-bold text-blue-900">
                    {formatMoney(sellQty * sellUnitPrice, sellItem.currency)}
                  </span>
                </div>
                <label className="flex items-center gap-2 text-[11px] font-medium text-blue-950 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sellPaidFull}
                    onChange={(e) => setSellPaidFull(e.target.checked)}
                    className="rounded border-blue-400 text-slate-900"
                  />
                  <span>
                    {isFr
                      ? 'Encaissé comptant en totalité (dans la Caisse)'
                      : 'تحصيل المبلغ بالكامل فوراً في الصندوق'}
                  </span>
                </label>
                {!sellPaidFull && (
                  <label className="block pt-1">
                    <span className="block text-[11px] font-medium text-blue-900 mb-1">
                      {isFr
                        ? `Montant payé / avance (${formatCurrencyCode(sellItem.currency)})`
                        : `المبلغ المدفوع الآن (${formatCurrencyCode(sellItem.currency)})`}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      dir="ltr"
                      placeholder="0"
                      value={sellPaidAmount === 0 ? '' : sellPaidAmount}
                      onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) => setSellPaidAmount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-blue-200 rounded-lg"
                    />
                  </label>
                )}
              </div>

              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr ? 'Note (optionnel)' : 'ملاحظة (اختياري)'}
                </span>
                <input
                  type="text"
                  value={sellNote}
                  onChange={(e) => setSellNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSellItem(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={selling}
                className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
              >
                {selling ? '...' : isFr ? 'Valider la vente' : 'تأكيد البيع'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
