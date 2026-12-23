import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPlus,
  Copy,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Send,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { getFriendlyWriteErrorMessage } from '../lib/firebase';
import { loadPrinterPrefs, saveTechnicianPhone } from '../lib/printerPrefs';
import {
  ALLOWED_APPOINTMENT_STATUSES,
  REGEX_PATTERNS,
  buildMapsHref,
  buildTelHref,
  buildWhatsAppUrl,
  sanitizeAppointmentPayload,
} from '../lib/validation';
import {
  buildAppointmentTechnicianWhatsAppMessage,
  buildAppointmentWhatsAppMessage,
} from '../lib/whatsappTemplates';
import { MapLocationPicker } from './MapLocationPicker';
import type {
  AppointmentData,
  AppointmentRecord,
  AppointmentStatus,
  BusinessProfileData,
  UiLang,
} from '../types';

interface AgendaViewProps {
  appointments: AppointmentRecord[];
  business: BusinessProfileData;
  ownerId: string;
  uiLang: UiLang;
  existingClients?: { name: string; phone: string; address: string; mapUrl?: string }[];
  prefillDraft?: Partial<AppointmentData> | null;
  onConsumePrefill?: () => void;
  onSaveAppointment: (data: AppointmentData, existingId?: string) => Promise<void>;
  onDeleteAppointment: (appt: AppointmentRecord) => Promise<void>;
  onSetStatus: (appt: AppointmentRecord, status: AppointmentStatus) => Promise<void>;
  onCreateTicketFromAppointment: (appt: AppointmentRecord) => void;
}

const STATUS_META: Record<AppointmentStatus, { fr: string; ar: string; cls: string }> = {
  scheduled: { fr: 'Planifié', ar: 'مُجدول', cls: 'text-slate-700' },
  confirmed: { fr: 'Confirmé', ar: 'مؤكد', cls: 'text-blue-700' },
  done: { fr: 'Terminé', ar: 'منجز', cls: 'text-emerald-700' },
  cancelled: { fr: 'Annulé', ar: 'ملغى', cls: 'text-red-700' },
};

type AgendaScope = 'upcoming' | 'today' | 'done' | 'all';

function createEmptyAppointment(ownerId: string): AppointmentData {
  const now = new Date();
  const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return {
    ownerId,
    date: localToday,
    time: '10:00',
    status: 'scheduled',
    clientName: '',
    clientPhone: '',
    address: '',
    mapUrl: '',
    purpose: '',
    technician: '',
    ticketNumber: '',
    notes: '',
  };
}

