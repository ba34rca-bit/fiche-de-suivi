import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  Package,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { getFriendlyWriteErrorMessage } from '../lib/firebase';
import { STATUS_META, UI_COPY, getStatusLabel } from '../lib/i18n';
import {
  CATEGORY_OPTIONS,
  COMMON_ACCESSORIES,
  DEVICE_TYPE_SUGGESTIONS,
  REFRIGERANT_OPTIONS,
  STICKER_SIZE_META,
} from '../lib/presets';
import { loadPrinterPrefs } from '../lib/printerPrefs';
import {
  ALLOWED_CURRENCIES,
  ALLOWED_STICKER_LANGS,
  ALLOWED_STICKER_SIZES,
  ALLOWED_STICKER_THEMES,
  FIELD_LIMITS,
  formatMoney,
  getTicketPriceBreakdown,
} from '../lib/validation';
import type {
  BusinessProfileData,
  CurrencyCode,
  EquipmentCategory,
  InventoryItemRecord,
  ServiceTicketData,
  ServiceTicketRecord,
  StickerLang,
  StickerSize,
  StickerTheme,
  TicketPriority,
  TicketStatus,
  UiLang,
} from '../types';
import { DeviceSticker } from './DeviceSticker';
import { MapLocationPicker } from './MapLocationPicker';

export interface UsedStockLine {
  item: InventoryItemRecord;
  qty: number;
  addedCost: number;
}

interface TicketEditorViewProps {
  initialDraft: ServiceTicketData;
  editingRecord: ServiceTicketRecord | null;
  business: BusinessProfileData;
  uiLang: UiLang;
  saving: boolean;
  trackToken?: string;
  inventory?: InventoryItemRecord[];
  existingClients?: { name: string; phone: string; address: string; email?: string; mapUrl?: string }[];
  getPreviewTicketNumber?: (category: EquipmentCategory) => string;
  onBack: () => void;
  onSave: (
    data: ServiceTicketData,
    printAfter: boolean,
    usedStock?: { item: InventoryItemRecord; qty: number; unitSalePrice?: number }[],
  ) => Promise<void>;
  onCreateWarrantyTicket: (source: ServiceTicketRecord) => void;
}

