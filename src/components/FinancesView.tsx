import { type FormEvent, useMemo, useState } from 'react';
import {
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Plus,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { getFriendlyWriteErrorMessage } from '../lib/firebase';
import { STATUS_META } from '../lib/i18n';
import {
  ALLOWED_EXPENSE_CATEGORIES,
  REGEX_PATTERNS,
  buildNoteWithTicketRef,
  compareDatedNewestFirst,
  compareTicketsNewestFirst,
  extractLinkedTicketNumber,
  formatCurrencyCode,
  formatMoney,
  getLocalIsoDate,
  isAutoStockOrSupplierExpense,
  isExcludedFromCaisse,
  isStockAllocationNote,
  stripTicketRefFromNote,
} from '../lib/validation';
import type {
  BusinessProfileData,
  CurrencyCode,
  ExpenseCategory,
  ExpenseEntryData,
  ExpenseEntryRecord,
  InventoryCategory,
  InventoryItemData,
  InventoryItemRecord,
  InventoryUnit,
  ServiceTicketRecord,
  UiLang,
} from '../types';
import {
  type ClientProfitRow,
  FinancialReportModal,
  type MonthlyBreakdownRow,
} from './FinancialReportModal';

export interface FinanceStockSyncPayload {
  existingItem?: InventoryItemRecord;
  deltaQty: number;
  unitCost?: number;
  newItem?: InventoryItemData;
}

interface FinancesViewProps {
  tickets: ServiceTicketRecord[];
  expenses: ExpenseEntryRecord[];
  inventory?: InventoryItemRecord[];
  business: BusinessProfileData;
  ownerId: string;
  currency: CurrencyCode;
  uiLang: UiLang;
  onAddExpense: (data: ExpenseEntryData) => Promise<void>;
  onUpdateExpense: (expenseId: string, data: ExpenseEntryData) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
  onCollectBalance: (ticket: ServiceTicketRecord) => Promise<void>;
  onViewTicket: (ticket: ServiceTicketRecord) => void;
  onSyncStockFromExpense?: (payload: FinanceStockSyncPayload) => Promise<void>;
  onAdjustInventoryQty?: (item: InventoryItemRecord, delta: number) => Promise<void>;
  onOpenStock?: () => void;
}

const MONTH_NAMES_FR = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

const MONTH_NAMES_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'ماي',
  'يونيو',
  'يوليوز',
  'غشت',
  'شتنبر',
  'أكتوبر',
  'نونبر',
  'دجنبر',
];

const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, { fr: string; ar: string }> = {
  gaz: { fr: 'Gaz frigorigène', ar: 'غاز التبريد' },
  pieces: { fr: 'Pièces détachées', ar: 'قطع الغيار' },
  transport: { fr: 'Transport / Carburant', ar: 'النقل والوقود' },
  outillage: { fr: 'Outillage', ar: 'الأدوات والمعدات' },
  charges: { fr: 'Loyer / Charges', ar: 'الكراء والمصاريف الثابتة' },
  autre: { fr: 'Autre', ar: 'أخرى' },
};

function mapExpenseCategoryToInventory(cat: ExpenseCategory): InventoryCategory {
  if (cat === 'gaz') return 'gaz';
  if (cat === 'pieces') return 'pieces';
  if (cat === 'outillage') return 'outillage';
  return 'autre';
}

