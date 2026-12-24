import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CalendarDays,
  ClipboardList,
  CloudUpload,
  FileSignature,
  FileSpreadsheet,
  Package,
  Plus,
  QrCode,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import {
  type BackupMetaState,
  getDaysSinceLastBackup,
  shouldShowBackupReminder,
} from '../lib/backupMeta';
import { getFriendlyWriteErrorMessage } from '../lib/firebase';
import { STATUS_META } from '../lib/i18n';
import {
  addDaysToIsoDate,
  compareTicketsNewestFirst,
  formatCurrencyCode,
  formatMoney,
  getLocalIsoDate,
  isExcludedFromCaisse,
} from '../lib/validation';
import type {
  AppointmentRecord,
  CurrencyCode,
  ExpenseEntryRecord,
  InventoryItemRecord,
  MaintenanceContractRecord,
  ServiceTicketRecord,
  SupplierPurchaseRecord,
  UiLang,
  WorkspaceView,
} from '../types';

interface DashboardViewProps {
  companyName: string;
  currency: CurrencyCode;
  uiLang: UiLang;
  tickets: ServiceTicketRecord[];
  expenses: ExpenseEntryRecord[];
  inventory: InventoryItemRecord[];
  contracts: MaintenanceContractRecord[];
  appointments: AppointmentRecord[];
  supplierPurchases: SupplierPurchaseRecord[];
  onNavigate: (view: WorkspaceView) => void;
  onNewTicket: () => void;
  onOpenNewPurchase: () => void;
  onOpenUnpaidSuppliers: () => void;
  onViewTicket: (ticket: ServiceTicketRecord) => void;
  onCollectTicketBalance: (ticket: ServiceTicketRecord) => Promise<void>;
  onPaySupplierPurchase: (
    purchase: SupplierPurchaseRecord,
    addPaymentAmount: number,
    note?: string,
  ) => Promise<void>;
  onRecordExpense?: (data: {
    date: string;
    category: 'pieces';
    label: string;
    amount: number;
    currency: CurrencyCode;
    note: string;
  }) => Promise<void>;
  backupMeta?: BackupMetaState;
  onOpenBackup?: () => void;
  onSnoozeBackup?: () => void;
}

const MONTH_LABELS_FR = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
const MONTH_LABELS_AR = ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function getLastSixMonths(): { key: string; labelFr: string; labelAr: string }[] {
  const out: { key: string; labelFr: string; labelAr: string }[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i -= 1) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    out.push({
      key,
      labelFr: MONTH_LABELS_FR[dt.getMonth()],
      labelAr: MONTH_LABELS_AR[dt.getMonth()],
    });
  }
  return out;
}

