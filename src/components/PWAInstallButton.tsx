import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { UiLang } from '../types';

interface PWAInstallButtonProps {
  uiLang: UiLang;
  compact?: boolean;
}

export function PWAInstallButton({ uiLang, compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const label = uiLang === 'fr' ? 'Installer l’app' : 'تثبيت التطبيق';
  const iosLabel = uiLang === 'fr' ? 'Installer sur iPhone' : 'تثبيت على iPhone';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 font-semibold hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'w-full px-3 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-medium hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'w-full px-3 py-2 text-xs'
          }`}
        >
          <Share className="w-3.5 h-3.5 shrink-0" />
          <span>{iosLabel}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-slate-900">
                  {uiLang === 'fr' ? 'Installer sur iPhone / iPad' : 'التثبيت على iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-500 hover:bg-slate-100 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed mb-4">
                {uiLang === 'fr' ? (
                  <>
                    1. Appuyez sur le bouton <strong>Partager</strong> dans Safari.
                    <br />
                    2. Faites défiler et choisissez <strong>Sur l’écran d’accueil</strong>.
                  </>
                ) : (
                  <>
                    1. اضغط على زر <strong>مشاركة (Partager)</strong> في Safari.
                    <br />
                    2. اختر <strong>إضافة إلى الشاشة الرئيسية</strong>.
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
              >
                {uiLang === 'fr' ? 'Fermer' : 'إغلاق'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
