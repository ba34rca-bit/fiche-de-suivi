import { useState } from 'react';
import { ArrowLeft, ArrowRight, Globe, Printer, QrCode, ShieldCheck } from 'lucide-react';
import { UI_COPY } from '../lib/i18n';
import {
  DEMO_BUSINESS_PROFILE,
  STICKER_SIZE_META,
  createSampleDemoTicket,
} from '../lib/presets';
import { ALLOWED_STICKER_LANGS, ALLOWED_STICKER_SIZES, ALLOWED_STICKER_THEMES } from '../lib/validation';
import type { StickerLang, StickerSize, StickerTheme, UiLang } from '../types';
import { DeviceSticker } from './DeviceSticker';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingStudioProps {
  uiLang: UiLang;
  onToggleUiLang: (lang: UiLang) => void;
  onSignIn: () => Promise<void>;
  onOpenBlankLabels?: () => void;
  signingIn: boolean;
  authError: string;
}

export function LandingStudio({
  uiLang,
  onToggleUiLang,
  onSignIn,
  onOpenBlankLabels,
  signingIn,
  authError,
}: LandingStudioProps) {
  const t = UI_COPY[uiLang];
  const isRtl = uiLang === 'ar';

  const [demoBusiness, setDemoBusiness] = useState(DEMO_BUSINESS_PROFILE);
  const [demoTicket, setDemoTicket] = useState(createSampleDemoTicket);
  const [previewSize, setPreviewSize] = useState<StickerSize>('70x40');
  const [previewTheme, setPreviewTheme] = useState<StickerTheme>('classic');
  const [previewLang, setPreviewLang] = useState<StickerLang>('fr');

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F4F5F7] text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="no-print sticky top-0 z-30 bg-[#F4F5F7]/92 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="shrink-0 leading-tight flex flex-col items-start">
            <a href="#top" className="block">
              <img
                src="./assets/aistudio/t_l_chargement_00cc8929.png"
                alt="ProAirsolutions — Climatisation, Réfrigération, Chauffage"
                className="h-9 sm:h-10 w-auto object-contain"
              />
            </a>
            <a
              href="https://www.frigoriste34.net"
              target="_blank"
              rel="noopener noreferrer"
              dir="ltr"
              className="block text-[10px] font-semibold text-blue-700 hover:underline whitespace-nowrap"
            >
              www.frigoriste34.net
            </a>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => scrollToSection('preview')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {t.navPreview}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {t.navFeatures}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('formats')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {t.navFormats}
            </button>
            <button
              type="button"
              onClick={() => onToggleUiLang(uiLang === 'ar' ? 'fr' : 'ar')}
              className="inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5" />
              {uiLang === 'ar' ? 'Français' : 'العربية'}
            </button>
          </nav>

          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {signingIn ? t.signingIn : t.signInGoogle}
          </button>
        </div>
      </header>

      {/* Hero Split Section */}
      <main id="top" className="max-w-[1200px] mx-auto px-6">
        <section className="no-print py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <h1
              className="font-bold tracking-tight text-slate-900 leading-[1.2] mb-5"
              style={{ fontSize: 'clamp(2rem, 3.6vw, 3.1rem)', textWrap: 'balance' }}
            >
              {t.heroTitle}
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
              {t.heroSubtitle}
            </p>

            {authError && (
              <div className="mb-5 px-4 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {t.authErrorPrefix} {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {signingIn ? t.signingIn : t.heroPrimaryCta}
                {isRtl ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('preview')}
                className="px-5 py-3 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                {t.heroSecondaryCta}
              </button>
              {onOpenBlankLabels && (
                <button
                  type="button"
                  onClick={onOpenBlankLabels}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-900 bg-white border-2 border-slate-900 rounded-xl hover:bg-slate-100 transition-colors whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  {uiLang === 'ar' ? 'ملصقات فارغة للكتابة بالقلم' : 'Étiquettes vierges (stylo)'}
                </button>
              )}
              <PWAInstallButton uiLang={uiLang} compact />
            </div>
          </div>

          <div className="lg:col-span-6 sticker-mat border border-slate-200/90 rounded-2xl p-6 sm:p-10 flex flex-col items-center justify-center">
            <DeviceSticker
              ticket={demoTicket}
              business={demoBusiness}
              sizeOverride={previewSize}
              themeOverride={previewTheme}
              langOverride={previewLang}
            />
          </div>
        </section>

        {/* Live Interactive Sticker Playground */}
        <section id="preview" className="py-12 border-t border-slate-200">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-xl font-bold text-slate-900">{t.livePreviewLabel}</h2>
              <p className="text-sm text-slate-600 mt-1">{t.landingPreviewNote}</p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              {t.printNow}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="no-print lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 mb-1">
                    {t.companyName}
                  </span>
                  <input
                    type="text"
                    value={demoBusiness.companyName}
                    onChange={(e) => setDemoBusiness({ ...demoBusiness, companyName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 mb-1">
                    {t.phonePrimary}
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    value={demoBusiness.phone}
                    onChange={(e) => setDemoBusiness({ ...demoBusiness, phone: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 mb-1">
                    {t.clientName}
                  </span>
                  <input
                    type="text"
                    value={demoTicket.clientName}
                    onChange={(e) => setDemoTicket({ ...demoTicket, clientName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 mb-1">
                    {t.clientPhone}
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    value={demoTicket.clientPhone}
                    onChange={(e) => setDemoTicket({ ...demoTicket, clientPhone: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </label>
              </div>

              <label className="block">
                <span className="block text-xs font-medium text-slate-600 mb-1">
                  {t.reportedIssue}
                </span>
                <textarea
                  rows={2}
                  value={demoTicket.reportedIssue}
                  onChange={(e) => setDemoTicket({ ...demoTicket, reportedIssue: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </label>

              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 mb-1">
                    {t.stickerSizeLabel}
                  </span>
                  <select
                    value={previewSize}
                    onChange={(e) => setPreviewSize(e.target.value as StickerSize)}
                    className="w-full px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    {ALLOWED_STICKER_SIZES.map((s) => (
                      <option key={s} value={s}>
                        {STICKER_SIZE_META[s].dims}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 mb-1">
                    {t.stickerThemeLabel}
                  </span>
                  <select
                    value={previewTheme}
                    onChange={(e) => setPreviewTheme(e.target.value as StickerTheme)}
                    className="w-full px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    {ALLOWED_STICKER_THEMES.map((th) => (
                      <option key={th} value={th}>
                        {th === 'classic' ? t.themeClassic : th === 'thermal' ? t.themeThermal : t.themeIndustrial}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600 mb-1">
                    {t.stickerLangLabel}
                  </span>
                  <select
                    value={previewLang}
                    onChange={(e) => setPreviewLang(e.target.value as StickerLang)}
                    className="w-full px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    {ALLOWED_STICKER_LANGS.map((l) => (
                      <option key={l} value={l}>
                        {l === 'bilingual' ? t.langBilingual : l === 'ar' ? t.langAr : t.langFr}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="lg:col-span-7 sticker-mat print-surface border border-slate-200 rounded-xl p-6 flex items-center justify-center min-h-[340px]">
              <DeviceSticker
                ticket={demoTicket}
                business={demoBusiness}
                sizeOverride={previewSize}
                themeOverride={previewTheme}
                langOverride={previewLang}
              />
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="no-print py-12 border-t border-slate-200">
          <h2 className="text-xl font-bold text-slate-900 mb-8">{t.featuresTitle}</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white border border-slate-200/80 rounded-2xl p-6">
              <Printer className="w-5 h-5 text-slate-900 mb-3" />
              <h3 className="text-base font-semibold text-slate-900 mb-2">{t.feature1Title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{t.feature1Desc}</p>
            </div>
            <div className="bg-white border border-slate-200/80 rounded-2xl p-6">
              <QrCode className="w-5 h-5 text-slate-900 mb-3" />
              <h3 className="text-base font-semibold text-slate-900 mb-2">{t.feature2Title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{t.feature2Desc}</p>
            </div>
            <div className="bg-white border border-slate-200/80 rounded-2xl p-6">
              <ShieldCheck className="w-5 h-5 text-slate-900 mb-3" />
              <h3 className="text-base font-semibold text-slate-900 mb-2">{t.feature3Title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{t.feature3Desc}</p>
            </div>
          </div>
        </section>

        {/* Formats */}
        <section id="formats" className="no-print py-12 border-t border-slate-200">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">{t.formatsTitle}</h2>
            <p className="text-sm text-slate-600 mt-1">{t.formatsSubtitle}</p>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            {ALLOWED_STICKER_SIZES.map((s) => {
              const meta = STICKER_SIZE_META[s];
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setPreviewSize(s);
                    scrollToSection('preview');
                  }}
                  className={`text-start bg-white border rounded-xl p-4 transition-colors ${
                    previewSize === s ? 'border-blue-600' : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div dir="ltr" className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {meta.dims}
                  </div>
                  <div className="text-sm font-medium text-slate-800 mt-1">
                    {uiLang === 'ar' ? meta.labelAr : meta.labelFr}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {uiLang === 'fr' ? meta.aspectNoteFr : meta.aspectNoteAr}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="no-print border-t border-slate-200 mt-8">
        <div className="max-w-[1200px] mx-auto px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-3">
            <img
              src="./assets/aistudio/t_l_chargement_00cc8929.png"
              alt="ProAirsolutions"
              className="h-7 w-auto object-contain"
            />
            <a
              href="https://www.frigoriste34.net"
              target="_blank"
              rel="noopener noreferrer"
              dir="ltr"
              className="text-blue-700 font-semibold hover:underline"
            >
              www.frigoriste34.net
            </a>
          </div>
          <span>Fiche de suivi · بطاقات متابعة الأجهزة والخدمات</span>
        </div>
      </footer>
    </div>
  );
}
