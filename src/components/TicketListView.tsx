import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Download,
  Eye,
  LayoutGrid,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { exportTicketsToCsv } from '../lib/csv';
import { STATUS_META, UI_COPY, getStatusLabel } from '../lib/i18n';
import { CATEGORY_OPTIONS, REFRIGERANT_OPTIONS } from '../lib/presets';
import {
  buildMapsHref,
  buildTelHref,
  buildWhatsAppUrl,
  compareTicketsNewestFirst,
  formatMoney,
  getTicketPriceBreakdown,
} from '../lib/validation';
import type {
  CurrencyCode,
  EquipmentCategory,
  ServiceTicketRecord,
  TicketStatus,
  UiLang,
} from '../types';

interface TicketListViewProps {
  tickets: ServiceTicketRecord[];
  loading: boolean;
  uiLang: UiLang;
  defaultCurrency: CurrencyCode;
  hasBusinessProfile: boolean;
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onSelectAll: (ids: string[]) => void;
  onClearSelection: () => void;
  onNewTicket: () => void;
  onViewTicket: (ticket: ServiceTicketRecord) => void;
  onEditTicket: (ticket: ServiceTicketRecord) => void;
  onPrintTicket: (ticket: ServiceTicketRecord) => void;
  onOpenBatchPrint: () => void;
  onOpenBusinessProfile: () => void;
  onStatusChange: (ticket: ServiceTicketRecord, status: TicketStatus) => Promise<void>;
  onCollectBalance?: (ticket: ServiceTicketRecord) => Promise<void>;
  onDeleteTicket: (ticket: ServiceTicketRecord) => Promise<void>;
  onDeleteTicketsBulk?: (tickets: ServiceTicketRecord[]) => Promise<void>;
  onCreateWarrantyTicket: (ticket: ServiceTicketRecord) => void;
  onLoadSamples: () => Promise<void>;
  loadingSamples: boolean;
}

function isStarterSampleTicket(tk: ServiceTicketRecord): boolean {
  const ref = (tk.ticketNumber || '').trim().toUpperCase();
  const name = (tk.clientName || '').trim();
  const phone = (tk.clientPhone || '').trim();
  if (/^CLIM-\d{4}-0001$/.test(ref) && name === 'Youssef El Amrani' && phone === '+212 6 61 88 20 14') {
    return true;
  }
  if (/^CF-\d{4}-0001$/.test(ref) && name === 'Boulangerie Al Amal' && phone === '+212 6 44 19 72 05') {
    return true;
  }
  if (/^VIT-\d{4}-0001$/.test(ref) && name === 'Nadia Benali' && phone === '+212 6 70 33 11 90') {
    return true;
  }
  return false;
}