export function TicketEditorView({
  initialDraft,
  editingRecord,
  business,
  uiLang,
  saving,
  trackToken,
  inventory = [],
  existingClients = [],
  getPreviewTicketNumber,
  onBack,
  onSave,
  onCreateWarrantyTicket,
}: TicketEditorViewProps) {
  const t = UI_COPY[uiLang];
  const isRtl = uiLang === 'ar';
  const [form, setForm] = useState<ServiceTicketData>(initialDraft);
  const [accessoryInput, setAccessoryInput] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<
    Partial<
      Record<
        'clientName' | 'clientPhone' | 'deviceType' | 'reportedIssue' | 'ticketNumber' | 'receivedDate',
        string
      >
    >
  >({});
  const [showWarrantyTerms, setShowWarrantyTerms] = useState<boolean>(
    () => Boolean((initialDraft.warrantyTerms ?? '').trim()),
  );
  const [customTechMode, setCustomTechMode] = useState(false);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);

  // Stock consumption builder for this ticket
  const [usedStock, setUsedStock] = useState<UsedStockLine[]>([]);
  const [pickStockId, setPickStockId] = useState('');
  const [pickStockQty, setPickStockQty] = useState<number>(1);
  const [autoPriceFromStock, setAutoPriceFromStock] = useState<boolean>(true);

  // Split pricing builder: Service (main-d'œuvre) + Parts (pièces) = Total client (estimatedCost)
  const initialSplit = useMemo(() => getTicketPriceBreakdown(initialDraft), [initialDraft]);
  const [serviceAmount, setServiceAmount] = useState<number>(initialSplit.serviceCost);
  const [partsAmount, setPartsAmount] = useState<number>(initialSplit.partsCost);

  const technicians = useMemo(
    () =>
      Array.from(
        new Set([...(business.technicians ?? []), ...loadPrinterPrefs().technicians]),
      )
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20),
    [business.technicians],
  );

  useEffect(() => {
    const split = getTicketPriceBreakdown(initialDraft);
    setForm({
      ...initialDraft,
      serviceCost: split.serviceCost,
      partsCost: split.partsCost,
      estimatedCost: Number((split.serviceCost + split.partsCost).toFixed(2)),
    });
    setAccessoryInput('');
    setError('');
    setFieldErrors({});
    setShowWarrantyTerms(Boolean((initialDraft.warrantyTerms ?? '').trim()));
    setCustomTechMode(false);
    setUsedStock([]);
    setPickStockId('');
    setPickStockQty(1);
    setAutoPriceFromStock(true);
    setServiceAmount(split.serviceCost);
    setPartsAmount(split.partsCost);
  }, [initialDraft]);

  // Keep the displayed N° Fiche and live Bon de Reçu preview strictly sequential
  // when counter/tickets load or when the user switches equipment category.
  const isAutoNumbering = !editingRecord && business.numberingMode !== 'manual';
  const liveSequentialPreview =
    isAutoNumbering && getPreviewTicketNumber ? getPreviewTicketNumber(form.equipmentCategory) : '';

  useEffect(() => {
    if (!isAutoNumbering || !liveSequentialPreview) return;
    setForm((prev) =>
      prev.ticketNumber === liveSequentialPreview
        ? prev
        : { ...prev, ticketNumber: liveSequentialPreview },
    );
  }, [isAutoNumbering, liveSequentialPreview]);

  const isLockedDelivered = false;
  const balance = Math.max(0, form.estimatedCost - form.depositPaid);

  const toggleAccessory = (label: string) => {
    if (isLockedDelivered) return;
    if (form.accessories.includes(label)) {
      setForm({ ...form, accessories: form.accessories.filter((a) => a !== label) });
    } else if (form.accessories.length < FIELD_LIMITS.accessoriesMaxCount) {
      setForm({ ...form, accessories: [...form.accessories, label] });
    }
  };

  const addCustomAccessory = () => {
    if (isLockedDelivered) return;
    const clean = accessoryInput.trim().slice(0, FIELD_LIMITS.accessoryItemMax);
    if (!clean) return;
    if (
      !form.accessories.includes(clean) &&
      form.accessories.length < FIELD_LIMITS.accessoriesMaxCount
    ) {
      setForm({ ...form, accessories: [...form.accessories, clean] });
    }
    setAccessoryInput('');
  };

  const getStockBillingUnitPrice = (item: InventoryItemRecord): number => {
    const sale = Number(item.salePrice) || 0;
    const cost = Number(item.unitCost) || 0;
    if (sale > 0) return sale;
    if (cost > 0) return cost;
    return 0;
  };

  const recalcPartsFromStock = (lines: UsedStockLine[]) => {
    const nextParts = Number(
      lines.reduce((sum, l) => sum + Math.max(0, l.addedCost || 0), 0).toFixed(2),
    );
    const cleanService = Number(Math.max(0, serviceAmount).toFixed(2));
    setPartsAmount(nextParts);
    setForm((prev) => ({
      ...prev,
      serviceCost: cleanService,
      partsCost: nextParts,
      estimatedCost: Number((cleanService + nextParts).toFixed(2)),
    }));
  };

  const handleToggleAutoPriceFromStock = (checked: boolean) => {
    setAutoPriceFromStock(checked);
    if (usedStock.length === 0) return;
    const updatedLines = usedStock.map((line) => ({
      ...line,
      addedCost: checked
        ? Number((getStockBillingUnitPrice(line.item) * line.qty).toFixed(2))
        : 0,
    }));
    setUsedStock(updatedLines);
    recalcPartsFromStock(updatedLines);
  };

  const handleApplyPartsFromStock = () => {
    if (usedStock.length === 0) return;
    const updatedLines = usedStock.map((line) => ({
      ...line,
      addedCost: Number((getStockBillingUnitPrice(line.item) * line.qty).toFixed(2)),
    }));
    setAutoPriceFromStock(true);
    setUsedStock(updatedLines);
    recalcPartsFromStock(updatedLines);
  };

  const handleAddUsedStock = () => {
    if (!pickStockId || pickStockQty <= 0) return;
    const stockItem = inventory.find((it) => it.id === pickStockId);
    if (!stockItem) return;
    const qty = Number(pickStockQty.toFixed(2));
    const unitBillPrice = getStockBillingUnitPrice(stockItem);
    const addedCost =
      autoPriceFromStock && unitBillPrice > 0
        ? Number((unitBillPrice * qty).toFixed(2))
        : 0;
    const nextUsedStock = (() => {
      const idx = usedStock.findIndex((u) => u.item.id === stockItem.id);
      if (idx >= 0) {
        const next = [...usedStock];
        next[idx] = {
          ...next[idx],
          qty: Number((next[idx].qty + qty).toFixed(2)),
          addedCost: Number((next[idx].addedCost + addedCost).toFixed(2)),
        };
        return next;
      }
      return [...usedStock, { item: stockItem, qty, addedCost }];
    })();
    setUsedStock(nextUsedStock);

    if (addedCost > 0) {
      const nextParts = Number((partsAmount + addedCost).toFixed(2));
      setPartsAmount(nextParts);
      setForm((prev) => {
        const noteLine = `${stockItem.name} (${qty} ${stockItem.unit})`;
        const nextServicePerformed = prev.servicePerformed.trim()
          ? `${prev.servicePerformed.trim()} · ${noteLine}`.slice(0, FIELD_LIMITS.servicePerformedMax)
          : noteLine.slice(0, FIELD_LIMITS.servicePerformedMax);
        let nextGas = prev.refrigerantGas;
        if (!nextGas && stockItem.category === 'gaz') {
          const matchedGas = REFRIGERANT_OPTIONS.find((g) =>
            stockItem.name.toUpperCase().includes(g.toUpperCase()),
          );
          if (matchedGas) nextGas = matchedGas;
        }
        const cleanService = Number(Math.max(0, serviceAmount).toFixed(2));
        return {
          ...prev,
          servicePerformed: nextServicePerformed,
          refrigerantGas: nextGas,
          serviceCost: cleanService,
          partsCost: nextParts,
          estimatedCost: Number((cleanService + nextParts).toFixed(2)),
        };
      });
    } else {
      setForm((prev) => {
        const noteLine = `${stockItem.name} (${qty} ${stockItem.unit})`;
        const nextServicePerformed = prev.servicePerformed.trim()
          ? `${prev.servicePerformed.trim()} · ${noteLine}`.slice(0, FIELD_LIMITS.servicePerformedMax)
          : noteLine.slice(0, FIELD_LIMITS.servicePerformedMax);
        let nextGas = prev.refrigerantGas;
        if (!nextGas && stockItem.category === 'gaz') {
          const matchedGas = REFRIGERANT_OPTIONS.find((g) =>
            stockItem.name.toUpperCase().includes(g.toUpperCase()),
          );
          if (matchedGas) nextGas = matchedGas;
        }
        return {
          ...prev,
          servicePerformed: nextServicePerformed,
          refrigerantGas: nextGas,
        };
      });
    }

    setPickStockId('');
    setPickStockQty(1);
  };

  const handleRemoveUsedStock = (line: UsedStockLine) => {
    setUsedStock((prev) => prev.filter((u) => u.item.id !== line.item.id));
    if (line.addedCost > 0) {
      const nextParts = Math.max(0, Number((partsAmount - line.addedCost).toFixed(2)));
      const cleanService = Number(Math.max(0, serviceAmount).toFixed(2));
      setPartsAmount(nextParts);
      setForm((prev) => ({
        ...prev,
        serviceCost: cleanService,
        partsCost: nextParts,
        estimatedCost: Number((cleanService + nextParts).toFixed(2)),
      }));
    }
  };

  const handleServiceAmountChange = (val: number) => {
    const clean = Number(Math.max(0, val).toFixed(2));
    const cleanParts = Number(Math.max(0, partsAmount).toFixed(2));
    setServiceAmount(clean);
    setForm((prev) => ({
      ...prev,
      serviceCost: clean,
      partsCost: cleanParts,
      estimatedCost: Number((clean + cleanParts).toFixed(2)),
    }));
  };

  const handlePartsAmountChange = (val: number) => {
    const clean = Number(Math.max(0, val).toFixed(2));
    const cleanService = Number(Math.max(0, serviceAmount).toFixed(2));
    setPartsAmount(clean);
    setForm((prev) => ({
      ...prev,
      serviceCost: cleanService,
      partsCost: clean,
      estimatedCost: Number((cleanService + clean).toFixed(2)),
    }));
  };

  const clearFieldError = (
    key: 'clientName' | 'clientPhone' | 'deviceType' | 'reportedIssue' | 'ticketNumber' | 'receivedDate',
  ) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const submitForm = async (printAfter: boolean) => {
    setError('');
    setFieldErrors({});
    if (isLockedDelivered) {
      if (printAfter) window.print();
      return;
    }
    const nextFieldErrors: Partial<
      Record<
        'clientName' | 'clientPhone' | 'deviceType' | 'reportedIssue' | 'ticketNumber' | 'receivedDate',
        string
      >
    > = {};
    const missing: string[] = [];

    if (!form.clientName.trim()) {
      const lbl = t.clientName.replace('*', '').trim();
      missing.push(lbl);
      nextFieldErrors.clientName =
        uiLang === 'ar' ? 'اسم الزبون مطلوب' : 'Nom du client obligatoire';
    }
    if (!form.clientPhone.trim()) {
      const lbl = t.clientPhone.replace('*', '').trim();
      missing.push(lbl);
      nextFieldErrors.clientPhone =
        uiLang === 'ar' ? 'رقم الهاتف مطلوب' : 'Téléphone obligatoire';
    }
    if (!editingRecord && business.numberingMode === 'manual') {
      const cleanNum = form.ticketNumber.trim();
      if (cleanNum.length < FIELD_LIMITS.ticketNumberMin) {
        const lbl = t.ticketNumberLabel.replace('*', '').trim();
        missing.push(lbl);
        nextFieldErrors.ticketNumber =
          uiLang === 'ar' ? 'رقم البطاقة (3 أحرف على الأقل)' : 'N° Fiche (3 caractères min.)';
      }
    }
    if (!form.deviceType.trim()) {
      const lbl = t.deviceType.replace('*', '').trim();
      missing.push(lbl);
      nextFieldErrors.deviceType =
        uiLang === 'ar' ? 'نوع الجهاز مطلوب' : 'Type d’appareil obligatoire';
    }
    if (!form.reportedIssue.trim()) {
      const lbl = t.reportedIssue.replace('*', '').trim();
      missing.push(lbl);
      nextFieldErrors.reportedIssue =
        uiLang === 'ar' ? 'وصف العطل أو الخدمة مطلوب' : 'Service / panne demandé obligatoire';
    }
    if (!form.receivedDate || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(form.receivedDate)) {
      const lbl = t.receivedDate.replace('*', '').trim();
      missing.push(lbl);
      nextFieldErrors.receivedDate =
        uiLang === 'ar' ? 'تاريخ الاستلام غير صالح' : 'Date de réception requise';
    }

    if (missing.length > 0) {
      setFieldErrors(nextFieldErrors);
      setError(
        uiLang === 'ar'
          ? `يرجى إكمال الحقول المحددة بالأحمر: ${missing.join('، ')}`
          : `Veuillez compléter les champs en rouge : ${missing.join(', ')}`,
      );
      const firstKey = Object.keys(nextFieldErrors)[0];
      setTimeout(() => {
        const el = firstKey ? document.getElementById(`ticket-field-${firstKey}`) : null;
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        } else {
          errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 40);
      return;
    }
    try {
      const cleanService = Number(Math.max(0, serviceAmount).toFixed(2));
      const cleanParts = Number(Math.max(0, partsAmount).toFixed(2));
      const payloadToSave: ServiceTicketData = {
        ...form,
        serviceCost: cleanService,
        partsCost: cleanParts,
        estimatedCost: Number((cleanService + cleanParts).toFixed(2)),
      };
      await onSave(
        payloadToSave,
        printAfter,
        usedStock.length > 0
          ? usedStock.map((u) => ({
              item: u.item,
              qty: u.qty,
              unitSalePrice: u.qty > 0 ? Number((Math.max(0, u.addedCost) / u.qty).toFixed(2)) : 0,
            }))
          : undefined,
      );
    } catch (err) {
      setError(getFriendlyWriteErrorMessage(err, uiLang));
      setTimeout(() => {
        errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 40);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitForm(false);
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="no-print relative z-20 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
            {t.backToTickets}
          </button>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 truncate">
              {editingRecord ? t.editorEditTitle : t.editorNewTitle}
            </h2>
            <div className="text-xs text-slate-500 font-mono tabular-nums" dir="ltr">
              {form.ticketNumber}
              {form.parentTicketNumber ? ` · ${t.actionReopenWarranty}: ${form.parentTicketNumber}` : ''}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {t.printNow}
          </button>
          {!isLockedDelivered && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitForm(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-slate-100 border border-slate-200 rounded-xl hover:bg-slate-200/80 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                {t.saveAndPrint}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitForm(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 shadow-xs disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? t.saving : t.save}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Terminal State Lock Banner */}
      {isLockedDelivered && editingRecord && (
        <div className="no-print bg-slate-100 border border-slate-300 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Lock className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-slate-900">{t.deliveredLockedTitle}</div>
              <div className="text-xs text-slate-600 mt-0.5">{t.deliveredLockedBody}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onCreateWarrantyTicket(editingRecord)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t.actionReopenWarranty}
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="no-print xl:col-span-7 bg-white border border-slate-200/90 rounded-2xl divide-y divide-slate-200/80 shadow-2xs"
        >
          {error && (
            <div ref={errorBannerRef} className="p-4">
              <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            </div>
          )}

          {/* Client Section */}
          <fieldset disabled={isLockedDelivered} className="p-5 space-y-3 disabled:opacity-75">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <legend className="text-sm font-bold text-slate-900">{t.sectionClient}</legend>
              {!editingRecord && existingClients.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const found = existingClients.find((c) => c.name === e.target.value);
                    if (!found) return;
                    setForm((prev) => ({
                      ...prev,
                      clientName: found.name,
                      clientPhone: found.phone || prev.clientPhone,
                      clientAddress: found.address || prev.clientAddress,
                      clientEmail: found.email || prev.clientEmail,
                      clientMapUrl: found.mapUrl || prev.clientMapUrl,
                    }));
                  }}
                  className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="">
                    {uiLang === 'fr' ? 'Client existant...' : 'اختيار زبون مسجّل...'}
                  </option>
                  {existingClients.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span
                  className={`block text-xs font-medium mb-1 ${
                    fieldErrors.clientName ? 'text-red-700 font-semibold' : 'text-slate-700'
                  }`}
                >
                  {t.clientName}
                </span>
                <input
                  id="ticket-field-clientName"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.clientNameMax}
                  value={form.clientName}
                  onChange={(e) => {
                    clearFieldError('clientName');
                    setForm({ ...form, clientName: e.target.value });
                  }}
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none ${
                    fieldErrors.clientName
                      ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                      : 'border-slate-200 focus:border-blue-600'
                  }`}
                />
                {fieldErrors.clientName && (
                  <span className="block text-[11px] font-medium text-red-600 mt-1">
                    {fieldErrors.clientName}
                  </span>
                )}
              </label>
              <label className="block">
                <span
                  className={`block text-xs font-medium mb-1 ${
                    fieldErrors.clientPhone ? 'text-red-700 font-semibold' : 'text-slate-700'
                  }`}
                >
                  {t.clientPhone}
                </span>
                <input
                  id="ticket-field-clientPhone"
                  type="text"
                  required
                  dir="ltr"
                  maxLength={FIELD_LIMITS.clientPhoneMax}
                  value={form.clientPhone}
                  onChange={(e) => {
                    clearFieldError('clientPhone');
                    setForm({ ...form, clientPhone: e.target.value });
                  }}
                  className={`w-full px-3 py-2 text-sm font-mono border rounded-xl focus:bg-white focus:outline-none ${
                    fieldErrors.clientPhone
                      ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                      : 'bg-slate-50 border-slate-200 focus:border-slate-900'
                  }`}
                  placeholder="Ex: 06 12 34 56 78"
                />
                {fieldErrors.clientPhone ? (
                  <span className="block text-[11px] font-medium text-red-600 mt-1">
                    {fieldErrors.clientPhone}
                  </span>
                ) : (
                  <span className="block text-[10px] text-slate-400 mt-0.5">
                    {uiLang === 'fr' ? 'Utilisé pour les notifications WhatsApp.' : 'يُستعمل لإرسال الإشعارات عبر واتساب.'}
                  </span>
                )}
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.clientEmail}
                </span>
                <input
                  type="email"
                  dir="ltr"
                  maxLength={FIELD_LIMITS.clientEmailMax}
                  value={form.clientEmail}
                  onChange={(e) => setForm({ ...form, clientEmail: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.clientAddress}
                </span>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.clientAddressMax}
                  value={form.clientAddress}
                  onChange={(e) => setForm({ ...form, clientAddress: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </label>
            </div>
            <MapLocationPicker
              mapUrl={form.clientMapUrl ?? ''}
              address={form.clientAddress}
              onChangeMapUrl={(next) => setForm({ ...form, clientMapUrl: next })}
              uiLang={uiLang}
              label={
                uiLang === 'fr'
                  ? 'Position Google Maps client (optionnel — lien ou GPS)'
                  : 'موقع الزبون على خرائط Google (اختياري — رابط أو GPS)'
              }
            />
          </fieldset>

          {/* Reference & Device Section */}
          <fieldset disabled={isLockedDelivered} className="p-5 space-y-3 disabled:opacity-75">
            <legend className="text-sm font-bold text-slate-900 mb-1">{t.sectionDevice}</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span
                  className={`block text-xs font-medium mb-1 ${
                    fieldErrors.ticketNumber ? 'text-red-700 font-semibold' : 'text-slate-700'
                  }`}
                >
                  {t.ticketNumberLabel}
                </span>
                <input
                  id="ticket-field-ticketNumber"
                  type="text"
                  dir="ltr"
                  disabled={Boolean(editingRecord)}
                  readOnly={isAutoNumbering}
                  maxLength={FIELD_LIMITS.ticketNumberMax}
                  value={form.ticketNumber}
                  onChange={(e) => {
                    if (isAutoNumbering) return;
                    clearFieldError('ticketNumber');
                    setForm({
                      ...form,
                      ticketNumber: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''),
                    });
                  }}
                  placeholder={business.numberingMode === 'manual' ? 'CLIM-2026-0001' : ''}
                  className={`w-full px-3 py-2 text-sm font-mono uppercase border rounded-lg focus:outline-none ${
                    fieldErrors.ticketNumber
                      ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                      : isAutoNumbering || editingRecord
                        ? 'bg-slate-50 text-slate-800 border-slate-200 cursor-default'
                        : 'border-slate-200 focus:border-blue-600'
                  }`}
                />
                {fieldErrors.ticketNumber ? (
                  <span className="block text-[11px] font-medium text-red-600 mt-1">
                    {fieldErrors.ticketNumber}
                  </span>
                ) : (
                  isAutoNumbering && (
                    <span className="block text-[11px] text-slate-500 mt-1">
                      {t.ticketNumberAutoHint}
                    </span>
                  )
                )}
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.categoryLabel}
                </span>
                <select
                  value={form.equipmentCategory}
                  onChange={(e) => {
                    const nextCategory = e.target.value as EquipmentCategory;
                    const nextRef =
                      isAutoNumbering && getPreviewTicketNumber
                        ? getPreviewTicketNumber(nextCategory)
                        : form.ticketNumber;
                    setForm({
                      ...form,
                      equipmentCategory: nextCategory,
                      ticketNumber: nextRef,
                    });
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  {CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat.key} value={cat.key}>
                      {cat.prefix} — {uiLang === 'fr' ? cat.fr : cat.ar}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span
                  className={`block text-xs font-medium mb-1 ${
                    fieldErrors.deviceType ? 'text-red-700 font-semibold' : 'text-slate-700'
                  }`}
                >
                  {t.deviceType}
                </span>
                <input
                  id="ticket-field-deviceType"
                  type="text"
                  required
                  list="device-type-suggestions"
                  maxLength={FIELD_LIMITS.deviceTypeMax}
                  value={form.deviceType}
                  onChange={(e) => {
                    clearFieldError('deviceType');
                    setForm({ ...form, deviceType: e.target.value });
                  }}
                  placeholder="Climatiseur Split / Chambre froide..."
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none ${
                    fieldErrors.deviceType
                      ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                      : 'border-slate-200 focus:border-blue-600'
                  }`}
                />
                {fieldErrors.deviceType && (
                  <span className="block text-[11px] font-medium text-red-600 mt-1">
                    {fieldErrors.deviceType}
                  </span>
                )}
                <datalist id="device-type-suggestions">
                  {DEVICE_TYPE_SUGGESTIONS.map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.serialNumber}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={FIELD_LIMITS.serialNumberMax}
                  value={form.serialNumber}
                  onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
                  placeholder="S/N"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.deviceBrand}
                </span>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.deviceBrandMax}
                  value={form.deviceBrand}
                  onChange={(e) => setForm({ ...form, deviceBrand: e.target.value })}
                  placeholder="LG / Samsung / Gree / Carrier / Bitzer"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.deviceModel}
                </span>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.deviceModelMax}
                  value={form.deviceModel}
                  onChange={(e) => setForm({ ...form, deviceModel: e.target.value })}
                  placeholder="WindFree Inverter"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.capacityLabel}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={FIELD_LIMITS.capacityMax}
                  value={form.capacity}
                  onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                  placeholder="12000 BTU / 2 CV"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.gasLabel}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  list="refrigerant-gas-list"
                  maxLength={FIELD_LIMITS.refrigerantGasMax}
                  value={form.refrigerantGas}
                  onChange={(e) => setForm({ ...form, refrigerantGas: e.target.value })}
                  placeholder="R32 / R410A / R404A"
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                />
                <datalist id="refrigerant-gas-list">
                  {REFRIGERANT_OPTIONS.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
                <span className="block text-[10px] text-slate-400 mt-0.5">
                  {uiLang === 'fr' ? 'Imprimé directement sur l’étiquette technique.' : 'يُطبع مباشرة على الملصق التقني للجهاز.'}
                </span>
              </label>
            </div>

            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                {t.conditionNotes}
              </span>
              <input
                type="text"
                maxLength={FIELD_LIMITS.conditionNotesMax}
                value={form.conditionNotes}
                onChange={(e) => setForm({ ...form, conditionNotes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </label>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                {t.accessories}
              </span>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {COMMON_ACCESSORIES.map((acc) => {
                  const label = uiLang === 'ar' ? acc.ar : acc.fr;
                  const active = form.accessories.includes(label);
                  return (
                    <button
                      key={acc.fr}
                      type="button"
                      onClick={() => toggleAccessory(label)}
                      className={`px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 font-medium'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {form.accessories.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 mb-2">
                  {form.accessories.map((acc) => (
                    <span
                      key={acc}
                      className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded"
                    >
                      <span>{acc}</span>
                      {!isLockedDelivered && (
                        <button
                          type="button"
                          onClick={() => toggleAccessory(acc)}
                          className="text-slate-500 hover:text-slate-900"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.accessoryItemMax}
                  value={accessoryInput}
                  onChange={(e) => setAccessoryInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomAccessory();
                    }
                  }}
                  placeholder={t.addAccessoryPlaceholder}
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={addCustomAccessory}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t.addAccessoryBtn}
                </button>
              </div>
            </div>
          </fieldset>

          {/* Service & Dates Section */}
          <fieldset disabled={isLockedDelivered} className="p-5 space-y-3 disabled:opacity-75">
            <legend className="text-sm font-bold text-slate-900 mb-1">{t.sectionService}</legend>
            <label className="block">
              <span
                className={`block text-xs font-medium mb-1 ${
                  fieldErrors.reportedIssue ? 'text-red-700 font-semibold' : 'text-slate-700'
                }`}
              >
                {t.reportedIssue}
              </span>
              <textarea
                id="ticket-field-reportedIssue"
                required
                rows={2}
                maxLength={FIELD_LIMITS.reportedIssueMax}
                value={form.reportedIssue}
                onChange={(e) => {
                  clearFieldError('reportedIssue');
                  setForm({ ...form, reportedIssue: e.target.value });
                }}
                className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none ${
                  fieldErrors.reportedIssue
                    ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                    : 'border-slate-200 focus:border-blue-600'
                }`}
              />
              {fieldErrors.reportedIssue && (
                <span className="block text-[11px] font-medium text-red-600 mt-1">
                  {fieldErrors.reportedIssue}
                </span>
              )}
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                {t.constatLabel}
              </span>
              <textarea
                rows={2}
                maxLength={FIELD_LIMITS.constatMax}
                value={form.constat ?? ''}
                onChange={(e) => setForm({ ...form, constat: e.target.value })}
                placeholder={t.constatPlaceholder}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                {t.servicePerformed}
              </span>
              <textarea
                rows={2}
                maxLength={FIELD_LIMITS.servicePerformedMax}
                value={form.servicePerformed}
                onChange={(e) => setForm({ ...form, servicePerformed: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.statusLabel}
                </span>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as TicketStatus })}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {(Object.keys(STATUS_META) as TicketStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {getStatusLabel(st, uiLang)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.priorityLabel}
                </span>
                <select
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value as TicketPriority })}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="normal">{uiLang === 'ar' ? 'عادي' : 'Normal'}</option>
                  <option value="urgent">{uiLang === 'ar' ? 'مستعجل' : 'Urgent'}</option>
                </select>
              </label>
              <label className="block">
                <span
                  className={`block text-xs font-medium mb-1 ${
                    fieldErrors.receivedDate ? 'text-red-700 font-semibold' : 'text-slate-700'
                  }`}
                >
                  {t.receivedDate}
                </span>
                <input
                  id="ticket-field-receivedDate"
                  type="date"
                  required
                  dir="ltr"
                  value={form.receivedDate}
                  onChange={(e) => {
                    clearFieldError('receivedDate');
                    setForm({ ...form, receivedDate: e.target.value });
                  }}
                  className={`w-full px-2.5 py-2 text-xs font-mono border rounded-lg ${
                    fieldErrors.receivedDate
                      ? 'border-red-500 bg-red-50/40 ring-2 ring-red-100'
                      : 'border-slate-200'
                  }`}
                />
                {fieldErrors.receivedDate && (
                  <span className="block text-[11px] font-medium text-red-600 mt-1">
                    {fieldErrors.receivedDate}
                  </span>
                )}
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">{t.dueDate}</span>
                <input
                  type="date"
                  dir="ltr"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="ticket-technician-field"
                    className="block text-xs font-medium text-slate-700"
                  >
                    {t.technicianName}
                  </label>
                  {technicians.length > 0 && customTechMode && (
                    <button
                      type="button"
                      onClick={() => setCustomTechMode(false)}
                      className="text-[11px] font-medium text-blue-700 hover:text-blue-900 hover:underline"
                    >
                      {uiLang === 'ar' ? 'العودة للقائمة' : 'Choisir dans la liste'}
                    </button>
                  )}
                </div>
                {technicians.length > 0 && !customTechMode ? (
                  <select
                    id="ticket-technician-field"
                    value={form.technicianName}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__custom__') {
                        setCustomTechMode(true);
                        setForm({ ...form, technicianName: '' });
                        return;
                      }
                      setForm({ ...form, technicianName: val });
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="">
                      {uiLang === 'ar' ? 'اختر التقني...' : 'Choisir un technicien...'}
                    </option>
                    {form.technicianName && !technicians.includes(form.technicianName) && (
                      <option value={form.technicianName}>{form.technicianName}</option>
                    )}
                    {technicians.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                    <option value="__custom__">
                      {uiLang === 'ar' ? '— اسم آخر (كتابة يدوية) —' : '— Autre (saisie manuelle) —'}
                    </option>
                  </select>
                ) : (
                  <>
                    <input
                      id="ticket-technician-field"
                      type="text"
                      maxLength={FIELD_LIMITS.technicianNameMax}
                      value={form.technicianName}
                      onChange={(e) => setForm({ ...form, technicianName: e.target.value })}
                      placeholder={
                        uiLang === 'ar' ? 'اسم التقني...' : 'Nom du technicien...'
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                    {technicians.length === 0 && (
                      <span className="block text-[10px] text-slate-400 mt-0.5">
                        {uiLang === 'ar'
                          ? 'أضف أسماء التقنيين في الإعدادات (المؤسسة) لتظهر تلقائياً هنا.'
                          : 'Ajoutez vos techniciens dans « Entreprise » pour les sélectionner ici.'}
                      </span>
                    )}
                  </>
                )}
              </div>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.nextMaintLabel}
                </span>
                <input
                  type="date"
                  dir="ltr"
                  value={form.nextMaintenanceDate}
                  onChange={(e) => setForm({ ...form, nextMaintenanceDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                />
                <span className="block text-[10px] text-slate-400 mt-0.5">
                  {uiLang === 'fr' ? 'Déclenche un rappel automatique dans « Rappels ».' : 'يفعّل تذكيراً تلقائياً في قسم التذكيرات.'}
                </span>
              </label>
            </div>
          </fieldset>

          {/* Billing & Warranty */}
          <fieldset disabled={isLockedDelivered} className="p-5 space-y-3 disabled:opacity-75">
            <legend className="text-sm font-bold text-slate-900 mb-1">{t.sectionBilling}</legend>
            {inventory.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Package className="w-3.5 h-3.5 text-slate-600" />
                    {uiLang === 'fr'
                      ? 'Pièces / Gaz utilisés (déduit du Stock)'
                      : 'القطع والغاز المستعملة (تُخصم من المخزون تلقائياً)'}
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoPriceFromStock}
                      onChange={(e) => handleToggleAutoPriceFromStock(e.target.checked)}
                      className="rounded border-slate-300 text-slate-900"
                    />
                    <span>
                      {uiLang === 'fr'
                        ? 'Auto : remplir prix des pièces'
                        : 'تلقائي: أخذ ثمن القطع للزبون'}
                    </span>
                  </label>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <select
                    value={pickStockId}
                    onChange={(e) => setPickStockId(e.target.value)}
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="">
                      {uiLang === 'fr'
                        ? 'Choisir pièce ou gaz du Stock...'
                        : 'اختر قطعة أو غاز من المخزون...'}
                    </option>
                    {inventory.filter((it) => it.quantity > 0).length === 0 ? (
                      <option value="" disabled>
                        {uiLang === 'fr' ? 'Aucune pièce disponible en stock (0)' : 'لا توجد قطع متوفرة حالياً في المخزون (0)'}
                      </option>
                    ) : (
                      inventory
                        .filter((it) => it.quantity > 0)
                        .map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name} ({it.quantity} {it.unit}
                            {it.unitCost > 0 ? ` · ${uiLang === 'fr' ? 'Coût' : 'التكلفة'} ${formatMoney(it.unitCost, it.currency)}` : ''}
                            {it.salePrice > 0 ? ` · ${uiLang === 'fr' ? 'Vente' : 'البيع'} ${formatMoney(it.salePrice, it.currency)}` : ''})
                          </option>
                        ))
                    )}
                  </select>
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    dir="ltr"
                    value={pickStockQty}
                    onChange={(e) => setPickStockQty(Math.max(0.25, Number(e.target.value) || 1))}
                    className="w-20 px-2 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                    aria-label="Stock quantity"
                  />
                  <button
                    type="button"
                    disabled={!pickStockId}
                    onClick={handleAddUsedStock}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {uiLang === 'fr' ? 'Ajouter' : 'إضافة'}
                  </button>
                </div>

                {usedStock.length > 0 && (() => {
                  const totalStockCogs = usedStock.reduce(
                    (sum, line) => sum + Math.max(0, (line.item.unitCost || 0) * line.qty),
                    0,
                  );
                  const hasZeroCost = usedStock.some((line) => !(line.item.unitCost > 0));
                  const estMargin = form.estimatedCost - totalStockCogs;
                  return (
                    <div className="space-y-2 pt-1">
                      <div className="flex flex-wrap gap-1.5">
                        {usedStock.map((line) => {
                          const lineCogs = Number(((line.item.unitCost || 0) * line.qty).toFixed(2));
                          return (
                            <span
                              key={line.item.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded-lg text-slate-800"
                            >
                              <span>
                                {line.item.name} ·{' '}
                                <span dir="ltr" className="font-mono font-bold">
                                  -{line.qty} {line.item.unit}
                                </span>
                                {lineCogs > 0 && (
                                  <span dir="ltr" className="font-mono text-rose-700 ms-1">
                                    ({uiLang === 'fr' ? 'Coût' : 'تكلفة'}: {formatMoney(lineCogs, line.item.currency)})
                                  </span>
                                )}
                                {line.addedCost > 0 ? (
                                  <span dir="ltr" className="font-mono text-emerald-700 ms-1">
                                    (+{formatMoney(line.addedCost, form.currency)}
                                    {!(Number(line.item.salePrice) > 0) && Number(line.item.unitCost) > 0
                                      ? uiLang === 'fr'
                                        ? ' · prix achat'
                                        : ' · شراء'
                                      : ''}
                                    )
                                  </span>
                                ) : autoPriceFromStock && getStockBillingUnitPrice(line.item) === 0 ? (
                                  <span className="text-amber-700 ms-1">
                                    ({uiLang === 'fr' ? 'prix à saisir' : 'أدخل السعر يدوياً'})
                                  </span>
                                ) : null}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveUsedStock(line)}
                                className="text-slate-400 hover:text-red-700"
                                aria-label="Remove stock item"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white border border-slate-200/80 rounded-lg px-3 py-1.5">
                        <span className="text-slate-600">
                          {uiLang === 'fr'
                            ? 'Coût stock lié à la fiche (déduit auto à l’enregistrement) :'
                            : 'تكلفة المخزون المسجّلة كـ مصروف (Coût) للزبون:'}{' '}
                          <span dir="ltr" className="font-mono font-bold text-rose-700 tabular-nums">
                            {formatMoney(totalStockCogs, form.currency)}
                          </span>
                        </span>
                        {form.estimatedCost > 0 && totalStockCogs > 0 && (
                          <span className="text-slate-600">
                            {uiLang === 'fr' ? 'Bénéfice estimé :' : 'الربح التقريبي:'}{' '}
                            <span
                              dir="ltr"
                              className={`font-mono font-bold tabular-nums ${
                                estMargin < 0 ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {formatMoney(estMargin, form.currency)}
                            </span>
                          </span>
                        )}
                      </div>
                      {hasZeroCost && (
                        <div className="text-[10px] text-amber-700">
                          {uiLang === 'fr'
                            ? 'Astuce : renseignez le prix d’achat unitaire dans le Stock pour calculer le bénéfice exact.'
                            : 'ملاحظة: أدخل سعر الشراء في المخزون ليتم حساب التكلفة والربح بدقة.'}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
            {/* Pricing Breakdown: Service + Spare Parts = Total Client */}
            <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/90 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    {uiLang === 'fr' ? 'Coût du service (Main-d’œuvre)' : 'تكلفة الخدمة (اليد العاملة)'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    placeholder="0"
                    value={serviceAmount === 0 ? '' : serviceAmount}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => handleServiceAmountChange(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </label>
                <label className="block">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-medium text-slate-700">
                      {uiLang === 'fr' ? 'Prix des pièces détachées' : 'ثمن قطع الغيار'}
                    </span>
                    {usedStock.length > 0 && (() => {
                      const stockAutoSum = Number(
                        usedStock
                          .reduce(
                            (sum, l) => sum + getStockBillingUnitPrice(l.item) * l.qty,
                            0,
                          )
                          .toFixed(2),
                      );
                      if (stockAutoSum <= 0 || Math.abs(partsAmount - stockAutoSum) < 0.01) {
                        return null;
                      }
                      return (
                        <button
                          type="button"
                          onClick={handleApplyPartsFromStock}
                          className="text-[10px] font-semibold text-blue-700 hover:underline whitespace-nowrap"
                        >
                          {uiLang === 'fr'
                            ? `Auto du Stock (${formatMoney(stockAutoSum, form.currency)})`
                            : `من المخزون (${formatMoney(stockAutoSum, form.currency)})`}
                        </button>
                      );
                    })()}
                  </div>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    placeholder="0"
                    value={partsAmount === 0 ? '' : partsAmount}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => handlePartsAmountChange(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </label>
                <div className="px-3 py-2 rounded-lg bg-slate-900 text-white">
                  <div className="text-[11px] text-slate-300">
                    {uiLang === 'fr' ? 'Total client (Service + Pièces)' : 'إجمالي تكلفة الزبون'}
                  </div>
                  <div dir="ltr" className="font-mono text-base font-bold tabular-nums rtl:text-right">
                    {formatMoney(form.estimatedCost, form.currency)}
                  </div>
                </div>
              </div>
              <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                <span dir="ltr" className="font-mono tabular-nums rtl:text-right">
                  {formatMoney(serviceAmount, form.currency)} + {formatMoney(partsAmount, form.currency)} ={' '}
                  <strong className="text-slate-900">{formatMoney(form.estimatedCost, form.currency)}</strong>
                </span>
                {usedStock.length > 0 && (
                  <span className={autoPriceFromStock ? 'text-blue-700 font-medium' : 'text-slate-500'}>
                    {autoPriceFromStock
                      ? uiLang === 'fr'
                        ? 'Auto : prix de vente (ou prix d’achat si non défini) — modifiable manuellement.'
                        : 'تلقائي: سعر البيع (أو سعر الشراء إن لم يُحدد سعر البيع) — قابل للتعديل يدوياً.'
                      : uiLang === 'fr'
                        ? 'Mode manuel : saisissez le prix des pièces librement.'
                        : 'وضع يدوي: أدخل ثمن قطع الغيار بحرية.'}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.depositPaid}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  placeholder="0"
                  value={form.depositPaid === 0 ? '' : form.depositPaid}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) =>
                    setForm({ ...form, depositPaid: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.currencyLabel}
                </span>
                <select
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })}
                  className="w-full px-2.5 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  {ALLOWED_CURRENCIES.map((cur) => (
                    <option key={cur} value={cur}>
                      {cur === 'DZD' ? 'DA (DZD)' : cur}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.warrantyDays}
                </span>
                <input
                  type="number"
                  min={0}
                  max={FIELD_LIMITS.warrantyDaysMax}
                  dir="ltr"
                  value={form.warrantyDays}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      warrantyDays: Math.max(0, Math.round(Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </label>
            </div>
            {form.warrantyDays > 0 && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showWarrantyTerms}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setShowWarrantyTerms(checked);
                        if (checked) {
                          setForm((prev) => ({
                            ...prev,
                            warrantyTerms: (prev.warrantyTerms ?? '').trim()
                              ? prev.warrantyTerms
                              : t.warrantyScopeNote,
                          }));
                        } else {
                          setForm((prev) => ({ ...prev, warrantyTerms: '' }));
                        }
                      }}
                      className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                    />
                    <span>
                      {uiLang === 'fr'
                        ? 'Afficher la note de garantie'
                        : 'إظهار ملاحظة الضمان'}
                    </span>
                  </label>
                  {showWarrantyTerms && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, warrantyTerms: t.warrantyScopeNote }))
                      }
                      className="text-[11px] font-medium text-blue-700 hover:text-blue-900 hover:underline"
                    >
                      {uiLang === 'fr' ? 'Texte par défaut' : 'النص الافتراضي'}
                    </button>
                  )}
                </div>
                {showWarrantyTerms && (
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.warrantyNoteMax}
                    value={form.warrantyTerms ?? ''}
                    onChange={(e) => setForm({ ...form, warrantyTerms: e.target.value })}
                    placeholder={t.warrantyTermsPlaceholder}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 resize-none"
                  />
                )}
              </div>
            )}
            <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
              <span>{t.balanceDue}</span>
              <span dir="ltr" className="font-mono font-bold text-slate-950 tabular-nums">
                {formatMoney(balance, form.currency)}
              </span>
            </div>
            <p className="text-[10px] text-slate-400">
              {uiLang === 'fr'
                ? 'Le montant payé (acompte) et le reste sont automatiquement intégrés dans Finances & Caisse.'
                : 'يُحتسب المبلغ المدفوع والباقي تلقائياً في قسم الحسابات والصندوق (Caisse).'}
            </p>
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">{t.notesLabel}</span>
              <input
                type="text"
                maxLength={FIELD_LIMITS.notesMax}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </label>
          </fieldset>

          {/* Sticker Style */}
          <fieldset disabled={isLockedDelivered} className="p-5 space-y-3 disabled:opacity-75">
            <legend className="text-sm font-bold text-slate-900 mb-1">{t.sectionSticker}</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.stickerSizeLabel}
                </span>
                <select
                  value={form.stickerSize}
                  onChange={(e) => setForm({ ...form, stickerSize: e.target.value as StickerSize })}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {ALLOWED_STICKER_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {STICKER_SIZE_META[s].dims} —{' '}
                      {uiLang === 'ar' ? STICKER_SIZE_META[s].labelAr : STICKER_SIZE_META[s].labelFr}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.stickerThemeLabel}
                </span>
                <select
                  value={form.stickerTheme}
                  onChange={(e) =>
                    setForm({ ...form, stickerTheme: e.target.value as StickerTheme })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {ALLOWED_STICKER_THEMES.map((th) => (
                    <option key={th} value={th}>
                      {th === 'classic'
                        ? t.themeClassic
                        : th === 'thermal'
                          ? t.themeThermal
                          : t.themeIndustrial}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.stickerLangLabel}
                </span>
                <select
                  value={form.stickerLang}
                  onChange={(e) => setForm({ ...form, stickerLang: e.target.value as StickerLang })}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {ALLOWED_STICKER_LANGS.map((l) => (
                    <option key={l} value={l}>
                      {l === 'bilingual' ? t.langBilingual : l === 'ar' ? t.langAr : t.langFr}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>
        </form>

        {/* Live Sticky Bon de Reçu Preview (Printable Zone) */}
        <div className="xl:col-span-5 xl:sticky xl:top-20 z-10 print-surface">
          <div className="no-print mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">{t.livePreviewLabel}</span>
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
              {([
                { key: '80x50', label: '80×50' },
                { key: '100x70', label: '100×70' },
                { key: '100x150', label: 'A6' },
                { key: 'a5', label: 'A5' },
              ] as const).map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => setForm({ ...form, stickerSize: preset.key })}
                  className={`px-2 py-0.5 rounded-md font-mono text-[10.5px] transition-colors whitespace-nowrap ${
                    form.stickerSize === preset.key
                      ? 'bg-white text-slate-950 font-semibold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <div className="sticker-mat print-surface border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center gap-3">
            <DeviceSticker ticket={form} business={business} trackToken={trackToken} />
            <div className="no-print text-[11px] font-mono text-slate-500 flex flex-wrap items-center justify-center gap-2">
              <span dir="ltr">{STICKER_SIZE_META[form.stickerSize].dims}</span>
              <span aria-hidden="true">·</span>
              <span>
                {uiLang === 'ar'
                  ? STICKER_SIZE_META[form.stickerSize].labelAr
                  : STICKER_SIZE_META[form.stickerSize].labelFr}
              </span>
              {trackToken && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans font-semibold text-emerald-700">
                    {uiLang === 'ar' ? 'QR التتبع مفعّل' : 'QR suivi actif'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Floating Sticky Action Bar — follows scrolling smoothly on desktop & mobile */}
      {!isLockedDelivered && (
        <div className="no-print sticky bottom-[4.5rem] md:bottom-4 z-30 space-y-2">
          {error && (
            <div className="px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl shadow-md">
              {error}
            </div>
          )}
          <div className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 text-xs">
              <span dir="ltr" className="font-mono font-bold text-slate-900 truncate">
                {form.ticketNumber}
              </span>
              <span aria-hidden="true" className="text-slate-300 hidden sm:inline">·</span>
              <span dir="ltr" className="hidden sm:inline font-mono text-slate-600 tabular-nums">
                {t.balanceDue}: <strong className="text-slate-950">{formatMoney(balance, form.currency)}</strong>
              </span>
              {usedStock.length > 0 && (
                <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                  <Package className="w-3 h-3" />
                  {usedStock.length} {uiLang === 'fr' ? 'stock' : 'مخزون'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 ms-auto">
              <button
                type="button"
                onClick={() => window.print()}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                {t.printNow}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitForm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-slate-100 border border-slate-200 rounded-xl hover:bg-slate-200/80 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.saveAndPrint}</span>
                <span className="sm:hidden">{uiLang === 'fr' ? 'Sauv. + Imp.' : 'حفظ + طباعة'}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitForm(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 shadow-xs disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? t.saving : t.save}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
