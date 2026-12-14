import type {
  BusinessProfileData,
  ServiceTicketData,
  StickerSize,
  StickerTheme,
} from '../types';
import { formatMoney } from './validation';

const SIZE_MM: Record<StickerSize, { w: number; h: number }> = {
  '60x40': { w: 60, h: 40 },
  '70x40': { w: 70, h: 40 },
  '80x50': { w: 80, h: 50 },
  '100x70': { w: 100, h: 70 },
  '100x150': { w: 100, h: 150 },
  a5: { w: 148, h: 210 },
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
  ticket: ServiceTicketData;
  business: BusinessProfileData;
  sizeKey: StickerSize;
  theme: StickerTheme;
  qrContainer: HTMLElement | null;
}): Promise<void> {
  const { ticket, business, sizeKey, theme, qrContainer } = opts;
  const mm = SIZE_MM[sizeKey] ?? { w: 70, h: 40 };
  // 12 px/mm = ~305 DPI crisp thermal print output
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
  const accent = isThermal ? '#000000' : business.accentColor || '#0F172A';
  const ink = '#0F172A';
  const muted = isThermal ? '#000000' : '#64748B';
  const padX = Math.round(w * 0.036);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  // Clean outer border
  ctx.strokeStyle = isThermal ? '#000000' : '#CBD5E1';
  ctx.lineWidth = Math.max(2, Math.round(pxPerMm * 0.16));
  ctx.strokeRect(1, 1, w - 2, h - 2);

  // Header band
  const headerH = Math.round(h * 0.21);
  if (isIndustrial || isThermal) {
    ctx.fillStyle = isThermal ? '#000000' : '#0F172A';
    ctx.fillRect(0, 0, w, headerH);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, headerH);
    ctx.fillStyle = accent;
    ctx.fillRect(0, headerH - 4, w, 4);
  }

  ctx.textBaseline = 'middle';
  ctx.fillStyle = isIndustrial || isThermal ? '#FFFFFF' : ink;
  ctx.font = `700 ${Math.round(headerH * 0.36)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText((business.companyName || 'Étiquette Pro').slice(0, 26), padX, headerH * 0.38);

  if (business.phone) {
    ctx.fillStyle = isIndustrial || isThermal ? '#E2E8F0' : muted;
    ctx.font = `600 ${Math.round(headerH * 0.24)}px ui-monospace, monospace`;
    ctx.fillText(business.phone, padX, headerH * 0.72);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = isIndustrial || isThermal ? '#FFFFFF' : accent;
  ctx.font = `700 ${Math.round(headerH * 0.23)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText('BON DE REÇU', w - padX, headerH * 0.34);
  ctx.fillStyle = isIndustrial || isThermal ? '#E2E8F0' : ink;
  ctx.font = `700 ${Math.round(headerH * 0.25)}px ui-monospace, monospace`;
  ctx.fillText(ticket.ticketNumber, w - padX, headerH * 0.68);

  const bodyTop = headerH + 14;
  const bodyH = h - bodyTop - 16;
  const qrSize = Math.min(Math.round(bodyH * 0.78), Math.round(w * 0.29));
  const qrX = w - padX - qrSize;
  const qrY = bodyTop + Math.round((bodyH - qrSize) / 2);

  const qrImg = await loadQrImageFromContainer(qrContainer);
  if (qrImg) {
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  }

  const maxTextW = qrX - padX - 24;
  ctx.textAlign = 'left';
  let y = bodyTop + Math.round(bodyH * 0.13);
  ctx.fillStyle = ink;
  ctx.font = `700 ${Math.round(h * 0.068)}px system-ui, sans-serif`;
  ctx.fillText(ticket.clientName || '—', padX, y, maxTextW);

  y += Math.round(h * 0.088);
  ctx.fillStyle = muted;
  ctx.font = `600 ${Math.round(h * 0.05)}px ui-monospace, monospace`;
  ctx.fillText(ticket.clientPhone || '', padX, y, maxTextW);

  y += Math.round(h * 0.105);
  ctx.fillStyle = ink;
  ctx.font = `600 ${Math.round(h * 0.055)}px system-ui, sans-serif`;
  const dev = [ticket.deviceType, ticket.deviceBrand, ticket.capacity, ticket.refrigerantGas]
    .filter(Boolean)
    .join(' · ');
  ctx.fillText(dev, padX, y, maxTextW);

  if (ticket.serialNumber) {
    y += Math.round(h * 0.078);
    ctx.fillStyle = ink;
    ctx.font = `600 ${Math.round(h * 0.046)}px ui-monospace, monospace`;
    ctx.fillText(`S/N: ${ticket.serialNumber}`, padX, y, maxTextW);
  }

  const work = (ticket.reportedIssue || ticket.servicePerformed || '').slice(0, 52);
  if (work) {
    y += Math.round(h * 0.088);
    ctx.fillStyle = muted;
    ctx.font = `400 ${Math.round(h * 0.046)}px system-ui, sans-serif`;
    ctx.fillText(work, padX, y, maxTextW);
  }

  const balance = Math.max(0, ticket.estimatedCost - ticket.depositPaid);
  y += Math.round(h * 0.108);
  ctx.fillStyle = ink;
  ctx.font = `700 ${Math.round(h * 0.05)}px ui-monospace, monospace`;
  const financeLine = `Total: ${formatMoney(ticket.estimatedCost, ticket.currency)} · Avance: ${formatMoney(ticket.depositPaid, ticket.currency)} · Reste: ${formatMoney(balance, ticket.currency)}`;
  ctx.fillText(financeLine, padX, y, maxTextW);

  if (ticket.warrantyDays > 0) {
    y += Math.round(h * 0.075);
    ctx.fillStyle = muted;
    ctx.font = `500 ${Math.round(h * 0.042)}px system-ui, sans-serif`;
    ctx.fillText(`Garantie: ${ticket.warrantyDays} jours`, padX, y, maxTextW);
  }

  const safeRef = (ticket.ticketNumber || 'fiche').replace(/[^a-zA-Z0-9_-]/g, '_');
  triggerDownload(canvas.toDataURL('image/png'), `bon-recu-${safeRef}-${sizeKey}.png`);
}
