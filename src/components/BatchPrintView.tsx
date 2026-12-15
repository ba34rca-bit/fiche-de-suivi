import { useState } from 'react';
import { ArrowLeft, ArrowRight, Printer } from 'lucide-react';
import { UI_COPY } from '../lib/i18n';
import { loadPrinterPrefs } from '../lib/printerPrefs';
import type {
  BusinessProfileData,
  ServiceTicketRecord,
  StickerSize,
  StickerTheme,
  UiLang,
} from '../types';
import { DeviceSticker } from './DeviceSticker';

interface BatchPrintViewProps {
  tickets: ServiceTicketRecord[];
  business: BusinessProfileData;
  uiLang: UiLang;
  trackTokensByTicketId?: Record<string, string>;
  onBack: () => void;
}

export function BatchPrintView({
  tickets,
  business,
  uiLang,
  trackTokensByTicketId,
  onBack,
}: BatchPrintViewProps) {
  const t = UI_COPY[uiLang];
  const isRtl = uiLang === 'ar';
  const [savedPrefs] = useState(() => loadPrinterPrefs());

  const [columns, setColumns] = useState<2 | 3 | 4>(3);
  const [sizeOverride, setSizeOverride] = useState<StickerSize>('70x40');
  const [themeOverride, setThemeOverride] = useState<StickerTheme>('thermal');

  if (tickets.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
        <p className="text-sm text-slate-600 mb-5">{t.batchEmpty}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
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
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {t.printSheetBtn}
          </button>
        </div>
      </div>

      <div className="sticker-mat print-surface border border-slate-200 rounded-2xl p-6">
        <div className={`grid ${gridClass} gap-3`}>
          {tickets.map((ticket) => (
            <DeviceSticker
              key={ticket.id}
              ticket={ticket}
              business={business}
              sizeOverride={sizeOverride}
              themeOverride={themeOverride}
              showCutLine={savedPrefs.showCutLine}
              trackToken={trackTokensByTicketId?.[ticket.id]}
              compactForBatch
            />
          ))}
        </div>
      </div>
    </div>
  );
}
