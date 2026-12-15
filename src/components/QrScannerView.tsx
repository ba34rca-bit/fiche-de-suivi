import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff, Search } from 'lucide-react';
import { UI_COPY } from '../lib/i18n';
import { extractFicheRefFromQr, extractTrackTokenFromQr } from '../lib/validation';
import type { ServiceTicketRecord, UiLang } from '../types';

interface QrScannerViewProps {
  uiLang: UiLang;
  tickets: ServiceTicketRecord[];
  onLookupRef: (ficheRef: string) => void;
}

const SCANNER_ELEMENT_ID = 'etiquette-pro-qr-reader';

export function QrScannerView({ uiLang, tickets, onLookupRef }: QrScannerViewProps) {
  const t = UI_COPY[uiLang];
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualInput, setManualInput] = useState('');

  const stopScanner = async () => {
    const instance = scannerRef.current;
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // Safe cleanup ignore
    } finally {
      scannerRef.current = null;
      setScanning(false);
    }
  };

  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, []);

  const startScanner = async () => {
    setCameraError('');
    await stopScanner();
    try {
      const instance = new Html5Qrcode(SCANNER_ELEMENT_ID);
      scannerRef.current = instance;
      await instance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          const trackToken = extractTrackTokenFromQr(decodedText);
          const ref = trackToken || extractFicheRefFromQr(decodedText);
          if (ref) {
            stopScanner();
            onLookupRef(ref);
          }
        },
        () => {
          // Ignore per-frame decode misses
        },
      );
      setScanning(true);
    } catch {
      setCameraError(t.scannerCameraError);
      setScanning(false);
    }
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trackToken = extractTrackTokenFromQr(manualInput);
    const ref = trackToken || extractFicheRefFromQr(manualInput);
    if (ref) {
      onLookupRef(ref);
    }
  };

  const recentTickets = tickets.slice(0, 6);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{t.scannerTitle}</h2>
            <p className="text-sm text-slate-600 mt-1">{t.scannerSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={scanning ? stopScanner : startScanner}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[44px] ${
              scanning
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'bg-blue-700 text-white hover:bg-blue-800'
            }`}
          >
            {scanning ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            {scanning ? t.scannerStop : t.scannerStart}
          </button>
        </div>

        {cameraError && (
          <div className="mb-4 px-4 py-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
            {cameraError}
          </div>
        )}

        <div
          id={SCANNER_ELEMENT_ID}
          className={`w-full max-w-md mx-auto rounded-xl overflow-hidden border border-slate-200 bg-slate-950/5 ${
            scanning ? 'min-h-[260px]' : 'h-0 border-0'
          }`}
        />

        <form onSubmit={handleManualSubmit} className="mt-5 pt-5 border-t border-slate-200">
          <label className="block text-xs font-semibold text-slate-700 mb-2">
            {t.scannerManualLabel}
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                dir="ltr"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="CLIM-2026-0001"
                className="w-full ps-9 pe-3 py-2.5 text-sm font-mono uppercase bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 min-h-[44px]"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors min-h-[44px] whitespace-nowrap"
            >
              {t.quickLookupBtn}
            </button>
          </div>
        </form>
      </div>

      {recentTickets.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-xs font-semibold text-slate-500 mb-3">
            {uiLang === 'fr' ? 'Dernières fiches enregistrées' : 'آخر البطاقات المسجلة'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {recentTickets.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onLookupRef(item.ticketNumber)}
                className="text-start p-3 rounded-lg border border-slate-200 hover:border-blue-600 hover:bg-blue-50/40 transition-colors min-h-[44px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span dir="ltr" className="font-mono text-xs font-bold text-blue-700 tabular-nums">
                    {item.ticketNumber}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {item.refrigerantGas || item.capacity || item.receivedDate}
                  </span>
                </div>
                <div className="text-sm font-medium text-slate-900 truncate mt-0.5">
                  {item.clientName}
                </div>
                <div className="text-xs text-slate-500 truncate">{item.deviceType}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
