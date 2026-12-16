import { useState } from 'react';
import { LocateFixed, MapPin } from 'lucide-react';
import { FIELD_LIMITS, buildMapsHref, resolveMapUrlInput } from '../lib/validation';
import type { UiLang } from '../types';

interface MapLocationPickerProps {
  mapUrl: string;
  address: string;
  onChangeMapUrl: (nextUrl: string) => void;
  uiLang: UiLang;
  label?: string;
}

export function MapLocationPicker({
  mapUrl,
  address,
  onChangeMapUrl,
  uiLang,
  label,
}: MapLocationPickerProps) {
  const isFr = uiLang === 'fr';
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState('');

  const mapsHref = buildMapsHref(mapUrl, address);

  const handleCaptureGps = () => {
    setGeoError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError(
        isFr
          ? 'Géolocalisation indisponible sur cet appareil.'
          : 'تحديد الموقع GPS غير متاح على هذا الجهاز.',
      );
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        onChangeMapUrl(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
        setLocating(false);
      },
      () => {
        setGeoError(
          isFr
            ? 'Autorisez l’accès GPS ou saisissez un lien / nom Google Maps.'
            : 'يرجى السماح بصلاحية الموقع أو لصق رابط / اسم المكان في خرائط Google.',
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  return (
    <div className="space-y-1">
      <span className="block text-xs font-medium text-slate-700">
        {label ??
          (isFr
            ? 'Localisation Google Maps (lien, nom du lieu ou GPS)'
            : 'الموقع على خرائط Google (رابط أو اسم المكان أو GPS)')}
      </span>
      <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-1.5">
        <input
          type="text"
          dir="ltr"
          maxLength={FIELD_LIMITS.mapUrlMax}
          value={mapUrl}
          onChange={(e) => {
            setGeoError('');
            onChangeMapUrl(e.target.value);
          }}
          onBlur={() => {
            const resolved = resolveMapUrlInput(mapUrl, FIELD_LIMITS.mapUrlMax);
            if (resolved && resolved !== mapUrl) {
              onChangeMapUrl(resolved);
            }
          }}
          placeholder={
            isFr
              ? 'https://maps.app.goo.gl/... ou nom Maps (ex: frigoriste 34)'
              : 'رابط Maps أو اسم المكان في الخريطة (مثال: frigoriste 34)'
          }
          className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
        />
        <button
          type="button"
          disabled={locating}
          onClick={handleCaptureGps}
          title={isFr ? 'Capturer ma position GPS actuelle' : 'التقاط موقعي الحالي GPS'}
          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-60 whitespace-nowrap"
        >
          <LocateFixed className={`w-3.5 h-3.5 ${locating ? 'animate-pulse text-blue-700' : ''}`} />
          <span>{locating ? '...' : 'GPS'}</span>
        </button>
        {mapsHref && (
          <a
            href={mapsHref}
            target="_blank"
            rel="noopener noreferrer"
            title={isFr ? 'Tester sur Google Maps' : 'فتح ومعاينة في خرائط Google'}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Maps</span>
          </a>
        )}
      </div>
      {geoError && <p className="text-[11px] text-amber-700">{geoError}</p>}
    </div>
  );
}
