import { Download, X } from 'lucide-react';
import {
  extractLinkedTicketNumber,
  formatMoney,
  getLocalIsoDate,
  isAutoStockOrSupplierExpense,
  isStockAllocationNote,
  printWithDocumentTitle,
  stripTicketRefFromNote,
} from '../lib/validation';
import type {
  BusinessProfileData,
  CurrencyCode,
  ExpenseCategory,
  ExpenseEntryRecord,
  ServiceTicketRecord,
  TicketStatus,
  UiLang,
} from '../types';
import { BrandEmblem } from './BrandEmblem';

export interface MonthlyBreakdownRow {
  monthIndex: number;
  labelFr: string;
  labelAr: string;
  billed: number;
  collected: number;
  balance: number;
  expenses: number;
  net: number;
  ticketCount: number;
}

export interface ClientProfitRow {
  id: string;
  date: string;
  ticketNumber: string;
  clientName: string;
  deviceType: string;
  servicePrice: number;
  collected: number;
  allocatedCost: number;
  expenseCount: number;
  profit: number;
  marginPct: number | null;
  currency: CurrencyCode;
  status?: TicketStatus;
}

interface FinancialReportModalProps {
  periodMode: 'month' | 'year' | 'all';
  periodLabel: string;
  periodFileSlug: string;
  business: BusinessProfileData;
  currency: CurrencyCode;
  uiLang: UiLang;
  totals: {
    billed: number;
    collected: number;
    balance: number;
    expenses: number;
    allocatedCost: number;
    generalExpenses: number;
    serviceProfit: number;
    netProfitBilled: number;
    net: number;
  };
  monthlyRows: MonthlyBreakdownRow[];
  profitRows: ClientProfitRow[];
  tickets: ServiceTicketRecord[];
  expenses: ExpenseEntryRecord[];
  expenseCategoryLabels: Record<ExpenseCategory, { fr: string; ar: string }>;
  onClose: () => void;
}

