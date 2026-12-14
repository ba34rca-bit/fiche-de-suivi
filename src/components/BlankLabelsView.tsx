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

type GridPresetKey = '2x3' | '2x4' | '2x5' | '3x4';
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
    key: '2x3',
    cols: 2,
    rows: 3,
    perPage: 6,
    labelFr: '6 / page (XL — Confort)',
    labelAr: '6 في الورقة (كبير جداً)',
    dimsFr: '96 × 91 mm',
  },
  {
    key: '2x4',
    cols: 2,
    rows: 4,
    perPage: 8,
    labelFr: '8 / page (Pro — Recommandé)',
    labelAr: '8 في الورقة (مثالي — موصى به)',
    dimsFr: '96 × 68 mm',
  },
  {
    key: '2x5',
    cols: 2,
    rows: 5,
    perPage: 10,
    labelFr: '10 / page (Compact)',
    labelAr: '10 في الورقة (متوسط)',
    dimsFr: '96 × 53 mm',
  },
  {
    key: '3x4',
    cols: 3,
    rows: 4,
    perPage: 12,
    labelFr: '12 / page (Vertical)',
    labelAr: '12 في الورقة (عمودي)',
    dimsFr: '63 × 68 mm',
  },
];

const STORAGE_KEY = 'etiquette_pro_blank_serial_v3';

interface StoredBlankPrefs {
  companyName: string;
  phone: string;
  subtitle: string;
  address: string;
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
    address: business?.address || '',
    footerNote: business?.warrantyNote || '',
    prefix: fallbackPrefix,
    nextNumber: 1,
    digits: 4,
    preset: '2x4',
    lang: 'fr',
    theme: 'color',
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
      address: parsed.address !== undefined ? parsed.address : defaults.address,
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

