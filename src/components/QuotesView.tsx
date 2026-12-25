import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Copy,
  FileText,
  Info,
  MessageCircle,
  Package,
  Plus,
  Search,
  Sparkles,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { getFriendlyWriteErrorMessage } from '../lib/firebase';
import { CATEGORY_OPTIONS } from '../lib/presets';
import {
  ALLOWED_CURRENCIES,
  ALLOWED_QUOTE_STATUSES,
  REGEX_PATTERNS,
  buildWhatsAppUrl,
  formatCurrencyCode,
  formatMoney,
  generateFallbackTicketNumber,
  sanitizeQuotePayload,
} from '../lib/validation';
import { buildQuoteWhatsAppMessage } from '../lib/whatsappTemplates';
import type {
  BusinessProfileData,
  CurrencyCode,
  EquipmentCategory,
  InventoryItemRecord,
  QuoteData,
  QuoteItem,
  QuoteRecord,
  QuoteStatus,
  UiLang,
} from '../types';
import { QuoteReportModal } from './QuoteReportModal';

export interface ExistingClientSuggestion {
  name: string;
  phone: string;
  address: string;
}

interface QuotesViewProps {
  quotes: QuoteRecord[];
  business: BusinessProfileData;
  ownerId: string;
  currency: CurrencyCode;
  uiLang: UiLang;
  inventory?: InventoryItemRecord[];
  existingClients?: ExistingClientSuggestion[];
  onSaveQuote: (data: QuoteData, existingId?: string) => Promise<void>;
  onDeleteQuote: (quote: QuoteRecord) => Promise<void>;
  onConvertQuoteToTicket: (quote: QuoteRecord) => Promise<void>;
}

