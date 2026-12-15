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
  trackToken?: string;
  onClose: () => void;
  onEdit: (ticket: ServiceTicketRecord) => void;
}

const EXACT_PAGE_DIMS: Record<StickerSize, { w: number; h: number }> = {
  '60x40': { w: 60, h: 40 },
  '70x40': { w: 70, h: 40 },
  '80x50': { w: 80, h: 50 },
  '100x70': { w: 100, h: 70 },
  '100x150': { w: 100, h: 150 },
  a5: { w: 148, h: 210 },
};

export function PrintPreviewModal({
  ticket,
  business,
  uiLang,
  trackToken,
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
  const [paperMode, setPaperMode] = useState<'thermal' | 'a4'>(
    ticket.stickerSize === 'a5' || ticket.stickerSize === '100x150' ? 'a4' : 'thermal',
  );
  const [copies, setCopies] = useState<1 | 2 | 3 | 4>(savedPrefs.defaultCopies);
  const [marginMm, setMarginMm] = useState<number>(Math.min(savedPrefs.printMarginMm, 4));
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
        lang,
        qrContainer: primaryQrRef.current,
      });
    } finally {
      setExporting(false);
    }
  };

  const dims = EXACT_PAGE_DIMS[size];
  const safeThermalPad = dims.h <= 40 ? Math.min(marginMm, 2) : Math.min(marginMm, 3);

  // In Thermal Exact mode: @page margin is 0, and each sticker slot has exact W×H mm with padding inside it!
  // This mathematically guarantees 1 sticker = EXACTLY 1 single page, never split across 2 pages.
  const exactPageRule =
    paperMode === 'thermal'
      ? `@media print {
          @page { size: ${dims.w}mm ${dims.h}mm; margin: 0mm !important; }
          .sticker-print-slot-exact {
            width: ${dims.w}mm !important;
            height: ${dims.h}mm !important;
            max-height: ${dims.h}mm !important;
            padding: ${safeThermalPad}mm !important;
          }
          .sticker-print-slot-exact .sticker-card-print {
            width: 100% !important;
            max-width: 100% !important;
            max-height: 100% !important;
          }
        }`
      : `@media print {
          @page { size: A4 portrait; margin: ${Math.max(5, marginMm)}mm; }
        }`;

  const effectivePaperMode = paperMode;

  const copyIndexes = Array.from({ length: copies }, (_, idx) => idx);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-3 sm:p-4 overflow-y-auto print-surface">
      <style>{exactPageRule}</style>
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[94vh] print-surface shadow-2xl">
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {isFr ? 'Télécharger PNG' : 'تحميل PNG'}
            </button>
            <button
              type="button"
              onClick={() => onEdit(ticket)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-xl hover:bg-slate-50 whitespace-nowrap"
            >
              <SquarePen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.actionEdit}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              {t.printNow}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.cancel}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Thermal & Format Controls */}
        <div className="no-print px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {/* Paper Mode Toggle: Exact Thermal vs Standard A4 */}
            <div className="inline-flex items-center p-0.5 bg-slate-200/80 rounded-lg">
              <button
                type="button"
                onClick={() => setPaperMode('thermal')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  paperMode === 'thermal' ? 'bg-white text-slate-950 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {isFr ? 'Format exact' : 'مقاس دقيق'}
              </button>
              <button
                type="button"
                onClick={() => setPaperMode('a4')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  paperMode === 'a4' ? 'bg-white text-slate-950 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {isFr ? 'Feuille A4' : 'ورقة A4'}
              </button>
            </div>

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

        {/* Helpful print tip banner (no-print) */}
        <div className="no-print px-4 sm:px-5 py-2 bg-amber-50/70 border-b border-amber-200/70 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            {effectivePaperMode === 'thermal'
              ? isFr
                ? `Bon de Reçu exact ${dims.w}×${dims.h} mm (1 page par reçu). Dans l’impression, choisissez « Marges : Aucune » et cochez « Graphiques d’arrière-plan ».`
                : `وصل استلام دقيق ${dims.w}×${dims.h} مم (صفحة واحدة لكل وصل). في نافذة الطباعة اختر «الهوامش: بدون / Aucune» وفعّل «رسومات الخلفية».`
              : isFr
                ? 'Mode feuille A4 : idéal pour imprimer ou enregistrer le Bon de Reçu client en PDF sur 1 page A4.'
                : 'وضع ورقة A4: مناسب لطباعة وصل استلام الزبون أو حفظه كملف PDF في صفحة A4 واحدة.'}
          </span>
          {trackToken && (
            <span className="font-semibold text-emerald-800 whitespace-nowrap">
              {isFr ? 'QR client → Suivi en direct actif' : 'رمز QR مرتبط بصفحة التتبع المباشر'}
            </span>
          )}
        </div>

        {/* Printable sticker canvas */}
        <div className="sticker-mat print-surface flex-1 overflow-y-auto p-6 sm:p-10 flex items-center justify-center">
          <div
            className={
              effectivePaperMode === 'thermal'
                ? 'flex flex-wrap items-start justify-center gap-6 print:block print:gap-0'
                : 'flex flex-wrap items-start justify-center gap-4 print:flex print:flex-wrap print:justify-start print:gap-3'
            }
          >
            {copyIndexes.map((copyIdx) => (
              <div
                key={copyIdx}
                ref={copyIdx === 0 ? primaryQrRef : undefined}
                className={`sticker-print-slot flex flex-col items-center gap-1.5 ${
                  effectivePaperMode === 'thermal'
                    ? 'sticker-print-slot-exact sticker-print-slot-page'
                    : ''
                }`}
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
                  trackToken={trackToken}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
