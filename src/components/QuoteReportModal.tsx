import { Printer, X } from 'lucide-react';
import { formatMoney, printWithDocumentTitle } from '../lib/validation';
import type { BusinessProfileData, QuoteRecord, UiLang } from '../types';

interface QuoteReportModalProps {
  quote: QuoteRecord;
  business: BusinessProfileData;
  uiLang: UiLang;
  onClose: () => void;
}

export function QuoteReportModal({
  quote,
  business,
  uiLang,
  onClose,
}: QuoteReportModalProps) {
  const isFr = uiLang === 'fr';
  const taxable = Math.max(0, quote.subtotal - quote.discount);
  const taxAmount = taxable * (quote.taxRate / 100);

  const handlePrintPdf = () => {
    printWithDocumentTitle(`Devis_${quote.quoteNumber}_${quote.clientName}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-5 overflow-y-auto print-surface">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[94vh] print-surface shadow-xl">
        <div className="no-print px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              {isFr ? 'Devis commercial (PDF)' : 'عرض سعر رسمي (PDF)'} ·{' '}
              <span dir="ltr" className="font-mono text-slate-700">
                {quote.quoteNumber}
              </span>
            </h2>
            <p className="text-xs text-slate-500">{quote.clientName}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              {isFr ? 'Télécharger / Imprimer PDF' : 'تحميل / طباعة PDF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-8 print-surface">
          <div className="pdf-page-sheet bg-white mx-auto max-w-[794px] p-8 sm:p-12 border border-slate-200 text-slate-900 space-y-8">
            {/* Editorial Masthead */}
            <header className="flex flex-wrap items-start justify-between gap-6 pb-6 border-b-2 border-slate-900">
              <div className="space-y-1 max-w-sm">
                <div className="flex items-center gap-2.5">
                  {business.logoUrl ? (
                    <img
                      src={business.logoUrl}
                      alt={business.companyName}
                      className="w-9 h-9 object-contain rounded"
                    />
                  ) : null}
                  <h1 className="text-xl font-bold tracking-tight text-slate-950">
                    {business.companyName}
                  </h1>
                </div>
                {business.activitySubtitle && (
                  <p className="text-xs font-medium text-slate-600">{business.activitySubtitle}</p>
                )}
                <div className="text-xs text-slate-500 space-y-0.5 pt-1">
                  {business.address && <div>{business.address}</div>}
                  <div dir="ltr" className="font-mono rtl:text-right">
                    {[business.phone, business.secondaryPhone].filter(Boolean).join(' · ')}
                  </div>
                  {business.email && <div dir="ltr" className="rtl:text-right">{business.email}</div>}
                  {business.taxId && (
                    <div dir="ltr" className="font-mono text-[11px] rtl:text-right">
                      {business.taxId}
                    </div>
                  )}
                </div>
              </div>

              <div className="text-end space-y-1">
                <div className="text-xs uppercase tracking-[0.18em] font-semibold text-slate-500">
                  {isFr ? 'Devis Commercial' : 'عرض سعر'}
                </div>
                <div dir="ltr" className="font-mono text-2xl font-bold tracking-tight text-slate-950">
                  {quote.quoteNumber}
                </div>
                <div className="text-xs text-slate-600 pt-1 space-y-0.5">
                  <div>
                    {isFr ? 'Date :' : 'التاريخ:'}{' '}
                    <span dir="ltr" className="font-mono font-medium">
                      {quote.issueDate}
                    </span>
                  </div>
                  {quote.validUntil && (
                    <div>
                      {isFr ? 'Valable jusqu’au :' : 'صالح حتى:'}{' '}
                      <span dir="ltr" className="font-mono font-medium">
                        {quote.validUntil}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </header>

            {/* Client & Subject */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-6 border-b border-slate-200 text-xs">
              <div>
                <div className="uppercase tracking-wider text-[10px] font-semibold text-slate-400 mb-1.5">
                  {isFr ? 'Client' : 'الزبون'}
                </div>
                <div className="text-sm font-bold text-slate-950">{quote.clientName}</div>
                {quote.clientPhone && (
                  <div dir="ltr" className="font-mono text-slate-600 mt-0.5 rtl:text-right">
                    {quote.clientPhone}
                  </div>
                )}
                {quote.clientAddress && (
                  <div className="text-slate-600 mt-0.5">{quote.clientAddress}</div>
                )}
              </div>
              <div>
                <div className="uppercase tracking-wider text-[10px] font-semibold text-slate-400 mb-1.5">
                  {isFr ? 'Objet / Équipement' : 'الموضوع / الجهاز'}
                </div>
                <div className="text-sm font-semibold text-slate-900">
                  {quote.deviceSummary || (isFr ? 'Prestation Froid & Climatisation' : 'خدمة التبريد والتكييف')}
                </div>
              </div>
            </section>

            {/* Items Table */}
            <section>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b-2 border-slate-900 text-slate-600 uppercase tracking-wider text-[10px]">
                    <th className="py-2.5 text-start font-semibold">
                      {isFr ? 'Désignation' : 'البيان'}
                    </th>
                    <th className="py-2.5 text-end font-semibold w-20">
                      {isFr ? 'Qté' : 'الكمية'}
                    </th>
                    <th className="py-2.5 text-end font-semibold w-32">
                      {isFr ? 'Prix unit.' : 'سعر الوحدة'}
                    </th>
                    <th className="py-2.5 text-end font-semibold w-32">
                      {isFr ? 'Montant HT' : 'المبلغ'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {quote.items.map((item, idx) => (
                    <tr key={idx} className="pdf-avoid-break">
                      <td className="py-3 text-slate-900 font-medium">{item.label}</td>
                      <td dir="ltr" className="py-3 text-end font-mono tabular-nums text-slate-700">
                        {item.qty}
                      </td>
                      <td dir="ltr" className="py-3 text-end font-mono tabular-nums text-slate-700">
                        {formatMoney(item.unitPrice, quote.currency)}
                      </td>
                      <td dir="ltr" className="py-3 text-end font-mono tabular-nums font-semibold text-slate-950">
                        {formatMoney(item.qty * item.unitPrice, quote.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {/* Totals Block */}
            <section className="flex justify-end pt-2">
              <div className="w-full sm:w-80 space-y-2 text-xs">
                <div className="flex justify-between py-1 text-slate-600">
                  <span>{isFr ? 'Sous-total HT' : 'المجموع قبل الخصم'}</span>
                  <span dir="ltr" className="font-mono tabular-nums font-medium text-slate-900">
                    {formatMoney(quote.subtotal, quote.currency)}
                  </span>
                </div>
                {quote.discount > 0 && (
                  <div className="flex justify-between py-1 text-slate-600">
                    <span>{isFr ? 'Remise' : 'خصم'}</span>
                    <span dir="ltr" className="font-mono tabular-nums text-emerald-700">
                      -{formatMoney(quote.discount, quote.currency)}
                    </span>
                  </div>
                )}
                {quote.taxRate > 0 && (
                  <div className="flex justify-between py-1 text-slate-600">
                    <span>{isFr ? `TVA (${quote.taxRate}%)` : `الضريبة (${quote.taxRate}%)`}</span>
                    <span dir="ltr" className="font-mono tabular-nums text-slate-900">
                      {formatMoney(taxAmount, quote.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-3 mt-2 border-t-2 border-slate-900 text-sm font-bold text-slate-950">
                  <span>{isFr ? 'Total TTC' : 'المجموع النهائي'}</span>
                  <span dir="ltr" className="font-mono tabular-nums text-base">
                    {formatMoney(quote.total, quote.currency)}
                  </span>
                </div>
              </div>
            </section>

            {/* Notes & Signatures */}
            {quote.notes && (
              <section className="pt-4 border-t border-slate-200 text-xs text-slate-600 whitespace-pre-line">
                <div className="uppercase tracking-wider text-[10px] font-semibold text-slate-400 mb-1">
                  {isFr ? 'Conditions & Remarques' : 'الشروط والملاحظات'}
                </div>
                {quote.notes}
              </section>
            )}

            <footer className="pdf-avoid-break grid grid-cols-2 gap-10 pt-8 border-t border-slate-200 text-xs">
              <div>
                <div className="font-semibold text-slate-700 mb-12">
                  {isFr ? 'Cachet & Signature Entreprise' : 'ختم وتوقيع الشركة'}
                </div>
                <div className="border-t border-slate-300 pt-1 text-[10px] text-slate-400">
                  {business.companyName}
                </div>
              </div>
              <div>
                <div className="font-semibold text-slate-700 mb-12">
                  {isFr ? 'Bon pour accord — Signature Client' : 'موافقة وتوقيع الزبون'}
                </div>
                <div className="border-t border-slate-300 pt-1 text-[10px] text-slate-400">
                  {quote.clientName}
                </div>
              </div>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}
