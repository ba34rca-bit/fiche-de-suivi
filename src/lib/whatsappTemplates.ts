import type {
  AppointmentRecord,
  BusinessProfileData,
  MaintenanceContractRecord,
  QuoteRecord,
  ServiceTicketRecord,
  UiLang,
} from '../types';
import { buildPublicTrackingUrl, formatMoney } from './validation';

export interface WhatsAppTemplate {
  id: string;
  label: string;
  message: string;
}

export function buildTicketWhatsAppTemplates(
  ticket: ServiceTicketRecord,
  business: BusinessProfileData,
  uiLang: UiLang,
  trackingToken?: string,
): WhatsAppTemplate[] {
  const isFr = uiLang === 'fr';
  const company = business.companyName || 'Service Froid & Clim';
  const balance = Math.max(0, ticket.estimatedCost - ticket.depositPaid);
  const trackUrl = trackingToken ? buildPublicTrackingUrl(trackingToken) : '';

  const templates: WhatsAppTemplate[] = [
    {
      id: 'ready',
      label: isFr ? 'Appareil prêt' : 'الجهاز جاهز للاستلام',
      message: isFr
        ? `Bonjour ${ticket.clientName},\nVotre appareil (${ticket.deviceType}${ticket.deviceBrand ? ' ' + ticket.deviceBrand : ''}) — Réf. ${ticket.ticketNumber} — est prêt.\n${balance > 0 ? `Reste à régler : ${formatMoney(balance, ticket.currency)}.\n` : ''}${trackUrl ? `Suivi : ${trackUrl}\n` : ''}Merci de votre confiance.\n${company}${business.phone ? ' · ' + business.phone : ''}`
        : `مرحباً ${ticket.clientName}،\nجهازكم (${ticket.deviceType}${ticket.deviceBrand ? ' ' + ticket.deviceBrand : ''}) — المرجع ${ticket.ticketNumber} — جاهز للاستلام.\n${balance > 0 ? `المبلغ المتبقي: ${formatMoney(balance, ticket.currency)}.\n` : ''}${trackUrl ? `رابط التتبع: ${trackUrl}\n` : ''}شكراً لثقتكم.\n${company}${business.phone ? ' · ' + business.phone : ''}`,
    },
    {
      id: 'balance',
      label: isFr ? 'Rappel solde restant' : 'تذكير بالمبلغ المتبقي',
      message: isFr
        ? `Bonjour ${ticket.clientName},\nSauf erreur, un solde de ${formatMoney(balance, ticket.currency)} reste à régler pour l’intervention ${ticket.ticketNumber} (${ticket.deviceType}).\nTotal : ${formatMoney(ticket.estimatedCost, ticket.currency)} | Payé : ${formatMoney(ticket.depositPaid, ticket.currency)}.\nMerci d’avance.\n${company}`
        : `مرحباً ${ticket.clientName}،\nتذكير لطيف بالمبلغ المتبقي ${formatMoney(balance, ticket.currency)} الخاص بالتدخل رقم ${ticket.ticketNumber} (${ticket.deviceType}).\nالإجمالي: ${formatMoney(ticket.estimatedCost, ticket.currency)} | المدفوع: ${formatMoney(ticket.depositPaid, ticket.currency)}.\nشكراً لتعاونكم.\n${company}`,
    },
    {
      id: 'maintenance',
      label: isFr ? 'Rappel entretien périodique' : 'تذكير بالصيانة الدورية',
      message: isFr
        ? `Bonjour ${ticket.clientName},\nL’entretien périodique de votre appareil (${ticket.deviceType}, Réf. ${ticket.ticketNumber}) est recommandé${ticket.nextMaintenanceDate ? ` autour du ${ticket.nextMaintenanceDate}` : ''}.\nSouhaitez-vous planifier un créneau ?\n${company}${business.phone ? ' · ' + business.phone : ''}`
        : `مرحباً ${ticket.clientName}،\nنود تذكيركم بموعد الصيانة الدورية لجهازكم (${ticket.deviceType}، المرجع ${ticket.ticketNumber})${ticket.nextMaintenanceDate ? ` بتاريخ ${ticket.nextMaintenanceDate}` : ''}.\nهل ترغبون في تحديد موعد للزيارة؟\n${company}${business.phone ? ' · ' + business.phone : ''}`,
    },
  ];

  if (trackUrl) {
    templates.push({
      id: 'tracking',
      label: isFr ? 'Lien de suivi client' : 'رابط تتبّع الجهاز',
      message: isFr
        ? `Bonjour ${ticket.clientName},\nVous pouvez suivre l’avancement de votre appareil (${ticket.ticketNumber}) en direct ici :\n${trackUrl}\n${company}`
        : `مرحباً ${ticket.clientName}،\nيمكنكم متابعة حالة جهازكم (${ticket.ticketNumber}) مباشرة عبر الرابط التالي:\n${trackUrl}\n${company}`,
    });
  }

  if (ticket.status === 'unrepairable') {
    templates.unshift({
      id: 'unrepairable',
      label: isFr ? 'Appareil non réparable' : 'الجهاز غير قابل للتصليح',
      message: isFr
        ? `Bonjour ${ticket.clientName},\nAprès diagnostic de votre appareil (${ticket.deviceType}${ticket.deviceBrand ? ' ' + ticket.deviceBrand : ''}) — Réf. ${ticket.ticketNumber}, nous vous informons qu’il est malheureusement non réparable.${ticket.constat ? `\nConstat : ${ticket.constat}` : ''}\n${balance > 0 ? `Frais à régler : ${formatMoney(balance, ticket.currency)}.\n` : ''}${trackUrl ? `Suivi : ${trackUrl}\n` : ''}Vous pouvez passer le récupérer à l’atelier.\n${company}${business.phone ? ' · ' + business.phone : ''}`
        : `مرحباً ${ticket.clientName}،\nبعد فحص جهازكم (${ticket.deviceType}${ticket.deviceBrand ? ' ' + ticket.deviceBrand : ''}) — المرجع ${ticket.ticketNumber}، نعلمكم أن الجهاز غير قابل للتصليح.${ticket.constat ? `\nنتيجة المعاينة: ${ticket.constat}` : ''}\n${balance > 0 ? `المبلغ المستحق: ${formatMoney(balance, ticket.currency)}.\n` : ''}${trackUrl ? `رابط التتبع: ${trackUrl}\n` : ''}يمكنكم الحضور إلى الورشة لاستلامه.\n${company}${business.phone ? ' · ' + business.phone : ''}`,
    });
  }

  return templates;
}

