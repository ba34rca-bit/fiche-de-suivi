import { useRef, useState } from 'react';
import { Download, Printer, SquarePen, X } from 'lucide-react';
import { UI_COPY } from '../lib/i18n';
import { STICKER_SIZE_META } from '../lib/presets';
import { loadPrinterPrefs, savePrinterPrefs } from '../lib/printerPrefs';
import { exportStickerToPng } from '../lib/stickerExport';
import { ALLOWED_STICKER_LANGS, ALLOWED_STICKER_SIZES, ALLOWED_STICKER_THEMES } from '../lib/validation';
import type {
  BusinessProfileData,
  PrintStickerMode,
  ReferenceStickerSize,
  ReferenceUnitTag,
  ServiceTicketRecord,
  StickerLang,
  StickerSize,
  StickerTheme,
  UiLang,
} from '../types';
import { DeviceSticker } from './DeviceSticker';
import { SecondaryRefSticker } from './SecondaryRefSticker';

interface PrintPreviewModalProps {
  ticket: ServiceTicketRecord;
  business: BusinessProfileData;
  uiLang: UiLang;
  initialMode?: PrintStickerMode;
  onClose: () => void;
  onEdit: (ticket: ServiceTicketRecord) => void;
}

const EXACT_PAGE_MM: Record<StickerSize | ReferenceStickerSize, string> = {
  '40x25': '40mm 25mm',
  '50x30': '50mm 30mm',
  '60x40': '60mm 40mm',
  '70x40': '70mm 40mm',
  '80x50': '80mm 50mm',
  '100x70': '100mm 70mm',
  '100x150': '100mm 150mm',
  a5: '148mm 210mm',
};

