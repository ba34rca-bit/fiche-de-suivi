import { useState } from 'react';
import { Printer, SquarePen, X } from 'lucide-react';
import { UI_COPY } from '../lib/i18n';
import { STICKER_SIZE_META } from '../lib/presets';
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

export function PrintPreviewModal({
  ticket,
  business,
  uiLang,
  onClose,
  onEdit,
}: PrintPreviewModalProps) {
  const t = UI_COPY[uiLang];
  const [size, setSize] = useState<StickerSize>(ticket.stickerSize);
  const [theme, setTheme] = useState<StickerTheme>(ticket.stickerTheme);
  const [lang, setLang] = useState<StickerLang>(ticket.stickerLang);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto print-surface">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh] print-surface">
        <div className="no-print px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              {t.livePreviewLabel} · <span className="font-mono">{ticket.ticketNumber}</span>
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {ticket.clientName} · {ticket.deviceType}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onEdit(ticket)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <SquarePen className="w-3.5 h-3.5" />
              {t.actionEdit}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              {t.printNow}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.cancel}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline quick controls */}
        <div className="no-print px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-500 font-medium">{t.stickerSizeLabel}:</span>
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
              {ALLOWED_STICKER_SIZES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSize(s)}
                  className={`px-2.5 py-1 rounded-md font-mono text-[11px] transition-colors whitespace-nowrap ${
                    size === s
                      ? 'bg-white text-slate-900 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {STICKER_SIZE_META[s].dims.replace(/\s/g, '')}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-500 font-medium">{t.stickerThemeLabel}:</span>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as StickerTheme)}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs text-slate-900"
            >
              {ALLOWED_STICKER_THEMES.map((th) => (
                <option key={th} value={th}>
                  {th === 'classic' ? t.themeClassic : th === 'thermal' ? t.themeThermal : t.themeIndustrial}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-500 font-medium">{t.stickerLangLabel}:</span>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as StickerLang)}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs text-slate-900"
            >
              {ALLOWED_STICKER_LANGS.map((l) => (
                <option key={l} value={l}>
                  {l === 'bilingual' ? t.langBilingual : l === 'ar' ? t.langAr : t.langFr}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Printable sticker canvas */}
        <div className="sticker-mat print-surface flex-1 overflow-y-auto p-8 flex items-center justify-center">
          <DeviceSticker
            ticket={ticket}
            business={business}
            sizeOverride={size}
            themeOverride={theme}
            langOverride={lang}
          />
        </div>
      </div>
    </div>
  );
}
