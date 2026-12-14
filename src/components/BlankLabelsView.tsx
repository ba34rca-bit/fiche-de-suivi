import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Printer,
  RotateCcw,
  Scissors,
  Snowflake,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { buildFicheDeepLink, printWithDocumentTitle } from '../lib/validation';
import type { BusinessProfileData, StickerLang, UiLang } from '../types';

type GridPresetKey = '2x4' | '2x5' | '3x6' | '3x8' | '4x8';
type BlankTheme = 'bw' | 'color';

interface GridPreset {
  key: GridPresetKey;
  cols: number;
  rows: number;
  perPage: number;
  labelFr: string;
  labelAr: string;
  dimsFr: string;
}

const GRID_PRESETS: GridPreset[] = [
  {
    key: '2x4',
    cols: 2,
    rows: 4,
    perPage: 8,
    labelFr: '8 / page (Grand)',
    labelAr: '8 في الورقة (كبير)',
    dimsFr: '99 × 70 mm',
  },
  {
    key: '2x5',
    cols: 2,
    rows: 5,
    perPage: 10,
    labelFr: '10 / page (Standard)',
    labelAr: '10 في الورقة (قياسي)',
    dimsFr: '99 × 55 mm',
  },
  {
    key: '3x6',
    cols: 3,
    rows: 6,
    perPage: 18,
    labelFr: '18 / page (Moyen)',
    labelAr: '18 في الورقة (متوسط)',
    dimsFr: '65 × 46 mm',
  },
  {
    key: '3x8',
    cols: 3,
    rows: 8,
    perPage: 24,
    labelFr: '24 / page (Compact)',
    labelAr: '24 في الورقة (صغير)',
    dimsFr: '65 × 34 mm',
  },
  {
    key: '4x8',
    cols: 4,
    rows: 8,
    perPage: 32,
    labelFr: '32 / page (Mini)',
    labelAr: '32 في الورقة (ميني)',
    dimsFr: '48 × 34 mm',
  },
];

const STORAGE_KEY = 'etiquette_pro_blank_serial_v1';

interface StoredBlankPrefs {
  companyName: string;
  phone: string;
  subtitle: string;
  footerNote: string;
  prefix: string;
  nextNumber: number;
  digits: 3 | 4 | 5;
  preset: GridPresetKey;
  lang: StickerLang;
  theme: BlankTheme;
  showCutLine: boolean;
  showQr: boolean;
}

function loadStoredPrefs(business?: Partial<BusinessProfileData>): StoredBlankPrefs {
  const year = new Date().getFullYear();
  const fallbackPrefix = `${(business?.ticketPrefix || 'FC').toUpperCase()}-${year}-`;
  const defaults: StoredBlankPrefs = {
    companyName: business?.companyName || '',
    phone: business?.phone || '',
    subtitle: business?.activitySubtitle || 'Froid & Climatisation',
    footerNote: business?.warrantyNote || '',
    prefix: fallbackPrefix,
    nextNumber: 1,
    digits: 4,
    preset: '2x5',
    lang: 'fr',
    theme: 'bw',
    showCutLine: true,
    showQr: false,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoredBlankPrefs>;
    return {
      ...defaults,
      ...parsed,
      companyName: parsed.companyName || defaults.companyName,
      phone: parsed.phone || defaults.phone,
      subtitle: parsed.subtitle !== undefined ? parsed.subtitle : defaults.subtitle,
      nextNumber:
        typeof parsed.nextNumber === 'number' && parsed.nextNumber >= 1
          ? Math.floor(parsed.nextNumber)
          : 1,
    };
  } catch {
    return defaults;
  }
}

function formatSerial(prefix: string, num: number, digits: number): string {
  return `${prefix}${String(num).padStart(digits, '0')}`;
}

interface BlankLabelsViewProps {
  uiLang: UiLang;
  business?: Partial<BusinessProfileData>;
  onBack?: () => void;
  standalone?: boolean;
}

