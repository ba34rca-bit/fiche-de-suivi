import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { Check, Globe, MessageCircle, Phone, ShieldCheck, Wrench } from 'lucide-react';
import { db } from '../lib/firebase';
import { getStatusLabel } from '../lib/i18n';
import { buildWhatsAppUrl, formatMoney } from '../lib/validation';
import type { PublicTicketSnapshotData, TicketStatus, UiLang } from '../types';

interface PublicTrackingViewProps {
  token: string;
  uiLang: UiLang;
  onToggleUiLang: (lang: UiLang) => void;
  onExitToApp: () => void;
}

const STEPS: TicketStatus[] = [
  'received',
  'diagnosing',
  'waiting_parts',
  'in_progress',
  'ready',
  'delivered',
];

export function PublicTrackingView({
  token,
  uiLang,
  onToggleUiLang,
  onExitToApp,
}: PublicTrackingViewProps) {
  const isFr = uiLang === 'fr';
  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState<PublicTicketSnapshotData | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(false);
      try {
        const snap = await getDoc(doc(db, 'publicTickets', token));
        if (!cancelled) {
          if (snap.exists() && snap.data().publicEnabled === true) {
            setSnapshot(snap.data() as PublicTicketSnapshotData);
          } else {
            setSnapshot(null);
          }
        }
      } catch {
        if (!cancelled) {
          setError(true);
          setSnapshot(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const currentIdx = snapshot ? Math.max(0, STEPS.indexOf(snapshot.status)) : 0;
  const totalCost = Number(snapshot?.estimatedCost ?? 0);
  const depositPaid = Number(snapshot?.depositPaid ?? 0);
  const remainingBalance = Math.max(0, totalCost - depositPaid);
  const currency = snapshot?.currency || 'MAD';
  const accent = snapshot?.accentColor || '#0F172A';

  return (
    <div dir={isFr ? 'ltr' : 'rtl'} className="min-h-screen bg-[#F1F5F9] text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-5 h-16 flex items-center justify-between gap-4">
        <span className="font-display font-bold text-base text-slate-950 truncate">
          {snapshot?.companyName || (isFr ? 'Suivi d’intervention' : 'تتبّع حالة الجهاز')}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onToggleUiLang(isFr ? 'ar' : 'fr')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-lg whitespace-nowrap"
          >
            <Globe className="w-4 h-4" />
            {isFr ? 'العربية' : 'Français'}
          </button>
          <button
            type="button"
            onClick={onExitToApp}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
          >
            {isFr ? 'Espace pro' : 'لوحة الفني'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-start sm:items-center justify-center p-4 sm:p-8">
        {loading ? (
          <div className="w-8 h-8 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin my-16" />
        ) : error || !snapshot ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-3 shadow-xs">
            <Wrench className="w-9 h-9 text-slate-600 mx-auto" />
            <h1 className="text-lg font-bold text-slate-950">
              {isFr ? 'Lien de suivi indisponible' : 'رابط التتبّع غير متاح'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isFr
                ? 'Ce lien est introuvable ou a été désactivé par votre technicien.'
                : 'هذا الرابط غير موجود أو تم تعطيله من طرف الفني.'}
            </p>
            <button
              type="button"
              onClick={onExitToApp}
              className="mt-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl"
            >
              {isFr ? 'Retour à l’accueil' : 'العودة للرئيسية'}
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full overflow-hidden shadow-[0_12px_36px_-18px_rgba(15,23,42,0.22)]">
            {/* Crisp High-Contrast Header Band */}
            <div className="px-6 py-6 text-white" style={{ backgroundColor: accent }}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold tracking-wide text-white/90">
                    {snapshot.companyName}
                  </div>
                  <h1 className="text-2xl font-bold leading-snug mt-1 text-white">
                    {snapshot.deviceType}
                    {snapshot.deviceBrand ? ` · ${snapshot.deviceBrand}` : ''}
                  </h1>
                </div>
                <div
                  dir="ltr"
                  className="font-mono text-sm font-bold tabular-nums text-white bg-black/25 px-3 py-1.5 rounded-lg shrink-0"
                >
                  {snapshot.ticketNumber}
                </div>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* Current Status Summary */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-slate-200">
                <div>
                  <div className="text-xs font-semibold text-slate-600">
                    {isFr ? 'Statut actuel' : 'الحالة الحالية'}
                  </div>
                  <div className="text-2xl font-bold text-slate-950 mt-0.5 leading-tight">
                    {getStatusLabel(snapshot.status, uiLang)}
                  </div>
                </div>
                {snapshot.warrantyDays > 0 && (
                  <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
                    <ShieldCheck className="w-4.5 h-4.5 text-emerald-700" />
                    <span>
                      {isFr
                        ? `Garantie ${snapshot.warrantyDays} jours`
                        : `ضمان ${snapshot.warrantyDays} يوم`}
                    </span>
                  </div>
                )}
              </div>

              {/* High-Contrast Progress Timeline */}
              <ol className="space-y-1.5">
                {STEPS.map((step, idx) => {
                  const done = idx <= currentIdx;
                  const active = idx === currentIdx;
                  return (
                    <li
                      key={step}
                      className={`flex items-center gap-3.5 px-3 py-2 rounded-xl transition-colors ${
                        active ? 'bg-slate-100 border border-slate-200' : ''
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold border ${
                          active
                            ? 'bg-slate-950 text-white border-slate-950'
                            : done
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-600 border-slate-300'
                        }`}
                      >
                        {done ? <Check className="w-4 h-4 stroke-[2.5]" /> : idx + 1}
                      </span>
                      <span
                        className={`text-[15px] leading-snug ${
                          active
                            ? 'font-bold text-slate-950'
                            : done
                              ? 'font-semibold text-slate-800'
                              : 'font-medium text-slate-600'
                        }`}
                      >
                        {getStatusLabel(step, uiLang)}
                      </span>
                    </li>
                  );
                })}
              </ol>

              {/* Key Dates — clear, legible labels and bold mono values */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-slate-200">
                <div>
                  <div className="text-xs font-semibold text-slate-600">
                    {isFr ? 'Date de réception' : 'تاريخ الاستلام'}
                  </div>
                  <div
                    dir="ltr"
                    className="text-base font-mono font-bold text-slate-950 tabular-nums mt-1 rtl:text-right"
                  >
                    {snapshot.receivedDate}
                  </div>
                </div>
                {snapshot.dueDate && (
                  <div>
                    <div className="text-xs font-semibold text-slate-600">
                      {isFr ? 'Date prévue' : 'الموعد المتوقع'}
                    </div>
                    <div
                      dir="ltr"
                      className="text-base font-mono font-bold text-slate-950 tabular-nums mt-1 rtl:text-right"
                    >
                      {snapshot.dueDate}
                    </div>
                  </div>
                )}
                {snapshot.nextMaintenanceDate && (
                  <div>
                    <div className="text-xs font-semibold text-slate-600">
                      {isFr ? 'Prochain entretien' : 'الصيانة القادمة'}
                    </div>
                    <div
                      dir="ltr"
                      className="text-base font-mono font-bold text-slate-950 tabular-nums mt-1 rtl:text-right"
                    >
                      {snapshot.nextMaintenanceDate}
                    </div>
                  </div>
                )}
              </div>

              {/* Technical Summary */}
              {snapshot.serviceSummary && (
                <div className="pt-5 border-t border-slate-200">
                  <div className="text-xs font-semibold text-slate-700 mb-2">
                    {isFr ? 'Travaux et informations' : 'الأعمال والمعلومات التقنية'}
                  </div>
                  <p className="text-[15px] leading-relaxed font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                    {snapshot.serviceSummary}
                  </p>
                </div>
              )}

              {/* High-Contrast Service Price Breakdown */}
              {totalCost > 0 && (
                <div className="pt-5 border-t border-slate-200">
                  <div className="text-xs font-semibold text-slate-700 mb-2.5">
                    {isFr ? 'Tarif du service' : 'ثمن الخدمة'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-300 rounded-xl overflow-hidden divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-slate-200">
                    <div className="px-4 py-3.5 bg-white">
                      <div className="text-xs font-semibold text-slate-600">
                        {isFr ? 'Total' : 'المجموع'}
                      </div>
                      <div
                        dir="ltr"
                        className="text-lg font-mono font-bold text-slate-950 tabular-nums mt-1 rtl:text-right"
                      >
                        {formatMoney(totalCost, currency)}
                      </div>
                    </div>

                    <div className="px-4 py-3.5 bg-white">
                      <div className="text-xs font-semibold text-slate-600">
                        {isFr ? 'Payé' : 'المدفوع'}
                      </div>
                      <div
                        dir="ltr"
                        className={`text-lg font-mono font-bold tabular-nums mt-1 rtl:text-right ${
                          depositPaid > 0 ? 'text-emerald-700' : 'text-slate-700'
                        }`}
                      >
                        {formatMoney(depositPaid, currency)}
                      </div>
                    </div>

                    <div
                      className={`px-4 py-3.5 ${
                        remainingBalance > 0 ? 'bg-slate-900 text-white' : 'bg-emerald-50 text-emerald-900'
                      }`}
                    >
                      <div
                        className={`text-xs font-semibold ${
                          remainingBalance > 0 ? 'text-slate-200' : 'text-emerald-800'
                        }`}
                      >
                        {isFr ? 'Reste à payer' : 'الباقي'}
                      </div>
                      <div
                        dir="ltr"
                        className={`text-lg font-mono font-bold tabular-nums mt-1 rtl:text-right ${
                          remainingBalance > 0 ? 'text-white' : 'text-emerald-800'
                        }`}
                      >
                        {remainingBalance > 0
                          ? formatMoney(remainingBalance, currency)
                          : isFr
                            ? 'Réglé'
                            : 'خالص'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Direct Contact Actions */}
              {snapshot.companyPhone && (
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <a
                    href={`tel:${snapshot.companyPhone}`}
                    className="inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-semibold text-slate-950 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors"
                  >
                    <Phone className="w-4.5 h-4.5" />
                    {isFr ? 'Appeler' : 'اتصال'}
                  </a>
                  <a
                    href={buildWhatsAppUrl(
                      snapshot.companyPhone,
                      isFr
                        ? `Bonjour, je souhaite des informations sur mon appareil (Réf. ${snapshot.ticketNumber}).`
                        : `مرحباً، أود الاستفسار عن جهازي (المرجع ${snapshot.ticketNumber}).`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 transition-colors"
                  >
                    <MessageCircle className="w-4.5 h-4.5" />
                    WhatsApp
                  </a>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