const QUOTE_STATUS_LABEL: Record<QuoteStatus, { fr: string; ar: string; cls: string }> = {
  draft: { fr: 'Brouillon', ar: 'مسودة', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  sent: { fr: 'Envoyé', ar: 'مُرسَل', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  accepted: { fr: 'Accepté', ar: 'مقبول', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { fr: 'Refusé', ar: 'مرفوض', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  converted: { fr: 'Converti', ar: 'محوّل لتذكرة', cls: 'bg-slate-900 text-white border-slate-900' },
};

const HVAC_SERVICE_PRESETS: { fr: string; ar: string }[] = [
  { fr: 'Déplacement & Diagnostic technique', ar: 'تنقّل وتشخيص العطل' },
  { fr: 'Entretien & Nettoyage complet Split', ar: 'صيانة وتنظيف شامل للمكيف' },
  { fr: 'Installation Climatiseur Split (pose + mise en service)', ar: 'تركيب مكيف سبليت وتشغيل' },
  { fr: 'Recharge gaz frigorigène R32', ar: 'تعبئة غاز التبريد R32' },
  { fr: 'Recharge gaz frigorigène R410A', ar: 'تعبئة غاز التبريد R410A' },
  { fr: 'Détection de fuite & Soudure cuivre', ar: 'كشف تسرب الغاز وتلحيم النحاس' },
  { fr: 'Remplacement condensateur / carte électronique', ar: 'تغيير مكثف / لوحة إلكترونية' },
  { fr: 'Remplacement compresseur + tirage au vide', ar: 'تغيير الضاغط + شفط الهواء' },
];

const PAYMENT_TERMS = [
  { fr: 'Paiement : Espèces', ar: 'الدفع: نقداً' },
  { fr: 'Paiement : Virement bancaire', ar: 'الدفع: تحويل بنكي' },
  { fr: 'Paiement : Chèque', ar: 'الدفع: شيك' },
];

const DELAY_TERMS = [
  { fr: 'Délai : 48h', ar: 'مدة الإنجاز: 48 ساعة' },
  { fr: 'Délai : 3 à 5 jours', ar: 'مدة الإنجاز: 3 إلى 5 أيام' },
  { fr: 'Délai : 1 semaine', ar: 'مدة الإنجاز: أسبوع واحد' },
];

const WARRANTY_TERMS = [
  { fr: 'Garantie : 3 mois', ar: 'الضمان: 3 أشهر' },
  { fr: 'Garantie : 6 mois', ar: 'الضمان: 6 أشهر' },
  { fr: 'Garantie : 12 mois', ar: 'الضمان: 12 شهراً' },
];

function addDaysIso(baseIso: string, days: number): string {
  const d = baseIso ? new Date(`${baseIso}T12:00:00`) : new Date();
  if (Number.isNaN(d.getTime())) return baseIso;
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function createEmptyQuoteDraft(ownerId: string, currency: CurrencyCode): QuoteData {
  const today = new Date().toISOString().slice(0, 10);
  return {
    ownerId,
    quoteNumber: generateFallbackTicketNumber('DEV'),
    status: 'draft',
    issueDate: today,
    validUntil: addDaysIso(today, 15),
    clientName: '',
    clientPhone: '',
    clientAddress: '',
    equipmentCategory: 'clim',
    deviceSummary: '',
    items: [{ label: '', qty: 1, unitPrice: 0 }],
    discount: 0,
    taxRate: 0,
    subtotal: 0,
    total: 0,
    currency,
    notes: '',
    convertedTicketNumber: '',
  };
}

export function QuotesView({
  quotes,
  business,
  ownerId,
  currency,
  uiLang,
  inventory = [],
  existingClients = [],
  onSaveQuote,
  onDeleteQuote,
  onConvertQuoteToTicket,
}: QuotesViewProps) {
  const isFr = uiLang === 'fr';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<QuoteStatus | 'all'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<QuoteData | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'quoteNumber' | 'issueDate' | 'clientName', string>>
  >({});
  const [pdfQuote, setPdfQuote] = useState<QuoteRecord | null>(null);

  // Rich Devis builder options (UI-level helpers mapped cleanly to existing Firestore fields)
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [acomptePct, setAcomptePct] = useState<number>(0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.quoteNumber.toLowerCase().includes(q) ||
        item.clientName.toLowerCase().includes(q) ||
        item.clientPhone.toLowerCase().includes(q) ||
        item.deviceSummary.toLowerCase().includes(q)
      );
    });
  }, [quotes, search, statusFilter]);

  const kpis = useMemo(() => {
    const pendingTotal = quotes
      .filter((q) => q.status === 'draft' || q.status === 'sent')
      .reduce((sum, q) => sum + q.total, 0);
    const acceptedTotal = quotes
      .filter((q) => q.status === 'accepted' || q.status === 'converted')
      .reduce((sum, q) => sum + q.total, 0);
    return {
      totalCount: quotes.length,
      pendingTotal,
      acceptedTotal,
      convertedCount: quotes.filter((q) => q.status === 'converted').length,
    };
  }, [quotes]);

  const clearFieldError = (key: 'quoteNumber' | 'issueDate' | 'clientName') => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const openNew = () => {
    setFormError('');
    setFieldErrors({});
    setEditingId(null);
    setDiscountMode('amount');
    setDiscountPercent(0);
    setAcomptePct(0);
    setDraft(createEmptyQuoteDraft(ownerId, currency));
  };

  const openEdit = (q: QuoteRecord) => {
    setFormError('');
    setFieldErrors({});
    const { id, createdAt: _c, updatedAt: _u, ...rest } = q;
    setEditingId(id);
    setDiscountMode('amount');
    setDiscountPercent(0);
    const match = (rest.notes || '').match(/(?:Acompte|تسبيق)[^0-9]{0,10}(\d{1,3})\s*%/i);
    setAcomptePct(match ? Math.min(100, Number(match[1])) : 0);
    setDraft({
      ...rest,
      items: rest.items.length > 0 ? rest.items.map((it) => ({ ...it })) : [{ label: '', qty: 1, unitPrice: 0 }],
    });
  };

  const duplicateQuote = (q: QuoteRecord) => {
    setFormError('');
    setFieldErrors({});
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = q;
    const today = new Date().toISOString().slice(0, 10);
    setEditingId(null);
    setDiscountMode('amount');
    setDiscountPercent(0);
    setAcomptePct(0);
    setDraft({
      ...rest,
      quoteNumber: generateFallbackTicketNumber('DEV'),
      status: 'draft',
      issueDate: today,
      validUntil: addDaysIso(today, 15),
      convertedTicketNumber: '',
      items: rest.items.map((it) => ({ ...it })),
    });
  };

  const applyClientSuggestion = (clientName: string) => {
    if (!draft) return;
    if (clientName.trim()) clearFieldError('clientName');
    const found = existingClients.find(
      (c) => c.name.toLowerCase() === clientName.trim().toLowerCase(),
    );
    if (found) {
      setDraft({
        ...draft,
        clientName: found.name,
        clientPhone: found.phone || draft.clientPhone,
        clientAddress: found.address || draft.clientAddress,
      });
    } else {
      setDraft({ ...draft, clientName });
    }
  };

  const updateItem = (idx: number, patch: Partial<QuoteItem>) => {
    if (!draft) return;
    const next = draft.items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    setDraft({ ...draft, items: next });
  };

  const addItem = (preset?: Partial<QuoteItem>) => {
    if (!draft || draft.items.length >= 20) return;
    // If the last row is completely empty and we're inserting a preset, fill it cleanly
    const lastIdx = draft.items.length - 1;
    if (preset && lastIdx >= 0 && !draft.items[lastIdx].label.trim() && draft.items[lastIdx].unitPrice === 0) {
      const next = [...draft.items];
      next[lastIdx] = {
        label: preset.label ?? '',
        qty: preset.qty ?? 1,
        unitPrice: preset.unitPrice ?? 0,
      };
      setDraft({ ...draft, items: next });
      return;
    }
    setDraft({
      ...draft,
      items: [
        ...draft.items,
        { label: preset?.label ?? '', qty: preset?.qty ?? 1, unitPrice: preset?.unitPrice ?? 0 },
      ],
    });
  };

  const removeItem = (idx: number) => {
    if (!draft) return;
    const next = draft.items.filter((_, i) => i !== idx);
    setDraft({ ...draft, items: next.length > 0 ? next : [{ label: '', qty: 1, unitPrice: 0 }] });
  };

  const appendNoteLine = (line: string, replacePrefix?: string) => {
    if (!draft) return;
    const lines = (draft.notes || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const filteredLines = replacePrefix
      ? lines.filter((l) => !l.toLowerCase().startsWith(replacePrefix.toLowerCase()))
      : lines.filter((l) => l !== line);
    filteredLines.push(line);
    setDraft({ ...draft, notes: filteredLines.join('\n') });
  };

  const applyAcompte = (pct: number) => {
    setAcomptePct(pct);
    if (!draft) return;
    const lines = (draft.notes || '')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !/(?:Acompte|تسبيق)\s*:/i.test(l));
    if (pct > 0) {
      lines.unshift(isFr ? `Acompte: ${pct}% à la commande` : `تسبيق: ${pct}% عند تأكيد الطلب`);
    }
    setDraft({ ...draft, notes: lines.join('\n') });
  };

  const draftTotals = useMemo(() => {
    if (!draft) return { subtotal: 0, discountAmount: 0, netHt: 0, taxAmount: 0, total: 0, acompteAmount: 0, remaining: 0 };
    const subtotal = draft.items.reduce(
      (sum, it) => sum + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0),
      0,
    );
    const rawDiscount =
      discountMode === 'percent'
        ? subtotal * (Math.min(100, Math.max(0, Number(discountPercent) || 0)) / 100)
        : Math.max(0, Number(draft.discount) || 0);
    const discountAmount = Math.min(subtotal, Number(rawDiscount.toFixed(2)));
    const netHt = Math.max(0, subtotal - discountAmount);
    const taxAmount = netHt * ((Number(draft.taxRate) || 0) / 100);
    const total = netHt + taxAmount;
    const acompteAmount = acomptePct > 0 ? total * (acomptePct / 100) : 0;
    const remaining = Math.max(0, total - acompteAmount);
    return { subtotal, discountAmount, netHt, taxAmount, total, acompteAmount, remaining };
  }, [draft, discountMode, discountPercent, acomptePct]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setFormError('');
    setFieldErrors({});
    const nextErrors: Partial<Record<'quoteNumber' | 'issueDate' | 'clientName', string>> = {};
    if (draft.quoteNumber.trim().length < 3) {
      nextErrors.quoteNumber = isFr
        ? 'N° devis requis (3 caractères min.)'
        : 'رقم العرض إلزامي (3 أحرف على الأقل)';
    }
    if (!REGEX_PATTERNS.date.test(draft.issueDate)) {
      nextErrors.issueDate = isFr ? 'Date d’émission requise.' : 'تاريخ الإصدار إلزامي.';
    }
    if (!draft.clientName.trim()) {
      nextErrors.clientName = isFr
        ? 'Veuillez saisir le nom du client / société.'
        : 'يرجى إدخال اسم الزبون / الشركة.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(Object.values(nextErrors)[0] || '');
      const firstKey = Object.keys(nextErrors)[0];
      setTimeout(() => {
        const el = firstKey ? document.getElementById(`quote-field-${firstKey}`) : null;
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        }
      }, 40);
      return;
    }
    const clean = sanitizeQuotePayload({
      ...draft,
      ownerId,
      discount: draftTotals.discountAmount,
    });
    setSaving(true);
    try {
      await onSaveQuote(clean, editingId ?? undefined);
      setDraft(null);
      setEditingId(null);
    } catch (err) {
      setFormError(getFriendlyWriteErrorMessage(err, uiLang));
    } finally {
      setSaving(false);
    }
  };

  const handleInlineStatusChange = async (q: QuoteRecord, nextStatus: QuoteStatus) => {
    if (q.status === nextStatus) return;
    const { id, createdAt: _c, updatedAt: _u, ...rest } = q;
    await onSaveQuote(sanitizeQuotePayload({ ...rest, status: nextStatus, ownerId }), id);
  };

  return (
    <div className="space-y-5">
      <div className={pdfQuote ? 'no-print space-y-5' : 'space-y-5'}>
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950">
              {isFr ? 'Devis & Propositions' : 'عروض الأسعار (Devis)'}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {isFr
                ? 'Créez des devis complets (stock, prestations, remise %, acompte, TVA, conditions) et convertissez-les en fiche de suivi.'
                : 'أنشئ عروض أسعار احترافية مع خيارات كاملة (مخزون، خدمات جاهزة، خصم، تسبيق، ضريبة وشروط) وحوّلها لتذكرة عمل.'}
            </p>
          </div>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 shadow-xs whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {isFr ? 'Nouveau devis' : 'عرض سعر جديد'}
          </button>
        </div>

        {/* KPIs */}
        <div className="bg-white border border-slate-200/90 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200/80 rtl:divide-x-reverse overflow-hidden shadow-2xs">
          <div className="p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500">{isFr ? 'Total devis' : 'إجمالي العروض'}</div>
            <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-1">
              {kpis.totalCount}
            </div>
          </div>
          <div className="p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500">{isFr ? 'En attente' : 'قيد الانتظار'}</div>
            <div dir="ltr" className="font-mono text-xl font-bold text-slate-950 tabular-nums mt-1 rtl:text-right">
              {formatMoney(kpis.pendingTotal, currency)}
            </div>
          </div>
          <div className="p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500">{isFr ? 'Acceptés / Signés' : 'مقبولة / مؤكّدة'}</div>
            <div dir="ltr" className="font-mono text-xl font-bold text-emerald-700 tabular-nums mt-1 rtl:text-right">
              {formatMoney(kpis.acceptedTotal, currency)}
            </div>
          </div>
          <div className="p-4 sm:p-5 bg-slate-900 text-white">
            <div className="text-xs font-medium text-slate-300">{isFr ? 'Convertis en fiches' : 'محوّلة لتذاكر'}</div>
            <div className="font-mono text-2xl font-bold tabular-nums mt-1">
              {kpis.convertedCount}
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
              placeholder={isFr ? 'Rechercher devis, client, téléphone...' : 'بحث برقم العرض أو اسم الزبون أو الهاتف...'}
              className="w-full ps-9 pe-3 py-2.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as QuoteStatus | 'all')}
            className="px-3 py-2.5 text-xs font-medium bg-white border border-slate-200 rounded-xl"
          >
            <option value="all">{isFr ? 'Tous les statuts' : 'كل الحالات'}</option>
            {ALLOWED_QUOTE_STATUSES.map((st) => (
              <option key={st} value={st}>
                {isFr ? QUOTE_STATUS_LABEL[st].fr : QUOTE_STATUS_LABEL[st].ar}
              </option>
            ))}
          </select>
        </div>

        {/* List */}
        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm text-slate-500">
              {isFr ? 'Aucun devis enregistré pour le moment.' : 'لا توجد عروض أسعار مسجّلة حالياً.'}
            </p>
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" />
              {isFr ? 'Créer mon premier devis' : 'إنشاء أول عرض سعر'}
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filtered.map((q) => {
                const waUrl = buildWhatsAppUrl(
                  q.clientPhone,
                  buildQuoteWhatsAppMessage(q, business, uiLang),
                );
                return (
                  <div key={q.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-950 truncate">{q.clientName}</div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5 mt-0.5">
                          <span dir="ltr" className="font-mono font-bold text-slate-700">{q.quoteNumber}</span>
                          <span dir="ltr" className="font-mono">· {q.issueDate}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 truncate mt-0.5">
                          {q.deviceSummary || `${q.items.length} ${isFr ? 'ligne(s)' : 'بنود'}`}
                        </div>
                      </div>
                      <div className="text-end shrink-0 space-y-1">
                        <div dir="ltr" className="font-mono text-sm font-bold text-slate-950 tabular-nums">
                          {formatMoney(q.total, q.currency)}
                        </div>
                        <select
                          value={q.status}
                          onChange={(e) => handleInlineStatusChange(q, e.target.value as QuoteStatus)}
                          aria-label={isFr ? 'Changer le statut' : 'تغيير الحالة'}
                          className={`px-2 py-1 text-[10.5px] font-semibold border rounded-lg focus:outline-none ${QUOTE_STATUS_LABEL[q.status].cls}`}
                        >
                          {ALLOWED_QUOTE_STATUSES.map((st) => (
                            <option key={st} value={st} className="bg-white text-slate-900">
                              {isFr ? QUOTE_STATUS_LABEL[st].fr : QUOTE_STATUS_LABEL[st].ar}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPdfQuote(q)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 rounded-lg"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          PDF
                        </button>
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="WhatsApp"
                          className="p-2 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                        {q.status !== 'converted' && (
                          <button
                            type="button"
                            onClick={() => onConvertQuoteToTicket(q)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-lg"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                            {isFr ? 'Fiche' : 'تذكرة'}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(q)}
                          aria-label={isFr ? 'Modifier' : 'تعديل'}
                          className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg"
                        >
                          <SquarePen className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateQuote(q)}
                          aria-label={isFr ? 'Dupliquer' : 'نسخ'}
                          className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteQuote(q)}
                          aria-label={isFr ? 'Supprimer' : 'حذف'}
                          className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-3 px-4 text-start font-semibold">{isFr ? 'Réf. / Date' : 'المرجع / التاريخ'}</th>
                    <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Client' : 'الزبون'}</th>
                    <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Objet' : 'الموضوع'}</th>
                    <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Statut' : 'الحالة'}</th>
                    <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Total TTC' : 'المجموع'}</th>
                    <th className="py-3 px-4 text-end font-semibold">{isFr ? 'Actions' : 'إجراءات'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((q) => {
                    const waUrl = buildWhatsAppUrl(
                      q.clientPhone,
                      buildQuoteWhatsAppMessage(q, business, uiLang),
                    );
                    return (
                      <tr key={q.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div dir="ltr" className="font-mono font-bold text-slate-900">
                            {q.quoteNumber}
                          </div>
                          <div dir="ltr" className="font-mono text-[11px] text-slate-500">
                            {q.issueDate}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{q.clientName}</div>
                          <div dir="ltr" className="font-mono text-[11px] text-slate-500 rtl:text-right">
                            {q.clientPhone || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3 max-w-[220px]">
                          <div className="truncate text-slate-700 font-medium">
                            {q.deviceSummary || `${q.items.length} ${isFr ? 'ligne(s)' : 'بنود'}`}
                          </div>
                          {q.convertedTicketNumber && (
                            <div dir="ltr" className="font-mono text-[10px] text-emerald-700">
                              → {q.convertedTicketNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <select
                            value={q.status}
                            onChange={(e) => handleInlineStatusChange(q, e.target.value as QuoteStatus)}
                            aria-label={isFr ? 'Changer le statut' : 'تغيير الحالة'}
                            className={`px-2 py-1 text-[11px] font-semibold border rounded-lg cursor-pointer focus:outline-none ${QUOTE_STATUS_LABEL[q.status].cls}`}
                          >
                            {ALLOWED_QUOTE_STATUSES.map((st) => (
                              <option key={st} value={st} className="bg-white text-slate-900">
                                {isFr ? QUOTE_STATUS_LABEL[st].fr : QUOTE_STATUS_LABEL[st].ar}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono font-bold text-slate-950 tabular-nums whitespace-nowrap">
                          {formatMoney(q.total, q.currency)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setPdfQuote(q)}
                              title="PDF"
                              className="p-1.5 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg"
                            >
                              <FileText className="w-4 h-4" />
                            </button>
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="WhatsApp"
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                            {q.status !== 'converted' && (
                              <button
                                type="button"
                                onClick={() => onConvertQuoteToTicket(q)}
                                title={isFr ? 'Convertir en Fiche' : 'تحويل لتذكرة عمل'}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                {isFr ? 'Fiche' : 'تذكرة'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(q)}
                              title={isFr ? 'Modifier' : 'تعديل'}
                              className="p-1.5 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg"
                            >
                              <SquarePen className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateQuote(q)}
                              title={isFr ? 'Dupliquer' : 'نسخ'}
                              className="p-1.5 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteQuote(q)}
                              title={isFr ? 'Supprimer' : 'حذف'}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Full-Featured Devis Modal */}
      {draft && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-2 sm:p-5 overflow-y-auto">
          <form
            onSubmit={handleSave}
            noValidate
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[95vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-950">
                  {editingId
                    ? isFr ? 'Modifier le devis' : 'تعديل عرض السعر'
                    : isFr ? 'Nouveau devis commercial' : 'إنشاء عرض سعر جديد (Devis)'}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isFr
                    ? 'Remplissez les champs requis (*). Les calculs HT, remise, TVA, TTC et acompte sont automatiques.'
                    : 'املأ الحقول الإلزامية (*). يتم حساب المجموع، الخصم، الضريبة والتسبيق تلقائياً.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="p-2 text-slate-500 hover:bg-slate-200/70 rounded-xl"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
              {formError && (
                <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {formError}
                </div>
              )}
              {/* Section 1: Référence & Validité */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {isFr ? '1. Référence & Validité' : '1. المرجع ومدة الصلاحية'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">
                      {isFr ? 'Validité rapide :' : 'صلاحية سريعة:'}
                    </span>
                    {[7, 15, 30].map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, validUntil: addDaysIso(draft.issueDate, days) })
                        }
                        className="px-2 py-1 text-[10px] font-semibold bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200"
                      >
                        +{days}{isFr ? 'j' : 'ي'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="block">
                    <span
                      className={`block font-semibold mb-1 ${
                        fieldErrors.quoteNumber ? 'text-red-700' : 'text-slate-700'
                      }`}
                    >
                      {isFr ? 'N° Devis *' : 'رقم العرض *'}
                    </span>
                    <input
                      id="quote-field-quoteNumber"
                      type="text"
                      dir="ltr"
                      required
                      value={draft.quoteNumber}
                      onChange={(e) => {
                        clearFieldError('quoteNumber');
                        setDraft({ ...draft, quoteNumber: e.target.value.toUpperCase() });
                      }}
                      className={`w-full px-3 py-2 font-mono border rounded-xl focus:bg-white focus:outline-none ${
                        fieldErrors.quoteNumber
                          ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                          : 'bg-slate-50 border-slate-200 focus:border-slate-900'
                      }`}
                    />
                    {fieldErrors.quoteNumber && (
                      <span className="block text-[11px] font-medium text-red-600 mt-1">
                        {fieldErrors.quoteNumber}
                      </span>
                    )}
                  </label>
                  <label className="block">
                    <span className="block font-semibold text-slate-700 mb-1">
                      {isFr ? 'Statut' : 'الحالة'}
                    </span>
                    <select
                      value={draft.status}
                      onChange={(e) => setDraft({ ...draft, status: e.target.value as QuoteStatus })}
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                    >
                      {ALLOWED_QUOTE_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {isFr ? QUOTE_STATUS_LABEL[st].fr : QUOTE_STATUS_LABEL[st].ar}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span
                      className={`block font-semibold mb-1 ${
                        fieldErrors.issueDate ? 'text-red-700' : 'text-slate-700'
                      }`}
                    >
                      {isFr ? 'Date d’émission *' : 'تاريخ الإصدار *'}
                    </span>
                    <input
                      id="quote-field-issueDate"
                      type="date"
                      dir="ltr"
                      required
                      value={draft.issueDate}
                      onChange={(e) => {
                        clearFieldError('issueDate');
                        setDraft({ ...draft, issueDate: e.target.value });
                      }}
                      className={`w-full px-2.5 py-2 font-mono border rounded-xl focus:bg-white focus:outline-none ${
                        fieldErrors.issueDate
                          ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                          : 'bg-slate-50 border-slate-200 focus:border-slate-900'
                      }`}
                    />
                    {fieldErrors.issueDate && (
                      <span className="block text-[11px] font-medium text-red-600 mt-1">
                        {fieldErrors.issueDate}
                      </span>
                    )}
                  </label>
                  <label className="block">
                    <span className="block font-semibold text-slate-700 mb-1">
                      {isFr ? 'Valable jusqu’au' : 'صالح حتى'}
                    </span>
                    <input
                      type="date"
                      dir="ltr"
                      value={draft.validUntil}
                      onChange={(e) => setDraft({ ...draft, validUntil: e.target.value })}
                      className="w-full px-2.5 py-2 font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                    />
                  </label>
                </div>
              </div>

              {/* Section 2: Client & Équipement */}
              <div className="space-y-3 pt-4 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {isFr ? '2. Client & Objet du devis' : '2. بيانات الزبون والموضوع'}
                  </span>
                  {existingClients.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) applyClientSuggestion(e.target.value);
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer"
                    >
                      <option value="">
                        {isFr ? 'Choisir un client existant...' : 'اختيار زبون مسجّل...'}
                      </option>
                      {existingClients.map((c) => (
                        <option key={`${c.name}-${c.phone}`} value={c.name}>
                          {c.name} {c.phone ? `(${c.phone})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block">
                    <span
                      className={`block font-semibold mb-1 ${
                        fieldErrors.clientName ? 'text-red-700' : 'text-slate-700'
                      }`}
                    >
                      {isFr ? 'Client / Société *' : 'اسم الزبون / الشركة *'}
                    </span>
                    <input
                      id="quote-field-clientName"
                      type="text"
                      required
                      list="devis-client-suggestions"
                      value={draft.clientName}
                      onChange={(e) => applyClientSuggestion(e.target.value)}
                      placeholder={isFr ? 'Nom complet ou raison sociale' : 'الاسم الكامل أو اسم الشركة'}
                      className={`w-full px-3 py-2 border rounded-xl focus:bg-white focus:outline-none ${
                        fieldErrors.clientName
                          ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                          : 'bg-slate-50 border-slate-200 focus:border-slate-900'
                      }`}
                    />
                    {fieldErrors.clientName && (
                      <span className="block text-[11px] font-medium text-red-600 mt-1">
                        {fieldErrors.clientName}
                      </span>
                    )}
                    <datalist id="devis-client-suggestions">
                      {existingClients.map((c) => (
                        <option key={`${c.name}-${c.phone}`} value={c.name} />
                      ))}
                    </datalist>
                  </label>
                  <label className="block">
                    <span className="block font-semibold text-slate-700 mb-1">
                      {isFr ? 'Téléphone / WhatsApp' : 'رقم الهاتف / واتساب'}
                    </span>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.clientPhone}
                      onChange={(e) => setDraft({ ...draft, clientPhone: e.target.value })}
                      placeholder="Ex: 06 12 34 56 78"
                      className="w-full px-3 py-2 font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                    />
                  </label>
                  <label className="block">
                    <span className="block font-semibold text-slate-700 mb-1">
                      {isFr ? 'Catégorie d’équipement' : 'فئة الجهاز'}
                    </span>
                    <select
                      value={draft.equipmentCategory}
                      onChange={(e) =>
                        setDraft({ ...draft, equipmentCategory: e.target.value as EquipmentCategory })
                      }
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                    >
                      {CATEGORY_OPTIONS.map((c) => (
                        <option key={c.key} value={c.key}>
                          {isFr ? c.fr : c.ar}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block font-semibold text-slate-700 mb-1">
                      {isFr ? 'Objet / Appareil concerné' : 'الموضوع / نوع الجهاز'}
                    </span>
                    <input
                      type="text"
                      value={draft.deviceSummary}
                      onChange={(e) => setDraft({ ...draft, deviceSummary: e.target.value })}
                      placeholder={isFr ? 'Ex: Installation 2 splits Samsung 12000 BTU' : 'مثال: تركيب مكيفين سامسونج 12000 وحدة'}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                    />
                    <span className="block text-[10px] text-slate-400 mt-0.5">
                      {isFr ? 'Apparaît en titre principal sur le PDF.' : 'يظهر كعنوان رئيسي في أعلى عرض السعر PDF.'}
                    </span>
                  </label>
                  <label className="block">
                    <span className="block font-semibold text-slate-700 mb-1">
                      {isFr ? 'Adresse d’intervention' : 'عنوان التدخل / الزبون'}
                    </span>
                    <input
                      type="text"
                      value={draft.clientAddress}
                      onChange={(e) => setDraft({ ...draft, clientAddress: e.target.value })}
                      placeholder={isFr ? 'Quartier, rue, ville...' : 'الحي، الشارع، المدينة...'}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                    />
                  </label>
                </div>
              </div>

              {/* Section 3: Line Items + Stock Picker + HVAC Service Presets */}
              <div className="space-y-3 pt-4 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {isFr ? '3. Lignes du devis (prestations & pièces)' : '3. بنود العرض (الخدمات وقطع الغيار)'}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value=""
                      onChange={(e) => {
                        const preset = HVAC_SERVICE_PRESETS[Number(e.target.value)];
                        if (preset) addItem({ label: isFr ? preset.fr : preset.ar, qty: 1, unitPrice: 0 });
                      }}
                      className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                    >
                      <option value="">
                        {isFr ? '+ Service HVAC rapide...' : '+ خدمة جاهزة...'}
                      </option>
                      {HVAC_SERVICE_PRESETS.map((p, idx) => (
                        <option key={idx} value={idx}>
                          {isFr ? p.fr : p.ar}
                        </option>
                      ))}
                    </select>

                    {inventory.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const item = inventory.find((it) => it.id === e.target.value);
                          if (item) {
                            const billingUnit =
                              Number(item.salePrice) > 0
                                ? Number(item.salePrice)
                                : Number(item.unitCost) > 0
                                  ? Number(item.unitCost)
                                  : 0;
                            addItem({
                              label: item.name + (item.sku ? ` (${item.sku})` : ''),
                              qty: 1,
                              unitPrice: billingUnit,
                            });
                          }
                        }}
                        className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                      >
                        <option value="">
                          {isFr ? '+ Importer du stock...' : '+ إضافة من المخزون...'}
                        </option>
                        {inventory.map((item) => {
                          const billingUnit =
                            Number(item.salePrice) > 0
                              ? Number(item.salePrice)
                              : Number(item.unitCost) > 0
                                ? Number(item.unitCost)
                                : 0;
                          return (
                            <option key={item.id} value={item.id}>
                              {item.name} — {formatMoney(billingUnit, item.currency)} ({item.quantity})
                            </option>
                          );
                        })}
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={() => addItem()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                    >
                      <Plus className="w-3 h-3" />
                      {isFr ? 'Ligne' : 'بند جديد'}
                    </button>
                  </div>
                </div>

                {/* Column headers */}
                <div className="hidden sm:grid grid-cols-12 gap-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <div className="col-span-5">{isFr ? 'Désignation / Description' : 'البيان (وصف الخدمة أو القطعة)'}</div>
                  <div className="col-span-2 text-center">{isFr ? 'Qté' : 'الكمية'}</div>
                  <div className="col-span-2 text-end">{isFr ? 'P.U. HT' : 'سعر الوحدة'}</div>
                  <div className="col-span-2 text-end">{isFr ? 'Total HT' : 'الإجمالي'}</div>
                  <div className="col-span-1" />
                </div>

                <div className="space-y-2">
                  {draft.items.map((item, idx) => {
                    const lineTotal = (Number(item.qty) || 0) * (Number(item.unitPrice) || 0);
                    return (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50/70 p-2 rounded-xl border border-slate-200/70">
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) => updateItem(idx, { label: e.target.value })}
                          placeholder={isFr ? 'Ex: Recharge gaz R32, main d’œuvre...' : 'مثال: تعبئة غاز R32، يد عاملة...'}
                          className="col-span-12 sm:col-span-5 px-2.5 py-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                        />
                        <input
                          type="number"
                          min={0}
                          step="any"
                          dir="ltr"
                          value={item.qty}
                          onChange={(e) => updateItem(idx, { qty: Number(e.target.value) || 0 })}
                          className="col-span-4 sm:col-span-2 px-2 py-2 font-mono text-center bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                          placeholder={isFr ? 'Qté' : 'كمية'}
                        />
                        <input
                          type="number"
                          min={0}
                          step="any"
                          dir="ltr"
                          value={item.unitPrice === 0 ? '' : item.unitPrice}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => updateItem(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                          className="col-span-4 sm:col-span-2 px-2 py-2 font-mono text-end bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                          placeholder="0"
                        />
                        <div dir="ltr" className="col-span-3 sm:col-span-2 text-end font-mono font-bold text-slate-900 tabular-nums text-[11px] truncate">
                          {formatMoney(lineTotal, draft.currency)}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          aria-label={isFr ? 'Supprimer la ligne' : 'حذف البند'}
                          className="col-span-1 flex items-center justify-center p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  {inventory.length > 0 ? (
                    <>
                      <Package className="w-3.5 h-3.5" />
                      <span>
                        {isFr
                          ? 'Astuce : importez directement vos articles du stock avec leur prix de vente.'
                          : 'نصيحة: يمكنك إضافة القطع والغاز مباشرة من المخزون بسعر البيع المسجل.'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {isFr
                          ? 'Astuce : utilisez « + Service HVAC rapide » pour insérer des prestations en 1 clic.'
                          : 'نصيحة: استعمل « + خدمة جاهزة » لإدراج خدمات التبريد والتكييف بضغطة واحدة.'}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Section 4: Remise (% ou montant), TVA, Acompte & Totaux */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-4 border-t border-slate-200">
                <div className="lg:col-span-7 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="block">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-slate-700">{isFr ? 'Remise' : 'الخصم'}</span>
                        <div className="inline-flex rounded-md border border-slate-200 overflow-hidden text-[10px] font-bold">
                          <button
                            type="button"
                            onClick={() => setDiscountMode('amount')}
                            className={`px-1.5 py-0.5 ${discountMode === 'amount' ? 'bg-slate-900 text-white' : 'bg-white text-slate-500'}`}
                          >
                            {formatCurrencyCode(draft.currency)}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDiscountMode('percent')}
                            className={`px-1.5 py-0.5 ${discountMode === 'percent' ? 'bg-slate-900 text-white' : 'bg-white text-slate-500'}`}
                          >
                            %
                          </button>
                        </div>
                      </div>
                      {discountMode === 'amount' ? (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          dir="ltr"
                          placeholder="0"
                          value={draft.discount === 0 ? '' : draft.discount}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => setDraft({ ...draft, discount: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-full px-2.5 py-2 font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                        />
                      ) : (
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          dir="ltr"
                          value={discountPercent === 0 ? '' : discountPercent}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => setDiscountPercent(Math.max(0, Number(e.target.value) || 0))}
                          className="w-full px-2.5 py-2 font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                          placeholder="%"
                        />
                      )}
                    </div>

                    <label className="block">
                      <span className="block font-semibold text-slate-700 mb-1">
                        {isFr ? 'TVA (%)' : 'الضريبة (%)'}
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        dir="ltr"
                        placeholder="0"
                        value={draft.taxRate === 0 ? '' : draft.taxRate}
                        onWheel={(e) => e.currentTarget.blur()}
                        onChange={(e) => setDraft({ ...draft, taxRate: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full px-2.5 py-2 font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                      />
                    </label>

                    <label className="block col-span-2 sm:col-span-1">
                      <span className="block font-semibold text-slate-700 mb-1">
                        {isFr ? 'Devise' : 'العملة'}
                      </span>
                      <select
                        value={draft.currency}
                        onChange={(e) => setDraft({ ...draft, currency: e.target.value as CurrencyCode })}
                        className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:bg-white focus:outline-none focus:border-slate-900"
                      >
                        {ALLOWED_CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c === 'DZD' ? 'DA (DZD)' : c}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Acompte % quick selector */}
                  <div className="space-y-1.5">
                    <span className="block font-semibold text-slate-700">
                      {isFr ? 'Acompte demandé à la commande' : 'التسبيق المطلوب عند التأكيد'}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[0, 30, 50, 100].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => applyAcompte(pct)}
                          className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                            acomptePct === pct
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {pct === 0 ? (isFr ? 'Aucun' : 'بدون') : `${pct}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Live Summary Card */}
                <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-1.5">
                  <div className="flex justify-between text-slate-600">
                    <span>{isFr ? 'Sous-total HT' : 'المجموع قبل الخصم'}</span>
                    <span dir="ltr" className="font-mono tabular-nums">
                      {formatMoney(draftTotals.subtotal, draft.currency)}
                    </span>
                  </div>
                  {draftTotals.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>{isFr ? 'Remise' : 'الخصم'}</span>
                      <span dir="ltr" className="font-mono tabular-nums">
                        −{formatMoney(draftTotals.discountAmount, draft.currency)}
                      </span>
                    </div>
                  )}
                  {draft.taxRate > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>{isFr ? `TVA (${draft.taxRate}%)` : `الضريبة (${draft.taxRate}%)`}</span>
                      <span dir="ltr" className="font-mono tabular-nums">
                        {formatMoney(draftTotals.taxAmount, draft.currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-baseline pt-2 mt-1 border-t border-slate-300 font-bold text-slate-950">
                    <span>{isFr ? 'Total TTC' : 'المجموع النهائي'}</span>
                    <span dir="ltr" className="font-mono text-lg tabular-nums">
                      {formatMoney(draftTotals.total, draft.currency)}
                    </span>
                  </div>
                  {acomptePct > 0 && (
                    <div className="pt-1.5 border-t border-slate-200/80 text-[11px] space-y-0.5 text-slate-600">
                      <div className="flex justify-between font-semibold">
                        <span>{isFr ? `Acompte (${acomptePct}%)` : `التسبيق (${acomptePct}%)`}</span>
                        <span dir="ltr" className="font-mono tabular-nums">
                          {formatMoney(draftTotals.acompteAmount, draft.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>{isFr ? 'Reste à payer' : 'الباقي عند التسليم'}</span>
                        <span dir="ltr" className="font-mono tabular-nums">
                          {formatMoney(draftTotals.remaining, draft.currency)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Section 5: Conditions builder & Notes */}
              <div className="space-y-2.5 pt-4 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">
                    {isFr ? 'Conditions commerciales & Notes (affichées sur le PDF)' : 'الشروط التجارية والملاحظات (تظهر في ملف PDF)'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PAYMENT_TERMS.map((item) => (
                    <button
                      key={item.fr}
                      type="button"
                      onClick={() =>
                        appendNoteLine(isFr ? item.fr : item.ar, isFr ? 'Paiement' : 'الدفع')
                      }
                      className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200"
                    >
                      + {isFr ? item.fr : item.ar}
                    </button>
                  ))}
                  {DELAY_TERMS.map((item) => (
                    <button
                      key={item.fr}
                      type="button"
                      onClick={() =>
                        appendNoteLine(isFr ? item.fr : item.ar, isFr ? 'Délai' : 'مدة الإنجاز')
                      }
                      className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200"
                    >
                      + {isFr ? item.fr : item.ar}
                    </button>
                  ))}
                  {WARRANTY_TERMS.map((item) => (
                    <button
                      key={item.fr}
                      type="button"
                      onClick={() =>
                        appendNoteLine(isFr ? item.fr : item.ar, isFr ? 'Garantie' : 'الضمان')
                      }
                      className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200"
                    >
                      + {isFr ? item.fr : item.ar}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  placeholder={
                    isFr
                      ? 'Ex: Acompte 50% à la commande. Garantie 6 mois pièces & main d’œuvre...'
                      : 'مثال: تسبيق 50% عند التأكيد، ضمان 6 أشهر على القطع واليد العاملة...'
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
                />
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isFr
                      ? 'Cliquez sur les boutons ci-dessus pour ajouter rapidement paiement, délai et garantie.'
                      : 'اضغط على الأزرار أعلاه لإدراج شروط الدفع، مدة الإنجاز والضمان تلقائياً.'}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-60"
              >
                {saving
                  ? isFr ? 'Enregistrement...' : 'جارٍ الحفظ...'
                  : isFr ? 'Enregistrer le devis' : 'حفظ عرض السعر'}
              </button>
            </div>
          </form>
        </div>
      )}

      {pdfQuote && (
        <QuoteReportModal
          quote={pdfQuote}
          business={business}
          uiLang={uiLang}
          onClose={() => setPdfQuote(null)}
        />
      )}
    </div>
  );
}
