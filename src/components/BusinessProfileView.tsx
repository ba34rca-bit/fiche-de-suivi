import { type FormEvent, useEffect, useState } from 'react';
import { Check, Plus, Save, X } from 'lucide-react';
import { UI_COPY } from '../lib/i18n';
import {
  ACCENT_COLORS,
  BRAND_MARK_OPTIONS,
  STICKER_SIZE_META,
  createSampleDemoTicket,
} from '../lib/presets';
import { loadPrinterPrefs, savePrinterPrefs, type ThermalPrinterPrefs } from '../lib/printerPrefs';
import {
  ALLOWED_CURRENCIES,
  ALLOWED_STICKER_LANGS,
  ALLOWED_STICKER_SIZES,
  FIELD_LIMITS,
  REGEX_PATTERNS,
} from '../lib/validation';
import type {
  AccentColorHex,
  BrandMarkKey,
  BusinessProfileData,
  CurrencyCode,
  PrintStickerMode,
  ReferenceStickerSize,
  ReferenceUnitTag,
  StickerLang,
  StickerSize,
  UiLang,
} from '../types';
import { DeviceSticker } from './DeviceSticker';
import { SecondaryRefSticker } from './SecondaryRefSticker';

interface BusinessProfileViewProps {
  profile: BusinessProfileData;
  uiLang: UiLang;
  saving: boolean;
  onSave: (data: BusinessProfileData) => Promise<void>;
}

