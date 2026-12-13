import { QRCodeSVG } from 'qrcode.react';
import { buildFicheDeepLink } from '../lib/validation';
import type {
  BusinessProfileData,
  ReferenceStickerSize,
  ReferenceUnitTag,
  ServiceTicketData,
  StickerLang,
  StickerTheme,
} from '../types';
import { BrandEmblem } from './BrandEmblem';

interface SecondaryRefStickerProps {
  ticket: ServiceTicketData;
  business: BusinessProfileData;
  refSize?: ReferenceStickerSize;
  themeOverride?: StickerTheme;
  langOverride?: StickerLang;
  unitTag?: ReferenceUnitTag;
  showCutLine?: boolean;
  showSpecs?: boolean;
  showSerial?: boolean;
  showNextMaint?: boolean;
  showPhone?: boolean;
  showClient?: boolean;
  compactForBatch?: boolean;
}

const UNIT_TAG_CODE: Record<ReferenceUnitTag, { shortFr: string; shortAr: string }> = {
  UI: { shortFr: 'U.I.', shortAr: 'داخلية' },
  UE: { shortFr: 'U.E.', shortAr: 'خارجية' },
  COMP: { shortFr: 'COMP', shortAr: 'ضاغط' },
  both: { shortFr: 'RÉF', shortAr: 'مرجع' },
};

