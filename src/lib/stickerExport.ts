import type {
  BusinessProfileData,
  ReferenceStickerSize,
  ReferenceUnitTag,
  ServiceTicketData,
  StickerSize,
  StickerTheme,
} from '../types';
import { formatMoney } from './validation';

const SIZE_MM: Record<StickerSize | ReferenceStickerSize, { w: number; h: number }> = {
  '40x25': { w: 40, h: 25 },
  '50x30': { w: 50, h: 30 },
  '60x40': { w: 60, h: 40 },
  '70x40': { w: 70, h: 40 },
  '80x50': { w: 80, h: 50 },
  '100x70': { w: 100, h: 70 },
  '100x150': { w: 100, h: 150 },
  a5: { w: 148, h: 210 },
};

const UNIT_LABELS: Record<ReferenceUnitTag, string> = {
  UI: 'U.I. (INT.)',
  UE: 'U.E. (EXT.)',
  COMP: 'COMP.',
  both: 'RÉF.',
};

async function loadQrImageFromContainer(container: HTMLElement | null): Promise<HTMLImageElement | null> {
  const svg = container?.querySelector('svg');
  if (!svg) return null;
  const serialized = new XMLSerializer().serializeToString(svg);
  const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('QR rasterization failed'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function triggerDownload(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function exportStickerToPng(opts: {
  variant: 'primary' | 'reference';
  ticket: ServiceTicketData;
  business: BusinessProfileData;
  sizeKey: StickerSize | ReferenceStickerSize;
  theme: StickerTheme;
  unitTag?: ReferenceUnitTag;
  qrContainer: HTMLElement | null;
}): Promise<void> {
  const { variant, ticket, business, sizeKey, theme, unitTag = 'UI', qrContainer } = opts;
  const mm = SIZE_MM[sizeKey] ?? { w: 70, h: 40 };
  // ~11.81 px/mm = 300 DPI crisp thermal print output
  const pxPerMm = 12;
  const w = Math.round(mm.w * pxPerMm);
  const h = Math.round(mm.h * pxPerMm);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isThermal = theme === 'thermal';
  const isIndustrial = theme === 'industrial';
  const accent = isThermal ? '#000000' : business.accentColor || '#1D4ED8';
  const fg = '#0F172A';
  const muted = isThermal ? '#111111' : '#475569';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  // Outer crisp border
  const pad = Math.round(w * 0.025);
  ctx.strokeStyle = isThermal ? '#000000' : '#94A3B8';
  ctx.lineWidth = Math.max(2, Math.round(pxPerMm * 0.25));
  ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);

  // Header bar
  const headerH = Math.round(h * (variant === 'reference' ? 0.24 : 0.22));
  if (isIndustrial) {
    ctx.fillStyle = '#111827';
    ctx.fillRect(pad, pad, w - pad * 2, headerH);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(pad, pad, w - pad * 2, headerH);
    ctx.fillStyle = accent;
    ctx.fillRect(pad, pad + headerH - 4, w - pad * 2, 4);
  }

  ctx.textBaseline = 'middle';
  const headerTextColor = isIndustrial ? '#FFFFFF' : '#0F172A';
  const company = (business.companyName || 'Étiquette Pro').slice(0, 26);

  ctx.fillStyle = headerTextColor;
  ctx.font = `700 ${Math.round(headerH * 0.36)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(company, pad + 18, pad + headerH * (variant === 'reference' ? 0.5 : 0.38));

  if (variant === 'primary' && business.phone) {
    ctx.fillStyle = isIndustrial ? '#E2E8F0' : muted;
    ctx.font = `600 ${Math.round(headerH * 0.23)}px ui-monospace, monospace`;
    ctx.fillText(business.phone, pad + 18, pad + headerH * 0.72);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = isIndustrial ? '#E2E8F0' : isThermal ? '#000000' : accent;
  ctx.font = `700 ${Math.round(headerH * 0.28)}px ui-monospace, monospace`;
  ctx.fillText(
    variant === 'reference' ? UNIT_LABELS[unitTag] : ticket.ticketNumber,
    w - pad - 18,
    pad + headerH * 0.5,
  );

  // QR image on right
  const bodyTop = pad + headerH + 14;
  const bodyH = h - bodyTop - pad - 12;
  const qrSize = Math.min(Math.round(bodyH * 0.88), Math.round(w * 0.34));
  const qrX = w - pad - qrSize - 18;
  const qrY = bodyTop + Math.round((bodyH - qrSize) / 2);

  const qrImg = await loadQrImageFromContainer(qrContainer);
  if (qrImg) {
    ctx.strokeStyle = isThermal ? '#000000' : '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.strokeRect(qrX - 6, qrY - 6, qrSize + 12, qrSize + 12);
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  }

  // Left text column
  const textX = pad + 18;
  const maxTextW = qrX - textX - 24;
  ctx.textAlign = 'left';

  if (variant === 'reference') {
    let y = bodyTop + Math.round(bodyH * 0.14);
    ctx.fillStyle = muted;
    ctx.font = `600 ${Math.round(h * 0.055)}px system-ui, sans-serif`;
    ctx.fillText('RÉF. FICHE', textX, y);

    y += Math.round(h * 0.13);
    ctx.fillStyle = fg;
    ctx.font = `800 ${Math.round(h * 0.115)}px ui-monospace, monospace`;
    ctx.fillText(ticket.ticketNumber || 'FC-0000', textX, y, maxTextW);

    const specs = [ticket.refrigerantGas, ticket.capacity].filter(Boolean).join(' · ');
    if (specs) {
      y += Math.round(h * 0.12);
      ctx.fillStyle = fg;
      ctx.font = `700 ${Math.round(h * 0.07)}px ui-monospace, monospace`;
      ctx.fillText(specs, textX, y, maxTextW);
    }

    if (ticket.serialNumber) {
      y += Math.round(h * 0.09);
      ctx.fillStyle = muted;
      ctx.font = `500 ${Math.round(h * 0.052)}px ui-monospace, monospace`;
      ctx.fillText(`S/N: ${ticket.serialNumber}`, textX, y, maxTextW);
    }

    if (business.phone) {
      y += Math.round(h * 0.105);
      ctx.fillStyle = isThermal ? '#000000' : accent;
      ctx.font = `700 ${Math.round(h * 0.072)}px ui-monospace, monospace`;
      ctx.fillText(business.phone, textX, y, maxTextW);
    }
  } else {
    let y = bodyTop + Math.round(bodyH * 0.14);
    ctx.fillStyle = fg;
    ctx.font = `700 ${Math.round(h * 0.076)}px system-ui, sans-serif`;
    ctx.fillText(`${ticket.clientName || '—'}`, textX, y, maxTextW);

    y += Math.round(h * 0.095);
    ctx.fillStyle = muted;
    ctx.font = `600 ${Math.round(h * 0.056)}px ui-monospace, monospace`;
    ctx.fillText(ticket.clientPhone || '', textX, y, maxTextW);

    y += Math.round(h * 0.115);
    ctx.fillStyle = fg;
    ctx.font = `600 ${Math.round(h * 0.062)}px system-ui, sans-serif`;
    const dev = [ticket.deviceType, ticket.deviceBrand, ticket.capacity, ticket.refrigerantGas]
      .filter(Boolean)
      .join(' · ');
    ctx.fillText(dev, textX, y, maxTextW);

    if (ticket.serialNumber) {
      y += Math.round(h * 0.085);
      ctx.fillStyle = muted;
      ctx.font = `500 ${Math.round(h * 0.048)}px ui-monospace, monospace`;
      ctx.fillText(`S/N: ${ticket.serialNumber}`, textX, y, maxTextW);
    }

    const work = (ticket.servicePerformed || ticket.reportedIssue || '').slice(0, 48);
    if (work) {
      y += Math.round(h * 0.095);
      ctx.fillStyle = muted;
      ctx.font = `400 ${Math.round(h * 0.05)}px system-ui, sans-serif`;
      ctx.fillText(work, textX, y, maxTextW);
    }

    if (ticket.estimatedCost > 0) {
      const balance = Math.max(0, ticket.estimatedCost - ticket.depositPaid);
      y += Math.round(h * 0.11);
      ctx.fillStyle = fg;
      ctx.font = `700 ${Math.round(h * 0.06)}px ui-monospace, monospace`;
      ctx.fillText(`Reste: ${formatMoney(balance, ticket.currency)}`, textX, y, maxTextW);
    }
  }

  const safeRef = (ticket.ticketNumber || 'fiche').replace(/[^a-zA-Z0-9_-]/g, '_');
  const suffix = variant === 'reference' ? `ref-${sizeKey}` : sizeKey;
  triggerDownload(canvas.toDataURL('image/png'), `${safeRef}-${suffix}.png`);
}
