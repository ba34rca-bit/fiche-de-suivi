import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Calculator,
  CalendarPlus,
  Camera,
  Check,
  Copy,
  FileText,
  Link2,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  SquarePen,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  OperationType,
  addDocOfflineSafe,
  db,
  deleteDocOfflineSafe,
  getFriendlyWriteErrorMessage,
  handleFirestoreError,
} from '../lib/firebase';
import { STATUS_META, UI_COPY, getStatusLabel } from '../lib/i18n';
import {
  type DevicePhotoTag,
  type StoredDevicePhoto,
  compressImageToDataUrl,
  deleteTicketPhoto,
  listTicketPhotos,
  saveTicketPhoto,
} from '../lib/photoStore';
import { INTERVENTION_TYPE_LABELS, REFRIGERANT_OPTIONS } from '../lib/presets';
import { loadPrinterPrefs } from '../lib/printerPrefs';
import {
  ALLOWED_INTERVENTION_TYPES,
  ALLOWED_STATUSES,
  buildFicheDeepLink,
  buildMapsHref,
  buildPublicTrackingUrl,
  buildTelHref,
  compareDatedNewestFirst,
  formatCurrencyCode,
  formatMoney,
  getTicketPriceBreakdown,
  sanitizeInterventionPayload,
} from '../lib/validation';
import { buildTicketWhatsAppTemplates } from '../lib/whatsappTemplates';
import type {
  BusinessProfileData,
  InterventionEntryRecord,
  InterventionType,
  InventoryItemRecord,
  PublicTicketSnapshotRecord,
  ServiceTicketRecord,
  TicketStatus,
  UiLang,
} from '../types';
import { InterventionReportModal } from './InterventionReportModal';
import { WhatsAppTemplatesModal } from './WhatsAppTemplatesModal';

interface TicketDetailModalProps {
  ticket: ServiceTicketRecord;
  business: BusinessProfileData;
  ownerId: string;
  uiLang: UiLang;
  inventory?: InventoryItemRecord[];
  publicSnapshot?: PublicTicketSnapshotRecord | null;
  onConsumeStock?: (
    item: InventoryItemRecord,
    qty: number,
    unitSalePrice?: number,
  ) => Promise<void>;
  onAddCostToTicket?: (ticket: ServiceTicketRecord, addedAmount: number) => Promise<void>;
  onCollectBalance?: (ticket: ServiceTicketRecord) => Promise<void>;
  onScheduleAppointment?: (ticket: ServiceTicketRecord) => void;
  onEnablePublicTracking?: (ticket: ServiceTicketRecord) => Promise<string>;
  onDisablePublicTracking?: (token: string) => Promise<void>;
  onClose: () => void;
  onStatusChange?: (ticket: ServiceTicketRecord, status: TicketStatus) => Promise<void>;
  onPrint: (ticket: ServiceTicketRecord) => void;
  onEdit: (ticket: ServiceTicketRecord) => void;
  onCreateWarrantyTicket: (ticket: ServiceTicketRecord) => void;
}