export function SecondaryRefSticker({
  ticket,
  business,
  refSize = '50x30',
  themeOverride,
  langOverride,
  unitTag = 'UI',
  showCutLine = true,
  showSpecs = true,
  showSerial = true,
  showNextMaint = true,
  showPhone = true,
  showClient = true,
  compactForBatch = false,
}: SecondaryRefStickerProps) {
  const theme = themeOverride ?? ticket.stickerTheme;
  const lang = langOverride ?? ticket.stickerLang;
  const isThermal = theme === 'thermal';
  const isIndustrial = theme === 'industrial';
  const isRtl = lang === 'ar';
  const accent = isThermal ? '#000000' : business.accentColor || '#0F172A';

  const qrPayload = buildFicheDeepLink(ticket.ticketNumber || 'FC-0000');
  const companyName = business.companyName || (isRtl ? 'اسم مؤسستك' : 'Votre Entreprise');
  const unitCode = isRtl ? UNIT_TAG_CODE[unitTag].shortAr : UNIT_TAG_CODE[unitTag].shortFr;

  const isTiny = refSize === '40x25';
  const isStd = refSize === '50x30';

  // Exact proportional sizing matching 40×25, 50×30, and 60×40 mm thermal rolls
  const sizeClass = compactForBatch
    ? isTiny
      ? 'w-full print:w-[40mm] print:h-[25mm]'
      : isStd
        ? 'w-full print:w-[50mm] print:h-[30mm]'
        : 'w-full print:w-[60mm] print:h-[40mm]'
    : isTiny
      ? 'w-[248px] print:w-[40mm]'
      : isStd
        ? 'w-[300px] print:w-[50mm]'
        : 'w-[348px] print:w-[60mm]';

  // Single crisp OEM nameplate frame — ZERO triple-nested dashed box clutter
  const plateFrameClass = isThermal
    ? 'border-[1.5px] border-black rounded-[4px] bg-white'
    : 'border border-slate-900/20 rounded-[8px] bg-white shadow-[0_6px_20px_-10px_rgba(15,23,42,0.22)] print:shadow-none print:rounded-[3px]';

  const cutWrapperClass = showCutLine
    ? 'p-[5px] border border-dashed border-slate-400/80 rounded-[11px] bg-white/80 print:p-[1mm] print:rounded-none print:border-slate-500'
    : '';

  const ruleColor = isThermal ? 'border-black' : 'border-slate-200';
  const ink = isThermal ? 'text-black' : 'text-slate-950';
  const muted = isThermal ? 'text-black' : 'text-slate-500';

  // Theme-specific masthead & footer strip styles
  const headerBgStyle = isIndustrial
    ? { backgroundColor: '#0F172A', color: '#FFFFFF' }
    : isThermal
      ? { backgroundColor: '#000000', color: '#FFFFFF' }
      : { backgroundColor: '#FFFFFF', color: '#0F172A' };

  const footerBgStyle = isThermal
    ? { backgroundColor: '#FFFFFF', color: '#000000', borderTop: '1.5px solid #000000' }
    : { backgroundColor: '#0F172A', color: '#FFFFFF' };

  const unitBadgeStyle = isIndustrial
    ? { backgroundColor: '#FFFFFF', color: '#0F172A' }
    : isThermal
      ? { backgroundColor: '#FFFFFF', color: '#000000' }
      : { backgroundColor: accent, color: '#FFFFFF' };

  const hasSpecs = showSpecs && Boolean(ticket.refrigerantGas || ticket.capacity);
  const showFooter = (showPhone && Boolean(business.phone)) || (showNextMaint && Boolean(ticket.nextMaintenanceDate));

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className={`sticker-card-print inline-block select-text ${cutWrapperClass}`}>
      <div className={`${sizeClass} ${plateFrameClass} overflow-hidden flex flex-col`}>
        {/* Subtle top brand hairline for Classic theme */}
        {!isIndustrial && !isThermal && (
          <div className="h-[3px] w-full shrink-0" style={{ backgroundColor: accent }} />
        )}

        {/* OEM Nameplate Masthead */}
        <div
          style={headerBgStyle}
          className={`${isTiny ? 'px-2.5 py-1.5' : 'px-3 py-1.5'} flex items-center justify-between gap-2 shrink-0 ${
            !isIndustrial && !isThermal ? `border-b ${ruleColor}` : ''
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <BrandEmblem
              mark={business.brandMark}
              logoUrl={business.logoUrl}
              companyName={companyName}
              accentColor={accent}
              monochrome={isThermal}
              inverted={isIndustrial || isThermal}
              size="xs"
            />
            <span
              className={`${
                isTiny ? 'text-[10px]' : isStd ? 'text-[11px]' : 'text-[12px]'
              } font-bold tracking-tight truncate leading-none`}
            >
              {companyName}
            </span>
          </div>

          <span
            style={unitBadgeStyle}
            className={`${
              isTiny ? 'px-1.5 py-[2px] text-[8px]' : 'px-2 py-[3px] text-[9px]'
            } font-mono font-bold tracking-wider rounded-[3px] shrink-0 leading-none`}
          >
            {unitCode}
          </span>
        </div>

        {/* Main Split Body: Asset Data + Dedicated Vertical QR Column */}
        <div className="flex flex-1 items-stretch min-h-0">
          {/* Start Column: Asset ID & Technical Grid */}
          <div className={`${isTiny ? 'px-2.5 py-2' : 'px-3 py-2.5'} flex-1 min-w-0 flex flex-col justify-between gap-1.5`}>
            {/* Dominant Asset Reference (Readable from a ladder) */}
            <div className="min-w-0">
              <div className={`text-[8px] font-medium ${muted} leading-none mb-0.5`}>
                {isRtl ? 'رقم المرجع' : 'N° Référence'}
              </div>
              <div
                dir="ltr"
                className={`font-mono font-extrabold tracking-tight tabular-nums leading-none truncate ${
                  isTiny ? 'text-[13px]' : isStd ? 'text-[15.5px]' : 'text-[17.5px]'
                } ${ink} ${isRtl ? 'text-right' : 'text-left'}`}
              >
                {ticket.ticketNumber || 'FC-0000'}
              </div>
              {showClient && ticket.clientName && !isTiny && (
                <div className={`text-[9.5px] font-medium truncate mt-1 ${isThermal ? 'text-black' : 'text-slate-600'}`}>
                  {ticket.clientName}
                </div>
              )}
            </div>

            {/* Crisp 2-Column HVAC Technical Specs Grid */}
            {hasSpecs && (
              <div
                className={`grid grid-cols-2 border-t ${ruleColor} ${isTiny ? 'pt-1 gap-x-2' : 'pt-1.5 gap-x-2.5'}`}
              >
                {ticket.refrigerantGas && (
                  <div className="min-w-0">
                    <div className={`text-[7px] font-medium ${muted} leading-none`}>
                      {isRtl ? 'الغاز' : 'Gaz'}
                    </div>
                    <div
                      dir="ltr"
                      className={`font-mono font-bold tabular-nums leading-tight truncate mt-0.5 ${
                        isTiny ? 'text-[9.5px]' : 'text-[10.5px]'
                      } ${ink} ${isRtl ? 'text-right' : 'text-left'}`}
                    >
                      {ticket.refrigerantGas}
                    </div>
                  </div>
                )}
                {ticket.capacity && (
                  <div className="min-w-0">
                    <div className={`text-[7px] font-medium ${muted} leading-none`}>
                      {isRtl ? 'القدرة' : 'Capacité'}
                    </div>
                    <div
                      dir="ltr"
                      className={`font-mono font-bold tabular-nums leading-tight truncate mt-0.5 ${
                        isTiny ? 'text-[9.5px]' : 'text-[10.5px]'
                      } ${ink} ${isRtl ? 'text-right' : 'text-left'}`}
                    >
                      {ticket.capacity}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Serial Number Line */}
            {showSerial && !isTiny && ticket.serialNumber && (
              <div
                dir="ltr"
                className={`text-[8.5px] font-mono truncate ${muted} leading-none ${isRtl ? 'text-right' : 'text-left'}`}
              >
                S/N · {ticket.serialNumber}
              </div>
            )}
          </div>

          {/* Dedicated QR Column — Single Hairline Divider, Zero Inner Box */}
          <div
            className={`${
              isTiny ? 'w-[70px] px-2 py-2' : isStd ? 'w-[86px] px-2.5 py-2.5' : 'w-[100px] px-3 py-2.5'
            } shrink-0 border-s ${ruleColor} ${
              isThermal ? 'bg-white' : 'bg-slate-50/70'
            } flex flex-col items-center justify-center gap-1`}
          >
            <div className="bg-white p-[3px] rounded-[2px]">
              <QRCodeSVG
                value={qrPayload}
                size={isTiny ? 48 : isStd ? 60 : 72}
                level="M"
                fgColor="#000000"
                bgColor="#FFFFFF"
              />
            </div>
            <span
              className={`font-mono font-bold tracking-wider leading-none ${
                isTiny ? 'text-[6.5px]' : 'text-[7.5px]'
              } ${isThermal ? 'text-black' : 'text-slate-600'}`}
            >
              {isRtl ? 'امسح للملف' : 'SUIVI · QR'}
            </span>
          </div>
        </div>

        {/* High-Contrast Service Footer Strip (Instant Client Call + Next Maintenance) */}
        {showFooter && (
          <div
            style={footerBgStyle}
            className={`${
              isTiny ? 'px-2.5 py-1 text-[8.5px]' : 'px-3 py-1.5 text-[9.5px]'
            } flex items-center justify-between gap-2 shrink-0`}
          >
            {showPhone && business.phone ? (
              <div className="flex items-center gap-1.5 min-w-0 font-mono font-bold tabular-nums leading-none">
                <span className="opacity-75 text-[7.5px] font-sans font-semibold shrink-0">
                  {isRtl ? 'خدمة' : 'SAV'}
                </span>
                <span dir="ltr" className="truncate">
                  {business.phone}
                </span>
              </div>
            ) : (
              <span />
            )}

            {showNextMaint && ticket.nextMaintenanceDate && (
              <div
                dir="ltr"
                className="font-mono font-semibold tabular-nums leading-none shrink-0 flex items-center gap-1"
              >
                <span className="opacity-75 text-[7px] font-sans">
                  {isRtl ? 'صيانة' : 'ENT.'}
                </span>
                <span className={isTiny ? 'text-[7.5px]' : 'text-[8.5px]'}>
                  {ticket.nextMaintenanceDate}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