export function BlankLabelsView({
  uiLang,
  business,
  onBack,
  standalone = false,
}: BlankLabelsViewProps) {
  const isFr = uiLang === 'fr';
  const isRtl = uiLang === 'ar';

  const [prefs, setPrefs] = useState<StoredBlankPrefs>(() => loadStoredPrefs(business));
  const [sheetCount, setSheetCount] = useState<number>(1);
  const [lastAdvancedFrom, setLastAdvancedFrom] = useState<number | null>(null);
  const [showQrHint, setShowQrHint] = useState(false);

  // Sync company name / phone if user profile finishes loading and local fields are empty
  useEffect(() => {
    if (!business) return;
    setPrefs((prev) => ({
      ...prev,
      companyName: prev.companyName || business.companyName || '',
      phone: prev.phone || business.phone || '',
      subtitle: prev.subtitle || business.activitySubtitle || 'Froid & Climatisation',
      footerNote: prev.footerNote || business.warrantyNote || '',
    }));
  }, [business]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs]);

  const activePreset = useMemo(
    () => GRID_PRESETS.find((p) => p.key === prefs.preset) ?? GRID_PRESETS[1],
    [prefs.preset],
  );

  const safeSheetCount = Math.min(20, Math.max(1, Math.floor(sheetCount) || 1));
  const totalLabels = safeSheetCount * activePreset.perPage;
  const startNum = Math.max(1, Math.floor(prefs.nextNumber) || 1);
  const endNum = startNum + totalLabels - 1;
  const firstSerial = formatSerial(prefs.prefix, startNum, prefs.digits);
  const lastSerial = formatSerial(prefs.prefix, endNum, prefs.digits);

  const sheets = useMemo(() => {
    const out: string[][] = [];
    let cursor = startNum;
    for (let s = 0; s < safeSheetCount; s++) {
      const cells: string[] = [];
      for (let i = 0; i < activePreset.perPage; i++) {
        cells.push(formatSerial(prefs.prefix, cursor, prefs.digits));
        cursor += 1;
      }
      out.push(cells);
    }
    return out;
  }, [safeSheetCount, activePreset.perPage, startNum, prefs.prefix, prefs.digits]);

  const accent = prefs.theme === 'color' ? business?.accentColor || '#0F172A' : '#0F172A';

  const handlePrintAndAdvance = () => {
    setLastAdvancedFrom(startNum);
    printWithDocumentTitle(`Etiquettes-${firstSerial}-a-${lastSerial}`);
    // Advance starting serial number automatically so the next batch never repeats a number
    setTimeout(() => {
      setPrefs((prev) => ({
        ...prev,
        nextNumber: startNum + totalLabels,
      }));
    }, 300);
  };

  const handlePrintOnly = () => {
    printWithDocumentTitle(`Etiquettes-${firstSerial}-a-${lastSerial}`);
  };

  const handleUndoAdvance = () => {
    if (lastAdvancedFrom === null) return;
    setPrefs((prev) => ({ ...prev, nextNumber: lastAdvancedFrom }));
    setLastAdvancedFrom(null);
  };

  const printPageCss = `
    @media print {
      @page {
        size: A4 portrait;
        margin: 5mm;
      }
      .blank-sheet-a4 {
        width: 200mm !important;
        height: 286mm !important;
        max-height: 286mm !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        overflow: hidden !important;
        display: grid !important;
        grid-template-columns: repeat(${activePreset.cols}, minmax(0, 1fr)) !important;
        grid-template-rows: repeat(${activePreset.rows}, minmax(0, 1fr)) !important;
        gap: 2.5mm !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
        break-after: page;
        page-break-after: always;
      }
      .blank-sheet-a4:last-child {
        break-after: auto;
        page-break-after: auto;
      }
      .blank-label-cell {
        height: 100% !important;
        min-height: 0 !important;
        overflow: hidden !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
    }
  `;

  const lbl = useMemo(() => {
    if (prefs.lang === 'ar') {
      return {
        client: 'الزبون',
        phone: 'الهاتف',
        device: 'الجهاز',
        gas: 'الغاز',
        date: 'التاريخ',
        work: 'العطل / الخدمة',
        total: 'المبلغ',
        paid: 'المدفوع',
        balance: 'الباقي',
        warranty: 'الضمان',
        defaultFooter: 'يُرجى الاحتفاظ بهذا الملصق على الجهاز للمتابعة والضمان.',
      };
    }
    if (prefs.lang === 'bilingual') {
      return {
        client: 'Client / الزبون',
        phone: 'Tél / الهاتف',
        device: 'Appareil / الجهاز',
        gas: 'Gaz / الغاز',
        date: 'Date / التاريخ',
        work: 'Travaux / العطل أو الخدمة',
        total: 'Total',
        paid: 'Payé',
        balance: 'Reste',
        warranty: 'Garantie / الضمان',
        defaultFooter: 'Conserver sur l’appareil · احتفظ بالملصق على الجهاز',
      };
    }
    return {
      client: 'Client',
      phone: 'Tél',
      device: 'Appareil',
      gas: 'Gaz',
      date: 'Date',
      work: 'Panne / Travaux',
      total: 'Total',
      paid: 'Payé',
      balance: 'Reste',
      warranty: 'Garantie',
      defaultFooter: 'Conserver cette étiquette sur l’appareil.',
    };
  }, [prefs.lang]);

  const isDirRtl = prefs.lang === 'ar';
  const isSpacious = activePreset.key === '2x4' || activePreset.key === '2x5';
  const isMedium = activePreset.key === '3x6';
  const isCompact = activePreset.key === '3x8';
  const isMicro = activePreset.key === '4x8';

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className={`print-surface ${standalone ? 'min-h-screen bg-[#F4F5F7] p-4 sm:p-6' : 'space-y-5'}`}>
      <style>{printPageCss}</style>

      <div className={standalone ? 'max-w-[1280px] mx-auto space-y-5 print-surface' : 'space-y-5 print-surface'}>
        {/* Header Bar */}
        <header className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 mb-1"
              >
                {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                {isFr ? 'Retour' : 'رجوع'}
              </button>
            )}
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950">
              {isFr ? 'Étiquettes vierges (à remplir au stylo)' : 'ملصقات فارغة للكتابة بالقلم (طباعة بكمية كبيرة)'}
            </h1>
            <p className="text-sm text-slate-500">
              {isFr
                ? 'Imprimez une ou plusieurs feuilles A4 prêtes à découper avec numérotation séquentielle automatique.'
                : 'اطبع ورقة A4 واحدة أو عدة أوراق مليئة بالملصقات الجاهزة للقص مع رقم تسلسلي تلقائي لكل ملصق.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {lastAdvancedFrom !== null && (
              <button
                type="button"
                onClick={handleUndoAdvance}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isFr ? `Revenir à #${lastAdvancedFrom}` : `العودة إلى #${lastAdvancedFrom}`}
              </button>
            )}
            <button
              type="button"
              onClick={handlePrintOnly}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
            >
              <Printer className="w-3.5 h-3.5" />
              {isFr ? 'Imprimer sans incrémenter' : 'طباعة بدون تغيير الرقم'}
            </button>
            <button
              type="button"
              onClick={handlePrintAndAdvance}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 shadow-xs whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              {isFr
                ? `Imprimer ${totalLabels} étiquettes (${safeSheetCount} A4)`
                : `طباعة ${totalLabels} ملصق (${safeSheetCount} ورقة A4)`}
            </button>
          </div>
        </header>

        {/* Simple Control Panel */}
        <section className="no-print bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
          {/* Row 1: Grid Quantity Preset Cards */}
          <div className="space-y-2">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {isFr ? '1. Nombre d’étiquettes sur une feuille A4' : '1. عدد الملصقات في ورقة A4 واحدة'}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {GRID_PRESETS.map((p) => {
                const active = p.key === prefs.preset;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setPrefs((prev) => ({ ...prev, preset: p.key }))}
                    className={`p-3 rounded-xl border text-start transition-all ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-xs font-bold">{isFr ? p.labelFr : p.labelAr}</div>
                    <div
                      dir="ltr"
                      className={`text-[10px] font-mono mt-0.5 rtl:text-right ${
                        active ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {p.cols} × {p.rows} · {p.dimsFr}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: Sequential Numbering + Sheet Count */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-4 border-t border-slate-100 items-end">
            <label className="lg:col-span-3 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Préfixe du numéro' : 'بادئة الرقم التسلسلي'}
              </span>
              <input
                type="text"
                dir="ltr"
                maxLength={18}
                value={prefs.prefix}
                onChange={(e) =>
                  setPrefs((prev) => ({
                    ...prev,
                    prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9-_/]/g, ''),
                  }))
                }
                placeholder="FC-2026-"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
              />
            </label>

            <label className="lg:col-span-2 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Commencer au N°' : 'يبدأ من الرقم'}
              </span>
              <input
                type="number"
                min={1}
                max={99999}
                dir="ltr"
                value={prefs.nextNumber}
                onChange={(e) =>
                  setPrefs((prev) => ({
                    ...prev,
                    nextNumber: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                  }))
                }
                className="w-full px-3 py-2 text-xs font-mono font-bold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
              />
            </label>

            <label className="lg:col-span-2 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Nb chiffres' : 'عدد الأرقام'}
              </span>
              <select
                value={prefs.digits}
                onChange={(e) =>
                  setPrefs((prev) => ({
                    ...prev,
                    digits: Number(e.target.value) as 3 | 4 | 5,
                  }))
                }
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl"
              >
                <option value={3}>3 (001)</option>
                <option value={4}>4 (0001)</option>
                <option value={5}>5 (00001)</option>
              </select>
            </label>

            <label className="lg:col-span-2 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Nb feuilles A4' : 'عدد الأوراق A4'}
              </span>
              <input
                type="number"
                min={1}
                max={20}
                dir="ltr"
                value={sheetCount}
                onChange={(e) => setSheetCount(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
                className="w-full px-3 py-2 text-xs font-mono font-bold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
              />
            </label>

            <div className="lg:col-span-3 px-3.5 py-2 bg-slate-100 rounded-xl text-xs">
              <div className="text-[10px] font-semibold text-slate-500">
                {isFr ? 'Plage générée' : 'نطاق الأرقام'} ({totalLabels})
              </div>
              <div dir="ltr" className="font-mono font-bold text-slate-950 truncate rtl:text-right">
                {firstSerial} → {lastSerial}
              </div>
            </div>
          </div>

          {/* Row 3: Quick Branding & Print Style */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-4 border-t border-slate-100 items-end">
            <label className="lg:col-span-3 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Nom / Atelier' : 'اسم الورشة / الشركة'}
              </span>
              <input
                type="text"
                maxLength={40}
                value={prefs.companyName}
                onChange={(e) => setPrefs((prev) => ({ ...prev, companyName: e.target.value }))}
                placeholder={isFr ? 'Ex: ProAir Solutions' : 'مثال: ProAir للتبريد والتكييف'}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
              />
            </label>

            <label className="lg:col-span-2 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Téléphone' : 'رقم الهاتف'}
              </span>
              <input
                type="text"
                dir="ltr"
                maxLength={24}
                value={prefs.phone}
                onChange={(e) => setPrefs((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder="06 12 34 56 78"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
              />
            </label>

            <label className="lg:col-span-2 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Langue étiquette' : 'لغة الملصق'}
              </span>
              <select
                value={prefs.lang}
                onChange={(e) => setPrefs((prev) => ({ ...prev, lang: e.target.value as StickerLang }))}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              >
                <option value="fr">Français</option>
                <option value="ar">العربية</option>
                <option value="bilingual">FR / AR</option>
              </select>
            </label>

            <label className="lg:col-span-2 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Couleur' : 'الطباعة'}
              </span>
              <select
                value={prefs.theme}
                onChange={(e) => setPrefs((prev) => ({ ...prev, theme: e.target.value as BlankTheme }))}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              >
                <option value="bw">{isFr ? 'Noir & Blanc (Éco)' : 'أبيض وأسود (اقتصادي)'}</option>
                <option value="color">{isFr ? 'Couleur Pro' : 'ملوّن احترافي'}</option>
              </select>
            </label>

            <div className="lg:col-span-3 flex flex-wrap items-center gap-4 pb-1.5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={prefs.showCutLine}
                  onChange={(e) => setPrefs((prev) => ({ ...prev, showCutLine: e.target.checked }))}
                />
                <Scissors className="w-3.5 h-3.5 text-slate-400" />
                {isFr ? 'Découpe' : 'خط القص'}
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={prefs.showQr}
                  onChange={(e) => {
                    setPrefs((prev) => ({ ...prev, showQr: e.target.checked }));
                    setShowQrHint(e.target.checked);
                  }}
                />
                QR
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-100">
            <span>
              {isFr
                ? 'Astuce impression : choisissez A4 Portrait, Marges « Aucune » ou « Minimales », et échelle 100%.'
                : 'نصيحة الطباعة: اختر ورقة A4 عمودي، الهوامش «بدون / Aucune» أو «أدنى حد»، والمقياس 100%.'}
            </span>
            {showQrHint && (
              <span className="text-slate-600 font-medium">
                {isFr
                  ? 'Le QR ouvre directement le numéro de série dans l’application.'
                  : 'رمز QR يفتح الرقم التسلسلي مباشرة في التطبيق.'}
              </span>
            )}
          </div>
        </section>

        {/* Printable A4 Sheets Preview & Print Container */}
        <div className="sticker-mat print-surface rounded-2xl border border-slate-200 p-4 sm:p-8 flex flex-col items-center gap-8 overflow-x-auto">
          {sheets.map((serials, sheetIdx) => (
            <div
              key={sheetIdx}
              className={sheetIdx > 0 ? 'hidden print:block w-full' : 'w-full flex flex-col items-center gap-2'}
            >
              {sheets.length > 1 && (
                <div className="no-print text-xs font-mono font-semibold text-slate-500">
                  {isFr
                    ? `Aperçu feuille 1 / ${sheets.length} (${totalLabels} étiquettes au total prêtes à imprimer)`
                    : `معاينة الورقة 1 / ${sheets.length} (سيتم طباعة ${sheets.length} أوراق = ${totalLabels} ملصق)`}
                </div>
              )}

              {/* Exact A4 Sheet Surface (200mm x 286mm inside 5mm A4 margins) */}
              <div
                className="blank-sheet-a4 bg-white border border-slate-300 shadow-lg rounded-sm p-2.5 grid gap-2 print:shadow-none print:border-0 print:p-0 print:rounded-none"
                style={{
                  width: '100%',
                  maxWidth: '794px',
                  aspectRatio: '210 / 297',
                  gridTemplateColumns: `repeat(${activePreset.cols}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${activePreset.rows}, minmax(0, 1fr))`,
                }}
              >
                {serials.map((serial) => (
                  <div
                    key={serial}
                    dir={isDirRtl ? 'rtl' : 'ltr'}
                    className={`blank-label-cell bg-white flex flex-col justify-between box-border overflow-hidden ${
                      prefs.showCutLine
                        ? 'border border-dashed border-slate-400 print:border-slate-500 p-[2px]'
                        : 'border border-slate-200'
                    }`}
                  >
                    <div
                      className={`h-full w-full flex flex-col justify-between overflow-hidden ${
                        prefs.theme === 'color' ? 'border border-slate-300' : 'border border-black'
                      }`}
                    >
                      {/* Header Strip */}
                      <div
                        className={`flex items-center justify-between gap-1 px-1.5 ${
                          isMicro ? 'py-[2px]' : isCompact ? 'py-[3px]' : 'py-1'
                        }`}
                        style={{
                          borderBottom:
                            prefs.theme === 'color' ? `1.5px solid ${accent}` : '1px solid #000',
                          backgroundColor: prefs.theme === 'color' ? `${accent}0D` : '#FFFFFF',
                        }}
                      >
                        <div className="flex items-center gap-1 min-w-0">
                          {!isMicro && (
                            <div
                              className="w-3.5 h-3.5 rounded-[2px] flex items-center justify-center shrink-0 text-white"
                              style={{ backgroundColor: accent }}
                            >
                              <Snowflake className="w-2.5 h-2.5" />
                            </div>
                          )}
                          <div className="min-w-0 leading-none">
                            <div
                              className={`font-bold text-slate-950 truncate ${
                                isMicro ? 'text-[6.5px]' : isCompact ? 'text-[7.5px]' : isMedium ? 'text-[8.5px]' : 'text-[10px]'
                              }`}
                            >
                              {prefs.companyName || (prefs.lang === 'ar' ? 'الصيانة والتبريد' : 'Froid & Clim')}
                            </div>
                            {!isMicro && !isCompact && prefs.phone && (
                              <div dir="ltr" className="font-mono text-[7px] text-slate-700 truncate rtl:text-right mt-[1px]">
                                {prefs.phone}
                              </div>
                            )}
                          </div>
                        </div>

                        <div
                          dir="ltr"
                          className={`font-mono font-extrabold tracking-tight text-slate-950 shrink-0 tabular-nums ${
                            isMicro ? 'text-[6.5px]' : isCompact ? 'text-[7.5px]' : isMedium ? 'text-[8.5px]' : 'text-[10px]'
                          }`}
                        >
                          {serial}
                        </div>
                      </div>

                      {/* Writable Pen Fields Body */}
                      <div
                        className={`flex-1 flex flex-col justify-evenly ${
                          isMicro
                            ? 'px-1 py-[2px] text-[5.8px]'
                            : isCompact
                              ? 'px-1.5 py-[3px] text-[6.6px]'
                              : isMedium
                                ? 'px-2 py-1 text-[7.5px]'
                                : 'px-2.5 py-1.5 text-[9px]'
                        }`}
                      >
                        <div className="flex items-end gap-1 w-full">
                          <span className="font-semibold text-slate-800 shrink-0">{lbl.client}:</span>
                          <span className="flex-1 border-b border-dotted border-slate-600 min-w-[12px]" />
                        </div>

                        <div className="flex items-end gap-1 w-full">
                          <span className="font-semibold text-slate-800 shrink-0">{lbl.phone}:</span>
                          <span className="flex-1 border-b border-dotted border-slate-600 min-w-[12px]" />
                        </div>

                        {!isMicro && (
                          <div className="flex items-end gap-1 w-full">
                            <span className="font-semibold text-slate-800 shrink-0">{lbl.device}:</span>
                            <span className="flex-1 border-b border-dotted border-slate-600 min-w-[12px]" />
                          </div>
                        )}

                        <div className="flex items-end gap-1.5 w-full">
                          <div className="flex items-end gap-0.5 flex-1">
                            <span className="font-semibold text-slate-800 shrink-0">{lbl.gas}:</span>
                            <span className="flex-1 border-b border-dotted border-slate-600" />
                          </div>
                          <div className="flex items-end gap-0.5 flex-1">
                            <span className="font-semibold text-slate-800 shrink-0">{lbl.date}:</span>
                            <span className="flex-1 border-b border-dotted border-slate-600 text-center text-[6px] text-slate-400">
                              / /
                            </span>
                          </div>
                        </div>

                        {(isSpacious || isMedium) && (
                          <div className="flex items-end gap-1 w-full">
                            <span className="font-semibold text-slate-800 shrink-0">{lbl.work}:</span>
                            <span className="flex-1 border-b border-dotted border-slate-600" />
                          </div>
                        )}

                        {isSpacious && (
                          <div className="w-full border-b border-dotted border-slate-600 h-2.5" />
                        )}

                        {!isMicro && (
                          <div className="flex items-center justify-between gap-1.5 w-full pt-[1px]">
                            <div className="flex-1 flex items-end gap-1.5">
                              {isSpacious ? (
                                <>
                                  <div className="flex items-end gap-0.5 flex-1">
                                    <span className="font-semibold text-slate-800 shrink-0">{lbl.total}:</span>
                                    <span className="flex-1 border-b border-dotted border-slate-600" />
                                  </div>
                                  <div className="flex items-end gap-0.5 flex-1">
                                    <span className="font-semibold text-slate-800 shrink-0">{lbl.paid}:</span>
                                    <span className="flex-1 border-b border-dotted border-slate-600" />
                                  </div>
                                  <div className="flex items-end gap-0.5 flex-1">
                                    <span className="font-semibold text-slate-800 shrink-0">{lbl.balance}:</span>
                                    <span className="flex-1 border-b border-dotted border-slate-600" />
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="flex items-end gap-0.5 flex-1">
                                    <span className="font-semibold text-slate-800 shrink-0">{lbl.total}:</span>
                                    <span className="flex-1 border-b border-dotted border-slate-600" />
                                  </div>
                                  <div className="flex items-end gap-0.5 flex-1">
                                    <span className="font-semibold text-slate-800 shrink-0">{lbl.balance}:</span>
                                    <span className="flex-1 border-b border-dotted border-slate-600" />
                                  </div>
                                </>
                              )}
                            </div>

                            {prefs.showQr && !isCompact && (
                              <div className="shrink-0 p-[1px] border border-slate-300 bg-white">
                                <QRCodeSVG
                                  value={buildFicheDeepLink(serial)}
                                  size={isSpacious ? 28 : 22}
                                  level="L"
                                  fgColor="#000000"
                                  bgColor="#FFFFFF"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Footer (spacious sizes only) */}
                      {(isSpacious || (isMedium && prefs.phone)) && (
                        <div
                          className={`px-2 py-[2px] border-t flex items-center justify-between gap-1 text-slate-600 ${
                            prefs.theme === 'color' ? 'border-slate-200 bg-slate-50/70' : 'border-black/40'
                          } ${isMedium ? 'text-[5.5px]' : 'text-[6.8px]'}`}
                        >
                          <span className="truncate">
                            {prefs.footerNote || lbl.defaultFooter}
                          </span>
                          {prefs.phone && isSpacious && (
                            <span dir="ltr" className="font-mono font-semibold shrink-0">
                              {prefs.phone}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
