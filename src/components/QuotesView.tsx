import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Copy,
  FileText,
  MessageCircle,
  Plus,
  Search,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { CATEGORY_OPTIONS } from '../lib/presets';
import {
  ALLOWED_CURRENCIES,
  ALLOWED_QUOTE_STATUSES,
  buildWhatsAppUrl,
  formatMoney,
  generateFallbackTicketNumber,
  sanitizeQuotePayload,
} from '../lib/validation';
import { buildQuoteWhatsAppMessage } from '../lib/whatsappTemplates';
import type {
  BusinessProfileData,
  CurrencyCode,
  EquipmentCategory,
  QuoteData,
  QuoteItem,
  QuoteRecord,
  QuoteStatus,
  UiLang,
} from '../types';
import { QuoteReportModal } from './QuoteReportModal';

interface QuotesViewProps {
  quotes: QuoteRecord[];
  business: BusinessProfileData;
  ownerId: string;
  currency: CurrencyCode;
  uiLang: UiLang;
  onSaveQuote: (data: QuoteData, existingId?: string) => Promise<void>;
  onDeleteQuote: (quote: QuoteRecord) => Promise<void>;
  onConvertQuoteToTicket: (quote: QuoteRecord) => Promise<void>;
}

const QUOTE_STATUS_LABEL: Record<QuoteStatus, { fr: string; ar: string; cls: string }> = {
  draft: { fr: 'Brouillon', ar: 'مسودة', cls: 'text-slate-600' },
  sent: { fr: 'Envoyé', ar: 'مُرسَل', cls: 'text-blue-700' },
  accepted: { fr: 'Accepté', ar: 'مقبول', cls: 'text-emerald-700' },
  rejected: { fr: 'Refusé', ar: 'مرفوض', cls: 'text-red-700' },
  converted: { fr: 'Converti', ar: 'محوّل لتذكرة', cls: 'text-slate-900 font-bold' },
};

