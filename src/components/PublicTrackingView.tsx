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

  return (
    <div dir={isFr ? 'ltr' : 'rtl'} className="min-h-screen bg-[#F4F5F7] text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-5 h-14 flex items-center justify-between">
        <span className="font-display font-bold text-sm text-slate-950 truncate">
          {snapshot?.companyName || (isFr ? 'Suivi d’intervention' : 'تتبّع حالة الجهاز')}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onToggleUiLang(isFr ? 'ar' : 'fr')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
          >
            <Globe className="w-3.5 h-3.5" />
            {isFr ? 'العربية' : 'Français'}
          </button>
          <button
            type="button"
            onClick={onExitToApp}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg"
          >
            {isFr ? 'Espace pro' : 'لوحة الفني'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        {loading ? (
          <div className="w-7 h-7 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
        ) : error || !snapshot ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-3">
            <Wrench className="w-8 h-8 text-slate-400 mx-auto" />
            <h1 className="text-base font-bold text-slate-950">
              {isFr ? 'Lien de suivi indisponible' : 'رابط التتبّع غير متاح'}
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              {isFr
                ? 'Ce lien est introuvable ou a été désactivé par votre technicien.'
                : 'هذا الرابط غير موجود أو تم تعطيله من طرف الفني.'}
            </p>
            <button
              type="button"
              onClick={onExitToApp}
              className="mt-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl"
            >
              {isFr ? 'Retour à l’accueil' : 'العودة للرئيسية'}
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-2xl max-w-xl w-full overflow-hidden shadow-xs">
            <div
              className="px-6 py-5 text-white"
              style={{ backgroundColor: snapshot.accentColor || '#0F172A' }}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.16em] opacity-80">
                    {snapshot.companyName}
                  </div>
                  <h1 className="text-xl font-bold mt-1">
                    {snapshot.deviceType}
                    {snapshot.deviceBrand ? ` · ${snapshot.deviceBrand}` : ''}
                  </h1>
                </div>
                <div dir="ltr" className="font-mono text-xs font-bold bg-white/15 px-2.5 py-1 rounded-lg">
                  {snapshot.ticketNumber}
                </div>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* Current status summary */}
              <div className="flex items-center justify-between gap-3 pb-5 border-b border-slate-100">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                    {isFr ? 'Statut actuel' : 'الحالة الحالية'}
                  </div>
                  <div className="text-lg font-bold text-slate-950 mt-0.5">
                    {getStatusLabel(snapshot.status, uiLang)}
                  </div>
                </div>
                {snapshot.warrantyDays > 0 && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
                    <ShieldCheck className="w-4 h-4" />
                    {isFr ? `Garantie ${snapshot.warrantyDays}j` : `ضمان ${snapshot.warrantyDays} يوم`}
                  </div>
                )}
              </div>

              {/* Progress Timeline */}
              <ol className="space-y-3">
                {STEPS.map((step, idx) => {
                  const done = idx <= currentIdx;
                  const active = idx === currentIdx;
                  return (
                    <li key={step} className="flex items-center gap-3">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold border ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : done
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 text-slate-400 border-slate-200'
                        }`}
                      >
                        {done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                      </span>
                      <span
                        className={`text-sm ${
                          active
                            ? 'font-bold text-slate-950'
                            : done
                              ? 'font-medium text-slate-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {getStatusLabel(step, uiLang)}
                      </span>
                    </li>
                  );
                })}
              </ol>

              {/* Key dates */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-100 text-xs">
                <div>
                  <span className="text-slate-400 block">{isFr ? 'Reçu le' : 'تاريخ الاستلام'}</span>
                  <span dir="ltr" className="font-mono font-semibold text-slate-900">
                    {snapshot.receivedDate}
                  </span>
                </div>
                {snapshot.dueDate && (
                  <div>
                    <span className="text-slate-400 block">{isFr ? 'Prévu le' : 'الموعد المتوقع'}</span>
                    <span dir="ltr" className="font-mono font-semibold text-slate-900">
                      {snapshot.dueDate}
                    </span>
                  </div>
                )}
                {snapshot.nextMaintenanceDate && (
                  <div>
                    <span className="text-slate-400 block">{isFr ? 'Prochain entretien' : 'الصيانة القادمة'}</span>
                    <span dir="ltr" className="font-mono font-semibold text-slate-900">
                      {snapshot.nextMaintenanceDate}
                    </span>
                  </div>
                )}
              </div>

              {snapshot.serviceSummary && (
                <div className="pt-4 border-t border-slate-100 text-xs text-slate-600">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 mb-1">
                    {isFr ? 'Travaux / Informations' : 'ملاحظات تقنية'}
                  </div>
                  {snapshot.serviceSummary}
                </div>
              )}

              {/* Service price summary */}
              {Number(snapshot.estimatedCost ?? 0) > 0 && (() => {
                const total = Number(snapshot.estimatedCost ?? 0);
                const paid = Number(snapshot.depositPaid ?? 0);
                const remaining = Math.max(0, total - paid);
                const cur = snapshot.currency || 'MAD';
                return (
                  <div className="pt-4 border-t border-slate-100">
                    <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 mb-2">
                      {isFr ? 'Tarif du service' : 'ثمن الخدمة'}
                    </div>
                    <div className="grid grid-cols-3 divide-x rtl:divide-x-reverse divide-slate-200 border border-slate-200 rounded-xl bg-slate-50/70 overflow-hidden">
                      <div className="px-3 py-2.5">
                        <span className="block text-[10px] text-slate-500">
                          {isFr ? 'Total' : 'المجموع'}
                        </span>
                        <span
                          dir="ltr"
                          className="block text-xs sm:text-sm font-mono font-bold text-slate-950 tabular-nums mt-0.5 rtl:text-right"
                        >
                          {formatMoney(total, cur)}
                        </span>
                      </div>
                      <div className="px-3 py-2.5">
                        <span className="block text-[10px] text-slate-500">
                          {isFr ? 'Payé' : 'المدفوع'}
                        </span>
                        <span
                          dir="ltr"
                          className="block text-xs sm:text-sm font-mono font-semibold text-slate-800 tabular-nums mt-0.5 rtl:text-right"
                        >
                          {formatMoney(paid, cur)}
                        </span>
                      </div>
                      <div className="px-3 py-2.5">
                        <span className="block text-[10px] text-slate-500">
                          {isFr ? 'Reste' : 'الباقي'}
                        </span>
                        <span
                          dir="ltr"
                          className={`block text-xs sm:text-sm font-mono font-bold tabular-nums mt-0.5 rtl:text-right ${
                            remaining > 0 ? 'text-slate-950' : 'text-emerald-700'
                          }`}
                        >
                          {remaining > 0 ? formatMoney(remaining, cur) : isFr ? 'Réglé' : 'خالص'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {snapshot.companyPhone && (
                <div className="grid grid-cols-2 gap-2.5 pt-2">
                  <a
                    href={`tel:${snapshot.companyPhone}`}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-slate-900 bg-slate-100 rounded-xl hover:bg-slate-200"
                  >
                    <Phone className="w-4 h-4" />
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
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800"
                  >
                    <MessageCircle className="w-4 h-4" />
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