  useEffect(() => {
    if (!business) return;
    setPrefs((prev) => ({
      ...prev,
      companyName: prev.companyName || business.companyName || '',
      phone: prev.phone || business.phone || '',
      subtitle: prev.subtitle || business.activitySubtitle || 'Froid & Climatisation',
      address: prev.address || business.address || '',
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

  const isColor = prefs.theme === 'color';
  const accent = isColor ? business?.accentColor || '#0F172A' : '#0F172A';

  const handlePrintAndAdvance = () => {
    setLastAdvancedFrom(startNum);
    printWithDocumentTitle(`Etiquettes-Appareil-${firstSerial}-a-${lastSerial}`);
    setTimeout(() => {
      setPrefs((prev) => ({
        ...prev,
        nextNumber: startNum + totalLabels,
      }));
    }, 300);
  };

  const handlePrintOnly = () => {
    printWithDocumentTitle(`Etiquettes-Appareil-${firstSerial}-a-${lastSerial}`);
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
        margin: 6mm;
      }
      .blank-sheet-a4 {
        width: 198mm !important;
        height: 284mm !important;
        max-height: 284mm !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        overflow: hidden !important;
        display: grid !important;
        grid-template-columns: repeat(${activePreset.cols}, minmax(0, 1fr)) !important;
        grid-template-rows: repeat(${activePreset.rows}, minmax(0, 1fr)) !important;
        gap: 3.5mm !important;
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
        refTag: 'رقم الملف',
        snLabel: 'الرقم التسلسلي للجهاز (S/N)',
        client: 'الزبون',
        phone: 'الهاتف',
        device: 'نوع الجهاز / الموديل',
        entryDate: 'تاريخ الدخول',
        fault: 'العطل',
        repair: 'الإصلاح المنجز',
        required: 'المطلوب / قطع الغيار',
        done: 'مُصلَح',
        wait: 'انتظار',
        parts: 'قطعة',
        warranty: 'الضمان',
        defaultFooter: 'يُرجى الاحتفاظ بهذا الملصق على الجهاز.',
      };
    }
    if (prefs.lang === 'bilingual') {
      return {
        refTag: 'RÉF.',
        snLabel: 'S/N · سريال الجهاز',
        client: 'Client / الزبون',
        phone: 'Tél / الهاتف',
        device: 'Appareil / الجهاز',
        entryDate: 'Entrée / الدخول',
        fault: 'Panne / العطل',
        repair: 'Réparation / الإصلاح',
        required: 'Requis / المطلوب',
        done: 'Réparé',
        wait: 'Attente',
        parts: 'Pièce',
        warranty: 'Garantie / ضمان',
        defaultFooter: 'Conserver sur l’appareil · احتفظ بالملصق',
      };
    }
    return {
      refTag: 'FICHE N°',
      snLabel: 'N° de Série (S/N)',
      client: 'Client',
      phone: 'Tél',
      device: 'Appareil / Modèle',
      entryDate: 'Entrée le',
      fault: 'Panne constatée',
      repair: 'Réparation effectuée',
      required: 'Travaux / Pièces requises',
      done: 'Réparé',
      wait: 'En cours',
      parts: 'Pièce',
      warranty: 'Garantie',
      defaultFooter: 'Conserver cette étiquette sur l’appareil.',
    };
  }, [prefs.lang]);

  const isDirRtl = prefs.lang === 'ar';
  const isXL = activePreset.key === '2x3';
  const isPro = activePreset.key === '2x4';
  const isCompact = activePreset.key === '2x5';
  const isVertical = activePreset.key === '3x4';

  const ruleCls = 'border-b border-slate-300';
  const lblCls = isXL
    ? 'text-[9px] font-semibold text-slate-500 leading-none shrink-0'
    : isVertical
      ? 'text-[7.2px] font-semibold text-slate-500 leading-none shrink-0'
      : isCompact
        ? 'text-[7.5px] font-semibold text-slate-500 leading-none shrink-0'
        : 'text-[8.2px] font-semibold text-slate-500 leading-none shrink-0';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`print-surface ${standalone ? 'min-h-screen bg-[#F4F5F7] p-4 sm:p-6' : 'space-y-5'}`}
    >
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
              {isFr ? 'Étiquettes appareil (à remplir au stylo)' : 'ملصقات تتبّع الجهاز (للكتابة بالقلم)'}
            </h1>
            <p className="text-sm text-slate-500">
              {isFr
                ? 'Design épuré avec emplacement dédié au N° de Série (S/N), client, date d’entrée, panne, réparation et pièces requises.'
                : 'تصميم عصري نظيف يبرز خانة سريال الجهاز (S/N) مع بيانات شركتك والزبون وتاريخ الدخول والعطل والإصلاح والمطلوب.'}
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
              {isFr ? 'Réimprimer' : 'إعادة الطباعة'}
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

        {/* Clean Controls Panel */}
        <section className="no-print bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-5">
          {/* Format Presets */}
          <div className="space-y-2">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {isFr ? '1. Format sur une feuille A4' : '1. المقاس وعدد الملصقات في ورقة A4'}
            </span>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {GRID_PRESETS.map((p) => {
                const active = p.key === prefs.preset;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setPrefs((prev) => ({ ...prev, preset: p.key }))}
                    className={`p-3.5 rounded-xl border text-start transition-all ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-xs font-bold">{isFr ? p.labelFr : p.labelAr}</div>
                    <div
                      dir="ltr"
                      className={`text-[11px] font-mono mt-0.5 rtl:text-right ${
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

          {/* Sequential Numbering */}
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
                {isFr ? 'Chiffres' : 'عدد الأرقام'}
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
                {isFr ? 'Série générée' : 'الأرقام التسلسلية'} ({totalLabels})
              </div>
              <div dir="ltr" className="font-mono font-bold text-slate-950 truncate rtl:text-right">
                {firstSerial} → {lastSerial}
              </div>
            </div>
          </div>

          {/* Company Details & Style */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-4 border-t border-slate-100 items-end">
            <label className="lg:col-span-3 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Nom de l’entreprise' : 'اسم الشركة / الورشة'}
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
                {isFr ? 'Téléphone' : 'الهاتف'}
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
                {isFr ? 'Spécialité' : 'التخصص'}
              </span>
              <input
                type="text"
                maxLength={40}
                value={prefs.subtitle}
                onChange={(e) => setPrefs((prev) => ({ ...prev, subtitle: e.target.value }))}
                placeholder="Froid & Climatisation"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-slate-900"
              />
            </label>

            <label className="lg:col-span-2 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Langue' : 'لغة الملصق'}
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

            <label className="lg:col-span-1 block">
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isFr ? 'Style' : 'النمط'}
              </span>
              <select
                value={prefs.theme}
                onChange={(e) => setPrefs((prev) => ({ ...prev, theme: e.target.value as BlankTheme }))}
                className="w-full px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              >
                <option value="color">{isFr ? 'Pro' : 'أنيق'}</option>
                <option value="bw">{isFr ? 'N&B' : 'أسود'}</option>
              </select>
            </label>

            <div className="lg:col-span-2 flex flex-wrap items-center gap-3 pb-1.5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={prefs.showCutLine}
                  onChange={(e) => setPrefs((prev) => ({ ...prev, showCutLine: e.target.checked }))}
                />
                <Scissors className="w-3.5 h-3.5 text-slate-400" />
                {isFr ? 'Coupe' : 'قص'}
              </label>

              <label className="inline-flex items-center gap-1 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={prefs.showQr}
                  onChange={(e) => setPrefs((prev) => ({ ...prev, showQr: e.target.checked }))}
                />
                QR
              </label>
            </div>
          </div>
        </section>

        {/* Live Sleek A4 Sheet Preview & Print Output */}
        <div className="sticker-mat print-surface rounded-2xl border border-slate-200 p-4 sm:p-8 flex flex-col items-center gap-8 overflow-x-auto">
          {sheets.map((serials, sheetIdx) => (
            <div
              key={sheetIdx}
              className={sheetIdx > 0 ? 'hidden print:block w-full' : 'w-full flex flex-col items-center gap-2.5'}
            >
              {sheets.length > 1 && (
                <div className="no-print text-xs font-mono font-semibold text-slate-500">
                  {isFr
                    ? `Aperçu feuille 1 / ${sheets.length} — ${totalLabels} étiquettes au total`
                    : `معاينة الورقة 1 / ${sheets.length} — الإجمالي ${totalLabels} ملصق`}
                </div>
              )}

              <div
                className="blank-sheet-a4 bg-white border border-slate-300 shadow-xl rounded-md p-4 grid gap-3 print:shadow-none print:border-0 print:p-0 print:rounded-none"
                style={{
                  width: '100%',
                  maxWidth: '860px',
                  aspectRatio: '210 / 297',
                  gridTemplateColumns: `repeat(${activePreset.cols}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${activePreset.rows}, minmax(0, 1fr))`,
                }}
              >
                {serials.map((serial) => (
                  <div
                    key={serial}
                    dir={isDirRtl ? 'rtl' : 'ltr'}
                    className={`blank-label-cell box-border overflow-hidden ${
                      prefs.showCutLine
                        ? 'border border-dashed border-slate-300 rounded-[8px] p-[3px] print:border-slate-400'
                        : ''
                    }`}
                  >
                    {/* Sleek Modern Hardware Asset & Service Tag */}
                    <article className="h-full w-full bg-white border border-slate-200/95 rounded-[6px] overflow-hidden flex flex-col relative">
                      {/* Crisp Accent Edge Stripe */}
                      <div
                        className="absolute top-0 bottom-0 start-0 w-[3.5px]"
                        style={{ backgroundColor: accent }}
                        aria-hidden="true"
                      />

                      <div
                        className={`h-full flex flex-col justify-between ${
                          isXL
                            ? 'ps-4 pe-3.5 py-3'
                            : isVertical
                              ? 'ps-3 pe-2.5 py-2'
                              : isCompact
                                ? 'ps-3 pe-2.5 py-1.5'
                                : 'ps-3.5 pe-3 py-2'
                        }`}
                      >
                        {/* 1. Airy Brand Masthead + Sleek Serial Chip */}
                        <header className="flex items-start justify-between gap-2 shrink-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className={`rounded-md flex items-center justify-center shrink-0 text-white overflow-hidden ${
                                isXL ? 'w-7 h-7' : isCompact || isVertical ? 'w-5 h-5' : 'w-6 h-6'
                              }`}
                              style={{ backgroundColor: accent }}
                            >
                              {business?.logoUrl && business.logoUrl.startsWith('https://') ? (
                                <img
                                  src={business.logoUrl}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain bg-white p-[1px]"
                                />
                              ) : (
                                <Snowflake className={isXL ? 'w-4 h-4' : 'w-3 h-3'} strokeWidth={2.2} />
                              )}
                            </div>

                            <div className="min-w-0">
                              <div
                                className={`font-display font-bold tracking-tight text-slate-950 leading-tight truncate ${
                                  isXL ? 'text-[12.5px]' : isVertical ? 'text-[9.5px]' : isCompact ? 'text-[9.5px]' : 'text-[11px]'
                                }`}
                              >
                                {prefs.companyName || (prefs.lang === 'ar' ? 'اسم شركتك' : 'ProAir Solutions')}
                              </div>
                              <div
                                className={`text-slate-500 leading-tight truncate flex items-center gap-1 ${
                                  isXL ? 'text-[8.5px] mt-0.5' : 'text-[7px] mt-[1px]'
                                }`}
                              >
                                {!isVertical && prefs.subtitle && (
                                  <span className="truncate">{prefs.subtitle}</span>
                                )}
                                {!isVertical && prefs.subtitle && prefs.phone && (
                                  <span className="text-slate-300">·</span>
                                )}
                                {prefs.phone && (
                                  <span dir="ltr" className="font-mono font-semibold text-slate-700 shrink-0">
                                    {prefs.phone}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0 flex items-center gap-1.5">
                            <div className="text-end">
                              {!isVertical && !isCompact && (
                                <div className="text-[5.8px] font-semibold uppercase tracking-[0.14em] text-slate-400 leading-none mb-0.5">
                                  {lbl.refTag}
                                </div>
                              )}
                              <div
                                dir="ltr"
                                className={`font-mono font-bold tabular-nums px-1.5 py-[2px] rounded-[4px] border leading-none ${
                                  isColor
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-slate-100 text-slate-950 border-slate-300'
                                } ${isXL ? 'text-[10px]' : isVertical ? 'text-[7.5px]' : 'text-[8.5px]'}`}
                              >
                                {serial}
                              </div>
                            </div>
                            {prefs.showQr && !isVertical && (
                              <div className="p-[2px] bg-white border border-slate-200 rounded-[3px] shrink-0">
                                <QRCodeSVG
                                  value={buildFicheDeepLink(serial)}
                                  size={isXL ? 28 : isCompact ? 19 : 23}
                                  level="L"
                                  fgColor="#0F172A"
                                  bgColor="#FFFFFF"
                                />
                              </div>
                            )}
                          </div>
                        </header>

                        {/* 2. Prominent Hero Highlight: DEVICE SERIAL NUMBER (S/N) */}
                        <div
                          className={`flex items-center gap-2 rounded-[5px] border shrink-0 ${
                            isColor
                              ? 'bg-slate-50 border-slate-300/90'
                              : 'bg-slate-50 border-slate-400'
                          } ${isXL ? 'px-2.5 py-1.5 my-1' : isCompact ? 'px-2 py-1 my-0.5' : 'px-2 py-1.5 my-1'}`}
                        >
                          <span
                            className={`font-mono font-extrabold uppercase tracking-wider shrink-0 ${
                              isXL ? 'text-[9px]' : isVertical ? 'text-[6.8px]' : 'text-[7.8px]'
                            }`}
                            style={{ color: accent }}
                          >
                            {isVertical ? 'S/N' : lbl.snLabel}
                          </span>
                          <div
                            className={`flex-1 bg-white border border-slate-200 rounded-[3px] ${
                              isXL ? 'h-[19px]' : isCompact ? 'h-[13px]' : isVertical ? 'h-[16px]' : 'h-[16px]'
                            }`}
                          />
                        </div>

                        {/* 3. Open, Airy Swiss Ruled Writing Lines (No Heavy Box Soup!) */}
                        <div
                          className={`flex-1 flex flex-col justify-evenly min-h-0 ${
                            isXL ? 'gap-1 py-0.5' : isVertical ? 'gap-0.5' : 'gap-0.5'
                          }`}
                        >
                          {/* Client + Phone */}
                          <div className="grid grid-cols-12 gap-2.5">
                            <div className={`col-span-7 flex items-end gap-1.5 ${ruleCls} ${isXL ? 'pb-1' : 'pb-[3px]'}`}>
                              <span className={lblCls}>{lbl.client}</span>
                            </div>
                            <div className={`col-span-5 flex items-end gap-1.5 ${ruleCls} ${isXL ? 'pb-1' : 'pb-[3px]'}`}>
                              <span className={lblCls}>{lbl.phone}</span>
                            </div>
                          </div>

                          {/* Device + Entry Date */}
                          <div className="grid grid-cols-12 gap-2.5">
                            <div className={`col-span-7 flex items-end gap-1.5 ${ruleCls} ${isXL ? 'pb-1' : 'pb-[3px]'}`}>
                              <span className={lblCls}>{lbl.device}</span>
                            </div>
                            <div className={`col-span-5 flex items-end justify-between gap-1 ${ruleCls} ${isXL ? 'pb-1' : 'pb-[3px]'}`}>
                              <span className={lblCls}>{isVertical ? 'Date' : lbl.entryDate}</span>
                              {!isVertical && (
                                <span dir="ltr" className="font-mono text-[6.5px] text-slate-300 leading-none">
                                  / /
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Fault */}
                          <div className={`flex items-end gap-1.5 ${ruleCls} ${isXL ? 'pb-1.5' : 'pb-[3px]'}`}>
                            <span className={lblCls}>{lbl.fault}</span>
                          </div>
                          {isXL && <div className={ruleCls + ' h-3'} />}

                          {/* Repair Performed */}
                          <div className={`flex items-end gap-1.5 ${ruleCls} ${isXL ? 'pb-1.5' : 'pb-[3px]'}`}>
                            <span className={lblCls}>{lbl.repair}</span>
                          </div>
                          {isXL && <div className={ruleCls + ' h-3'} />}

                          {/* Required Work / Parts */}
                          {!isCompact && (
                            <div className={`flex items-end gap-1.5 ${ruleCls} ${isXL ? 'pb-1.5' : 'pb-[3px]'}`}>
                              <span className={lblCls}>{lbl.required}</span>
                            </div>
                          )}
                        </div>

                        {/* 4. Minimal Executive Footer Strip: Status Checkboxes & Warranty */}
                        <footer
                          className={`shrink-0 flex items-center justify-between gap-2 pt-1.5 mt-0.5 border-t border-slate-100 text-slate-700 ${
                            isXL ? 'text-[8px]' : isVertical ? 'text-[6.2px]' : 'text-[7px]'
                          }`}
                        >
                          <div className="flex items-center gap-2 font-medium whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              <span
                                className={`inline-block rounded-[2px] border border-slate-400 ${
                                  isXL ? 'w-2.5 h-2.5' : 'w-2 h-2'
                                }`}
                              />
                              {lbl.done}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span
                                className={`inline-block rounded-[2px] border border-slate-400 ${
                                  isXL ? 'w-2.5 h-2.5' : 'w-2 h-2'
                                }`}
                              />
                              {lbl.wait}
                            </span>
                            {!isVertical && (
                              <span className="inline-flex items-center gap-1">
                                <span
                                  className={`inline-block rounded-[2px] border border-slate-400 ${
                                    isXL ? 'w-2.5 h-2.5' : 'w-2 h-2'
                                  }`}
                                />
                                {lbl.parts}
                              </span>
                            )}
                          </div>

                          <div className="flex items-end gap-1 font-medium text-slate-600 shrink-0">
                            <span>{lbl.warranty}</span>
                            <span className={`inline-block border-b border-slate-300 ${isXL ? 'w-12' : 'w-8'}`} />
                          </div>
                        </footer>

                        {isXL && (prefs.footerNote || prefs.address) && (
                          <div className="text-[6.5px] text-slate-400 flex items-center justify-between gap-2 pt-0.5 leading-none truncate">
                            <span className="truncate">{prefs.footerNote || lbl.defaultFooter}</span>
                            {prefs.address && <span className="truncate max-w-[40%]">{prefs.address}</span>}
                          </div>
                        )}
                      </div>
                    </article>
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