export function TicketListView({
  tickets,
  loading,
  uiLang,
  defaultCurrency,
  hasBusinessProfile,
  selectedIds,
  onToggleSelect,
  onSelectAll,
  onClearSelection,
  onNewTicket,
  onViewTicket,
  onEditTicket,
  onPrintTicket,
  onOpenBatchPrint,
  onOpenBusinessProfile,
  onStatusChange,
  onCollectBalance,
  onDeleteTicket,
  onDeleteTicketsBulk,
  onCreateWarrantyTicket,
  onLoadSamples,
  loadingSamples,
}: TicketListViewProps) {
  const t = UI_COPY[uiLang];
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | EquipmentCategory>('all');
  const [gasFilter, setGasFilter] = useState<string>('all');
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [collectingId, setCollectingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ServiceTicketRecord | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmSampleCleanup, setConfirmSampleCleanup] = useState(false);
  const [deletingBulk, setDeletingBulk] = useState(false);

  const sampleTickets = useMemo(() => tickets.filter(isStarterSampleTicket), [tickets]);
  const sampleTotals = useMemo(() => {
    const billed = sampleTickets.reduce((s, tk) => s + (tk.estimatedCost || 0), 0);
    const paid = sampleTickets.reduce((s, tk) => s + Math.min(tk.estimatedCost || 0, tk.depositPaid || 0), 0);
    return { billed, paid };
  }, [sampleTickets]);

  const handleQuickCollect = async (ticket: ServiceTicketRecord) => {
    if (!onCollectBalance) return;
    setCollectingId(ticket.id);
    try {
      await onCollectBalance(ticket);
    } finally {
      setCollectingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && item.equipmentCategory !== categoryFilter) return false;
      if (gasFilter !== 'all' && item.refrigerantGas.toUpperCase() !== gasFilter.toUpperCase())
        return false;
      if (unpaidOnly && Math.max(0, item.estimatedCost - item.depositPaid) <= 0) return false;
      if (!q) return true;
      return [
        item.ticketNumber,
        item.clientName,
        item.clientPhone,
        item.deviceType,
        item.deviceBrand,
        item.deviceModel,
        item.capacity,
        item.refrigerantGas,
        item.serialNumber,
        item.reportedIssue,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    }).sort(compareTicketsNewestFirst);
  }, [tickets, search, statusFilter, categoryFilter, gasFilter, unpaidOnly]);

  const kpis = useMemo(() => {
    const open = tickets.filter(
      (i) => i.status !== 'delivered' && i.status !== 'ready' && i.status !== 'unrepairable',
    ).length;
    const ready = tickets.filter((i) => i.status === 'ready').length;
    const delivered = tickets.filter((i) => i.status === 'delivered').length;
    const balance = tickets.reduce((acc, i) => acc + Math.max(0, i.estimatedCost - i.depositPaid), 0);
    const unpaidCount = tickets.filter((i) => Math.max(0, i.estimatedCost - i.depositPaid) > 0).length;
    return { open, ready, delivered, balance, unpaidCount };
  }, [tickets]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((item) => selectedIds.includes(item.id));

  const filterOptions: Array<'all' | TicketStatus> = [
    'all',
    'received',
    'diagnosing',
    'waiting_parts',
    'in_progress',
    'ready',
    'delivered',
    'unrepairable',
  ];

  return (
    <div className="space-y-5">
      {!hasBusinessProfile && !loading && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-blue-900">
            <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
            <span>{t.businessMissingBanner}</span>
          </div>
          <button
            type="button"
            onClick={onOpenBusinessProfile}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
          >
            {t.businessMissingAction}
          </button>
        </div>
      )}

      {sampleTickets.length > 0 && onDeleteTicketsBulk && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-950 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-bold">
                {uiLang === 'fr'
                  ? `${sampleTickets.length} fiche(s) d’exemple détectée(s) faussant vos comptes.`
                  : `تم العثور على ${sampleTickets.length} بطاقة تجريبية مكررة (أمثلة) تؤثر على حساباتك المالية.`}
              </div>
              <div className="text-amber-900 mt-0.5">
                {uiLang === 'fr'
                  ? `Impact : +${formatMoney(sampleTotals.billed, defaultCurrency)} facturé · +${formatMoney(sampleTotals.paid, defaultCurrency)} encaissé. Vos vrais clients ne seront pas touchés.`
                  : `الأثر التجريبي: +${formatMoney(sampleTotals.billed, defaultCurrency)} مفوتر · +${formatMoney(sampleTotals.paid, defaultCurrency)} محصّل. لن يتم المساس بأي زبون حقيقي.`}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={deletingBulk}
            onClick={() => setConfirmSampleCleanup(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {uiLang === 'fr'
              ? `Supprimer les exemples (${sampleTickets.length})`
              : `حذف الأمثلة فقط واستعادة حساباتي (${sampleTickets.length})`}
          </button>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200/90 rounded-2xl divide-y lg:divide-y-0 divide-x divide-slate-200/80 rtl:divide-x-reverse overflow-hidden">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">{t.kpiOpen}</div>
          <div className="text-2xl font-bold text-slate-950 font-mono tabular-nums mt-1">
            {kpis.open}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">{t.kpiReady}</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {kpis.ready}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">{t.kpiDelivered}</div>
          <div className="text-2xl font-bold text-slate-700 font-mono tabular-nums mt-1">
            {kpis.delivered}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setUnpaidOnly((v) => !v)}
          className={`p-5 text-start transition-colors ${
            unpaidOnly ? 'bg-amber-50/90' : 'hover:bg-slate-50/70'
          }`}
          title={uiLang === 'fr' ? 'Filtrer les fiches à encaisser' : 'عرض البطاقات غير المدفوعة فقط'}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">{t.kpiBalance}</span>
            {kpis.unpaidCount > 0 && (
              <span
                className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                  unpaidOnly ? 'bg-amber-600 text-white' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {kpis.unpaidCount}
              </span>
            )}
          </div>
          <div
            dir="ltr"
            className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-1 rtl:text-right"
          >
            {formatMoney(kpis.balance, defaultCurrency)}
          </div>
        </button>
      </div>

      {/* Toolbar: Search + Category/Gas Filters + Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full ps-9 pe-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 min-h-[40px]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | EquipmentCategory)}
            className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg min-h-[40px]"
          >
            <option value="all">{t.allCategories}</option>
            {CATEGORY_OPTIONS.map((cat) => (
              <option key={cat.key} value={cat.key}>
                {uiLang === 'fr' ? cat.fr : cat.ar}
              </option>
            ))}
          </select>

          <select
            value={gasFilter}
            onChange={(e) => setGasFilter(e.target.value)}
            className="px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg min-h-[40px]"
          >
            <option value="all">{t.allGases}</option>
            {REFRIGERANT_OPTIONS.map((gas) => (
              <option key={gas} value={gas}>
                {gas}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {selectedIds.length > 0 && (
            <>
              <button
                type="button"
                onClick={onOpenBatchPrint}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap min-h-[40px]"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                {t.batchPrintSelected} ({selectedIds.length})
              </button>
              {onDeleteTicketsBulk && (
                <button
                  type="button"
                  disabled={deletingBulk}
                  onClick={() => setConfirmBulkDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-60 transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {uiLang === 'fr'
                    ? `Supprimer (${selectedIds.length})`
                    : `حذف المحدد (${selectedIds.length})`}
                </button>
              )}
            </>
          )}
          {tickets.length > 0 && (
            <button
              type="button"
              onClick={() =>
                exportTicketsToCsv(
                  filtered,
                  `archive-froid-clim-${new Date().toISOString().slice(0, 10)}.csv`,
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5" />
              {t.exportCsvBtn}
            </button>
          )}
          <button
            type="button"
            onClick={onNewTicket}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Plus className="w-3.5 h-3.5" />
            {t.newTicketBtn}
          </button>
        </div>
      </div>

      {/* Segmented Status Filter Bar + Quick Unpaid Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto flex-1">
          {filterOptions.map((opt) => {
            const active = statusFilter === opt;
            const label = opt === 'all' ? t.filterAll : getStatusLabel(opt, uiLang);
            const count =
              opt === 'all' ? tickets.length : tickets.filter((i) => i.status === opt).length;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setStatusFilter(opt)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  active
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{label}</span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>

        {kpis.unpaidCount > 0 && (
          <button
            type="button"
            onClick={() => setUnpaidOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              unpaidOnly
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50'
            }`}
          >
            <Banknote className="w-3.5 h-3.5" />
            <span>{uiLang === 'fr' ? 'À encaisser' : 'بانتظار التحصيل'}</span>
            <span className="font-mono text-[11px] opacity-90">({kpis.unpaidCount})</span>
          </button>
        )}
      </div>

      {/* Loading / Empty / Table */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-14 px-4 flex items-center gap-4 animate-pulse">
              <div className="w-4 h-4 rounded bg-slate-200" />
              <div className="w-24 h-3.5 rounded bg-slate-200" />
              <div className="w-36 h-3.5 rounded bg-slate-200" />
              <div className="flex-1 h-3.5 rounded bg-slate-100" />
              <div className="w-20 h-3.5 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      ) : tickets.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center">
          <h3 className="text-base font-bold text-slate-900 mb-2">{t.emptyTitle}</h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto mb-6">{t.emptySubtitle}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onNewTicket}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <Plus className="w-4 h-4" />
              {t.newTicketBtn}
            </button>
            <button
              type="button"
              disabled={loadingSamples}
              onClick={onLoadSamples}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              {loadingSamples ? t.loadingSamples : t.loadSamplesBtn}
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-12 text-center">
          <h3 className="text-base font-semibold text-slate-900 mb-1">{t.noResultsTitle}</h3>
          <p className="text-sm text-slate-500 mb-4">{t.noResultsSubtitle}</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
              setCategoryFilter('all');
              setGasFilter('all');
              setUnpaidOnly(false);
            }}
            className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            {t.resetFilters}
          </button>
        </div>
      ) : (
        <>
          {/* Mobile Native Cards (No awkward horizontal scroll on phones) */}
          <div className="md:hidden space-y-3">
            {filtered.map((ticket) => {
              const balance = Math.max(0, ticket.estimatedCost - ticket.depositPaid);
              const isLocked = false;
              const isOverdue =
                Boolean(ticket.nextMaintenanceDate) &&
                ticket.nextMaintenanceDate < new Date().toISOString().slice(0, 10);
              return (
                <article
                  key={ticket.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onViewTicket(ticket)}
                          dir="ltr"
                          className="font-mono text-sm font-extrabold text-blue-700 tabular-nums"
                        >
                          {ticket.ticketNumber}
                        </button>
                        {ticket.priority === 'urgent' && (
                          <span className="text-[11px] font-bold text-red-700">
                            {uiLang === 'fr' ? 'Urgent' : 'مستعجل'}
                          </span>
                        )}
                        {isOverdue && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700">
                            <AlertTriangle className="w-3 h-3" />
                            {uiLang === 'fr' ? 'Entretien' : 'صيانة'}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 truncate mt-0.5">
                        {ticket.clientName}
                      </h3>
                      {(ticket.clientAddress || ticket.clientMapUrl) && (
                        <a
                          href={buildMapsHref(ticket.clientMapUrl ?? '', ticket.clientAddress)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline max-w-full truncate"
                        >
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {ticket.clientAddress || (uiLang === 'fr' ? 'Position GPS' : 'الموقع على Maps')}
                          </span>
                        </a>
                      )}
                      <p className="text-xs text-slate-500 font-mono truncate">
                        {[ticket.deviceType, ticket.deviceBrand, ticket.capacity, ticket.refrigerantGas]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <div className="text-end shrink-0">
                      {isLocked ? (
                        <span className="text-[11px] font-semibold text-zinc-600">
                          {getStatusLabel('delivered', uiLang)}
                        </span>
                      ) : (
                        <select
                          value={ticket.status}
                          onChange={(e) => onStatusChange(ticket, e.target.value as TicketStatus)}
                          className={`text-[11px] font-semibold bg-slate-50 border border-slate-200 rounded-md px-2 py-1 ${
                            STATUS_META[ticket.status].colorClass
                          }`}
                        >
                          {(Object.keys(STATUS_META) as TicketStatus[]).map((st) => (
                            <option key={st} value={st} className="text-slate-900">
                              {getStatusLabel(st, uiLang)}
                            </option>
                          ))}
                        </select>
                      )}
                      <div dir="ltr" className="text-xs font-mono font-bold text-slate-900 tabular-nums mt-1">
                        {formatMoney(balance, ticket.currency)}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2">{ticket.reportedIssue}</p>

                  {(() => {
                    const breakdown = getTicketPriceBreakdown(ticket);
                    return (
                      <div className="grid grid-cols-3 gap-2 px-2.5 py-2 bg-slate-50 border border-slate-200/80 rounded-lg text-[10.5px]">
                        <div className="min-w-0">
                          <div className="text-slate-500 truncate">
                            {uiLang === 'fr' ? 'Service' : 'ثمن الخدمة'}
                          </div>
                          <div dir="ltr" className="font-mono font-semibold text-slate-900 tabular-nums rtl:text-right">
                            {formatMoney(breakdown.serviceCost, ticket.currency)}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-slate-500 truncate">
                            {uiLang === 'fr' ? 'Pièces' : 'قطع الغيار'}
                          </div>
                          <div dir="ltr" className="font-mono font-semibold text-amber-800 tabular-nums rtl:text-right">
                            {formatMoney(breakdown.partsCost, ticket.currency)}
                          </div>
                        </div>
                        <div className="min-w-0 text-end">
                          <div className="text-slate-500 truncate">
                            {uiLang === 'fr' ? 'Total' : 'الإجمالي'}
                          </div>
                          <div dir="ltr" className="font-mono font-bold text-slate-950 tabular-nums">
                            {formatMoney(ticket.estimatedCost, ticket.currency)}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onViewTicket(ticket)}
                      className="flex flex-col items-center justify-center py-2 text-[10px] font-semibold text-slate-800 bg-slate-100 rounded-lg min-h-[44px]"
                    >
                      <Eye className="w-4 h-4 mb-0.5" />
                      {t.actionView}
                    </button>
                    <button
                      type="button"
                      onClick={() => onPrintTicket(ticket)}
                      className="flex flex-col items-center justify-center py-2 text-[10px] font-semibold text-white bg-slate-900 rounded-lg min-h-[44px]"
                    >
                      <Printer className="w-4 h-4 mb-0.5" />
                      {uiLang === 'fr' ? 'Imprimer' : 'طباعة'}
                    </button>
                    {balance > 0 && onCollectBalance ? (
                      <button
                        type="button"
                        disabled={collectingId === ticket.id}
                        onClick={() => handleQuickCollect(ticket)}
                        className="flex flex-col items-center justify-center py-2 text-[10px] font-bold text-emerald-900 bg-emerald-100 border border-emerald-300 rounded-lg hover:bg-emerald-200/80 disabled:opacity-60 min-h-[44px]"
                      >
                        <Banknote className="w-4 h-4 mb-0.5" />
                        {collectingId === ticket.id
                          ? '...'
                          : uiLang === 'fr'
                            ? 'Encaisser'
                            : 'تحصيل'}
                      </button>
                    ) : (
                      <a
                        href={buildTelHref(ticket.clientPhone) || undefined}
                        className="flex flex-col items-center justify-center py-2 text-[10px] font-semibold text-slate-700 border border-slate-200 rounded-lg min-h-[44px]"
                      >
                        <Phone className="w-4 h-4 mb-0.5" />
                        {uiLang === 'fr' ? 'Appel' : 'اتصال'}
                      </a>
                    )}
                    <a
                      href={buildWhatsAppUrl(
                        ticket.clientPhone,
                        `${ticket.ticketNumber} — ${ticket.clientName} (${ticket.deviceType})`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col items-center justify-center py-2 text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg min-h-[44px]"
                    >
                      <MessageCircle className="w-4 h-4 mb-0.5" />
                      WA
                    </a>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 ps-4 pe-2 w-10 text-start">
                    <input
                      type="checkbox"
                      aria-label={t.selectAll}
                      checked={allFilteredSelected}
                      onChange={() =>
                        allFilteredSelected
                          ? onClearSelection()
                          : onSelectAll(filtered.map((item) => item.id))
                      }
                      className="rounded border-slate-300 accent-blue-700"
                    />
                  </th>
                  <th className="py-2.5 px-3 text-start whitespace-nowrap">{t.colRef}</th>
                  <th className="py-2.5 px-3 text-start whitespace-nowrap">{t.colClient}</th>
                  <th className="py-2.5 px-3 text-start whitespace-nowrap">{t.colDevice}</th>
                  <th className="py-2.5 px-3 text-start">{t.colIssue}</th>
                  <th className="py-2.5 px-3 text-start whitespace-nowrap">{t.colStatus}</th>
                  <th className="py-2.5 px-3 text-end whitespace-nowrap">
                    {uiLang === 'fr' ? 'Service / Pièces / Total' : 'الخدمة / القطع / الإجمالي'}
                  </th>
                  <th className="py-2.5 px-3 text-start whitespace-nowrap">{t.colDate}</th>
                  <th className="py-2.5 ps-3 pe-4 text-end whitespace-nowrap">{t.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((ticket) => {
                  const balance = Math.max(0, ticket.estimatedCost - ticket.depositPaid);
                  const isLocked = false;
                  const checked = selectedIds.includes(ticket.id);
                  return (
                    <tr
                      key={ticket.id}
                      className={`hover:bg-slate-50 transition-colors ${checked ? 'bg-blue-50/40' : ''}`}
                    >
                      <td className="py-2.5 ps-4 pe-2 align-middle">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleSelect(ticket.id)}
                          aria-label={ticket.ticketNumber}
                          className="rounded border-slate-300 accent-blue-700"
                        />
                      </td>
                      <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onViewTicket(ticket)}
                          dir="ltr"
                          className="font-mono text-xs font-bold text-blue-700 hover:underline tabular-nums"
                        >
                          {ticket.ticketNumber}
                        </button>
                        {ticket.priority === 'urgent' && (
                          <div className="text-[11px] font-medium text-red-700">
                            {uiLang === 'fr' ? 'Urgent' : 'مستعجل'}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                        <div className="font-medium text-slate-900">{ticket.clientName}</div>
                        <div className="flex items-center gap-2 text-xs font-mono text-slate-500 tabular-nums">
                          <span dir="ltr" className="rtl:text-right">
                            {ticket.clientPhone}
                          </span>
                          {(ticket.clientAddress || ticket.clientMapUrl) && (
                            <a
                              href={buildMapsHref(ticket.clientMapUrl ?? '', ticket.clientAddress)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={ticket.clientAddress || 'Google Maps'}
                              className="inline-flex items-center gap-0.5 text-[11px] font-sans font-semibold text-blue-700 hover:underline"
                            >
                              <MapPin className="w-3 h-3" />
                              <span>Maps</span>
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-middle">
                        <div className="font-medium text-slate-800 whitespace-nowrap">
                          {ticket.deviceType}
                        </div>
                        <div className="text-xs text-slate-500 font-mono whitespace-nowrap">
                          {[ticket.deviceBrand, ticket.capacity, ticket.refrigerantGas]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-middle max-w-[200px]">
                        <div className="text-xs text-slate-700 line-clamp-2">
                          {ticket.reportedIssue}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                        {isLocked ? (
                          <span className="text-xs font-medium text-zinc-600">
                            {getStatusLabel('delivered', uiLang)}
                          </span>
                        ) : (
                          <select
                            value={ticket.status}
                            onChange={(e) => onStatusChange(ticket, e.target.value as TicketStatus)}
                            className={`text-xs font-semibold bg-transparent border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:border-blue-600 ${
                              STATUS_META[ticket.status].colorClass
                            }`}
                          >
                            {(Object.keys(STATUS_META) as TicketStatus[]).map((st) => (
                              <option key={st} value={st} className="text-slate-900">
                                {getStatusLabel(st, uiLang)}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-middle text-end whitespace-nowrap">
                        {(() => {
                          const breakdown = getTicketPriceBreakdown(ticket);
                          return (
                            <div className="space-y-0.5">
                              <div dir="ltr" className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                                {formatMoney(ticket.estimatedCost, ticket.currency)}
                              </div>
                              <div className="font-mono text-[10.5px] text-slate-600 tabular-nums leading-tight">
                                <span className="font-sans text-slate-500">
                                  {uiLang === 'fr' ? 'Service' : 'الخدمة'}:
                                </span>{' '}
                                <span dir="ltr" className="font-semibold text-slate-800">
                                  {formatMoney(breakdown.serviceCost, ticket.currency)}
                                </span>
                              </div>
                              <div className="font-mono text-[10.5px] text-slate-600 tabular-nums leading-tight">
                                <span className="font-sans text-slate-500">
                                  {uiLang === 'fr' ? 'Pièces' : 'القطع'}:
                                </span>{' '}
                                <span dir="ltr" className="font-semibold text-amber-800">
                                  {formatMoney(breakdown.partsCost, ticket.currency)}
                                </span>
                              </div>
                              <div dir="ltr" className="font-mono text-[10.5px] text-slate-500 tabular-nums pt-0.5 border-t border-slate-100">
                                {uiLang === 'fr' ? 'Reste' : 'باقي'}: {formatMoney(balance, ticket.currency)}
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-2.5 px-3 align-middle whitespace-nowrap font-mono text-xs text-slate-600 tabular-nums">
                        {ticket.receivedDate}
                      </td>
                      <td className="py-2.5 ps-3 pe-4 align-middle whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {balance > 0 && onCollectBalance && (
                            <button
                              type="button"
                              disabled={collectingId === ticket.id}
                              onClick={() => handleQuickCollect(ticket)}
                              title={
                                uiLang === 'fr'
                                  ? `Encaisser ${formatMoney(balance, ticket.currency)}`
                                  : `تحصيل ${formatMoney(balance, ticket.currency)}`
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 bg-emerald-100 border border-emerald-300 rounded-lg hover:bg-emerald-200/80 disabled:opacity-60 transition-colors me-1"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              {collectingId === ticket.id
                                ? '...'
                                : uiLang === 'fr'
                                  ? 'Encaisser'
                                  : 'تحصيل'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onViewTicket(ticket)}
                            title={t.actionView}
                            aria-label={t.actionView}
                            className="p-2 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onPrintTicket(ticket)}
                            title={t.actionPrint}
                            aria-label={t.actionPrint}
                            className="p-2 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditTicket(ticket)}
                            title={t.actionEdit}
                            aria-label={t.actionEdit}
                            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                          >
                            <SquarePen className="w-4 h-4" />
                          </button>
                          {isLocked && (
                            <button
                              type="button"
                              onClick={() => onCreateWarrantyTicket(ticket)}
                              title={t.actionReopenWarranty}
                              aria-label={t.actionReopenWarranty}
                              className="p-2 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPendingDelete(ticket)}
                            title={t.actionDelete}
                            aria-label={t.actionDelete}
                            className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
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
        </div>
        </>
      )}

      {pendingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-5">
            <h3 className="text-base font-bold text-slate-900 mb-1">{t.confirmDeleteTitle}</h3>
            <p className="text-sm text-slate-600 mb-1">
              <span className="font-mono font-semibold">{pendingDelete.ticketNumber}</span> ·{' '}
              {pendingDelete.clientName}
            </p>
            <p className="text-xs text-slate-500 mb-5">{t.confirmDeleteBody}</p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = pendingDelete;
                  setPendingDelete(null);
                  await onDeleteTicket(target);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                {t.actionDelete}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmBulkDelete && onDeleteTicketsBulk && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-5">
            <h3 className="text-base font-bold text-slate-900 mb-1">
              {uiLang === 'fr'
                ? `Supprimer ${selectedIds.length} fiche(s) ?`
                : `حذف ${selectedIds.length} بطاقة محددة؟`}
            </h3>
            <p className="text-xs text-slate-500 mb-5">
              {uiLang === 'fr'
                ? 'Toutes les fiches cochées seront supprimées définitivement.'
                : 'سيتم حذف جميع البطاقات المحددة نهائياً من السجل.'}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingBulk}
                onClick={() => setConfirmBulkDelete(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={deletingBulk}
                onClick={async () => {
                  const targets = tickets.filter((tk) => selectedIds.includes(tk.id));
                  if (targets.length === 0) {
                    setConfirmBulkDelete(false);
                    return;
                  }
                  setDeletingBulk(true);
                  try {
                    await onDeleteTicketsBulk(targets);
                    onClearSelection();
                  } finally {
                    setDeletingBulk(false);
                    setConfirmBulkDelete(false);
                  }
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
              >
                {deletingBulk
                  ? '...'
                  : uiLang === 'fr'
                    ? `Confirmer (${selectedIds.length})`
                    : `تأكيد الحذف (${selectedIds.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmSampleCleanup && onDeleteTicketsBulk && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5">
            <h3 className="text-base font-bold text-slate-900 mb-1">
              {uiLang === 'fr'
                ? `Supprimer les ${sampleTickets.length} fiches d’exemple ?`
                : `حذف ${sampleTickets.length} بطاقة تجريبية فقط؟`}
            </h3>
            <p className="text-xs text-slate-600 mb-3 leading-relaxed">
              {uiLang === 'fr'
                ? 'Seules les fiches d’exemple (Youssef El Amrani, Boulangerie Al Amal, Nadia Benali) seront supprimées. Tous vos vrais clients resteront intacts.'
                : 'سيتم حذف الأمثلة التجريبية المكررة فقط (Youssef El Amrani، Boulangerie Al Amal، Nadia Benali) ولن يتم المساس بأي زبون من زبائنك الحقيقيين.'}
            </p>
            <div className="mb-5 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs font-mono text-amber-950">
              {uiLang === 'fr'
                ? `-${formatMoney(sampleTotals.billed, defaultCurrency)} facturé · -${formatMoney(sampleTotals.paid, defaultCurrency)} encaissé`
                : `سيتم إزالة: ${formatMoney(sampleTotals.billed, defaultCurrency)} مفوتر · ${formatMoney(sampleTotals.paid, defaultCurrency)} محصّل`}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingBulk}
                onClick={() => setConfirmSampleCleanup(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={deletingBulk}
                onClick={async () => {
                  const targets = [...sampleTickets];
                  if (targets.length === 0) {
                    setConfirmSampleCleanup(false);
                    return;
                  }
                  setDeletingBulk(true);
                  try {
                    await onDeleteTicketsBulk(targets);
                    onClearSelection();
                  } finally {
                    setDeletingBulk(false);
                    setConfirmSampleCleanup(false);
                  }
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-60"
              >
                {deletingBulk
                  ? '...'
                  : uiLang === 'fr'
                    ? `Supprimer les exemples (${sampleTickets.length})`
                    : `تأكيد حذف الأمثلة (${sampleTickets.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
