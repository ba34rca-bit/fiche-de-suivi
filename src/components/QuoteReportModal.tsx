import { Phone, Printer, X } from 'lucide-react';
import { formatMoney, printWithDocumentTitle } from '../lib/validation';
import type { BusinessProfileData, QuoteRecord, UiLang } from '../types';
import { BrandEmblem } from './BrandEmblem';
import { WhatsAppIcon } from './WhatsAppIcon';

interface QuoteReportModalProps {
  quote: QuoteRecord;
  business: BusinessProfileData;
  uiLang: UiLang;
  onClose: () => void;
}

const STATUS_BADGE: Record<QuoteRecord['status'], { fr: string; ar: string }> = {
  draft: { fr: 'Brouillon', ar: 'مسودة' },
  sent: { fr: 'Envoyé', ar: 'مُرسَل' },
  accepted: { fr: 'Accepté', ar: 'مقبول' },
  rejected: { fr: 'Refusé', ar: 'مرفوض' },
  converted: { fr: 'Converti en fiche', ar: 'محوّل لتذكرة' },
};

export function QuoteReportModal({
  quote,
  business,
  uiLang,
  onClose,
}: QuoteReportModalProps) {
  const isFr = uiLang === 'fr';
  const accent = business.accentColor || '#0F172A';
  const netHt = Math.max(0, quote.subtotal - quote.discount);
  const taxAmount = netHt * (quote.taxRate / 100);

  // Extract optional acompte percentage from notes if formatted by the Devis builder (e.g. "Acompte: 30%" or "تسبيق: 30%")
  const acompteMatch = (quote.notes || '').match(/(?:Acompte|تسبيق)[^0-9]{0,10}(\d{1,3})\s*%/i);
  const acomptePct = acompteMatch ? Math.min(100, Math.max(0, Number(acompteMatch[1]))) : 0;
  const acompteAmount = acomptePct > 0 ? quote.total * (acomptePct / 100) : 0;
  const remainingAmount = acomptePct > 0 ? Math.max(0, quote.total - acompteAmount) : 0;

  const handlePrintPdf = () => {
    printWithDocumentTitle(`Devis_${quote.quoteNumber}_${quote.clientName}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-3 sm:p-5 overflow-y-auto print-surface">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[94vh] print-surface shadow-2xl">
        <div className="no-print px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              {isFr ? 'Télécharger / Imprimer PDF' : 'تحميل / طباعة PDF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-xl"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          dir={isFr ? 'ltr' : 'rtl'}
          className="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-8 print-surface"
        >
          <div className="pdf-page-sheet bg-white mx-auto max-w-[794px] border border-slate-200 text-slate-900 overflow-hidden">
            <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />

            <div className="p-8 sm:p-11 space-y-8">
              {/* Editorial Masthead */}
              <header className="flex flex-wrap items-start justify-between gap-6 pb-6 border-b border-slate-200">
                <div className="flex items-start gap-4 max-w-sm">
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
                      <p className="text-xs font-medium text-slate-600">{business.activitySubtitle}</p>
                    )}
                    <div className="text-xs text-slate-500 space-y-0.5 pt-1">
                      {business.address && <div>{business.address}</div>}
                      {(business.phone || business.secondaryPhone) && (
                        <div
                          dir="ltr"
                          className="font-mono flex flex-wrap items-center gap-x-3 gap-y-0.5 rtl:justify-end"
                        >
                          {business.phone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="w-3 h-3 text-slate-500 shrink-0" />
                              {business.phone}
                            </span>
                          )}
                          {business.secondaryPhone && (
                            <span className="inline-flex items-center gap-1">
                              <WhatsAppIcon className="w-3 h-3 text-emerald-700 shrink-0" />
                              {business.secondaryPhone}
                            </span>
                          )}
                        </div>
                      )}
                      {business.email && <div dir="ltr" className="rtl:text-right">{business.email}</div>}
                      {business.taxId && (
                        <div dir="ltr" className="font-mono text-[11px] text-slate-400 rtl:text-right">
                          {business.taxId}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-end space-y-1">
                  <div
                    className="text-[11px] uppercase tracking-[0.18em] font-bold"
                    style={{ color: accent }}
                  >
                    {isFr ? 'Devis Commercial' : 'عرض سعر رسمي'}
                  </div>
                  <div dir="ltr" className="font-mono text-2xl font-bold tracking-tight text-slate-950">
                    {quote.quoteNumber}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500">
                    {isFr ? STATUS_BADGE[quote.status].fr : STATUS_BADGE[quote.status].ar}
                  </div>
                  <div className="text-xs text-slate-600 pt-1.5 space-y-0.5">
                    <div>
                      {isFr ? 'Date :' : 'التاريخ:'}{' '}
                      <span dir="ltr" className="font-mono font-semibold">
                        {quote.issueDate}
                      </span>
                    </div>
                    {quote.validUntil && (
                      <div>
                        {isFr ? 'Valable jusqu’au :' : 'صالح حتى:'}{' '}
                        <span dir="ltr" className="font-mono font-semibold">
                          {quote.validUntil}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </header>

              {/* Client & Subject */}
              <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 p-5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                <div className="space-y-1">
                  <div className="uppercase tracking-wider text-[10px] font-bold text-slate-400">
                    {isFr ? 'Client destinataire' : 'موجّه إلى الزبون'}
                  </div>
                  <div className="text-sm font-bold text-slate-950">{quote.clientName}</div>
                  {quote.clientPhone && (
                    <div dir="ltr" className="font-mono text-slate-600 rtl:text-right">
                      {quote.clientPhone}
                    </div>
                  )}
                  {quote.clientAddress && (
                    <div className="text-slate-600">{quote.clientAddress}</div>
                  )}
                </div>
                <div className="space-y-1">
                  <div className="uppercase tracking-wider text-[10px] font-bold text-slate-400">
                    {isFr ? 'Objet / Équipement concerné' : 'الموضوع / الجهاز المعني'}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 leading-snug">
                    {quote.deviceSummary || (isFr ? 'Prestation Froid & Climatisation' : 'خدمة التبريد والتكييف')}
                  </div>
                  {quote.convertedTicketNumber && (
                    <div dir="ltr" className="font-mono text-[11px] text-emerald-700 rtl:text-right">
                      {isFr ? 'Réf. fiche :' : 'رقم التذكرة:'} {quote.convertedTicketNumber}
                    </div>
                  )}
                </div>
              </section>

              {/* Numbered Items Table */}
              <section>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b-2 border-slate-900 text-slate-600 uppercase tracking-wider text-[10px]">
                      <th className="py-2.5 pe-2 text-start font-semibold w-8">#</th>
                      <th className="py-2.5 text-start font-semibold">
                        {isFr ? 'Désignation des prestations / fournitures' : 'البيان (الخدمة أو القطعة)'}
                      </th>
                      <th className="py-2.5 px-2 text-end font-semibold w-16">
                        {isFr ? 'Qté' : 'الكمية'}
                      </th>
                      <th className="py-2.5 px-2 text-end font-semibold w-28">
                        {isFr ? 'P.U. HT' : 'سعر الوحدة'}
                      </th>
                      <th className="py-2.5 ps-2 text-end font-semibold w-28">
                        {isFr ? 'Total HT' : 'المجموع'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {quote.items.map((item, idx) => (
                      <tr key={idx} className="pdf-avoid-break">
                        <td className="py-3 pe-2 font-mono text-slate-400 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </td>
                        <td className="py-3 text-slate-900 font-medium">{item.label}</td>
                        <td dir="ltr" className="py-3 px-2 text-end font-mono tabular-nums text-slate-700">
                          {item.qty}
                        </td>
                        <td dir="ltr" className="py-3 px-2 text-end font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatMoney(item.unitPrice, quote.currency)}
                        </td>
                        <td dir="ltr" className="py-3 ps-2 text-end font-mono tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                          {formatMoney(item.qty * item.unitPrice, quote.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {/* Totals Block */}
              <section className="flex flex-col sm:flex-row justify-between gap-6 pt-2 pdf-avoid-break">
                <div className="flex-1 text-xs text-slate-500 space-y-1.5">
                  {quote.validUntil && (
                    <p>
                      {isFr
                        ? `Cette offre est valable jusqu’au ${quote.validUntil}.`
                        : `هذا العرض صالح إلى غاية ${quote.validUntil}.`}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-400">
                    {isFr
                      ? 'Merci de nous retourner ce devis daté et signé avec la mention « Bon pour accord ».'
                      : 'المرجو تأكيد الموافقة بالتوقيع على هذا العرض قبل بدء الأشغال.'}
                  </p>
                </div>

                <div className="w-full sm:w-80 space-y-2 text-xs">
                  <div className="flex justify-between py-1 text-slate-600">
                    <span>{isFr ? 'Sous-total HT' : 'المجموع قبل الخصم'}</span>
                    <span dir="ltr" className="font-mono tabular-nums font-medium text-slate-900">
                      {formatMoney(quote.subtotal, quote.currency)}
                    </span>
                  </div>
                  {quote.discount > 0 && (
                    <>
                      <div className="flex justify-between py-1 text-slate-600">
                        <span>{isFr ? 'Remise accordée' : 'الخصم'}</span>
                        <span dir="ltr" className="font-mono tabular-nums text-emerald-700 font-medium">
                          −{formatMoney(quote.discount, quote.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between py-1 text-slate-700 font-medium border-t border-slate-100">
                        <span>{isFr ? 'Net HT' : 'الصافي قبل الضريبة'}</span>
                        <span dir="ltr" className="font-mono tabular-nums">
                          {formatMoney(netHt, quote.currency)}
                        </span>
                      </div>
                    </>
                  )}
                  {quote.taxRate > 0 && (
                    <div className="flex justify-between py-1 text-slate-600">
                      <span>{isFr ? `TVA (${quote.taxRate}%)` : `الضريبة (${quote.taxRate}%)`}</span>
                      <span dir="ltr" className="font-mono tabular-nums text-slate-900">
                        {formatMoney(taxAmount, quote.currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-baseline px-3 py-2.5 mt-2 rounded-lg bg-slate-900 text-white font-bold">
                    <span className="text-xs uppercase tracking-wider">
                      {isFr ? 'Total TTC' : 'المجموع النهائي'}
                    </span>
                    <span dir="ltr" className="font-mono tabular-nums text-base">
                      {formatMoney(quote.total, quote.currency)}
                    </span>
                  </div>
                  {acomptePct > 0 && (
                    <div className="pt-2 space-y-1 text-[11px]">
                      <div className="flex justify-between text-slate-700 font-semibold">
                        <span>
                          {isFr ? `Acompte (${acomptePct}%)` : `التسبيق عند التأكيد (${acomptePct}%)`}
                        </span>
                        <span dir="ltr" className="font-mono tabular-nums">
                          {formatMoney(acompteAmount, quote.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-500">
                        <span>{isFr ? 'Solde à la livraison' : 'الباقي عند التسليم'}</span>
                        <span dir="ltr" className="font-mono tabular-nums">
                          {formatMoney(remainingAmount, quote.currency)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Notes & Conditions */}
              {quote.notes && (
                <section className="pt-4 border-t border-slate-200 text-xs text-slate-700 whitespace-pre-line leading-relaxed pdf-avoid-break">
                  <div className="uppercase tracking-wider text-[10px] font-bold text-slate-400 mb-1.5">
                    {isFr ? 'Conditions commerciales & Remarques' : 'الشروط التجارية والملاحظات'}
                  </div>
                  {quote.notes}
                </section>
              )}

              {/* Signatures */}
              <footer className="pdf-avoid-break grid grid-cols-2 gap-10 pt-8 border-t border-slate-200 text-xs">
                <div>
                  <div className="font-semibold text-slate-800 mb-14">
                    {isFr ? 'Cachet & Signature Entreprise' : 'ختم وتوقيع الشركة'}
                  </div>
                  <div className="border-t border-slate-300 pt-1.5 text-[10px] text-slate-500">
                    {business.companyName || 'Étiquette Pro'}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-800 mb-14">
                    {isFr ? 'Bon pour accord — Signature Client' : 'موافقة وتوقيع الزبون'}
                  </div>
                  <div className="border-t border-slate-300 pt-1.5 text-[10px] text-slate-500">
                    {quote.clientName} · {isFr ? 'Date & Signature' : 'التاريخ والتوقيع'}
                  </div>
                </div>
              </footer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
