import { useRef, useState } from 'react';
import { Download, Printer, SquarePen, X } from 'lucide-react';
import { UI_COPY } from '../lib/i18n';
import { STICKER_SIZE_META } from '../lib/presets';
import { loadPrinterPrefs, savePrinterPrefs } from '../lib/printerPrefs';
import { exportStickerToPng } from '../lib/stickerExport';
import { ALLOWED_STICKER_LANGS, ALLOWED_STICKER_SIZES, ALLOWED_STICKER_THEMES } from '../lib/validation';
import type {
  BusinessProfileData,
  ServiceTicketRecord,
  StickerLang,
  StickerSize,
  StickerTheme,
  UiLang,
} from '../types';
import { DeviceSticker } from './DeviceSticker';

interface PrintPreviewModalProps {
  ticket: ServiceTicketRecord;
  business: BusinessProfileData;
  uiLang: UiLang;
  onClose: () => void;
  onEdit: (ticket: ServiceTicketRecord) => void;
}

const EXACT_PAGE_MM: Record<StickerSize, string> = {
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
  onClose,
  onEdit,
}: PrintPreviewModalProps) {
  const t = UI_COPY[uiLang];
  const isFr = uiLang === 'fr';
  const [savedPrefs] = useState(() => loadPrinterPrefs());
  const primaryQrRef = useRef<HTMLDivElement | null>(null);

  const [size, setSize] = useState<StickerSize>(ticket.stickerSize);
  const [theme, setTheme] = useState<StickerTheme>(ticket.stickerTheme);
  const [lang, setLang] = useState<StickerLang>(ticket.stickerLang);
  const [copies, setCopies] = useState<1 | 2 | 3 | 4>(savedPrefs.defaultCopies);
  const [marginMm, setMarginMm] = useState<number>(savedPrefs.printMarginMm);
  const [showCutLine, setShowCutLine] = useState<boolean>(savedPrefs.showCutLine);
  const [exporting, setExporting] = useState(false);

  const persistPrefs = () => {
    savePrinterPrefs({
      ...savedPrefs,
      defaultCopies: copies,
      printMarginMm: marginMm,
      showCutLine,
    });
  };

  const handlePrint = () => {
    persistPrefs();
    window.print();
  };

  const handleDownloadPng = async () => {
    setExporting(true);
    persistPrefs();
    try {
      await exportStickerToPng({
        ticket,
        business,
        sizeKey: size,
        theme,
        qrContainer: primaryQrRef.current,
      });
    } finally {
      setExporting(false);
    }
  };

  const exactPageRule =
    copies === 1
      ? `@media print { @page { size: ${EXACT_PAGE_MM[size]}; margin: ${marginMm}mm; } }`
      : `@media print { @page { size: A4; margin: ${Math.max(4, marginMm)}mm; } }`;

  const copyIndexes = Array.from({ length: copies }, (_, idx) => idx);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-4 overflow-y-auto print-surface">
      <style>{exactPageRule}</style>
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[94vh] print-surface">
        {/* Top Action Bar */}
        <div className="no-print px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {t.livePreviewLabel} ·{' '}
              <span dir="ltr" className="font-mono text-slate-700">
                {ticket.ticketNumber}
              </span>
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {ticket.clientName} · {ticket.deviceType}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={exporting}
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {isFr ? 'Télécharger PNG' : 'تحميل PNG'}
            </button>
            <button
              type="button"
              onClick={() => onEdit(ticket)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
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

        {/* Thermal & Format Controls */}
        <div className="no-print px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={size}
              onChange={(e) => setSize(e.target.value as StickerSize)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono text-[11px] text-slate-900"
            >
              {ALLOWED_STICKER_SIZES.map((s) => (
                <option key={s} value={s}>
                  {STICKER_SIZE_META[s].dims}
                </option>
              ))}
            </select>

            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as StickerTheme)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900"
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
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900"
            >
              {ALLOWED_STICKER_LANGS.map((l) => (
                <option key={l} value={l}>
                  {l === 'bilingual' ? t.langBilingual : l === 'ar' ? t.langAr : t.langFr}
                </option>
              ))}
            </select>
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

        {/* Printable sticker canvas */}
        <div
          className="sticker-mat print-surface flex-1 overflow-y-auto p-6 sm:p-10 flex items-center justify-center"
          style={marginMm > 0 ? { padding: `${marginMm}mm` } : undefined}
        >
          <div className="flex flex-wrap items-start justify-center gap-6">
            {copyIndexes.map((copyIdx) => (
              <div
                key={copyIdx}
                ref={copyIdx === 0 ? primaryQrRef : undefined}
                className="space-y-1.5 flex flex-col items-center"
              >
                {copies > 1 && (
                  <span className="no-print text-[10px] font-semibold uppercase tracking-wider text-slate-500 font-mono">
                    #{copyIdx + 1}
                  </span>
                )}
                <DeviceSticker
                  ticket={ticket}
                  business={business}
                  sizeOverride={size}
                  themeOverride={theme}
                  langOverride={lang}
                  showCutLine={showCutLine}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
