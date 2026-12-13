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
  compactForBatch?: boolean;
}

const UNIT_TAG_LABEL: Record<ReferenceUnitTag, { fr: string; ar: string }> = {
  UI: { fr: 'U.I. (Int.)', ar: 'وحدة داخلية' },
  UE: { fr: 'U.E. (Ext.)', ar: 'وحدة خارجية' },
  COMP: { fr: 'COMP.', ar: 'الضاغط' },
  both: { fr: 'RÉF.', ar: 'مرجع' },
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
  compactForBatch = false,
}: SecondaryRefStickerProps) {
  const theme = themeOverride ?? ticket.stickerTheme;
  const lang = langOverride ?? ticket.stickerLang;
  const isThermal = theme === 'thermal';
  const isIndustrial = theme === 'industrial';
  const isRtl = lang === 'ar';
  const accent = isThermal ? '#000000' : business.accentColor || '#1D4ED8';

  const qrPayload = buildFicheDeepLink(ticket.ticketNumber || 'FC-0000');
  const companyName = business.companyName || (lang === 'ar' ? 'اسم مؤسستك' : 'Votre Entreprise');
  const unitLabel = lang === 'ar' ? UNIT_TAG_LABEL[unitTag].ar : UNIT_TAG_LABEL[unitTag].fr;
  const specsLine = [ticket.refrigerantGas, ticket.capacity].filter(Boolean).join(' · ');

  const isTiny = refSize === '40x25';
  const isStd = refSize === '50x30';

  const widthClass = compactForBatch
    ? isTiny
      ? 'w-full print:w-[40mm]'
      : isStd
        ? 'w-full print:w-[50mm]'
        : 'w-full print:w-[60mm]'
    : isTiny
      ? 'w-full max-w-[210px] print:w-[40mm] print:max-w-none'
      : isStd
        ? 'w-full max-w-[250px] print:w-[50mm] print:max-w-none'
        : 'w-full max-w-[290px] print:w-[60mm] print:max-w-none';

  const outerBorder = showCutLine
    ? isThermal
      ? 'border-2 border-dashed border-black'
      : 'border-2 border-dashed border-slate-400'
    : isThermal
      ? 'border border-black'
      : 'border border-slate-300';

  const headerStyle = isIndustrial
    ? { backgroundColor: '#111827', color: '#FFFFFF' }
    : isThermal
      ? { backgroundColor: '#FFFFFF', color: '#000000', borderBottom: '1.5px solid #000000' }
      : { backgroundColor: '#FFFFFF', color: '#111827', borderBottom: `1.5px solid ${accent}` };

  const mutedText = isThermal ? 'text-neutral-900' : 'text-slate-500';
  const strongText = isThermal ? 'text-black' : 'text-slate-900';
  const sectionBorder = isThermal ? 'border-black' : 'border-slate-200';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`sticker-card-print bg-white ${widthClass} ${outerBorder} ${
        showCutLine ? 'p-1 rounded-sm' : 'rounded-sm'
      } ${isThermal ? 'text-black' : 'text-slate-900'} select-text`}
    >
      <div className={`border ${isThermal ? 'border-black' : 'border-slate-300'} overflow-hidden flex flex-col`}>
        {/* Compact Header Band */}
        <div
          style={headerStyle}
          className={`${isTiny ? 'px-1.5 py-1' : 'px-2 py-1'} flex items-center justify-between gap-1.5`}
        >
          <div className="flex items-center gap-1 min-w-0 flex-1">
            <BrandEmblem
              mark={business.brandMark}
              logoUrl={business.logoUrl}
              companyName={companyName}
              accentColor={accent}
              monochrome={isThermal}
              inverted={isIndustrial}
              size="xs"
            />
            <span className={`${isTiny ? 'text-[8.5px]' : 'text-[9.5px]'} font-bold truncate leading-tight`}>
              {companyName}
            </span>
          </div>
          <span
            className={`${isTiny ? 'text-[7px]' : 'text-[8px]'} font-mono font-bold tracking-wider uppercase shrink-0 ${
              isIndustrial ? 'text-slate-200' : isThermal ? 'text-black' : 'text-blue-700'
            }`}
          >
            {unitLabel}
          </span>
        </div>

        {/* Essential Reference Body */}
        <div className={`${isTiny ? 'p-1.5 gap-1.5' : 'p-2 gap-2'} flex items-center justify-between`}>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className={`${isTiny ? 'text-[7px]' : 'text-[7.5px]'} font-semibold uppercase tracking-wider ${mutedText}`}>
              {lang === 'ar' ? 'مرجع الجهاز' : 'RÉF. FICHE'}
            </div>
            <div
              dir="ltr"
              className={`font-mono font-extrabold tabular-nums leading-none ${
                isTiny ? 'text-[10.5px]' : isStd ? 'text-[12px]' : 'text-[13px]'
              } ${strongText} ${isRtl ? 'text-right' : 'text-left'}`}
            >
              {ticket.ticketNumber || 'FC-0000'}
            </div>

            {showSpecs && specsLine && (
              <div
                dir="ltr"
                className={`pt-0.5 border-t ${sectionBorder} font-mono font-semibold tabular-nums truncate ${
                  isTiny ? 'text-[7.5px]' : 'text-[8.5px]'
                } ${strongText} ${isRtl ? 'text-right' : 'text-left'}`}
              >
                {specsLine}
              </div>
            )}

            {showSerial && !isTiny && ticket.serialNumber && (
              <div
                dir="ltr"
                className={`font-mono truncate text-[7.5px] ${mutedText} ${isRtl ? 'text-right' : 'text-left'}`}
              >
                S/N: {ticket.serialNumber}
              </div>
            )}

            {showPhone && business.phone && (
              <div
                dir="ltr"
                className={`font-mono font-bold tabular-nums leading-tight ${
                  isTiny ? 'text-[8px]' : 'text-[9px]'
                } ${isThermal ? 'text-black' : 'text-blue-700'} ${isRtl ? 'text-right' : 'text-left'}`}
              >
                {business.phone}
              </div>
            )}

            {showNextMaint && !isTiny && ticket.nextMaintenanceDate && (
              <div
                dir="ltr"
                className={`font-mono tabular-nums text-[7.5px] ${mutedText} ${isRtl ? 'text-right' : 'text-left'}`}
              >
                {lang === 'ar' ? 'صيانة:' : 'ENT:'} {ticket.nextMaintenanceDate}
              </div>
            )}
          </div>

          <div className="shrink-0 flex flex-col items-center gap-0.5">
            <div className={`p-0.5 border ${sectionBorder} bg-white`}>
              <QRCodeSVG
                value={qrPayload}
                size={isTiny ? 40 : isStd ? 50 : 58}
                level="M"
                fgColor="#000000"
                bgColor="#FFFFFF"
              />
            </div>
            <span className="text-[6.5px] font-mono uppercase tracking-wider text-slate-500">
              {lang === 'ar' ? 'امسح QR' : 'SCAN'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
