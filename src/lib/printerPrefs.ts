export interface ThermalPrinterPrefs {
  defaultCopies: 1 | 2 | 3 | 4;
  printMarginMm: number;
  showCutLine: boolean;
  technicians: string[];
}

const PREFS_KEY = 'etiquette_pro_printer_prefs_v1';

export const DEFAULT_PRINTER_PREFS: ThermalPrinterPrefs = {
  defaultCopies: 1,
  printMarginMm: 0,
  showCutLine: true,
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
      defaultCopies: copies === 1 || copies === 2 || copies === 3 || copies === 4 ? copies : 1,
      printMarginMm: Number.isFinite(margin) ? Math.min(15, Math.max(0, Math.round(margin))) : 0,
      showCutLine: typeof parsed.showCutLine === 'boolean' ? parsed.showCutLine : true,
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
