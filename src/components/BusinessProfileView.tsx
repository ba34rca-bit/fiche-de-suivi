import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Check, MapPin, Phone, Plus, Save, X } from 'lucide-react';
import { UI_COPY } from '../lib/i18n';
import { WhatsAppIcon } from './WhatsAppIcon';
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
  buildMapsHref,
} from '../lib/validation';
import type {
  AccentColorHex,
  BrandMarkKey,
  BusinessProfileData,
  CurrencyCode,
  StickerLang,
  StickerSize,
  UiLang,
} from '../types';
import { DeviceSticker } from './DeviceSticker';
import { MapLocationPicker } from './MapLocationPicker';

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
  const mergeTechLists = (cloud?: string[], local?: string[]) =>
    Array.from(
      new Set([...(cloud ?? []), ...(local ?? [])].map((s) => s.trim()).filter(Boolean)),
    ).slice(0, 20);

  const [printerPrefs, setPrinterPrefs] = useState<ThermalPrinterPrefs>(() => loadPrinterPrefs());
  const [form, setForm] = useState<BusinessProfileData>(() => ({
    ...profile,
    technicians: mergeTechLists(profile.technicians, loadPrinterPrefs().technicians),
  }));
  const [techInput, setTechInput] = useState('');
  const [error, setError] = useState('');
  const [savedFlag, setSavedFlag] = useState(false);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);

  const techniciansList = form.technicians ?? [];

  const updatePrefs = (patch: Partial<ThermalPrinterPrefs>) => {
    setPrinterPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePrinterPrefs(next);
      return next;
    });
  };

  const addTechnician = () => {
    const clean = techInput.trim().slice(0, FIELD_LIMITS.technicianNameMax);
    if (!clean || techniciansList.includes(clean)) return;
    const next = [...techniciansList, clean].slice(0, 20);
    updatePrefs({ technicians: next });
    setForm((prev) => ({ ...prev, technicians: next }));
    setTechInput('');
  };

  const removeTechnician = (name: string) => {
    const next = techniciansList.filter((item) => item !== name);
    updatePrefs({ technicians: next });
    setForm((prev) => ({ ...prev, technicians: next }));
  };

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'companyName' | 'logoUrl' | 'ticketPrefix', string>>
  >({});

  useEffect(() => {
    const merged = mergeTechLists(profile.technicians, loadPrinterPrefs().technicians);
    setForm({ ...profile, technicians: merged });
    setError('');
    setFieldErrors({});
  }, [profile]);

  const sampleTicket = createSampleDemoTicket();

  const scrollToError = () => {
    setTimeout(() => {
      errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 40);
  };

  const clearBizError = (key: 'companyName' | 'logoUrl' | 'ticketPrefix') => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    setSavedFlag(false);
    const nextErrors: Partial<Record<'companyName' | 'logoUrl' | 'ticketPrefix', string>> = {};
    if (!form.companyName.trim()) {
      nextErrors.companyName = t.validationCompanyError;
    }
    const cleanLogo = (form.logoUrl ?? '').replace(/[\r\n]+/g, '').trim();
    if (cleanLogo !== '' && !REGEX_PATTERNS.httpsUrl.test(cleanLogo)) {
      nextErrors.logoUrl = t.validationLogoError;
    }
    const cleanPrefix = (form.ticketPrefix ?? '').trim().toUpperCase();
    if (cleanPrefix.length > 0 && cleanPrefix.length < FIELD_LIMITS.ticketPrefixMin) {
      nextErrors.ticketPrefix = isFr
        ? 'Préfixe : 2 caractères minimum (A-Z, 0-9)'
        : 'البادئة: حرفان على الأقل (A-Z, 0-9)';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError(Object.values(nextErrors)[0] || '');
      const firstKey = Object.keys(nextErrors)[0];
      setTimeout(() => {
        const el = firstKey ? document.getElementById(`biz-field-${firstKey}`) : null;
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        } else {
          scrollToError();
        }
      }, 40);
      return;
    }
    try {
      await onSave({ ...form, logoUrl: cleanLogo });
      savePrinterPrefs({ ...printerPrefs, technicians: form.technicians ?? [] });
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 3000);
    } catch {
      setError(
        isFr
          ? 'Impossible d’enregistrer les paramètres. Vérifiez votre connexion ou session Google et réessayez.'
          : 'تعذر حفظ إعدادات المؤسسة. تأكد من الاتصال بالإنترنت أو إعادة تسجيل الدخول ثم أعد المحاولة.',
      );
      scrollToError();
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSubmit}
        noValidate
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
          <div
            ref={errorBannerRef}
            className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span
              className={`block text-xs font-medium mb-1 ${
                fieldErrors.companyName ? 'text-red-700 font-semibold' : 'text-slate-700'
              }`}
            >
              {t.companyName}
            </span>
            <input
              id="biz-field-companyName"
              type="text"
              required
              maxLength={FIELD_LIMITS.companyNameMax}
              value={form.companyName}
              onChange={(e) => {
                clearBizError('companyName');
                setForm({ ...form, companyName: e.target.value });
              }}
              placeholder="Atlas Froid & Clim"
              className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none ${
                fieldErrors.companyName
                  ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                  : 'border-slate-200 focus:border-blue-600'
              }`}
            />
            {fieldErrors.companyName && (
              <span className="block text-[11px] font-medium text-red-600 mt-1">
                {fieldErrors.companyName}
              </span>
            )}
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
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
              <Phone className="w-3.5 h-3.5 text-slate-500" />
              {t.phonePrimary}
            </span>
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
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
              <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-700" />
              {t.phoneSecondary}
            </span>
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

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                {isFr
                  ? 'Adresse écrite (affichée sur le reçu et suivi client)'
                  : 'العنوان كتابةً (يظهر للزبون في الوصل وصفحة التتبع)'}
              </span>
              <input
                type="text"
                maxLength={FIELD_LIMITS.addressMax}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder={isFr ? 'Ex: Lot 17 octobre, Bordj Bou Arréridj' : 'مثال: حي 17 أكتوبر، برج بوعريريج'}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </label>
            <MapLocationPicker
              mapUrl={form.mapUrl ?? ''}
              address={form.address}
              onChangeMapUrl={(next) => setForm({ ...form, mapUrl: next })}
              uiLang={uiLang}
              label={
                isFr
                  ? 'Lien / Position Google Maps (pour le bouton Itinéraire)'
                  : 'الموقع على خرائط Google Maps (لزر المسار / الموقع)'
              }
            />
          </div>

          {(form.address.trim() || (form.mapUrl ?? '').trim()) && (
            <div className="flex items-center justify-between gap-3 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-slate-500">
                    {isFr ? 'Aperçu suivi client · Adresse de l’atelier' : 'معاينة صفحة الزبون · عنوان الورشة'}
                  </div>
                  <div className="font-semibold text-slate-900 truncate">
                    {form.address.trim() || (isFr ? 'Localisation Google Maps' : 'الموقع على خرائط Google')}
                  </div>
                </div>
              </div>
              <a
                href={buildMapsHref(form.mapUrl ?? '', form.address)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg shrink-0"
              >
                <MapPin className="w-3 h-3" />
                {isFr ? 'Itinéraire' : 'الموقع'}
              </a>
            </div>
          )}
        </div>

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
              <span
                className={`block text-xs font-medium mb-1 ${
                  fieldErrors.ticketPrefix ? 'text-red-700 font-semibold' : 'text-slate-700'
                }`}
              >
                {t.prefixLabel}
              </span>
              <input
                id="biz-field-ticketPrefix"
                type="text"
                dir="ltr"
                maxLength={FIELD_LIMITS.ticketPrefixMax}
                value={form.ticketPrefix}
                onChange={(e) => {
                  clearBizError('ticketPrefix');
                  setForm({
                    ...form,
                    ticketPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                  });
                }}
                placeholder="FC"
                className={`w-full px-3 py-2 text-sm font-mono uppercase border rounded-lg focus:outline-none ${
                  fieldErrors.ticketPrefix
                    ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                    : 'border-slate-200 focus:border-blue-600'
                }`}
              />
              {fieldErrors.ticketPrefix && (
                <span className="block text-[11px] font-medium text-red-600 mt-1">
                  {fieldErrors.ticketPrefix}
                </span>
              )}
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
                    {cur === 'DZD' ? 'DA (DZD)' : cur}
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
            <span
              className={`block text-xs font-medium mb-1 ${
                fieldErrors.logoUrl ? 'text-red-700 font-semibold' : 'text-slate-700'
              }`}
            >
              {t.logoUrlLabel}
            </span>
            <input
              id="biz-field-logoUrl"
              type="url"
              dir="ltr"
              maxLength={FIELD_LIMITS.logoUrlMax}
              value={form.logoUrl}
              onChange={(e) => {
                clearBizError('logoUrl');
                setForm({ ...form, logoUrl: e.target.value });
              }}
              placeholder="https://..."
              className={`w-full px-3 py-2 text-sm font-mono border rounded-lg focus:outline-none ${
                fieldErrors.logoUrl
                  ? 'border-red-500 bg-red-50/40 focus:border-red-600 ring-2 ring-red-100'
                  : 'border-slate-200 focus:border-blue-600'
              }`}
            />
            {fieldErrors.logoUrl ? (
              <span className="block text-[11px] font-medium text-red-600 mt-1">
                {fieldErrors.logoUrl}
              </span>
            ) : (
              <span className="block text-[11px] text-slate-500 mt-1">{t.logoUrlHint}</span>
            )}
          </label>
        </div>

        {/* Technicians Roster */}
        <div className="pt-4 border-t border-slate-200 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">
            {isFr ? 'Équipe de techniciens' : 'فريق الفنيين'}
          </h3>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700">
              {isFr
                ? 'Liste des techniciens (sélection automatique dans les fiches)'
                : 'قائمة الفنيين والتقنيين (تظهر تلقائياً عند إضافة خدمة جديدة)'}
            </span>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={FIELD_LIMITS.technicianNameMax}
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
            {techniciansList.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {techniciansList.map((name) => (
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
            <p className="text-[11px] text-slate-500">
              {isFr
                ? 'Cliquez sur « Enregistrer » pour synchroniser la liste sur tous vos appareils.'
                : 'اضغط على « حفظ » لمزامنة قائمة التقنيين على الهاتف والحاسوب.'}
            </p>
          </div>
        </div>
      </form>

      {/* Live Preview */}
      <div className="xl:col-span-5 xl:sticky xl:top-20">
        <div className="mb-2 text-xs font-semibold text-slate-600">{t.livePreviewLabel}</div>
        <div className="sticker-mat border border-slate-200 rounded-2xl p-6 flex items-center justify-center">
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
    </div>
  );
}
