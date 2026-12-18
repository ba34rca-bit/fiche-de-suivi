import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MapPin,
  Package,
  Phone,
  Plus,
  Search,
  SquarePen,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  buildMapsHref,
  buildTelHref,
  buildWhatsAppUrl,
  formatMoney,
} from '../lib/validation';
import type {
  CurrencyCode,
  InventoryCategory,
  InventoryItemRecord,
  InventoryUnit,
  SupplierPaymentStatus,
  SupplierPurchaseRecord,
  SupplierRecord,
  UiLang,
} from '../types';
import { WhatsAppIcon } from './WhatsAppIcon';

export interface SupplierDetailViewProps {
  supplier: SupplierRecord;
  purchases: SupplierPurchaseRecord[];
  linkedStock: InventoryItemRecord[];
  currency: CurrencyCode;
  uiLang: UiLang;
  today: string;
  onBack: () => void;
  onEditSupplier: (supplier: SupplierRecord) => void;
  onDeleteSupplier: (supplier: SupplierRecord) => void;
  onNewPurchase: (supplier: SupplierRecord) => void;
  onEditPurchase: (purchase: SupplierPurchaseRecord) => void;
  onDeletePurchase: (purchase: SupplierPurchaseRecord) => void;
  onPayPurchase: (purchase: SupplierPurchaseRecord) => void;
  onSettleAllDue?: (
    unpaidPurchases: SupplierPurchaseRecord[],
    recordExpense: boolean,
  ) => Promise<void>;
  onOpenStock?: () => void;
}

const UNIT_LABEL: Record<InventoryUnit, { fr: string; ar: string }> = {
  pcs: { fr: 'pcs', ar: 'قطعة' },
  kg: { fr: 'kg', ar: 'كغ' },
  bouteille: { fr: 'bouteille', ar: 'قارورة' },
  m: { fr: 'm', ar: 'متر' },
  lot: { fr: 'lot', ar: 'حزمة' },
};