function createEmptyQuoteDraft(ownerId: string, currency: CurrencyCode): QuoteData {
  const today = new Date();
  const valid = new Date(today);
  valid.setDate(valid.getDate() + 15);
  return {
    ownerId,
    quoteNumber: generateFallbackTicketNumber('DEV'),
    status: 'draft',
    issueDate: today.toISOString().slice(0, 10),
    validUntil: valid.toISOString().slice(0, 10),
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
  const [pdfQuote, setPdfQuote] = useState<QuoteRecord | null>(null);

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

  const openNew = () => {
    setEditingId(null);
    setDraft(createEmptyQuoteDraft(ownerId, currency));
  };

  const openEdit = (q: QuoteRecord) => {
    const { id, createdAt: _c, updatedAt: _u, ...rest } = q;
    setEditingId(id);
    setDraft({
      ...rest,
      items: rest.items.length > 0 ? rest.items.map((it) => ({ ...it })) : [{ label: '', qty: 1, unitPrice: 0 }],
    });
  };

  const duplicateQuote = (q: QuoteRecord) => {
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = q;
    setEditingId(null);
    setDraft({
      ...rest,
      quoteNumber: generateFallbackTicketNumber('DEV'),
      status: 'draft',
      issueDate: new Date().toISOString().slice(0, 10),
      convertedTicketNumber: '',
      items: rest.items.map((it) => ({ ...it })),
    });
  };

  const updateItem = (idx: number, patch: Partial<QuoteItem>) => {
    if (!draft) return;
    const next = draft.items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    setDraft({ ...draft, items: next });
  };

  const addItem = () => {
    if (!draft || draft.items.length >= 20) return;
    setDraft({ ...draft, items: [...draft.items, { label: '', qty: 1, unitPrice: 0 }] });
  };

  const removeItem = (idx: number) => {
    if (!draft) return;
    const next = draft.items.filter((_, i) => i !== idx);
    setDraft({ ...draft, items: next.length > 0 ? next : [{ label: '', qty: 1, unitPrice: 0 }] });
  };

  const draftTotals = useMemo(() => {
    if (!draft) return { subtotal: 0, taxAmount: 0, total: 0 };
    const subtotal = draft.items.reduce(
      (sum, it) => sum + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0),
      0,
    );
    const taxable = Math.max(0, subtotal - (Number(draft.discount) || 0));
    const taxAmount = taxable * ((Number(draft.taxRate) || 0) / 100);
    return { subtotal, taxAmount, total: taxable + taxAmount };
  }, [draft]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !draft.clientName.trim()) return;
    const clean = sanitizeQuotePayload({ ...draft, ownerId });
    setSaving(true);
    try {
      await onSaveQuote(clean, editingId ?? undefined);
      setDraft(null);
      setEditingId(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className={pdfQuote ? 'no-print space-y-5' : 'space-y-5'}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-950">
              {isFr ? 'Devis & Propositions' : 'عروض الأسعار (Devis)'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isFr
                ? 'Créez des devis PDF professionnels et convertissez-les en fiche de suivi en un clic.'
                : 'أنشئ عروض أسعار PDF احترافية وحوّلها إلى تذكرة عمل بضغطة زر.'}
            </p>
          </div>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {isFr ? 'Nouveau devis' : 'عرض سعر جديد'}
          </button>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
            <div className="text-xs text-slate-500">{isFr ? 'Total devis' : 'إجمالي العروض'}</div>
            <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-1">
              {kpis.totalCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
            <div className="text-xs text-slate-500">{isFr ? 'En attente' : 'قيد الانتظار'}</div>
            <div dir="ltr" className="font-mono text-xl font-bold text-slate-950 tabular-nums mt-1 rtl:text-right">
              {formatMoney(kpis.pendingTotal, currency)}
            </div>
          </div>
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
            <div className="text-xs text-slate-500">{isFr ? 'Acceptés / Signés' : 'مقبولة'}</div>
            <div dir="ltr" className="font-mono text-xl font-bold text-emerald-700 tabular-nums mt-1 rtl:text-right">
              {formatMoney(kpis.acceptedTotal, currency)}
            </div>
          </div>
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
            <div className="text-xs text-slate-500">{isFr ? 'Convertis en fiches' : 'محوّلة لتذاكر'}</div>
            <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-1">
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
              placeholder={isFr ? 'Rechercher devis, client, téléphone...' : 'بحث برقم العرض أو الزبون...'}
              className="w-full ps-9 pe-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as QuoteStatus | 'all')}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
          >
            <option value="all">{isFr ? 'Tous statuts' : 'كل الحالات'}</option>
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
          <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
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
                        <td className="py-3 px-3 max-w-[200px]">
                          <div className="truncate text-slate-700">
                            {q.deviceSummary || `${q.items.length} ${isFr ? 'ligne(s)' : 'بنود'}`}
                          </div>
                          {q.convertedTicketNumber && (
                            <div dir="ltr" className="font-mono text-[10px] text-emerald-700">
                              → {q.convertedTicketNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={`font-semibold ${QUOTE_STATUS_LABEL[q.status].cls}`}>
                            {isFr ? QUOTE_STATUS_LABEL[q.status].fr : QUOTE_STATUS_LABEL[q.status].ar}
                          </span>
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
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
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

      {/* Create / Edit Modal */}
      {draft && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[94vh] flex flex-col overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-bold text-slate-950">
                {editingId
                  ? isFr ? 'Modifier le devis' : 'تعديل عرض السعر'
                  : isFr ? 'Nouveau devis' : 'عرض سعر جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'N° Devis' : 'رقم العرض'}</span>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={draft.quoteNumber}
                    onChange={(e) => setDraft({ ...draft, quoteNumber: e.target.value.toUpperCase() })}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Statut' : 'الحالة'}</span>
                  <select
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value as QuoteStatus })}
                    className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
                  >
                    {ALLOWED_QUOTE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {isFr ? QUOTE_STATUS_LABEL[st].fr : QUOTE_STATUS_LABEL[st].ar}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Date' : 'التاريخ'}</span>
                  <input
                    type="date"
                    dir="ltr"
                    required
                    value={draft.issueDate}
                    onChange={(e) => setDraft({ ...draft, issueDate: e.target.value })}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Valable jusqu’au' : 'صالح حتى'}</span>
                  <input
                    type="date"
                    dir="ltr"
                    value={draft.validUntil}
                    onChange={(e) => setDraft({ ...draft, validUntil: e.target.value })}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Client *' : 'اسم الزبون *'}</span>
                  <input
                    type="text"
                    required
                    value={draft.clientName}
                    onChange={(e) => setDraft({ ...draft, clientName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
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
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Catégorie' : 'الفئة'}</span>
                  <select
                    value={draft.equipmentCategory}
                    onChange={(e) =>
                      setDraft({ ...draft, equipmentCategory: e.target.value as EquipmentCategory })
                    }
                    className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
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
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Objet / Appareil' : 'الموضوع / الجهاز'}</span>
                  <input
                    type="text"
                    value={draft.deviceSummary}
                    onChange={(e) => setDraft({ ...draft, deviceSummary: e.target.value })}
                    placeholder={isFr ? 'Ex: Installation 2 splits Samsung 12000 BTU' : 'مثال: تركيب مكيفين سامسونج...'}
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

              {/* Line items */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    {isFr ? 'Lignes du devis' : 'بنود العرض'}
                  </span>
                  <button
                    type="button"
                    onClick={addItem}
                    className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                  >
                    <Plus className="w-3 h-3" />
                    {isFr ? 'Ajouter une ligne' : 'إضافة بند'}
                  </button>
                </div>

                {draft.items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      required
                      value={item.label}
                      onChange={(e) => updateItem(idx, { label: e.target.value })}
                      placeholder={isFr ? 'Prestation ou pièce...' : 'وصف الخدمة أو القطعة...'}
                      className="col-span-6 px-2.5 py-2 border border-slate-200 rounded-lg"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      dir="ltr"
                      value={item.qty}
                      onChange={(e) => updateItem(idx, { qty: Number(e.target.value) || 0 })}
                      className="col-span-2 px-2 py-2 font-mono border border-slate-200 rounded-lg"
                      placeholder="Qté"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      dir="ltr"
                      value={item.unitPrice}
                      onChange={(e) => updateItem(idx, { unitPrice: Number(e.target.value) || 0 })}
                      className="col-span-3 px-2 py-2 font-mono border border-slate-200 rounded-lg"
                      placeholder="Prix"
                    />
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      className="col-span-1 flex items-center justify-center p-2 text-slate-400 hover:text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Totals inputs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Remise' : 'خصم'}</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    dir="ltr"
                    value={draft.discount}
                    onChange={(e) => setDraft({ ...draft, discount: Number(e.target.value) || 0 })}
                    className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">{isFr ? 'TVA (%)' : 'الضريبة (%)'}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    dir="ltr"
                    value={draft.taxRate}
                    onChange={(e) => setDraft({ ...draft, taxRate: Number(e.target.value) || 0 })}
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
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-col justify-end text-end">
                  <span className="text-[11px] text-slate-500">{isFr ? 'Total TTC' : 'المجموع النهائي'}</span>
                  <span dir="ltr" className="font-mono text-lg font-bold text-slate-950 tabular-nums">
                    {formatMoney(draftTotals.total, draft.currency)}
                  </span>
                </div>
              </div>

              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">{isFr ? 'Conditions / Notes' : 'شروط وملاحظات'}</span>
                <textarea
                  rows={2}
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  placeholder={isFr ? 'Ex: Acompte 50% à la commande, garantie 6 mois...' : 'مثال: تسبيق 50% عند التأكيد، ضمان 6 أشهر...'}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? (isFr ? 'Enregistrement...' : 'جارٍ الحفظ...') : isFr ? 'Enregistrer le devis' : 'حفظ عرض السعر'}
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
