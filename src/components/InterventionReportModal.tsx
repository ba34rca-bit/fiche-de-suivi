import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { Eraser, Printer, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { getStatusLabel } from '../lib/i18n';
import { INTERVENTION_TYPE_LABELS } from '../lib/presets';
import { buildFicheDeepLink, formatMoney } from '../lib/validation';
import type {
  BusinessProfileData,
  InterventionEntryRecord,
  ServiceTicketRecord,
  UiLang,
} from '../types';
import { BrandEmblem } from './BrandEmblem';

interface InterventionReportModalProps {
  ticket: ServiceTicketRecord;
  business: BusinessProfileData;
  interventions: InterventionEntryRecord[];
  uiLang: UiLang;
  onClose: () => void;
}

export function InterventionReportModal({
  ticket,
  business,
  interventions,
  uiLang,
  onClose,
}: InterventionReportModalProps) {
  const isFr = uiLang === 'fr';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasSignature, setHasSignature] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  const getPoint = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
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

  const balance = Math.max(0, ticket.estimatedCost - ticket.depositPaid);
  const qrPayload = buildFicheDeepLink(ticket.ticketNumber);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto print-surface">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[94vh] flex flex-col overflow-hidden print-surface">
        {/* Toolbar */}
        <div className="no-print px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {isFr ? 'Bon d’intervention PDF & Signature' : 'وصل التدخل PDF وتوقيع الزبون'}
            </h2>
            <p className="text-[11px] text-slate-500">
              {isFr
                ? 'Faites signer le client sur l’écran puis cliquez sur « Imprimer / Enregistrer PDF ».'
                : 'وقّع الزبون على الشاشة ثم اضغط على طباعة / حفظ بصيغة PDF.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              {isFr ? 'Imprimer / PDF' : 'طباعة / PDF'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <div
          dir={isFr ? 'ltr' : 'rtl'}
          className="flex-1 overflow-y-auto p-6 sm:p-8 bg-white text-slate-900 space-y-5 print-surface"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
            <div className="flex items-start gap-3">
              <BrandEmblem
                mark={business.brandMark}
                logoUrl={business.logoUrl}
                companyName={business.companyName}
                accentColor={business.accentColor}
                size="md"
              />
              <div>
                <h1 className="text-lg font-bold text-slate-900">
                  {business.companyName || 'Étiquette Pro'}
                </h1>
                {business.activitySubtitle && (
                  <p className="text-xs text-slate-600">{business.activitySubtitle}</p>
                )}
                <p className="text-xs text-slate-500 mt-1 font-mono">
                  {[business.phone, business.secondaryPhone, business.email].filter(Boolean).join(' · ')}
                </p>
                {business.address && <p className="text-xs text-slate-500">{business.address}</p>}
                {business.taxId && (
                  <p className="text-[11px] font-mono text-slate-600 mt-0.5">{business.taxId}</p>
                )}
              </div>
            </div>

            <div className="text-end shrink-0 flex flex-col items-end gap-1.5">
              <div className="text-xs font-bold uppercase tracking-wider text-blue-700">
                {isFr ? 'BON D’INTERVENTION' : 'وصل تدخل وصيانة'}
              </div>
              <div dir="ltr" className="text-base font-mono font-extrabold tabular-nums">
                {ticket.ticketNumber}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                {ticket.receivedDate} · {getStatusLabel(ticket.status, uiLang)}
              </div>
              <div className="p-1 border border-slate-300 bg-white">
                <QRCodeSVG value={qrPayload} size={58} level="M" fgColor="#000000" bgColor="#FFFFFF" />
              </div>
            </div>
          </div>

          {/* Client & Equipment */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-300 rounded-lg p-3.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {isFr ? 'Client / Site' : 'الزبون / الموقع'}
              </div>
              <div className="text-sm font-bold text-slate-900">{ticket.clientName}</div>
              <div dir="ltr" className="font-mono text-slate-700 rtl:text-right">{ticket.clientPhone}</div>
              {ticket.clientEmail && <div className="text-slate-600">{ticket.clientEmail}</div>}
              {ticket.clientAddress && <div className="text-slate-600">{ticket.clientAddress}</div>}
            </div>

            <div className="border border-slate-300 rounded-lg p-3.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {isFr ? 'Équipement Froid / Clim' : 'بيانات الجهاز'}
              </div>
              <div className="text-sm font-bold text-slate-900">{ticket.deviceType}</div>
              <div className="text-slate-700">
                {[ticket.deviceBrand, ticket.deviceModel].filter(Boolean).join(' ') || '—'}
              </div>
              <div dir="ltr" className="font-mono text-slate-700 rtl:text-right">
                {[ticket.capacity, ticket.refrigerantGas].filter(Boolean).join(' · ') || '—'}
              </div>
              {ticket.serialNumber && (
                <div dir="ltr" className="font-mono text-slate-500 rtl:text-right">
                  S/N: {ticket.serialNumber}
                </div>
              )}
            </div>
          </div>

          {/* Intervention Details */}
          <div className="border border-slate-300 rounded-lg p-4 space-y-2 text-xs">
            <div>
              <div className="font-bold text-slate-500 uppercase text-[10px] tracking-wider">
                {isFr ? 'Demande / Panne signalée' : 'الطلب / العطل المسجّل'}
              </div>
              <p className="text-slate-900 mt-0.5 text-sm">{ticket.reportedIssue}</p>
            </div>
            {ticket.servicePerformed && (
              <div className="pt-2 border-t border-slate-200">
                <div className="font-bold text-slate-500 uppercase text-[10px] tracking-wider">
                  {isFr ? 'Travaux réalisés' : 'الأعمال المنجزة'}
                </div>
                <p className="text-slate-900 mt-0.5 text-sm">{ticket.servicePerformed}</p>
              </div>
            )}
            <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-x-6 gap-y-1 text-slate-600 font-mono">
              {ticket.technicianName && (
                <span>
                  {isFr ? 'Technicien :' : 'الفني:'} <strong>{ticket.technicianName}</strong>
                </span>
              )}
              {ticket.nextMaintenanceDate && (
                <span>
                  {isFr ? 'Prochain entretien :' : 'الصيانة القادمة:'}{' '}
                  <strong>{ticket.nextMaintenanceDate}</strong>
                </span>
              )}
              {ticket.warrantyDays > 0 && (
                <span>
                  {isFr ? 'Garantie :' : 'الضمان:'} <strong>{ticket.warrantyDays} j</strong>
                </span>
              )}
            </div>
          </div>

          {/* Additional Interventions History Table */}
          {interventions.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                {isFr ? 'Historique des interventions' : 'سجل التدخلات الإضافية'}
              </div>
              <table className="w-full text-xs border border-slate-300 border-collapse">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-start">
                      {isFr ? 'Date' : 'التاريخ'}
                    </th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-start">
                      {isFr ? 'Type' : 'النوع'}
                    </th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-start">
                      {isFr ? 'Détails' : 'التفاصيل'}
                    </th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-end">
                      {isFr ? 'Montant' : 'المبلغ'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {interventions.map((entry) => (
                    <tr key={entry.id}>
                      <td className="border border-slate-300 px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                        {entry.date}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 whitespace-nowrap">
                        {isFr
                          ? INTERVENTION_TYPE_LABELS[entry.type]?.fr ?? entry.type
                          : INTERVENTION_TYPE_LABELS[entry.type]?.ar ?? entry.type}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5">{entry.summary}</td>
                      <td className="border border-slate-300 px-2.5 py-1.5 font-mono tabular-nums text-end whitespace-nowrap">
                        {formatMoney(entry.cost, ticket.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Billing Totals */}
          <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-300 rounded-lg p-3.5 text-center">
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-500">
                {isFr ? 'Total TTC' : 'المجموع'}
              </div>
              <div dir="ltr" className="text-base font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                {formatMoney(ticket.estimatedCost, ticket.currency)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-500">
                {isFr ? 'Avance payée' : 'التسبيق'}
              </div>
              <div dir="ltr" className="text-base font-mono font-bold tabular-nums text-slate-700 mt-0.5">
                {formatMoney(ticket.depositPaid, ticket.currency)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase text-slate-500">
                {isFr ? 'Reste à payer' : 'المتبقي'}
              </div>
              <div dir="ltr" className="text-base font-mono font-extrabold tabular-nums text-blue-700 mt-0.5">
                {formatMoney(balance, ticket.currency)}
              </div>
            </div>
          </div>

          {/* Touch Signature & Company Stamp */}
          <div className="grid grid-cols-2 gap-4 pt-2">
            <div className="border border-slate-300 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-600">
                  {isFr ? 'Signature du client' : 'توقيع الزبون'}
                </span>
                <button
                  type="button"
                  onClick={clearSignature}
                  className="no-print inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 hover:text-red-700"
                >
                  <Eraser className="w-3 h-3" />
                  {isFr ? 'Effacer' : 'مسح'}
                </button>
              </div>
              <canvas
                ref={canvasRef}
                width={420}
                height={140}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-24 border border-dashed border-slate-300 rounded bg-slate-50/40 touch-none cursor-crosshair"
              />
              {!hasSignature && (
                <div className="no-print text-[10px] text-slate-400 text-center">
                  {isFr ? 'Signez ici avec le doigt ou la souris' : 'وقّع هنا بالإصبع أو الفأرة'}
                </div>
              )}
            </div>

            <div className="border border-slate-300 rounded-lg p-3 flex flex-col justify-between">
              <span className="text-[11px] font-bold text-slate-600">
                {isFr ? 'Cachet & Signature technicien' : 'ختم وتوقيع المؤسسة'}
              </span>
              <div className="h-24 flex flex-col justify-end text-xs text-slate-600">
                <div className="border-t border-dashed border-slate-300 pt-1.5 font-semibold">
                  {business.companyName || 'Étiquette Pro'}
                </div>
                {business.phone && (
                  <div dir="ltr" className="font-mono text-[10px] text-slate-500 rtl:text-right">
                    {business.phone}
                  </div>
                )}
              </div>
            </div>
          </div>

          {business.warrantyNote && (
            <p className="text-[10px] text-slate-500 text-center pt-2 border-t border-slate-200">
              {business.warrantyNote}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
