import { useState } from 'react';
import { ArrowLeft, ArrowRight, Printer } from 'lucide-react';
import { UI_COPY } from '../lib/i18n';
import { loadPrinterPrefs } from '../lib/printerPrefs';
import type {
  BusinessProfileData,
  PrintStickerMode,
  ReferenceStickerSize,
  ReferenceUnitTag,
  ServiceTicketRecord,
  StickerSize,
  StickerTheme,
  UiLang,
} from '../types';
import { DeviceSticker } from './DeviceSticker';
import { SecondaryRefSticker } from './SecondaryRefSticker';

interface BatchPrintViewProps {
  tickets: ServiceTicketRecord[];
  business: BusinessProfileData;
  uiLang: UiLang;
  onBack: () => void;
}

export function BatchPrintView({ tickets, business, uiLang, onBack }: BatchPrintViewProps) {
  const t = UI_COPY[uiLang];
  const isRtl = uiLang === 'ar';
  const isFr = uiLang === 'fr';
  const [savedPrefs] = useState(() => loadPrinterPrefs());

  const [mode, setMode] = useState<PrintStickerMode>('duo');
  const [columns, setColumns] = useState<2 | 3 | 4>(3);
  const [sizeOverride, setSizeOverride] = useState<StickerSize>('70x40');
  const [refSize, setRefSize] = useState<ReferenceStickerSize>(savedPrefs.defaultRefSize);
  const [unitTag, setUnitTag] = useState<ReferenceUnitTag>(savedPrefs.defaultUnitTag);
  const [themeOverride, setThemeOverride] = useState<StickerTheme>('thermal');

  if (tickets.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
        <p className="text-sm text-slate-600 mb-5">{t.batchEmpty}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
        >
          {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
          {t.batchGoTickets}
        </button>
      </div>
    );
  }

  const gridClass =
    columns === 2
      ? 'grid-cols-1 md:grid-cols-2 print:grid-cols-2'
      : columns === 3
        ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3 print:grid-cols-3'
        : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4 print:grid-cols-4';

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{t.batchTitle}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {t.batchSubtitle} · <span className="font-mono tabular-nums">{tickets.length}</span>{' '}
            {t.selectedCount}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
            {(
              [
                { key: 'primary', label: isFr ? 'Principal' : 'الأساسي' },
                { key: 'reference', label: isFr ? 'Réf.' : 'المرجع' },
                { key: 'duo', label: isFr ? 'Duo' : 'معاً' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setMode(item.key)}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                  mode === item.key ? 'bg-white text-slate-900 font-semibold shadow-xs' : 'text-slate-600'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
            {([2, 3, 4] as const).map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setColumns(col)}
                className={`px-2.5 py-1 text-xs rounded-md font-mono transition-colors ${
                  columns === col ? 'bg-white text-slate-900 font-semibold shadow-xs' : 'text-slate-600'
                }`}
              >
                {col}×
              </button>
            ))}
          </div>

          {mode !== 'reference' && (
            <select
              value={sizeOverride}
              onChange={(e) => setSizeOverride(e.target.value as StickerSize)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono"
            >
              <option value="60x40">60 × 40 mm</option>
              <option value="70x40">70 × 40 mm</option>
              <option value="80x50">80 × 50 mm</option>
              <option value="100x70">100 × 70 mm</option>
              <option value="100x150">100 × 150 mm</option>
            </select>
          )}

          {mode !== 'primary' && (
            <>
              <select
                value={refSize}
                onChange={(e) => setRefSize(e.target.value as ReferenceStickerSize)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono"
              >
                <option value="40x25">Réf 40×25</option>
                <option value="50x30">Réf 50×30</option>
                <option value="60x40">Réf 60×40</option>
              </select>
              <select
                value={unitTag}
                onChange={(e) => setUnitTag(e.target.value as ReferenceUnitTag)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="UI">U.I.</option>
                <option value="UE">U.E.</option>
                <option value="COMP">COMP.</option>
                <option value="both">RÉF.</option>
              </select>
            </>
          )}

          <select
            value={themeOverride}
            onChange={(e) => setThemeOverride(e.target.value as StickerTheme)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="thermal">{t.themeThermal}</option>
            <option value="classic">{t.themeClassic}</option>
            <option value="industrial">{t.themeIndustrial}</option>
          </select>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {t.printSheetBtn}
          </button>
        </div>
      </div>

      <div className="sticker-mat print-surface border border-slate-200 rounded-xl p-6">
        <div className={`grid ${gridClass} gap-3`}>
          {tickets.flatMap((ticket) => {
            const nodes = [];
            if (mode !== 'reference') {
              nodes.push(
                <DeviceSticker
                  key={`${ticket.id}-main`}
                  ticket={ticket}
                  business={business}
                  sizeOverride={sizeOverride}
                  themeOverride={themeOverride}
                  showCutLine={savedPrefs.showCutLine}
                  compactForBatch
                />,
              );
            }
            if (mode !== 'primary') {
              nodes.push(
                <SecondaryRefSticker
                  key={`${ticket.id}-ref`}
                  ticket={ticket}
                  business={business}
                  refSize={refSize}
                  themeOverride={themeOverride}
                  unitTag={unitTag}
                  showCutLine={savedPrefs.showCutLine}
                  compactForBatch
                />,
              );
            }
            return nodes;
          })}
        </div>
      </div>
    </div>
  );
}
