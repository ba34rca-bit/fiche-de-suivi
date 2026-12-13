import { type FormEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import { STATUS_META, UI_COPY, getStatusLabel } from '../lib/i18n';
import {
  CATEGORY_OPTIONS,
  COMMON_ACCESSORIES,
  DEVICE_TYPE_SUGGESTIONS,
  REFRIGERANT_OPTIONS,
  STICKER_SIZE_META,
} from '../lib/presets';
import {
  ALLOWED_CURRENCIES,
  ALLOWED_STICKER_LANGS,
  ALLOWED_STICKER_SIZES,
  ALLOWED_STICKER_THEMES,
  FIELD_LIMITS,
  formatMoney,
} from '../lib/validation';
import type {
  BusinessProfileData,
  CurrencyCode,
  EquipmentCategory,
  ServiceTicketData,
  ServiceTicketRecord,
  StickerLang,
  StickerSize,
  StickerTheme,
  TicketPriority,
  TicketStatus,
  UiLang,
} from '../types';
import { loadPrinterPrefs } from '../lib/printerPrefs';
import { DeviceSticker } from './DeviceSticker';
import { SecondaryRefSticker } from './SecondaryRefSticker';

interface TicketEditorViewProps {
  initialDraft: ServiceTicketData;
  editingRecord: ServiceTicketRecord | null;
  business: BusinessProfileData;
  uiLang: UiLang;
  saving: boolean;
  onBack: () => void;
  onSave: (data: ServiceTicketData, printAfter: boolean) => Promise<void>;
  onCreateWarrantyTicket: (source: ServiceTicketRecord) => void;
}

export function TicketEditorView({
  initialDraft,
  editingRecord,
  business,
  uiLang,
  saving,
  onBack,
  onSave,
  onCreateWarrantyTicket,
}: TicketEditorViewProps) {
  const t = UI_COPY[uiLang];
  const isRtl = uiLang === 'ar';
  const [form, setForm] = useState<ServiceTicketData>(initialDraft);
  const [accessoryInput, setAccessoryInput] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setForm(initialDraft);
    setAccessoryInput('');
    setError('');
  }, [initialDraft]);

  const isLockedDelivered = editingRecord?.status === 'delivered';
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

  const submitForm = async (printAfter: boolean) => {
    setError('');
    if (isLockedDelivered) {
      if (printAfter) window.print();
      return;
    }
    if (
      !form.clientName.trim() ||
      !form.clientPhone.trim() ||
      !form.deviceType.trim() ||
      !form.reportedIssue.trim()
    ) {
      setError(t.validationError);
      return;
    }
    await onSave(form, printAfter);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitForm(false);
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                {t.saveAndPrint}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitForm(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap"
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
          className="no-print xl:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200"
        >
          {error && (
            <div className="p-4">
              <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            </div>
          )}

          {/* Client Section */}
          <fieldset disabled={isLockedDelivered} className="p-5 space-y-3 disabled:opacity-75">
            <legend className="text-sm font-bold text-slate-900 mb-1">{t.sectionClient}</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">{t.clientName}</span>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.clientNameMax}
                  value={form.clientName}
                  onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.clientPhone}
                </span>
                <input
                  type="text"
                  required
                  dir="ltr"
                  maxLength={FIELD_LIMITS.clientPhoneMax}
                  value={form.clientPhone}
                  onChange={(e) => setForm({ ...form, clientPhone: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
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
          </fieldset>

          {/* Reference & Device Section */}
          <fieldset disabled={isLockedDelivered} className="p-5 space-y-3 disabled:opacity-75">
            <legend className="text-sm font-bold text-slate-900 mb-1">{t.sectionDevice}</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.ticketNumberLabel}
                </span>
                <input
                  type="text"
                  dir="ltr"
                  disabled={Boolean(editingRecord)}
                  maxLength={FIELD_LIMITS.ticketNumberMax}
                  value={form.ticketNumber}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      ticketNumber: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''),
                    })
                  }
                  placeholder="CLIM-2026-0001"
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 disabled:bg-slate-50"
                />
                {!editingRecord && business.numberingMode !== 'manual' && (
                  <span className="block text-[11px] text-slate-500 mt-1">
                    {t.ticketNumberAutoHint}
                  </span>
                )}
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.categoryLabel}
                </span>
                <select
                  value={form.equipmentCategory}
                  onChange={(e) =>
                    setForm({ ...form, equipmentCategory: e.target.value as EquipmentCategory })
                  }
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
                <span className="block text-xs font-medium text-slate-700 mb-1">{t.deviceType}</span>
                <input
                  type="text"
                  required
                  list="device-type-suggestions"
                  maxLength={FIELD_LIMITS.deviceTypeMax}
                  value={form.deviceType}
                  onChange={(e) => setForm({ ...form, deviceType: e.target.value })}
                  placeholder="Climatiseur Split / Chambre froide..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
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
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <datalist id="refrigerant-gas-list">
                  {REFRIGERANT_OPTIONS.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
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
                      className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                        active
                          ? 'bg-blue-700 text-white border-blue-700 font-medium'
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
              <span className="block text-xs font-medium text-slate-700 mb-1">
                {t.reportedIssue}
              </span>
              <textarea
                required
                rows={2}
                maxLength={FIELD_LIMITS.reportedIssueMax}
                value={form.reportedIssue}
                onChange={(e) => setForm({ ...form, reportedIssue: e.target.value })}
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
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.receivedDate}
                </span>
                <input
                  type="date"
                  required
                  dir="ltr"
                  value={form.receivedDate}
                  onChange={(e) => setForm({ ...form, receivedDate: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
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
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.technicianName}
                </span>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.technicianNameMax}
                  value={form.technicianName}
                  onChange={(e) => setForm({ ...form, technicianName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.nextMaintLabel}
                </span>
                <input
                  type="date"
                  dir="ltr"
                  value={form.nextMaintenanceDate}
                  onChange={(e) => setForm({ ...form, nextMaintenanceDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </label>
            </div>
          </fieldset>

          {/* Billing & Warranty */}
          <fieldset disabled={isLockedDelivered} className="p-5 space-y-3 disabled:opacity-75">
            <legend className="text-sm font-bold text-slate-900 mb-1">{t.sectionBilling}</legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.estimatedCost}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  value={form.estimatedCost}
                  onChange={(e) =>
                    setForm({ ...form, estimatedCost: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  {t.depositPaid}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  value={form.depositPaid}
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
                      {cur}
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
            <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              <span>{t.balanceDue}</span>
              <span dir="ltr" className="font-mono font-bold text-slate-900 tabular-nums">
                {formatMoney(balance, form.currency)}
              </span>
            </div>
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

        {/* Live Sticky Sticker Preview (Printable Zone) */}
        <div className="xl:col-span-5 xl:sticky xl:top-20 print-surface space-y-4">
          <div>
            <div className="no-print mb-2 flex items-center justify-between text-xs text-slate-600">
              <span className="font-semibold">{t.livePreviewLabel}</span>
              <span dir="ltr" className="font-mono">
                {STICKER_SIZE_META[form.stickerSize].dims}
              </span>
            </div>
            <div className="sticker-mat print-surface border border-slate-200 rounded-xl p-6 flex items-center justify-center">
              <DeviceSticker ticket={form} business={business} />
            </div>
          </div>

          <div>
            <div className="no-print mb-2 flex items-center justify-between text-xs text-blue-700">
              <span className="font-semibold">
                {uiLang === 'fr'
                  ? 'Étiquette de référence secondaire (sur l’appareil)'
                  : 'الملصق الثانوي المرجعي (على الجهاز)'}
              </span>
              <span dir="ltr" className="font-mono">
                {loadPrinterPrefs().defaultRefSize.replace('x', ' × ')} mm
              </span>
            </div>
            <div className="sticker-mat print-surface border border-slate-200 rounded-xl p-5 flex items-center justify-center">
              <SecondaryRefSticker
                ticket={form}
                business={business}
                refSize={loadPrinterPrefs().defaultRefSize}
                unitTag={loadPrinterPrefs().defaultUnitTag}
                showCutLine={loadPrinterPrefs().showCutLine}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
