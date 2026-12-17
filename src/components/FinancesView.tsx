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
import { ALLOWED_EXPENSE_CATEGORIES, REGEX_PATTERNS, formatCurrencyCode, formatMoney } from '../lib/validation';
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
import { FinancialReportModal, type MonthlyBreakdownRow } from './FinancialReportModal';

export interface FinanceStockSyncPayload {
  existingItem?: InventoryItemRecord;
  deltaQty: number;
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
  onOpenStock,
}: FinancesViewProps) {
  const isFr = uiLang === 'fr';
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const [periodMode, setPeriodMode] = useState<'month' | 'year' | 'all'>('month');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth); // 0..11
  const [activeTab, setActiveTab] = useState<'overview' | 'income' | 'expenses'>('overview');
  const [showReportModal, setShowReportModal] = useState(false);

  // Add / Edit Expense form state
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('gaz');
  const [expLabel, setExpLabel] = useState('');
  const [expAmount, setExpAmount] = useState<string>('');
  const [expNote, setExpNote] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'expDate' | 'expLabel' | 'expAmount' | 'stockAddQty', string>>
  >({});
  const [collectingId, setCollectingId] = useState<string | null>(null);

  // Optional Finance -> Stock bidirectional sync state
  const [syncToStock, setSyncToStock] = useState(false);
  const [stockTargetId, setStockTargetId] = useState<string>('__new__');
  const [stockAddQty, setStockAddQty] = useState<number>(1);
  const [stockSalePrice, setStockSalePrice] = useState<string>('');
  const [stockUnit, setStockUnit] = useState<InventoryUnit>('pcs');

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
        .sort((a, b) => (b.receivedDate || '').localeCompare(a.receivedDate || '')),
    [tickets, periodPrefix],
  );

  const periodExpenses = useMemo(
    () =>
      expenses
        .filter((e) => (periodPrefix ? (e.date || '').startsWith(periodPrefix) : true))
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [expenses, periodPrefix],
  );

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
    const totalExpenses = periodExpenses.reduce((s, e) => s + (e.amount || 0), 0);
    const net = collected - totalExpenses;
    const unpaidCount = periodTickets.filter(
      (t) => Math.max(0, (t.estimatedCost || 0) - (t.depositPaid || 0)) > 0,
    ).length;
    return { billed, collected, balance, expenses: totalExpenses, net, unpaidCount };
  }, [periodTickets, periodExpenses]);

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
      const expSum = mExpenses.reduce((s, e) => s + (e.amount || 0), 0);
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
    setExpDate(new Date().toISOString().slice(0, 10));
    setExpCategory('gaz');
    setExpLabel('');
    setExpAmount('');
    setExpNote('');
    setSyncToStock(false);
    setStockTargetId('__new__');
    setStockAddQty(1);
    setStockSalePrice('');
    setStockUnit('pcs');
  };

  const startEditExpense = (ex: ExpenseEntryRecord) => {
    setFormError('');
    setFieldErrors({});
    setEditingExpenseId(ex.id);
    setExpDate(ex.date);
    setExpCategory(ex.category);
    setExpLabel(ex.label);
    setExpAmount(String(ex.amount));
    setExpNote(ex.note || '');
    setSyncToStock(false);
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
      const payload: ExpenseEntryData = {
        ownerId,
        date: expDate,
        category: expCategory,
        label: expLabel.trim(),
        amount: numericAmount,
        currency,
        note: expNote.trim(),
      };
      if (editingExpenseId) {
        await onUpdateExpense(editingExpenseId, payload);
      } else {
        await onAddExpense(payload);
        if (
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
            await onSyncStockFromExpense({
              existingItem,
              deltaQty: stockAddQty,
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
    } catch {
      setFormError(
        isFr
          ? 'Impossible d’enregistrer la dépense. Vérifiez votre connexion et réessayez.'
          : 'تعذر حفظ المصروف. تأكد من الاتصال بالإنترنت وأعد المحاولة.',
      );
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
    const header = ['Type', 'Date', 'Ref/Categorie', 'Client/Libelle', 'Total', 'Encaisse/Sortie', 'Reste', 'Devise'];
    const rows: string[][] = [header];
    for (const t of periodTickets) {
      const paid = Math.min(t.estimatedCost || 0, t.depositPaid || 0);
      const rest = Math.max(0, (t.estimatedCost || 0) - (t.depositPaid || 0));
      rows.push([
        'RECETTE',
        t.receivedDate,
        t.ticketNumber,
        t.clientName,
        String(t.estimatedCost || 0),
        String(paid),
        String(rest),
        t.currency,
      ]);
    }
    for (const ex of periodExpenses) {
      rows.push([
        'DEPENSE',
        ex.date,
        ex.category,
        ex.label,
        String(ex.amount),
        String(ex.amount),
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
          <div className="flex items-center gap-2 shrink-0">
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

        {/* Executive 4-Column KPI Strip */}
        <div className="bg-white border border-slate-200/90 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200/80 rtl:divide-x-reverse overflow-hidden shadow-2xs">
          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">
              {isFr ? 'Revenus encaissés' : 'المداخيل المحصّلة'}
            </div>
            <div
              dir="ltr"
              className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1.5 rtl:text-right"
            >
              {formatMoney(totals.collected, currency)}
            </div>
            <div dir="ltr" className="text-xs font-mono text-slate-400 tabular-nums mt-1 rtl:text-right">
              {isFr ? 'Facturé :' : 'المفوتر:'} {formatMoney(totals.billed, currency)}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">
              {isFr ? 'Reste à percevoir' : 'الباقي عند الزبائن'}
            </div>
            <div
              dir="ltr"
              className="font-mono text-2xl font-bold text-amber-700 tabular-nums mt-1.5 rtl:text-right"
            >
              {formatMoney(totals.balance, currency)}
            </div>
            <div className="text-xs text-slate-400 mt-1 tabular-nums">
              {totals.unpaidCount} {isFr ? 'fiche(s) en attente' : 'ملف غير مدفوع بالكامل'}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">
              {isFr ? 'Dépenses (sorties)' : 'المخروج والمصاريف'}
            </div>
            <div
              dir="ltr"
              className="font-mono text-2xl font-bold text-rose-700 tabular-nums mt-1.5 rtl:text-right"
            >
              {formatMoney(totals.expenses, currency)}
            </div>
            <div className="text-xs text-slate-400 mt-1 tabular-nums">
              {periodExpenses.length} {isFr ? 'opération(s)' : 'عملية مسجلة'}
            </div>
          </div>

          <div className="p-5 bg-slate-900 text-white">
            <div className="text-xs font-medium text-slate-300">
              {isFr ? 'Bénéfice net (caisse)' : 'الصافي (المداخيل − المخروج)'}
            </div>
            <div
              dir="ltr"
              className={`font-mono text-2xl font-bold tabular-nums mt-1.5 rtl:text-right ${
                totals.net < 0 ? 'text-rose-300' : 'text-white'
              }`}
            >
              {formatMoney(totals.net, currency)}
            </div>
            <div className="text-xs text-slate-400 mt-1 tabular-nums">
              {periodTickets.length} {isFr ? 'intervention(s)' : 'ملف في الفترة'}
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

          {!editingExpenseId && isStockEligibleCategory && onSyncStockFromExpense && (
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
                    {periodExpenses.map((ex) => (
                      <tr key={ex.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {ex.date}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                          {isFr ? EXPENSE_CATEGORY_LABELS[ex.category].fr : EXPENSE_CATEGORY_LABELS[ex.category].ar}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900">{ex.label}</div>
                          {ex.note && <div className="text-xs text-slate-500">{ex.note}</div>}
                        </td>
                        <td dir="ltr" className="py-3 px-3 font-mono text-xs font-bold text-rose-700 text-end tabular-nums whitespace-nowrap">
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
                    ))}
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
            billed: totals.billed,
            collected: totals.collected,
            balance: totals.balance,
            expenses: totals.expenses,
            net: totals.net,
          }}
          monthlyRows={monthlyRows}
          tickets={periodTickets}
          expenses={periodExpenses}
          expenseCategoryLabels={EXPENSE_CATEGORY_LABELS}
          onClose={() => setShowReportModal(false)}
        />
      )}
    </div>
  );
}
