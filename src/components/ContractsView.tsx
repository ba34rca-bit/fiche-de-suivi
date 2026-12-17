import { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  ClipboardPlus,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALLOWED_CONTRACT_FREQUENCIES,
  ALLOWED_CONTRACT_STATUSES,
  ALLOWED_CURRENCIES,
  REGEX_PATTERNS,
  addMonthsToIsoDate,
  buildMapsHref,
  buildWhatsAppUrl,
  formatMoney,
  generateFallbackTicketNumber,
  sanitizeContractPayload,
} from '../lib/validation';
import { buildContractWhatsAppMessage } from '../lib/whatsappTemplates';
import { MapLocationPicker } from './MapLocationPicker';
import type {
  BusinessProfileData,
  ContractFrequency,
  ContractStatus,
  CurrencyCode,
  MaintenanceContractData,
  MaintenanceContractRecord,
  UiLang,
} from '../types';

interface ContractsViewProps {
  contracts: MaintenanceContractRecord[];
  business: BusinessProfileData;
  ownerId: string;
  currency: CurrencyCode;
  uiLang: UiLang;
  existingClients?: { name: string; phone: string; address: string; mapUrl?: string }[];
  onSaveContract: (data: MaintenanceContractData, existingId?: string) => Promise<void>;
  onDeleteContract: (contract: MaintenanceContractRecord) => Promise<void>;
  onLogVisit: (contract: MaintenanceContractRecord) => Promise<void>;
  onRenewContract: (contract: MaintenanceContractRecord) => Promise<void>;
  onCreateTicketFromContract: (contract: MaintenanceContractRecord) => void;
  onScheduleVisit?: (contract: MaintenanceContractRecord) => void;
}

const FREQ_LABEL: Record<ContractFrequency, { fr: string; ar: string; months: number }> = {
  monthly: { fr: 'Mensuel', ar: 'شهري', months: 1 },
  quarterly: { fr: 'Trimestriel', ar: 'كل 3 أشهر', months: 3 },
  semiannual: { fr: 'Semestriel', ar: 'كل 6 أشهر', months: 6 },
  annual: { fr: 'Annuel', ar: 'سنوي', months: 12 },
};

const STATUS_LABEL: Record<ContractStatus, { fr: string; ar: string; cls: string }> = {
  active: { fr: 'Actif', ar: 'نشط', cls: 'text-emerald-700' },
  paused: { fr: 'En pause', ar: 'متوقف مؤقتاً', cls: 'text-amber-700' },
  expired: { fr: 'Expiré', ar: 'منتهي', cls: 'text-red-700' },
};

function createEmptyContract(ownerId: string, currency: CurrencyCode): MaintenanceContractData {
  const today = new Date().toISOString().slice(0, 10);
  return {
    ownerId,
    contractNumber: generateFallbackTicketNumber('CTR'),
    status: 'active',
    clientName: '',
    clientPhone: '',
    clientAddress: '',
    mapUrl: '',
    siteName: '',
    equipmentSummary: '',
    frequency: 'quarterly',
    startDate: today,
    endDate: addMonthsToIsoDate(today, 12),
    nextVisitDate: addMonthsToIsoDate(today, 3),
    annualPrice: 0,
    currency,
    visitsDone: 0,
    notes: '',
  };
}

