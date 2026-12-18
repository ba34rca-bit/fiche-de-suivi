import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Globe,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { getStatusLabel } from '../lib/i18n';
import {
  addDaysToIsoDate,
  buildMapsHref,
  buildTelHref,
  buildWhatsAppUrl,
  formatMoney,
} from '../lib/validation';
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
      if (!/^[a-zA-Z0-9_-]{12,128}$/.test(token)) {
        if (!cancelled) {
          setSnapshot(null);
          setLoading(false);
        }
        return;
      }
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

  const isUnrepairable = snapshot?.status === 'unrepairable';
  const visibleSteps: TicketStatus[] = isUnrepairable
    ? ['received', 'diagnosing', 'unrepairable']
    : STEPS;
  const currentIdx = snapshot ? Math.max(0, visibleSteps.indexOf(snapshot.status)) : 0;
  const totalCost = Number(snapshot?.estimatedCost ?? 0);
  const depositPaid = Number(snapshot?.depositPaid ?? 0);
  const remainingBalance = Math.max(0, totalCost - depositPaid);
  const currency = snapshot?.currency || 'MAD';
  const accent = snapshot?.accentColor || '#0F172A';
  const warrantyEndDate =
    snapshot && snapshot.warrantyDays > 0
      ? addDaysToIsoDate(snapshot.receivedDate, snapshot.warrantyDays)
      : '';
  const todayIso = new Date().toISOString().slice(0, 10);
  const isWarrantyExpired = Boolean(warrantyEndDate && warrantyEndDate < todayIso);
  const workshopAddress = (snapshot?.companyAddress ?? '').trim();
  const workshopMapsHref = buildMapsHref(snapshot?.companyMapUrl ?? '', workshopAddress);

  return (
    <div dir={isFr ? 'ltr' : 'rtl'} className="min-h-screen bg-[#F1F5F9] text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 h-12 flex items-center justify-between gap-3">
        <span className="font-display font-bold text-sm text-slate-950 truncate">
          {snapshot?.companyName || (isFr ? 'Suivi d’intervention' : 'تتبّع حالة الجهاز')}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onToggleUiLang(isFr ? 'ar' : 'fr')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-lg whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5" />
            {isFr ? 'العربية' : 'Français'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-start sm:items-center justify-center p-3 sm:p-5">
        {loading ? (
          <div className="w-7 h-7 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin my-14" />
        ) : error || !snapshot ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-sm w-full text-center space-y-2.5 shadow-xs">
            <Wrench className="w-8 h-8 text-slate-600 mx-auto" />
            <h1 className="text-base font-bold text-slate-950">
              {isFr ? 'Lien de suivi indisponible' : 'رابط التتبّع غير متاح'}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isFr
                ? 'Ce lien est introuvable ou a été désactivé par votre technicien.'
                : 'هذا الرابط غير موجود أو تم تعطيله من طرف الفني.'}
            </p>
            <button
              type="button"
              onClick={onExitToApp}
              className="mt-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl"
            >
              {isFr ? 'Retour à l’accueil' : 'العودة للرئيسية'}
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full overflow-hidden shadow-[0_10px_28px_-14px_rgba(15,23,42,0.2)]">
            {/* Compact High-Contrast Header Band */}
            <div className="px-5 py-4 text-white" style={{ backgroundColor: accent }}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold tracking-wide text-white/90">
                    {snapshot.companyName}
                  </div>
                  <h1 className="text-lg font-bold leading-snug mt-0.5 text-white truncate">
                    {snapshot.deviceType}
                    {snapshot.deviceBrand ? ` · ${snapshot.deviceBrand}` : ''}
                  </h1>
                </div>
                <div
                  dir="ltr"
                  className="font-mono text-xs font-bold tabular-nums text-white bg-black/25 px-2.5 py-1 rounded-lg shrink-0"
                >
                  {snapshot.ticketNumber}
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {/* Ready / Delivered Status Banner */}
              {snapshot.status === 'ready' && (
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-emerald-700 text-white">
                  <CheckCircle2 className="w-4.5 h-4.5 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-snug">
                      {isFr ? 'Votre appareil est prêt !' : 'جهازك جاهز للاستلام!'}
                    </div>
                    <div className="text-[11px] text-emerald-50 leading-snug mt-0.5">
                      {isFr
                        ? 'Vous pouvez passer le récupérer à l’atelier.'
                        : 'يمكنك الحضور إلى الورشة لاستلامه.'}
                    </div>
                  </div>
                </div>
              )}

              {snapshot.status === 'delivered' && (
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-slate-900 text-white">
                  <CheckCircle2 className="w-4.5 h-4.5 shrink-0 mt-0.5 text-emerald-400" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-snug">
                      {isFr ? 'Appareil livré' : 'تم التسليم بنجاح'}
                    </div>
                    <div className="text-[11px] text-slate-200 leading-snug mt-0.5">
                      {isFr
                        ? 'Merci pour votre confiance.'
                        : 'شكراً لثقتكم بخدماتنا.'}
                    </div>
                  </div>
                </div>
              )}

              {snapshot.status === 'unrepairable' && (
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-rose-700 text-white">
                  <AlertTriangle className="w-4.5 h-4.5 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-snug">
                      {isFr ? 'Appareil non réparable' : 'الجهاز غير قابل للتصليح'}
                    </div>
                    <div className="text-[11px] text-rose-50 leading-snug mt-0.5">
                      {isFr
                        ? 'Après diagnostic, cet appareil ne peut pas être réparé. Contactez l’atelier pour le récupérer.'
                        : 'بعد الفحص تبيّن أن الجهاز غير قابل للتصليح. يرجى التواصل مع الورشة لاستلامه.'}
                    </div>
                  </div>
                </div>
              )}

              {/* Current Status Summary */}
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3.5 border-b border-slate-200">
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">
                    {isFr ? 'Statut actuel' : 'الحالة الحالية'}
                  </div>
                  <div
                    className={`text-lg font-bold leading-tight mt-0.5 ${
                      isUnrepairable ? 'text-rose-700' : 'text-slate-950'
                    }`}
                  >
                    {getStatusLabel(snapshot.status, uiLang)}
                  </div>
                </div>
                {snapshot.warrantyDays > 0 && (
                  <div
                    className={`flex flex-col ${isFr ? 'items-end text-right' : 'items-start text-left'}`}
                  >
                    <div
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        isWarrantyExpired ? 'text-slate-600' : 'text-emerald-800'
                      }`}
                    >
                      <ShieldCheck
                        className={`w-4 h-4 ${
                          isWarrantyExpired ? 'text-slate-500' : 'text-emerald-700'
                        }`}
                      />
                      <span>
                        {isFr
                          ? `Garantie ${snapshot.warrantyDays} jours`
                          : `ضمان ${snapshot.warrantyDays} يوم`}
                      </span>
                    </div>
                    {warrantyEndDate && (
                      <div className="text-[11px] font-medium text-slate-700 mt-0.5">
                        {isWarrantyExpired
                          ? isFr
                            ? 'Expirée le '
                            : 'انتهى في '
                          : isFr
                            ? 'Jusqu’au '
                            : 'حتى '}
                        <span dir="ltr" className="font-mono font-bold tabular-nums text-slate-950">
                          {warrantyEndDate}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Optional Warranty Note & Justification */}
              {snapshot.warrantyDays > 0 && (snapshot.warrantyTerms ?? '').trim().length > 0 && (
                <div className="px-3 py-2 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs font-medium text-emerald-950 leading-snug">
                  {snapshot.warrantyTerms}
                </div>
              )}

              {/* Compact High-Contrast Progress Timeline */}
              <ol className="space-y-1">
                {visibleSteps.map((step, idx) => {
                  const done = idx <= currentIdx;
                  const active = idx === currentIdx;
                  const isUnrepStep = step === 'unrepairable';
                  return (
                    <li
                      key={step}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg transition-colors ${
                        active
                          ? isUnrepStep
                            ? 'bg-rose-50 border border-rose-200'
                            : 'bg-slate-100 border border-slate-200'
                          : ''
                      }`}
                    >
                      <span
                        className={`w-5.5 h-5.5 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold border ${
                          active
                            ? isUnrepStep
                              ? 'bg-rose-700 text-white border-rose-700'
                              : 'bg-slate-950 text-white border-slate-950'
                            : done
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-600 border-slate-300'
                        }`}
                      >
                        {isUnrepStep ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : done ? (
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <span
                        className={`text-sm leading-snug ${
                          active
                            ? isUnrepStep
                              ? 'font-bold text-rose-800'
                              : 'font-bold text-slate-950'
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

              {/* Key Dates */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3.5 border-t border-slate-200">
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">
                    {isFr ? 'Date de réception' : 'تاريخ الاستلام'}
                  </div>
                  <div
                    dir="ltr"
                    className="text-sm font-mono font-bold text-slate-950 tabular-nums mt-0.5 rtl:text-right"
                  >
                    {snapshot.receivedDate}
                  </div>
                </div>
                {snapshot.dueDate && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600">
                      {isFr ? 'Date prévue' : 'الموعد المتوقع'}
                    </div>
                    <div
                      dir="ltr"
                      className="text-sm font-mono font-bold text-slate-950 tabular-nums mt-0.5 rtl:text-right"
                    >
                      {snapshot.dueDate}
                    </div>
                  </div>
                )}
                {snapshot.nextMaintenanceDate && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600">
                      {isFr ? 'Prochain entretien' : 'الصيانة القادمة'}
                    </div>
                    <div
                      dir="ltr"
                      className="text-sm font-mono font-bold text-slate-950 tabular-nums mt-0.5 rtl:text-right"
                    >
                      {snapshot.nextMaintenanceDate}
                    </div>
                  </div>
                )}
              </div>

              {/* Constat / Diagnostic */}
              {(snapshot.constat ?? '').trim().length > 0 && (
                <div className="pt-3.5 border-t border-slate-200">
                  <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
                    {isFr ? 'Constat / Diagnostic' : 'نتائج المعاينة (Constat)'}
                  </div>
                  <p className="text-sm leading-relaxed font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                    {snapshot.constat}
                  </p>
                </div>
              )}

              {/* Technical Summary */}
              {snapshot.serviceSummary && (
                <div className="pt-3.5 border-t border-slate-200">
                  <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
                    {isFr ? 'Travaux et informations' : 'الأعمال والمعلومات التقنية'}
                  </div>
                  <p className="text-sm leading-relaxed font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                    {snapshot.serviceSummary}
                  </p>
                </div>
              )}

              {/* Compact High-Contrast Service Price Breakdown */}
              {totalCost > 0 && (
                <div className="pt-3.5 border-t border-slate-200">
                  <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
                    {isFr ? 'Tarif du service' : 'ثمن الخدمة'}
                  </div>
                  <div className="grid grid-cols-3 border border-slate-300 rounded-xl overflow-hidden divide-x rtl:divide-x-reverse divide-slate-200">
                    <div className="px-3 py-2.5 bg-white">
                      <div className="text-[11px] font-semibold text-slate-600">
                        {isFr ? 'Total' : 'المجموع'}
                      </div>
                      <div
                        dir="ltr"
                        className="text-sm font-mono font-bold text-slate-950 tabular-nums mt-0.5 rtl:text-right"
                      >
                        {formatMoney(totalCost, currency)}
                      </div>
                    </div>

                    <div className="px-3 py-2.5 bg-white">
                      <div className="text-[11px] font-semibold text-slate-600">
                        {isFr ? 'Payé' : 'المدفوع'}
                      </div>
                      <div
                        dir="ltr"
                        className={`text-sm font-mono font-bold tabular-nums mt-0.5 rtl:text-right ${
                          depositPaid > 0 ? 'text-emerald-700' : 'text-slate-700'
                        }`}
                      >
                        {formatMoney(depositPaid, currency)}
                      </div>
                    </div>

                    <div
                      className={`px-3 py-2.5 ${
                        remainingBalance > 0 ? 'bg-slate-900 text-white' : 'bg-emerald-50 text-emerald-900'
                      }`}
                    >
                      <div
                        className={`text-[11px] font-semibold ${
                          remainingBalance > 0 ? 'text-slate-200' : 'text-emerald-800'
                        }`}
                      >
                        {isFr ? 'Reste' : 'الباقي'}
                      </div>
                      <div
                        dir="ltr"
                        className={`text-sm font-mono font-bold tabular-nums mt-0.5 rtl:text-right ${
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
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <a
                    href={buildTelHref(snapshot.companyPhone) || undefined}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-slate-950 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors"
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
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    WhatsApp
                  </a>
                </div>
              )}

              {/* Workshop Address & Google Maps Directions */}
              {(workshopAddress || workshopMapsHref) && (
                <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200">
                  <div className="flex items-start gap-2 min-w-0">
                    <MapPin className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-600">
                        {isFr ? 'Adresse de l’atelier' : 'عنوان الورشة'}
                      </div>
                      <div className="text-xs font-semibold text-slate-950 leading-snug break-words">
                        {workshopAddress || (isFr ? 'Localisation Google Maps' : 'الموقع على خرائط Google')}
                      </div>
                    </div>
                  </div>
                  {workshopMapsHref && (
                    <a
                      href={workshopMapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-950 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl shrink-0 whitespace-nowrap transition-colors"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      {isFr ? 'Itinéraire' : 'الموقع'}
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