export function FinancesView({
  tickets,
  expenses,
  inventory = [],
  business,
  ownerId,
  currency,
  uiLang,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
  onCollectBalance,
  onViewTicket,
  onSyncStockFromExpense,
  onAdjustInventoryQty,
  onOpenStock,
}: FinancesViewProps) {
  const isFr = uiLang === 'fr';
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const [periodMode, setPeriodMode] = useState<'month' | 'year' | 'all'>('month');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth); // 0..11
  const [activeTab, setActiveTab] = useState<'profit' | 'overview' | 'income' | 'expenses'>('profit');
  const [profitGroupMode, setProfitGroupMode] = useState<'ticket' | 'client'>('ticket');
  const [profitStatusScope, setProfitStatusScope] = useState<'delivered' | 'all'>('delivered');
  const [showReportModal, setShowReportModal] = useState(false);

  // Add / Edit Expense form state
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [expDate, setExpDate] = useState(() => getLocalIsoDate());
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('pieces');
  const [expTicketNumber, setExpTicketNumber] = useState<string>('');
  const [expLabel, setExpLabel] = useState('');
  const [expAmount, setExpAmount] = useState<string>('');
  const [expNote, setExpNote] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'expDate' | 'expLabel' | 'expAmount' | 'stockAddQty', string>>
  >({});
  const [collectingId, setCollectingId] = useState<string | null>(null);

  // Optional Finance -> Stock bidirectional sync state (buy into stock)
  const [syncToStock, setSyncToStock] = useState(false);
  const [stockTargetId, setStockTargetId] = useState<string>('__new__');
  const [stockAddQty, setStockAddQty] = useState<number>(1);
  const [stockSalePrice, setStockSalePrice] = useState<string>('');
  const [stockUnit, setStockUnit] = useState<InventoryUnit>('pcs');

  // Optional Stock -> Client Repair consumption (deduct from stock & allocate cost)
  const [useStockItemId, setUseStockItemId] = useState<string>('');
  const [useStockQty, setUseStockQty] = useState<number>(1);
  const [deductUsedStock, setDeductUsedStock] = useState<boolean>(true);
  const [isStockCostEntry, setIsStockCostEntry] = useState<boolean>(false);

  // Build available years dynamically from existing data + sensible range
  const availableYears = useMemo(() => {
    const set = new Set<number>([currentYear - 2, currentYear - 1, currentYear, currentYear + 1, selectedYear]);
    for (const t of tickets) {
      const y = Number((t.receivedDate || '').slice(0, 4));
      if (y >= 2000 && y <= 2100) set.add(y);
    }
    for (const ex of expenses) {
      const y = Number((ex.date || '').slice(0, 4));
      if (y >= 2000 && y <= 2100) set.add(y);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [tickets, expenses, currentYear, selectedYear]);

  const periodPrefix =
    periodMode === 'all'
      ? ''
      : periodMode === 'year'
        ? `${selectedYear}-`
        : `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;

  const periodLabel =
    periodMode === 'all'
      ? isFr
        ? 'Toutes les périodes'
        : 'كل الفترات (شامل)'
      : periodMode === 'year'
        ? isFr
          ? `Année ${selectedYear}`
          : `سنة ${selectedYear}`
        : isFr
          ? `${MONTH_NAMES_FR[selectedMonth]} ${selectedYear}`
          : `${MONTH_NAMES_AR[selectedMonth]} ${selectedYear}`;

  const periodFileSlug =
    periodMode === 'all'
      ? 'global'
      : periodMode === 'year'
        ? `${selectedYear}`
        : `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;

  const periodTickets = useMemo(
    () =>
      tickets
        .filter((t) => (periodPrefix ? (t.receivedDate || '').startsWith(periodPrefix) : true))
        .sort(compareTicketsNewestFirst),
    [tickets, periodPrefix],
  );

  const periodExpenses = useMemo(
    () =>
      expenses
        .filter((e) => (periodPrefix ? (e.date || '').startsWith(periodPrefix) : true))
        .sort(compareDatedNewestFirst),
    [expenses, periodPrefix],
  );

  const ticketByNumber = useMemo(() => {
    const map = new Map<string, ServiceTicketRecord>();
    for (const t of tickets) {
      map.set(t.ticketNumber.toUpperCase(), t);
    }
    return map;
  }, [tickets]);

  // All allocated expenses per ticketNumber (across all dates so cross-month repairs stay accurate)
  const allocatedExpensesByTicket = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const ex of expenses) {
      const ref = extractLinkedTicketNumber(ex.note || '');
      if (!ref) continue;
      const key = ref.toUpperCase();
      const prev = map.get(key) ?? { total: 0, count: 0 };
      map.set(key, {
        total: Number((prev.total + (ex.amount || 0)).toFixed(2)),
        count: prev.count + 1,
      });
    }
    return map;
  }, [expenses]);

  const allProfitRows: ClientProfitRow[] = useMemo(() => {
    return periodTickets.map((t) => {
      const alloc = allocatedExpensesByTicket.get(t.ticketNumber.toUpperCase()) ?? {
        total: 0,
        count: 0,
      };
      const servicePrice = Number((t.estimatedCost || 0).toFixed(2));
      const collected = Math.min(servicePrice, t.depositPaid || 0);
      const profit = Number((servicePrice - alloc.total).toFixed(2));
      const marginPct = servicePrice > 0 ? Math.round((profit / servicePrice) * 100) : null;
      return {
        id: t.id,
        date: t.receivedDate,
        ticketNumber: t.ticketNumber,
        clientName: t.clientName,
        deviceType: t.deviceType,
        servicePrice,
        collected,
        allocatedCost: alloc.total,
        expenseCount: alloc.count,
        profit,
        marginPct,
        currency: t.currency,
        status: t.status,
      };
    });
  }, [periodTickets, allocatedExpensesByTicket]);

  const profitRows: ClientProfitRow[] = useMemo(() => {
    if (profitStatusScope === 'delivered') {
      return allProfitRows.filter((r) => r.status === 'delivered');
    }
    return allProfitRows;
  }, [allProfitRows, profitStatusScope]);

  const groupedClientProfitRows = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        clientName: string;
        ticketCount: number;
        servicePrice: number;
        collected: number;
        allocatedCost: number;
        expenseCount: number;
        profit: number;
        currency: CurrencyCode;
        latestDate: string;
      }
    >();
    for (const r of profitRows) {
      const key = r.clientName.trim().toLowerCase() || r.ticketNumber;
      const prev = map.get(key);
      if (prev) {
        prev.ticketCount += 1;
        prev.servicePrice = Number((prev.servicePrice + r.servicePrice).toFixed(2));
        prev.collected = Number((prev.collected + r.collected).toFixed(2));
        prev.allocatedCost = Number((prev.allocatedCost + r.allocatedCost).toFixed(2));
        prev.expenseCount += r.expenseCount;
        prev.profit = Number((prev.profit + r.profit).toFixed(2));
        if (r.date > prev.latestDate) prev.latestDate = r.date;
      } else {
        map.set(key, {
          key,
          clientName: r.clientName,
          ticketCount: 1,
          servicePrice: r.servicePrice,
          collected: r.collected,
          allocatedCost: r.allocatedCost,
          expenseCount: r.expenseCount,
          profit: r.profit,
          currency: r.currency,
          latestDate: r.date,
        });
      }
    }
    return Array.from(map.values())
      .map((row) => ({
        ...row,
        marginPct: row.servicePrice > 0 ? Math.round((row.profit / row.servicePrice) * 100) : null,
      }))
      .sort((a, b) => b.profit - a.profit);
  }, [profitRows]);

  const totals = useMemo(() => {
    const billed = periodTickets.reduce((s, t) => s + (t.estimatedCost || 0), 0);
    const collected = periodTickets.reduce(
      (s, t) => s + Math.min(t.estimatedCost || 0, t.depositPaid || 0),
      0,
    );
    const balance = periodTickets.reduce(
      (s, t) => s + Math.max(0, (t.estimatedCost || 0) - (t.depositPaid || 0)),
      0,
    );
    const cashExpenses = periodExpenses.reduce(
      (s, e) => s + (isExcludedFromCaisse(e) ? 0 : e.amount || 0),
      0,
    );
    const allocatedCost = allProfitRows.reduce((s, r) => s + r.allocatedCost, 0);
    const generalExpenses = periodExpenses.reduce(
      (s, e) =>
        s +
        (extractLinkedTicketNumber(e.note || '') || isExcludedFromCaisse(e)
          ? 0
          : e.amount || 0),
      0,
    );
    const serviceProfit = Number((billed - allocatedCost).toFixed(2));
    const netProfitBilled = Number((billed - allocatedCost - generalExpenses).toFixed(2));
    const net = collected - cashExpenses;
    const unpaidCount = periodTickets.filter(
      (t) => Math.max(0, (t.estimatedCost || 0) - (t.depositPaid || 0)) > 0,
    ).length;

    // Finished (delivered) services summary — exact final amount, spare parts used, and net profit
    const deliveredRows = allProfitRows.filter((r) => r.status === 'delivered');
    const deliveredCount = deliveredRows.length;
    const deliveredBilled = Number(
      deliveredRows.reduce((s, r) => s + r.servicePrice, 0).toFixed(2),
    );
    const deliveredCollected = Number(
      deliveredRows.reduce((s, r) => s + r.collected, 0).toFixed(2),
    );
    const deliveredBalance = Number(
      Math.max(0, deliveredBilled - deliveredCollected).toFixed(2),
    );
    const deliveredPartsCost = Number(
      deliveredRows.reduce((s, r) => s + r.allocatedCost, 0).toFixed(2),
    );
    const deliveredProfit = Number((deliveredBilled - deliveredPartsCost).toFixed(2));
    const deliveredMarginPct =
      deliveredBilled > 0 ? Math.round((deliveredProfit / deliveredBilled) * 100) : null;

    // Pending (unfinished) services context
    const pendingRows = allProfitRows.filter(
      (r) => r.status !== 'delivered' && r.status !== 'unrepairable',
    );
    const pendingCount = pendingRows.length;
    const pendingBilled = Number(
      pendingRows.reduce((s, r) => s + r.servicePrice, 0).toFixed(2),
    );

    return {
      billed,
      collected,
      balance,
      expenses: cashExpenses,
      allocatedCost,
      generalExpenses,
      serviceProfit,
      netProfitBilled,
      net,
      unpaidCount,
      deliveredCount,
      deliveredBilled,
      deliveredCollected,
      deliveredBalance,
      deliveredPartsCost,
      deliveredProfit,
      deliveredMarginPct,
      pendingCount,
      pendingBilled,
    };
  }, [periodTickets, periodExpenses, allProfitRows]);

  const activeServiceSummary = useMemo(() => {
    if (profitStatusScope === 'delivered') {
      return {
        billed: totals.deliveredBilled,
        collected: totals.deliveredCollected,
        balance: totals.deliveredBalance,
        partsCost: totals.deliveredPartsCost,
        profit: totals.deliveredProfit,
        marginPct: totals.deliveredMarginPct,
        count: totals.deliveredCount,
      };
    }
    return {
      billed: totals.billed,
      collected: totals.collected,
      balance: totals.balance,
      partsCost: totals.allocatedCost,
      profit: totals.serviceProfit,
      marginPct: totals.billed > 0 ? Math.round((totals.serviceProfit / totals.billed) * 100) : null,
      count: allProfitRows.length,
    };
  }, [profitStatusScope, totals, allProfitRows.length]);

  const monthlyRows: MonthlyBreakdownRow[] = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const mPrefix = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
      const mTickets = tickets.filter((t) => (t.receivedDate || '').startsWith(mPrefix));
      const mExpenses = expenses.filter((e) => (e.date || '').startsWith(mPrefix));
      const billed = mTickets.reduce((s, t) => s + (t.estimatedCost || 0), 0);
      const collected = mTickets.reduce(
        (s, t) => s + Math.min(t.estimatedCost || 0, t.depositPaid || 0),
        0,
      );
      const balance = mTickets.reduce(
        (s, t) => s + Math.max(0, (t.estimatedCost || 0) - (t.depositPaid || 0)),
        0,
      );
      const expSum = mExpenses.reduce(
        (s, e) => s + (isExcludedFromCaisse(e) ? 0 : e.amount || 0),
        0,
      );
      return {
        monthIndex: idx,
        labelFr: MONTH_NAMES_FR[idx],
        labelAr: MONTH_NAMES_AR[idx],
        billed,
        collected,
        balance,
        expenses: expSum,
        net: collected - expSum,
        ticketCount: mTickets.length,
      };
    });
  }, [tickets, expenses, selectedYear]);

  const expensesByCategory = useMemo(() => {
    const map = new Map<ExpenseCategory, number>();
    for (const ex of periodExpenses) {
      if (isAutoStockOrSupplierExpense(ex.label, ex.note)) continue;
      map.set(ex.category, (map.get(ex.category) ?? 0) + (ex.amount || 0));
    }
    return ALLOWED_EXPENSE_CATEGORIES.map((cat) => ({
      cat,
      total: map.get(cat) ?? 0,
    }))
      .filter((row) => row.total > 0)
      .sort((a, b) => b.total - a.total);
  }, [periodExpenses]);

  const maxBarValue = useMemo(
    () => Math.max(1, ...monthlyRows.map((r) => Math.max(r.collected, r.expenses))),
    [monthlyRows],
  );

  const maxExpCatValue = useMemo(
    () => Math.max(1, ...expensesByCategory.map((r) => r.total)),
    [expensesByCategory],
  );

  const stockStats = useMemo(() => {
    const costValue = inventory.reduce((s, it) => s + it.quantity * it.unitCost, 0);
    const lowCount = inventory.filter((it) => it.quantity <= it.minThreshold).length;
    return { count: inventory.length, costValue, lowCount };
  }, [inventory]);

  const isStockEligibleCategory =
    expCategory === 'gaz' || expCategory === 'pieces' || expCategory === 'outillage';

  const clearFieldError = (key: 'expDate' | 'expLabel' | 'expAmount' | 'stockAddQty') => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const resetExpenseForm = () => {
    setFormError('');
    setFieldErrors({});
    setEditingExpenseId(null);
    setExpDate(getLocalIsoDate());
    setExpCategory('pieces');
    setExpTicketNumber('');
    setExpLabel('');
    setExpAmount('');
    setExpNote('');
    setSyncToStock(false);
    setStockTargetId('__new__');
    setStockAddQty(1);
    setStockSalePrice('');
    setStockUnit('pcs');
    setUseStockItemId('');
    setUseStockQty(1);
    setDeductUsedStock(true);
    setIsStockCostEntry(false);
  };

  const quickAssignCostToTicket = (ticket: ServiceTicketRecord) => {
    setFormError('');
    setFieldErrors({});
    setEditingExpenseId(null);
    setExpDate(ticket.receivedDate || getLocalIsoDate());
    setExpCategory('pieces');
    setExpTicketNumber(ticket.ticketNumber);
    setExpLabel('');
    setExpAmount('');
    setExpNote('');
    setSyncToStock(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => document.getElementById('fin-field-expLabel')?.focus(), 120);
  };

  const startEditExpense = (ex: ExpenseEntryRecord) => {
    setFormError('');
    setFieldErrors({});
    setEditingExpenseId(ex.id);
    setExpDate(ex.date);
    setExpCategory(ex.category);
    setExpTicketNumber(extractLinkedTicketNumber(ex.note || ''));
    setExpLabel(ex.label);
    setExpAmount(String(ex.amount));
    setExpNote(stripTicketRefFromNote(ex.note || ''));
    setIsStockCostEntry(isStockAllocationNote(ex.note || ''));
    setSyncToStock(false);
    setUseStockItemId('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitExpense = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFieldErrors({});
    const numericAmount = Number(expAmount);
    const nextErrors: Partial<
      Record<'expDate' | 'expLabel' | 'expAmount' | 'stockAddQty', string>
    > = {};

    if (!REGEX_PATTERNS.date.test(expDate)) {
      nextErrors.expDate = isFr ? 'Date requise.' : 'التاريخ إلزامي.';
    }
    if (!expLabel.trim()) {
      nextErrors.expLabel = isFr
        ? 'Veuillez saisir le libellé de la dépense.'
        : 'يرجى إدخال بيان المصروف.';
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      nextErrors.expAmount = isFr
        ? 'Montant valide supérieur à 0 requis.'
        : 'يرجى إدخال مبلغ صحيح أكبر من 0.';
    }
    if (
      !editingExpenseId &&
      syncToStock &&
      isStockEligibleCategory &&
      onSyncStockFromExpense &&
      stockAddQty <= 0
    ) {
      nextErrors.stockAddQty = isFr ? 'Quantité > 0 requise.' : 'الكمية يجب أن تكون أكبر من 0.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(Object.values(nextErrors)[0] || '');
      const firstKey = Object.keys(nextErrors)[0];
      setTimeout(() => {
        const el = firstKey ? document.getElementById(`fin-field-${firstKey}`) : null;
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        }
      }, 40);
      return;
    }
    setSavingExpense(true);
    try {
      const fromStockFlag = editingExpenseId
        ? isStockCostEntry
        : Boolean(expTicketNumber && useStockItemId && deductUsedStock);
      const noteWithRef = buildNoteWithTicketRef(expTicketNumber, expNote, fromStockFlag);
      const payload: ExpenseEntryData = {
        ownerId,
        date: expDate,
        category: expCategory,
        label: expLabel.trim(),
        amount: numericAmount,
        currency,
        note: noteWithRef,
      };
      if (editingExpenseId) {
        await onUpdateExpense(editingExpenseId, payload);
      } else {
        await onAddExpense(payload);
        // Optional: deduct consumed spare part from Stock when assigned to a client repair
        if (
          expTicketNumber &&
          useStockItemId &&
          deductUsedStock &&
          onAdjustInventoryQty &&
          useStockQty > 0
        ) {
          const usedItem = inventory.find((it) => it.id === useStockItemId);
          if (usedItem) {
            await onAdjustInventoryQty(usedItem, -useStockQty);
          }
        } else if (
          syncToStock &&
          isStockEligibleCategory &&
          onSyncStockFromExpense &&
          stockAddQty > 0
        ) {
          const existingItem =
            stockTargetId !== '__new__'
              ? inventory.find((it) => it.id === stockTargetId)
              : undefined;
          if (existingItem) {
            const unitCost =
              numericAmount > 0 && stockAddQty > 0
                ? Number((numericAmount / stockAddQty).toFixed(2))
                : undefined;
            await onSyncStockFromExpense({
              existingItem,
              deltaQty: stockAddQty,
              unitCost,
            });
          } else {
            const unitCost = Number((numericAmount / stockAddQty).toFixed(2));
            const saleVal = Math.max(0, Number(stockSalePrice) || 0);
            await onSyncStockFromExpense({
              deltaQty: stockAddQty,
              newItem: {
                ownerId,
                sku: '',
                name: expLabel.trim().slice(0, 100),
                category: mapExpenseCategoryToInventory(expCategory),
                unit: expCategory === 'gaz' && stockUnit === 'pcs' ? 'bouteille' : stockUnit,
                quantity: stockAddQty,
                minThreshold: 1,
                unitCost,
                salePrice: saleVal,
                currency,
                supplier: expNote.trim().slice(0, 80),
                note: '',
              },
            });
          }
        }
      }
      resetExpenseForm();
    } catch (err) {
      setFormError(getFriendlyWriteErrorMessage(err, uiLang));
    } finally {
      setSavingExpense(false);
    }
  };

  const handleCollect = async (ticket: ServiceTicketRecord) => {
    setCollectingId(ticket.id);
    try {
      await onCollectBalance(ticket);
    } finally {
      setCollectingId(null);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Type',
      'Date',
      'Ref/Categorie',
      'Client/Libelle',
      'Fiche_Liee',
      'Prix_Service',
      'Encaisse/Sortie',
      'Cout_Pieces',
      'Benefice',
      'Marge_%',
      'Reste',
      'Devise',
    ];
    const rows: string[][] = [header];
    for (const r of profitRows) {
      const rest = Math.max(0, r.servicePrice - r.collected);
      rows.push([
        'SERVICE_CLIENT',
        r.date,
        r.ticketNumber,
        r.clientName,
        r.ticketNumber,
        String(r.servicePrice),
        String(r.collected),
        String(r.allocatedCost),
        String(r.profit),
        r.marginPct === null ? '' : String(r.marginPct),
        String(rest),
        r.currency,
      ]);
    }
    for (const ex of periodExpenses) {
      const linked = extractLinkedTicketNumber(ex.note || '');
      rows.push([
        'DEPENSE',
        ex.date,
        ex.category,
        ex.label,
        linked,
        '0',
        String(ex.amount),
        String(ex.amount),
        '0',
        '',
        '0',
        ex.currency,
      ]);
    }
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finances-${periodFileSlug}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const shiftPeriod = (delta: number) => {
    if (periodMode === 'year') {
      setSelectedYear((y) => y + delta);
    } else if (periodMode === 'month') {
      const d = new Date(selectedYear, selectedMonth + delta, 1);
      setSelectedYear(d.getFullYear());
      setSelectedMonth(d.getMonth());
    }
  };

  return (
    <div className={showReportModal ? 'print-surface' : 'space-y-6'}>
      <div className={showReportModal ? 'no-print space-y-6' : 'space-y-6'}>
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950">
              {isFr ? 'Finances & Caisse' : 'الحسابات والصندوق (Caisse)'}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {isFr
                ? 'Choisissez un mois, une année ou la période globale pour consulter et télécharger vos bilans PDF / CSV.'
                : 'اختر الشهر أو السنة أو كل الفترات لعرض المداخيل والمخروج وتحميل التقرير بصيغة PDF أو Excel (CSV).'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {isFr ? `CSV (${periodFileSlug})` : `تصدير CSV`}
            </button>
            <button
              type="button"
              onClick={() => setShowReportModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 shadow-xs transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              {isFr ? `PDF · ${periodLabel}` : `تحميل PDF · ${periodLabel}`}
            </button>
          </div>
        </div>

        {/* Dedicated Period Picker Control Bar (Month / Year / All + Direct Dropdowns) */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <CalendarRange className="w-4 h-4 text-slate-400" />
              <span>{isFr ? 'Période du bilan :' : 'فترة الحسابات:'}</span>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/60">
              {(
                [
                  { key: 'month', fr: 'Mensuel', ar: 'شهري' },
                  { key: 'year', fr: 'Annuel', ar: 'سنوي' },
                  { key: 'all', fr: 'Tout', ar: 'الكل' },
                ] as const
              ).map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setPeriodMode(m.key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                    periodMode === m.key
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isFr ? m.fr : m.ar}
                </button>
              ))}
            </div>

            {periodMode !== 'all' && (
              <div className="flex flex-wrap items-center gap-2">
                {periodMode === 'month' && (
                  <label className="inline-flex items-center gap-1.5">
                    <span className="sr-only">{isFr ? 'Mois' : 'الشهر'}</span>
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(Number(e.target.value))}
                      aria-label={isFr ? 'Sélectionner le mois' : 'اختر الشهر'}
                      className="px-3 py-2 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900 cursor-pointer"
                    >
                      {MONTH_NAMES_FR.map((frName, idx) => (
                        <option key={idx} value={idx}>
                          {String(idx + 1).padStart(2, '0')} — {isFr ? frName : MONTH_NAMES_AR[idx]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="inline-flex items-center gap-1.5">
                  <span className="sr-only">{isFr ? 'Année' : 'السنة'}</span>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    aria-label={isFr ? 'Sélectionner l’année' : 'اختر السنة'}
                    className="px-3 py-2 text-xs font-mono font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900 cursor-pointer"
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="inline-flex items-center bg-slate-50 border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => shiftPeriod(-1)}
                    className="p-2 text-slate-600 hover:text-slate-950 hover:bg-slate-100 transition-colors"
                    aria-label={isFr ? 'Période précédente' : 'الفترة السابقة'}
                  >
                    {isFr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftPeriod(1)}
                    className="p-2 text-slate-600 hover:text-slate-950 hover:bg-slate-100 border-s border-slate-200 transition-colors"
                    aria-label={isFr ? 'Période suivante' : 'الفترة التالية'}
                  >
                    {isFr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPeriodMode('month');
                setSelectedYear(currentYear);
                setSelectedMonth(currentMonth);
              }}
              className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors"
            >
              {isFr ? 'Ce mois' : 'هذا الشهر'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPeriodMode('year');
                setSelectedYear(currentYear);
              }}
              className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors"
            >
              {isFr ? `Année ${currentYear}` : `سنة ${currentYear}`}
            </button>
          </div>
        </div>

        {/* Status Scope Filter Bar (Finished services by default) */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2">
          <div className="grid grid-cols-2 sm:inline-flex gap-1 w-full sm:w-auto bg-slate-200/80 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setProfitStatusScope('delivered')}
              className={`min-w-0 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors text-center leading-tight min-h-[38px] sm:min-h-0 ${
                profitStatusScope === 'delivered'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isFr
                ? `Services terminés (${totals.deliveredCount})`
                : `الخدمات المنتهية (${totals.deliveredCount})`}
            </button>
            <button
              type="button"
              onClick={() => setProfitStatusScope('all')}
              className={`min-w-0 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors text-center leading-tight min-h-[38px] sm:min-h-0 ${
                profitStatusScope === 'all'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isFr
                ? `Toutes les fiches (${allProfitRows.length})`
                : `كل الملفات (${allProfitRows.length})`}
            </button>
          </div>
          {profitStatusScope === 'delivered' && totals.pendingCount > 0 && (
            <div className="text-[11px] text-slate-500">
              {isFr
                ? `${totals.pendingCount} fiche(s) en cours (${formatMoney(totals.pendingBilled, currency)}) non incluses dans le bénéfice.`
                : `${totals.pendingCount} خدمة قيد الإنجاز (${formatMoney(totals.pendingBilled, currency)}) غير محسوبة ضمن الفوائد.`}
            </div>
          )}
        </div>

        {/* Executive 4-Column KPI Strip */}
        <div className="border border-slate-200/90 rounded-2xl grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200/80 overflow-hidden shadow-2xs">
          <div className="p-3.5 sm:p-5 bg-white">
            <div className="text-[11px] sm:text-xs font-medium text-slate-500 leading-snug">
              {profitStatusScope === 'delivered'
                ? isFr
                  ? 'Montant final (terminés)'
                  : 'المبلغ النهائي للخدمات المنتهية'
                : isFr
                  ? 'Montant final (tout)'
                  : 'المبلغ النهائي للخدمات (الكل)'}
            </div>
            <div
              dir="ltr"
              className="font-mono text-lg sm:text-2xl font-bold text-slate-950 tabular-nums mt-1.5 rtl:text-right break-words"
            >
              {formatMoney(activeServiceSummary.billed, currency)}
            </div>
            <div dir="ltr" className="text-[11px] sm:text-xs font-mono text-emerald-700 tabular-nums mt-1 rtl:text-right">
              {isFr ? 'Encaissé :' : 'المحصّل:'} {formatMoney(activeServiceSummary.collected, currency)}
            </div>
          </div>

          <div className="p-3.5 sm:p-5 bg-white">
            <div className="text-[11px] sm:text-xs font-medium text-slate-500 leading-snug">
              {profitStatusScope === 'delivered'
                ? isFr
                  ? 'Pièces utilisées (terminés)'
                  : 'مبلغ قطع الغيار المستعملة'
                : isFr
                  ? 'Coûts pièces & frais (tout)'
                  : 'تكلفة القطع والمصاريف (الكل)'}
            </div>
            <div
              dir="ltr"
              className="font-mono text-lg sm:text-2xl font-bold text-rose-700 tabular-nums mt-1.5 rtl:text-right break-words"
            >
              {formatMoney(activeServiceSummary.partsCost, currency)}
            </div>
            <div dir="ltr" className="text-[11px] sm:text-xs font-mono text-slate-400 tabular-nums mt-1 rtl:text-right">
              {isFr ? 'Charges générales :' : 'مصاريف عامة:'} {formatMoney(totals.generalExpenses, currency)}
            </div>
          </div>

          <div className="p-3.5 sm:p-5 bg-white">
            <div className="text-[11px] sm:text-xs font-medium text-slate-500 leading-snug">
              {profitStatusScope === 'delivered'
                ? isFr
                  ? 'Bénéfice net (terminés)'
                  : 'صافي الفائدة (الخدمات المنتهية)'
                : isFr
                  ? 'Bénéfice services (tout)'
                  : 'صافي فائدة الخدمات (الكل)'}
            </div>
            <div
              dir="ltr"
              className={`font-mono text-lg sm:text-2xl font-bold tabular-nums mt-1.5 rtl:text-right break-words ${
                activeServiceSummary.profit < 0 ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {formatMoney(activeServiceSummary.profit, currency)}
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 mt-1 tabular-nums flex flex-wrap items-center gap-x-2">
              {activeServiceSummary.marginPct !== null && (
                <span dir="ltr" className="font-mono font-semibold text-slate-700">
                  {activeServiceSummary.marginPct}%
                </span>
              )}
              {activeServiceSummary.balance > 0 && (
                <span className="text-amber-700">
                  {isFr ? 'Reste :' : 'الباقي:'}{' '}
                  <span dir="ltr" className="font-mono font-semibold">
                    {formatMoney(activeServiceSummary.balance, currency)}
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="p-3.5 sm:p-5 bg-slate-900 text-white">
            <div className="text-[11px] sm:text-xs font-medium text-slate-300 leading-snug">
              {isFr ? 'Bénéfice net (caisse)' : 'الصافي بالصندوق (caisse)'}
            </div>
            <div
              dir="ltr"
              className={`font-mono text-lg sm:text-2xl font-bold tabular-nums mt-1.5 rtl:text-right break-words ${
                totals.net < 0 ? 'text-rose-300' : 'text-white'
              }`}
            >
              {formatMoney(totals.net, currency)}
            </div>
            <div dir="ltr" className="text-[11px] sm:text-xs font-mono text-slate-300 tabular-nums mt-1 rtl:text-right">
              {profitStatusScope === 'delivered' && totals.pendingCount > 0
                ? `${isFr ? 'En cours' : 'قيد الإنجاز'} (${totals.pendingCount}) : ${formatMoney(totals.pendingBilled, currency)}`
                : `${isFr ? 'Net facturé :' : 'صافي الفوترة:'} ${formatMoney(totals.netProfitBilled, currency)}`}
            </div>
          </div>
        </div>

        {/* Add / Edit Expense Form with Explicit Labels & Helper Hints */}
        <form
          onSubmit={handleSubmitExpense}
          noValidate
          className={`bg-white border rounded-2xl p-5 space-y-4 transition-colors ${
            editingExpenseId ? 'border-slate-900 ring-1 ring-slate-900/10' : 'border-slate-200/90'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {editingExpenseId
                  ? isFr
                    ? 'Modifier la dépense sélectionnée'
                    : 'تعديل المصروف المحدد'
                  : isFr
                    ? 'Enregistrer une dépense (sortie de caisse)'
                    : 'إضافة مصروف جديد (المخروج)'}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isFr
                  ? 'Gaz, pièces détachées, carburant, outillage... automatiquement déduits du bénéfice net.'
                  : 'سجّل الغاز، قطع الغيار، الوقود أو المعدات لتُخصم تلقائياً من الصافي الشهري والسنوي.'}
              </p>
            </div>
            {editingExpenseId && (
              <button
                type="button"
                onClick={resetExpenseForm}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200"
              >
                <X className="w-3.5 h-3.5" />
                {isFr ? 'Annuler' : 'إلغاء التعديل'}
              </button>
            )}
          </div>

          {formError && (
            <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-start">
            <label className="lg:col-span-2 block">
              <span
                className={`block text-[11px] font-semibold mb-1 ${
                  fieldErrors.expDate ? 'text-red-700' : 'text-slate-600'
                }`}
              >
                {isFr ? 'Date *' : 'التاريخ *'}
              </span>
              <input
                id="fin-field-expDate"
                type="date"
                value={expDate}
                onChange={(e) => {
                  clearFieldError('expDate');
                  setExpDate(e.target.value);
                }}
                required
                className={`w-full px-3 py-2 text-xs font-mono border rounded-xl focus:bg-white focus:outline-none ${
                  fieldErrors.expDate
                    ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                    : 'bg-slate-50 border-slate-200 focus:border-slate-900'
                }`}
              />
              {fieldErrors.expDate && (
                <span className="block text-[11px] font-medium text-red-600 mt-1">
                  {fieldErrors.expDate}
                </span>
              )}
            </label>

            <label className="lg:col-span-2 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Catégorie *' : 'الصنف *'}
              </span>
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
              >
                {ALLOWED_EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {isFr ? EXPENSE_CATEGORY_LABELS[cat].fr : EXPENSE_CATEGORY_LABELS[cat].ar}
                  </option>
                ))}
              </select>
            </label>

            <label className="lg:col-span-3 block">
              <span
                className={`block text-[11px] font-semibold mb-1 ${
                  fieldErrors.expLabel ? 'text-red-700' : 'text-slate-600'
                }`}
              >
                {isFr ? 'Libellé / Description *' : 'بيان المصروف *'}
              </span>
              <input
                id="fin-field-expLabel"
                type="text"
                maxLength={100}
                required
                value={expLabel}
                onChange={(e) => {
                  clearFieldError('expLabel');
                  setExpLabel(e.target.value);
                }}
                placeholder={
                  isFr ? 'Ex : Bouteille R32 10kg, condensateur...' : 'مثال: قارورة غاز R32، مكثف، وقود...'
                }
                className={`w-full px-3 py-2 text-xs border rounded-xl focus:bg-white focus:outline-none ${
                  fieldErrors.expLabel
                    ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                    : 'bg-slate-50 border-slate-200 focus:border-slate-900'
                }`}
              />
              {fieldErrors.expLabel && (
                <span className="block text-[11px] font-medium text-red-600 mt-1">
                  {fieldErrors.expLabel}
                </span>
              )}
            </label>

            <label className="lg:col-span-2 block">
              <span
                className={`block text-[11px] font-semibold mb-1 ${
                  fieldErrors.expAmount ? 'text-red-700' : 'text-slate-600'
                }`}
              >
                {isFr
                  ? `Montant (${formatCurrencyCode(currency)}) *`
                  : `المبلغ (${formatCurrencyCode(currency)}) *`}
              </span>
              <input
                id="fin-field-expAmount"
                type="number"
                min={0.01}
                step="any"
                dir="ltr"
                required
                value={expAmount}
                onWheel={(e) => e.currentTarget.blur()}
                onChange={(e) => {
                  clearFieldError('expAmount');
                  setExpAmount(e.target.value);
                }}
                placeholder="0"
                className={`w-full px-3 py-2 text-xs font-mono border rounded-xl focus:bg-white focus:outline-none ${
                  fieldErrors.expAmount
                    ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                    : 'bg-slate-50 border-slate-200 focus:border-slate-900'
                }`}
              />
              {fieldErrors.expAmount && (
                <span className="block text-[11px] font-medium text-red-600 mt-1">
                  {fieldErrors.expAmount}
                </span>
              )}
            </label>

            <label className="lg:col-span-2 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Fournisseur / Note' : 'المورّد / ملاحظة'}
              </span>
              <input
                type="text"
                maxLength={200}
                value={expNote}
                onChange={(e) => setExpNote(e.target.value)}
                placeholder={isFr ? 'Optionnel (ex: facture n°)' : 'اختياري (مثال: اسم المورّد)'}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
              />
            </label>

            <div className="lg:col-span-1 pt-[21px]">
              <button
                type="submit"
                disabled={savingExpense}
                className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {editingExpenseId ? (isFr ? 'MAJ' : 'حفظ') : isFr ? 'Ajouter' : 'إضافة'}
              </button>
            </div>
          </div>

          {/* Link expense to a specific Client / Repair or Installation ticket */}
          <div className="pt-2 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <label className="lg:col-span-5 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr
                  ? 'Affecter à un client / fiche (calcul des bénéfices)'
                  : 'تخصيص المصروف / القطعة لزبون أو ملف (لحساب الربح)'}
              </span>
              <select
                value={expTicketNumber}
                onChange={(e) => {
                  const val = e.target.value;
                  setExpTicketNumber(val);
                  if (val) setSyncToStock(false);
                }}
                className={`w-full px-3 py-2 text-xs border rounded-xl focus:bg-white focus:outline-none focus:border-slate-900 ${
                  expTicketNumber
                    ? 'bg-blue-50/70 border-blue-300 font-semibold text-blue-950'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <option value="">
                  {isFr
                    ? 'Charge générale atelier (non liée à un client)'
                    : 'مصروف عام للمحل (غير مرتبط بزبون محدد)'}
                </option>
                {tickets.map((tk) => (
                  <option key={tk.id} value={tk.ticketNumber}>
                    {tk.ticketNumber} — {tk.clientName} ({tk.deviceType})
                  </option>
                ))}
              </select>
            </label>

            {!editingExpenseId && expTicketNumber && inventory.length > 0 && (
              <>
                <label className="lg:col-span-4 block">
                  <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {isFr ? 'Ou choisir une pièce du Stock (optionnel)' : 'أو اختر قطعة من المخزون (اختياري)'}
                  </span>
                  <select
                    value={useStockItemId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setUseStockItemId(val);
                      const found = inventory.find((it) => it.id === val);
                      if (!found) return;
                      clearFieldError('expLabel');
                      clearFieldError('expAmount');
                      const qty = useStockQty > 0 ? useStockQty : 1;
                      setExpCategory(found.category === 'gaz' ? 'gaz' : 'pieces');
                      setExpLabel(`${found.name} (${qty} ${found.unit})`.slice(0, 100));
                      if (found.unitCost > 0) {
                        setExpAmount(String(Number((found.unitCost * qty).toFixed(2))));
                      }
                      setSyncToStock(false);
                    }}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                  >
                    <option value="">{isFr ? 'Saisie libre (sans stock)...' : 'إدخال يدوي بدون مخزون...'}</option>
                    {inventory.filter((it) => it.quantity > 0).length === 0 ? (
                      <option value="" disabled>
                        {isFr ? 'Aucune pièce disponible en stock (0)' : 'لا توجد قطع متوفرة حالياً في المخزون (0)'}
                      </option>
                    ) : (
                      inventory
                        .filter((it) => it.quantity > 0)
                        .map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name} ({it.quantity} {it.unit} · {formatMoney(it.unitCost, it.currency)})
                          </option>
                        ))
                    )}
                  </select>
                </label>
                {useStockItemId && (
                  <div className="lg:col-span-3 flex items-end gap-2">
                    <label className="block w-20">
                      <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {isFr ? 'Qté' : 'الكمية'}
                      </span>
                      <input
                        type="number"
                        min={0.1}
                        step="any"
                        dir="ltr"
                        value={useStockQty}
                        onChange={(e) => {
                          const qty = Math.max(0.1, Number(e.target.value) || 1);
                          setUseStockQty(qty);
                          const found = inventory.find((it) => it.id === useStockItemId);
                          if (found) {
                            setExpLabel(`${found.name} (${qty} ${found.unit})`.slice(0, 100));
                            if (found.unitCost > 0) {
                              setExpAmount(String(Number((found.unitCost * qty).toFixed(2))));
                            }
                          }
                        }}
                        className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-xl"
                      />
                    </label>
                    {onAdjustInventoryQty && (
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-700 pb-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={deductUsedStock}
                          onChange={(e) => setDeductUsedStock(e.target.checked)}
                          className="rounded border-slate-300 text-slate-900"
                        />
                        {isFr ? 'Déduire du stock' : 'خصم من المخزون'}
                      </label>
                    )}
                  </div>
                )}
                {useStockItemId && deductUsedStock && (
                  <div className="lg:col-span-12 text-[11px] text-blue-800 bg-blue-50/70 border border-blue-200/80 rounded-xl px-3 py-2">
                    {isFr
                      ? 'Cette pièce sera déduite du Stock et comptée comme coût (Coût) pour ce client, sans double comptage dans la caisse.'
                      : 'سيتم خصم هذه القطعة تلقائياً من المخزون وحسابها كـ تكلفة (Coût) لهذا الزبون، دون تكرارها كمخرج نقدي جديد في الصندوق.'}
                  </div>
                )}
              </>
            )}
          </div>

          {!editingExpenseId && !expTicketNumber && isStockEligibleCategory && onSyncStockFromExpense && (
            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncToStock}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSyncToStock(checked);
                    if (checked && expCategory === 'gaz') setStockUnit('bouteille');
                  }}
                  className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <span>
                  {isFr
                    ? 'Ajouter aussi cette quantité au Stock Gaz & Pièces'
                    : 'إضافة هذه الكمية تلقائياً إلى مخزون الغاز وقطع الغيار'}
                </span>
              </label>

              {syncToStock && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs">
                  <label className="sm:col-span-5 block">
                    <span className="block text-[11px] font-medium text-slate-600 mb-1">
                      {isFr ? 'Article dans le stock' : 'الصنف في المخزون'}
                    </span>
                    <select
                      value={stockTargetId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStockTargetId(val);
                        const chosen = inventory.find((it) => it.id === val);
                        if (chosen && !expLabel.trim()) {
                          clearFieldError('expLabel');
                          setExpLabel(chosen.name);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="__new__">
                        {isFr ? '+ Créer un nouvel article en stock' : '+ إنشاء صنف جديد في المخزون'}
                      </option>
                      {inventory.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name} ({isFr ? 'actuel' : 'الحالي'}: {it.quantity} {it.unit})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="sm:col-span-2 block">
                    <span
                      className={`block text-[11px] font-medium mb-1 ${
                        fieldErrors.stockAddQty ? 'text-red-700 font-semibold' : 'text-slate-600'
                      }`}
                    >
                      {isFr ? 'Qté achetée *' : 'الكمية *'}
                    </span>
                    <input
                      id="fin-field-stockAddQty"
                      type="number"
                      min={0}
                      step="any"
                      dir="ltr"
                      value={stockAddQty}
                      onChange={(e) => {
                        clearFieldError('stockAddQty');
                        setStockAddQty(Math.max(0, Number(e.target.value) || 0));
                      }}
                      className={`w-full px-2.5 py-1.5 font-mono border rounded-lg focus:outline-none ${
                        fieldErrors.stockAddQty
                          ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                          : 'bg-white border-slate-200 focus:border-slate-900'
                      }`}
                    />
                    {fieldErrors.stockAddQty && (
                      <span className="block text-[10px] font-medium text-red-600 mt-1">
                        {fieldErrors.stockAddQty}
                      </span>
                    )}
                  </label>

                  {stockTargetId === '__new__' && (
                    <>
                      <label className="sm:col-span-2 block">
                        <span className="block text-[11px] font-medium text-slate-600 mb-1">
                          {isFr ? 'Unité' : 'الوحدة'}
                        </span>
                        <select
                          value={stockUnit}
                          onChange={(e) => setStockUnit(e.target.value as InventoryUnit)}
                          className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg"
                        >
                          <option value="pcs">pcs</option>
                          <option value="bouteille">{isFr ? 'bouteille' : 'قارورة'}</option>
                          <option value="kg">kg</option>
                          <option value="m">m</option>
                          <option value="lot">lot</option>
                        </select>
                      </label>
                      <label className="sm:col-span-3 block">
                        <span className="block text-[11px] font-medium text-slate-600 mb-1">
                          {isFr
                            ? `Prix vente client (${formatCurrencyCode(currency)})`
                            : `سعر البيع للزبون (${formatCurrencyCode(currency)})`}
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          dir="ltr"
                          value={stockSalePrice}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => setStockSalePrice(e.target.value)}
                          placeholder="0"
                          className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-200 rounded-lg"
                        />
                      </label>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </form>

        {stockStats.count > 0 && (
          <div className="bg-white border border-slate-200/80 rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-semibold text-slate-800">
                {isFr ? 'Valeur du stock disponible :' : 'قيمة المخزون الحالي:'}{' '}
                <span dir="ltr" className="font-mono font-bold text-slate-950">
                  {formatMoney(stockStats.costValue, currency)}
                </span>
              </span>
              <span className="text-slate-500">
                {stockStats.count} {isFr ? 'référence(s)' : 'صنف'}
                {stockStats.lowCount > 0 && (
                  <span className="ms-2 font-semibold text-amber-700">
                    · {stockStats.lowCount} {isFr ? 'en alerte bas' : 'قارب النفاد'}
                  </span>
                )}
              </span>
            </div>
            {onOpenStock && (
              <button
                type="button"
                onClick={onOpenStock}
                className="font-semibold text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap"
              >
                {isFr ? 'Ouvrir le Stock →' : 'فتح المخزون ←'}
              </button>
            )}
          </div>
        )}

        {/* Clean Underline Tabs */}
        <div className="border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
          {(
            [
              {
                key: 'profit',
                label: isFr
                  ? `Rentabilité Clients (${profitRows.length})`
                  : `أرباح الزبائن (${profitRows.length})`,
              },
              { key: 'overview', label: isFr ? 'Synthèse & Graphique' : 'الملخص والرسم البياني' },
              {
                key: 'income',
                label: isFr
                  ? `Recettes & Restes (${periodTickets.length})`
                  : `المداخيل والباقي (${periodTickets.length})`,
              },
              {
                key: 'expenses',
                label: isFr
                  ? `Dépenses (${periodExpenses.length})`
                  : `المخروج (${periodExpenses.length})`,
              },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-slate-900 text-slate-950 font-semibold'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab 0: Per-Client / Per-Ticket Profitability */}
        {activeTab === 'profit' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex bg-slate-200/70 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setProfitGroupMode('ticket')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    profitGroupMode === 'ticket' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {isFr ? 'Par intervention / fiche' : 'حسب كل ملف خدمة'}
                </button>
                <button
                  type="button"
                  onClick={() => setProfitGroupMode('client')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    profitGroupMode === 'client' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {isFr ? 'Regroupé par client' : 'مجمّع حسب الزبون'}
                </button>
              </div>
              <div className="text-xs text-slate-500">
                {isFr
                  ? 'Cliquez sur « + Coût » pour affecter des pièces ou frais à un client.'
                  : 'اضغط على « + تكلفة » لربط ثمن قطع الغيار أو مصاريف التصليح بأي زبون.'}
              </div>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
              {profitRows.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <div className="text-sm text-slate-500">
                    {profitStatusScope === 'delivered'
                      ? isFr
                        ? 'Aucun service terminé (Livré) sur cette période.'
                        : 'لا توجد خدمات منتهية (تم التسليم) خلال هذه الفترة.'
                      : isFr
                        ? 'Aucune intervention sur cette période.'
                        : 'لا توجد خدمات أو تصليحات مسجلة خلال هذه الفترة.'}
                  </div>
                  {profitStatusScope === 'delivered' && allProfitRows.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setProfitStatusScope('all')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      {isFr
                        ? `Voir toutes les fiches (${allProfitRows.length})`
                        : `عرض كل الملفات (${allProfitRows.length})`}
                    </button>
                  )}
                </div>
              ) : profitGroupMode === 'ticket' ? (
                <>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4 text-start">{isFr ? 'Réf. / Date' : 'المرجع / التاريخ'}</th>
                          <th className="py-3 px-3 text-start">{isFr ? 'Client / Appareil' : 'الزبون / الجهاز'}</th>
                          <th className="py-3 px-3 text-end">{isFr ? 'Prix service' : 'ثمن الخدمة'}</th>
                          <th className="py-3 px-3 text-end">{isFr ? 'Coût pièces / frais' : 'تكلفة القطع والمصاريف'}</th>
                          <th className="py-3 px-3 text-end">{isFr ? 'Bénéfice' : 'الربح'}</th>
                          <th className="py-3 px-3 text-end">{isFr ? 'Marge' : 'النسبة'}</th>
                          <th className="py-3 px-4 text-end">{isFr ? 'Action' : 'إجراء'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {profitRows.map((row) => {
                          const ticket = ticketByNumber.get(row.ticketNumber.toUpperCase());
                          return (
                            <tr key={row.id} className="hover:bg-slate-50/60">
                              <td className="py-3 px-4 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => ticket && onViewTicket(ticket)}
                                  dir="ltr"
                                  className="font-mono text-xs font-bold text-slate-900 hover:underline tabular-nums"
                                >
                                  {row.ticketNumber}
                                </button>
                                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                                    {row.date}
                                  </span>
                                  {row.status && (
                                    <span className={`text-[10px] font-semibold ${STATUS_META[row.status].colorClass}`}>
                                      · {isFr ? STATUS_META[row.status].fr : STATUS_META[row.status].ar}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <div className="font-medium text-slate-900">{row.clientName}</div>
                                <div className="text-xs text-slate-500">{row.deviceType}</div>
                              </td>
                              <td dir="ltr" className="py-3 px-3 font-mono text-xs font-semibold text-slate-900 text-end tabular-nums whitespace-nowrap">
                                {formatMoney(row.servicePrice, row.currency)}
                              </td>
                              <td dir="ltr" className="py-3 px-3 font-mono text-xs text-rose-700 text-end tabular-nums whitespace-nowrap">
                                <div className="font-semibold">{formatMoney(row.allocatedCost, row.currency)}</div>
                                {row.expenseCount > 0 && (
                                  <div className="text-[10px] text-slate-400">
                                    {row.expenseCount} {isFr ? 'frais' : 'مصروف'}
                                  </div>
                                )}
                              </td>
                              <td
                                dir="ltr"
                                className={`py-3 px-3 font-mono text-xs font-bold text-end tabular-nums whitespace-nowrap ${
                                  row.profit < 0 ? 'text-rose-700' : 'text-emerald-700'
                                }`}
                              >
                                {formatMoney(row.profit, row.currency)}
                              </td>
                              <td dir="ltr" className="py-3 px-3 font-mono text-xs text-slate-600 text-end tabular-nums whitespace-nowrap">
                                {row.marginPct === null ? '—' : `${row.marginPct}%`}
                              </td>
                              <td className="py-3 px-4 text-end whitespace-nowrap">
                                {ticket && (
                                  <button
                                    type="button"
                                    onClick={() => quickAssignCostToTicket(ticket)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    {isFr ? 'Coût' : 'تكلفة'}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-slate-200 bg-slate-50/90 font-mono text-xs font-bold tabular-nums">
                          <td colSpan={2} className="py-3 px-4 font-sans text-slate-900">
                            {profitStatusScope === 'delivered'
                              ? isFr
                                ? `Total services terminés (${activeServiceSummary.count})`
                                : `مجموع الخدمات المنتهية (${activeServiceSummary.count})`
                              : isFr
                                ? `Total services clients (${activeServiceSummary.count})`
                                : `مجموع خدمات الزبائن (${activeServiceSummary.count})`}
                          </td>
                          <td dir="ltr" className="py-3 px-3 text-end text-slate-950">
                            {formatMoney(activeServiceSummary.billed, currency)}
                          </td>
                          <td dir="ltr" className="py-3 px-3 text-end text-rose-700">
                            {formatMoney(activeServiceSummary.partsCost, currency)}
                          </td>
                          <td
                            dir="ltr"
                            className={`py-3 px-3 text-end ${
                              activeServiceSummary.profit < 0 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatMoney(activeServiceSummary.profit, currency)}
                          </td>
                          <td dir="ltr" className="py-3 px-3 text-end text-slate-700">
                            {activeServiceSummary.marginPct === null ? '—' : `${activeServiceSummary.marginPct}%`}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* Mobile cards */}
                  <div className="md:hidden divide-y divide-slate-100">
                    {profitRows.map((row) => {
                      const ticket = ticketByNumber.get(row.ticketNumber.toUpperCase());
                      const stMeta = row.status ? STATUS_META[row.status] : null;
                      return (
                        <div key={row.id} className="p-4 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-slate-950 truncate">{row.clientName}</div>
                              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                                <span dir="ltr" className="font-mono font-semibold text-slate-700">{row.ticketNumber}</span>
                                <span>· {row.deviceType}</span>
                                {stMeta && (
                                  <span className={`text-[10px] font-semibold ${stMeta.colorClass}`}>
                                    · {isFr ? stMeta.fr : stMeta.ar}
                                  </span>
                                )}
                              </div>
                            </div>
                            {ticket && (
                              <button
                                type="button"
                                onClick={() => quickAssignCostToTicket(ticket)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-800 bg-slate-100 rounded-lg shrink-0"
                              >
                                <Plus className="w-3 h-3" />
                                {isFr ? 'Coût' : 'تكلفة'}
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-2 pt-1 text-xs font-mono tabular-nums">
                            <div>
                              <div className="font-sans text-[10px] text-slate-400">{isFr ? 'Service' : 'الخدمة'}</div>
                              <div dir="ltr" className="font-semibold text-slate-900 rtl:text-right">{formatMoney(row.servicePrice, row.currency)}</div>
                            </div>
                            <div>
                              <div className="font-sans text-[10px] text-slate-400">{isFr ? 'Coût' : 'التكلفة'}</div>
                              <div dir="ltr" className="font-semibold text-rose-700 rtl:text-right">{formatMoney(row.allocatedCost, row.currency)}</div>
                            </div>
                            <div>
                              <div className="font-sans text-[10px] text-slate-400">{isFr ? 'Bénéfice' : 'الربح'}</div>
                              <div dir="ltr" className={`font-bold rtl:text-right ${row.profit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                {formatMoney(row.profit, row.currency)}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {/* Mobile Summary Footer */}
                    <div className="p-4 bg-slate-50/90 border-t-2 border-slate-200 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                        <span>
                          {profitStatusScope === 'delivered'
                            ? isFr
                              ? `Total services terminés (${activeServiceSummary.count})`
                              : `مجموع الخدمات المنتهية (${activeServiceSummary.count})`
                            : isFr
                              ? `Total services clients (${activeServiceSummary.count})`
                              : `مجموع خدمات الزبائن (${activeServiceSummary.count})`}
                        </span>
                        {activeServiceSummary.marginPct !== null && (
                          <span dir="ltr" className="font-mono text-slate-700 tabular-nums">
                            {activeServiceSummary.marginPct}%
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs font-mono font-bold tabular-nums">
                        <div>
                          <div className="font-sans text-[10px] font-medium text-slate-500">
                            {isFr ? 'Service' : 'الخدمة'}
                          </div>
                          <div dir="ltr" className="text-slate-950 rtl:text-right">
                            {formatMoney(activeServiceSummary.billed, currency)}
                          </div>
                        </div>
                        <div>
                          <div className="font-sans text-[10px] font-medium text-slate-500">
                            {isFr ? 'Pièces' : 'القطع'}
                          </div>
                          <div dir="ltr" className="text-rose-700 rtl:text-right">
                            {formatMoney(activeServiceSummary.partsCost, currency)}
                          </div>
                        </div>
                        <div>
                          <div className="font-sans text-[10px] font-medium text-slate-500">
                            {isFr ? 'Bénéfice' : 'الفائدة'}
                          </div>
                          <div
                            dir="ltr"
                            className={`rtl:text-right ${
                              activeServiceSummary.profit < 0 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatMoney(activeServiceSummary.profit, currency)}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                        <th className="py-3 px-4 text-start">{isFr ? 'Client' : 'الزبون'}</th>
                        <th className="py-3 px-3 text-center">{isFr ? 'Services' : 'العدد'}</th>
                        <th className="py-3 px-3 text-end">{isFr ? 'Total services' : 'إجمالي الخدمات'}</th>
                        <th className="py-3 px-3 text-end">{isFr ? 'Coût pièces / frais' : 'تكلفة القطع والمصاريف'}</th>
                        <th className="py-3 px-3 text-end">{isFr ? 'Bénéfice' : 'الربح'}</th>
                        <th className="py-3 px-4 text-end">{isFr ? 'Marge' : 'النسبة'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {groupedClientProfitRows.map((g) => (
                        <tr key={g.key} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{g.clientName}</div>
                            <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                              {g.latestDate}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-xs text-slate-600 tabular-nums">
                            {g.ticketCount}
                          </td>
                          <td dir="ltr" className="py-3 px-3 font-mono text-xs font-semibold text-slate-900 text-end tabular-nums whitespace-nowrap">
                            {formatMoney(g.servicePrice, g.currency)}
                          </td>
                          <td dir="ltr" className="py-3 px-3 font-mono text-xs text-rose-700 text-end tabular-nums whitespace-nowrap">
                            {formatMoney(g.allocatedCost, g.currency)}
                          </td>
                          <td
                            dir="ltr"
                            className={`py-3 px-3 font-mono text-xs font-bold text-end tabular-nums whitespace-nowrap ${
                              g.profit < 0 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatMoney(g.profit, g.currency)}
                          </td>
                          <td dir="ltr" className="py-3 px-4 font-mono text-xs text-slate-600 text-end tabular-nums whitespace-nowrap">
                            {g.marginPct === null ? '—' : `${g.marginPct}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Profit Bridge Footer Note */}
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono tabular-nums">
                <span className="text-slate-600">
                  <span className="font-sans">
                    {profitStatusScope === 'delivered'
                      ? isFr ? 'Montant final (terminés) :' : 'المبلغ النهائي (المنتهية):'
                      : isFr ? 'Montant services :' : 'ثمن الخدمات:'}
                  </span>{' '}
                  <strong dir="ltr" className="text-slate-950">
                    {formatMoney(activeServiceSummary.billed, currency)}
                  </strong>
                </span>
                <span className="text-slate-600">
                  <span className="font-sans">{isFr ? '− Pièces utilisées :' : '− قطع الغيار:'}</span>{' '}
                  <strong dir="ltr" className="text-rose-700">
                    {formatMoney(activeServiceSummary.partsCost, currency)}
                  </strong>
                </span>
                <span className="text-slate-900">
                  <span className="font-sans font-semibold">
                    {profitStatusScope === 'delivered'
                      ? isFr ? '= Bénéfice net (terminés) :' : '= صافي الفائدة (المنتهية):'
                      : isFr ? '= Bénéfice services :' : '= ربح الخدمات:'}
                  </span>{' '}
                  <strong dir="ltr" className={activeServiceSummary.profit < 0 ? 'text-rose-700' : 'text-emerald-700'}>
                    {formatMoney(activeServiceSummary.profit, currency)}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(true)}
                className="font-semibold text-blue-700 hover:underline whitespace-nowrap"
              >
                {isFr ? 'Télécharger ce bilan en PDF →' : 'تحميل هذا الكشف بصيغة PDF ←'}
              </button>
            </div>
          </div>
        )}

        {/* Tab 1: Overview & Cashflow Chart */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isFr
                      ? `Évolution mensuelle ${selectedYear}`
                      : `تطوّر المداخيل والمخروج خلال سنة ${selectedYear}`}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isFr
                      ? 'Cliquez sur un mois pour afficher ses détails.'
                      : 'اضغط على أي شهر لعرض تفاصيله وتحميل تقريره.'}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                    {isFr ? 'Encaissé' : 'المداخيل'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" />
                    {isFr ? 'Dépenses' : 'المخروج'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-1.5 sm:gap-2 items-end h-48 pt-2">
                {monthlyRows.map((row) => {
                  const incHeight = Math.max(row.collected > 0 ? 4 : 0, Math.round((row.collected / maxBarValue) * 100));
                  const expHeight = Math.max(row.expenses > 0 ? 4 : 0, Math.round((row.expenses / maxBarValue) * 100));
                  const isSelectedMonth = periodMode === 'month' && row.monthIndex === selectedMonth;
                  return (
                    <button
                      key={row.monthIndex}
                      type="button"
                      onClick={() => {
                        setPeriodMode('month');
                        setSelectedMonth(row.monthIndex);
                      }}
                      className={`h-full flex flex-col justify-end items-center gap-1 rounded-lg px-0.5 pt-1 transition-colors ${
                        isSelectedMonth ? 'bg-slate-100 ring-1 ring-slate-200' : 'hover:bg-slate-50'
                      }`}
                      title={`${isFr ? row.labelFr : row.labelAr} — ${formatMoney(row.net, currency)}`}
                    >
                      <div className="w-full flex-1 flex items-end justify-center gap-0.5 sm:gap-1">
                        <div
                          className="w-1.5 sm:w-2.5 bg-emerald-600 rounded-t-xs transition-all"
                          style={{ height: `${incHeight}%` }}
                        />
                        <div
                          className="w-1.5 sm:w-2.5 bg-rose-500 rounded-t-xs transition-all"
                          style={{ height: `${expHeight}%` }}
                        />
                      </div>
                      <span
                        className={`text-[10px] font-mono tabular-nums pb-1 ${
                          isSelectedMonth ? 'font-bold text-slate-950' : 'text-slate-400'
                        }`}
                      >
                        {String(row.monthIndex + 1).padStart(2, '0')}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="overflow-x-auto border-t border-slate-100 pt-4">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="text-slate-500 font-medium border-b border-slate-200">
                      <th className="py-2 text-start">{isFr ? 'Mois' : 'الشهر'}</th>
                      <th className="py-2 px-2 text-end">{isFr ? 'Encaissé' : 'المداخيل'}</th>
                      <th className="py-2 px-2 text-end">{isFr ? 'Reste' : 'الباقي'}</th>
                      <th className="py-2 px-2 text-end">{isFr ? 'Dépenses' : 'المخروج'}</th>
                      <th className="py-2 ps-2 text-end">{isFr ? 'Net' : 'الصافي'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {monthlyRows.map((row) => {
                      const isRowActive = periodMode === 'month' && row.monthIndex === selectedMonth;
                      return (
                        <tr
                          key={row.monthIndex}
                          onClick={() => {
                            setPeriodMode('month');
                            setSelectedMonth(row.monthIndex);
                          }}
                          className={`cursor-pointer transition-colors ${
                            isRowActive ? 'bg-slate-100/80 font-semibold' : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td className="py-2 font-sans text-slate-900">
                            {isFr ? row.labelFr : row.labelAr}
                          </td>
                          <td dir="ltr" className="py-2 px-2 text-end text-emerald-700">
                            {formatMoney(row.collected, currency)}
                          </td>
                          <td dir="ltr" className="py-2 px-2 text-end text-amber-700">
                            {formatMoney(row.balance, currency)}
                          </td>
                          <td dir="ltr" className="py-2 px-2 text-end text-rose-700">
                            {formatMoney(row.expenses, currency)}
                          </td>
                          <td
                            dir="ltr"
                            className={`py-2 ps-2 text-end font-semibold ${
                              row.net < 0 ? 'text-rose-700' : 'text-slate-900'
                            }`}
                          >
                            {formatMoney(row.net, currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-6 space-y-5">
              <h3 className="text-sm font-bold text-slate-900">
                {isFr ? 'Dépenses par catégorie' : 'توزيع المخروج حسب الصنف'}
              </h3>

              {expensesByCategory.length === 0 ? (
                <p className="text-xs text-slate-500 leading-relaxed">
                  {isFr
                    ? 'Aucune dépense enregistrée sur cette période. Utilisez le formulaire ci-dessus pour suivre le gaz, les pièces et le transport.'
                    : 'لا توجد مصاريف مسجلة في هذه الفترة. استعمل النموذج أعلاه لتسجيل الغاز وقطع الغيار والوقود.'}
                </p>
              ) : (
                <div className="space-y-4">
                  {expensesByCategory.map((row) => (
                    <div key={row.cat} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">
                          {isFr
                            ? EXPENSE_CATEGORY_LABELS[row.cat].fr
                            : EXPENSE_CATEGORY_LABELS[row.cat].ar}
                        </span>
                        <span dir="ltr" className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatMoney(row.total, currency)}
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-rose-600 rounded-full"
                          style={{ width: `${Math.round((row.total / maxExpCatValue) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-5 border-t border-slate-100 space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span>{isFr ? 'Taux d’encaissement' : 'نسبة التحصيل'}</span>
                  <span dir="ltr" className="font-mono font-semibold text-slate-900 tabular-nums">
                    {totals.billed > 0 ? `${Math.round((totals.collected / totals.billed) * 100)}%` : '—'}
                  </span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full"
                    style={{
                      width: `${totals.billed > 0 ? Math.min(100, Math.round((totals.collected / totals.billed) * 100)) : 0}%`,
                    }}
                  />
                </div>
              </div>
            </section>
          </div>
        )}

        {/* Tab 2: Income & Balances */}
        {activeTab === 'income' && (
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            {periodTickets.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                {isFr ? 'Aucune intervention enregistrée sur cette période.' : 'لا توجد ملفات خلال هذه الفترة.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4 text-start">{isFr ? 'Réf. / Date' : 'المرجع / التاريخ'}</th>
                      <th className="py-3 px-3 text-start">{isFr ? 'Client' : 'الزبون'}</th>
                      <th className="py-3 px-3 text-end">{isFr ? 'Total' : 'الإجمالي'}</th>
                      <th className="py-3 px-3 text-end">{isFr ? 'Encaissé' : 'المدفوع'}</th>
                      <th className="py-3 px-3 text-end">{isFr ? 'Reste' : 'الباقي'}</th>
                      <th className="py-3 px-4 text-end">{isFr ? 'Action' : 'إجراء'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {periodTickets.map((t) => {
                      const paid = Math.min(t.estimatedCost || 0, t.depositPaid || 0);
                      const rest = Math.max(0, (t.estimatedCost || 0) - (t.depositPaid || 0));
                      return (
                        <tr key={t.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onViewTicket(t)}
                              dir="ltr"
                              className="font-mono text-xs font-bold text-slate-900 hover:underline tabular-nums"
                            >
                              {t.ticketNumber}
                            </button>
                            <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                              {t.receivedDate}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-900">{t.clientName}</div>
                            <div className="text-xs text-slate-500">{t.deviceType}</div>
                          </td>
                          <td dir="ltr" className="py-3 px-3 font-mono text-xs text-end tabular-nums whitespace-nowrap">
                            {formatMoney(t.estimatedCost, t.currency)}
                          </td>
                          <td dir="ltr" className="py-3 px-3 font-mono text-xs font-semibold text-emerald-700 text-end tabular-nums whitespace-nowrap">
                            {formatMoney(paid, t.currency)}
                          </td>
                          <td
                            dir="ltr"
                            className={`py-3 px-3 font-mono text-xs font-semibold text-end tabular-nums whitespace-nowrap ${
                              rest > 0 ? 'text-amber-700' : 'text-slate-400'
                            }`}
                          >
                            {formatMoney(rest, t.currency)}
                          </td>
                          <td className="py-3 px-4 text-end whitespace-nowrap">
                            {rest === 0 ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {isFr ? 'Soldé' : 'مدفوع'}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={collectingId === t.id}
                                onClick={() => handleCollect(t)}
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors"
                              >
                                {collectingId === t.id
                                  ? '...'
                                  : isFr
                                    ? 'Encaisser'
                                    : 'تحصيل الباقي'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Expenses List */}
        {activeTab === 'expenses' && (
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            {periodExpenses.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                {isFr ? 'Aucune dépense sur cette période.' : 'لا توجد مصاريف مسجلة في هذه الفترة.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4 text-start">{isFr ? 'Date' : 'التاريخ'}</th>
                      <th className="py-3 px-3 text-start">{isFr ? 'Catégorie' : 'الصنف'}</th>
                      <th className="py-3 px-3 text-start">{isFr ? 'Libellé' : 'البيان'}</th>
                      <th className="py-3 px-3 text-end">{isFr ? 'Montant' : 'المبلغ'}</th>
                      <th className="py-3 px-4 text-end">{isFr ? 'Actions' : 'إجراءات'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {periodExpenses.map((ex) => {
                      const linkedRef = extractLinkedTicketNumber(ex.note || '');
                      const fromStock = isStockAllocationNote(ex.note || '');
                      const autoStockSup = isAutoStockOrSupplierExpense(ex.label, ex.note);
                      const isNonCaisse = fromStock || autoStockSup;
                      const linkedTicket = linkedRef ? ticketByNumber.get(linkedRef.toUpperCase()) : undefined;
                      const cleanNote = stripTicketRefFromNote(ex.note || '');
                      return (
                        <tr key={ex.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                            {ex.date}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                            <div>{isFr ? EXPENSE_CATEGORY_LABELS[ex.category].fr : EXPENSE_CATEGORY_LABELS[ex.category].ar}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                              {linkedRef ? (
                                <button
                                  type="button"
                                  onClick={() => linkedTicket && onViewTicket(linkedTicket)}
                                  className="text-[10px] font-mono font-semibold text-blue-700 hover:underline"
                                >
                                  {linkedRef}{linkedTicket ? ` · ${linkedTicket.clientName}` : ''}
                                </button>
                              ) : !autoStockSup ? (
                                <span className="text-[10px] text-slate-400">
                                  {isFr ? 'Général' : 'عام'}
                                </span>
                              ) : null}
                              {fromStock && (
                                <span className="text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                                  {isFr ? 'Stock' : 'من المخزون'}
                                </span>
                              )}
                              {autoStockSup && (
                                <span className="text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                                  {isFr ? 'Stock / Fournisseur · hors caisse' : 'مخزون / مورد · خارج الصندوق'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-900">{ex.label}</div>
                            {cleanNote && <div className="text-xs text-slate-500">{cleanNote}</div>}
                          </td>
                          <td
                            dir="ltr"
                            className={`py-3 px-3 font-mono text-xs font-bold text-end tabular-nums whitespace-nowrap ${
                              isNonCaisse ? 'text-slate-500' : 'text-rose-700'
                            }`}
                          >
                            {formatMoney(ex.amount, ex.currency)}
                          </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditExpense(ex)}
                              aria-label={isFr ? 'Modifier' : 'تعديل'}
                              title={isFr ? 'Modifier' : 'تعديل'}
                              className="p-1.5 text-slate-500 hover:text-slate-950 hover:bg-slate-100 rounded-lg transition-colors"
                            >
                              <SquarePen className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteExpense(ex.id)}
                              aria-label={isFr ? 'Supprimer' : 'حذف'}
                              title={isFr ? 'Supprimer' : 'حذف'}
                              className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {showReportModal && (
        <FinancialReportModal
          periodMode={periodMode}
          periodLabel={periodLabel}
          periodFileSlug={periodFileSlug}
          business={business}
          currency={currency}
          uiLang={uiLang}
          totals={{
            billed: activeServiceSummary.billed,
            collected: activeServiceSummary.collected,
            balance: activeServiceSummary.balance,
            expenses: totals.expenses,
            allocatedCost: activeServiceSummary.partsCost,
            generalExpenses: totals.generalExpenses,
            serviceProfit: activeServiceSummary.profit,
            netProfitBilled: Number((activeServiceSummary.profit - totals.generalExpenses).toFixed(2)),
            net: totals.net,
          }}
          monthlyRows={monthlyRows}
          profitRows={profitRows}
          tickets={periodTickets}
          expenses={periodExpenses}
          expenseCategoryLabels={EXPENSE_CATEGORY_LABELS}
          onClose={() => setShowReportModal(false)}
        />
      )}
    </div>
  );
}
