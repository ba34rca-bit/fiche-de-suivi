import { useEffect, useRef, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { UiLang } from '../types';

interface OfflineIndicatorProps {
  uiLang: UiLang;
}

export function OfflineIndicator({ uiLang }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();
  const prevOnlineRef = useRef(isOnline);
  const [showBackOnline, setShowBackOnline] = useState(false);

  useEffect(() => {
    if (!prevOnlineRef.current && isOnline) {
      setShowBackOnline(true);
      const timer = window.setTimeout(() => setShowBackOnline(false), 3200);
      prevOnlineRef.current = isOnline;
      return () => window.clearTimeout(timer);
    }
    if (!isOnline) {
      setShowBackOnline(false);
    }
    prevOnlineRef.current = isOnline;
  }, [isOnline]);

  if (isOnline && !showBackOnline) return null;

  if (!isOnline) {
    return (
      <div className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 start-4 end-4 sm:end-auto z-50 inline-flex items-center gap-2 rounded-lg bg-amber-600 text-white px-3 py-2 text-xs font-semibold shadow-lg max-w-md">
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span className="leading-snug">
          {uiLang === 'fr'
            ? 'Mode hors ligne — Modifications enregistrées localement (synchro auto au retour du réseau)'
            : 'وضع عدم الاتصال — تُحفظ التعديلات محلياً وتتم مزامنتها تلقائياً عند عودة النت'}
        </span>
      </div>
    );
  }

  return (
    <div className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 start-4 z-50 inline-flex items-center gap-2 rounded-lg bg-emerald-600 text-white px-3 py-2 text-xs font-semibold shadow-lg">
      <Wifi className="w-3.5 h-3.5 shrink-0" />
      <span>
        {uiLang === 'fr'
          ? 'De nouveau en ligne — Synchronisation automatique'
          : 'عاد الاتصال بالإنترنت — جارٍ المزامنة تلقائياً'}
      </span>
    </div>
  );
}
