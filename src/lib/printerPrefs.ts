import type { PrintStickerMode, ReferenceStickerSize, ReferenceUnitTag } from '../types';

export interface ThermalPrinterPrefs {
  defaultRefSize: ReferenceStickerSize;
  defaultPrintMode: PrintStickerMode;
  defaultCopies: 1 | 2 | 3 | 4;
  defaultUnitTag: ReferenceUnitTag;
  printMarginMm: number;
  showCutLine: boolean;
  refShowSpecs: boolean;
  refShowSerial: boolean;
  refShowNextMaint: boolean;
  refShowPhone: boolean;
  refShowClient: boolean;
  technicians: string[];
}

const PREFS_KEY = 'etiquette_pro_printer_prefs_v1';

export const DEFAULT_PRINTER_PREFS: ThermalPrinterPrefs = {
  defaultRefSize: '50x30',
  defaultPrintMode: 'duo',
  defaultCopies: 1,
  defaultUnitTag: 'UI',
  printMarginMm: 0,
  showCutLine: true,
  refShowSpecs: true,
  refShowSerial: true,
  refShowNextMaint: true,
  refShowPhone: true,
  refShowClient: true,
  technicians: [],
};

export function loadPrinterPrefs(): ThermalPrinterPrefs {
  if (typeof window === 'undefined') return DEFAULT_PRINTER_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PRINTER_PREFS;
    const parsed = JSON.parse(raw) as Partial<ThermalPrinterPrefs>;
    const margin = Number(parsed.printMarginMm);
    const copies = parsed.defaultCopies;
    return {
      defaultRefSize:
        parsed.defaultRefSize === '40x25' || parsed.defaultRefSize === '50x30' || parsed.defaultRefSize === '60x40'
          ? parsed.defaultRefSize
          : DEFAULT_PRINTER_PREFS.defaultRefSize,
      defaultPrintMode:
        parsed.defaultPrintMode === 'primary' ||
        parsed.defaultPrintMode === 'reference' ||
        parsed.defaultPrintMode === 'duo'
          ? parsed.defaultPrintMode
          : DEFAULT_PRINTER_PREFS.defaultPrintMode,
      defaultCopies: copies === 1 || copies === 2 || copies === 3 || copies === 4 ? copies : 1,
      defaultUnitTag:
        parsed.defaultUnitTag === 'both' ||
        parsed.defaultUnitTag === 'UI' ||
        parsed.defaultUnitTag === 'UE' ||
        parsed.defaultUnitTag === 'COMP'
          ? parsed.defaultUnitTag
          : 'UI',
      printMarginMm: Number.isFinite(margin) ? Math.min(15, Math.max(0, Math.round(margin))) : 0,
      showCutLine: typeof parsed.showCutLine === 'boolean' ? parsed.showCutLine : true,
      refShowSpecs: typeof parsed.refShowSpecs === 'boolean' ? parsed.refShowSpecs : true,
      refShowSerial: typeof parsed.refShowSerial === 'boolean' ? parsed.refShowSerial : true,
      refShowNextMaint: typeof parsed.refShowNextMaint === 'boolean' ? parsed.refShowNextMaint : true,
      refShowPhone: typeof parsed.refShowPhone === 'boolean' ? parsed.refShowPhone : true,
      refShowClient: typeof parsed.refShowClient === 'boolean' ? parsed.refShowClient : true,
      technicians: Array.isArray(parsed.technicians)
        ? parsed.technicians
            .map((item) => String(item).trim().slice(0, 50))
            .filter(Boolean)
            .slice(0, 20)
        : [],
    };
  } catch {
    return DEFAULT_PRINTER_PREFS;
  }
}

export function savePrinterPrefs(prefs: ThermalPrinterPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage unavailable
  }
}
