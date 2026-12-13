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
  UI: 'U.I.',
  UE: 'U.E.',
  COMP: 'COMP',
  both: 'RÉF',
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
  showSpecs?: boolean;
  showSerial?: boolean;
  showNextMaint?: boolean;
  showPhone?: boolean;
  showClient?: boolean;
  qrContainer: HTMLElement | null;
}): Promise<void> {
  const {
    variant,
    ticket,
    business,
    sizeKey,
    theme,
    unitTag = 'UI',
    showSpecs = true,
    showSerial = true,
    showNextMaint = true,
    showPhone = true,
    showClient = true,
    qrContainer,
  } = opts;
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
  const rule = isThermal ? '#000000' : '#E2E8F0';
  const padX = Math.round(w * 0.036);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  // Clean outer border
  ctx.strokeStyle = isThermal ? '#000000' : '#CBD5E1';
  ctx.lineWidth = Math.max(2, Math.round(pxPerMm * 0.16));
  ctx.strokeRect(1, 1, w - 2, h - 2);

  if (variant === 'reference') {
    const topAccentH = !isIndustrial && !isThermal ? Math.round(h * 0.025) : 0;
    if (topAccentH > 0) {
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, w, topAccentH);
    }

    const headerH = Math.round(h * 0.21);
    const hasFooter = (showPhone && Boolean(business.phone)) || (showNextMaint && Boolean(ticket.nextMaintenanceDate));
    const footerH = hasFooter ? Math.round(h * 0.17) : 0;
    const bodyTop = topAccentH + headerH;
    const bodyH = h - bodyTop - footerH;
    const qrColW = Math.round(w * 0.31);
    const qrColX = w - qrColW;

    // Header fill
    if (isIndustrial || isThermal) {
      ctx.fillStyle = isThermal ? '#000000' : '#0F172A';
      ctx.fillRect(0, 0, w, headerH);
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, topAccentH, w, headerH);
      ctx.fillStyle = rule;
      ctx.fillRect(0, bodyTop - 2, w, 2);
    }

    // Company Name
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = isIndustrial || isThermal ? '#FFFFFF' : ink;
    ctx.font = `700 ${Math.round(headerH * 0.42)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText((business.companyName || 'Étiquette Pro').slice(0, 22), padX, topAccentH + headerH * 0.5, w - padX * 3 - 90);

    // Crisp Unit Tag Badge (U.I. / U.E. / COMP)
    const unitText = UNIT_LABELS[unitTag];
    ctx.font = `700 ${Math.round(headerH * 0.32)}px ui-monospace, monospace`;
    const badgeW = Math.max(Math.round(w * 0.13), Math.round(ctx.measureText(unitText).width + 24));
    const badgeH = Math.round(headerH * 0.56);
    const badgeX = w - padX - badgeW;
    const badgeY = topAccentH + Math.round((headerH - badgeH) / 2);
    ctx.fillStyle = isIndustrial || isThermal ? '#FFFFFF' : accent;
    ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
    ctx.fillStyle = isIndustrial || isThermal ? '#0F172A' : '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(unitText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);

    // Dedicated QR Column Tint + Single Hairline Divider
    if (!isThermal) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(qrColX, bodyTop, qrColW, bodyH);
    }
    ctx.fillStyle = rule;
    ctx.fillRect(qrColX, bodyTop, 2, bodyH);

    // QR Code centered inside column with quiet zone
    const qrImg = await loadQrImageFromContainer(qrContainer);
    const qrSize = Math.min(Math.round(qrColW * 0.74), Math.round(bodyH * 0.72));
    const qrX = qrColX + Math.round((qrColW - qrSize) / 2);
    const qrY = bodyTop + Math.round((bodyH - qrSize) * 0.36);
    if (qrImg) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(qrX - 6, qrY - 6, qrSize + 12, qrSize + 12);
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = isThermal ? '#000000' : '#475569';
    ctx.font = `700 ${Math.round(h * 0.036)}px ui-monospace, monospace`;
    ctx.fillText('SUIVI · QR', qrColX + qrColW / 2, Math.min(bodyTop + bodyH - 12, qrY + qrSize + Math.round(h * 0.06)));

    // Left Data Column
    const maxTextW = qrColX - padX * 2;
    ctx.textAlign = 'left';
    let y = bodyTop + Math.round(bodyH * 0.16);

    ctx.fillStyle = muted;
    ctx.font = `500 ${Math.round(h * 0.04)}px system-ui, sans-serif`;
    ctx.fillText('N° Référence', padX, y);

    y += Math.round(h * 0.115);
    ctx.fillStyle = ink;
    ctx.font = `800 ${Math.round(h * 0.105)}px ui-monospace, monospace`;
    ctx.fillText(ticket.ticketNumber || 'FC-0000', padX, y, maxTextW);

    if (showClient && ticket.clientName && sizeKey !== '40x25') {
      y += Math.round(h * 0.085);
      ctx.fillStyle = isThermal ? '#000000' : '#475569';
      ctx.font = `500 ${Math.round(h * 0.048)}px system-ui, sans-serif`;
      ctx.fillText(ticket.clientName, padX, y, maxTextW);
    }

    if (showSpecs && (ticket.refrigerantGas || ticket.capacity)) {
      const ruleY = bodyTop + Math.round(bodyH * 0.56);
      ctx.fillStyle = rule;
      ctx.fillRect(padX, ruleY, maxTextW, 2);

      const col2X = padX + Math.round(maxTextW * 0.48);
      if (ticket.refrigerantGas) {
        ctx.fillStyle = muted;
        ctx.font = `500 ${Math.round(h * 0.036)}px system-ui, sans-serif`;
        ctx.fillText('Gaz', padX, ruleY + Math.round(h * 0.055));
        ctx.fillStyle = ink;
        ctx.font = `700 ${Math.round(h * 0.062)}px ui-monospace, monospace`;
        ctx.fillText(ticket.refrigerantGas, padX, ruleY + Math.round(h * 0.125), maxTextW * 0.45);
      }
      if (ticket.capacity) {
        ctx.fillStyle = muted;
        ctx.font = `500 ${Math.round(h * 0.036)}px system-ui, sans-serif`;
        ctx.fillText('Capacité', col2X, ruleY + Math.round(h * 0.055));
        ctx.fillStyle = ink;
        ctx.font = `700 ${Math.round(h * 0.062)}px ui-monospace, monospace`;
        ctx.fillText(ticket.capacity, col2X, ruleY + Math.round(h * 0.125), maxTextW * 0.5);
      }
    }

    if (showSerial && ticket.serialNumber && sizeKey !== '40x25') {
      ctx.fillStyle = muted;
      ctx.font = `500 ${Math.round(h * 0.04)}px ui-monospace, monospace`;
      ctx.fillText(`S/N · ${ticket.serialNumber}`, padX, bodyTop + bodyH - Math.round(h * 0.055), maxTextW);
    }

    // High-contrast SAV Contact Footer Strip
    if (hasFooter) {
      const fy = h - footerH;
      if (isThermal) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, fy, w, 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, fy + 2, w, footerH - 2);
      } else {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, fy, w, footerH);
      }

      const fTextCol = isThermal ? '#000000' : '#FFFFFF';
      ctx.textBaseline = 'middle';
      if (showPhone && business.phone) {
        ctx.textAlign = 'left';
        ctx.fillStyle = fTextCol;
        ctx.font = `700 ${Math.round(footerH * 0.44)}px ui-monospace, monospace`;
        ctx.fillText(`SAV  ${business.phone}`, padX, fy + footerH / 2 + 1);
      }
      if (showNextMaint && ticket.nextMaintenanceDate) {
        ctx.textAlign = 'right';
        ctx.fillStyle = fTextCol;
        ctx.font = `600 ${Math.round(footerH * 0.36)}px ui-monospace, monospace`;
        ctx.fillText(`ENT. ${ticket.nextMaintenanceDate}`, w - padX, fy + footerH / 2 + 1);
      }
    }
  } else {
    // Primary Sticker 300 DPI PNG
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
    ctx.font = `700 ${Math.round(headerH * 0.29)}px ui-monospace, monospace`;
    ctx.fillText(ticket.ticketNumber, w - padX, headerH * 0.5);

    const bodyTop = headerH + 14;
    const bodyH = h - bodyTop - 16;
    const qrSize = Math.min(Math.round(bodyH * 0.82), Math.round(w * 0.31));
    const qrX = w - padX - qrSize;
    const qrY = bodyTop + Math.round((bodyH - qrSize) / 2);

    const qrImg = await loadQrImageFromContainer(qrContainer);
    if (qrImg) {
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
    }

    const maxTextW = qrX - padX - 24;
    ctx.textAlign = 'left';
    let y = bodyTop + Math.round(bodyH * 0.14);
    ctx.fillStyle = ink;
    ctx.font = `700 ${Math.round(h * 0.072)}px system-ui, sans-serif`;
    ctx.fillText(ticket.clientName || '—', padX, y, maxTextW);

    y += Math.round(h * 0.092);
    ctx.fillStyle = muted;
    ctx.font = `600 ${Math.round(h * 0.052)}px ui-monospace, monospace`;
    ctx.fillText(ticket.clientPhone || '', padX, y, maxTextW);

    y += Math.round(h * 0.11);
    ctx.fillStyle = ink;
    ctx.font = `600 ${Math.round(h * 0.058)}px system-ui, sans-serif`;
    const dev = [ticket.deviceType, ticket.deviceBrand, ticket.capacity, ticket.refrigerantGas]
      .filter(Boolean)
      .join(' · ');
    ctx.fillText(dev, padX, y, maxTextW);

    if (ticket.serialNumber) {
      y += Math.round(h * 0.082);
      ctx.fillStyle = muted;
      ctx.font = `500 ${Math.round(h * 0.045)}px ui-monospace, monospace`;
      ctx.fillText(`S/N: ${ticket.serialNumber}`, padX, y, maxTextW);
    }

    const work = (ticket.servicePerformed || ticket.reportedIssue || '').slice(0, 48);
    if (work) {
      y += Math.round(h * 0.092);
      ctx.fillStyle = muted;
      ctx.font = `400 ${Math.round(h * 0.048)}px system-ui, sans-serif`;
      ctx.fillText(work, padX, y, maxTextW);
    }

    if (ticket.estimatedCost > 0) {
      const balance = Math.max(0, ticket.estimatedCost - ticket.depositPaid);
      y += Math.round(h * 0.11);
      ctx.fillStyle = ink;
      ctx.font = `700 ${Math.round(h * 0.058)}px ui-monospace, monospace`;
      ctx.fillText(`Reste: ${formatMoney(balance, ticket.currency)}`, padX, y, maxTextW);
    }
  }

  const safeRef = (ticket.ticketNumber || 'fiche').replace(/[^a-zA-Z0-9_-]/g, '_');
  const suffix = variant === 'reference' ? `ref-${sizeKey}` : sizeKey;
  triggerDownload(canvas.toDataURL('image/png'), `${safeRef}-${suffix}.png`);
}