export function ContractsView({
  contracts,
  business,
  ownerId,
  currency,
  uiLang,
  existingClients = [],
  onSaveContract,
  onDeleteContract,
  onLogVisit,
  onRenewContract,
  onCreateTicketFromContract,
  onScheduleVisit,
}: ContractsViewProps) {
  const isFr = uiLang === 'fr';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ContractStatus | 'all'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<MaintenanceContractData | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'contractNumber' | 'clientName' | 'startDate' | 'endDate', string>>
  >({});

  const todayIso = new Date().toISOString().slice(0, 10);
  const soonIso = addMonthsToIsoDate(todayIso, 1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contracts.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.contractNumber.toLowerCase().includes(q) ||
        c.clientName.toLowerCase().includes(q) ||
        c.siteName.toLowerCase().includes(q) ||
        c.equipmentSummary.toLowerCase().includes(q)
      );
    });
  }, [contracts, search, statusFilter]);

  const kpis = useMemo(() => {
    const active = contracts.filter((c) => c.status === 'active');
    const annualRecurring = active.reduce((s, c) => s + c.annualPrice, 0);
    const visitsDue = active.filter((c) => c.nextVisitDate && c.nextVisitDate <= soonIso).length;
    const totalVisits = contracts.reduce((s, c) => s + c.visitsDone, 0);
    return { activeCount: active.length, annualRecurring, visitsDue, totalVisits };
  }, [contracts, soonIso]);

  const clearFieldError = (key: 'contractNumber' | 'clientName' | 'startDate' | 'endDate') => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setFormError('');
    setFieldErrors({});
    const nextErrors: Partial<
      Record<'contractNumber' | 'clientName' | 'startDate' | 'endDate', string>
    > = {};
    if (draft.contractNumber.trim().length < 3) {
      nextErrors.contractNumber = isFr
        ? 'N° contrat requis (3 caractères min.)'
        : 'رقم العقد إلزامي (3 أحرف على الأقل)';
    }
    if (!draft.clientName.trim()) {
      nextErrors.clientName = isFr
        ? 'Veuillez saisir le nom du client / société.'
        : 'يرجى إدخال اسم الزبون / الشركة.';
    }
    if (!REGEX_PATTERNS.date.test(draft.startDate)) {
      nextErrors.startDate = isFr ? 'Date de début requise.' : 'تاريخ البداية إلزامي.';
    }
    if (!REGEX_PATTERNS.date.test(draft.endDate)) {
      nextErrors.endDate = isFr ? 'Date de fin requise.' : 'تاريخ النهاية إلزامي.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(Object.values(nextErrors)[0] || '');
      const firstKey = Object.keys(nextErrors)[0];
      setTimeout(() => {
        const el = firstKey ? document.getElementById(`contract-field-${firstKey}`) : null;
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        }
      }, 40);
      return;
    }
    setSaving(true);
    try {
      await onSaveContract(sanitizeContractPayload({ ...draft, ownerId }), editingId ?? undefined);
      setDraft(null);
      setEditingId(null);
    } catch {
      setFormError(
        isFr
          ? 'Impossible d’enregistrer le contrat. Vérifiez votre connexion et réessayez.'
          : 'تعذر حفظ العقد. تأكد من الاتصال بالإنترنت وأعد المحاولة.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-950">
            {isFr ? 'Contrats d’entretien' : 'عقود الصيانة الدورية'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isFr
              ? 'Suivez vos contrats annuels (sociétés, hôtels, pharmacies) et planifiez les visites préventives.'
              : 'إدارة العقود السنوية (شركات، فنادق، مطاعم، صيدليات) مع تتبّع الزيارات الوقائية.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError('');
            setFieldErrors({});
            setEditingId(null);
            setDraft(createEmptyContract(ownerId, currency));
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {isFr ? 'Nouveau contrat' : 'عقد صيانة جديد'}
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Contrats actifs' : 'عقود نشطة'}</div>
          <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-1">
            {kpis.activeCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'CA annuel récurrent' : 'الإيراد السنوي الثابت'}</div>
          <div dir="ltr" className="font-mono text-xl font-bold text-emerald-700 tabular-nums mt-1 rtl:text-right">
            {formatMoney(kpis.annualRecurring, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Visites sous 30j' : 'زيارات خلال 30 يوم'}</div>
          <div className="font-mono text-2xl font-bold text-amber-600 tabular-nums mt-1">
            {kpis.visitsDue}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Visites réalisées' : 'الزيارات المنجزة'}</div>
          <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-1">
            {kpis.totalVisits}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isFr ? 'Rechercher client, site, réf...' : 'بحث عن زبون، موقع، رقم العقد...'}
            className="w-full ps-9 pe-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ContractStatus | 'all')}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
        >
          <option value="all">{isFr ? 'Tous statuts' : 'كل الحالات'}</option>
          {ALLOWED_CONTRACT_STATUSES.map((st) => (
            <option key={st} value={st}>
              {isFr ? STATUS_LABEL[st].fr : STATUS_LABEL[st].ar}
            </option>
          ))}
        </select>
      </div>

      {/* Cards */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-500">
            {isFr ? 'Aucun contrat enregistré.' : 'لا توجد عقود صيانة مسجّلة حالياً.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setFieldErrors({});
              setEditingId(null);
              setDraft(createEmptyContract(ownerId, currency));
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl"
          >
            <Plus className="w-3.5 h-3.5" />
            {isFr ? 'Créer un premier contrat' : 'إضافة أول عقد'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((c) => {
            const mapsHref = buildMapsHref(c.mapUrl, c.clientAddress);
            const waUrl = buildWhatsAppUrl(
              c.clientPhone,
              buildContractWhatsAppMessage(c, business, uiLang),
            );
            const overdue = Boolean(c.nextVisitDate && c.nextVisitDate < todayIso && c.status === 'active');

            return (
              <article
                key={c.id}
                className="bg-white border border-slate-200/80 rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span dir="ltr" className="font-mono font-bold text-slate-900">
                          {c.contractNumber}
                        </span>
                        <span className={`font-semibold ${STATUS_LABEL[c.status].cls}`}>
                          {isFr ? STATUS_LABEL[c.status].fr : STATUS_LABEL[c.status].ar}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-950 truncate mt-0.5">
                        {c.clientName}
                      </h3>
                      {c.siteName && (
                        <div className="text-xs text-slate-500 truncate">{c.siteName}</div>
                      )}
                    </div>
                    <div className="text-end shrink-0">
                      <div dir="ltr" className="font-mono text-sm font-bold text-slate-950 tabular-nums">
                        {formatMoney(c.annualPrice, c.currency)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {isFr ? FREQ_LABEL[c.frequency].fr : FREQ_LABEL[c.frequency].ar}
                      </div>
                    </div>
                  </div>

                  {c.equipmentSummary && (
                    <p className="text-xs text-slate-600 line-clamp-2">{c.equipmentSummary}</p>
                  )}

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-[11px]">
                    <div>
                      <span className="text-slate-400 block">{isFr ? 'Prochaine visite' : 'الزيارة القادمة'}</span>
                      <span
                        dir="ltr"
                        className={`font-mono font-semibold ${overdue ? 'text-red-700' : 'text-slate-900'}`}
                      >
                        {c.nextVisitDate || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">{isFr ? 'Échéance' : 'نهاية العقد'}</span>
                      <span dir="ltr" className="font-mono font-medium text-slate-700">
                        {c.endDate}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">{isFr ? 'Visites faites' : 'زيارات منجزة'}</span>
                      <span className="font-mono font-bold text-slate-900">{c.visitsDone}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onLogVisit(c)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isFr ? 'Visite faite' : 'تسجيل زيارة'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onCreateTicketFromContract(c)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                    >
                      <ClipboardPlus className="w-3.5 h-3.5" />
                      {isFr ? 'Fiche' : 'تذكرة'}
                    </button>
                    {onScheduleVisit && (
                      <button
                        type="button"
                        onClick={() => onScheduleVisit(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        {isFr ? 'RDV' : 'موعد'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRenewContract(c)}
                      title={isFr ? 'Renouveler +1 an' : 'تجديد +سنة'}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                    >
                      <RefreshCw className="w-3 h-3" />
                      +1 {isFr ? 'an' : 'سنة'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    {mapsHref && (
                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg"
                        title="GPS / Maps"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg"
                      title="WhatsApp"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setFormError('');
                        setFieldErrors({});
                        const { id, createdAt: _c, updatedAt: _u, ...rest } = c;
                        setEditingId(id);
                        setDraft(rest);
                      }}
                      className="p-1.5 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg"
                    >
                      <SquarePen className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteContract(c)}
                      className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 overflow-y-auto">
          <form
            onSubmit={handleSave}
            noValidate
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[94vh] flex flex-col overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-950">
                  {editingId
                    ? isFr ? 'Modifier le contrat' : 'تعديل العقد'
                    : isFr ? 'Nouveau contrat d’entretien' : 'عقد صيانة جديد'}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isFr
                    ? 'Planifiez vos visites périodiques : chaque visite validée calcule automatiquement la suivante.'
                    : 'نظّم زيارات الصيانة الدورية: عند تسجيل كل زيارة يُحسب تاريخ الزيارة القادمة تلقائياً.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
              {formError && (
                <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span
                    className={`block font-medium mb-1 ${
                      fieldErrors.contractNumber ? 'text-red-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr ? 'N° Contrat *' : 'رقم العقد *'}
                  </span>
                  <input
                    id="contract-field-contractNumber"
                    type="text"
                    dir="ltr"
                    required
                    value={draft.contractNumber}
                    onChange={(e) => {
                      clearFieldError('contractNumber');
                      setDraft({ ...draft, contractNumber: e.target.value.toUpperCase() });
                    }}
                    className={`w-full px-2.5 py-2 font-mono border rounded-lg focus:outline-none ${
                      fieldErrors.contractNumber
                        ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {fieldErrors.contractNumber && (
                    <span className="block text-[11px] font-medium text-red-600 mt-1">
                      {fieldErrors.contractNumber}
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Statut' : 'الحالة'}</span>
                  <select
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value as ContractStatus })}
                    className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
                  >
                    {ALLOWED_CONTRACT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {isFr ? STATUS_LABEL[st].fr : STATUS_LABEL[st].ar}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block col-span-2 sm:col-span-1">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Fréquence' : 'الدورية'}</span>
                  <select
                    value={draft.frequency}
                    onChange={(e) => setDraft({ ...draft, frequency: e.target.value as ContractFrequency })}
                    className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
                  >
                    {ALLOWED_CONTRACT_FREQUENCIES.map((f) => (
                      <option key={f} value={f}>
                        {isFr ? FREQ_LABEL[f].fr : FREQ_LABEL[f].ar}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {!editingId && existingClients.length > 0 && (
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Client existant (optionnel)' : 'اختيار زبون مسجّل (اختياري)'}
                  </span>
                  <select
                    value=""
                    onChange={(e) => {
                      const found = existingClients.find((c) => c.name === e.target.value);
                      if (!found) return;
                      clearFieldError('clientName');
                      setDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              clientName: found.name,
                              clientPhone: found.phone || prev.clientPhone,
                              clientAddress: found.address || prev.clientAddress,
                              mapUrl: found.mapUrl || prev.mapUrl,
                            }
                          : prev,
                      );
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="">
                      {isFr ? 'Sélectionner un client...' : 'اختر زبوناً...'}
                    </option>
                    {existingClients.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span
                    className={`block font-medium mb-1 ${
                      fieldErrors.clientName ? 'text-red-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr ? 'Client / Société *' : 'الزبون / الشركة *'}
                  </span>
                  <input
                    id="contract-field-clientName"
                    type="text"
                    required
                    value={draft.clientName}
                    onChange={(e) => {
                      clearFieldError('clientName');
                      setDraft({ ...draft, clientName: e.target.value });
                    }}
                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none ${
                      fieldErrors.clientName
                        ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {fieldErrors.clientName && (
                    <span className="block text-[11px] font-medium text-red-600 mt-1">
                      {fieldErrors.clientName}
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Téléphone' : 'الهاتف'}</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.clientPhone}
                    onChange={(e) => setDraft({ ...draft, clientPhone: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Site / Agence' : 'الموقع / الفرع'}</span>
                  <input
                    type="text"
                    value={draft.siteName}
                    onChange={(e) => setDraft({ ...draft, siteName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Adresse' : 'العنوان'}</span>
                  <input
                    type="text"
                    value={draft.clientAddress}
                    onChange={(e) => setDraft({ ...draft, clientAddress: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <MapLocationPicker
                mapUrl={draft.mapUrl}
                address={draft.clientAddress}
                onChangeMapUrl={(next) => setDraft({ ...draft, mapUrl: next })}
                uiLang={uiLang}
                label={
                  isFr
                    ? 'Lien Google Maps (optionnel — lien ou coordonnées)'
                    : 'رابط الموقع على خرائط Google أو GPS (اختياري)'
                }
              />

              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Parc d’équipements couverts' : 'الأجهزة المشمولة بالعقد'}</span>
                <textarea
                  rows={2}
                  value={draft.equipmentSummary}
                  onChange={(e) => setDraft({ ...draft, equipmentSummary: e.target.value })}
                  placeholder={isFr ? 'Ex: 6 splits Mitsubishi + 1 chambre froide positive' : 'مثال: 6 مكيفات + غرفة تبريد...'}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span
                    className={`block font-medium mb-1 ${
                      fieldErrors.startDate ? 'text-red-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr ? 'Début *' : 'تاريخ البداية *'}
                  </span>
                  <input
                    id="contract-field-startDate"
                    type="date"
                    dir="ltr"
                    required
                    value={draft.startDate}
                    onChange={(e) => {
                      clearFieldError('startDate');
                      setDraft({ ...draft, startDate: e.target.value });
                    }}
                    className={`w-full px-2 py-2 font-mono border rounded-lg focus:outline-none ${
                      fieldErrors.startDate
                        ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {fieldErrors.startDate && (
                    <span className="block text-[11px] font-medium text-red-600 mt-1">
                      {fieldErrors.startDate}
                    </span>
                  )}
                </label>
                <label className="block">
                  <span
                    className={`block font-medium mb-1 ${
                      fieldErrors.endDate ? 'text-red-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr ? 'Fin *' : 'تاريخ النهاية *'}
                  </span>
                  <input
                    id="contract-field-endDate"
                    type="date"
                    dir="ltr"
                    required
                    value={draft.endDate}
                    onChange={(e) => {
                      clearFieldError('endDate');
                      setDraft({ ...draft, endDate: e.target.value });
                    }}
                    className={`w-full px-2 py-2 font-mono border rounded-lg focus:outline-none ${
                      fieldErrors.endDate
                        ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {fieldErrors.endDate && (
                    <span className="block text-[11px] font-medium text-red-600 mt-1">
                      {fieldErrors.endDate}
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Prochaine visite' : 'الزيارة القادمة'}</span>
                  <input
                    type="date"
                    dir="ltr"
                    value={draft.nextVisitDate}
                    onChange={(e) => setDraft({ ...draft, nextVisitDate: e.target.value })}
                    className="w-full px-2 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                  <span className="block text-[10px] text-slate-400 mt-0.5">
                    {isFr ? 'Avance auto selon fréquence.' : 'يتجدد تلقائياً حسب الدورية.'}
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Prix annuel' : 'السعر السنوي'}</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    placeholder="0"
                    value={draft.annualPrice === 0 ? '' : draft.annualPrice}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setDraft({ ...draft, annualPrice: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Devise' : 'العملة'}</span>
                  <select
                    value={draft.currency}
                    onChange={(e) => setDraft({ ...draft, currency: e.target.value as CurrencyCode })}
                    className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg font-mono"
                  >
                    {ALLOWED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c === 'DZD' ? 'DA (DZD)' : c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Visites faites' : 'زيارات منجزة'}</span>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={draft.visitsDone}
                    onChange={(e) => setDraft({ ...draft, visitsDone: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Notes / Clauses' : 'ملاحظات / بنود'}</span>
                <textarea
                  rows={2}
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? (isFr ? 'Enregistrement...' : 'جارٍ الحفظ...') : isFr ? 'Enregistrer' : 'حفظ'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