export function BusinessProfileView({
  profile,
  uiLang,
  saving,
  onSave,
}: BusinessProfileViewProps) {
  const t = UI_COPY[uiLang];
  const isFr = uiLang === 'fr';
  const [form, setForm] = useState<BusinessProfileData>(profile);
  const [printerPrefs, setPrinterPrefs] = useState<ThermalPrinterPrefs>(() => loadPrinterPrefs());
  const [techInput, setTechInput] = useState('');
  const [error, setError] = useState('');
  const [savedFlag, setSavedFlag] = useState(false);

  const updatePrefs = (patch: Partial<ThermalPrinterPrefs>) => {
    setPrinterPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePrinterPrefs(next);
      return next;
    });
  };

  const addTechnician = () => {
    const clean = techInput.trim().slice(0, 50);
    if (!clean || printerPrefs.technicians.includes(clean)) return;
    updatePrefs({ technicians: [...printerPrefs.technicians, clean].slice(0, 20) });
    setTechInput('');
  };

  const removeTechnician = (name: string) => {
    updatePrefs({ technicians: printerPrefs.technicians.filter((item) => item !== name) });
  };

  useEffect(() => {
    setForm(profile);
  }, [profile]);

  const sampleTicket = createSampleDemoTicket();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedFlag(false);
    if (!form.companyName.trim()) {
      setError(t.validationCompanyError);
      return;
    }
    const cleanLogo = form.logoUrl.trim();
    if (cleanLogo !== '' && !REGEX_PATTERNS.httpsUrl.test(cleanLogo)) {
      setError(t.validationLogoError);
      return;
    }
    await onSave(form);
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 3000);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSubmit}
        className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{t.businessTitle}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{t.businessSubtitle}</p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {savedFlag ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? t.saving : savedFlag ? t.savedSuccess : t.saveBusiness}
          </button>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs font-medium text-slate-700 mb-1">{t.companyName}</span>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.companyNameMax}
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              placeholder="Atlas Froid & Clim"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-700 mb-1">
              {t.activitySubtitle}
            </span>
            <input
              type="text"
              maxLength={FIELD_LIMITS.activitySubtitleMax}
              value={form.activitySubtitle}
              onChange={(e) => setForm({ ...form, activitySubtitle: e.target.value })}
              placeholder="تركيب وصيانة التبريد والتكييف · Froid & Clim"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs font-medium text-slate-700 mb-1">{t.phonePrimary}</span>
            <input
              type="text"
              dir="ltr"
              maxLength={FIELD_LIMITS.phoneMax}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+212 6 00 00 00 00"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-700 mb-1">{t.phoneSecondary}</span>
            <input
              type="text"
              dir="ltr"
              maxLength={FIELD_LIMITS.phoneMax}
              value={form.secondaryPhone}
              onChange={(e) => setForm({ ...form, secondaryPhone: e.target.value })}
              placeholder="+212 5 22 00 00 00"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs font-medium text-slate-700 mb-1">{t.emailLabel}</span>
            <input
              type="email"
              dir="ltr"
              maxLength={FIELD_LIMITS.emailMax}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="contact@entreprise.ma"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-700 mb-1">{t.websiteLabel}</span>
            <input
              type="text"
              dir="ltr"
              maxLength={FIELD_LIMITS.websiteMax}
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              placeholder="www.entreprise.ma"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="block sm:col-span-2">
            <span className="block text-xs font-medium text-slate-700 mb-1">{t.addressLabel}</span>
            <input
              type="text"
              maxLength={FIELD_LIMITS.addressMax}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="شارع الحسن الثاني، رقم 42..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-700 mb-1">{t.taxIdLabel}</span>
            <input
              type="text"
              dir="ltr"
              maxLength={FIELD_LIMITS.taxIdMax}
              value={form.taxId}
              onChange={(e) => setForm({ ...form, taxId: e.target.value })}
              placeholder="ICE 0024819..."
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </label>
        </div>

        <label className="block">
          <span className="block text-xs font-medium text-slate-700 mb-1">{t.warrantyNoteLabel}</span>
          <textarea
            rows={2}
            maxLength={FIELD_LIMITS.warrantyNoteMax}
            value={form.warrantyNote}
            onChange={(e) => setForm({ ...form, warrantyNote: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          />
        </label>

        {/* Identity & Defaults */}
        <div className="pt-4 border-t border-slate-200 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                {t.numberingLabel}
              </span>
              <select
                value={form.numberingMode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    numberingMode: e.target.value as BusinessProfileData['numberingMode'],
                  })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="category">{t.numCat}</option>
                <option value="sequential">{t.numSeq}</option>
                <option value="manual">{t.numManual}</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">{t.prefixLabel}</span>
              <input
                type="text"
                dir="ltr"
                maxLength={FIELD_LIMITS.ticketPrefixMax}
                value={form.ticketPrefix}
                onChange={(e) =>
                  setForm({
                    ...form,
                    ticketPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                  })
                }
                placeholder="FC"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">{t.currencyLabel}</span>
              <select
                value={form.defaultCurrency}
                onChange={(e) =>
                  setForm({ ...form, defaultCurrency: e.target.value as CurrencyCode })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {ALLOWED_CURRENCIES.map((cur) => (
                  <option key={cur} value={cur}>
                    {cur}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                {t.stickerSizeLabel}
              </span>
              <select
                value={form.defaultStickerSize}
                onChange={(e) =>
                  setForm({ ...form, defaultStickerSize: e.target.value as StickerSize })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {ALLOWED_STICKER_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {STICKER_SIZE_META[s].dims}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                {t.stickerLangLabel}
              </span>
              <select
                value={form.defaultStickerLang}
                onChange={(e) =>
                  setForm({ ...form, defaultStickerLang: e.target.value as StickerLang })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {ALLOWED_STICKER_LANGS.map((l) => (
                  <option key={l} value={l}>
                    {l === 'bilingual' ? t.langBilingual : l === 'ar' ? t.langAr : t.langFr}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                {t.brandMarkLabel}
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {BRAND_MARK_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setForm({ ...form, brandMark: opt.key as BrandMarkKey })}
                    className={`px-2 py-1.5 text-xs rounded-lg border transition-colors whitespace-nowrap ${
                      form.brandMark === opt.key
                        ? 'border-blue-600 bg-blue-50 text-blue-800 font-semibold'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {uiLang === 'ar' ? opt.ar : opt.fr}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                {t.accentColorLabel}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_COLORS.map((color) => (
                  <button
                    key={color.hex}
                    type="button"
                    aria-label={uiLang === 'ar' ? color.ar : color.fr}
                    onClick={() => setForm({ ...form, accentColor: color.hex as AccentColorHex })}
                    className={`w-8 h-8 rounded-lg border-2 transition-transform ${
                      form.accentColor === color.hex
                        ? 'border-slate-900 scale-105'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: color.hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          <label className="block">
            <span className="block text-xs font-medium text-slate-700 mb-1">{t.logoUrlLabel}</span>
            <input
              type="url"
              dir="ltr"
              maxLength={FIELD_LIMITS.logoUrlMax}
              value={form.logoUrl}
              onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
              placeholder="https://..."
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
            <span className="block text-[11px] text-slate-500 mt-1">{t.logoUrlHint}</span>
          </label>
        </div>

        {/* Thermal Printer Defaults & Technicians Roster */}
        <div className="pt-4 border-t border-slate-200 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">
            {isFr ? 'Imprimante thermique & Étiquette de référence' : 'إعدادات الطابعة الحرارية والملصق الثانوي'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                {isFr ? 'Mode par défaut' : 'وضع الطباعة الافتراضي'}
              </span>
              <select
                value={printerPrefs.defaultPrintMode}
                onChange={(e) => updatePrefs({ defaultPrintMode: e.target.value as PrintStickerMode })}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="duo">{isFr ? 'Duo (Principale + Réf.)' : 'معاً (الأساسي + الثانوي)'}</option>
                <option value="primary">{isFr ? 'Principale seule' : 'الأساسي فقط'}</option>
                <option value="reference">{isFr ? 'Réf. secondaire seule' : 'الثانوي فقط'}</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                {isFr ? 'Taille réf. secondaire' : 'مقاس الملصق الثانوي'}
              </span>
              <select
                value={printerPrefs.defaultRefSize}
                onChange={(e) => updatePrefs({ defaultRefSize: e.target.value as ReferenceStickerSize })}
                className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
              >
                <option value="40x25">40 × 25 mm</option>
                <option value="50x30">50 × 30 mm</option>
                <option value="60x40">60 × 40 mm</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                {isFr ? 'Emplacement réf.' : 'موضع الملصق'}
              </span>
              <select
                value={printerPrefs.defaultUnitTag}
                onChange={(e) => updatePrefs({ defaultUnitTag: e.target.value as ReferenceUnitTag })}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="UI">{isFr ? 'U.I. (Int.)' : 'وحدة داخلية'}</option>
                <option value="UE">{isFr ? 'U.E. (Ext.)' : 'وحدة خارجية'}</option>
                <option value="COMP">{isFr ? 'Compresseur' : 'الضاغط'}</option>
                <option value="both">{isFr ? 'Réf. générale' : 'مرجع عام'}</option>
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700">
              {isFr ? 'Équipe techniciens (sélection rapide)' : 'قائمة الفنيين (اختيار سريع)'}
            </span>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={50}
                value={techInput}
                onChange={(e) => setTechInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTechnician();
                  }
                }}
                placeholder={isFr ? 'Ex: Karim B., Youssef M.' : 'مثال: كريم، يوسف...'}
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              />
              <button
                type="button"
                onClick={addTechnician}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200"
              >
                <Plus className="w-3.5 h-3.5" />
                {isFr ? 'Ajouter' : 'إضافة'}
              </button>
            </div>
            {printerPrefs.technicians.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {printerPrefs.technicians.map((name) => (
                  <span
                    key={name}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-800 rounded-md border border-slate-200"
                  >
                    {name}
                    <button
                      type="button"
                      onClick={() => removeTechnician(name)}
                      className="text-slate-400 hover:text-red-700"
                      aria-label={`Remove ${name}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </form>

      {/* Live Preview: Primary + Secondary Reference */}
      <div className="xl:col-span-5 xl:sticky xl:top-20 space-y-4">
        <div>
          <div className="mb-2 text-xs font-semibold text-slate-600">{t.livePreviewLabel}</div>
          <div className="sticker-mat border border-slate-200 rounded-xl p-6 flex items-center justify-center">
            <DeviceSticker
              ticket={{
                ...sampleTicket,
                currency: form.defaultCurrency,
              }}
              business={form}
              sizeOverride={form.defaultStickerSize}
              langOverride={form.defaultStickerLang}
            />
          </div>
        </div>

        <div>
          <div className="mb-2 text-xs font-semibold text-blue-700">
            {isFr ? 'Étiquette de référence secondaire (sur l’appareil)' : 'الملصق الثانوي المرجعي (على الجهاز)'}
          </div>
          <div className="sticker-mat border border-slate-200 rounded-xl p-5 flex items-center justify-center">
            <SecondaryRefSticker
              ticket={{
                ...sampleTicket,
                currency: form.defaultCurrency,
              }}
              business={form}
              refSize={printerPrefs.defaultRefSize}
              langOverride={form.defaultStickerLang}
              unitTag={printerPrefs.defaultUnitTag}
              showCutLine={printerPrefs.showCutLine}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
