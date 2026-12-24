import { type ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Download,
  Eye,
  FileSignature,
  MessageCircle,
  Package,
  ShieldCheck,
  Truck,
  Upload,
  Wallet,
} from 'lucide-react';
import { type BackupMetaState, recordBackupCompleted } from '../lib/backupMeta';
import { getFriendlyWriteErrorMessage } from '../lib/firebase';
import {
  type BackupRestoreCounts,
  type FullBackupPayload,
  buildBackupFileName,
  buildFullBackupPayload,
  parseFullBackupPayload,
} from '../lib/googleDriveBackup';
import { CATEGORY_OPTIONS } from '../lib/presets';
import { buildFicheDeepLink, buildWhatsAppUrl, formatMoney, getLocalIsoDate } from '../lib/validation';
import { GoogleDriveBackupCard } from './GoogleDriveBackupCard';
import type {
  AppointmentRecord,
  BusinessProfileData,
  CurrencyCode,
  EquipmentCategory,
  ExpenseEntryRecord,
  InventoryItemRecord,
  MaintenanceContractRecord,
  QuoteRecord,
  ServiceTicketData,
  ServiceTicketRecord,
  SupplierPurchaseRecord,
  SupplierRecord,
  UiLang,
} from '../types';

interface RemindersStatsViewProps {
  tickets: ServiceTicketRecord[];
  business: BusinessProfileData;
  uiLang: UiLang;
  defaultCurrency: CurrencyCode;
  inventory?: InventoryItemRecord[];
  contracts?: MaintenanceContractRecord[];
  expenses?: ExpenseEntryRecord[];
  quotes?: QuoteRecord[];
  appointments?: AppointmentRecord[];
  suppliers?: SupplierRecord[];
  supplierPurchases?: SupplierPurchaseRecord[];
  onViewTicket: (ticket: ServiceTicketRecord) => void;
  onRestoreBackup: (items: ServiceTicketData[]) => Promise<number>;
  onRestoreFullBackup?: (payload: FullBackupPayload) => Promise<BackupRestoreCounts>;
  onBackupCompleted?: (meta: BackupMetaState) => void;
  onOpenStock?: () => void;
  onOpenContracts?: () => void;
  onOpenUnpaidSuppliers?: () => void;
  onCollectBalance?: (ticket: ServiceTicketRecord) => Promise<void>;
  onScheduleAppointment?: (ticket: ServiceTicketRecord) => void;
}

function diffDaysFromToday(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function addDaysToIso(dateStr: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + days);
  return getLocalIsoDate(d);
}

