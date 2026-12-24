import { Phone } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { getStatusLabel, getStickerLabels } from '../lib/i18n';
import {
  buildFicheDeepLink,
  buildPublicTrackingUrl,
  formatMoney,
  stripPriceSplitTagFromNotes,
} from '../lib/validation';
import type { BusinessProfileData, ServiceTicketData, StickerLang, StickerSize, StickerTheme } from '../types';
import { BrandEmblem } from './BrandEmblem';
import { WhatsAppIcon } from './WhatsAppIcon';

interface DeviceStickerProps {
  ticket: ServiceTicketData;
  business: BusinessProfileData;
  sizeOverride?: StickerSize;
  themeOverride?: StickerTheme;
  langOverride?: StickerLang;
  showCutLine?: boolean;
  compactForBatch?: boolean;
  trackToken?: string;
}

const LEGACY_STICKER_NOTES = new Set([
  'Garantie pose & intervention. Conserver cette étiquette sur l’appareil.',
  'Conserver cette étiquette lors du retrait.',
  'يرجى الاحتفاظ بهذا الملصق عند الاستلام.',
]);

export function DeviceSticker({
  ticket,
  business,
  sizeOverride,
  themeOverride,
  langOverride,
  showCutLine = true,
  compactForBatch = false,
  trackToken,
}: DeviceStickerProps) {
  const size = sizeOverride ?? ticket.stickerSize;
  const theme = themeOverride ?? ticket.stickerTheme;
  const lang = langOverride ?? ticket.stickerLang;
  const labels = getStickerLabels(lang);

  const isThermal = theme === 'thermal';
  const isIndustrial = theme === 'industrial';
  const accent = isThermal ? '#000000' : business.accentColor || '#1D4ED8';
  const isRtl = lang !== 'fr';
  const balance = Math.max(0, ticket.estimatedCost - ticket.depositPaid);
  const statusText = getStatusLabel(ticket.status, lang);
  const companyName = business.companyName || (lang === 'ar' ? 'اسم مؤسستك' : 'Votre Entreprise');

  const deviceSpecs = [ticket.deviceBrand, ticket.deviceModel, ticket.capacity, ticket.refrigerantGas]
    .filter(Boolean)
    .join(' · ');
  const deviceLabel = [ticket.deviceType, ticket.deviceBrand, ticket.capacity, ticket.refrigerantGas]
    .filter(Boolean)
    .join(' · ');

  // Dual-purpose QR: when public tracking is active, encode ?track= so customers open live tracking
  // directly from their phone camera, while the technician's in-app scanner resolves it to this ticket.
  const qrPayload = trackToken
    ? buildPublicTrackingUrl(trackToken)
    : buildFicheDeepLink(ticket.ticketNumber || 'FC-0000');

  const rawFooter = (business.warrantyNote || '').trim();
  const footerText = !rawFooter || LEGACY_STICKER_NOTES.has(rawFooter) ? labels.defaultFooter : rawFooter;

  const isMicro = size === '60x40';
  const isSlim = size === '70x40';
  const isSmallLabel = isMicro || isSlim;
  const isMini = isSmallLabel || size === '80x50';
  const isMedium = size === '100x70';
  const isTallReceipt = size === '100x150';
  const isFullSheet = size === 'a5';
  const showSignatures = isTallReceipt || isFullSheet;

  const containerWidthClass = compactForBatch
    ? isMicro
      ? 'w-full print:w-[60mm]'
      : isSlim
        ? 'w-full print:w-[70mm]'
        : size === '80x50'
          ? 'w-full print:w-[80mm]'
          : 'w-full print:w-[100mm]'
    : isMicro
      ? 'w-full max-w-[290px] print:w-[60mm] print:max-w-none'
      : isSlim
        ? 'w-full max-w-[330px] print:w-[70mm] print:max-w-none'
        : size === '80x50'
          ? 'w-full max-w-[370px] print:w-[80mm] print:max-w-none'
          : isMedium
            ? 'w-full max-w-[440px] print:w-[100mm] print:max-w-none'
            : isTallReceipt
              ? 'w-full max-w-[430px] print:w-[100mm] print:max-w-none'
              : 'w-full max-w-[540px] print:w-[148mm] print:max-w-none';

  const outerBorderClass = showCutLine
    ? isThermal
      ? 'border border-dashed border-black p-[3px] rounded-[4px] print:p-[2px]'
      : 'border border-dashed border-slate-300 p-[4px] rounded-[12px] bg-white/80 print:border-slate-500 print:rounded-none print:p-[2px]'
    : '';

  const printSizeGuardClass = isSmallLabel
    ? 'print:max-h-[38mm]'
    : size === '80x50'
      ? 'print:max-h-[48mm]'
      : isMedium
        ? 'print:max-h-[68mm]'
        : isTallReceipt
          ? 'print:max-h-[148mm]'
          : 'print:max-h-[206mm]';

  const headerStyle = isIndustrial
    ? { backgroundColor: '#0F172A', color: '#FFFFFF' }
    : isThermal
      ? { backgroundColor: '#000000', color: '#FFFFFF' }
      : { backgroundColor: '#FFFFFF', color: '#0F172A', borderBottom: `2px solid ${accent}` };

  const sectionBorder = isThermal ? 'border-black' : 'border-slate-200';
  const mutedText = isThermal ? 'text-black' : 'text-slate-500';
  const strongText = isThermal ? 'text-black' : 'text-slate-900';
  const subtleBg = isThermal ? 'bg-white' : 'bg-slate-50/80';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`sticker-card-print inline-block box-border ${containerWidthClass} ${printSizeGuardClass} ${outerBorderClass} ${
        isThermal ? 'text-black' : 'text-slate-900'
      } select-text overflow-hidden`}
    >
      <div
        className={`bg-white border ${
          isThermal
            ? 'border-[1.25px] border-black rounded-[2px]'
            : 'border-slate-200 rounded-[9px] shadow-[0_8px_24px_-12px_rgba(15,23,42,0.16)] print:shadow-none print:rounded-[2px]'
        } overflow-hidden flex flex-col`}
      >
        {/* Header Band — Company Identity & BON DE REÇU Title */}
        <div
          style={headerStyle}
          className={`${
            isSmallLabel ? 'px-1.5 py-1' : isMini ? 'px-2.5 py-1.5' : isFullSheet ? 'px-5 py-3.5' : 'px-4 py-3'
          } flex items-center justify-between gap-2`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <BrandEmblem
              mark={business.brandMark}
              logoUrl={business.logoUrl}
              companyName={companyName}
              accentColor={accent}
              monochrome={isThermal}
              inverted={isIndustrial || isThermal}
              size={isSmallLabel ? 'xxs' : isMini ? 'xs' : isFullSheet ? 'md' : 'sm'}
            />
            <div className="min-w-0 flex-1">
              <div
                className={`${
                  isMicro ? 'text-[8.5px]' : isSlim ? 'text-[9.5px]' : isMini ? 'text-[11px]' : isFullSheet ? 'text-[15px]' : 'text-[13.5px]'
                } font-bold leading-tight truncate`}
              >
                {companyName}
              </div>
              {!isMini && business.activitySubtitle && (
                <div
                  className={`text-[10px] leading-snug truncate mt-0.5 ${
                    isIndustrial || isThermal ? 'text-slate-200' : mutedText
                  }`}
                >
                  {business.activitySubtitle}
                </div>
              )}
              <div
                className={`${
                  isSmallLabel ? 'text-[7px] font-semibold mt-[1px] leading-none' : 'text-[10px] leading-snug mt-0.5'
                } flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums font-mono ${
                  isIndustrial || isThermal ? 'text-slate-200' : mutedText
                }`}
              >
                {business.phone && (
                  <span dir="ltr" className="inline-flex items-center gap-1">
                    <Phone
                      className={`${isSmallLabel ? 'w-[7px] h-[7px]' : 'w-2.5 h-2.5'} shrink-0 ${
                        isIndustrial || isThermal ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    />
                    {business.phone}
                  </span>
                )}
                {!isMini && business.secondaryPhone && (
                  <span dir="ltr" className="inline-flex items-center gap-1">
                    <WhatsAppIcon
                      className={`w-2.5 h-2.5 shrink-0 ${
                        isThermal
                          ? 'text-black'
                          : isIndustrial
                            ? 'text-emerald-300'
                            : 'text-emerald-700'
                      }`}
                    />
                    {business.secondaryPhone}
                  </span>
                )}
              </div>
              {!isMini && !isMedium && business.address && (
                <div
                  className={`text-[10px] leading-snug truncate mt-0.5 ${
                    isIndustrial || isThermal ? 'text-slate-200' : mutedText
                  }`}
                >
                  {business.address}
                </div>
              )}
            </div>
          </div>

          <div className={`shrink-0 ${isRtl ? 'text-left' : 'text-right'}`}>
            <div
              className={`font-bold leading-none tracking-wide ${
                isMicro
                  ? 'text-[7.5px]'
                  : isSlim
                    ? 'text-[8px]'
                    : isMini
                      ? 'text-[9.5px]'
                      : isFullSheet
                        ? 'text-[13px]'
                        : 'text-[11.5px]'
              }`}
              style={!isIndustrial && !isThermal ? { color: accent } : undefined}
            >
              {isSmallLabel ? labels.compactTitle : labels.title}
            </div>
            <div
              dir="ltr"
              className={`font-mono font-bold tabular-nums leading-tight ${
                isMicro
                  ? 'text-[8px] mt-[1px]'
                  : isSlim
                    ? 'text-[8.5px] mt-[1px]'
                    : isMini
                      ? 'text-[10.5px] mt-0.5'
                      : 'text-[12px] mt-1'
              }`}
            >
              {ticket.ticketNumber || 'FC-0000'}
            </div>
            {!isMini && (
              <div
                className={`text-[9px] leading-none mt-1 ${
                  isIndustrial || isThermal ? 'text-slate-300' : mutedText
                }`}
              >
                {labels.receiptTag}
              </div>
            )}
            {ticket.priority === 'urgent' && (
              <div
                className={`${isSmallLabel ? 'text-[6.8px]' : 'text-[9.5px]'} font-bold mt-0.5 ${
                  isIndustrial
                    ? 'text-amber-300'
                    : isThermal
                      ? 'text-white underline'
                      : 'text-red-700'
                }`}
              >
                {labels.urgent}
              </div>
            )}
          </div>
        </div>

        {/* Status & Key Dates Metadata Strip */}
        <div
          className={`${
            isSmallLabel
              ? 'px-1.5 py-[2px] text-[6.8px] leading-tight'
              : isMini
                ? 'px-2.5 py-1 text-[8.5px]'
                : isFullSheet
                  ? 'px-5 py-2 text-[10.5px]'
                  : 'px-4 py-1.5 text-[10px]'
          } border-b ${sectionBorder} ${subtleBg} flex items-center justify-between gap-2`}
        >
          <div className="flex items-center gap-1.5 font-semibold truncate" style={!isThermal ? { color: accent } : undefined}>
            <span>{statusText}</span>
            {!isSmallLabel && ticket.parentTicketNumber && (
              <span className={`font-normal font-mono text-[9.5px] ${mutedText}`} dir="ltr">
                · {labels.warrantyRef}: {ticket.parentTicketNumber}
              </span>
            )}
          </div>
          <div
            className={`flex items-center gap-1.5 font-mono tabular-nums shrink-0 ${
              isSmallLabel ? 'text-[6.6px]' : 'text-[9.5px]'
            } ${mutedText}`}
          >
            <span>
              {isSmallLabel ? '' : `${labels.received}: `}
              <strong className={strongText}>{ticket.receivedDate}</strong>
            </span>
            {!isSmallLabel && ticket.dueDate && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {labels.due}: <strong className={strongText}>{ticket.dueDate}</strong>
                </span>
              </>
            )}
            {isSmallLabel && ticket.warrantyDays > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {labels.warranty} {ticket.warrantyDays}
                  {labels.days}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Ultra-Compact Thermal Receipt (60x40 / 70x40) — calibrated strictly to 40mm height */}
        {isSmallLabel ? (
          <div className={`${isMicro ? 'p-1 gap-1' : 'px-1.5 py-1 gap-1.5'} flex items-center justify-between`}>
            <div className="min-w-0 flex-1 space-y-[2px]">
              <div className="flex items-baseline justify-between gap-1">
                <span className={`${isMicro ? 'text-[7.8px]' : 'text-[8.4px]'} font-bold leading-tight truncate`}>
                  {ticket.clientName || labels.client}
                </span>
                <span
                  dir="ltr"
                  className={`${isMicro ? 'text-[6.8px]' : 'text-[7.2px]'} font-mono tabular-nums shrink-0 ${strongText}`}
                >
                  {ticket.clientPhone || ''}
                </span>
              </div>

              <div className={`pt-[2px] border-t ${sectionBorder}`}>
                <div className={`${isMicro ? 'text-[7.2px]' : 'text-[7.8px]'} font-semibold leading-tight truncate`}>
                  {deviceLabel || labels.device}
                </div>
                {ticket.serialNumber && (
                  <div
                    dir="ltr"
                    className={`text-[6.7px] leading-tight font-mono font-semibold truncate ${strongText} ${
                      isRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    S/N: {ticket.serialNumber}
                  </div>
                )}
              </div>

              <div className={`${isMicro ? 'text-[6.8px]' : 'text-[7.2px]'} leading-tight line-clamp-1 ${mutedText}`}>
                {ticket.reportedIssue || ticket.servicePerformed || '—'}
              </div>

              <div className={`pt-[2px] border-t ${sectionBorder} flex items-center justify-between text-[7.1px] leading-tight font-mono tabular-nums gap-1`}>
                {ticket.estimatedCost > 0 ? (
                  <>
                    <span className={mutedText}>
                      {labels.total}: <strong className={strongText}>{formatMoney(ticket.estimatedCost, ticket.currency)}</strong>
                    </span>
                    <span className={mutedText}>
                      {labels.balance}: <strong className={strongText}>{formatMoney(balance, ticket.currency)}</strong>
                    </span>
                  </>
                ) : (
                  <span className={mutedText}>
                    {ticket.warrantyDays > 0
                      ? `${labels.warranty}: ${ticket.warrantyDays}${labels.days}`
                      : labels.receiptTag}
                  </span>
                )}
              </div>
            </div>

            <div className="shrink-0 flex flex-col items-center">
              <div data-qr-export="true" className={`p-[2px] border ${sectionBorder} bg-white`}>
                <QRCodeSVG
                  value={qrPayload}
                  size={isMicro ? 38 : 42}
                  level="M"
                  fgColor="#000000"
                  bgColor="#FFFFFF"
                />
              </div>
            </div>
          </div>
        ) : isMini ? (
          /* Standard Compact Thermal Receipt (80x50) */
          <div className="px-2.5 py-2 flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-bold leading-tight truncate">
                  {ticket.clientName || '—'}
                </span>
                <span dir="ltr" className="text-[9px] font-mono tabular-nums shrink-0 text-slate-700">
                  {ticket.clientPhone || ''}
                </span>
              </div>

              <div className={`pt-1 border-t ${sectionBorder}`}>
                <div className="text-[10px] font-semibold leading-tight truncate">
                  {deviceLabel || '—'}
                </div>
                {ticket.serialNumber && (
                  <div
                    dir="ltr"
                    className={`text-[8.5px] font-mono font-semibold truncate ${strongText} ${
                      isRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    S/N: {ticket.serialNumber}
                  </div>
                )}
              </div>

              <div className={`text-[9px] leading-snug line-clamp-2 ${mutedText}`}>
                {ticket.reportedIssue || ticket.servicePerformed || '—'}
              </div>

              <div className={`pt-1 border-t ${sectionBorder} grid grid-cols-3 gap-1 text-[8.5px] font-mono tabular-nums`}>
                <div>
                  <span className={mutedText}>{labels.total}: </span>
                  <strong className={strongText}>{formatMoney(ticket.estimatedCost, ticket.currency)}</strong>
                </div>
                <div>
                  <span className={mutedText}>{labels.deposit}: </span>
                  <strong className={strongText}>{formatMoney(ticket.depositPaid, ticket.currency)}</strong>
                </div>
                <div className={isRtl ? 'text-left' : 'text-right'}>
                  <span className={mutedText}>{labels.balance}: </span>
                  <strong
                    className={strongText}
                    style={!isThermal && balance > 0 ? { color: accent } : undefined}
                  >
                    {formatMoney(balance, ticket.currency)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="shrink-0 flex flex-col items-center gap-0.5">
              <div data-qr-export="true" className={`p-0.5 border ${sectionBorder} bg-white`}>
                <QRCodeSVG
                  value={qrPayload}
                  size={54}
                  level="M"
                  fgColor="#000000"
                  bgColor="#FFFFFF"
                />
              </div>
              <span className={`text-[7.5px] ${mutedText}`}>{labels.scanHint}</span>
            </div>
          </div>
        ) : (
          /* Customer Service BON DE REÇU — 100x70, 100x150 (A6), and 148x210 (A5) */
          <div className={`${isFullSheet ? 'px-5 py-4 space-y-4' : isMedium ? 'px-3.5 py-2.5 space-y-2.5' : 'px-4 py-3.5 space-y-3'}`}>
            {/* Client & Device Clean Split Grid (single-level hairline divider, no nested card soup) */}
            <div className={`grid grid-cols-2 gap-4 pb-3 border-b ${sectionBorder}`}>
              <div className="min-w-0">
                <div className={`text-[9.5px] font-semibold ${mutedText} mb-1`}>{labels.client}</div>
                <div className={`${isFullSheet ? 'text-[13.5px]' : 'text-[12.5px]'} font-bold leading-snug truncate ${strongText}`}>
                  {ticket.clientName || '—'}
                </div>
                <div
                  dir="ltr"
                  className={`text-[11px] font-mono tabular-nums mt-0.5 ${strongText} ${
                    isRtl ? 'text-right' : 'text-left'
                  }`}
                >
                  {ticket.clientPhone || '—'}
                </div>
                {!isMedium && ticket.clientAddress && (
                  <div className={`text-[10.5px] mt-0.5 truncate ${mutedText}`}>
                    {ticket.clientAddress}
                  </div>
                )}
                {!isMedium && ticket.clientEmail && (
                  <div dir="ltr" className={`text-[10px] mt-0.5 truncate ${mutedText} ${isRtl ? 'text-right' : 'text-left'}`}>
                    {ticket.clientEmail}
                  </div>
                )}
              </div>

              <div className={`min-w-0 ${isRtl ? 'border-r pr-4' : 'border-l pl-4'} ${sectionBorder}`}>
                <div className={`text-[9.5px] font-semibold ${mutedText} mb-1`}>{labels.device}</div>
                <div className={`${isFullSheet ? 'text-[13.5px]' : 'text-[12.5px]'} font-bold leading-snug truncate ${strongText}`}>
                  {ticket.deviceType || '—'}
                </div>
                {deviceSpecs && (
                  <div className={`text-[10.5px] truncate mt-0.5 ${mutedText}`}>
                    {deviceSpecs}
                  </div>
                )}
                {ticket.serialNumber ? (
                  <div
                    dir="ltr"
                    className={`mt-1.5 inline-flex items-center gap-1.5 text-[10.5px] font-mono font-bold tabular-nums px-2 py-0.5 rounded-[4px] border ${
                      isThermal
                        ? 'border-black bg-white text-black'
                        : 'border-slate-200 bg-slate-50 text-slate-900'
                    }`}
                  >
                    <span className={`font-medium ${mutedText}`}>S/N:</span>
                    <span>{ticket.serialNumber}</span>
                  </div>
                ) : (
                  !isMedium && (
                    <div className={`text-[10px] font-mono mt-1 ${mutedText}`}>
                      S/N: —
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Accessories & Condition Metadata Line */}
            {(!isMedium || ticket.accessories.length > 0) && (ticket.accessories.length > 0 || ticket.conditionNotes) && (
              <div className={`text-[10.5px] flex flex-wrap items-center gap-x-2 gap-y-1 pb-2.5 border-b ${sectionBorder}`}>
                {ticket.accessories.length > 0 && (
                  <span>
                    <span className={`font-semibold ${mutedText}`}>{labels.accessories}: </span>
                    <span className={strongText}>{ticket.accessories.join(' · ')}</span>
                  </span>
                )}
                {ticket.accessories.length > 0 && !isMedium && ticket.conditionNotes && (
                  <span aria-hidden="true" className={mutedText}>·</span>
                )}
                {!isMedium && ticket.conditionNotes && (
                  <span>
                    <span className={`font-semibold ${mutedText}`}>{labels.condition}: </span>
                    <span className={strongText}>{ticket.conditionNotes}</span>
                  </span>
                )}
              </div>
            )}

            {/* Service Requested, Constat & Work Performed */}
            <div className={`${isFullSheet ? 'space-y-3' : 'space-y-2'}`}>
              <div>
                <div className={`text-[9.5px] font-semibold ${mutedText} mb-1`}>{labels.issue}</div>
                <div
                  className={`${isMedium ? 'text-[11px] line-clamp-2' : 'text-[12px]'} leading-relaxed ${strongText} pb-2 border-b ${sectionBorder}`}
                >
                  {ticket.reportedIssue || '—'}
                </div>
              </div>

              {!isMedium && (ticket.constat ?? '').trim().length > 0 && (
                <div>
                  <div className={`text-[9.5px] font-semibold ${mutedText} mb-1`}>{labels.constat}</div>
                  <div className={`text-[12px] leading-relaxed ${strongText} pb-2 border-b ${sectionBorder}`}>
                    {ticket.constat}
                  </div>
                </div>
              )}

              {!isMedium && (ticket.servicePerformed || showSignatures) && (
                <div>
                  <div className={`text-[9.5px] font-semibold ${mutedText} mb-1`}>{labels.workDone}</div>
                  <div
                    className={`text-[12px] leading-relaxed ${strongText} ${
                      showSignatures ? 'min-h-[34px]' : ''
                    } pb-2 border-b ${sectionBorder}`}
                  >
                    {ticket.servicePerformed || '—'}
                  </div>
                </div>
              )}
            </div>

            {/* Financial Settlement Summary + Tracking QR */}
            <div className="flex items-start justify-between gap-4 pt-1">
              <div className="flex-1 min-w-0 space-y-2">
                <div className={`grid grid-cols-3 divide-x ${isRtl ? 'divide-x-reverse' : ''} divide-slate-200 border ${sectionBorder} rounded-[6px] ${subtleBg} overflow-hidden`}>
                  <div className={`${isFullSheet ? 'px-3 py-2.5' : 'px-2.5 py-2'}`}>
                    <div className={`text-[9px] font-medium ${mutedText}`}>{labels.total}</div>
                    <div
                      dir="ltr"
                      className={`${isFullSheet ? 'text-[12.5px]' : 'text-[11px]'} font-mono font-semibold tabular-nums mt-0.5 ${strongText} ${
                        isRtl ? 'text-right' : 'text-left'
                      }`}
                    >
                      {formatMoney(ticket.estimatedCost, ticket.currency)}
                    </div>
                  </div>
                  <div className={`${isFullSheet ? 'px-3 py-2.5' : 'px-2.5 py-2'}`}>
                    <div className={`text-[9px] font-medium ${mutedText}`}>{labels.deposit}</div>
                    <div
                      dir="ltr"
                      className={`${isFullSheet ? 'text-[12.5px]' : 'text-[11px]'} font-mono font-semibold tabular-nums mt-0.5 ${strongText} ${
                        isRtl ? 'text-right' : 'text-left'
                      }`}
                    >
                      {formatMoney(ticket.depositPaid, ticket.currency)}
                    </div>
                  </div>
                  <div className={`${isFullSheet ? 'px-3 py-2.5' : 'px-2.5 py-2'}`}>
                    <div className={`text-[9px] font-medium ${mutedText}`}>{labels.balance}</div>
                    <div
                      dir="ltr"
                      className={`${isFullSheet ? 'text-[13px]' : 'text-[11.5px]'} font-mono font-bold tabular-nums mt-0.5 ${
                        isRtl ? 'text-right' : 'text-left'
                      }`}
                      style={!isThermal && balance > 0 ? { color: accent } : undefined}
                    >
                      {formatMoney(balance, ticket.currency)}
                    </div>
                  </div>
                </div>

                <div className={`text-[10px] flex flex-wrap items-center gap-x-2 gap-y-0.5 ${mutedText}`}>
                  {ticket.warrantyDays > 0 && (
                    <span>
                      {labels.warranty}:{' '}
                      <strong className={`${strongText} tabular-nums`}>
                        {ticket.warrantyDays} {labels.days}
                      </strong>
                    </span>
                  )}
                  {ticket.technicianName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {labels.tech}: <strong className={strongText}>{ticket.technicianName}</strong>
                      </span>
                    </>
                  )}
                  {ticket.nextMaintenanceDate && !isMedium && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums font-mono">
                        {labels.nextMaint}: <strong className={strongText}>{ticket.nextMaintenanceDate}</strong>
                      </span>
                    </>
                  )}
                </div>

                {ticket.warrantyDays > 0 && (ticket.warrantyTerms ?? '').trim().length > 0 && (
                  <div
                    className={`${
                      isMedium ? 'text-[8.2px] leading-tight line-clamp-1' : 'text-[9.5px] leading-snug'
                    } ${strongText}`}
                  >
                    {ticket.warrantyTerms}
                  </div>
                )}

                {!isMedium && stripPriceSplitTagFromNotes(ticket.notes) && (
                  <div className={`text-[10.5px] leading-snug ${mutedText}`}>
                    <strong className={strongText}>{labels.notes}:</strong>{' '}
                    {stripPriceSplitTagFromNotes(ticket.notes)}
                  </div>
                )}
              </div>

              <div className="shrink-0 flex flex-col items-center gap-1">
                <div data-qr-export="true" className={`p-1.5 border ${sectionBorder} rounded-[6px] bg-white`}>
                  <QRCodeSVG
                    value={qrPayload}
                    size={isMedium ? 62 : isFullSheet ? 88 : 74}
                    level="M"
                    fgColor="#000000"
                    bgColor="#FFFFFF"
                  />
                </div>
                <span className={`text-[8.5px] font-medium ${mutedText}`}>{labels.scanHint}</span>
              </div>
            </div>

            {/* Dual Signatures — shown on A6 (100x150) & A5 customer receipts */}
            {showSignatures && (
              <div className={`grid grid-cols-2 gap-4 pt-3 border-t ${sectionBorder}`}>
                <div className={`${isFullSheet ? 'h-20' : 'h-16'} flex flex-col justify-between`}>
                  <span className={`text-[10px] font-semibold ${mutedText}`}>{labels.signatureClient}</span>
                  <div className={`border-b border-dashed ${sectionBorder}`} />
                </div>
                <div className={`${isFullSheet ? 'h-20' : 'h-16'} flex flex-col justify-between`}>
                  <span className={`text-[10px] font-semibold ${mutedText}`}>{labels.signatureTech}</span>
                  <div className={`border-b border-dashed ${sectionBorder}`} />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer — Customer Receipt Retention Note & Business Tax/Web */}
        <div
          className={`border-t ${sectionBorder} ${subtleBg} ${
            isSmallLabel
              ? 'px-1.5 py-[2px] text-[6.2px]'
              : isMini
                ? 'px-2.5 py-1 text-[7.5px]'
                : isFullSheet
                  ? 'px-5 py-2.5 text-[9.5px]'
                  : 'px-4 py-2 text-[9px]'
          } leading-tight ${mutedText} flex items-center justify-between gap-2`}
        >
          <span className="truncate">{footerText}</span>
          {!isMini && (business.taxId || business.website) && (
            <span dir="ltr" className="font-mono shrink-0">
              {[business.taxId, business.website].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
