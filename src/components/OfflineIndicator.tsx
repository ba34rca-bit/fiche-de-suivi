import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { UiLang } from '../types';

interface OfflineIndicatorProps {
  uiLang: UiLang;
}

export function OfflineIndicator({ uiLang }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 start-4 z-50 inline-flex items-center gap-2 rounded-lg bg-amber-600 text-white px-3 py-2 text-xs font-semibold shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {uiLang === 'fr'
          ? 'Mode hors ligne — Données en cache affichées'
          : 'وضع عدم الاتصال — يتم عرض البيانات المحفوظة'}
      </span>
    </div>
  );
}