export function FinancialReportModal({
  periodMode,
  periodLabel,
  periodFileSlug,
  business,
  currency,
  uiLang,
  totals,
  monthlyRows,
  profitRows,
  tickets,
  expenses,
  expenseCategoryLabels,
  onClose,
}: FinancialReportModalProps) {
  const isFr = uiLang === 'fr';
  const accent = business.accentColor || '#0F172A';
  const generatedOn = getLocalIsoDate();

  const handleDownloadPdf = () => {
    printWithDocumentTitle(`Rapport-Financier-${periodFileSlug}`);
  };

  const reportTitle =
    periodMode === 'year'
      ? isFr
        ? 'Bilan annuel'
        : 'التقرير المالي السنوي'
      : periodMode === 'all'
        ? isFr
          ? 'Bilan global cumulé'
          : 'التقرير المالي الشامل'
        : isFr
          ? 'Bilan mensuel'
          : 'التقرير المالي الشهري';

  const ticketByNumber = new Map(tickets.map((t) => [t.ticketNumber.toUpperCase(), t]));

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-2 sm:p-6 overflow-y-auto print-surface">
      <div className="w-full max-w-[940px] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[96vh] print-surface">
        {/* Toolbar */}
        <div className="no-print px-5 py-3.5 bg-slate-50 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {isFr ? 'Rapport financier PDF' : 'التقرير المالي بصيغة PDF'} · {reportTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{periodLabel}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {isFr ? 'Télécharger PDF' : 'تحميل / طباعة PDF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-xl transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Financial Statement */}
        <div
          dir={isFr ? 'ltr' : 'rtl'}
          className="flex-1 overflow-y-auto bg-white text-slate-900 pdf-page-sheet"
        >
          <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />

          <div className="p-6 sm:p-10 space-y-7">
            {/* Masthead */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5 pb-6 border-b border-slate-200">
              <div className="flex items-start gap-4">
                <BrandEmblem
                  mark={business.brandMark}
                  logoUrl={business.logoUrl}
                  companyName={business.companyName}
                  accentColor={business.accentColor}
                  size="md"
                />
                <div className="space-y-1">
                  <h1 className="font-display text-xl font-bold tracking-tight text-slate-950">
                    {business.companyName || 'Étiquette Pro'}
                  </h1>
                  {business.activitySubtitle && (
                    <p className="text-xs text-slate-600">{business.activitySubtitle}</p>
                  )}
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {[business.phone, business.email, business.taxId].filter(Boolean).join(' · ')}
                  </div>
                </div>
              </div>

              <div className="text-end space-y-1 shrink-0">
                <div className="text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: accent }}>
                  {reportTitle}
                </div>
                <div className="text-lg font-bold text-slate-950">{periodLabel}</div>
                <div className="text-xs font-mono text-slate-500 tabular-nums">
                  {isFr ? `Édité le ${generatedOn}` : `تاريخ الإصدار: ${generatedOn}`}
                </div>
              </div>
            </div>

            {/* Executive Summary Band */}
            <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 rounded-xl divide-y sm:divide-y-0 divide-x divide-slate-200 rtl:divide-x-reverse overflow-hidden pdf-avoid-break">
              <div className="p-4">
                <div className="text-xs text-slate-500">{isFr ? 'Prix des services' : 'إجمالي قيمة الخدمات'}</div>
                <div dir="ltr" className="font-mono text-lg font-bold text-slate-950 tabular-nums mt-1 rtl:text-right">
                  {formatMoney(totals.billed, currency)}
                </div>
                <div dir="ltr" className="text-[11px] font-mono text-emerald-700 tabular-nums mt-0.5 rtl:text-right">
                  {isFr ? 'Encaissé :' : 'المحصّل:'} {formatMoney(totals.collected, currency)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">{isFr ? 'Coûts pièces & frais' : 'تكلفة القطع والمصاريف'}</div>
                <div dir="ltr" className="font-mono text-lg font-bold text-rose-700 tabular-nums mt-1 rtl:text-right">
                  {formatMoney(totals.allocatedCost, currency)}
                </div>
                <div dir="ltr" className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5 rtl:text-right">
                  {isFr ? 'Charges atelier :' : 'مصاريف عامة:'} {formatMoney(totals.generalExpenses, currency)}
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">{isFr ? 'Bénéfice services' : 'ربح الخدمات المباشر'}</div>
                <div
                  dir="ltr"
                  className={`font-mono text-lg font-bold tabular-nums mt-1 rtl:text-right ${
                    totals.serviceProfit < 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {formatMoney(totals.serviceProfit, currency)}
                </div>
                <div dir="ltr" className="text-[11px] font-mono text-amber-700 tabular-nums mt-0.5 rtl:text-right">
                  {isFr ? 'Reste dû :' : 'باقي عند الزبائن:'} {formatMoney(totals.balance, currency)}
                </div>
              </div>
              <div className="p-4 bg-slate-900 text-white">
                <div className="text-xs text-slate-300">{isFr ? 'Bénéfice net (caisse)' : 'الصافي النهائي (بالصندوق)'}</div>
                <div
                  dir="ltr"
                  className={`font-mono text-lg font-bold tabular-nums mt-1 rtl:text-right ${
                    totals.net < 0 ? 'text-rose-300' : 'text-white'
                  }`}
                >
                  {formatMoney(totals.net, currency)}
                </div>
                <div dir="ltr" className="text-[11px] font-mono text-slate-300 tabular-nums mt-0.5 rtl:text-right">
                  {isFr ? 'Net facturé :' : 'صافي الفوترة:'} {formatMoney(totals.netProfitBilled, currency)}
                </div>
              </div>
            </div>

            {/* Profit Bridge Summary */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-5 py-3.5 text-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pdf-avoid-break">
              <div>
                <div className="text-slate-500">{isFr ? 'Services facturés' : 'ثمن الخدمات'}</div>
                <div dir="ltr" className="font-mono font-bold text-slate-900 tabular-nums rtl:text-right">
                  {formatMoney(totals.billed, currency)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{isFr ? '− Coûts clients' : '− تكاليف الزبائن'}</div>
                <div dir="ltr" className="font-mono font-bold text-rose-700 tabular-nums rtl:text-right">
                  {formatMoney(totals.allocatedCost, currency)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{isFr ? '= Marge brute' : '= الربح المباشر'}</div>
                <div dir="ltr" className="font-mono font-bold text-emerald-700 tabular-nums rtl:text-right">
                  {formatMoney(totals.serviceProfit, currency)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{isFr ? '− Charges générales' : '− مصاريف المحل العامة'}</div>
                <div dir="ltr" className="font-mono font-bold text-rose-700 tabular-nums rtl:text-right">
                  {formatMoney(totals.generalExpenses, currency)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{isFr ? '= Bénéfice net' : '= صافي الأرباح'}</div>
                <div
                  dir="ltr"
                  className={`font-mono font-bold tabular-nums rtl:text-right ${
                    totals.netProfitBilled < 0 ? 'text-rose-700' : 'text-slate-950'
                  }`}
                >
                  {formatMoney(totals.netProfitBilled, currency)}
                </div>
              </div>
            </div>

            {/* Annual Monthly Breakdown Table */}
            {periodMode === 'year' && (
              <div className="space-y-3 pdf-avoid-break">
                <h3 className="text-sm font-bold text-slate-900">
                  {isFr ? 'Synthèse mensuelle de l’année' : 'ملخص الشهور خلال السنة'}
                </h3>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-y border-slate-900 text-slate-700 font-semibold">
                      <th className="py-2 text-start">{isFr ? 'Mois' : 'الشهر'}</th>
                      <th className="py-2 px-2 text-end">{isFr ? 'Fiches' : 'العدد'}</th>
                      <th className="py-2 px-2 text-end">{isFr ? 'Encaissé' : 'المداخيل'}</th>
                      <th className="py-2 px-2 text-end">{isFr ? 'Reste' : 'الباقي'}</th>
                      <th className="py-2 px-2 text-end">{isFr ? 'Dépenses' : 'المخروج'}</th>
                      <th className="py-2 ps-2 text-end">{isFr ? 'Net' : 'الصافي'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 font-mono tabular-nums">
                    {monthlyRows.map((row) => (
                      <tr key={row.monthIndex}>
                        <td className="py-2 font-sans font-medium text-slate-900">
                          {String(row.monthIndex + 1).padStart(2, '0')} · {isFr ? row.labelFr : row.labelAr}
                        </td>
                        <td className="py-2 px-2 text-end text-slate-500">{row.ticketCount}</td>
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
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-900 font-mono font-bold tabular-nums text-slate-950">
                      <td className="py-2.5 font-sans">{isFr ? 'Total annuel' : 'المجموع السنوي'}</td>
                      <td className="py-2.5 px-2 text-end">{tickets.length}</td>
                      <td dir="ltr" className="py-2.5 px-2 text-end text-emerald-700">
                        {formatMoney(totals.collected, currency)}
                      </td>
                      <td dir="ltr" className="py-2.5 px-2 text-end text-amber-700">
                        {formatMoney(totals.balance, currency)}
                      </td>
                      <td dir="ltr" className="py-2.5 px-2 text-end text-rose-700">
                        {formatMoney(totals.expenses, currency)}
                      </td>
                      <td dir="ltr" className="py-2.5 ps-2 text-end">
                        {formatMoney(totals.net, currency)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {/* Per-Client / Per-Service Profitability Table */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                {isFr
                  ? 'Rentabilité par client (Service − Coût pièces & frais = Bénéfice)'
                  : 'الأرباح حسب كل زبون (ثمن الخدمة − تكلفة القطع والمصاريف = الربح)'}
              </h3>
              {profitRows.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isFr ? 'Aucune fiche enregistrée sur cette période.' : 'لا توجد ملفات خلال هذه الفترة.'}
                </p>
              ) : (
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-y border-slate-900 text-slate-700 font-semibold">
                      <th className="py-2 text-start">{isFr ? 'Date / Réf.' : 'التاريخ / المرجع'}</th>
                      <th className="py-2 px-2 text-start">{isFr ? 'Client / Appareil' : 'الزبون / الجهاز'}</th>
                      <th className="py-2 px-2 text-end">{isFr ? 'Prix service' : 'ثمن الخدمة'}</th>
                      <th className="py-2 px-2 text-end">{isFr ? 'Coût pièces/frais' : 'تكلفة القطع/المصاريف'}</th>
                      <th className="py-2 px-2 text-end">{isFr ? 'Bénéfice' : 'الربح'}</th>
                      <th className="py-2 ps-2 text-end">{isFr ? 'Marge' : 'النسبة'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {profitRows.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          <div>{row.date}</div>
                          <div dir="ltr" className="text-[10px] font-semibold text-slate-700 rtl:text-right">
                            {row.ticketNumber}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-slate-900">
                          <div className="font-medium">{row.clientName}</div>
                          <div className="text-[11px] text-slate-400">{row.deviceType}</div>
                        </td>
                        <td dir="ltr" className="py-2 px-2 font-mono text-end tabular-nums whitespace-nowrap">
                          {formatMoney(row.servicePrice, row.currency)}
                        </td>
                        <td dir="ltr" className="py-2 px-2 font-mono text-rose-700 text-end tabular-nums whitespace-nowrap">
                          {formatMoney(row.allocatedCost, row.currency)}
                        </td>
                        <td
                          dir="ltr"
                          className={`py-2 px-2 font-mono font-bold text-end tabular-nums whitespace-nowrap ${
                            row.profit < 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {formatMoney(row.profit, row.currency)}
                        </td>
                        <td dir="ltr" className="py-2 ps-2 font-mono text-end text-slate-600 tabular-nums whitespace-nowrap">
                          {row.marginPct === null ? '—' : `${row.marginPct}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-900 font-mono font-bold tabular-nums text-slate-950">
                      <td colSpan={2} className="py-2.5 font-sans">
                        {isFr ? 'Total services clients' : 'مجموع خدمات الزبائن'}
                      </td>
                      <td dir="ltr" className="py-2.5 px-2 text-end">
                        {formatMoney(totals.billed, currency)}
                      </td>
                      <td dir="ltr" className="py-2.5 px-2 text-end text-rose-700">
                        {formatMoney(totals.allocatedCost, currency)}
                      </td>
                      <td
                        dir="ltr"
                        className={`py-2.5 px-2 text-end ${
                          totals.serviceProfit < 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatMoney(totals.serviceProfit, currency)}
                      </td>
                      <td dir="ltr" className="py-2.5 ps-2 text-end">
                        {totals.billed > 0 ? `${Math.round((totals.serviceProfit / totals.billed) * 100)}%` : '—'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>

            {/* Itemized Expenses */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                {isFr ? 'Détail des dépenses (pièces clients & charges générales)' : 'تفصيل المصاريف (مخصصة للزبائن وعامة للمحل)'}
              </h3>
              {expenses.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isFr ? 'Aucune dépense enregistrée sur cette période.' : 'لا توجد مصاريف مسجلة خلال هذه الفترة.'}
                </p>
              ) : (
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-y border-slate-300 text-slate-600 font-semibold">
                      <th className="py-2 text-start">{isFr ? 'Date' : 'التاريخ'}</th>
                      <th className="py-2 px-2 text-start">{isFr ? 'Catégorie' : 'الصنف'}</th>
                      <th className="py-2 px-2 text-start">{isFr ? 'Client / Fiche' : 'الزبون / الملف'}</th>
                      <th className="py-2 px-2 text-start">{isFr ? 'Libellé / Détail' : 'البيان'}</th>
                      <th className="py-2 ps-2 text-end">{isFr ? 'Montant' : 'المبلغ'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {expenses.map((ex) => {
                      const linkedRef = extractLinkedTicketNumber(ex.note || '');
                      const fromStock = isStockAllocationNote(ex.note || '');
                      const autoStockSup = isAutoStockOrSupplierExpense(ex.label, ex.note);
                      const linkedTicket = linkedRef ? ticketByNumber.get(linkedRef.toUpperCase()) : undefined;
                      const cleanNote = stripTicketRefFromNote(ex.note || '');
                      return (
                        <tr key={ex.id}>
                          <td className="py-2 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                            {ex.date}
                          </td>
                          <td className="py-2 px-2 text-slate-700 whitespace-nowrap">
                            {isFr ? expenseCategoryLabels[ex.category].fr : expenseCategoryLabels[ex.category].ar}
                            {fromStock && (
                              <span className="ms-1 text-[10px] font-semibold text-slate-500">
                                ({isFr ? 'Stock' : 'مخزون'})
                              </span>
                            )}
                            {autoStockSup && (
                              <span className="ms-1 text-[10px] font-semibold text-slate-500">
                                ({isFr ? 'Hors caisse' : 'خارج الصندوق'})
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-slate-700 whitespace-nowrap">
                            {linkedRef ? (
                              <span>
                                <span dir="ltr" className="font-mono font-semibold text-blue-800">{linkedRef}</span>
                                {linkedTicket ? ` · ${linkedTicket.clientName}` : ''}
                              </span>
                            ) : (
                              <span className="text-slate-400">{isFr ? 'Général' : 'عام'}</span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-slate-900">
                            {ex.label}
                            {cleanNote && <span className="text-slate-400"> · {cleanNote}</span>}
                          </td>
                          <td
                            dir="ltr"
                            className={`py-2 ps-2 font-mono font-semibold text-end tabular-nums whitespace-nowrap ${
                              fromStock ? 'text-slate-700' : 'text-rose-700'
                            }`}
                          >
                            {formatMoney(ex.amount, ex.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Signature Footer */}
            <div className="pt-8 border-t border-slate-200 flex items-end justify-between gap-8 pdf-avoid-break">
              <div className="text-[11px] text-slate-500 space-y-0.5">
                <div className="font-semibold text-slate-700">
                  {business.companyName || 'Étiquette Pro'}
                </div>
                <div>{isFr ? 'Document comptable interne généré automatiquement.' : 'تقرير مالي داخلي صادر عن النظام.'}</div>
              </div>
              <div className="w-56 border-b border-slate-400 pb-1 text-end text-xs text-slate-500">
                {isFr ? 'Cachet & Signature' : 'الختم والتوقيع'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

