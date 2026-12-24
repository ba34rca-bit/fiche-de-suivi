import { type FormEvent, useMemo, useState } from 'react';
import {
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  HardHat,
  MessageCircle,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  buildTeamJoinUrl,
  buildWhatsAppUrl,
  extractLinkedTicketNumber,
  formatCurrencyCode,
  formatMoney,
  getLocalIsoDate,
} from '../lib/validation';
import type {
  CurrencyCode,
  ExpenseEntryRecord,
  ServiceTicketRecord,
  TeamMemberRecord,
  TeamMemberStatus,
  TechnicianCommissionType,
  TechnicianData,
  TechnicianRecord,
  UiLang,
} from '../types';

interface TechniciansViewProps {
  uiLang: UiLang;
  currency: CurrencyCode;
  companyName: string;
  technicians: TechnicianRecord[];
  teamMembers: TeamMemberRecord[];
  businessTechNames: string[];
  tickets: ServiceTicketRecord[];
  expenses: ExpenseEntryRecord[];
  onSaveTechnician: (data: Omit<TechnicianData, 'ownerId'>, existingId?: string) => Promise<void>;
  onDeleteTechnician: (tech: TechnicianRecord) => Promise<void>;
  onRecordPayout: (data: {
    date: string;
    category: 'charges';
    label: string;
    amount: number;
    currency: CurrencyCode;
    note: string;
  }) => Promise<void>;
  onCreateInvite: (email: string, technicianName: string) => Promise<string>;
  onUpdateInviteStatus: (member: TeamMemberRecord, status: TeamMemberStatus) => Promise<void>;
  onDeleteInvite: (member: TeamMemberRecord) => Promise<void>;
  onPreviewTechnician: (techName: string) => void;
}

type ActiveTab = 'commissions' | 'team';

interface TechFormState {
  id?: string;
  name: string;
  phone: string;
  email: string;
  specialty: string;
  commissionType: TechnicianCommissionType;
  commissionRate: number;
  active: boolean;
  notes: string;
}

const EMPTY_FORM: TechFormState = {
  name: '',
  phone: '',
  email: '',
  specialty: '',
  commissionType: 'percent_profit',
  commissionRate: 20,
  active: true,
  notes: '',
};

function normName(s: string): string {
  return (s || '').trim().toLowerCase();
}