export function buildQuoteWhatsAppMessage(
  quote: QuoteRecord,
  business: BusinessProfileData,
  uiLang: UiLang,
): string {
  const isFr = uiLang === 'fr';
  const company = business.companyName || 'Service Froid & Clim';
  const lines = quote.items
    .slice(0, 6)
    .map((it) => `• ${it.label} (${it.qty}×) : ${formatMoney(it.qty * it.unitPrice, quote.currency)}`)
    .join('\n');
  if (isFr) {
    return `Bonjour ${quote.clientName},\nVoici votre devis ${quote.quoteNumber}${quote.deviceSummary ? ` — ${quote.deviceSummary}` : ''} :\n${lines}\n\nTotal TTC : ${formatMoney(quote.total, quote.currency)}${quote.validUntil ? `\nValable jusqu’au : ${quote.validUntil}` : ''}\n\nMerci de confirmer votre accord par retour de message.\n${company}${business.phone ? ' · ' + business.phone : ''}`;
  }
  return `مرحباً ${quote.clientName}،\nإليكم عرض السعر رقم ${quote.quoteNumber}${quote.deviceSummary ? ` — ${quote.deviceSummary}` : ''}:\n${lines}\n\nالمجموع الإجمالي: ${formatMoney(quote.total, quote.currency)}${quote.validUntil ? `\nصالح حتى: ${quote.validUntil}` : ''}\n\nيرجى تأكيد الموافقة لبدء العمل.\n${company}${business.phone ? ' · ' + business.phone : ''}`;
}

