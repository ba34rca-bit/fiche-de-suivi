import { type FormEvent, useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  Calculator,
  Check,
  Copy,
  FileText,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  SquarePen,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import { UI_COPY, getStatusLabel } from '../lib/i18n';
import { INTERVENTION_TYPE_LABELS, REFRIGERANT_OPTIONS } from '../lib/presets';
import { loadPrinterPrefs } from '../lib/printerPrefs';
import {
  ALLOWED_INTERVENTION_TYPES,
  buildFicheDeepLink,
  buildWhatsAppUrl,
  formatMoney,
  sanitizeInterventionPayload,
} from '../lib/validation';
import type {
  BusinessProfileData,
  InterventionEntryRecord,
  InterventionType,
  PrintStickerMode,
  ServiceTicketRecord,
  UiLang,
} from '../types';
import { InterventionReportModal } from './InterventionReportModal';

interface TicketDetailModalProps {
  ticket: ServiceTicketRecord;
  business: BusinessProfileData;
  ownerId: string;
  uiLang: UiLang;
  onClose: () => void;
  onPrint: (ticket: ServiceTicketRecord, mode?: PrintStickerMode) => void;
  onEdit: (ticket: ServiceTicketRecord) => void;
  onCreateWarrantyTicket: (ticket: ServiceTicketRecord) => void;
}

export function TicketDetailModal({
  ticket,
  business,
  ownerId,
  uiLang,
  onClose,
  onPrint,
  onEdit,
  onCreateWarrantyTicket,
}: TicketDetailModalProps) {
  const t = UI_COPY[uiLang];
  const isFr = uiLang === 'fr';
  const [savedPrefs] = useState(() => loadPrinterPrefs());

  const [entries, setEntries] = useState<InterventionEntryRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [entryType, setEntryType] = useState<InterventionType>('maintenance');
  const [entrySummary, setEntrySummary] = useState('');
  const [entryTechnician, setEntryTechnician] = useState(ticket.technicianName || '');
  const [entryCost, setEntryCost] = useState(0);
  const [savingEntry, setSavingEntry] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showReport, setShowReport] = useState(false);

  // Gas & Parts quick calculator
  const [showCalc, setShowCalc] = useState(false);
  const [calcGas, setCalcGas] = useState(ticket.refrigerantGas || 'R32');
  const [calcGasKg, setCalcGasKg] = useState(0);
  const [calcGasPrice, setCalcGasPrice] = useState(0);
  const [calcPartName, setCalcPartName] = useState('');
  const [calcPartPrice, setCalcPartPrice] = useState(0);

  const subPath = `tickets/${ticket.id}/interventions`;

  useEffect(() => {
    setLoadingHistory(true);
    const q = query(
      collection(db, 'tickets', ticket.id, 'interventions'),
      where('ownerId', '==', ownerId),
      limit(50),
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list: InterventionEntryRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<InterventionEntryRecord, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = a.createdAt?.toMillis?.() ?? 0;
          const tB = b.createdAt?.toMillis?.() ?? 0;
          return tB - tA;
        });
        setEntries(list);
        setLoadingHistory(false);
      },
      (err) => {
        setLoadingHistory(false);
        handleFirestoreError(err, OperationType.LIST, subPath);
      },
    );
    return unsubscribe;
  }, [ticket.id, ownerId, subPath]);

  const balance = Math.max(0, ticket.estimatedCost - ticket.depositPaid);
  const deepLink = buildFicheDeepLink(ticket.ticketNumber);

  const whatsAppMessage = [
    `${business.companyName || 'Étiquette Pro'} — Fiche de suivi ${ticket.ticketNumber}`,
    `Client : ${ticket.clientName}`,
    `Appareil : ${[ticket.deviceType, ticket.deviceBrand, ticket.capacity, ticket.refrigerantGas].filter(Boolean).join(' · ')}`,
    `Statut : ${getStatusLabel(ticket.status, 'fr')}`,
    ticket.servicePerformed ? `Travaux : ${ticket.servicePerformed}` : `Demande : ${ticket.reportedIssue}`,
    ticket.warrantyDays > 0 ? `Garantie : ${ticket.warrantyDays} jours` : '',
    ticket.estimatedCost > 0 ? `Reste à payer : ${formatMoney(balance, ticket.currency)}` : '',
    ticket.nextMaintenanceDate ? `Prochain entretien : ${ticket.nextMaintenanceDate}` : '',
    business.phone ? `Contact : ${business.phone}` : '',
    `Lien fiche : ${deepLink}`,
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(deepLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  const applyCalculator = () => {
    const parts: string[] = [];
    let total = 0;
    if (calcGasKg > 0) {
      const gasCost = Number((calcGasKg * calcGasPrice).toFixed(2));
      total += gasCost;
      parts.push(
        isFr
          ? `Recharge ${calcGas} : ${calcGasKg} kg${gasCost > 0 ? ` (${formatMoney(gasCost, ticket.currency)})` : ''}`
          : `شحن غاز ${calcGas}: ${calcGasKg} كغ${gasCost > 0 ? ` (${formatMoney(gasCost, ticket.currency)})` : ''}`,
      );
    }
    if (calcPartName.trim()) {
      total += calcPartPrice;
      parts.push(
        `${calcPartName.trim()}${calcPartPrice > 0 ? ` (${formatMoney(calcPartPrice, ticket.currency)})` : ''}`,
      );
    }
    if (parts.length > 0) {
      setEntrySummary((prev) => [prev.trim(), parts.join(' + ')].filter(Boolean).join(' — ').slice(0, 300));
      setEntryCost(Number(total.toFixed(2)));
      if (calcGasKg > 0) setEntryType('recharge_gaz');
      setShowCalc(false);
    }
  };

  const handleAddEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!entrySummary.trim()) return;
    setSavingEntry(true);
    try {
      const payload = sanitizeInterventionPayload({
        ownerId,
        ticketId: ticket.id,
        date: new Date().toISOString().slice(0, 10),
        type: entryType,
        summary: entrySummary,
        technician: entryTechnician || ticket.technicianName || '',
        cost: entryCost,
      });
      await addDoc(collection(db, 'tickets', ticket.id, 'interventions'), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      setEntrySummary('');
      setEntryCost(0);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, subPath);
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    try {
      await deleteDoc(doc(db, 'tickets', ticket.id, 'interventions', entryId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${subPath}/${entryId}`);
    }
  };

  if (showReport) {
    return (
      <InterventionReportModal
        ticket={ticket}
        business={business}
        interventions={entries}
        uiLang={uiLang}
        onClose={() => setShowReport(false)}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 sm:p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span dir="ltr" className="font-mono text-base font-bold text-blue-700 tabular-nums">
                {ticket.ticketNumber}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="text-xs font-semibold text-slate-700">
                {getStatusLabel(ticket.status, uiLang)}
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 truncate mt-0.5">{ticket.clientName}</h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
              {[ticket.deviceType, ticket.deviceBrand, ticket.capacity, ticket.refrigerantGas]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Quick Actions (Thumb-friendly) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <a
              href={`tel:${ticket.clientPhone}`}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors min-h-[42px]"
            >
              <Phone className="w-3.5 h-3.5" />
              {t.actionCall}
            </a>
            <a
              href={buildWhatsAppUrl(ticket.clientPhone, whatsAppMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors min-h-[42px]"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {t.actionWhatsApp}
            </a>
            <button
              type="button"
              onClick={() => setShowReport(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors min-h-[42px]"
            >
              <FileText className="w-3.5 h-3.5" />
              {isFr ? 'Bon PDF / Sign.' : 'وصل PDF / توقيع'}
            </button>
            <button
              type="button"
              onClick={() => onPrint(ticket, 'duo')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors min-h-[42px]"
            >
              <Printer className="w-3.5 h-3.5" />
              {isFr ? 'Imprimer Duo' : 'طباعة الاثنان'}
            </button>
            <button
              type="button"
              onClick={() => onPrint(ticket, 'reference')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors min-h-[42px]"
            >
              <Tag className="w-3.5 h-3.5" />
              {isFr ? 'Étiquette réf.' : 'ملصق ثانوي'}
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors min-h-[42px]"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? t.detailLinkCopied : t.detailCopyLink}
            </button>
          </div>

          {/* Structured Info Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs border-y border-slate-200 py-4">
            <div>
              <div className="text-slate-500">{t.clientPhone}</div>
              <div dir="ltr" className="font-mono font-semibold text-slate-900 mt-0.5 rtl:text-right">
                {ticket.clientPhone || '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{t.serialNumber}</div>
              <div dir="ltr" className="font-mono font-medium text-slate-900 mt-0.5 rtl:text-right">
                {ticket.serialNumber || '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{t.nextMaintLabel}</div>
              <div dir="ltr" className="font-mono font-medium text-slate-900 mt-0.5 rtl:text-right">
                {ticket.nextMaintenanceDate || '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{t.estimatedCost}</div>
              <div dir="ltr" className="font-mono font-semibold text-slate-900 mt-0.5 rtl:text-right">
                {formatMoney(ticket.estimatedCost, ticket.currency)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{t.balanceDue}</div>
              <div dir="ltr" className="font-mono font-bold text-blue-700 mt-0.5 rtl:text-right">
                {formatMoney(balance, ticket.currency)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{t.warrantyDays}</div>
              <div className="font-mono font-medium text-slate-900 mt-0.5 tabular-nums">
                {ticket.warrantyDays} {isFr ? 'j' : 'ي'}
              </div>
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <div>
              <span className="text-xs font-semibold text-slate-500">{t.reportedIssue}</span>
              <p className="text-slate-800 mt-0.5">{ticket.reportedIssue}</p>
            </div>
            {ticket.servicePerformed && (
              <div>
                <span className="text-xs font-semibold text-slate-500">{t.servicePerformed}</span>
                <p className="text-slate-800 mt-0.5">{ticket.servicePerformed}</p>
              </div>
            )}
          </div>

          {/* Chronological Interventions History Subcollection */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">{t.detailHistoryTitle}</h3>
              <button
                type="button"
                onClick={() => setShowCalc((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
              >
                <Calculator className="w-3.5 h-3.5" />
                {isFr ? 'Calcul gaz / pièces' : 'حاسبة الغاز والقطع'}
              </button>
            </div>

            {showCalc && (
              <div className="bg-blue-50/60 border border-blue-200 rounded-lg p-3 space-y-2.5 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={calcGas}
                    onChange={(e) => setCalcGas(e.target.value)}
                    className="px-2 py-1.5 bg-white border border-slate-200 rounded font-mono text-xs"
                  >
                    {REFRIGERANT_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="0.05"
                    dir="ltr"
                    value={calcGasKg || ''}
                    onChange={(e) => setCalcGasKg(Math.max(0, Number(e.target.value) || 0))}
                    placeholder={isFr ? 'Poids (kg)' : 'الوزن (كغ)'}
                    className="px-2 py-1.5 bg-white border border-slate-200 rounded font-mono text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={calcGasPrice || ''}
                    onChange={(e) => setCalcGasPrice(Math.max(0, Number(e.target.value) || 0))}
                    placeholder={isFr ? `Prix/kg` : 'السعر/كغ'}
                    className="px-2 py-1.5 bg-white border border-slate-200 rounded font-mono text-xs"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={calcPartName}
                    onChange={(e) => setCalcPartName(e.target.value)}
                    placeholder={isFr ? 'Pièce (ex: condensateur)' : 'قطعة غيار (مثال: مكثف)'}
                    className="col-span-2 px-2 py-1.5 bg-white border border-slate-200 rounded text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={calcPartPrice || ''}
                    onChange={(e) => setCalcPartPrice(Math.max(0, Number(e.target.value) || 0))}
                    placeholder={ticket.currency}
                    className="px-2 py-1.5 bg-white border border-slate-200 rounded font-mono text-xs"
                  />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span dir="ltr" className="font-mono font-bold text-slate-900 tabular-nums">
                    {isFr ? 'Total :' : 'المجموع:'}{' '}
                    {formatMoney(calcGasKg * calcGasPrice + calcPartPrice, ticket.currency)}
                  </span>
                  <button
                    type="button"
                    onClick={applyCalculator}
                    className="px-3 py-1 text-xs font-semibold text-white bg-blue-700 rounded hover:bg-blue-800"
                  >
                    {isFr ? 'Appliquer au suivi' : 'إدراج في التدخل'}
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleAddEntry} className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <select
                  value={entryType}
                  onChange={(e) => setEntryType(e.target.value as InterventionType)}
                  className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {ALLOWED_INTERVENTION_TYPES.map((typeKey) => (
                    <option key={typeKey} value={typeKey}>
                      {uiLang === 'fr'
                        ? INTERVENTION_TYPE_LABELS[typeKey].fr
                        : INTERVENTION_TYPE_LABELS[typeKey].ar}
                    </option>
                  ))}
                </select>
                {savedPrefs.technicians.length > 0 ? (
                  <select
                    value={entryTechnician}
                    onChange={(e) => setEntryTechnician(e.target.value)}
                    className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="">{isFr ? 'Technicien...' : 'الفني...'}</option>
                    {savedPrefs.technicians.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    maxLength={60}
                    value={entryTechnician}
                    onChange={(e) => setEntryTechnician(e.target.value)}
                    placeholder={t.technicianName}
                    className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                )}
                <input
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  value={entryCost}
                  onChange={(e) => setEntryCost(Math.max(0, Number(e.target.value) || 0))}
                  placeholder={ticket.currency}
                  className="col-span-2 sm:col-span-1 px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={300}
                  value={entrySummary}
                  onChange={(e) => setEntrySummary(e.target.value)}
                  placeholder={t.detailEntryPlaceholder}
                  className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <button
                  type="submit"
                  disabled={savingEntry || !entrySummary.trim()}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t.detailSaveEntry}
                </button>
              </div>
            </form>

            {loadingHistory ? (
              <div className="text-xs text-slate-400 py-2">...</div>
            ) : entries.length === 0 ? (
              <p className="text-xs text-slate-500">{t.detailNoHistory}</p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {entries.map((entry) => (
                  <div key={entry.id} className="p-3 bg-white flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                        <span>
                          {uiLang === 'fr'
                            ? INTERVENTION_TYPE_LABELS[entry.type]?.fr ?? entry.type
                            : INTERVENTION_TYPE_LABELS[entry.type]?.ar ?? entry.type}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span dir="ltr" className="font-mono text-slate-500 tabular-nums">
                          {entry.date}
                        </span>
                        {entry.technician && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="text-slate-600">{entry.technician}</span>
                          </>
                        )}
                        {entry.cost > 0 && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span dir="ltr" className="font-mono text-blue-700 tabular-nums">
                              {formatMoney(entry.cost, ticket.currency)}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">{entry.summary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteEntry(entry.id)}
                      aria-label={t.actionDelete}
                      className="p-1 text-slate-400 hover:text-red-700 rounded shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onEdit(ticket)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
          >
            <SquarePen className="w-3.5 h-3.5" />
            {t.actionEdit}
          </button>
          <button
            type="button"
            onClick={() => onCreateWarrantyTicket(ticket)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t.actionReopenWarranty}
          </button>
        </div>
      </div>
    </div>
  );
}