export function RemindersStatsView({
  tickets,
  business,
  uiLang,
  defaultCurrency,
  inventory = [],
  contracts = [],
  expenses = [],
  quotes = [],
  appointments = [],
  suppliers = [],
  supplierPurchases = [],
  onViewTicket,
  onRestoreBackup,
  onRestoreFullBackup,
  onBackupCompleted,
  onOpenStock,
  onOpenContracts,
  onOpenUnpaidSuppliers,
  onCollectBalance,
  onScheduleAppointment,
}: RemindersStatsViewProps) {
  const isFr = uiLang === 'fr';
  const todayIso = getLocalIsoDate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupStatus, setBackupStatus] = useState<string>('');
  const [restoring, setRestoring] = useState(false);

  const stats = useMemo(() => {
    const nowMonth = todayIso.slice(0, 7);
    const thisMonthCount = tickets.filter((t) => t.receivedDate?.startsWith(nowMonth)).length;
    const totalBilled = tickets.reduce((sum, t) => sum + (t.estimatedCost || 0), 0);
    const totalCollected = tickets.reduce((sum, t) => sum + Math.min(t.estimatedCost || 0, t.depositPaid || 0), 0);
    const totalDue = tickets.reduce(
      (sum, t) => sum + Math.max(0, (t.estimatedCost || 0) - (t.depositPaid || 0)),
      0,
    );

    const byCategory = new Map<EquipmentCategory, number>();
    const byGas = new Map<string, number>();

    for (const item of tickets) {
      byCategory.set(item.equipmentCategory, (byCategory.get(item.equipmentCategory) ?? 0) + 1);
      const gasKey = (item.refrigerantGas || '').trim().toUpperCase();
      if (gasKey) {
        byGas.set(gasKey, (byGas.get(gasKey) ?? 0) + 1);
      }
    }

    const categoryRows = CATEGORY_OPTIONS.map((cat) => ({
      key: cat.key,
      label: isFr ? cat.fr : cat.ar,
      count: byCategory.get(cat.key) ?? 0,
    }))
      .filter((row) => row.count > 0)
      .sort((a, b) => b.count - a.count);

    const gasRows = Array.from(byGas.entries())
      .map(([gas, count]) => ({ gas, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    return { thisMonthCount, totalBilled, totalCollected, totalDue, categoryRows, gasRows };
  }, [tickets, isFr]);

  const maintenanceDue = useMemo(() => {
    return tickets
      .filter((t) => Boolean(t.nextMaintenanceDate))
      .map((t) => ({ ticket: t, daysLeft: diffDaysFromToday(t.nextMaintenanceDate) }))
      .filter((item): item is { ticket: ServiceTicketRecord; daysLeft: number } => item.daysLeft !== null && item.daysLeft <= 45)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [tickets]);

  const activeWarranties = useMemo(() => {
    return tickets
      .filter((t) => t.warrantyDays > 0 && Boolean(t.receivedDate))
      .map((t) => {
        const endDate = addDaysToIso(t.receivedDate, t.warrantyDays);
        const daysLeft = diffDaysFromToday(endDate);
        return { ticket: t, endDate, daysLeft };
      })
      .filter((item): item is { ticket: ServiceTicketRecord; endDate: string; daysLeft: number } => item.daysLeft !== null && item.daysLeft >= 0)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 20);
  }, [tickets]);

  const lowStockItems = useMemo(
    () => inventory.filter((it) => it.quantity <= it.minThreshold),
    [inventory],
  );

  const contractsDueSoon = useMemo(() => {
    return contracts
      .filter((c) => c.status === 'active' && Boolean(c.nextVisitDate))
      .map((c) => ({ contract: c, daysLeft: diffDaysFromToday(c.nextVisitDate) }))
      .filter((x): x is { contract: MaintenanceContractRecord; daysLeft: number } => x.daysLeft !== null && x.daysLeft <= 30)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [contracts]);

  const clientDebts = useMemo(() => {
    const rows = tickets
      .filter((t) => t.status !== 'unrepairable')
      .map((t) => ({
        ticket: t,
        remaining: Math.max(0, Number(((t.estimatedCost || 0) - (t.depositPaid || 0)).toFixed(2))),
      }))
      .filter((row) => row.remaining > 0)
      .sort((a, b) => b.remaining - a.remaining);
    const total = rows.reduce((sum, r) => sum + r.remaining, 0);
    return { total, count: rows.length, rows: rows.slice(0, 12) };
  }, [tickets]);

  const supplierDebts = useMemo(() => {
    const rows = supplierPurchases
      .filter((p) => p.paymentStatus !== 'paid')
      .map((p) => ({
        purchase: p,
        remaining: Math.max(0, Number(((p.totalAmount || 0) - (p.paidAmount || 0)).toFixed(2))),
        overdue: Boolean(p.dueDate && p.dueDate < todayIso),
      }))
      .filter((row) => row.remaining > 0)
      .sort((a, b) => (a.purchase.dueDate || '9999').localeCompare(b.purchase.dueDate || '9999'));
    const total = rows.reduce((sum, r) => sum + r.remaining, 0);
    return { total, count: rows.length, rows: rows.slice(0, 12) };
  }, [supplierPurchases, todayIso]);

  const buildPayload = () =>
    buildFullBackupPayload({
      business,
      tickets,
      inventory,
      expenses,
      quotes,
      contracts,
      appointments,
      suppliers,
      supplierPurchases,
    });

  const handleExportJson = () => {
    const payload = buildPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildBackupFileName();
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    const nextMeta = recordBackupCompleted('json');
    onBackupCompleted?.(nextMeta);
    setBackupStatus(
      isFr
        ? `Sauvegarde complète v3 téléchargée (${tickets.length} fiches, ${inventory.length} articles, ${expenses.length} dépenses, ${suppliers.length} fournisseurs, ${supplierPurchases.length} achats).`
        : `تم تنزيل النسخة الاحتياطية الكاملة (${tickets.length} بطاقة، ${inventory.length} صنف مخزون، ${expenses.length} مصروف، ${suppliers.length} مورد، ${supplierPurchases.length} فاتورة شراء).`,
    );
  };

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoring(true);
    setBackupStatus('');
    try {
      let parsed: FullBackupPayload | null = null;
      try {
        const text = (await file.text()).replace(/^\uFEFF/, '');
        parsed = parseFullBackupPayload(JSON.parse(text));
      } catch {
        setBackupStatus(isFr ? 'Impossible de lire ce fichier JSON.' : 'تعذّر قراءة ملف JSON هذا.');
        return;
      }
      if (!parsed) {
        setBackupStatus(isFr ? 'Format de fichier JSON invalide.' : 'صيغة ملف النسخة الاحتياطية غير صالحة.');
        return;
      }
      if (onRestoreFullBackup) {
        const counts = await onRestoreFullBackup(parsed);
        const total =
          counts.tickets +
          counts.inventory +
          counts.expenses +
          counts.quotes +
          counts.contracts +
          counts.appointments +
          counts.suppliers +
          counts.supplierPurchases;
        setBackupStatus(
          total === 0
            ? isFr
              ? 'Aucune nouvelle donnée à restaurer (tous les éléments existaient déjà).'
              : 'لا توجد بيانات جديدة للاستعادة (جميع العناصر موجودة بالفعل).'
            : isFr
              ? `${total} élément(s) restauré(s) (${counts.tickets} fiches, ${counts.inventory} stock, ${counts.expenses} dépenses, ${counts.suppliers} fournisseurs). Doublons ignorés.`
              : `تمت استعادة ${total} عنصر (${counts.tickets} بطاقة، ${counts.inventory} مخزون، ${counts.expenses} مصروف، ${counts.suppliers} مورد) مع تجاهل المكررة.`,
        );
      } else {
        const added = await onRestoreBackup(parsed.tickets);
        setBackupStatus(
          isFr
            ? `${added} nouvelle(s) fiche(s) restaurée(s) (les doublons ont été ignorés).`
            : `تمت استعادة ${added} بطاقة جديدة (مع تجاهل المكررة).`,
        );
      }
    } catch (err) {
      setBackupStatus(getFriendlyWriteErrorMessage(err, uiLang));
    } finally {
      setRestoring(false);
    }
  };

  const buildDebtWhatsApp = (ticket: ServiceTicketRecord, remaining: number) => {
    const link = buildFicheDeepLink(ticket.ticketNumber);
    const formatted = formatMoney(remaining, ticket.currency);
    const message = isFr
      ? [
          `Bonjour ${ticket.clientName},`,
          `Rappel amiable concernant le solde restant de votre intervention : ${ticket.deviceType}${ticket.deviceBrand ? ` (${ticket.deviceBrand})` : ''}.`,
          `Réf. Fiche : ${ticket.ticketNumber}`,
          `Montant restant : ${formatted}`,
          business.companyName ? `— ${business.companyName}${business.phone ? ` · ${business.phone}` : ''}` : '',
          `Lien : ${link}`,
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `مرحباً ${ticket.clientName}،`,
          `تذكير ودي بخصوص المبلغ المتبقي لعملية الصيانة: ${ticket.deviceType}${ticket.deviceBrand ? ` (${ticket.deviceBrand})` : ''}.`,
          `رقم البطاقة: ${ticket.ticketNumber}`,
          `المبلغ المتبقي: ${formatted}`,
          business.companyName ? `— ${business.companyName}${business.phone ? ` · ${business.phone}` : ''}` : '',
        ]
          .filter(Boolean)
          .join('\n');
    return buildWhatsAppUrl(ticket.clientPhone, message);
  };

  const buildReminderWhatsApp = (ticket: ServiceTicketRecord) => {
    const link = buildFicheDeepLink(ticket.ticketNumber);
    const message = isFr
      ? [
          `Bonjour ${ticket.clientName},`,
          `Rappel d’entretien périodique pour votre appareil : ${ticket.deviceType}${ticket.deviceBrand ? ` (${ticket.deviceBrand})` : ''}.`,
          `Réf. Fiche : ${ticket.ticketNumber}`,
          `Date prévue : ${ticket.nextMaintenanceDate}`,
          business.companyName ? `— ${business.companyName}${business.phone ? ` · ${business.phone}` : ''}` : '',
          `Lien : ${link}`,
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `مرحباً ${ticket.clientName}،`,
          `تذكير بموعد الصيانة الدورية للجهاز: ${ticket.deviceType}${ticket.deviceBrand ? ` (${ticket.deviceBrand})` : ''}.`,
          `رقم البطاقة: ${ticket.ticketNumber}`,
          `التاريخ المحدد: ${ticket.nextMaintenanceDate}`,
          business.companyName ? `— ${business.companyName}${business.phone ? ` · ${business.phone}` : ''}` : '',
        ]
          .filter(Boolean)
          .join('\n');
    return buildWhatsAppUrl(ticket.clientPhone, message);
  };

  const maxCat = Math.max(1, ...stats.categoryRows.map((r) => r.count));
  const maxGas = Math.max(1, ...stats.gasRows.map((r) => r.count));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {isFr ? 'Rappels, Statistiques & Sauvegarde' : 'التذكيرات والإحصائيات والنسخ الاحتياطي'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isFr
              ? 'Suivez vos entretiens à venir, vos garanties actives et sauvegardez votre archive.'
              : 'تابع مواعيد الصيانة القادمة والضمانات النشطة واحفظ نسخة احتياطية من أرشيفك.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {isFr ? 'Sauvegarde JSON' : 'نسخة احتياطية JSON'}
          </button>
          <button
            type="button"
            disabled={restoring}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {restoring ? (isFr ? 'Import...' : 'جارٍ الاستعادة...') : isFr ? 'Restaurer JSON' : 'استعادة نسخة'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportJson}
            className="hidden"
          />
        </div>
      </div>

      {backupStatus && (
        <div className="px-4 py-2.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
          {backupStatus}
        </div>
      )}

      {onRestoreFullBackup && (
        <GoogleDriveBackupCard
          uiLang={uiLang}
          buildPayload={buildPayload}
          onRestoreFullBackup={onRestoreFullBackup}
          onStatusMessage={setBackupStatus}
          onBackupCompleted={onBackupCompleted}
        />
      )}

      {/* Compact KPI Row */}
      <div className="bg-white border border-slate-200/90 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200/80 rtl:divide-x-reverse overflow-hidden">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">{isFr ? 'Fiches ce mois' : 'بطاقات هذا الشهر'}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-950 mt-1">
            {stats.thisMonthCount}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
            {isFr ? `Total : ${tickets.length}` : `الإجمالي: ${tickets.length}`}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">{isFr ? 'Total encaissé' : 'المبلغ المحصّل'}</div>
          <div dir="ltr" className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1 rtl:text-right">
            {formatMoney(stats.totalCollected, defaultCurrency)}
          </div>
          <div dir="ltr" className="text-xs text-slate-400 font-mono tabular-nums mt-0.5 rtl:text-right">
            {isFr ? 'Facturé :' : 'الإجمالي:'} {formatMoney(stats.totalBilled, defaultCurrency)}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">{isFr ? 'Reste à percevoir' : 'المبلغ المتبقي'}</div>
          <div dir="ltr" className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1 rtl:text-right">
            {formatMoney(stats.totalDue, defaultCurrency)}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">{isFr ? 'Entretiens ≤ 45j' : 'صيانات خلال 45 يوماً'}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-950 mt-1">
            {maintenanceDue.length}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
            {isFr ? `${activeWarranties.length} garanties actives` : `${activeWarranties.length} ضمان نشط`}
          </div>
        </div>
      </div>

      {/* Cross-module Operational Alerts (Stock & Contracts) */}
      {(lowStockItems.length > 0 || contractsDueSoon.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {lowStockItems.length > 0 && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <Package className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-950">
                    {isFr
                      ? `${lowStockItems.length} article(s) en seuil bas (Stock)`
                      : `${lowStockItems.length} أصناف وصلت للحد الأدنى في المخزون`}
                  </div>
                  <div className="text-[11px] text-amber-800 truncate mt-0.5">
                    {lowStockItems
                      .slice(0, 3)
                      .map((it) => `${it.name} (${it.quantity} ${it.unit})`)
                      .join(' · ')}
                  </div>
                </div>
              </div>
              {onOpenStock && (
                <button
                  type="button"
                  onClick={onOpenStock}
                  className="px-3 py-1.5 text-[11px] font-semibold text-amber-950 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap shrink-0"
                >
                  {isFr ? 'Réapprovisionner →' : 'المخزون ←'}
                </button>
              )}
            </div>
          )}
          {contractsDueSoon.length > 0 && (
            <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <FileSignature className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-blue-950">
                    {isFr
                      ? `${contractsDueSoon.length} visite(s) contrat sous 30j`
                      : `${contractsDueSoon.length} زيارة عقد صيانة خلال 30 يوماً`}
                  </div>
                  <div className="text-[11px] text-blue-800 truncate mt-0.5">
                    {contractsDueSoon
                      .slice(0, 3)
                      .map(({ contract }) => `${contract.clientName} (${contract.nextVisitDate})`)
                      .join(' · ')}
                  </div>
                </div>
              </div>
              {onOpenContracts && (
                <button
                  type="button"
                  onClick={onOpenContracts}
                  className="px-3 py-1.5 text-[11px] font-semibold text-blue-950 bg-white border border-blue-300 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0"
                >
                  {isFr ? 'Contrats →' : 'العقود ←'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Unified Debts & Due Follow-Up */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Wallet className="w-4 h-4 text-amber-700" />
              {isFr ? 'Créances clients (Restes à payer)' : 'ديون الزبائن (المبالغ المتبقية)'}
            </div>
            <span dir="ltr" className="text-xs font-mono font-bold text-amber-700 tabular-nums">
              {formatMoney(clientDebts.total, defaultCurrency)}
            </span>
          </div>

          {clientDebts.rows.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              {isFr ? 'Aucune créance client en attente.' : 'لا توجد ديون معلقة على الزبائن.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[340px] overflow-y-auto">
              {clientDebts.rows.map(({ ticket, remaining }) => (
                <div key={ticket.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span dir="ltr" className="font-mono font-bold text-blue-700 tabular-nums">
                        {ticket.ticketNumber}
                      </span>
                      <span className="font-semibold text-slate-900 truncate">{ticket.clientName}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {ticket.deviceType}
                      {ticket.deviceBrand ? ` · ${ticket.deviceBrand}` : ''}
                    </div>
                    <div dir="ltr" className="text-xs font-mono font-bold text-amber-700 tabular-nums mt-0.5 rtl:text-right">
                      {formatMoney(remaining, ticket.currency)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {ticket.clientPhone && (
                      <a
                        href={buildDebtWhatsApp(ticket, remaining)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                        title={isFr ? 'Rappel WhatsApp' : 'تذكير واتساب'}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WA
                      </a>
                    )}
                    {onCollectBalance && (
                      <button
                        type="button"
                        onClick={() => {
                          void onCollectBalance(ticket);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                        title={isFr ? 'Encaisser le solde' : 'تحصيل الباقي'}
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        {isFr ? 'Encaisser' : 'تحصيل'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onViewTicket(ticket)}
                      className="p-1.5 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                      aria-label={isFr ? 'Voir' : 'عرض'}
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Truck className="w-4 h-4 text-rose-700" />
              {isFr ? 'Dettes fournisseurs & échéances' : 'ديون الموردين والمستحقات'}
            </div>
            <span dir="ltr" className="text-xs font-mono font-bold text-rose-700 tabular-nums">
              {formatMoney(supplierDebts.total, defaultCurrency)}
            </span>
          </div>

          {supplierDebts.rows.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              {isFr ? 'Toutes les factures fournisseurs sont soldées.' : 'جميع فواتير الموردين مسددة بالكامل.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[340px] overflow-y-auto">
              {supplierDebts.rows.map(({ purchase, remaining, overdue }) => (
                <div key={purchase.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs">
                      {overdue && <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />}
                      <span className="font-semibold text-slate-900 truncate">{purchase.supplierName}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {purchase.partName}
                      {purchase.dueDate ? (
                        <span className={overdue ? ' text-rose-700 font-semibold font-mono' : ' font-mono'}>
                          {' '}
                          · {isFr ? 'Éch.' : 'استحقاق'} {purchase.dueDate}
                        </span>
                      ) : null}
                    </div>
                    <div dir="ltr" className="text-xs font-mono font-bold text-rose-700 tabular-nums mt-0.5 rtl:text-right">
                      {formatMoney(remaining, purchase.currency)}
                    </div>
                  </div>
                  {onOpenUnpaidSuppliers && (
                    <button
                      type="button"
                      onClick={onOpenUnpaidSuppliers}
                      className="px-2.5 py-1.5 text-[11px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 whitespace-nowrap shrink-0"
                    >
                      {isFr ? 'Payer / Gérer' : 'دفع / تسيير'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Reminders List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <CalendarClock className="w-4 h-4 text-blue-700" />
              {isFr ? 'Rappels d’entretien périodique' : 'تذكيرات الصيانة الدورية'}
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">{maintenanceDue.length}</span>
          </div>

          {maintenanceDue.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <CheckCircle2 className="w-6 h-6 text-emerald-600" />
              {isFr
                ? 'Aucun entretien en retard ou prévu dans les 45 prochains jours.'
                : 'لا توجد صيانات متأخرة أو مستحقة خلال الـ 45 يوماً القادمة.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[420px] overflow-y-auto">
              {maintenanceDue.map(({ ticket, daysLeft }) => {
                const overdue = daysLeft < 0;
                return (
                  <div key={ticket.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs">
                        {overdue && <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" />}
                        <span dir="ltr" className="font-mono font-bold text-blue-700 tabular-nums">
                          {ticket.ticketNumber}
                        </span>
                        <span className="font-semibold text-slate-900 truncate">{ticket.clientName}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {[ticket.deviceType, ticket.deviceBrand, ticket.capacity].filter(Boolean).join(' · ')}
                      </div>
                      <div
                        className={`text-[11px] font-mono tabular-nums mt-1 ${
                          overdue ? 'text-red-700 font-semibold' : daysLeft <= 7 ? 'text-amber-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {ticket.nextMaintenanceDate} ·{' '}
                        {overdue
                          ? isFr
                            ? `En retard de ${Math.abs(daysLeft)} j`
                            : `متأخر بـ ${Math.abs(daysLeft)} يوم`
                          : daysLeft === 0
                            ? isFr
                              ? "Aujourd'hui"
                              : 'اليوم'
                            : isFr
                              ? `Dans ${daysLeft} j`
                              : `بعد ${daysLeft} يوم`}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onScheduleAppointment && (
                        <button
                          type="button"
                          onClick={() => onScheduleAppointment(ticket)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                          title={isFr ? 'Planifier RDV' : 'برمجة موعد'}
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          {isFr ? 'RDV' : 'موعد'}
                        </button>
                      )}
                      <a
                        href={buildReminderWhatsApp(ticket)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        {isFr ? 'Rappel WA' : 'تذكير واتساب'}
                      </a>
                      <button
                        type="button"
                        onClick={() => onViewTicket(ticket)}
                        className="p-1.5 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                        aria-label={isFr ? 'Voir' : 'عرض'}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Active Warranties */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              {isFr ? 'Garanties actives' : 'الضمانات النشطة'}
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">{activeWarranties.length}</span>
          </div>

          {activeWarranties.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {isFr ? 'Aucune garantie active.' : 'لا توجد ضمانات نشطة حالياً.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[420px] overflow-y-auto">
              {activeWarranties.map(({ ticket, endDate, daysLeft }) => (
                <div key={ticket.id} className="p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      <span dir="ltr" className="font-mono text-blue-700 me-1.5">
                        {ticket.ticketNumber}
                      </span>
                      {ticket.clientName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                      {isFr ? `Fin : ${endDate}` : `ينتهي: ${endDate}`} ·{' '}
                      <span className={daysLeft <= 15 ? 'text-amber-700 font-semibold' : 'text-emerald-700'}>
                        {daysLeft} {isFr ? 'j restants' : 'يوم متبقي'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onViewTicket(ticket)}
                    className="p-1.5 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Category & Gas Distribution */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            {isFr ? 'Répartition par catégorie' : 'التوزيع حسب نوع الجهاز'}
          </h3>
          {stats.categoryRows.length === 0 ? (
            <p className="text-xs text-slate-500">{isFr ? 'Aucune donnée.' : 'لا توجد بيانات بعد.'}</p>
          ) : (
            <div className="space-y-2.5">
              {stats.categoryRows.map((row) => (
                <div key={row.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{row.label}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">{row.count}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-700 rounded-full"
                      style={{ width: `${Math.round((row.count / maxCat) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            {isFr ? 'Fluides frigorigènes fréquents' : 'أكثر أنواع الغاز استخداماً'}
          </h3>
          {stats.gasRows.length === 0 ? (
            <p className="text-xs text-slate-500">{isFr ? 'Aucun gaz renseigné.' : 'لم يُسجّل نوع غاز بعد.'}</p>
          ) : (
            <div className="space-y-2.5">
              {stats.gasRows.map((row) => (
                <div key={row.gas} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span dir="ltr" className="font-mono font-semibold text-slate-800">{row.gas}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">{row.count}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-800 rounded-full"
                      style={{ width: `${Math.round((row.count / maxGas) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