export function PrintPreviewModal({
  ticket,
  business,
  uiLang,
  initialMode,
  onClose,
  onEdit,
}: PrintPreviewModalProps) {
  const t = UI_COPY[uiLang];
  const isFr = uiLang === 'fr';
  const [savedPrefs] = useState(() => loadPrinterPrefs());
  const primaryQrRef = useRef<HTMLDivElement | null>(null);
  const refQrRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<PrintStickerMode>(initialMode ?? savedPrefs.defaultPrintMode);
  const [size, setSize] = useState<StickerSize>(ticket.stickerSize);
  const [refSize, setRefSize] = useState<ReferenceStickerSize>(savedPrefs.defaultRefSize);
  const [unitTag, setUnitTag] = useState<ReferenceUnitTag>(savedPrefs.defaultUnitTag);
  const [theme, setTheme] = useState<StickerTheme>(ticket.stickerTheme);
  const [lang, setLang] = useState<StickerLang>(ticket.stickerLang);
  const [copies, setCopies] = useState<1 | 2 | 3 | 4>(savedPrefs.defaultCopies);
  const [marginMm, setMarginMm] = useState<number>(savedPrefs.printMarginMm);
  const [showCutLine, setShowCutLine] = useState<boolean>(savedPrefs.showCutLine);
  const [refShowSpecs, setRefShowSpecs] = useState<boolean>(savedPrefs.refShowSpecs);
  const [refShowSerial, setRefShowSerial] = useState<boolean>(savedPrefs.refShowSerial);
  const [refShowNextMaint, setRefShowNextMaint] = useState<boolean>(savedPrefs.refShowNextMaint);
  const [refShowPhone, setRefShowPhone] = useState<boolean>(savedPrefs.refShowPhone);
  const [refShowClient, setRefShowClient] = useState<boolean>(savedPrefs.refShowClient);
  const [exporting, setExporting] = useState(false);

  const persistPrefs = () => {
    savePrinterPrefs({
      ...savedPrefs,
      defaultRefSize: refSize,
      defaultPrintMode: mode,
      defaultCopies: copies,
      defaultUnitTag: unitTag,
      printMarginMm: marginMm,
      showCutLine,
      refShowSpecs,
      refShowSerial,
      refShowNextMaint,
      refShowPhone,
      refShowClient,
    });
  };

  const handlePrint = () => {
    persistPrefs();
    window.print();
  };

  const handleDownloadPng = async (variant: 'primary' | 'reference') => {
    setExporting(true);
    persistPrefs();
    try {
      await exportStickerToPng({
        variant,
        ticket,
        business,
        sizeKey: variant === 'reference' ? refSize : size,
        theme,
        unitTag,
        showSpecs: refShowSpecs,
        showSerial: refShowSerial,
        showNextMaint: refShowNextMaint,
        showPhone: refShowPhone,
        showClient: refShowClient,
        qrContainer: variant === 'reference' ? refQrRef.current : primaryQrRef.current,
      });
    } finally {
      setExporting(false);
    }
  };

  // Exact physical roll @page rule for single sticker thermal printing
  const exactPageRule =
    copies === 1 && mode === 'primary'
      ? `@media print { @page { size: ${EXACT_PAGE_MM[size]}; margin: ${marginMm}mm; } }`
      : copies === 1 && mode === 'reference'
        ? `@media print { @page { size: ${EXACT_PAGE_MM[refSize]}; margin: ${marginMm}mm; } }`
        : `@media print { @page { size: A4; margin: ${Math.max(4, marginMm)}mm; } }`;

  const copyIndexes = Array.from({ length: copies }, (_, idx) => idx);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-4 overflow-y-auto print-surface">
      <style>{exactPageRule}</style>
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[94vh] print-surface">
        {/* Top Action Bar */}
        <div className="no-print px-4 sm:px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {t.livePreviewLabel} · <span className="font-mono text-blue-700">{ticket.ticketNumber}</span>
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {ticket.clientName} · {ticket.deviceType}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {mode !== 'reference' && (
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleDownloadPng('primary')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {isFr ? 'PNG Princ.' : 'PNG أساسي'}
              </button>
            )}
            {mode !== 'primary' && (
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleDownloadPng('reference')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {isFr ? 'PNG Réf.' : 'PNG مرجع'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onEdit(ticket)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <SquarePen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.actionEdit}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              {t.printNow}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.cancel}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Switcher & Thermal Controls */}
        <div className="no-print px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
              {(
                [
                  { key: 'primary', label: isFr ? 'Principale' : 'الأساسي' },
                  { key: 'reference', label: isFr ? 'Réf. secondaire' : 'المرجع الثانوي' },
                  { key: 'duo', label: isFr ? 'Duo (Les 2)' : 'معاً (الاثنان)' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setMode(item.key)}
                  className={`px-3 py-1 rounded-md text-xs transition-colors whitespace-nowrap ${
                    mode === item.key
                      ? 'bg-white text-slate-900 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-medium">{isFr ? 'Copies :' : 'النسخ:'}</span>
                <div className="flex items-center gap-0.5 p-0.5 bg-slate-200/70 rounded-lg">
                  {([1, 2, 3, 4] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCopies(n)}
                      className={`px-2 py-0.5 rounded font-mono text-[11px] ${
                        copies === n ? 'bg-white text-slate-900 font-semibold' : 'text-slate-600'
                      }`}
                    >
                      {n}×
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-1.5 text-slate-600">
                <span>{isFr ? 'Marge (mm)' : 'هامش (mm)'}</span>
                <input
                  type="number"
                  min={0}
                  max={15}
                  dir="ltr"
                  value={marginMm}
                  onChange={(e) => setMarginMm(Math.min(15, Math.max(0, Number(e.target.value) || 0)))}
                  className="w-12 px-1.5 py-0.5 font-mono text-[11px] bg-white border border-slate-200 rounded"
                />
              </label>

              <label className="flex items-center gap-1.5 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showCutLine}
                  onChange={(e) => setShowCutLine(e.target.checked)}
                />
                <span>{isFr ? 'Découpe' : 'خط القص'}</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {mode !== 'reference' && (
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-medium">{isFr ? 'Principale :' : 'الأساسي:'}</span>
                <select
                  value={size}
                  onChange={(e) => setSize(e.target.value as StickerSize)}
                  className="px-2 py-1 bg-white border border-slate-200 rounded-md font-mono text-[11px] text-slate-900"
                >
                  {ALLOWED_STICKER_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {STICKER_SIZE_META[s].dims}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {mode !== 'primary' && (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-medium">{isFr ? 'Réf. :' : 'المرجع:'}</span>
                  <select
                    value={refSize}
                    onChange={(e) => setRefSize(e.target.value as ReferenceStickerSize)}
                    className="px-2 py-1 bg-white border border-slate-200 rounded-md font-mono text-[11px] text-slate-900"
                  >
                    <option value="40x25">40 × 25 mm</option>
                    <option value="50x30">50 × 30 mm</option>
                    <option value="60x40">60 × 40 mm</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-medium">{isFr ? 'Unité :' : 'الموضع:'}</span>
                  <select
                    value={unitTag}
                    onChange={(e) => setUnitTag(e.target.value as ReferenceUnitTag)}
                    className="px-2 py-1 bg-white border border-slate-200 rounded-md text-xs text-slate-900"
                  >
                    <option value="UI">{isFr ? 'U.I. (Int.)' : 'وحدة داخلية'}</option>
                    <option value="UE">{isFr ? 'U.E. (Ext.)' : 'وحدة خارجية'}</option>
                    <option value="COMP">{isFr ? 'Compresseur' : 'الضاغط'}</option>
                    <option value="both">{isFr ? 'Réf. générale' : 'مرجع عام'}</option>
                  </select>
                </div>
              </>
            )}

            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as StickerTheme)}
              className="px-2 py-1 bg-white border border-slate-200 rounded-md text-xs text-slate-900"
            >
              {ALLOWED_STICKER_THEMES.map((th) => (
                <option key={th} value={th}>
                  {th === 'classic' ? t.themeClassic : th === 'thermal' ? t.themeThermal : t.themeIndustrial}
                </option>
              ))}
            </select>

            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as StickerLang)}
              className="px-2 py-1 bg-white border border-slate-200 rounded-md text-xs text-slate-900"
            >
              {ALLOWED_STICKER_LANGS.map((l) => (
                <option key={l} value={l}>
                  {l === 'bilingual' ? t.langBilingual : l === 'ar' ? t.langAr : t.langFr}
                </option>
              ))}
            </select>
          </div>

          {mode !== 'primary' && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 border-t border-slate-200/80 text-[11px] text-slate-600">
              <span className="font-semibold text-slate-700">
                {isFr ? 'Champs sur la réf. :' : 'حقول الملصق الثانوي:'}
              </span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={refShowSpecs}
                  onChange={(e) => setRefShowSpecs(e.target.checked)}
                />
                <span>{isFr ? 'Gaz / Puissance' : 'الغاز / القدرة'}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={refShowSerial}
                  onChange={(e) => setRefShowSerial(e.target.checked)}
                />
                <span>S/N</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={refShowPhone}
                  onChange={(e) => setRefShowPhone(e.target.checked)}
                />
                <span>{isFr ? 'Téléphone' : 'الهاتف'}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={refShowClient}
                  onChange={(e) => setRefShowClient(e.target.checked)}
                />
                <span>{isFr ? 'Nom client' : 'اسم الزبون'}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={refShowNextMaint}
                  onChange={(e) => setRefShowNextMaint(e.target.checked)}
                />
                <span>{isFr ? 'Prochain entretien' : 'الصيانة القادمة'}</span>
              </label>
            </div>
          )}
        </div>

        {/* Printable sticker canvas */}
        <div
          className="sticker-mat print-surface flex-1 overflow-y-auto p-6 sm:p-8 flex items-center justify-center"
          style={marginMm > 0 ? { padding: `${marginMm}mm` } : undefined}
        >
          <div className="flex flex-wrap items-start justify-center gap-6">
            {copyIndexes.map((copyIdx) => (
              <div key={copyIdx} className="flex flex-wrap items-start justify-center gap-4">
                {mode !== 'reference' && (
                  <div
                    ref={copyIdx === 0 ? primaryQrRef : undefined}
                    className="space-y-1.5 flex flex-col items-center"
                  >
                    <span className="no-print text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      {isFr ? 'Étiquette principale' : 'الملصق الرئيسي'}
                      {copies > 1 ? ` #${copyIdx + 1}` : ''}
                    </span>
                    <DeviceSticker
                      ticket={ticket}
                      business={business}
                      sizeOverride={size}
                      themeOverride={theme}
                      langOverride={lang}
                      showCutLine={showCutLine}
                    />
                  </div>
                )}

                {mode !== 'primary' && (
                  <div
                    ref={copyIdx === 0 ? refQrRef : undefined}
                    className="space-y-1.5 flex flex-col items-center"
                  >
                    <span className="no-print text-[11px] font-medium text-slate-700">
                      {isFr ? 'Étiquette de référence (secondaire)' : 'الملصق الثانوي (مرجع الجهاز)'}
                      {copies > 1 ? ` #${copyIdx + 1}` : ''}
                    </span>
                    <SecondaryRefSticker
                      ticket={ticket}
                      business={business}
                      refSize={refSize}
                      themeOverride={theme}
                      langOverride={lang}
                      unitTag={unitTag}
                      showCutLine={showCutLine}
                      showSpecs={refShowSpecs}
                      showSerial={refShowSerial}
                      showNextMaint={refShowNextMaint}
                      showPhone={refShowPhone}
                      showClient={refShowClient}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