export function AgendaView({
  appointments,
  business,
  ownerId,
  uiLang,
  existingClients = [],
  prefillDraft,
  onConsumePrefill,
  onSaveAppointment,
  onDeleteAppointment,
  onSetStatus,
  onCreateTicketFromAppointment,
}: AgendaViewProps) {
  const isFr = uiLang === 'fr';
  const [scope, setScope] = useState<AgendaScope>('upcoming');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AppointmentData | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'date' | 'clientName' | 'purpose', string>>
  >({});

  // Technician WhatsApp dispatch modal state
  const [techShareAppt, setTechShareAppt] = useState<AppointmentRecord | null>(null);
  const [techShareName, setTechShareName] = useState('');
  const [techSharePhone, setTechSharePhone] = useState('');
  const [techShareMessage, setTechShareMessage] = useState('');
  const [techCopied, setTechCopied] = useState(false);

  const openTechDispatchModal = (appt: AppointmentRecord) => {
    const prefs = loadPrinterPrefs();
    const initialTech = (appt.technician || '').trim();
    const rememberedPhone = initialTech ? (prefs.technicianPhones?.[initialTech] ?? '') : '';
    const mapsHref = buildMapsHref(appt.mapUrl, appt.address);
    setTechShareAppt(appt);
    setTechShareName(initialTech);
    setTechSharePhone(rememberedPhone);
    setTechShareMessage(
      buildAppointmentTechnicianWhatsAppMessage(appt, business, uiLang, mapsHref, initialTech),
    );
    setTechCopied(false);
  };

  const handleTechNameChangeInModal = (nextName: string) => {
    setTechShareName(nextName);
    if (!techShareAppt) return;
    const prefs = loadPrinterPrefs();
    const savedPhone = prefs.technicianPhones?.[nextName.trim()];
    if (savedPhone) setTechSharePhone(savedPhone);
    const mapsHref = buildMapsHref(techShareAppt.mapUrl, techShareAppt.address);
    setTechShareMessage(
      buildAppointmentTechnicianWhatsAppMessage(
        techShareAppt,
        business,
        uiLang,
        mapsHref,
        nextName,
      ),
    );
  };

  const handleCopyTechMessage = async () => {
    try {
      await navigator.clipboard.writeText(techShareMessage);
      setTechCopied(true);
      setTimeout(() => setTechCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  useEffect(() => {
    if (!prefillDraft) return;
    setFormError('');
    setFieldErrors({});
    setEditingId(null);
    setDraft({
      ...createEmptyAppointment(ownerId),
      ...prefillDraft,
      ownerId,
    });
    onConsumePrefill?.();
  }, [prefillDraft, ownerId, onConsumePrefill]);

  const todayIso = new Date().toISOString().slice(0, 10);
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

  const filtered = useMemo(() => {
    const list = appointments.filter((a) => {
      if (scope === 'today') return a.date === todayIso;
      if (scope === 'done') return a.status === 'done' || a.status === 'cancelled';
      if (scope === 'upcoming') {
        return a.status !== 'done' && a.status !== 'cancelled';
      }
      return true;
    });
    return [...list].sort((a, b) => {
      const ka = `${a.date} ${a.time || '23:59'}`;
      const kb = `${b.date} ${b.time || '23:59'}`;
      return scope === 'done' ? kb.localeCompare(ka) : ka.localeCompare(kb);
    });
  }, [appointments, scope, todayIso]);

  const grouped = useMemo(() => {
    const map = new Map<string, AppointmentRecord[]>();
    filtered.forEach((a) => {
      const existing = map.get(a.date) ?? [];
      existing.push(a);
      map.set(a.date, existing);
    });
    return Array.from(map.entries());
  }, [filtered]);

  const counts = useMemo(() => {
    return {
      today: appointments.filter((a) => a.date === todayIso && a.status !== 'cancelled').length,
      upcoming: appointments.filter((a) => a.status === 'scheduled' || a.status === 'confirmed').length,
      done: appointments.filter((a) => a.status === 'done').length,
    };
  }, [appointments, todayIso]);

  const clearFieldError = (key: 'date' | 'clientName' | 'purpose') => {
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
    const nextErrors: Partial<Record<'date' | 'clientName' | 'purpose', string>> = {};
    if (!REGEX_PATTERNS.date.test(draft.date)) {
      nextErrors.date = isFr ? 'Date du rendez-vous requise.' : 'تاريخ الموعد إلزامي.';
    }
    if (!draft.clientName.trim()) {
      nextErrors.clientName = isFr ? 'Nom du client requis.' : 'اسم الزبون إلزامي.';
    }
    if (!draft.purpose.trim()) {
      nextErrors.purpose = isFr ? 'Objet de la visite requis.' : 'سبب الزيارة إلزامي.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(Object.values(nextErrors)[0] || '');
      const firstKey = Object.keys(nextErrors)[0];
      setTimeout(() => {
        const el = firstKey ? document.getElementById(`agenda-field-${firstKey}`) : null;
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        }
      }, 40);
      return;
    }
    setSaving(true);
    try {
      await onSaveAppointment(sanitizeAppointmentPayload({ ...draft, ownerId }), editingId ?? undefined);
      setDraft(null);
      setEditingId(null);
    } catch (err) {
      setFormError(getFriendlyWriteErrorMessage(err, uiLang));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-950">
            {isFr ? 'Agenda & Tournées GPS' : 'الأجندة ومواعيد الزيارات'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isFr
              ? 'Planifiez vos interventions terrain avec itinéraire Google Maps et confirmation WhatsApp.'
              : 'نظّم جولاتك اليومية مع رابط خرائط Google وتأكيد الموعد للزبون عبر واتساب.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError('');
            setFieldErrors({});
            setEditingId(null);
            setDraft(createEmptyAppointment(ownerId));
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {isFr ? 'Nouveau rendez-vous' : 'موعد جديد'}
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Aujourd’hui' : 'اليوم'}</div>
          <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-1">
            {counts.today}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'À venir' : 'القادمة'}</div>
          <div className="font-mono text-2xl font-bold text-blue-700 tabular-nums mt-1">
            {counts.upcoming}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Terminés' : 'المنجزة'}</div>
          <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {counts.done}
          </div>
        </div>
      </div>

      {/* Scope Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl text-xs">
        {(
          [
            { key: 'upcoming', label: isFr ? 'À venir' : 'القادمة' },
            { key: 'today', label: isFr ? 'Aujourd’hui' : 'اليوم' },
            { key: 'done', label: isFr ? 'Terminés' : 'المنجزة' },
            { key: 'all', label: isFr ? 'Tout' : 'الكل' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setScope(tab.key)}
            className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
              scope === tab.key ? 'bg-white text-slate-950 font-semibold shadow-xs' : 'text-slate-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Grouped Schedule */}
      {grouped.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-500">
            {isFr ? 'Aucun rendez-vous dans cette vue.' : 'لا توجد مواعيد في هذا القسم.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setFieldErrors({});
              setEditingId(null);
              setDraft(createEmptyAppointment(ownerId));
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl"
          >
            <Plus className="w-3.5 h-3.5" />
            {isFr ? 'Planifier un rendez-vous' : 'إضافة موعد'}
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map(([dateKey, list]) => (
            <section key={dateKey} className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 px-1">
                <span dir="ltr" className="font-mono">
                  {dateKey}
                </span>
                {dateKey === todayIso && (
                  <span className="text-[10px] uppercase tracking-wider text-white bg-slate-900 px-2 py-0.5 rounded">
                    {isFr ? 'Aujourd’hui' : 'اليوم'}
                  </span>
                )}
              </div>

              <div className="bg-white border border-slate-200/80 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                {list.map((a) => {
                  const mapsHref = buildMapsHref(a.mapUrl, a.address);
                  const waUrl = buildWhatsAppUrl(
                    a.clientPhone,
                    buildAppointmentWhatsAppMessage(a, business, uiLang),
                  );
                  return (
                    <div
                      key={a.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-16 shrink-0 text-center py-1.5 bg-slate-100 rounded-xl">
                          <div dir="ltr" className="font-mono text-sm font-bold text-slate-950">
                            {a.time || '--:--'}
                          </div>
                          <div className={`text-[10px] font-semibold mt-0.5 ${STATUS_META[a.status].cls}`}>
                            {isFr ? STATUS_META[a.status].fr : STATUS_META[a.status].ar}
                          </div>
                        </div>

                        <div className="min-w-0 space-y-0.5">
                          <div className="text-sm font-bold text-slate-950 truncate">
                            {a.clientName}{' '}
                            {a.technician && (
                              <span className="text-xs font-normal text-slate-400">
                                · {a.technician}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-medium text-slate-700">{a.purpose}</div>
                          {a.address && (
                            <div className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 shrink-0" />
                              {a.address}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {a.status !== 'done' && (
                          <button
                            type="button"
                            onClick={() => onSetStatus(a, 'done')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {isFr ? 'Terminé' : 'تم'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onCreateTicketFromAppointment(a)}
                          title={isFr ? 'Créer Fiche' : 'إنشاء تذكرة'}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                        >
                          <ClipboardPlus className="w-3.5 h-3.5" />
                          {isFr ? 'Fiche' : 'تذكرة'}
                        </button>
                        {mapsHref && (
                          <a
                            href={mapsHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Google Maps GPS"
                            className="p-1.5 text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {buildTelHref(a.clientPhone) && (
                          <a
                            href={buildTelHref(a.clientPhone)}
                            className="p-1.5 text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                            title="Appeler"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                          title={isFr ? 'WhatsApp Client' : 'مراسلة الزبون عبر واتساب'}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => openTechDispatchModal(a)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                          title={
                            isFr
                              ? 'Envoyer infos client & GPS au technicien'
                              : 'إرسال معلومات الزبون والموقع للتقني'
                          }
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isFr ? 'Tech' : 'تقني'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormError('');
                            setFieldErrors({});
                            const { id, createdAt: _c, updatedAt: _u, ...rest } = a;
                            setEditingId(id);
                            setDraft(rest);
                          }}
                          className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
                        >
                          <SquarePen className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAppointment(a)}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Modal */}
      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 overflow-y-auto">
          <form
            onSubmit={handleSave}
            noValidate
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl max-h-[94vh] flex flex-col overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-950">
                  {editingId
                    ? isFr ? 'Modifier le rendez-vous' : 'تعديل الموعد'
                    : isFr ? 'Nouveau rendez-vous' : 'موعد جديد'}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isFr
                    ? 'Collez un lien Google Maps ou une adresse pour naviguer en 1 clic le jour J.'
                    : 'أضف العنوان أو رابط خرائط Google لفتح المسار مباشرة من الهاتف يوم الموعد.'}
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
                <label className="block col-span-2 sm:col-span-1">
                  <span
                    className={`block font-medium mb-1 ${
                      fieldErrors.date ? 'text-red-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {isFr ? 'Date *' : 'التاريخ *'}
                  </span>
                  <input
                    id="agenda-field-date"
                    type="date"
                    dir="ltr"
                    required
                    value={draft.date}
                    onChange={(e) => {
                      clearFieldError('date');
                      setDraft({ ...draft, date: e.target.value });
                    }}
                    className={`w-full px-2 py-2 font-mono border rounded-lg focus:outline-none ${
                      fieldErrors.date
                        ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                        : 'border-slate-200 focus:border-slate-900'
                    }`}
                  />
                  {fieldErrors.date && (
                    <span className="block text-[11px] font-medium text-red-600 mt-1">
                      {fieldErrors.date}
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Heure' : 'الوقت'}</span>
                  <input
                    type="time"
                    dir="ltr"
                    value={draft.time}
                    onChange={(e) => setDraft({ ...draft, time: e.target.value })}
                    className="w-full px-2 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Statut' : 'الحالة'}</span>
                  <select
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value as AppointmentStatus })}
                    className="w-full px-2 py-2 bg-white border border-slate-200 rounded-lg"
                  >
                    {ALLOWED_APPOINTMENT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {isFr ? STATUS_META[st].fr : STATUS_META[st].ar}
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
                              address: found.address || prev.address,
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
                    {isFr ? 'Client *' : 'اسم الزبون *'}
                  </span>
                  <input
                    id="agenda-field-clientName"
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

              <label className="block">
                <span
                  className={`block font-medium mb-1 ${
                    fieldErrors.purpose ? 'text-red-700 font-semibold' : 'text-slate-600'
                  }`}
                >
                  {isFr ? 'Objet de la visite *' : 'سبب الزيارة *'}
                </span>
                <input
                  id="agenda-field-purpose"
                  type="text"
                  required
                  value={draft.purpose}
                  onChange={(e) => {
                    clearFieldError('purpose');
                    setDraft({ ...draft, purpose: e.target.value });
                  }}
                  placeholder={isFr ? 'Ex: Diagnostic panne clim salon, recharge R32...' : 'مثال: فحص مكيف، شحن غاز...'}
                  className={`w-full px-3 py-2 border rounded-lg focus:outline-none ${
                    fieldErrors.purpose
                      ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                      : 'border-slate-200 focus:border-slate-900'
                  }`}
                />
                {fieldErrors.purpose && (
                  <span className="block text-[11px] font-medium text-red-600 mt-1">
                    {fieldErrors.purpose}
                  </span>
                )}
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Adresse' : 'العنوان'}</span>
                  <input
                    type="text"
                    value={draft.address}
                    onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Technicien' : 'الفني'}</span>
                  <input
                    type="text"
                    list="agenda-tech-list"
                    value={draft.technician}
                    onChange={(e) => setDraft({ ...draft, technician: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <datalist id="agenda-tech-list">
                    {technicians.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </label>
              </div>

              <MapLocationPicker
                mapUrl={draft.mapUrl}
                address={draft.address}
                onChangeMapUrl={(next) => setDraft({ ...draft, mapUrl: next })}
                uiLang={uiLang}
                label={
                  isFr
                    ? 'Lien Google Maps GPS (optionnel — lien ou coordonnées)'
                    : 'رابط الموقع على خرائط Google أو GPS (اختياري)'
                }
              />

              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Notes' : 'ملاحظات'}</span>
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

      {/* Technician WhatsApp Dispatch Modal */}
      {techShareAppt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md max-h-[94vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-950 truncate">
                  {isFr ? 'Envoyer au technicien' : 'إرسال تفاصيل الموعد للتقني'}
                </h2>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {techShareAppt.clientName} · {techShareAppt.date}
                  {techShareAppt.time ? ` · ${techShareAppt.time}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTechShareAppt(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Technicien' : 'اسم التقني'}
                  </span>
                  <input
                    type="text"
                    list="agenda-tech-list"
                    value={techShareName}
                    onChange={(e) => handleTechNameChangeInModal(e.target.value)}
                    placeholder={isFr ? 'Nom du technicien...' : 'اختر أو اكتب اسم التقني...'}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Téléphone technicien' : 'رقم هاتف التقني'}
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    value={techSharePhone}
                    onChange={(e) => setTechSharePhone(e.target.value)}
                    placeholder="05 55 12 34 56"
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </label>
              </div>

              {technicians.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {technicians.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => handleTechNameChangeInModal(name)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                        techShareName.trim() === name
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}

              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr ? 'Message à envoyer (modifiable)' : 'الرسالة (قابلة للتعديل قبل الإرسال)'}
                </span>
                <textarea
                  rows={8}
                  value={techShareMessage}
                  onChange={(e) => setTechShareMessage(e.target.value)}
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900 resize-y"
                />
              </label>

              <p className="text-[10.5px] text-slate-400">
                {isFr
                  ? 'Le numéro du technicien sera mémorisé automatiquement pour vos prochains envois.'
                  : 'سيتم حفظ رقم التقني تلقائياً على هذا الجهاز لاستخدامه في المواعيد القادمة.'}
              </p>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyTechMessage}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
              >
                <Copy className="w-3.5 h-3.5" />
                {techCopied
                  ? isFr ? 'Copié' : 'تم النسخ'
                  : isFr ? 'Copier' : 'نسخ النص'}
              </button>
              <a
                href={buildWhatsAppUrl(techSharePhone, techShareMessage)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (techShareName.trim()) {
                    saveTechnicianPhone(techShareName, techSharePhone);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                {isFr ? 'Envoyer WhatsApp' : 'إرسال عبر واتساب'}
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