export function TicketDetailModal({
  ticket,
  business,
  ownerId,
  uiLang,
  inventory = [],
  publicSnapshot,
  onConsumeStock,
  onAddCostToTicket,
  onCollectBalance,
  onScheduleAppointment,
  onEnablePublicTracking,
  onDisablePublicTracking,
  onClose,
  onStatusChange,
  onPrint,
  onEdit,
  onCreateWarrantyTicket,
}: TicketDetailModalProps) {
  const t = UI_COPY[uiLang];
  const isFr = uiLang === 'fr';
  const [savedPrefs] = useState(() => loadPrinterPrefs());
  const technicians = useMemo(
    () =>
      Array.from(
        new Set([...(business.technicians ?? []), ...savedPrefs.technicians]),
      )
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20),
    [business.technicians, savedPrefs.technicians],
  );

  const [entries, setEntries] = useState<InterventionEntryRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [entryType, setEntryType] = useState<InterventionType>('maintenance');
  const [entrySummary, setEntrySummary] = useState('');
  const [entryTechnician, setEntryTechnician] = useState(ticket.technicianName || '');
  const [entryCost, setEntryCost] = useState(0);
  const [savingEntry, setSavingEntry] = useState(false);
  const [entryError, setEntryError] = useState('');
  const [entrySummaryInvalid, setEntrySummaryInvalid] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedTrack, setCopiedTrack] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [collectingBalance, setCollectingBalance] = useState(false);
  const [syncingTrack, setSyncingTrack] = useState(false);
  const [selectedStockId, setSelectedStockId] = useState('');
  const [selectedStockQty, setSelectedStockQty] = useState(1);
  const [addCostToBilling, setAddCostToBilling] = useState(true);
  const [lastAutoCost, setLastAutoCost] = useState<number | null>(null);
  const [lastAutoSummary, setLastAutoSummary] = useState<string | null>(null);

  // Device photos (local IndexedDB compressed store)
  const [photos, setPhotos] = useState<StoredDevicePhoto[]>([]);
  const [photoTag, setPhotoTag] = useState<DevicePhotoTag>('plaque');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<StoredDevicePhoto | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Gas & Parts quick calculator
  const [showCalc, setShowCalc] = useState(false);
  const [calcGas, setCalcGas] = useState(ticket.refrigerantGas || 'R32');
  const [calcGasKg, setCalcGasKg] = useState(0);
  const [calcGasPrice, setCalcGasPrice] = useState(0);
  const [calcPartName, setCalcPartName] = useState('');
  const [calcPartPrice, setCalcPartPrice] = useState(0);

  const subPath = `tickets/${ticket.id}/interventions`;

  useEffect(() => {
    listTicketPhotos(ticket.id)
      .then(setPhotos)
      .catch(() => setPhotos([]));
  }, [ticket.id]);

  const handlePhotoSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const photo: StoredDevicePhoto = {
        id: `${ticket.id}-${Date.now()}`,
        ticketId: ticket.id,
        tag: photoTag,
        dataUrl,
        createdAt: new Date().toISOString(),
      };
      await saveTicketPhoto(photo);
      setPhotos((prev) => [photo, ...prev]);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async (photoId: string) => {
    await deleteTicketPhoto(photoId);
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
    if (lightboxPhoto?.id === photoId) setLightboxPhoto(null);
  };

  const handleStepStatus = async (next: TicketStatus) => {
    if (!onStatusChange || ticket.status === 'delivered' || next === ticket.status) return;
    setUpdatingStatus(true);
    try {
      await onStatusChange(ticket, next);
    } finally {
      setUpdatingStatus(false);
    }
  };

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
        list.sort(compareDatedNewestFirst);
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
  const clientMapsHref = buildMapsHref(ticket.clientMapUrl ?? '', ticket.clientAddress);
  const deepLink = buildFicheDeepLink(ticket.ticketNumber);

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
      setEntrySummaryInvalid(false);
      setEntrySummary((prev) => [prev.trim(), parts.join(' + ')].filter(Boolean).join(' — ').slice(0, 300));
      setEntryCost(Number(total.toFixed(2)));
      if (calcGasKg > 0) setEntryType('recharge_gaz');
      setShowCalc(false);
    }
  };

  const selectedStockItem = useMemo(
    () => inventory.find((it) => it.id === selectedStockId) ?? null,
    [inventory, selectedStockId],
  );

  const applyStockSelection = (stockId: string, qty: number) => {
    setSelectedStockId(stockId);
    setSelectedStockQty(qty);
    const found = inventory.find((it) => it.id === stockId);
    if (!found) {
      if (lastAutoSummary !== null && entrySummary === lastAutoSummary) {
        setEntrySummary('');
      }
      if (lastAutoCost !== null && entryCost === lastAutoCost) {
        setEntryCost(0);
      }
      setLastAutoSummary(null);
      setLastAutoCost(null);
      return;
    }

    if (found.category === 'gaz') setEntryType('recharge_gaz');
    else if (found.category === 'pieces') setEntryType('depannage');

    const autoSummaryText = `${found.name} (${qty} ${found.unit})`;
    if (!entrySummary.trim() || (lastAutoSummary !== null && entrySummary === lastAutoSummary)) {
      setEntrySummaryInvalid(false);
      setEntrySummary(autoSummaryText);
      setLastAutoSummary(autoSummaryText);
    }

    const unitBillPrice =
      Number(found.salePrice) > 0
        ? Number(found.salePrice)
        : Number(found.unitCost) > 0
          ? Number(found.unitCost)
          : 0;
    if (unitBillPrice > 0) {
      const nextCost = Number((unitBillPrice * qty).toFixed(2));
      if (entryCost === 0 || (lastAutoCost !== null && entryCost === lastAutoCost)) {
        setEntryCost(nextCost);
        setLastAutoCost(nextCost);
      }
    }
  };

  const handleAddEntry = async (e: FormEvent) => {
    e.preventDefault();
    setEntryError('');
    setEntrySummaryInvalid(false);
    if (!entrySummary.trim()) {
      setEntrySummaryInvalid(true);
      setEntryError(
        isFr ? 'Veuillez décrire l’intervention avant d’ajouter.' : 'يرجى كتابة وصف التدخل أولاً.',
      );
      setTimeout(() => {
        const el = document.getElementById('detail-field-entrySummary');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        }
      }, 40);
      return;
    }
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
      await addDocOfflineSafe(collection(db, 'tickets', ticket.id, 'interventions'), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      if (selectedStockId && selectedStockQty > 0 && onConsumeStock) {
        const stockItem = inventory.find((it) => it.id === selectedStockId);
        if (stockItem) {
          const unitSalePrice =
            addCostToBilling && entryCost > 0
              ? Number((entryCost / selectedStockQty).toFixed(2))
              : Number(stockItem.salePrice) > 0
                ? Number(stockItem.salePrice)
                : Number(stockItem.unitCost) || 0;
          await onConsumeStock(stockItem, selectedStockQty, unitSalePrice);
        }
      }
      if (addCostToBilling && entryCost > 0 && onAddCostToTicket) {
        await onAddCostToTicket(ticket, entryCost);
      }
      setEntrySummary('');
      setEntryCost(0);
      setSelectedStockId('');
      setSelectedStockQty(1);
      setLastAutoCost(null);
      setLastAutoSummary(null);
    } catch (err) {
      setEntryError(getFriendlyWriteErrorMessage(err, uiLang));
      console.error('Intervention save error:', err);
    } finally {
      setSavingEntry(false);
    }
  };

  const handleToggleTracking = async () => {
    if (!onEnablePublicTracking) return;
    setSyncingTrack(true);
    try {
      const token = await onEnablePublicTracking(ticket);
      try {
        await navigator.clipboard.writeText(buildPublicTrackingUrl(token));
        setCopiedTrack(true);
        setTimeout(() => setCopiedTrack(false), 2200);
      } catch {
        // Clipboard unavailable
      }
    } finally {
      setSyncingTrack(false);
    }
  };

  const handleDisableTracking = async () => {
    if (!publicSnapshot || !onDisablePublicTracking) return;
    setSyncingTrack(true);
    try {
      await onDisablePublicTracking(publicSnapshot.token);
    } finally {
      setSyncingTrack(false);
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    try {
      await deleteDocOfflineSafe(doc(db, 'tickets', ticket.id, 'interventions', entryId));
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
        trackToken={publicSnapshot?.publicEnabled ? publicSnapshot.token : undefined}
        onEnableTracking={
          onEnablePublicTracking
            ? async () => {
                await onEnablePublicTracking(ticket);
              }
            : undefined
        }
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
              <span className={`text-xs font-semibold ${STATUS_META[ticket.status].colorClass}`}>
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
          {/* 1-Tap Status Workflow Stepper */}
          {onStatusChange && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {isFr ? 'Avancement (1 clic)' : 'تحديث الحالة (بنقرة واحدة)'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {ALLOWED_STATUSES.map((st, idx) => {
                  const currentIdx = ALLOWED_STATUSES.indexOf(ticket.status);
                  const active = ticket.status === st;
                  const passed =
                    ticket.status !== 'unrepairable' &&
                    st !== 'unrepairable' &&
                    idx < currentIdx;
                  const isUnrepairableBtn = st === 'unrepairable';
                  const locked = false;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={updatingStatus || locked}
                      onClick={() => handleStepStatus(st)}
                      className={`px-2 py-1.5 text-[11px] rounded-md border transition-colors whitespace-nowrap truncate ${
                        active
                          ? isUnrepairableBtn
                            ? 'bg-rose-700 text-white border-rose-700 font-semibold'
                            : 'bg-slate-900 text-white border-slate-900 font-semibold'
                          : passed
                            ? 'bg-slate-100 text-slate-900 border-slate-300 font-medium'
                            : isUnrepairableBtn
                              ? 'bg-rose-50/70 text-rose-800 border-rose-200 hover:bg-rose-100'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      } disabled:opacity-70`}
                      title={isFr ? STATUS_META[st].fr : STATUS_META[st].ar}
                    >
                      {getStatusLabel(st, uiLang)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick Actions (Thumb-friendly) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <a
              href={buildTelHref(ticket.clientPhone) || undefined}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors min-h-[42px]"
            >
              <Phone className="w-3.5 h-3.5" />
              {t.actionCall}
            </a>
            <button
              type="button"
              onClick={() => setShowWhatsAppModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors min-h-[42px]"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {isFr ? 'WhatsApp (Modèles)' : 'واتساب (قوالب جاهزة)'}
            </button>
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
              onClick={() => onPrint(ticket)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors min-h-[42px]"
            >
              <Printer className="w-3.5 h-3.5" />
              {isFr ? 'Imprimer l’étiquette' : 'طباعة الملصق'}
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors min-h-[42px]"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? t.detailLinkCopied : t.detailCopyLink}
            </button>
            {clientMapsHref && (
              <a
                href={clientMapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors min-h-[42px]"
              >
                <MapPin className="w-3.5 h-3.5" />
                {isFr ? 'Google Maps' : 'الموقع Maps'}
              </a>
            )}
            {onScheduleAppointment && (
              <button
                type="button"
                onClick={() => onScheduleAppointment(ticket)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors min-h-[42px]"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                {isFr ? 'Planifier RDV' : 'برمجة موعد'}
              </button>
            )}
            {balance > 0 && onCollectBalance && (
              <button
                type="button"
                disabled={collectingBalance}
                onClick={async () => {
                  setCollectingBalance(true);
                  try {
                    await onCollectBalance(ticket);
                  } finally {
                    setCollectingBalance(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-emerald-900 bg-emerald-100 border border-emerald-300 rounded-lg hover:bg-emerald-200/80 disabled:opacity-60 transition-colors min-h-[42px] col-span-2 sm:col-span-3"
              >
                <Wallet className="w-3.5 h-3.5" />
                {isFr
                  ? `Encaisser le solde (${formatMoney(balance, ticket.currency)})`
                  : `تحصيل الباقي (${formatMoney(balance, ticket.currency)})`}
              </button>
            )}
          </div>

          {/* Public Client Tracking Strip (Zero-PII Split Collection) */}
          {onEnablePublicTracking && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Link2 className="w-4 h-4 text-slate-600 shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">
                    {isFr ? 'Lien de suivi public client' : 'رابط تتبّع عام للزبون (بدون دخول)'}
                  </div>
                  {publicSnapshot?.publicEnabled ? (
                    <div dir="ltr" className="font-mono text-[10px] text-emerald-700 truncate">
                      {buildPublicTrackingUrl(publicSnapshot.token)}
                    </div>
                  ) : (
                    <div className="text-[10px] text-slate-500">
                      {isFr ? 'Désactivé — aucune donnée privée n’est exposée.' : 'معطّل — لا تُعرض أي بيانات خاصة للزبون.'}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={syncingTrack}
                  onClick={handleToggleTracking}
                  className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  {copiedTrack
                    ? isFr ? 'Lien copié !' : 'تم النسخ!'
                    : publicSnapshot?.publicEnabled
                      ? isFr ? 'Synchroniser & Copier' : 'تحديث ونسخ الرابط'
                      : isFr ? 'Activer le lien' : 'تفعيل الرابط'}
                </button>
                {publicSnapshot?.publicEnabled && onDisablePublicTracking && (
                  <button
                    type="button"
                    disabled={syncingTrack}
                    onClick={handleDisableTracking}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50"
                  >
                    {isFr ? 'Désactiver' : 'تعطيل'}
                  </button>
                )}
              </div>
            </div>
          )}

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
            {(() => {
              const breakdown = getTicketPriceBreakdown(ticket);
              return (
                <>
                  <div>
                    <div className="text-slate-500">
                      {isFr ? 'Prix service' : 'ثمن الخدمة'}
                    </div>
                    <div dir="ltr" className="font-mono font-semibold text-slate-900 mt-0.5 rtl:text-right">
                      {formatMoney(breakdown.serviceCost, ticket.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">
                      {isFr ? 'Prix pièces' : 'ثمن قطع الغيار'}
                    </div>
                    <div dir="ltr" className="font-mono font-semibold text-amber-800 mt-0.5 rtl:text-right">
                      {formatMoney(breakdown.partsCost, ticket.currency)}
                    </div>
                  </div>
                </>
              );
            })()}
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
            {(ticket.clientAddress || clientMapsHref) && (
              <div className="col-span-2 sm:col-span-3 flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="min-w-0">
                  <span className="text-slate-500">{t.clientAddress} : </span>
                  <span className="font-medium text-slate-900 break-words">
                    {ticket.clientAddress || (isFr ? 'Position GPS enregistrée' : 'موقع GPS مسجّل')}
                  </span>
                </div>
                {clientMapsHref && (
                  <a
                    href={clientMapsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 shrink-0"
                  >
                    <MapPin className="w-3 h-3" />
                    Maps
                  </a>
                )}
              </div>
            )}
          </div>

          {ticket.warrantyDays > 0 && (ticket.warrantyTerms ?? '').trim().length > 0 && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs font-medium text-emerald-950 leading-snug">
              {ticket.warrantyTerms}
            </div>
          )}

          <div className="space-y-2 text-sm">
            <div>
              <span className="text-xs font-semibold text-slate-500">{t.reportedIssue}</span>
              <p className="text-slate-800 mt-0.5">{ticket.reportedIssue}</p>
            </div>
            {(ticket.constat ?? '').trim().length > 0 && (
              <div>
                <span className="text-xs font-semibold text-slate-500">{t.constatLabel}</span>
                <p className="text-slate-800 mt-0.5">{ticket.constat}</p>
              </div>
            )}
            {ticket.servicePerformed && (
              <div>
                <span className="text-xs font-semibold text-slate-500">{t.servicePerformed}</span>
                <p className="text-slate-800 mt-0.5">{ticket.servicePerformed}</p>
              </div>
            )}
          </div>

          {/* Device Photos (Plaque / Avant / Après) stored locally on this device */}
          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {isFr ? 'Photos de l’appareil' : 'صور الجهاز واللوحة التقنية'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {isFr
                    ? 'Stockées localement sur cet appareil (hors ligne).'
                    : 'تُحفظ محلياً على هذا الجهاز (تعمل بدون إنترنت).'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={photoTag}
                  onChange={(e) => setPhotoTag(e.target.value as DevicePhotoTag)}
                  className="px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="plaque">{isFr ? 'Plaque sig.' : 'اللوحة التقنية'}</option>
                  <option value="avant">{isFr ? 'Avant' : 'قبل الإصلاح'}</option>
                  <option value="apres">{isFr ? 'Après' : 'بعد الإصلاح'}</option>
                </select>
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-60 whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {uploadingPhoto ? '...' : isFr ? 'Photo' : 'تصوير / إرفاق'}
                </button>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
              </div>
            </div>

            {photos.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="relative group border border-slate-200 rounded-lg overflow-hidden bg-slate-100 aspect-square"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxPhoto(photo)}
                      className="w-full h-full block"
                    >
                      <img
                        src={photo.dataUrl}
                        alt={photo.tag}
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <span className="absolute bottom-1 start-1 px-1.5 py-0.5 text-[9px] font-bold uppercase bg-slate-900/75 text-white rounded">
                      {photo.tag === 'plaque'
                        ? isFr
                          ? 'Plaque'
                          : 'لوحة'
                        : photo.tag === 'avant'
                          ? isFr
                            ? 'Avant'
                            : 'قبل'
                          : isFr
                            ? 'Après'
                            : 'بعد'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(photo.id)}
                      aria-label="Delete photo"
                      className="absolute top-1 end-1 p-1 bg-slate-900/70 text-white rounded hover:bg-red-700"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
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
                    step="any"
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
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setCalcPartPrice(Math.max(0, Number(e.target.value) || 0))}
                    placeholder={formatCurrencyCode(ticket.currency)}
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

            <form onSubmit={handleAddEntry} noValidate className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
              {entryError && (
                <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {entryError}
                </div>
              )}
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
                {technicians.length > 0 ? (
                  <select
                    value={entryTechnician}
                    onChange={(e) => setEntryTechnician(e.target.value)}
                    className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="">{isFr ? 'Technicien...' : 'الفني...'}</option>
                    {entryTechnician && !technicians.includes(entryTechnician) && (
                      <option value={entryTechnician}>{entryTechnician}</option>
                    )}
                    {technicians.map((name) => (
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
                  value={entryCost === 0 ? '' : entryCost}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => setEntryCost(Math.max(0, Number(e.target.value) || 0))}
                  placeholder={formatCurrencyCode(ticket.currency)}
                  className="col-span-2 sm:col-span-1 px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                />
              </div>
              {inventory.length > 0 && onConsumeStock && (
                <div className="space-y-1.5 pt-1">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={selectedStockId}
                      onChange={(e) => applyStockSelection(e.target.value, selectedStockQty)}
                      className="col-span-9 px-2.5 py-1.5 text-[11px] bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="">
                        {isFr ? 'Déduire du stock (optionnel)...' : 'خصم غاز/قطعة من المخزون (اختياري)...'}
                      </option>
                      {inventory.filter((it) => it.quantity > 0).length === 0 ? (
                        <option value="" disabled>
                          {isFr ? 'Aucune pièce disponible en stock (0)' : 'لا توجد قطع متوفرة حالياً في المخزون (0)'}
                        </option>
                      ) : (
                        inventory
                          .filter((it) => it.quantity > 0)
                          .map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.name} ({it.quantity} {it.unit}
                              {it.unitCost > 0 ? ` · ${isFr ? 'Coût' : 'تكلفة'} ${formatMoney(it.unitCost, it.currency)}` : ''}
                              {it.salePrice > 0 ? ` · ${isFr ? 'Vente' : 'بيع'} ${formatMoney(it.salePrice, it.currency)}` : ''})
                            </option>
                          ))
                      )}
                    </select>
                    <input
                      type="number"
                      min={0.01}
                      step="any"
                      dir="ltr"
                      value={selectedStockQty}
                      onChange={(e) =>
                        applyStockSelection(
                          selectedStockId,
                          Math.max(0.25, Number(e.target.value) || 1),
                        )
                      }
                      className="col-span-3 px-2 py-1.5 text-[11px] font-mono bg-white border border-slate-200 rounded-lg"
                      placeholder="Qté"
                    />
                  </div>
                  {selectedStockItem && selectedStockItem.unitCost > 0 && (
                    <div className="text-[11px] text-blue-800 bg-blue-50/70 border border-blue-200/70 rounded-lg px-2.5 py-1.5">
                      {isFr
                        ? `Coût enregistré dans Finances : ${formatMoney(selectedStockItem.unitCost * selectedStockQty, selectedStockItem.currency)} (déduit du Stock, sans double comptage caisse)`
                        : `سيتم خصم الكمية من المخزون وحسابها كـ تكلفة (Coût) في المالية: ${formatMoney(selectedStockItem.unitCost * selectedStockQty, selectedStockItem.currency)}`}
                    </div>
                  )}
                  {selectedStockItem && selectedStockQty > selectedStockItem.quantity && (
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-700 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isFr
                          ? `Stock disponible : ${selectedStockItem.quantity} ${selectedStockItem.unit} (sera ramené à 0)`
                          : `المتوفر بالمخزن: ${selectedStockItem.quantity} ${selectedStockItem.unit} (سيصبح 0)`}
                      </span>
                    </div>
                  )}
                </div>
              )}
              {entryCost > 0 && onAddCostToTicket && (
                <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={addCostToBilling}
                    onChange={(e) => setAddCostToBilling(e.target.checked)}
                    className="rounded border-slate-300 text-slate-900"
                  />
                  <span>
                    {isFr
                      ? `Ajouter ${formatMoney(entryCost, ticket.currency)} au total de la fiche (Finances)`
                      : `إضافة ${formatMoney(entryCost, ticket.currency)} لإجمالي التذكرة (المالية)`}
                  </span>
                </label>
              )}
              <div className="space-y-1">
                <div className="flex gap-2">
                  <input
                    id="detail-field-entrySummary"
                    type="text"
                    maxLength={300}
                    value={entrySummary}
                    onChange={(e) => {
                      if (entrySummaryInvalid) setEntrySummaryInvalid(false);
                      setEntrySummary(e.target.value);
                      setLastAutoSummary(null);
                    }}
                    placeholder={t.detailEntryPlaceholder}
                    className={`flex-1 px-3 py-2 text-xs border rounded-lg focus:outline-none ${
                      entrySummaryInvalid
                        ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                        : 'bg-white border-slate-200 focus:border-blue-600'
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={savingEntry}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t.detailSaveEntry}
                  </button>
                </div>
                {entrySummaryInvalid && (
                  <span className="block text-[11px] font-medium text-red-600">
                    {isFr ? 'Description de l’intervention requise.' : 'وصف التدخل إلزامي.'}
                  </span>
                )}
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

      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4"
        >
          <img
            src={lightboxPhoto.dataUrl}
            alt={lightboxPhoto.tag}
            className="max-w-full max-h-[90vh] rounded-lg border border-white/20"
          />
          <button
            type="button"
            onClick={() => setLightboxPhoto(null)}
            className="absolute top-4 end-4 p-2 bg-white/90 text-slate-900 rounded-full"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}
      {showWhatsAppModal && (
        <WhatsAppTemplatesModal
          clientName={ticket.clientName}
          clientPhone={ticket.clientPhone}
          templates={buildTicketWhatsAppTemplates(
            ticket,
            business,
            uiLang,
            publicSnapshot?.publicEnabled ? publicSnapshot.token : undefined,
          )}
          uiLang={uiLang}
          onClose={() => setShowWhatsAppModal(false)}
        />
      )}
    </div>
  );
}
