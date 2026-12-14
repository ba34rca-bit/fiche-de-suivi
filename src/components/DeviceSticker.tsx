import { QRCodeSVG } from 'qrcode.react';
import { getStatusLabel, getStickerLabels } from '../lib/i18n';
import { buildFicheDeepLink, formatMoney } from '../lib/validation';
import type { BusinessProfileData, ServiceTicketData, StickerLang, StickerSize, StickerTheme } from '../types';
import { BrandEmblem } from './BrandEmblem';

interface DeviceStickerProps {
  ticket: ServiceTicketData;
  business: BusinessProfileData;
  sizeOverride?: StickerSize;
  themeOverride?: StickerTheme;
  langOverride?: StickerLang;
  showCutLine?: boolean;
  compactForBatch?: boolean;
}

export function DeviceSticker({
  ticket,
  business,
  sizeOverride,
  themeOverride,
  langOverride,
  showCutLine = true,
  compactForBatch = false,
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
  const deviceLabel = [
    ticket.deviceType,
    ticket.deviceBrand,
    ticket.capacity,
    ticket.refrigerantGas,
  ]
    .filter(Boolean)
    .join(' · ');

  // Direct deep-link URL so scanning with any phone camera opens this exact archive record
  const qrPayload = buildFicheDeepLink(ticket.ticketNumber || 'FC-0000');

  const isMicro = size === '60x40';
  const isSlim = size === '70x40';
  const isSmallLabel = isMicro || isSlim;
  const isMini = isSmallLabel || size === '80x50';
  const isMedium = size === '100x70';
  const isFullSheet = size === 'a5';

  const containerWidthClass = compactForBatch
    ? isMicro
      ? 'w-full print:w-[60mm]'
      : isSlim
        ? 'w-full print:w-[70mm]'
        : size === '80x50'
          ? 'w-full print:w-[80mm]'
          : size === '100x70'
            ? 'w-full print:w-[100mm]'
            : 'w-full print:w-[100mm]'
    : isMicro
      ? 'w-full max-w-[270px] print:w-[60mm] print:max-w-none'
      : isSlim
        ? 'w-full max-w-[310px] print:w-[70mm] print:max-w-none'
        : size === '80x50'
          ? 'w-full max-w-[350px] print:w-[80mm] print:max-w-none'
          : size === '100x70'
            ? 'w-full max-w-[430px] print:w-[100mm] print:max-w-none'
            : size === '100x150'
              ? 'w-full max-w-[400px] print:w-[100mm] print:max-w-none'
              : 'w-full max-w-[520px] print:w-[148mm] print:max-w-none';

  const outerBorderClass = showCutLine
    ? isThermal
      ? 'border border-dashed border-black p-[3px] rounded-[4px] print:p-[2px]'
      : 'border border-dashed border-slate-400/80 p-[4px] rounded-[10px] bg-white/80 print:border-slate-500 print:rounded-none print:p-[2px]'
    : '';

  const printSizeGuardClass = isSmallLabel
    ? 'print:max-h-[38mm]'
    : size === '80x50'
      ? 'print:max-h-[48mm]'
      : isMedium
        ? 'print:max-h-[68mm]'
        : size === '100x150'
          ? 'print:max-h-[148mm]'
          : 'print:max-h-[206mm]';

  const headerStyle =
    isIndustrial
      ? { backgroundColor: '#0F172A', color: '#FFFFFF' }
      : isThermal
        ? { backgroundColor: '#000000', color: '#FFFFFF' }
        : { backgroundColor: '#FFFFFF', color: '#0F172A', borderBottom: `2px solid ${accent}` };

  const sectionBorder = isThermal ? 'border-black' : 'border-slate-200';
  const mutedText = isThermal ? 'text-black' : 'text-slate-500';
  const strongText = isThermal ? 'text-black' : 'text-slate-900';
  const subtleBg = isThermal ? 'bg-white' : 'bg-slate-50/70';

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
            : 'border-slate-900/20 rounded-[8px] shadow-[0_6px_20px_-10px_rgba(15,23,42,0.18)] print:shadow-none print:rounded-[2px]'
        } overflow-hidden flex flex-col`}
      >
        {/* Header Band — Company Identity & Ticket Reference */}
        <div
          style={headerStyle}
          className={`${isSmallLabel ? 'px-1.5 py-1' : isMini ? 'px-2 py-1.5' : 'px-3.5 py-2.5'} flex items-center justify-between gap-1.5`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <BrandEmblem
              mark={business.brandMark}
              logoUrl={business.logoUrl}
              companyName={companyName}
              accentColor={accent}
              monochrome={isThermal}
              inverted={isIndustrial || isThermal}
              size={isSmallLabel ? 'xxs' : isMini ? 'xs' : 'md'}
            />
            <div className="min-w-0 flex-1">
              <div
                className={`${isMicro ? 'text-[8.5px]' : isSlim ? 'text-[9.5px]' : isMini ? 'text-[11px]' : 'text-sm'} font-bold leading-none truncate`}
              >
                {companyName}
              </div>
              {!isMini && business.activitySubtitle && (
                <div
                  className={`text-[11px] leading-snug truncate mt-0.5 ${
                    isIndustrial || isThermal ? 'text-slate-200' : mutedText
                  }`}
                >
                  {business.activitySubtitle}
                </div>
              )}
              <div
                className={`${isSmallLabel ? 'text-[7.5px] font-semibold mt-0.5 leading-none' : 'text-[10px] leading-snug mt-0.5'} flex flex-wrap items-center gap-x-1 gap-y-0 tabular-nums font-mono ${
                  isIndustrial || isThermal ? 'text-slate-200' : mutedText
                }`}
              >
                {business.phone && <span dir="ltr">{business.phone}</span>}
                {!isMini && business.secondaryPhone && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr">{business.secondaryPhone}</span>
                  </>
                )}
              </div>
              {!isMini && business.address && (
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
            {!isSmallLabel && (
              <div
                className={`text-[9px] font-semibold tracking-wide ${
                  isIndustrial || isThermal ? 'text-slate-200' : mutedText
                }`}
              >
                {labels.title}
              </div>
            )}
            <div
              dir="ltr"
              className={`font-mono font-bold tabular-nums leading-tight ${
                isMicro ? 'text-[9px]' : isSlim ? 'text-[10px]' : isMini ? 'text-xs' : 'text-sm mt-0.5'
              }`}
            >
              {ticket.ticketNumber || 'FS-0000'}
            </div>
            {ticket.priority === 'urgent' && (
              <div
                className={`${isSmallLabel ? 'text-[8px]' : 'text-[10px]'} font-bold mt-0.5 ${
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

        {/* Status & Key Dates Bar */}
        <div
          className={`${isSmallLabel ? 'px-1.5 py-[2px] text-[7px] leading-tight' : isMini ? 'px-2 py-0.5 text-[9px]' : 'px-3.5 py-1.5 text-[11px]'} border-b ${sectionBorder} ${subtleBg} flex items-center justify-between gap-1`}
        >
          <div className="flex items-center gap-1 font-semibold truncate" style={!isThermal ? { color: accent } : undefined}>
            <span>{statusText}</span>
            {!isSmallLabel && ticket.parentTicketNumber && (
              <span className={`font-normal font-mono text-[10px] ${mutedText}`} dir="ltr">
                · {labels.warrantyRef}: {ticket.parentTicketNumber}
              </span>
            )}
          </div>
          <div className={`flex items-center gap-1 font-mono tabular-nums shrink-0 ${isSmallLabel ? 'text-[6.8px]' : 'text-[9.5px]'} ${mutedText}`}>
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
                  {labels.warranty} {ticket.warrantyDays}{lang === 'fr' ? 'j' : 'ي'}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Ultra-Compact HVAC Unit Sticker (60x40 / 70x40) — calibrated strictly to 40mm height */}
        {isSmallLabel ? (
          <div className={`${isMicro ? 'p-1 gap-1' : 'px-1.5 py-1 gap-1.5'} flex items-center justify-between`}>
            <div className="min-w-0 flex-1 space-y-[2px]">
              <div className="flex items-baseline justify-between gap-1">
                <span className={`${isMicro ? 'text-[8px]' : 'text-[8.5px]'} font-bold leading-tight truncate`}>
                  {ticket.clientName || '—'}
                </span>
                <span
                  dir="ltr"
                  className={`${isMicro ? 'text-[7px]' : 'text-[7.5px]'} font-mono tabular-nums shrink-0 ${strongText}`}
                >
                  {ticket.clientPhone || '—'}
                </span>
              </div>

              <div className={`pt-[2px] border-t ${sectionBorder}`}>
                <div className={`${isMicro ? 'text-[7.5px]' : 'text-[8px]'} font-semibold leading-tight truncate`}>
                  {deviceLabel || '—'}
                </div>
                {ticket.serialNumber && (
                  <div
                    dir="ltr"
                    className={`text-[6.8px] leading-tight font-mono truncate ${mutedText} ${isRtl ? 'text-right' : 'text-left'}`}
                  >
                    S/N: {ticket.serialNumber}
                  </div>
                )}
              </div>

              <div className={`${isMicro ? 'text-[7px]' : 'text-[7.5px]'} leading-tight line-clamp-1 ${mutedText}`}>
                {ticket.servicePerformed || ticket.reportedIssue || '—'}
              </div>

              {ticket.estimatedCost > 0 && (
                <div className={`pt-[2px] border-t ${sectionBorder} flex items-center justify-between text-[7.5px] leading-tight font-mono tabular-nums`}>
                  <span className={mutedText}>{labels.balance}</span>
                  <strong className={strongText}>{formatMoney(balance, ticket.currency)}</strong>
                </div>
              )}
            </div>

            <div className="shrink-0 flex flex-col items-center">
              <div className={`p-[2px] border ${sectionBorder} bg-white`}>
                <QRCodeSVG
                  value={qrPayload}
                  size={isMicro ? 40 : 44}
                  level="M"
                  fgColor="#000000"
                  bgColor="#FFFFFF"
                />
              </div>
            </div>
          </div>
        ) : isMini ? (
          <div className="p-2 flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <div>
                <div className={`text-[8.5px] ${mutedText}`}>{labels.client}</div>
                <div className="text-[11px] font-semibold leading-tight truncate">
                  {ticket.clientName || '—'}
                </div>
                <div dir="ltr" className={`text-[9.5px] font-mono tabular-nums ${isRtl ? 'text-right' : 'text-left'}`}>
                  {ticket.clientPhone || '—'}
                </div>
              </div>
              <div className={`pt-0.5 border-t ${sectionBorder}`}>
                <div className="text-[10px] font-medium leading-tight truncate">
                  {deviceLabel || '—'}
                </div>
                {ticket.serialNumber && (
                  <div dir="ltr" className={`text-[8.5px] font-mono truncate ${mutedText} ${isRtl ? 'text-right' : 'text-left'}`}>
                    S/N: {ticket.serialNumber}
                  </div>
                )}
              </div>
              <div className={`text-[9.5px] leading-tight line-clamp-2 ${mutedText}`}>
                {ticket.reportedIssue || '—'}
              </div>
              <div className={`pt-0.5 border-t ${sectionBorder} flex items-center justify-between text-[9.5px] font-mono tabular-nums`}>
                <span>{labels.balance}:</span>
                <strong className={strongText}>{formatMoney(balance, ticket.currency)}</strong>
              </div>
            </div>
            <div className="shrink-0 flex flex-col items-center gap-0.5">
              <div className={`p-0.5 border ${sectionBorder} bg-white`}>
                <QRCodeSVG
                  value={qrPayload}
                  size={58}
                  level="M"
                  fgColor="#000000"
                  bgColor="#FFFFFF"
                />
              </div>
              <span className={`text-[7.5px] ${mutedText}`}>{labels.scanHint}</span>
            </div>
          </div>
        ) : (
          /* Medium (100x70), Vertical A6 (100x150), and Full Sheet (A5) */
          <div className={`${isFullSheet ? 'p-4 space-y-3.5' : isMedium ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'}`}>
            {/* Client & Device Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className={`border ${sectionBorder} p-2 min-w-0`}>
                <div className={`text-[10px] font-medium ${mutedText} mb-0.5`}>{labels.client}</div>
                <div className="text-xs font-bold leading-snug truncate">
                  {ticket.clientName || '—'}
                </div>
                <div dir="ltr" className={`text-[11px] font-mono tabular-nums mt-0.5 ${isRtl ? 'text-right' : 'text-left'}`}>
                  {ticket.clientPhone || '—'}
                </div>
                {!isMedium && ticket.clientAddress && (
                  <div className={`text-[10px] mt-0.5 truncate ${mutedText}`}>
                    {ticket.clientAddress}
                  </div>
                )}
              </div>

              <div className={`border ${sectionBorder} p-2 min-w-0`}>
                <div className={`text-[10px] font-medium ${mutedText} mb-0.5`}>{labels.device}</div>
                <div className="text-xs font-bold leading-snug truncate">
                  {ticket.deviceType || '—'}
                </div>
                {(ticket.deviceBrand || ticket.deviceModel) && (
                  <div className={`text-[11px] truncate mt-0.5 ${strongText}`}>
                    {[ticket.deviceBrand, ticket.deviceModel].filter(Boolean).join(' ')}
                  </div>
                )}
                {ticket.serialNumber && (
                  <div
                    dir="ltr"
                    className={`text-[10px] font-mono tabular-nums mt-0.5 truncate ${mutedText} ${
                      isRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    {labels.serial}: {ticket.serialNumber}
                  </div>
                )}
              </div>
            </div>

            {/* Accessories & Condition */}
            {(!isMedium || ticket.accessories.length > 0) && (
              <div className={`text-[11px] flex flex-wrap items-center gap-x-2 gap-y-1 pb-2 border-b ${sectionBorder}`}>
                {ticket.accessories.length > 0 && (
                  <span>
                    <span className={`font-medium ${mutedText}`}>{labels.accessories}: </span>
                    <span className={`font-medium ${strongText}`}>{ticket.accessories.join(' · ')}</span>
                  </span>
                )}
                {!isMedium && ticket.conditionNotes && (
                  <span>
                    <span className={`font-medium ${mutedText}`}>{labels.condition}: </span>
                    <span>{ticket.conditionNotes}</span>
                  </span>
                )}
              </div>
            )}

            {/* Issue & Work Performed */}
            <div className="space-y-2">
              <div>
                <div className={`text-[10px] font-semibold ${mutedText} mb-0.5`}>{labels.issue}</div>
                <div
                  className={`${isMedium ? 'text-[11px] line-clamp-2' : 'text-xs'} leading-relaxed ${strongText} border ${sectionBorder} p-2 ${subtleBg}`}
                >
                  {ticket.reportedIssue || '—'}
                </div>
              </div>

              {!isMedium && (ticket.servicePerformed || isFullSheet) && (
                <div>
                  <div className={`text-[10px] font-semibold ${mutedText} mb-0.5`}>{labels.workDone}</div>
                  <div className={`text-xs leading-relaxed border ${sectionBorder} p-2 min-h-[36px]`}>
                    {ticket.servicePerformed || (isFullSheet ? '' : '—')}
                  </div>
                </div>
              )}
            </div>

            {/* Financial Summary & QR Block */}
            <div className={`pt-2 border-t ${sectionBorder} flex items-center justify-between gap-3`}>
              <div className="flex-1 min-w-0 space-y-2">
                <div className={`grid grid-cols-3 gap-1.5 border ${sectionBorder} p-2 ${subtleBg}`}>
                  <div>
                    <div className={`text-[9px] ${mutedText}`}>{labels.total}</div>
                    <div dir="ltr" className={`text-[11px] font-mono font-semibold tabular-nums ${isRtl ? 'text-right' : 'text-left'}`}>
                      {formatMoney(ticket.estimatedCost, ticket.currency)}
                    </div>
                  </div>
                  <div>
                    <div className={`text-[9px] ${mutedText}`}>{labels.deposit}</div>
                    <div dir="ltr" className={`text-[11px] font-mono tabular-nums ${isRtl ? 'text-right' : 'text-left'}`}>
                      {formatMoney(ticket.depositPaid, ticket.currency)}
                    </div>
                  </div>
                  <div>
                    <div className={`text-[9px] ${mutedText}`}>{labels.balance}</div>
                    <div
                      dir="ltr"
                      className={`text-[11px] font-mono font-bold tabular-nums ${isRtl ? 'text-right' : 'text-left'}`}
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
                </div>

                {!isMedium && ticket.notes && (
                  <div className={`text-[10px] leading-snug ${mutedText}`}>
                    <strong className={strongText}>{labels.notes}:</strong> {ticket.notes}
                  </div>
                )}
              </div>

              <div className="shrink-0 flex flex-col items-center gap-1">
                <div className={`p-1.5 border ${sectionBorder} bg-white`}>
                  <QRCodeSVG
                    value={qrPayload}
                    size={isMedium ? 68 : isFullSheet ? 96 : 82}
                    level="M"
                    fgColor="#000000"
                    bgColor="#FFFFFF"
                  />
                </div>
                <span className={`text-[9px] ${mutedText}`}>{labels.scanHint}</span>
              </div>
            </div>

            {/* Signatures (A5 sheet only) */}
            {isFullSheet && (
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className={`border ${sectionBorder} p-2.5 h-20 flex flex-col justify-between`}>
                  <span className={`text-[10px] font-medium ${mutedText}`}>{labels.signatureClient}</span>
                  <div className={`border-b border-dashed ${sectionBorder}`} />
                </div>
                <div className={`border ${sectionBorder} p-2.5 h-20 flex flex-col justify-between`}>
                  <span className={`text-[10px] font-medium ${mutedText}`}>{labels.signatureTech}</span>
                  <div className={`border-b border-dashed ${sectionBorder}`} />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer — Legal / Warranty Terms */}
        <div
          className={`border-t ${sectionBorder} ${subtleBg} ${
            isSmallLabel ? 'px-1.5 py-[2px] text-[6.3px]' : isMini ? 'px-2 py-0.5 text-[7.5px]' : 'px-3.5 py-2 text-[9px]'
          } leading-tight ${mutedText} flex items-center justify-between gap-2`}
        >
          <span className="truncate">
            {business.warrantyNote || (lang === 'fr' ? 'Conserver cette étiquette lors du retrait.' : 'يرجى الاحتفاظ بهذا الملصق عند الاستلام.')}
          </span>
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