export function TechniciansView({
  uiLang,
  currency,
  companyName,
  technicians,
  teamMembers,
  businessTechNames,
  tickets,
  expenses,
  onSaveTechnician,
  onDeleteTechnician,
  onRecordPayout,
  onCreateInvite,
  onUpdateInviteStatus,
  onDeleteInvite,
  onPreviewTechnician,
}: TechniciansViewProps) {
  const isFr = uiLang === 'fr';
  const today = getLocalIsoDate();
  const [tab, setTab] = useState<ActiveTab>('commissions');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => today.slice(0, 7));

  // Tech form modal
  const [showTechModal, setShowTechModal] = useState(false);
  const [techForm, setTechForm] = useState<TechFormState>(EMPTY_FORM);
  const [savingTech, setSavingTech] = useState(false);
  const [techFormError, setTechFormError] = useState('');

  // Payout modal
  const [payoutTarget, setPayoutTarget] = useState<{ tech: TechnicianRecord; amount: number } | null>(null);
  const [payoutAmount, setPayoutAmount] = useState<number>(0);
  const [payoutNote, setPayoutNote] = useState('');
  const [payingOut, setPayingOut] = useState(false);

  // Confirm delete modals
  const [confirmDeleteTech, setConfirmDeleteTech] = useState<TechnicianRecord | null>(null);
  const [confirmDeleteInvite, setConfirmDeleteInvite] = useState<TeamMemberRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Team invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteTechName, setInviteTechName] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteSuccess, setInviteSuccess] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Preview selection
  const [previewChoice, setPreviewChoice] = useState('');

  // Status banner
  const [banner, setBanner] = useState('');

  // Available technician names from business profile, tickets, and records
  const allKnownNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of technicians) {
      if (t.name.trim()) map.set(normName(t.name), t.name.trim());
    }
    for (const n of businessTechNames) {
      if (n.trim() && !map.has(normName(n))) map.set(normName(n), n.trim());
    }
    for (const tk of tickets) {
      if (tk.technicianName?.trim() && !map.has(normName(tk.technicianName))) {
        map.set(normName(tk.technicianName), tk.technicianName.trim());
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [technicians, businessTechNames, tickets]);

  // Names not yet created as TechnicianRecord
  const unimportedNames = useMemo(() => {
    const existing = new Set(technicians.map((t) => normName(t.name)));
    return allKnownNames.filter((n) => !existing.has(normName(n)));
  }, [allKnownNames, technicians]);

  // Ticket-linked parts cost map (matches FinancesView logic)
  const partsByTicket = useMemo(() => {
    const map = new Map<string, number>();
    for (const ex of expenses) {
      const ref = extractLinkedTicketNumber(ex.note || '');
      if (!ref) continue;
      map.set(ref, Number(((map.get(ref) ?? 0) + Number(ex.amount || 0)).toFixed(2)));
    }
    return map;
  }, [expenses]);

  // Compute commission stats per technician
  const techStats = useMemo(() => {
    const filterByMonth = Boolean(selectedMonth);
    const finishedTickets = tickets.filter((tk) => {
      if (tk.status !== 'delivered') return false;
      if (!filterByMonth) return true;
      return (tk.receivedDate || '').startsWith(selectedMonth);
    });

    const rows = technicians.map((tech) => {
      const key = normName(tech.name);
      const assigned = finishedTickets.filter((tk) => normName(tk.technicianName) === key);
      let revenue = 0;
      let partsCost = 0;
      for (const tk of assigned) {
        const billed = Number(tk.estimatedCost || 0);
        const ref = (tk.ticketNumber || '').toUpperCase();
        revenue += billed;
        partsCost += partsByTicket.get(ref) ?? 0;
      }
      const profit = Number((revenue - partsCost).toFixed(2));
      let commission = 0;
      if (tech.commissionType === 'percent_profit') {
        commission = Math.max(0, profit) * (tech.commissionRate / 100);
      } else if (tech.commissionType === 'percent_revenue') {
        commission = Math.max(0, revenue) * (tech.commissionRate / 100);
      } else {
        commission = assigned.length * tech.commissionRate;
      }
      commission = Number(commission.toFixed(2));

      return {
        tech,
        jobsCount: assigned.length,
        revenue: Number(revenue.toFixed(2)),
        partsCost: Number(partsCost.toFixed(2)),
        profit,
        commission,
      };
    });

    const totals = rows.reduce(
      (acc, r) => ({
        activeTechs: acc.activeTechs + (r.tech.active ? 1 : 0),
        jobs: acc.jobs + r.jobsCount,
        profit: Number((acc.profit + r.profit).toFixed(2)),
        commissions: Number((acc.commissions + r.commission).toFixed(2)),
      }),
      { activeTechs: 0, jobs: 0, profit: 0, commissions: 0 },
    );

    return { rows, totals };
  }, [technicians, tickets, partsByTicket, selectedMonth]);

  const formatRuleLabel = (tech: TechnicianRecord) => {
    if (tech.commissionType === 'percent_profit') {
      return isFr ? `${tech.commissionRate}% bénéfice net` : `${tech.commissionRate}% من صافي الفائدة`;
    }
    if (tech.commissionType === 'percent_revenue') {
      return isFr ? `${tech.commissionRate}% chiffre d’affaires` : `${tech.commissionRate}% من المبلغ الكلي`;
    }
    return isFr
      ? `${formatMoney(tech.commissionRate, currency)} / service`
      : `${formatMoney(tech.commissionRate, currency)} / خدمة`;
  };

  const openAddTech = () => {
    setTechForm(EMPTY_FORM);
    setTechFormError('');
    setShowTechModal(true);
  };

  const openEditTech = (tech: TechnicianRecord) => {
    setTechForm({
      id: tech.id,
      name: tech.name,
      phone: tech.phone,
      email: tech.email,
      specialty: tech.specialty,
      commissionType: tech.commissionType,
      commissionRate: tech.commissionRate,
      active: tech.active,
      notes: tech.notes,
    });
    setTechFormError('');
    setShowTechModal(true);
  };

  const handleTechSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!techForm.name.trim()) {
      setTechFormError(isFr ? 'Le nom du technicien est requis.' : 'يرجى إدخال اسم التقني.');
      return;
    }
    setSavingTech(true);
    setTechFormError('');
    try {
      await onSaveTechnician(
        {
          name: techForm.name.trim(),
          phone: techForm.phone.trim(),
          email: techForm.email.trim().toLowerCase(),
          specialty: techForm.specialty.trim(),
          commissionType: techForm.commissionType,
          commissionRate: Number(techForm.commissionRate) || 0,
          active: techForm.active,
          notes: techForm.notes.trim(),
        },
        techForm.id,
      );
      setShowTechModal(false);
      setBanner(
        techForm.id
          ? isFr
            ? 'Technicien mis à jour.'
            : 'تم تحديث بيانات التقني.'
          : isFr
            ? 'Technicien ajouté avec succès.'
            : 'تمت إضافة التقني بنجاح.',
      );
    } catch {
      setTechFormError(isFr ? 'Erreur lors de l’enregistrement.' : 'تعذّر حفظ بيانات التقني.');
    } finally {
      setSavingTech(false);
    }
  };

  const handleImportExistingNames = async () => {
    if (unimportedNames.length === 0) return;
    setBusyId('import');
    try {
      for (const name of unimportedNames) {
        await onSaveTechnician({
          name,
          phone: '',
          email: '',
          specialty: '',
          commissionType: 'percent_profit',
          commissionRate: 20,
          active: true,
          notes: '',
        });
      }
      setBanner(
        isFr
          ? `${unimportedNames.length} technicien(s) importé(s).`
          : `تم استيراد ${unimportedNames.length} تقني من القائمة الحالية.`,
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPayout = async (e: FormEvent) => {
    e.preventDefault();
    if (!payoutTarget || payoutAmount <= 0) return;
    setPayingOut(true);
    try {
      const periodLabel = selectedMonth || (isFr ? 'Global' : 'إجمالي');
      await onRecordPayout({
        date: today,
        category: 'charges',
        label: `${isFr ? 'Commission' : 'عمولة تقني'}: ${payoutTarget.tech.name} (${periodLabel})`.slice(0, 100),
        amount: Number(payoutAmount.toFixed(2)),
        currency,
        note: payoutNote.trim().slice(0, 200),
      });
      setPayoutTarget(null);
      setBanner(
        isFr
          ? `Commission de ${formatMoney(payoutAmount, currency)} enregistrée en caisse.`
          : `تم تسجيل دفع عمولة بقيمة ${formatMoney(payoutAmount, currency)} في الصندوق.`,
      );
    } finally {
      setPayingOut(false);
    }
  };

  const buildCommissionWhatsApp = (row: (typeof techStats.rows)[number]) => {
    const period = selectedMonth || (isFr ? 'Global' : 'كل الفترات');
    const message = isFr
      ? [
          `Bonjour ${row.tech.name},`,
          `Récapitulatif commissions (${period}) — ${companyName || 'ProAirsolutions'}`,
          `Services terminés : ${row.jobsCount}`,
          `Montant facturé : ${formatMoney(row.revenue, currency)}`,
          `Pièces utilisées : ${formatMoney(row.partsCost, currency)}`,
          `Bénéfice net : ${formatMoney(row.profit, currency)}`,
          `Commission (${formatRuleLabel(row.tech)}) : ${formatMoney(row.commission, currency)}`,
        ].join('\n')
      : [
          `مرحباً ${row.tech.name}،`,
          `ملخص العمولات (${period}) — ${companyName || 'ProAirsolutions'}`,
          `الخدمات المنتهية: ${row.jobsCount}`,
          `المبلغ الإجمالي: ${formatMoney(row.revenue, currency)}`,
          `قطع الغيار: ${formatMoney(row.partsCost, currency)}`,
          `صافي الفائدة: ${formatMoney(row.profit, currency)}`,
          `العمولة المستحقة (${formatRuleLabel(row.tech)}): ${formatMoney(row.commission, currency)}`,
        ].join('\n');
    return buildWhatsAppUrl(row.tech.phone, message);
  };

  const handleInviteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setInviteError(isFr ? 'Adresse e-mail Google invalide.' : 'يرجى إدخال بريد Google صحيح.');
      return;
    }
    if (!inviteTechName.trim()) {
      setInviteError(isFr ? 'Choisissez le nom du technicien.' : 'يرجى اختيار اسم التقني.');
      return;
    }
    setInviting(true);
    setInviteError('');
    setInviteSuccess('');
    try {
      const code = await onCreateInvite(cleanEmail, inviteTechName.trim());
      setInviteEmail('');
      setInviteSuccess(
        isFr
          ? `Invitation créée (${code}). Envoyez le lien au technicien.`
          : `تم إنشاء الدعوة بنجاح (${code}). يمكنك نسخ الرابط أو إرساله عبر واتساب.`,
      );
    } catch {
      setInviteError(isFr ? 'Impossible de créer l’invitation.' : 'تعذّر إنشاء رابط الدعوة.');
    } finally {
      setInviting(false);
    }
  };

  const copyInviteLink = async (code: string) => {
    const url = buildTeamJoinUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const buildInviteWhatsApp = (member: TeamMemberRecord) => {
    const url = buildTeamJoinUrl(member.inviteCode);
    const matchingTech = technicians.find((t) => normName(t.name) === normName(member.technicianName));
    const msg = isFr
      ? [
          `Bonjour ${member.technicianName},`,
          `Vous êtes invité(e) à rejoindre l’équipe ${companyName || 'ProAirsolutions'}.`,
          `Connectez-vous avec votre compte Google (${member.email}) via ce lien :`,
          url,
        ].join('\n')
      : [
          `مرحباً ${member.technicianName}،`,
          `تمت دعوتك للانضمام إلى فريق ${companyName || 'ProAirsolutions'} بصلاحية تقني.`,
          `ادخل بحسابك Google (${member.email}) عبر هذا الرابط:`,
          url,
        ].join('\n');
    return buildWhatsAppUrl(matchingTech?.phone || '', msg);
  };

  const statusBadge = (status: TeamMemberStatus) => {
    if (status === 'active') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" />
          {isFr ? 'Actif' : 'نشط'}
        </span>
      );
    }
    if (status === 'revoked') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
          <ShieldOff className="w-3 h-3" />
          {isFr ? 'Révoqué' : 'مسحوبة'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        {isFr ? 'En attente' : 'في انتظار الدخول'}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-950 flex items-center gap-2">
            <HardHat className="w-5 h-5 text-blue-700" />
            {isFr ? 'Techniciens, Commissions & Équipe' : 'إدارة التقنيين والعمولات والفريق'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isFr
              ? 'Calculez les commissions sur les services terminés et gérez les accès de votre équipe.'
              : 'احسب عمولات التقنيين على الخدمات المنتهية ووزّع الصلاحيات بين المدير والتقني.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {tab === 'commissions' && (
            <button
              type="button"
              onClick={openAddTech}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {isFr ? 'Ajouter un technicien' : 'إضافة تقني'}
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab('commissions')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors ${
            tab === 'commissions'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <HardHat className="w-3.5 h-3.5" />
          {isFr ? 'Techniciens & Commissions' : 'التقنيون والعمولات'}
        </button>
        <button
          type="button"
          onClick={() => setTab('team')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors ${
            tab === 'team'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          {isFr ? 'Équipe & Permissions' : 'الصلاحيات وفريق العمل'}
        </button>
      </div>

      {banner && (
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner('')} className="p-0.5 hover:bg-emerald-100 rounded">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {tab === 'commissions' ? (
        <div className="space-y-5">
          {/* Month filter & import suggestion */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200/90 rounded-2xl px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-700">{isFr ? 'Période :' : 'الفترة:'}</span>
              <input
                type="month"
                dir="ltr"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-slate-50"
              />
              <button
                type="button"
                onClick={() => setSelectedMonth('')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border ${
                  selectedMonth === ''
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {isFr ? 'Tout' : 'الكل'}
              </button>
            </div>

            {unimportedNames.length > 0 && (
              <button
                type="button"
                disabled={busyId === 'import'}
                onClick={() => void handleImportExistingNames()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60"
              >
                <Users className="w-3.5 h-3.5" />
                {isFr
                  ? `Importer ${unimportedNames.length} nom(s) existant(s)`
                  : `استيراد ${unimportedNames.length} اسم من القائمة الحالية`}
              </button>
            )}
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-[11px] font-medium text-slate-500">
                {isFr ? 'Techniciens actifs' : 'التقنيون النشطون'}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-950 mt-1">
                {techStats.totals.activeTechs}
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-[11px] font-medium text-slate-500">
                {isFr ? 'Services terminés' : 'الخدمات المنتهية'}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-950 mt-1">
                {techStats.totals.jobs}
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-[11px] font-medium text-slate-500">
                {isFr ? 'Bénéfice net (assigné)' : 'صافي فائدة المهام'}
              </div>
              <div dir="ltr" className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1 rtl:text-right">
                {formatMoney(techStats.totals.profit, currency)}
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-[11px] font-medium text-slate-500">
                {isFr ? 'Total commissions dues' : 'إجمالي العمولات المستحقة'}
              </div>
              <div dir="ltr" className="text-xl font-bold font-mono tabular-nums text-blue-700 mt-1 rtl:text-right">
                {formatMoney(techStats.totals.commissions, currency)}
              </div>
            </div>
          </div>

          {/* Empty State */}
          {techStats.rows.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-3">
              <HardHat className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                {isFr ? 'Aucun technicien enregistré.' : 'لم يتم إضافة أي تقني بعد.'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {isFr
                  ? 'Ajoutez vos techniciens et définissez leur pourcentage de commission pour suivre automatiquement ce que vous leur devez.'
                  : 'أضف تقنيي فريقك وحدّد نسبة العمولة ليحسب البرنامج مستحقات كل تقني تلقائياً من الخدمات المنتهية.'}
              </p>
              <button
                type="button"
                onClick={openAddTech}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl"
              >
                <Plus className="w-3.5 h-3.5" />
                {isFr ? 'Ajouter le premier technicien' : 'إضافة أول تقني'}
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {techStats.rows.map((row) => (
                  <div key={row.tech.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-950 truncate">{row.tech.name}</div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {row.tech.specialty || (isFr ? 'Technicien' : 'تقني')} · {formatRuleLabel(row.tech)}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
                          row.tech.active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {row.tech.active ? (isFr ? 'Actif' : 'نشط') : isFr ? 'Inactif' : 'موقوف'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-xl p-2.5 text-[11px]">
                      <div>
                        <div className="text-slate-500">{isFr ? 'Services' : 'الخدمات'}</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">{row.jobsCount}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">{isFr ? 'Bénéfice' : 'الفائدة'}</div>
                        <div dir="ltr" className="font-mono font-bold text-emerald-700 mt-0.5">
                          {formatMoney(row.profit, currency)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">{isFr ? 'Commission' : 'العمولة'}</div>
                        <div dir="ltr" className="font-mono font-bold text-blue-700 mt-0.5">
                          {formatMoney(row.commission, currency)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.commission > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayoutTarget({ tech: row.tech, amount: row.commission });
                            setPayoutAmount(row.commission);
                            setPayoutNote('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 rounded-lg"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          {isFr ? 'Payer' : 'دفع العمولة'}
                        </button>
                      )}
                      <a
                        href={buildCommissionWhatsApp(row)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WA
                      </a>
                      <button
                        type="button"
                        onClick={() => onPreviewTechnician(row.tech.name)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {isFr ? 'Aperçu' : 'معاينة'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditTech(row.tech)}
                        className="p-1.5 text-slate-600 border border-slate-200 rounded-lg"
                        aria-label={isFr ? 'Modifier' : 'تعديل'}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTech(row.tech)}
                        className="p-1.5 text-rose-700 bg-rose-50 border border-rose-200 rounded-lg"
                        aria-label={isFr ? 'Supprimer' : 'حذف'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-3 px-4 text-start font-semibold">{isFr ? 'Technicien' : 'التقني'}</th>
                      <th className="py-3 px-3 text-start font-semibold">{isFr ? 'Règle' : 'نسبة العمولة'}</th>
                      <th className="py-3 px-3 text-center font-semibold">{isFr ? 'Terminés' : 'منتهية'}</th>
                      <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Facturé' : 'الإجمالي'}</th>
                      <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Pièces' : 'القطع'}</th>
                      <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Bénéfice net' : 'صافي الفائدة'}</th>
                      <th className="py-3 px-3 text-end font-semibold">{isFr ? 'Commission' : 'العمولة'}</th>
                      <th className="py-3 px-4 text-end font-semibold">{isFr ? 'Actions' : 'إجراءات'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {techStats.rows.map((row) => (
                      <tr key={row.tech.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-950">{row.tech.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.tech.specialty || '—'}
                            {row.tech.phone ? ` · ${row.tech.phone}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-slate-700 font-medium">
                          {formatRuleLabel(row.tech)}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">
                          {row.jobsCount}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatMoney(row.revenue, currency)}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono tabular-nums text-rose-700 whitespace-nowrap">
                          {formatMoney(row.partsCost, currency)}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono font-bold tabular-nums text-emerald-700 whitespace-nowrap">
                          {formatMoney(row.profit, currency)}
                        </td>
                        <td dir="ltr" className="py-3 px-3 text-end font-mono font-bold tabular-nums text-blue-700 whitespace-nowrap">
                          {formatMoney(row.commission, currency)}
                        </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {row.commission > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayoutTarget({ tech: row.tech, amount: row.commission });
                                  setPayoutAmount(row.commission);
                                  setPayoutNote('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                                {isFr ? 'Payer' : 'دفع'}
                              </button>
                            )}
                            <a
                              href={buildCommissionWhatsApp(row)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                              title={isFr ? 'Envoyer par WhatsApp' : 'إرسال عبر واتساب'}
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => onPreviewTechnician(row.tech.name)}
                              className="p-1.5 text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                              title={isFr ? 'Aperçu vue technicien' : 'معاينة واجهة التقني'}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditTech(row.tech)}
                              className="p-1.5 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100"
                              title={isFr ? 'Modifier' : 'تعديل'}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTech(row.tech)}
                              className="p-1.5 text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                              title={isFr ? 'Supprimer' : 'حذف'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Role Explanation & Instant Manager Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-950">
                <ShieldCheck className="w-4.5 h-4.5 text-blue-700" />
                {isFr ? 'Rôles : Directeur / Technicien' : 'نظام الصلاحيات: مدير / تقني'}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isFr
                  ? 'Le compte Technicien voit uniquement ses propres fiches, ses rendez-vous et le scanner QR. Il peut mettre à jour le statut et le constat, mais n’accède jamais à la caisse, aux dépenses, aux fournisseurs ni aux paramètres.'
                  : 'حساب التقني يرى فقط التذاكر والمواعيد الموكلة إليه وماسح QR، ويمكنه تحديث الحالة والمعاينة. أما الصندوق، المصاريف، الموردون، المخزون، العقود والإعدادات فتبقى حصرية للمدير.'}
              </p>
            </div>

            <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-blue-950">
                <Eye className="w-4.5 h-4.5 text-blue-700" />
                {isFr ? 'Tester la vue Technicien' : 'معاينة واجهة التقني فوراً'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={previewChoice}
                  onChange={(e) => setPreviewChoice(e.target.value)}
                  className="flex-1 min-w-[160px] px-3 py-2 text-xs bg-white border border-blue-200 rounded-xl"
                >
                  <option value="">{isFr ? '— Choisir un technicien —' : '— اختر اسم تقني —'}</option>
                  {allKnownNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!previewChoice}
                  onClick={() => previewChoice && onPreviewTechnician(previewChoice)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl disabled:opacity-50 whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {isFr ? 'Activer l’aperçu' : 'تشغيل المعاينة'}
                </button>
              </div>
            </div>
          </div>

          {/* Invite Form */}
          <form
            onSubmit={handleInviteSubmit}
            className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-slate-950">
              <UserPlus className="w-4.5 h-4.5 text-slate-700" />
              {isFr ? 'Inviter un technicien (compte Google)' : 'دعوة تقني جديد (بحساب Google)'}
            </div>

            {inviteError && (
              <div className="px-3 py-2 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
                {inviteError}
              </div>
            )}
            {inviteSuccess && (
              <div className="px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                {inviteSuccess}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="email"
                dir="ltr"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="technicien@gmail.com"
                className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:border-slate-900"
              />
              <input
                type="text"
                list="proair-tech-names"
                value={inviteTechName}
                onChange={(e) => setInviteTechName(e.target.value)}
                placeholder={isFr ? 'Nom exact du technicien' : 'الاسم المطابق في البطاقات'}
                className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:border-slate-900"
              />
              <datalist id="proair-tech-names">
                {allKnownNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
              <button
                type="submit"
                disabled={inviting}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl disabled:opacity-60"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {inviting ? '...' : isFr ? 'Créer le lien d’accès' : 'إنشاء رابط الدعوة'}
              </button>
            </div>
          </form>

          {/* Team Invites List */}
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-950">
                {isFr ? 'Membres & invitations' : 'الأعضاء والدعوات المرسلة'}
              </h3>
              <span className="text-xs font-mono text-slate-500">{teamMembers.length}</span>
            </div>

            {teamMembers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {isFr
                  ? 'Aucune invitation créée pour le moment.'
                  : 'لم يتم إنشاء أي دعوة لتقني بعد.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {teamMembers.map((m) => (
                  <div
                    key={m.inviteCode}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-950">{m.technicianName}</span>
                        {statusBadge(m.status)}
                      </div>
                      <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2">
                        <span dir="ltr" className="font-mono">{m.email}</span>
                        <span>·</span>
                        <span dir="ltr" className="font-mono text-slate-400">{m.inviteCode}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void copyInviteLink(m.inviteCode)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                      >
                        {copiedCode === m.inviteCode ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedCode === m.inviteCode
                          ? isFr
                            ? 'Copié'
                            : 'تم النسخ'
                          : isFr
                            ? 'Copier lien'
                            : 'نسخ الرابط'}
                      </button>
                      <a
                        href={buildInviteWhatsApp(m)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WA
                      </a>
                      {m.status === 'revoked' ? (
                        <button
                          type="button"
                          onClick={() => void onUpdateInviteStatus(m, m.memberUid ? 'active' : 'invited')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          {isFr ? 'Réactiver' : 'تفعيل'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void onUpdateInviteStatus(m, 'revoked')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg"
                        >
                          <ShieldOff className="w-3.5 h-3.5" />
                          {isFr ? 'Révoquer' : 'إيقاف'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteInvite(m)}
                        className="p-1.5 text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                        aria-label={isFr ? 'Supprimer' : 'حذف'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Technician Modal */}
      {showTechModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <form
            onSubmit={handleTechSubmit}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-950">
                {techForm.id
                  ? isFr
                    ? 'Modifier le technicien'
                    : 'تعديل بيانات التقني'
                  : isFr
                    ? 'Nouveau technicien'
                    : 'إضافة تقني جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setShowTechModal(false)}
                className="p-1 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {techFormError && (
                <div className="px-3 py-2 text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
                  {techFormError}
                </div>
              )}
              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr ? 'Nom complet *' : 'الاسم الكامل *'}
                </span>
                <input
                  type="text"
                  required
                  value={techForm.name}
                  onChange={(e) => setTechForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Téléphone' : 'الهاتف'}
                  </span>
                  <input
                    type="tel"
                    dir="ltr"
                    value={techForm.phone}
                    onChange={(e) => setTechForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Spécialité' : 'التخصص'}
                  </span>
                  <input
                    type="text"
                    value={techForm.specialty}
                    onChange={(e) => setTechForm((p) => ({ ...p, specialty: e.target.value }))}
                    placeholder={isFr ? 'Clim, Froid...' : 'تكييف، تبريد...'}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
              </div>
              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr ? 'E-mail Google (optionnel)' : 'بريد Google (اختياري)'}
                </span>
                <input
                  type="email"
                  dir="ltr"
                  value={techForm.email}
                  onChange={(e) => setTechForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {isFr ? 'Mode de commission' : 'طريقة حساب العمولة'}
                  </span>
                  <select
                    value={techForm.commissionType}
                    onChange={(e) =>
                      setTechForm((p) => ({
                        ...p,
                        commissionType: e.target.value as TechnicianCommissionType,
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="percent_profit">
                      {isFr ? '% bénéfice net' : '% من صافي الفائدة'}
                    </option>
                    <option value="percent_revenue">
                      {isFr ? '% chiffre d’affaires' : '% من المبلغ الكلي'}
                    </option>
                    <option value="fixed">
                      {isFr ? `Fixe (${formatCurrencyCode(currency)})` : `مبلغ ثابت (${formatCurrencyCode(currency)})`}
                    </option>
                  </select>
                </label>
                <label className="block">
                  <span className="block font-medium text-slate-600 mb-1">
                    {techForm.commissionType === 'fixed'
                      ? isFr
                        ? `Montant (${formatCurrencyCode(currency)})`
                        : `المبلغ (${formatCurrencyCode(currency)})`
                      : isFr
                        ? 'Taux (%)'
                        : 'النسبة (%)'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={techForm.commissionType === 'fixed' ? 1000000 : 100}
                    step="any"
                    dir="ltr"
                    value={techForm.commissionRate}
                    onChange={(e) =>
                      setTechForm((p) => ({ ...p, commissionRate: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    className="w-full px-3 py-2 font-mono font-bold border border-slate-200 rounded-lg"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={techForm.active}
                  onChange={(e) => setTechForm((p) => ({ ...p, active: e.target.checked }))}
                  className="rounded border-slate-300"
                />
                <span className="font-medium text-slate-700">
                  {isFr ? 'Technicien actif' : 'تقني نشط'}
                </span>
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTechModal(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={savingTech}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {savingTech ? '...' : isFr ? 'Enregistrer' : 'حفظ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payout Modal */}
      {payoutTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <form
            onSubmit={handleConfirmPayout}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-950">
                {isFr ? 'Enregistrer un paiement de commission' : 'تسجيل دفع عمولة تقني'}
              </h3>
              <button
                type="button"
                onClick={() => setPayoutTarget(null)}
                className="p-1 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                {payoutTarget.tech.name} —{' '}
                <span className="font-semibold text-slate-900">
                  {isFr ? 'sera déduit de Finances & Caisse.' : 'سيُخصم من الصندوق والمالية تلقائياً.'}
                </span>
              </p>
              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr
                    ? `Montant (${formatCurrencyCode(currency)})`
                    : `المبلغ (${formatCurrencyCode(currency)})`}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 font-mono font-bold border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="block font-medium text-slate-600 mb-1">
                  {isFr ? 'Note (optionnel)' : 'ملاحظة (اختياري)'}
                </span>
                <input
                  type="text"
                  value={payoutNote}
                  onChange={(e) => setPayoutNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayoutTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="submit"
                disabled={payingOut || payoutAmount <= 0}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
              >
                {payingOut ? '...' : isFr ? 'Confirmer le paiement' : 'تأكيد الدفع'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Technician Confirmation */}
      {confirmDeleteTech && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-950">
              {isFr ? 'Supprimer ce technicien ?' : 'حذف هذا التقني؟'}
            </h3>
            <p className="text-xs text-slate-600">
              {isFr
                ? `« ${confirmDeleteTech.name} » sera retiré de la liste des commissions. Ses fiches resteront intactes.`
                : `سيتم حذف « ${confirmDeleteTech.name} » من قائمة التقنيين والعمولات، مع بقاء بطاقاته محفوظة.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTech(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteTech;
                  setConfirmDeleteTech(null);
                  await onDeleteTechnician(target);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700"
              >
                {isFr ? 'Supprimer' : 'تأكيد الحذف'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Invite Confirmation */}
      {confirmDeleteInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-950">
              {isFr ? 'Supprimer cette invitation ?' : 'حذف هذه الدعوة؟'}
            </h3>
            <p className="text-xs text-slate-600">
              {isFr
                ? `L’accès de ${confirmDeleteInvite.email} sera définitivement révoqué.`
                : `سيتم سحب صلاحية الدخول للحساب ${confirmDeleteInvite.email} نهائياً.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteInvite(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteInvite;
                  setConfirmDeleteInvite(null);
                  await onDeleteInvite(target);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700"
              >
                {isFr ? 'Supprimer' : 'تأكيد الحذف'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