export function DashboardView({
  companyName,
  currency,
  uiLang,
  tickets,
  expenses,
  inventory,
  contracts,
  appointments,
  supplierPurchases,
  onNavigate,
  onNewTicket,
  onOpenNewPurchase,
  onOpenUnpaidSuppliers,
  onViewTicket,
  onCollectTicketBalance,
  onPaySupplierPurchase,
  onRecordExpense,
  backupMeta,
  onOpenBackup,
  onSnoozeBackup,
}: DashboardViewProps) {
  const isFr = uiLang === 'fr';
  const today = getLocalIsoDate();
  const currentMonth = today.slice(0, 7);
  const in14Days = addDaysToIsoDate(today, 14) || today;

  // Quick pay supplier modal from Dashboard
  const [payTarget, setPayTarget] = useState<SupplierPurchaseRecord | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payRecordExpense, setPayRecordExpense] = useState(true);
  const [payError, setPayError] = useState('');
  const [paying, setPaying] = useState(false);

  const formattedDate = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(isFr ? 'fr-FR' : 'ar-DZ', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date());
    } catch {
      return today;
    }
  }, [isFr, today]);

  const metrics = useMemo(() => {
    let monthCollected = 0;
    let monthExpenses = 0;
    let clientReceivable = 0;
    let activeTickets = 0;
    let readyTickets = 0;
    let supplierDue = 0;
    let supplierUnpaidCount = 0;

    for (const tk of tickets) {
      if ((tk.receivedDate || '').startsWith(currentMonth)) {
        monthCollected += Number(tk.depositPaid || 0);
      }
      if (tk.status !== 'unrepairable') {
        const balance = Math.max(0, Number(tk.estimatedCost || 0) - Number(tk.depositPaid || 0));
        clientReceivable += balance;
      }
      if (tk.status !== 'delivered' && tk.status !== 'unrepairable') {
        activeTickets += 1;
      }
      if (tk.status === 'ready') {
        readyTickets += 1;
      }
    }

    for (const ex of expenses) {
      if (isExcludedFromCaisse(ex)) continue;
      if ((ex.date || '').startsWith(currentMonth)) {
        monthExpenses += Number(ex.amount || 0);
      }
    }

    for (const sp of supplierPurchases) {
      if (sp.paymentStatus !== 'paid') {
        const due = Math.max(0, Number(sp.totalAmount || 0) - Number(sp.paidAmount || 0));
        supplierDue += due;
        supplierUnpaidCount += 1;
      }
    }

    const lowStockItems = inventory.filter((it) => it.quantity <= it.minThreshold);
    const todayAppts = appointments.filter(
      (a) => a.date === today && a.status !== 'done' && a.status !== 'cancelled',
    );
    const dueContracts = contracts.filter(
      (c) => c.status === 'active' && c.nextVisitDate && c.nextVisitDate <= in14Days,
    );

    return {
      monthCollected: Number(monthCollected.toFixed(2)),
      monthExpenses: Number(monthExpenses.toFixed(2)),
      monthNet: Number((monthCollected - monthExpenses).toFixed(2)),
      clientReceivable: Number(clientReceivable.toFixed(2)),
      activeTickets,
      readyTickets,
      supplierDue: Number(supplierDue.toFixed(2)),
      supplierUnpaidCount,
      lowStockItems,
      todayAppts,
      dueContracts,
    };
  }, [tickets, expenses, supplierPurchases, inventory, appointments, contracts, currentMonth, today, in14Days]);

  const recentTickets = useMemo(() => {
    return [...tickets].sort(compareTicketsNewestFirst).slice(0, 6);
  }, [tickets]);

  const unpaidPurchases = useMemo(
    () =>
      supplierPurchases
        .filter((p) => p.paymentStatus !== 'paid')
        .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
        .slice(0, 5),
    [supplierPurchases],
  );

  const cashflowSeries = useMemo(() => {
    const months = getLastSixMonths();
    const map = new Map<string, { income: number; expense: number }>();
    for (const m of months) map.set(m.key, { income: 0, expense: 0 });
    for (const tk of tickets) {
      const mk = (tk.receivedDate || '').slice(0, 7);
      const bucket = map.get(mk);
      if (bucket) bucket.income += Number(tk.depositPaid || 0);
    }
    for (const ex of expenses) {
      if (isExcludedFromCaisse(ex)) continue;
      const mk = (ex.date || '').slice(0, 7);
      const bucket = map.get(mk);
      if (bucket) bucket.expense += Number(ex.amount || 0);
    }
    const rows = months.map((m) => {
      const b = map.get(m.key) ?? { income: 0, expense: 0 };
      return {
        ...m,
        income: Number(b.income.toFixed(2)),
        expense: Number(b.expense.toFixed(2)),
      };
    });
    const maxVal = Math.max(
      1,
      ...rows.map((r) => Math.max(r.income, r.expense)),
    );
    return { rows, maxVal };
  }, [tickets, expenses]);

  const openQuickPay = (p: SupplierPurchaseRecord) => {
    const remaining = Math.max(0, Number((p.totalAmount - p.paidAmount).toFixed(2)));
    setPayTarget(p);
    setPayAmount(remaining);
    setPayRecordExpense(true);
    setPayError('');
  };

  const handleConfirmQuickPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const remaining = Math.max(0, Number((payTarget.totalAmount - payTarget.paidAmount).toFixed(2)));
    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      setPayError(isFr ? 'Montant invalide.' : 'يرجى إدخال مبلغ صحيح.');
      return;
    }
    const amount = Math.min(remaining, Number(payAmount.toFixed(2)));
    setPaying(true);
    setPayError('');
    try {
      await onPaySupplierPurchase(payTarget, amount);
      if (payRecordExpense && onRecordExpense && amount > 0) {
        await onRecordExpense({
          date: today,
          category: 'pieces',
          label: `${isFr ? 'Règlement' : 'تسديد مورد'}: ${payTarget.supplierName} — ${payTarget.partName}`.slice(
            0,
            100,
          ),
          amount,
          currency: payTarget.currency,
          note: (payTarget.invoiceRef || '').slice(0, 200),
        });
      }
      setPayTarget(null);
    } catch (err) {
      setPayError(getFriendlyWriteErrorMessage(err, uiLang));
    } finally {
      setPaying(false);
    }
  };

  const hasAlerts =
    metrics.lowStockItems.length > 0 ||
    metrics.todayAppts.length > 0 ||
    metrics.dueContracts.length > 0;

  return (
    <div className="space-y-6">
      {/* Header Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500 capitalize">{formattedDate}</p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 mt-0.5">
            {isFr ? 'Tableau de bord' : 'لوحة التحكم'}
            {companyName ? (
              <span className="text-slate-400 font-medium text-lg ms-2">· {companyName}</span>
            ) : null}
          </h1>
        </div>
        <button
          type="button"
          onClick={onNewTicket}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {isFr ? 'Nouvelle fiche' : 'بطاقة جديدة'}
        </button>
      </div>

      {/* Smart Backup Reminder Banner */}
      {backupMeta && shouldShowBackupReminder(backupMeta, tickets.length > 0) && (() => {
        const daysAgo = getDaysSinceLastBackup(backupMeta);
        return (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200/90 text-amber-950">
            <div className="flex items-start gap-2.5 min-w-0">
              <CloudUpload className="w-4.5 h-4.5 text-amber-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-bold">
                  {daysAgo === null
                    ? isFr
                      ? 'Pensez à effectuer votre première sauvegarde Drive'
                      : 'تذكير: لم تحفظ أي نسخة احتياطية على Google Drive بعد'
                    : isFr
                      ? `Dernière sauvegarde il y a ${daysAgo} jour(s)`
                      : `آخر نسخة احتياطية كانت منذ ${daysAgo} يوم`}
                </div>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  {isFr
                    ? 'Protégez vos fiches, finances et clients en enregistrant une archive sur Google Drive ou en JSON.'
                    : 'احفظ بيانات التذاكر والمالية والزبائن بأمان عبر نسخة احتياطية على Google Drive أو JSON.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onOpenBackup && (
                <button
                  type="button"
                  onClick={onOpenBackup}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg whitespace-nowrap transition-colors"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  {isFr ? 'Sauvegarder' : 'نسخ احتياطي الآن'}
                </button>
              )}
              {onSnoozeBackup && (
                <button
                  type="button"
                  onClick={onSnoozeBackup}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap"
                >
                  {isFr ? 'Plus tard' : 'لاحقاً (24س)'}
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Quick Actions Strip */}
      <div className="flex sm:flex-wrap items-center gap-2 overflow-x-auto pb-1 sm:pb-0 -mx-1 px-1">
        <button
          type="button"
          onClick={onOpenNewPurchase}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
        >
          <Truck className="w-3.5 h-3.5 text-slate-600" />
          {isFr ? 'Achat fournisseur' : 'شراء من مورد'}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
        >
          <Package className="w-3.5 h-3.5 text-slate-600" />
          {isFr ? 'Stock & Vente' : 'المخزون والبيع'}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('quotes')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-slate-600" />
          {isFr ? 'Devis PDF' : 'عروض الأسعار'}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
        >
          <Wallet className="w-3.5 h-3.5 text-slate-600" />
          {isFr ? 'Finances' : 'المالية والصندوق'}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('agenda')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
        >
          <CalendarDays className="w-3.5 h-3.5 text-slate-600" />
          {isFr ? 'Agenda' : 'المواعيد'}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('scanner')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
        >
          <QrCode className="w-3.5 h-3.5 text-slate-600" />
          {isFr ? 'Scanner QR' : 'مسح QR'}
        </button>
      </div>

      {/* 4 Flat KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="text-start bg-white border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-500">
            <span className="truncate">{isFr ? 'Encaissé ce mois' : 'المداخيل هذا الشهر'}</span>
            <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0" />
          </div>
          <div dir="ltr" className="font-mono text-lg sm:text-2xl font-bold text-slate-950 tabular-nums mt-1.5 sm:mt-2 rtl:text-right break-words">
            {formatMoney(metrics.monthCollected, currency)}
          </div>
          <div className="text-[11px] mt-1 font-mono tabular-nums text-slate-500">
            {isFr ? 'Net:' : 'الصافي:'}{' '}
            <span className={metrics.monthNet >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
              {formatMoney(metrics.monthNet, currency)}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tickets')}
          className="text-start bg-white border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-500">
            <span className="truncate">{isFr ? 'Reste clients' : 'باقي عند الزبائن'}</span>
            <Banknote className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0" />
          </div>
          <div
            dir="ltr"
            className={`font-mono text-lg sm:text-2xl font-bold tabular-nums mt-1.5 sm:mt-2 rtl:text-right break-words ${
              metrics.clientReceivable > 0 ? 'text-blue-700' : 'text-slate-950'
            }`}
          >
            {formatMoney(metrics.clientReceivable, currency)}
          </div>
          <div className="text-[11px] mt-1 text-slate-500 truncate">
            {isFr ? 'À encaisser sur les fiches' : 'مبالغ متبقية للتحصيل'}
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenUnpaidSuppliers}
          className="text-start bg-white border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-500">
            <span className="truncate">{isFr ? 'Dû fournisseurs' : 'مستحقات الموردين'}</span>
            <Truck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0" />
          </div>
          <div
            dir="ltr"
            className={`font-mono text-lg sm:text-2xl font-bold tabular-nums mt-1.5 sm:mt-2 rtl:text-right break-words ${
              metrics.supplierDue > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {formatMoney(metrics.supplierDue, currency)}
          </div>
          <div className="text-[11px] mt-1 font-mono tabular-nums text-slate-500 truncate">
            {metrics.supplierUnpaidCount > 0
              ? isFr
                ? `${metrics.supplierUnpaidCount} facture(s) impayée(s)`
                : `${metrics.supplierUnpaidCount} فاتورة غير مسدّدة`
              : isFr
                ? 'Tout est réglé'
                : 'كل الفواتير مدفوعة'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tickets')}
          className="text-start bg-white border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-500">
            <span className="truncate">{isFr ? 'Fiches actives' : 'البطاقات المفتوحة'}</span>
            <ClipboardList className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0" />
          </div>
          <div className="font-mono text-lg sm:text-2xl font-bold text-slate-950 tabular-nums mt-1.5 sm:mt-2">
            {metrics.activeTickets}
          </div>
          <div className="text-[11px] mt-1 text-slate-500 font-mono tabular-nums truncate">
            {metrics.readyTickets} {isFr ? 'prête(s)' : 'جاهزة'} · {metrics.lowStockItems.length}{' '}
            {isFr ? 'stock bas' : 'نقص مخزون'}
          </div>
        </button>
      </div>

      {/* Main 12-Col Operational Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Recent Active Tickets (7 cols) */}
        <section className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-950">
              {isFr ? 'Fiches en cours & récentes' : 'أحدث التذاكر وقيد الصيانة'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tickets')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-950"
            >
              {isFr ? 'Voir tout' : 'عرض الكل'}
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          </div>

          {recentTickets.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <p className="text-xs text-slate-500">
                {isFr ? 'Aucune fiche enregistrée pour le moment.' : 'لا توجد بطاقات متابعة مسجلة بعد.'}
              </p>
              <button
                type="button"
                onClick={onNewTicket}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl"
              >
                <Plus className="w-3.5 h-3.5" />
                {isFr ? 'Créer une fiche' : 'إنشاء أول بطاقة'}
              </button>
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {recentTickets.map((tk) => {
                  const balance =
                    tk.status === 'unrepairable'
                      ? 0
                      : Math.max(0, Number(tk.estimatedCost || 0) - Number(tk.depositPaid || 0));
                  const stMeta = STATUS_META[tk.status];
                  return (
                    <div
                      key={tk.id}
                      onClick={() => onViewTicket(tk)}
                      className="p-3.5 space-y-2 active:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-950 truncate">{tk.clientName}</div>
                          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5 mt-0.5">
                            <span dir="ltr" className="font-mono font-semibold text-slate-700">{tk.ticketNumber}</span>
                            <span className="truncate">· {tk.deviceType}</span>
                          </div>
                        </div>
                        <span className={`text-[11px] font-semibold shrink-0 ${stMeta.colorClass}`}>
                          {isFr ? stMeta.fr : stMeta.ar}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span
                          dir="ltr"
                          className={`text-xs font-mono font-bold tabular-nums ${
                            balance > 0 ? 'text-slate-950' : 'text-emerald-700'
                          }`}
                        >
                          {balance > 0 ? formatMoney(balance, tk.currency) : isFr ? 'Soldé' : 'مدفوع'}
                        </span>
                        {balance > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCollectTicketBalance(tk);
                            }}
                            className="px-3 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                          >
                            {isFr ? 'Encaisser' : 'تحصيل'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                <thead className="bg-slate-50/70 border-b border-slate-100 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 text-start font-semibold">{isFr ? 'N° Fiche' : 'الرقم'}</th>
                    <th className="py-2.5 px-3 text-start font-semibold">{isFr ? 'Client / Appareil' : 'الزبون / الجهاز'}</th>
                    <th className="py-2.5 px-3 text-start font-semibold">{isFr ? 'Statut' : 'الحالة'}</th>
                    <th className="py-2.5 px-4 text-end font-semibold">{isFr ? 'Reste' : 'الباقي'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentTickets.map((tk) => {
                    const balance =
                      tk.status === 'unrepairable'
                        ? 0
                        : Math.max(0, Number(tk.estimatedCost || 0) - Number(tk.depositPaid || 0));
                    const stMeta = STATUS_META[tk.status];
                    return (
                      <tr
                        key={tk.id}
                        onClick={() => onViewTicket(tk)}
                        className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {tk.ticketNumber}
                        </td>
                        <td className="py-3 px-3 min-w-[140px]">
                          <div className="font-semibold text-slate-950 truncate">{tk.clientName}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {tk.deviceType}
                            {tk.deviceBrand ? ` · ${tk.deviceBrand}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={`font-semibold ${stMeta.colorClass}`}>
                            {isFr ? stMeta.fr : stMeta.ar}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-end">
                          <div className="inline-flex items-center gap-2">
                            <span
                              dir="ltr"
                              className={`font-mono font-semibold tabular-nums ${
                                balance > 0 ? 'text-slate-950' : 'text-emerald-700'
                              }`}
                            >
                              {balance > 0 ? formatMoney(balance, tk.currency) : isFr ? 'Soldé' : 'مدفوع'}
                            </span>
                            {balance > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCollectTicketBalance(tk);
                                }}
                                className="px-2 py-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                              >
                                {isFr ? 'Encaisser' : 'تحصيل'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}
        </section>

        {/* Right: Supplier Debts & Operational Alerts (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          {/* Unpaid Supplier Purchases */}
          <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-950">
                {isFr ? 'À payer aux fournisseurs' : 'فواتير موردين غير مسدّدة'}
              </h2>
              <button
                type="button"
                onClick={onOpenUnpaidSuppliers}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-950"
              >
                {isFr ? 'Gérer' : 'إدارة'}
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            </div>
            {unpaidPurchases.length === 0 ? (
              <div className="px-5 py-6 text-center space-y-2">
                <p className="text-xs text-slate-500">
                  {supplierPurchases.length === 0
                    ? isFr
                      ? 'Aucun achat fournisseur enregistré.'
                      : 'لا توجد فواتير موردين مسجلة بعد.'
                    : isFr
                      ? 'Toutes les factures fournisseurs sont payées.'
                      : 'جميع فواتير الموردين مدفوعة بالكامل.'}
                </p>
                <button
                  type="button"
                  onClick={onOpenNewPurchase}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 underline underline-offset-4"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {isFr ? 'Ajouter un achat' : 'إضافة مشتريات'}
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {unpaidPurchases.map((p) => {
                  const due = Math.max(0, Number((p.totalAmount - p.paidAmount).toFixed(2)));
                  const isOverdue = p.dueDate && p.dueDate < today;
                  return (
                    <li key={p.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-950 truncate">{p.partName}</div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {p.supplierName}
                          {p.dueDate ? (
                            <span className={isOverdue ? ' text-rose-600 font-semibold' : ''}>
                              {' '}· {isFr ? 'Éch:' : 'الاستحقاق:'} <span className="font-mono">{p.dueDate}</span>
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span dir="ltr" className="font-mono text-xs font-bold text-rose-700 tabular-nums">
                          {formatMoney(due, p.currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => openQuickPay(p)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                        >
                          {isFr ? 'Payer' : 'تسديد'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Compact Alerts Panel */}
          <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-950">
                {isFr ? 'Alertes & programme du jour' : 'تنبيهات ومواعيد اليوم'}
              </h2>
            </div>
            {!hasAlerts ? (
              <div className="px-5 py-5 text-xs text-slate-500 text-center">
                {isFr ? 'Aucune alerte urgente aujourd’hui.' : 'لا توجد تنبيهات عاجلة اليوم.'}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {metrics.todayAppts.slice(0, 3).map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate('agenda')}
                      className="w-full px-5 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 text-start"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <CalendarDays className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span className="truncate font-medium text-slate-900">
                          {a.clientName} — {a.purpose}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">
                        {a.time || (isFr ? 'Aujourd’hui' : 'اليوم')}
                      </span>
                    </button>
                  </li>
                ))}
                {metrics.lowStockItems.slice(0, 3).map((it) => (
                  <li key={it.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate('inventory')}
                      className="w-full px-5 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 text-start"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span className="truncate font-medium text-slate-900">{it.name}</span>
                      </span>
                      <span dir="ltr" className="font-mono text-[11px] font-semibold text-amber-700 shrink-0 tabular-nums">
                        {it.quantity} {it.unit}
                      </span>
                    </button>
                  </li>
                ))}
                {metrics.dueContracts.slice(0, 2).map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate('contracts')}
                      className="w-full px-5 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 text-start"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileSignature className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                        <span className="truncate font-medium text-slate-900">
                          {c.clientName} ({c.contractNumber})
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">
                        {c.nextVisitDate}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Bottom 6-Month Cashflow Bar Chart */}
      <section className="bg-white border border-slate-200/80 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-sm font-bold text-slate-950">
              {isFr ? 'Flux de trésorerie (6 derniers mois)' : 'حركة المداخيل والمصاريف (آخر 6 أشهر)'}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isFr
                ? 'Encaissements fiches clients comparés aux dépenses & achats.'
                : 'مقارنة المداخيل المحصّلة من الزبائن مع المصاريف ومشتريات القطع.'}
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-900" />
              {isFr ? 'Encaissé' : 'المداخيل'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-rose-400" />
              {isFr ? 'Dépenses' : 'المصاريف'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-6 gap-2 sm:gap-4 pt-2">
          {cashflowSeries.rows.map((row) => {
            const incH = row.income > 0 ? Math.max(6, Math.round((row.income / cashflowSeries.maxVal) * 96)) : 2;
            const expH = row.expense > 0 ? Math.max(6, Math.round((row.expense / cashflowSeries.maxVal) * 96)) : 2;
            return (
              <div key={row.key} className="flex flex-col items-center gap-1.5">
                <svg
                  viewBox="0 0 40 100"
                  className="w-full max-w-[44px] h-28"
                  role="img"
                  aria-label={`${isFr ? row.labelFr : row.labelAr}: ${formatMoney(row.income, currency)} / ${formatMoney(row.expense, currency)}`}
                >
                  <title>{`${isFr ? row.labelFr : row.labelAr} — ${isFr ? 'Encaissé' : 'مداخيل'}: ${formatMoney(row.income, currency)} | ${isFr ? 'Dépenses' : 'مصاريف'}: ${formatMoney(row.expense, currency)}`}</title>
                  <rect x="6" y={100 - incH} width="12" height={incH} rx="2" fill="#0f172a" />
                  <rect x="22" y={100 - expH} width="12" height={expH} rx="2" fill="#fb7185" />
                </svg>
                <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                  {isFr ? row.labelFr : row.labelAr}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Quick Pay Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <form
            onSubmit={handleConfirmQuickPay}
            noValidate
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-950">
                  {isFr ? 'Payer le fournisseur' : 'تسديد دفعة للمورد'}
                </h3>
                <p className="text-[11px] text-slate-500 truncate">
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
            <div className="p-5 space-y-3 text-xs">
              {payError && (
                <div className="px-3 py-2 text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
                  {payError}
                </div>
              )}
              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr
                    ? `Montant (${formatCurrencyCode(payTarget.currency)})`
                    : `المبلغ (${formatCurrencyCode(payTarget.currency)})`}
                </span>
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
              {onRecordExpense && (
                <label className="flex items-start gap-2 p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={payRecordExpense}
                    onChange={(e) => setPayRecordExpense(e.target.checked)}
                    className="mt-0.5 rounded border-emerald-400"
                  />
                  <span className="text-emerald-950 font-medium">
                    {isFr ? 'Déduire de Finances & Caisse' : 'تسجيل الدفعة في المصاريف والصندوق'}
                  </span>
                </label>
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={paying}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
              >
                {paying ? '...' : isFr ? 'Valider' : 'تأكيد'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