export function buildContractWhatsAppMessage(
  contract: MaintenanceContractRecord,
  business: BusinessProfileData,
  uiLang: UiLang,
): string {
  const isFr = uiLang === 'fr';
  const company = business.companyName || 'Service Froid & Clim';
  if (isFr) {
    return `Bonjour ${contract.clientName},\nDans le cadre de votre contrat d’entretien ${contract.contractNumber}${contract.siteName ? ` (${contract.siteName})` : ''}, la prochaine visite préventive est prévue le ${contract.nextVisitDate || '—'}.\nMerci de nous confirmer votre disponibilité.\n${company}${business.phone ? ' · ' + business.phone : ''}`;
  }
  return `مرحباً ${contract.clientName}،\nضمن عقد الصيانة الدورية رقم ${contract.contractNumber}${contract.siteName ? ` (${contract.siteName})` : ''}، موعد الزيارة الوقائية القادمة هو ${contract.nextVisitDate || '—'}.\nيرجى تأكيد التوقيت المناسب لكم.\n${company}${business.phone ? ' · ' + business.phone : ''}`;
}

export function buildAppointmentWhatsAppMessage(
  appt: AppointmentRecord,
  business: BusinessProfileData,
  uiLang: UiLang,
): string {
  const isFr = uiLang === 'fr';
  const company = business.companyName || 'Service Froid & Clim';
  const when = `${appt.date}${appt.time ? (isFr ? ' à ' : ' الساعة ') + appt.time : ''}`;
  if (isFr) {
    return `Bonjour ${appt.clientName},\nNous vous confirmons notre intervention « ${appt.purpose} » le ${when}${appt.address ? `\nAdresse : ${appt.address}` : ''}.\nEn cas d’empêchement, merci de nous prévenir.\n${company}${business.phone ? ' · ' + business.phone : ''}`;
  }
  return `مرحباً ${appt.clientName}،\nنؤكد لكم موعد الزيارة لـ « ${appt.purpose} » يوم ${when}${appt.address ? `\nالعنوان: ${appt.address}` : ''}.\nفي حال أي تغيير يرجى إشعارنا.\n${company}${business.phone ? ' · ' + business.phone : ''}`;
}

export function buildAppointmentTechnicianWhatsAppMessage(
  appt: AppointmentRecord,
  business: BusinessProfileData,
  uiLang: UiLang,
  mapsHref?: string,
  technicianNameOverride?: string,
): string {
  const isFr = uiLang === 'fr';
  const company = business.companyName || 'Service Froid & Clim';
  const tech = (technicianNameOverride ?? appt.technician ?? '').trim();
  const when = `${appt.date}${appt.time ? (isFr ? ' à ' : ' الساعة ') + appt.time : ''}`;

  if (isFr) {
    const lines = [
      tech ? `Bonjour ${tech},` : 'Bonjour,',
      `Nouvelle intervention assignée :`,
      `• Date / Heure : ${when}`,
      `• Client : ${appt.clientName}`,
      appt.clientPhone ? `• Téléphone client : ${appt.clientPhone}` : '',
      `• Intervention : ${appt.purpose}`,
      appt.ticketNumber ? `• N° Fiche : ${appt.ticketNumber}` : '',
      appt.address ? `• Adresse : ${appt.address}` : '',
      mapsHref ? `• GPS Maps : ${mapsHref}` : '',
      appt.notes ? `• Notes : ${appt.notes}` : '',
      '',
      company,
    ].filter((l) => l !== '');
    return lines.join('\n');
  }

  const lines = [
    tech ? `مرحباً ${tech}،` : 'مرحباً،',
    `تفاصيل مهمة جديدة:`,
    `• التاريخ / الوقت: ${when}`,
    `• الزبون: ${appt.clientName}`,
    appt.clientPhone ? `• هاتف الزبون: ${appt.clientPhone}` : '',
    `• نوع التدخل: ${appt.purpose}`,
    appt.ticketNumber ? `• رقم البطاقة: ${appt.ticketNumber}` : '',
    appt.address ? `• العنوان: ${appt.address}` : '',
    mapsHref ? `• الموقع GPS: ${mapsHref}` : '',
    appt.notes ? `• ملاحظات: ${appt.notes}` : '',
    '',
    company,
  ].filter((l) => l !== '');
  return lines.join('\n');
}
