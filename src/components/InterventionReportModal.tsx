import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { Download, Eraser, Link2, Phone, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { getStatusLabel } from '../lib/i18n';
import { INTERVENTION_TYPE_LABELS } from '../lib/presets';
import {
  buildPublicTrackingUrl,
  formatMoney,
  printWithDocumentTitle,
  stripPriceSplitTagFromNotes,
} from '../lib/validation';
import type {
  BusinessProfileData,
  InterventionEntryRecord,
  ServiceTicketRecord,
  UiLang,
} from '../types';
import { BrandEmblem } from './BrandEmblem';
import { WhatsAppIcon } from './WhatsAppIcon';

interface InterventionReportModalProps {
  ticket: ServiceTicketRecord;
  business: BusinessProfileData;
  interventions: InterventionEntryRecord[];
  uiLang: UiLang;
  trackToken?: string;
  onEnableTracking?: () => Promise<void>;
  onClose: () => void;
}

export function InterventionReportModal({
  ticket,
  business,
  interventions,
  uiLang,
  trackToken,
  onEnableTracking,
  onClose,
}: InterventionReportModalProps) {
  const isFr = uiLang === 'fr';
  const [enablingTrack, setEnablingTrack] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasSignature, setHasSignature] = useState(false);

  const accent = business.accentColor || '#0F172A';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  const getPoint = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    if (!hasSignature) setHasSignature(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  };

  const interventionsTotal = interventions.reduce((sum, entry) => sum + (entry.cost || 0), 0);
  const grandTotal = ticket.estimatedCost > 0 ? ticket.estimatedCost : interventionsTotal;
  const paid = Math.min(grandTotal > 0 ? grandTotal : ticket.depositPaid, ticket.depositPaid || 0);
  const balance = Math.max(0, grandTotal - (ticket.depositPaid || 0));
  const isPaidFull = grandTotal > 0 && balance === 0;
  // When public tracking is enabled, encode the live customer tracking URL (?track=TRK-...).
  // Otherwise encode a clean readable Bon summary (with REF:) so scanning never opens an unrelated page,
  // while the in-app scanner can still parse REF: to open the full internal ticket.
  const qrPayload = trackToken
    ? buildPublicTrackingUrl(trackToken)
    : [
        business.companyName || 'Étiquette Pro',
        `REF: ${ticket.ticketNumber}`,
        `${isFr ? 'Date' : 'التاريخ'}: ${ticket.receivedDate}`,
        `${isFr ? 'Appareil' : 'الجهاز'}: ${[ticket.deviceType, ticket.deviceBrand].filter(Boolean).join(' ')}`,
        `${isFr ? 'Statut' : 'الحالة'}: ${getStatusLabel(ticket.status, uiLang)}`,
        grandTotal > 0
          ? `${isFr ? 'Total' : 'الإجمالي'}: ${formatMoney(grandTotal, ticket.currency)} | ${isFr ? 'Reste' : 'الباقي'}: ${formatMoney(balance, ticket.currency)}`
          : '',
        business.phone ? `${isFr ? 'Tel' : 'الهاتف'}: ${business.phone}` : '',
      ]
        .filter(Boolean)
        .join('\n');

  const handleActivateQrTracking = async () => {
    if (!onEnableTracking) return;
    setEnablingTrack(true);
    try {
      await onEnableTracking();
    } finally {
      setEnablingTrack(false);
    }
  };

  const handleDownloadPdf = () => {
    printWithDocumentTitle(`Bon-${ticket.ticketNumber}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-2 sm:p-6 overflow-y-auto print-surface">
      <div className="w-full max-w-[820px] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[96vh] print-surface">
        {/* Clean Floating Toolbar */}
        <div className="no-print px-5 py-3.5 bg-slate-50 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              {isFr ? 'Bon d’intervention & Reçu' : 'وصل التدخل والفاتورة'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {trackToken
                ? isFr
                  ? 'Le QR ouvre directement la page de suivi client.'
                  : 'رمز QR يفتح صفحة تتبع الزبون مباشرة.'
                : isFr
                  ? 'Le QR contient le résumé du bon (activez le suivi pour un lien en direct).'
                  : 'رمز QR يحتوي ملخص الوصل (فعّل التتبع للحصول على رابط مباشر).'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!trackToken && onEnableTracking && (
              <button
                type="button"
                disabled={enablingTrack}
                onClick={handleActivateQrTracking}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5" />
                {isFr ? 'Activer suivi QR' : 'تفعيل رابط التتبع'}
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {isFr ? 'Télécharger PDF' : 'تحميل / طباعة PDF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Swiss-Editorial A4 Sheet */}
        <div
          dir={isFr ? 'ltr' : 'rtl'}
          className="flex-1 overflow-y-auto bg-white text-slate-900 pdf-page-sheet"
        >
          {/* Accent Top Hairline */}
          <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />

          <div className="p-6 sm:p-10 space-y-8">
            {/* Editorial Masthead */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-6 border-b border-slate-200">
              <div className="flex items-start gap-4 min-w-0">
                <BrandEmblem
                  mark={business.brandMark}
                  logoUrl={business.logoUrl}
                  companyName={business.companyName}
                  accentColor={business.accentColor}
                  size="md"
                />
                <div className="min-w-0 space-y-1">
                  <h1 className="font-display text-xl font-bold tracking-tight text-slate-950">
                    {business.companyName || 'Étiquette Pro'}
                  </h1>
                  {business.activitySubtitle && (
                    <p className="text-xs text-slate-600">{business.activitySubtitle}</p>
                  )}
                  <div className="text-xs text-slate-500 pt-1 space-y-0.5">
                    {(business.phone || business.secondaryPhone) && (
                      <div
                        dir="ltr"
                        className="font-mono tabular-nums flex flex-wrap items-center gap-x-3 gap-y-0.5 rtl:justify-end"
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
                    {business.address && <div>{business.address}</div>}
                    {business.taxId && (
                      <div className="font-mono text-[11px] text-slate-600">{business.taxId}</div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex sm:flex-col items-end justify-between sm:justify-start gap-3 shrink-0">
                <div className="text-end space-y-1">
                  <div
                    className="text-xs font-semibold tracking-wide"
                    style={{ color: accent }}
                  >
                    {isFr ? 'Bon d’intervention' : 'وصل تدخل وصيانة'}
                  </div>
                  <div
                    dir="ltr"
                    className="font-mono text-lg font-bold tracking-tight text-slate-950 tabular-nums"
                  >
                    {ticket.ticketNumber}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {ticket.receivedDate}
                  </div>
                  <div className="text-xs font-medium text-slate-700">
                    {getStatusLabel(ticket.status, uiLang)}
                  </div>
                </div>

                <div className="flex flex-col items-center gap-1">
                  <div className="bg-white p-2 border border-slate-200 rounded-md">
                    <QRCodeSVG
                      value={qrPayload}
                      size={76}
                      level="M"
                      fgColor="#0f172a"
                      bgColor="#FFFFFF"
                    />
                  </div>
                  <span className="text-[10px] font-medium text-slate-500">
                    {trackToken
                      ? isFr
                        ? 'Suivi en direct'
                        : 'تتبع مباشر'
                      : isFr
                        ? 'Infos du bon'
                        : 'بيانات الوصل'}
                  </span>
                </div>
              </div>
            </div>

            {/* Two-Column Hairline Metadata (Zero Box Soup) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pb-6 border-b border-slate-200 pdf-avoid-break">
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-500">
                  {isFr ? 'Facturé à / Client' : 'الزبون / الموقع'}
                </div>
                <div className="text-base font-bold text-slate-950">{ticket.clientName}</div>
                <div
                  dir="ltr"
                  className="text-sm font-mono text-slate-700 tabular-nums rtl:text-right"
                >
                  {ticket.clientPhone}
                </div>
                {ticket.clientEmail && (
                  <div className="text-xs text-slate-600">{ticket.clientEmail}</div>
                )}
                {ticket.clientAddress && (
                  <div className="text-xs text-slate-600 leading-relaxed">{ticket.clientAddress}</div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-500">
                  {isFr ? 'Équipement concerné' : 'الجهاز والمواصفات'}
                </div>
                <div className="text-base font-bold text-slate-950">{ticket.deviceType}</div>
                <div className="text-sm text-slate-700">
                  {[ticket.deviceBrand, ticket.deviceModel].filter(Boolean).join(' ') || '—'}
                </div>
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums">
                  {ticket.capacity && <span>{ticket.capacity}</span>}
                  {ticket.capacity && ticket.refrigerantGas && <span aria-hidden="true">·</span>}
                  {ticket.refrigerantGas && <span>{ticket.refrigerantGas}</span>}
                  {ticket.serialNumber && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr">S/N: {ticket.serialNumber}</span>
                    </>
                  )}
                </div>
                {(ticket.technicianName || ticket.nextMaintenanceDate || ticket.warrantyDays > 0) && (
                  <div className="text-xs text-slate-500 pt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    {ticket.technicianName && (
                      <span>
                        {isFr ? 'Technicien :' : 'الفني:'}{' '}
                        <strong className="font-medium text-slate-800">{ticket.technicianName}</strong>
                      </span>
                    )}
                    {ticket.warrantyDays > 0 && (
                      <span className="tabular-nums">
                        {isFr ? 'Garantie :' : 'الضمان:'}{' '}
                        <strong className="font-medium text-slate-800">
                          {ticket.warrantyDays} {isFr ? 'jours' : 'يوماً'}
                        </strong>
                      </span>
                    )}
                    {ticket.nextMaintenanceDate && (
                      <span className="font-mono tabular-nums">
                        {isFr ? 'Entretien :' : 'الصيانة القادمة:'}{' '}
                        <strong className="font-medium text-slate-800">
                          {ticket.nextMaintenanceDate}
                        </strong>
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Clean Editorial Scope & Lines Table */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 pb-2">
                <div>
                  <div className="text-xs font-medium text-slate-500 mb-1">
                    {isFr ? 'Demande / Panne signalée' : 'الطلب / العطل المسجّل'}
                  </div>
                  <p className="text-sm text-slate-900 leading-relaxed">{ticket.reportedIssue}</p>
                </div>
                {(ticket.constat ?? '').trim().length > 0 && (
                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Constat / Diagnostic' : 'نتائج المعاينة (Constat)'}
                    </div>
                    <p className="text-sm text-slate-900 leading-relaxed">{ticket.constat}</p>
                  </div>
                )}
                {ticket.servicePerformed && (
                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-xs font-medium text-slate-500 mb-1">
                      {isFr ? 'Travaux réalisés & observations' : 'الأعمال المنجزة والملاحظات'}
                    </div>
                    <p className="text-sm text-slate-900 leading-relaxed">{ticket.servicePerformed}</p>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-y border-slate-900 text-xs font-semibold text-slate-700">
                      <th className="py-2.5 text-start">{isFr ? 'Date' : 'التاريخ'}</th>
                      <th className="py-2.5 px-3 text-start">{isFr ? 'Désignation / Prestation' : 'البيان / الخدمة'}</th>
                      <th className="py-2.5 text-end">{isFr ? 'Montant' : 'المبلغ'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80">
                    {interventions.length > 0 ? (
                      interventions.map((entry) => (
                        <tr key={entry.id}>
                          <td className="py-3 pe-3 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap align-top">
                            {entry.date}
                          </td>
                          <td className="py-3 px-3 align-top">
                            <div className="font-medium text-slate-900">
                              {isFr
                                ? INTERVENTION_TYPE_LABELS[entry.type]?.fr ?? entry.type
                                : INTERVENTION_TYPE_LABELS[entry.type]?.ar ?? entry.type}
                            </div>
                            <div className="text-xs text-slate-600 mt-0.5">{entry.summary}</div>
                          </td>
                          <td
                            dir="ltr"
                            className="py-3 ps-3 font-mono text-sm font-medium text-slate-900 tabular-nums text-end whitespace-nowrap align-top"
                          >
                            {formatMoney(entry.cost, ticket.currency)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td className="py-3 pe-3 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap align-top">
                          {ticket.receivedDate}
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div className="font-medium text-slate-900">
                            {isFr ? 'Prestation de service' : 'خدمة صيانة / إصلاح'}
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            {ticket.servicePerformed || ticket.reportedIssue}
                          </div>
                        </td>
                        <td
                          dir="ltr"
                          className="py-3 ps-3 font-mono text-sm font-medium text-slate-900 tabular-nums text-end whitespace-nowrap align-top"
                        >
                          {formatMoney(grandTotal, ticket.currency)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Executive Financial Summary */}
            <div className="flex justify-end pdf-avoid-break">
              <div className="w-full sm:w-80 space-y-2 text-sm">
                <div className="flex items-center justify-between py-1.5 text-slate-600">
                  <span>{isFr ? 'Total prestation' : 'المبلغ الإجمالي'}</span>
                  <span dir="ltr" className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatMoney(grandTotal, ticket.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5 text-slate-600 border-b border-slate-200">
                  <span>{isFr ? 'Payé / Avance' : 'المدفوع / التسبيق'}</span>
                  <span dir="ltr" className="font-mono font-semibold text-emerald-700 tabular-nums">
                    {formatMoney(paid, ticket.currency)}
                  </span>
                </div>
                <div
                  className="flex items-center justify-between px-4 py-3 rounded-lg"
                  style={{
                    backgroundColor: isPaidFull ? '#ecfdf5' : '#0f172a',
                    color: isPaidFull ? '#065f46' : '#ffffff',
                  }}
                >
                  <div>
                    <div className="text-xs opacity-85">
                      {isPaidFull
                        ? isFr
                          ? 'Statut : Soldé'
                          : 'الحالة: مدفوع بالكامل'
                        : isFr
                          ? 'Reste à payer'
                          : 'الباقي المستحق'}
                    </div>
                  </div>
                  <div dir="ltr" className="font-mono text-lg font-bold tabular-nums">
                    {formatMoney(balance, ticket.currency)}
                  </div>
                </div>
              </div>
            </div>

            {/* Sleek Signatures Strip (No Dashed Box Cages) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-10 pt-8 pdf-avoid-break">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600">
                    {isFr ? 'Signature du client' : 'توقيع الزبون'}
                  </span>
                  <button
                    type="button"
                    onClick={clearSignature}
                    className="no-print inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-700 transition-colors"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    {isFr ? 'Effacer' : 'مسح'}
                  </button>
                </div>
                <canvas
                  ref={canvasRef}
                  width={460}
                  height={130}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="w-full h-24 bg-slate-50/50 border-b border-slate-400 touch-none cursor-crosshair"
                />
                {!hasSignature && (
                  <div className="no-print text-[11px] text-slate-400">
                    {isFr ? 'Signez directement sur la ligne avec le doigt ou la souris' : 'وقّع على الخط بالإصبع أو الفأرة'}
                  </div>
                )}
              </div>

              <div className="space-y-2 flex flex-col justify-between">
                <span className="text-xs font-medium text-slate-600">
                  {isFr ? 'Cachet & signature technicien' : 'ختم وتوقيع المؤسسة'}
                </span>
                <div className="h-24 flex flex-col justify-end border-b border-slate-400 pb-2">
                  <div className="text-sm font-semibold text-slate-900">
                    {business.companyName || 'Étiquette Pro'}
                  </div>
                  {business.phone && (
                    <div dir="ltr" className="text-xs font-mono text-slate-500 tabular-nums rtl:text-right">
                      {business.phone}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Quiet Legal / Warranty Footer */}
            {(() => {
              const cleanNotes = stripPriceSplitTagFromNotes(ticket.notes);
              const showFooter =
                (ticket.warrantyDays > 0 && (ticket.warrantyTerms ?? '').trim().length > 0) ||
                Boolean(business.warrantyNote) ||
                Boolean(cleanNotes);
              if (!showFooter) return null;
              return (
                <div className="pt-5 border-t border-slate-200 text-[11px] text-slate-600 leading-relaxed space-y-1">
                  {ticket.warrantyDays > 0 && (ticket.warrantyTerms ?? '').trim().length > 0 && (
                    <p>
                      <strong className="font-semibold text-slate-900">
                        {isFr
                          ? `Garantie (${ticket.warrantyDays} jours) :`
                          : `الضمان (${ticket.warrantyDays} يوماً):`}
                      </strong>{' '}
                      {ticket.warrantyTerms}
                    </p>
                  )}
                  {cleanNotes && (
                    <p>
                      <strong className="font-medium text-slate-700">
                        {isFr ? 'Note :' : 'ملاحظة:'}
                      </strong>{' '}
                      {cleanNotes}
                    </p>
                  )}
                  {business.warrantyNote && <p>{business.warrantyNote}</p>}
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}