const STOCK_CATEGORY_LABEL: Record<InventoryCategory, { fr: string; ar: string }> = {
  gaz: { fr: 'Gaz', ar: 'غاز' },
  pieces: { fr: 'Pièces', ar: 'قطع غيار' },
  consommable: { fr: 'Consommable', ar: 'مستهلكات' },
  outillage: { fr: 'Outillage', ar: 'أدوات' },
  autre: { fr: 'Autre', ar: 'أخرى' },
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

export function SupplierDetailView({
  supplier,
  purchases,
  linkedStock,
  currency,
  uiLang,
  today,
  onBack,
  onEditSupplier,
  onDeleteSupplier,
  onNewPurchase,
  onEditPurchase,
  onDeletePurchase,
  onPayPurchase,
  onSettleAllDue,
  onOpenStock,
}: SupplierDetailViewProps) {
  const isFr = uiLang === 'fr';
  const BackIcon = isFr ? ArrowLeft : ArrowRight;

  const [detailTab, setDetailTab] = useState<'purchases' | 'stock'>('purchases');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SupplierPaymentStatus | 'all' | 'due'>('all');
  const [expandedPurchaseId, setExpandedPurchaseId] = useState<string | null>(null);
  const [settleAllModalOpen, setSettleAllModalOpen] = useState(false);
  const [settleRecordExpense, setSettleRecordExpense] = useState(true);
  const [settlingAll, setSettlingAll] = useState(false);

  const stats = useMemo(() => {
    const total = purchases.reduce((sum, p) => sum + (p.totalAmount || 0), 0);
    const paid = purchases.reduce((sum, p) => sum + (p.paidAmount || 0), 0);
    const due = Math.max(0, Number((total - paid).toFixed(2)));
    const unpaidPurchases = purchases.filter((p) => (p.totalAmount || 0) - (p.paidAmount || 0) > 0.005);
    const overdueCount = unpaidPurchases.filter((p) => p.dueDate && p.dueDate < today).length;
    const paidPercent = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
    const stockValue = linkedStock.reduce(
      (sum, it) => sum + Math.max(0, (it.quantity || 0) * (it.unitCost || 0)),
      0,
    );
    const lowStockCount = linkedStock.filter((it) => (it.quantity || 0) <= (it.minThreshold || 0)).length;
    const lastPurchaseDate = purchases.reduce(
      (latest, p) => (p.date > latest ? p.date : latest),
      '',
    );
    return {
      total,
      paid,
      due,
      unpaidPurchases,
      overdueCount,
      paidPercent,
      stockValue,
      lowStockCount,
      lastPurchaseDate,
    };
  }, [purchases, linkedStock, today]);

  const sortedAndFilteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...purchases]
      .filter((p) => {
        if (statusFilter === 'due' && p.paymentStatus === 'paid') return false;
        if (statusFilter !== 'all' && statusFilter !== 'due' && p.paymentStatus !== statusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          p.partName.toLowerCase().includes(q) ||
          p.invoiceRef.toLowerCase().includes(q) ||
          p.notes.toLowerCase().includes(q) ||
          p.date.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [purchases, search, statusFilter]);

  const filteredTotals = useMemo(() => {
    const total = sortedAndFilteredPurchases.reduce((sum, p) => sum + (p.totalAmount || 0), 0);
    const paid = sortedAndFilteredPurchases.reduce((sum, p) => sum + (p.paidAmount || 0), 0);
    const due = Math.max(0, Number((total - paid).toFixed(2)));
    return { total, paid, due };
  }, [sortedAndFilteredPurchases]);

  const filteredStock = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return linkedStock;
    return linkedStock.filter(
      (it) =>
        it.name.toLowerCase().includes(q) ||
        (it.sku || '').toLowerCase().includes(q) ||
        (it.note || '').toLowerCase().includes(q),
    );
  }, [linkedStock, search]);

  const telHref = buildTelHref(supplier.phone);
  const mapsHref = buildMapsHref(supplier.mapUrl, supplier.address);
  const waMessage = stats.due > 0
    ? isFr
      ? `Bonjour ${supplier.name}, voici le récapitulatif de notre compte :\n• Total achats : ${formatMoney(stats.total, currency)}\n• Déjà réglé : ${formatMoney(stats.paid, currency)}\n• Reste à payer : ${formatMoney(stats.due, currency)} (${stats.unpaidPurchases.length} facture(s)).`
      : `السلام عليكم ${supplier.name}، إليكم ملخص الحساب:\n• إجمالي المشتريات: ${formatMoney(stats.total, currency)}\n• المدفوع: ${formatMoney(stats.paid, currency)}\n• الباقي غير مدفوع: ${formatMoney(stats.due, currency)} (${stats.unpaidPurchases.length} فاتورة).`
    : isFr
      ? `Bonjour ${supplier.name}, concernant notre prochaine commande de pièces détachées.`
      : `السلام عليكم ${supplier.name}، بخصوص طلبية قطع الغيار القادمة.`;
  const waHref = supplier.phone ? buildWhatsAppUrl(supplier.phone, waMessage) : '';

  const handleConfirmSettleAll = async () => {
    if (!onSettleAllDue || stats.unpaidPurchases.length === 0) return;
    setSettlingAll(true);
    try {
      await onSettleAllDue(stats.unpaidPurchases, settleRecordExpense);
      setSettleAllModalOpen(false);
    } finally {
      setSettlingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Back + Top Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
        >
          <BackIcon className="w-3.5 h-3.5" />
          {isFr ? 'Retour aux fournisseurs' : 'العودة إلى قائمة الموردين'}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {onSettleAllDue && stats.unpaidPurchases.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSettleRecordExpense(true);
                setSettleAllModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isFr ? 'Tout solder' : 'تسديد كل الديون'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNewPurchase(supplier)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {isFr ? 'Nouvel achat' : 'تسجيل شراء جديد'}
          </button>
        </div>
      </div>

      {/* Supplier Profile Header Card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 text-slate-700" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-950 truncate">
                  {supplier.name}
                </h1>
                {stats.due > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                    {isFr ? 'Solde dû' : 'عليه مستحقات'}
                  </span>
                ) : purchases.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                    {isFr ? 'Compte soldé' : 'الحساب خالص'}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 mt-1">
                {supplier.specialty && <span className="font-medium text-slate-700">{supplier.specialty}</span>}
                {supplier.phone && (
                  <span dir="ltr" className="font-mono text-slate-700">
                    {supplier.phone}
                  </span>
                )}
                {supplier.address && <span className="truncate">{supplier.address}</span>}
                {stats.lastPurchaseDate && (
                  <span className="text-[11px] text-slate-400 inline-flex items-center gap-1 font-mono tabular-nums">
                    <CalendarClock className="w-3 h-3" />
                    {isFr ? 'Dernier achat :' : 'آخر شراء:'} {stats.lastPurchaseDate}
                  </span>
                )}
              </div>

              {supplier.notes && (
                <p className="text-xs text-slate-500 mt-2 bg-slate-50 border border-slate-100 rounded-lg px-3 py-1.5">
                  {supplier.notes}
                </p>
              )}
            </div>
          </div>

          {/* Contact & Manage Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {telHref && (
              <a
                href={telHref}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
              >
                <Phone className="w-3.5 h-3.5" />
                {isFr ? 'Appeler' : 'اتصال'}
              </a>
            )}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
              >
                <WhatsAppIcon className="w-3.5 h-3.5" />
                {stats.due > 0
                  ? isFr
                    ? 'Envoyer solde'
                    : 'إرسال الحساب'
                  : 'WhatsApp'}
              </a>
            )}
            {mapsHref && (
              <a
                href={mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                title="Google Maps"
              >
                <MapPin className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => onEditSupplier(supplier)}
              className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              title={isFr ? 'Modifier le fournisseur' : 'تعديل بيانات المورد'}
            >
              <SquarePen className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteSupplier(supplier)}
              className="p-1.5 text-slate-400 bg-white border border-slate-200 rounded-lg hover:text-rose-700 hover:bg-rose-50 hover:border-rose-200"
              title={isFr ? 'Supprimer le fournisseur' : 'حذف المورد'}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Payment Progress Bar */}
        {stats.total > 0 && (
          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>{isFr ? 'Progression des paiements' : 'نسبة التسديد للمورد'}</span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                {stats.paidPercent}%
              </span>
            </div>
            <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  stats.due > 0 ? 'bg-emerald-600' : 'bg-emerald-500'
                }`}
                style={{ width: `${stats.paidPercent}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Supplier KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Total achats' : 'إجمالي المشتريات'}</div>
          <div dir="ltr" className="font-mono text-xl font-bold text-slate-950 tabular-nums mt-1 rtl:text-right">
            {formatMoney(stats.total, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
            {purchases.length} {isFr ? 'facture(s)' : 'فاتورة / عملية'}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Total payé' : 'المبلغ المدفوع'}</div>
          <div dir="ltr" className="font-mono text-xl font-bold text-emerald-700 tabular-nums mt-1 rtl:text-right">
            {formatMoney(stats.paid, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
            {purchases.length - stats.unpaidPurchases.length} {isFr ? 'soldée(s)' : 'مسددة بالكامل'}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500 flex items-center gap-1">
            {stats.due > 0 && <AlertCircle className="w-3.5 h-3.5 text-rose-600" />}
            {isFr ? 'Reste dû' : 'الباقي غير مدفوع'}
          </div>
          <div
            dir="ltr"
            className={`font-mono text-xl font-bold tabular-nums mt-1 rtl:text-right ${
              stats.due > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {formatMoney(stats.due, currency)}
          </div>
          <div className={`text-[11px] mt-1 font-mono tabular-nums ${stats.overdueCount > 0 ? 'text-rose-600 font-semibold' : 'text-slate-400'}`}>
            {stats.overdueCount > 0
              ? isFr
                ? `${stats.overdueCount} en retard`
                : `${stats.overdueCount} متأخرة عن الاستحقاق`
              : `${stats.unpaidPurchases.length} ${isFr ? 'en attente' : 'غير مسددة'}`}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Stock lié' : 'أصناف في المخزون'}</div>
          <div dir="ltr" className="font-mono text-xl font-bold text-slate-950 tabular-nums mt-1 rtl:text-right">
            {formatMoney(stats.stockValue, currency)}
          </div>
          <div className={`text-[11px] mt-1 font-mono tabular-nums ${stats.lowStockCount > 0 ? 'text-amber-700 font-semibold' : 'text-slate-400'}`}>
            {linkedStock.length} {isFr ? 'article(s)' : 'صنف'}
            {stats.lowStockCount > 0
              ? isFr
                ? ` · ${stats.lowStockCount} bas`
                : ` · ${stats.lowStockCount} منخفض`
              : ''}
          </div>
        </div>
      </div>

      {/* Sub-Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-slate-200/70 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setDetailTab('purchases');
              setSearch('');
            }}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              detailTab === 'purchases'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isFr ? 'Achats & Factures' : 'المشتريات والفواتير'}
            <span className="ms-1.5 font-mono text-[11px] text-slate-400">{purchases.length}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDetailTab('stock');
              setSearch('');
            }}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              detailTab === 'stock'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isFr ? 'Stock lié' : 'المخزون المرتبط'}
            <span className="ms-1.5 font-mono text-[11px] text-slate-400">{linkedStock.length}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[220px]">
          <div className="relative flex-1 max-w-xs min-w-[170px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                detailTab === 'purchases'
                  ? isFr
                    ? 'Pièce, facture, note, date...'
                    : 'بحث بالقطعة، رقم الفاتورة، التاريخ...'
                  : isFr
                    ? 'Article, référence...'
                    : 'بحث في أصناف المخزون...'
              }
              className="w-full ps-9 pe-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
            />
          </div>

          {detailTab === 'purchases' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as SupplierPaymentStatus | 'all' | 'due')}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
            >
              <option value="all">{isFr ? 'Tous statuts' : 'كل الحالات'}</option>
              <option value="due">{isFr ? 'À payer (Dû)' : 'غير مسددة (مستحقة)'}</option>
              <option value="unpaid">{isFr ? 'Non payé' : 'غير مدفوع'}</option>
              <option value="partial">{isFr ? 'Partiel' : 'دفع جزئي'}</option>
              <option value="paid">{isFr ? 'Payé' : 'مدفوع'}</option>
            </select>
          )}
        </div>
      </div>

      {/* Purchases Sub-Tab */}
      {detailTab === 'purchases' && (
        sortedAndFilteredPurchases.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-3">
            <Truck className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900">
                {purchases.length === 0
                  ? isFr
                    ? 'Aucun achat enregistré chez ce fournisseur'
                    : 'لا توجد مشتريات مسجّلة عند هذا المورد بعد'
                  : isFr
                    ? 'Aucun achat ne correspond aux filtres'
                    : 'لا توجد مشتريات تطابق البحث'}
              </p>
              <p className="text-xs text-slate-500">
                {isFr
                  ? 'Ajoutez une facture ou une pièce achetée avec suivi du paiement.'
                  : 'سجّل أول فاتورة شراء لهذا المورد لمتابعة الكميات والمدفوعات.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNewPurchase(supplier)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" />
              {isFr ? 'Ajouter un achat' : 'تسجيل مشتريات'}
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
                    <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Date' : 'التاريخ'}</th>
                    <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Total' : 'الإجمالي'}</th>
                    <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Payé / Reste' : 'المدفوع / الباقي'}</th>
                    <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Statut' : 'الحالة'}</th>
                    <th className="py-3 px-4 text-end font-semibold">{isFr ? 'Actions' : 'إجراءات'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedAndFilteredPurchases.map((p) => {
                    const remaining = Math.max(0, Number((p.totalAmount - p.paidAmount).toFixed(2)));
                    const meta = PAYMENT_STATUS_META[p.paymentStatus];
                    const isOverdue = Boolean(p.dueDate && p.paymentStatus !== 'paid' && p.dueDate < today);
                    const hasNotes = Boolean(p.notes && p.notes.trim());
                    const isExpanded = expandedPurchaseId === p.id;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/60 align-top">
                        <td className="py-3 px-4">
                          <div className="flex items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-slate-950">{p.partName}</div>
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                                {p.quantity} {isFr ? UNIT_LABEL[p.unit].fr : UNIT_LABEL[p.unit].ar}
                                {p.unitPrice > 0 ? ` × ${formatMoney(p.unitPrice, p.currency)}` : ''}
                                {p.invoiceRef ? ` · ${p.invoiceRef}` : ''}
                              </div>
                              {hasNotes && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedPurchaseId(isExpanded ? null : p.id)}
                                  className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
                                >
                                  {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                  {isExpanded
                                    ? isFr ? 'Masquer détails' : 'إخفاء الملاحظات'
                                    : isFr ? 'Notes / historique' : 'ملاحظات / سجل الدفع'}
                                </button>
                              )}
                              {hasNotes && isExpanded && (
                                <div className="mt-1.5 text-[11px] text-slate-600 bg-slate-50 border border-slate-200/70 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap">
                                  {p.notes}
                                </div>
                              )}
                            </div>
                          </div>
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
                                onClick={() => onPayPurchase(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                                {isFr ? 'Payer' : 'تسديد'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onEditPurchase(p)}
                              className="p-1.5 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg"
                              aria-label={isFr ? 'Modifier' : 'تعديل'}
                            >
                              <SquarePen className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePurchase(p)}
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
                <tfoot className="bg-slate-50/90 border-t border-slate-200 font-semibold text-slate-900">
                  <tr>
                    <td className="py-3 px-4" colSpan={2}>
                      {isFr
                        ? `Total (${sortedAndFilteredPurchases.length} ligne(s))`
                        : `المجموع (${sortedAndFilteredPurchases.length} فاتورة)`}
                    </td>
                    <td dir="ltr" className="py-3 px-3 text-end font-mono font-bold tabular-nums whitespace-nowrap">
                      {formatMoney(filteredTotals.total, currency)}
                    </td>
                    <td dir="ltr" className="py-3 px-3 text-end font-mono tabular-nums whitespace-nowrap">
                      <div className="text-emerald-700">{formatMoney(filteredTotals.paid, currency)}</div>
                      {filteredTotals.due > 0 && (
                        <div className="text-[11px] text-rose-700">
                          {isFr ? 'Reste:' : 'باقي:'} {formatMoney(filteredTotals.due, currency)}
                        </div>
                      )}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {sortedAndFilteredPurchases.map((p) => {
                const remaining = Math.max(0, Number((p.totalAmount - p.paidAmount).toFixed(2)));
                const meta = PAYMENT_STATUS_META[p.paymentStatus];
                const isOverdue = Boolean(p.dueDate && p.paymentStatus !== 'paid' && p.dueDate < today);
                return (
                  <div key={p.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-950 truncate">{p.partName}</div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                          {p.date}
                          {p.invoiceRef ? ` · ${p.invoiceRef}` : ''}
                          {isOverdue ? ` · ${isFr ? 'Éch:' : 'استحقاق:'} ${p.dueDate}` : ''}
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
                        {p.unitPrice > 0 ? ` × ${formatMoney(p.unitPrice, p.currency)}` : ''}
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
                    {p.notes && (
                      <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap">
                        {p.notes}
                      </div>
                    )}
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      {remaining > 0 && (
                        <button
                          type="button"
                          onClick={() => onPayPurchase(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          {isFr ? 'Payer' : 'تسديد'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditPurchase(p)}
                        className="p-1.5 text-slate-600 bg-slate-100 rounded-lg"
                        aria-label={isFr ? 'Modifier' : 'تعديل'}
                      >
                        <SquarePen className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePurchase(p)}
                        className="p-1.5 text-rose-600 bg-rose-50 rounded-lg"
                        aria-label={isFr ? 'Supprimer' : 'حذف'}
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

      {/* Linked Stock Sub-Tab */}
      {detailTab === 'stock' && (
        filteredStock.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-3">
            <Package className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">
              {linkedStock.length === 0
                ? isFr
                  ? 'Aucun article de stock lié à ce fournisseur'
                  : 'لا توجد أصناف في المخزون مرتبطة بهذا المورد'
                : isFr
                  ? 'Aucun article trouvé'
                  : 'لم يتم العثور على أصناف مطابقة'}
            </p>
            {onOpenStock && (
              <button
                type="button"
                onClick={onOpenStock}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-xl hover:bg-slate-200"
              >
                <Package className="w-3.5 h-3.5" />
                {isFr ? 'Ouvrir le stock' : 'الذهاب إلى المخزون'}
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-3 px-4 text-start font-semibold">{isFr ? 'Article' : 'الصنف'}</th>
                    <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Catégorie' : 'الفئة'}</th>
                    <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Quantité' : 'الكمية المتوفرة'}</th>
                    <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Coût unitaire' : 'سعر التكلفة'}</th>
                    <th className="py-3 px-4 text-end font-semibold">{isFr ? 'Valeur stock' : 'القيمة الإجمالية'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStock.map((it) => {
                    const isLow = (it.quantity || 0) <= (it.minThreshold || 0);
                    const totalVal = Math.max(0, (it.quantity || 0) * (it.unitCost || 0));
                    return (
                      <tr key={it.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-950">{it.name}</div>
                          {it.sku && (
                            <div dir="ltr" className="text-[11px] text-slate-400 font-mono rtl:text-right">
                              {it.sku}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                          {isFr ? STOCK_CATEGORY_LABEL[it.category].fr : STOCK_CATEGORY_LABEL[it.category].ar}
                        </td>
                        <td className={`py-3 px-3 text-end font-mono font-bold tabular-nums whitespace-nowrap ${isLow ? 'text-rose-700' : 'text-slate-900'}`}>
                          {it.quantity} {isFr ? UNIT_LABEL[it.unit].fr : UNIT_LABEL[it.unit].ar}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {formatMoney(it.unitCost || 0, it.currency)}
                        </td>
                        <td dir="ltr" className="py-3 px-4 text-end font-mono font-semibold text-slate-950 tabular-nums whitespace-nowrap">
                          {formatMoney(totalVal, it.currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {onOpenStock && (
              <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/60 flex justify-end">
                <button
                  type="button"
                  onClick={onOpenStock}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  {isFr ? 'Gérer dans Stock →' : 'إدارة في المخزون ←'}
                </button>
              </div>
            )}
          </div>
        )
      )}

      {/* Settle All Due Confirmation Modal */}
      {settleAllModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-950">
                {isFr ? 'Solder tout le compte fournisseur' : 'تسديد جميع الديون المستحقة للمورد'}
              </h3>
              <button
                type="button"
                onClick={() => setSettleAllModalOpen(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <p className="text-slate-600">
                {isFr
                  ? `Vous allez marquer ${stats.unpaidPurchases.length} facture(s) de « ${supplier.name} » comme entièrement payées.`
                  : `سيتم تسديد ${stats.unpaidPurchases.length} فاتورة غير مدفوعة للمورد « ${supplier.name} » بالكامل.`}
              </p>
              <div className="p-3.5 rounded-xl bg-rose-50/60 border border-rose-200 flex items-center justify-between">
                <span className="font-medium text-rose-900">
                  {isFr ? 'Montant total à régler' : 'إجمالي المبلغ المطلوب تسديده'}
                </span>
                <span dir="ltr" className="font-mono text-base font-bold text-rose-700 tabular-nums">
                  {formatMoney(stats.due, currency)}
                </span>
              </div>
              <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={settleRecordExpense}
                  onChange={(e) => setSettleRecordExpense(e.target.checked)}
                  className="mt-0.5 rounded border-emerald-400 text-slate-900"
                />
                <span className="text-emerald-950 font-medium">
                  {isFr
                    ? 'Enregistrer ce règlement global dans Finances & Caisse'
                    : 'تسجيل المبلغ المدفوع تلقائياً في المصاريف والصندوق'}
                </span>
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettleAllModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="button"
                disabled={settlingAll}
                onClick={handleConfirmSettleAll}
                className="px-5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
              >
                {settlingAll ? '...' : isFr ? 'Confirmer le règlement' : 'تأكيد التسديد الكامل'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
