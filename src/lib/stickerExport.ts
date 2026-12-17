import type {
  BusinessProfileData,
  ServiceTicketData,
  StickerLang,
  StickerSize,
  StickerTheme,
} from '../types';
import { getStatusLabel, getStickerLabels } from './i18n';
import { formatMoney } from './validation';

const SIZE_MM: Record<StickerSize, { w: number; h: number }> = {
  '60x40': { w: 60, h: 40 },
  '70x40': { w: 70, h: 40 },
  '80x50': { w: 80, h: 50 },
  '100x70': { w: 100, h: 70 },
  '100x150': { w: 100, h: 150 },
  a5: { w: 148, h: 210 },
};

const LEGACY_NOTES = new Set([
  'Garantie pose & intervention. Conserver cette étiquette sur l’appareil.',
  'Conserver cette étiquette lors du retrait.',
  'يرجى الاحتفاظ بهذا الملصق عند الاستلام.',
]);

async function loadQrImageFromContainer(container: HTMLElement | null): Promise<HTMLImageElement | null> {
  if (!container) return null;
  // Strictly pick the marked QRCodeSVG — never the BrandEmblem icon SVG!
  const marked = container.querySelector('[data-qr-export="true"] svg');
  const allSvgs = container.querySelectorAll('svg');
  const svg = marked ?? (allSvgs.length > 0 ? allSvgs[allSvgs.length - 1] : null);
  if (!svg) return null;

  const clone = svg.cloneNode(true) as SVGSVGElement;
  if (!clone.getAttribute('xmlns')) {
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }
  const serialized = new XMLSerializer().serializeToString(clone);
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

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const clean = (text ?? '').trim();
  if (!clean || maxWidth <= 0) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let out = clean;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}…`;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean || maxWidth <= 0 || maxLines <= 0) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length === maxLines - 1) {
        current = truncateText(ctx, words.slice(i).join(' '), maxWidth);
        break;
      }
      current = truncateText(ctx, word, maxWidth);
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawPhoneGlyph(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
) {
  ctx.save();
  ctx.translate(x, y);
  const scale = size / 24;
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(
    new Path2D(
      'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z',
    ),
  );
  ctx.restore();
}

function drawWhatsAppGlyph(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
) {
  ctx.save();
  ctx.translate(x, y);
  const scale = size / 24;
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(
    new Path2D(
      'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z',
    ),
  );
  ctx.stroke(
    new Path2D(
      'M9.5 9.2c.2.9.9 2.2 2 3.3 1.1 1.1 2.4 1.8 3.3 2 .4.1.9-.2 1.1-.6l.3-.5c.1-.3 0-.6-.2-.8l-1.2-.8c-.3-.2-.6-.1-.8.1l-.4.4c-.9-.4-1.8-1.3-2.2-2.2l.4-.4c.2-.2.3-.5.1-.8l-.8-1.2c-.2-.2-.5-.3-.8-.2l-.5.3c-.4.2-.7.7-.6 1.1z',
    ),
  );
  ctx.restore();
}

export async function exportStickerToPng(opts: {
  ticket: ServiceTicketData;
  business: BusinessProfileData;
  sizeKey: StickerSize;
  theme: StickerTheme;
  lang?: StickerLang;
  qrContainer: HTMLElement | null;
}): Promise<void> {
  const { ticket, business, sizeKey, theme, qrContainer } = opts;
  const lang: StickerLang = opts.lang ?? ticket.stickerLang ?? 'fr';
  const labels = getStickerLabels(lang);
  const isRtl = lang !== 'fr';
  const isThermal = theme === 'thermal';
  const isIndustrial = theme === 'industrial';
  const accent = isThermal ? '#000000' : business.accentColor || '#1D4ED8';
  const ink = isThermal ? '#000000' : '#0F172A';
  const muted = isThermal ? '#000000' : '#475569';
  const line = isThermal ? '#000000' : '#CBD5E1';
  const subtleBg = isThermal ? '#FFFFFF' : '#F8FAFC';

  const mm = SIZE_MM[sizeKey] ?? { w: 100, h: 150 };
  const pxPerMm = 12; // ~305 DPI crisp print resolution
  const w = Math.round(mm.w * pxPerMm);
  const h = Math.round(mm.h * pxPerMm);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Set direction on canvas when supported by browser
  if ('direction' in ctx) {
    (ctx as CanvasRenderingContext2D & { direction: CanvasDirection }).direction = isRtl ? 'rtl' : 'ltr';
  }

  const qrImg = await loadQrImageFromContainer(qrContainer);
  const companyName = business.companyName || (lang === 'ar' ? 'اسم مؤسستك' : 'Votre Entreprise');
  const balance = Math.max(0, ticket.estimatedCost - ticket.depositPaid);
  const statusText = getStatusLabel(ticket.status, lang);
  const rawFooter = (business.warrantyNote || '').trim();
  const footerText = !rawFooter || LEGACY_NOTES.has(rawFooter) ? labels.defaultFooter : rawFooter;

  const fontSans = (weight: number, size: number) =>
    `${weight} ${Math.round(size)}px "Inter", "Cairo", system-ui, -apple-system, sans-serif`;
  const fontMono = (weight: number, size: number) =>
    `${weight} ${Math.round(size)}px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace`;

  // Pure white sheet background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  const isPortraitReceipt = sizeKey === '100x150' || sizeKey === 'a5';

  if (isPortraitReceipt) {
    // -------------------------------------------------------------------
    // FULL PORTRAIT BON DE REÇU (100×150 A6 & 148×210 A5)
    // All typography is scaled strictly from width (w) so nothing ever stretches or overlaps.
    // -------------------------------------------------------------------
    const s = w / 1200; // 1.0 at A6 (1200×1800), 1.48 at A5 (1776×2520)
    const padX = Math.round(58 * s);
    const innerW = w - padX * 2;
    const footerH = Math.round(84 * s);

    // Outer hairline frame
    ctx.strokeStyle = isThermal ? '#000000' : '#CBD5E1';
    ctx.lineWidth = Math.max(2, Math.round(3 * s));
    ctx.strokeRect(Math.round(2 * s), Math.round(2 * s), w - Math.round(4 * s), h - Math.round(4 * s));

    // Header band
    const headerH = Math.round(230 * s);
    if (isIndustrial || isThermal) {
      ctx.fillStyle = isThermal ? '#000000' : '#0F172A';
      ctx.fillRect(0, 0, w, headerH);
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, headerH);
      ctx.fillStyle = accent;
      ctx.fillRect(0, headerH - Math.round(6 * s), w, Math.round(6 * s));
    }

    const headerTitleColor = isIndustrial || isThermal ? '#FFFFFF' : ink;
    const headerMutedColor = isIndustrial || isThermal ? '#E2E8F0' : muted;
    const headerAccentColor = isIndustrial || isThermal ? '#FFFFFF' : accent;

    // Right/End side reserved strictly for BON DE REÇU + Ticket Number
    const rightColW = Math.round(innerW * 0.36);
    const leftColW = innerW - rightColW - Math.round(28 * s);
    const startX = isRtl ? w - padX : padX;
    const endX = isRtl ? padX : w - padX;
    const startAlign: CanvasTextAlign = isRtl ? 'right' : 'left';
    const endAlign: CanvasTextAlign = isRtl ? 'left' : 'right';

    ctx.textBaseline = 'top';

    // Company block (Start side)
    ctx.textAlign = startAlign;
    ctx.fillStyle = headerTitleColor;
    ctx.font = fontSans(700, 44 * s);
    ctx.fillText(truncateText(ctx, companyName, leftColW), startX, Math.round(40 * s));

    let hy = Math.round(98 * s);
    if (business.activitySubtitle) {
      ctx.fillStyle = headerMutedColor;
      ctx.font = fontSans(500, 24 * s);
      ctx.fillText(truncateText(ctx, business.activitySubtitle, leftColW), startX, hy);
      hy += Math.round(36 * s);
    }
    if (business.phone || business.secondaryPhone) {
      const iconSz = Math.round(21 * s);
      const iconGap = Math.round(8 * s);
      const itemGap = Math.round(22 * s);
      const waColor = isThermal ? '#000000' : isIndustrial ? '#6EE7B7' : '#047857';
      ctx.font = fontMono(600, 23 * s);
      ctx.fillStyle = headerMutedColor;
      ctx.textAlign = 'left';
      const items: Array<{ type: 'phone' | 'wa'; text: string }> = [];
      if (business.phone) items.push({ type: 'phone', text: business.phone });
      if (business.secondaryPhone) items.push({ type: 'wa', text: business.secondaryPhone });
      const totalItemW = items.reduce(
        (acc, it, idx) =>
          acc + iconSz + iconGap + ctx.measureText(it.text).width + (idx > 0 ? itemGap : 0),
        0,
      );
      let px = isRtl ? Math.max(startX - leftColW, startX - totalItemW) : startX;
      const prevDir = (ctx as CanvasRenderingContext2D & { direction?: CanvasDirection }).direction;
      if ('direction' in ctx) {
        (ctx as CanvasRenderingContext2D & { direction: CanvasDirection }).direction = 'ltr';
      }
      for (const it of items) {
        const remaining = (isRtl ? startX : startX + leftColW) - px - iconSz - iconGap;
        if (remaining <= 20 * s) break;
        if (it.type === 'phone') {
          drawPhoneGlyph(ctx, px, hy + Math.round(2 * s), iconSz, headerMutedColor);
        } else {
          drawWhatsAppGlyph(ctx, px, hy + Math.round(2 * s), iconSz, waColor);
        }
        px += iconSz + iconGap;
        const drawn = truncateText(ctx, it.text, remaining);
        ctx.fillText(drawn, px, hy);
        px += ctx.measureText(drawn).width + itemGap;
      }
      if ('direction' in ctx && prevDir) {
        (ctx as CanvasRenderingContext2D & { direction: CanvasDirection }).direction = prevDir;
      }
      ctx.textAlign = startAlign;
      hy += Math.round(34 * s);
    }
    if (business.address) {
      ctx.fillStyle = headerMutedColor;
      ctx.font = fontSans(400, 22 * s);
      ctx.fillText(truncateText(ctx, business.address, leftColW), startX, hy);
    }

    // BON DE REÇU + Ticket Ref (End side)
    ctx.textAlign = endAlign;
    ctx.fillStyle = headerAccentColor;
    ctx.font = fontSans(800, 32 * s);
    ctx.fillText(truncateText(ctx, labels.title, rightColW), endX, Math.round(44 * s));

    ctx.fillStyle = headerTitleColor;
    ctx.font = fontMono(700, 34 * s);
    ctx.fillText(ticket.ticketNumber || 'FC-0000', endX, Math.round(92 * s));

    ctx.fillStyle = headerMutedColor;
    ctx.font = fontSans(500, 22 * s);
    ctx.fillText(truncateText(ctx, labels.receiptTag, rightColW), endX, Math.round(138 * s));

    if (ticket.priority === 'urgent') {
      ctx.fillStyle = isIndustrial ? '#FCD34D' : isThermal ? '#FFFFFF' : '#B91C1C';
      ctx.font = fontSans(800, 22 * s);
      ctx.fillText(labels.urgent, endX, Math.round(170 * s));
    }

    // Status & Dates metadata strip
    let y = headerH;
    const stripH = Math.round(68 * s);
    ctx.fillStyle = subtleBg;
    ctx.fillRect(0, y, w, stripH);
    ctx.fillStyle = line;
    ctx.fillRect(0, y + stripH - Math.round(2 * s), w, Math.round(2 * s));

    ctx.textBaseline = 'middle';
    ctx.textAlign = startAlign;
    ctx.fillStyle = isThermal ? '#000000' : accent;
    ctx.font = fontSans(700, 25 * s);
    const statusFull = ticket.parentTicketNumber
      ? `${statusText} · ${labels.warrantyRef}: ${ticket.parentTicketNumber}`
      : statusText;
    ctx.fillText(truncateText(ctx, statusFull, Math.round(innerW * 0.48)), startX, y + stripH / 2);

    ctx.textAlign = endAlign;
    ctx.fillStyle = ink;
    ctx.font = fontMono(600, 23 * s);
    const datesText = ticket.dueDate
      ? `${labels.received}: ${ticket.receivedDate} · ${labels.due}: ${ticket.dueDate}`
      : `${labels.received}: ${ticket.receivedDate}`;
    ctx.fillText(truncateText(ctx, datesText, Math.round(innerW * 0.5)), endX, y + stripH / 2);

    // Body content start
    ctx.textBaseline = 'top';
    y += stripH + Math.round(44 * s);

    // Client & Device 2-column split
    const colGap = Math.round(44 * s);
    const halfW = Math.round((innerW - colGap) / 2);
    const col1X = isRtl ? w - padX : padX;
    const col2X = isRtl ? w - padX - halfW - colGap : padX + halfW + colGap;
    const dividerX = isRtl ? w - padX - halfW - Math.round(colGap / 2) : padX + halfW + Math.round(colGap / 2);

    const gridTop = y;

    // Client column
    let cy = gridTop;
    ctx.textAlign = startAlign;
    ctx.fillStyle = muted;
    ctx.font = fontSans(600, 22 * s);
    ctx.fillText(labels.client, col1X, cy);
    cy += Math.round(34 * s);

    ctx.fillStyle = ink;
    ctx.font = fontSans(700, 34 * s);
    ctx.fillText(truncateText(ctx, ticket.clientName || '—', halfW), col1X, cy);
    cy += Math.round(46 * s);

    ctx.fillStyle = ink;
    ctx.font = fontMono(600, 27 * s);
    ctx.fillText(truncateText(ctx, ticket.clientPhone || '—', halfW), col1X, cy);
    cy += Math.round(40 * s);

    if (ticket.clientAddress) {
      ctx.fillStyle = muted;
      ctx.font = fontSans(500, 23 * s);
      const addrLines = wrapText(ctx, ticket.clientAddress, halfW, 2);
      for (const ln of addrLines) {
        ctx.fillText(ln, col1X, cy);
        cy += Math.round(30 * s);
      }
    }
    if (ticket.clientEmail) {
      ctx.fillStyle = muted;
      ctx.font = fontSans(400, 21 * s);
      ctx.fillText(truncateText(ctx, ticket.clientEmail, halfW), col1X, cy);
      cy += Math.round(28 * s);
    }

    // Device column
    let dy = gridTop;
    ctx.textAlign = startAlign;
    ctx.fillStyle = muted;
    ctx.font = fontSans(600, 22 * s);
    ctx.fillText(labels.device, col2X, dy);
    dy += Math.round(34 * s);

    ctx.fillStyle = ink;
    ctx.font = fontSans(700, 34 * s);
    ctx.fillText(truncateText(ctx, ticket.deviceType || '—', halfW), col2X, dy);
    dy += Math.round(46 * s);

    const devSpecs = [ticket.deviceBrand, ticket.deviceModel, ticket.capacity, ticket.refrigerantGas]
      .filter(Boolean)
      .join(' · ');
    if (devSpecs) {
      ctx.fillStyle = muted;
      ctx.font = fontSans(500, 24 * s);
      const specLines = wrapText(ctx, devSpecs, halfW, 2);
      for (const ln of specLines) {
        ctx.fillText(ln, col2X, dy);
        dy += Math.round(32 * s);
      }
    }

    // Prominent S/N pill box
    const snText = ticket.serialNumber ? `S/N: ${ticket.serialNumber}` : 'S/N: —';
    dy += Math.round(6 * s);
    ctx.font = fontMono(700, 24 * s);
    const snDisplay = truncateText(ctx, snText, halfW - Math.round(28 * s));
    const snW = Math.min(halfW, Math.round(ctx.measureText(snDisplay).width + 28 * s));
    const snH = Math.round(42 * s);
    const snBoxX = isRtl ? col2X - snW : col2X;
    ctx.fillStyle = subtleBg;
    drawRoundedRect(ctx, snBoxX, dy, snW, snH, Math.round(8 * s));
    ctx.fill();
    ctx.strokeStyle = line;
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = ink;
    ctx.fillText(snDisplay, snBoxX + snW / 2, dy + snH / 2);
    ctx.textBaseline = 'top';
    dy += snH + Math.round(8 * s);

    const gridBottom = Math.max(cy, dy) + Math.round(24 * s);
    ctx.fillStyle = line;
    ctx.fillRect(dividerX, gridTop, Math.max(1.5, Math.round(2 * s)), gridBottom - gridTop - Math.round(16 * s));
    ctx.fillRect(padX, gridBottom, innerW, Math.max(1.5, Math.round(2 * s)));
    y = gridBottom + Math.round(30 * s);

    // Accessories & Condition
    if (ticket.accessories.length > 0 || ticket.conditionNotes) {
      const parts: string[] = [];
      if (ticket.accessories.length > 0) parts.push(`${labels.accessories}: ${ticket.accessories.join(' · ')}`);
      if (ticket.conditionNotes) parts.push(`${labels.condition}: ${ticket.conditionNotes}`);
      ctx.textAlign = startAlign;
      ctx.fillStyle = ink;
      ctx.font = fontSans(500, 23 * s);
      const condLines = wrapText(ctx, parts.join('   |   '), innerW, 2);
      for (const ln of condLines) {
        ctx.fillText(ln, startX, y);
        y += Math.round(32 * s);
      }
      y += Math.round(14 * s);
      ctx.fillStyle = line;
      ctx.fillRect(padX, y, innerW, Math.max(1.5, Math.round(2 * s)));
      y += Math.round(30 * s);
    }

    // Service demandé
    const hasConstat = (ticket.constat ?? '').trim().length > 0;
    const textMaxLines = hasConstat ? 2 : 3;

    ctx.textAlign = startAlign;
    ctx.fillStyle = muted;
    ctx.font = fontSans(600, 22 * s);
    ctx.fillText(labels.issue, startX, y);
    y += Math.round(32 * s);

    ctx.fillStyle = ink;
    ctx.font = fontSans(500, 27 * s);
    const issueLines = wrapText(ctx, ticket.reportedIssue || '—', innerW, textMaxLines);
    for (const ln of issueLines) {
      ctx.fillText(ln, startX, y);
      y += Math.round(36 * s);
    }
    y += Math.round(14 * s);
    ctx.fillStyle = line;
    ctx.fillRect(padX, y, innerW, Math.max(1.5, Math.round(2 * s)));
    y += Math.round(24 * s);

    // Constat / Diagnostic (only when filled)
    if (hasConstat) {
      ctx.textAlign = startAlign;
      ctx.fillStyle = muted;
      ctx.font = fontSans(600, 22 * s);
      ctx.fillText(labels.constat, startX, y);
      y += Math.round(32 * s);

      ctx.fillStyle = ink;
      ctx.font = fontSans(500, 27 * s);
      const constatLines = wrapText(ctx, ticket.constat ?? '', innerW, 2);
      for (const ln of constatLines) {
        ctx.fillText(ln, startX, y);
        y += Math.round(36 * s);
      }
      y += Math.round(14 * s);
      ctx.fillStyle = line;
      ctx.fillRect(padX, y, innerW, Math.max(1.5, Math.round(2 * s)));
      y += Math.round(24 * s);
    }

    // Travaux effectués
    ctx.textAlign = startAlign;
    ctx.fillStyle = muted;
    ctx.font = fontSans(600, 22 * s);
    ctx.fillText(labels.workDone, startX, y);
    y += Math.round(32 * s);

    ctx.fillStyle = ink;
    ctx.font = fontSans(500, 27 * s);
    const workLines = wrapText(ctx, ticket.servicePerformed || '—', innerW, textMaxLines);
    for (const ln of workLines) {
      ctx.fillText(ln, startX, y);
      y += Math.round(36 * s);
    }
    y += Math.round(18 * s);
    ctx.fillStyle = line;
    ctx.fillRect(padX, y, innerW, Math.max(1.5, Math.round(2 * s)));
    y += Math.round(30 * s);

    // Financial Summary Boxes + Real QR Code
    const qrBoxSize = Math.round(230 * s);
    const qrOuterX = isRtl ? padX : w - padX - qrBoxSize;
    const finW = innerW - qrBoxSize - Math.round(36 * s);
    const finX = isRtl ? padX + qrBoxSize + Math.round(36 * s) : padX;

    // 3-column financial box (Total / Avance / Reste)
    const finBoxH = Math.round(118 * s);
    ctx.fillStyle = subtleBg;
    drawRoundedRect(ctx, finX, y, finW, finBoxH, Math.round(12 * s));
    ctx.fill();
    ctx.strokeStyle = line;
    ctx.lineWidth = Math.max(1.5, Math.round(2 * s));
    ctx.stroke();

    const cellW = finW / 3;
    const finItems = [
      { label: labels.total, value: formatMoney(ticket.estimatedCost, ticket.currency), highlight: false },
      { label: labels.deposit, value: formatMoney(ticket.depositPaid, ticket.currency), highlight: false },
      { label: labels.balance, value: formatMoney(balance, ticket.currency), highlight: balance > 0 && !isThermal },
    ];

    finItems.forEach((item, idx) => {
      const visualIdx = isRtl ? 2 - idx : idx;
      const cx = finX + visualIdx * cellW;
      if (visualIdx > 0) {
        ctx.fillStyle = line;
        ctx.fillRect(cx, y, Math.max(1.5, Math.round(2 * s)), finBoxH);
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = muted;
      ctx.font = fontSans(600, 21 * s);
      ctx.fillText(truncateText(ctx, item.label, cellW - 14 * s), cx + cellW / 2, y + Math.round(22 * s));

      ctx.fillStyle = item.highlight ? accent : ink;
      ctx.font = fontMono(700, 26 * s);
      ctx.fillText(truncateText(ctx, item.value, cellW - 14 * s), cx + cellW / 2, y + Math.round(62 * s));
    });

    // Metadata + Warranty Scope Note + Justification below financial box
    let my = y + finBoxH + Math.round(24 * s);
    const metaParts: string[] = [];
    if (ticket.warrantyDays > 0) metaParts.push(`${labels.warranty}: ${ticket.warrantyDays} ${labels.days}`);
    if (ticket.technicianName) metaParts.push(`${labels.tech}: ${ticket.technicianName}`);
    if (ticket.nextMaintenanceDate) metaParts.push(`${labels.nextMaint}: ${ticket.nextMaintenanceDate}`);
    if (metaParts.length > 0) {
      ctx.textAlign = isRtl ? 'right' : 'left';
      const metaX = isRtl ? finX + finW : finX;
      ctx.fillStyle = ink;
      ctx.font = fontSans(700, 23 * s);
      ctx.fillText(truncateText(ctx, metaParts.join('  ·  '), finW), metaX, my);
      my += Math.round(34 * s);
    }

    if (ticket.warrantyDays > 0 && (ticket.warrantyTerms ?? '').trim().length > 0) {
      const metaX = isRtl ? finX + finW : finX;
      ctx.textAlign = isRtl ? 'right' : 'left';
      ctx.fillStyle = ink;
      ctx.font = fontSans(500, 21 * s);
      const termLines = wrapText(ctx, ticket.warrantyTerms ?? '', finW, 3);
      for (const ln of termLines) {
        ctx.fillText(ln, metaX, my);
        my += Math.round(28 * s);
      }
    }

    if (ticket.notes) {
      const metaX = isRtl ? finX + finW : finX;
      ctx.textAlign = isRtl ? 'right' : 'left';
      ctx.fillStyle = muted;
      ctx.font = fontSans(500, 21 * s);
      const noteLines = wrapText(ctx, `${labels.notes}: ${ticket.notes}`, finW, 2);
      for (const ln of noteLines) {
        ctx.fillText(ln, metaX, my);
        my += Math.round(28 * s);
      }
    }

    // Real QR code box
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, qrOuterX, y, qrBoxSize, qrBoxSize, Math.round(12 * s));
    ctx.fill();
    ctx.strokeStyle = line;
    ctx.lineWidth = Math.max(1.5, Math.round(2 * s));
    ctx.stroke();

    const qrPad = Math.round(14 * s);
    if (qrImg) {
      ctx.drawImage(qrImg, qrOuterX + qrPad, y + qrPad, qrBoxSize - qrPad * 2, qrBoxSize - qrPad * 2);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = muted;
    ctx.font = fontSans(600, 20 * s);
    ctx.fillText(labels.scanHint, qrOuterX + qrBoxSize / 2, y + qrBoxSize + Math.round(10 * s));

    // Dual Signatures anchored cleanly above footer
    const sigBottom = h - footerH - Math.round(52 * s);
    const sigLineH = Math.round(132 * s);
    const sigTop = Math.max(my + Math.round(36 * s), sigBottom - sigLineH);
    const sigGap = Math.round(64 * s);
    const sigW = (innerW - sigGap) / 2;

    if (sigTop + Math.round(60 * s) < h - footerH) {
      ctx.fillStyle = line;
      ctx.fillRect(padX, sigTop - Math.round(24 * s), innerW, Math.max(1.5, Math.round(2 * s)));

      const sig1X = isRtl ? w - padX : padX;
      const sig2X = isRtl ? padX + sigW : padX + sigW + sigGap;
      const sig1LineStart = isRtl ? w - padX - sigW : padX;
      const sig2LineStart = isRtl ? padX : padX + sigW + sigGap;

      ctx.textAlign = startAlign;
      ctx.fillStyle = muted;
      ctx.font = fontSans(600, 23 * s);
      ctx.fillText(labels.signatureClient, sig1X, sigTop);
      ctx.fillText(labels.signatureTech, sig2X, sigTop);

      ctx.save();
      ctx.setLineDash([Math.round(8 * s), Math.round(6 * s)]);
      ctx.strokeStyle = line;
      ctx.lineWidth = Math.max(1.5, Math.round(2 * s));
      ctx.beginPath();
      ctx.moveTo(sig1LineStart, sigBottom);
      ctx.lineTo(sig1LineStart + sigW, sigBottom);
      ctx.moveTo(sig2LineStart, sigBottom);
      ctx.lineTo(sig2LineStart + sigW, sigBottom);
      ctx.stroke();
      ctx.restore();
    }

    // Footer bar
    const fy = h - footerH;
    ctx.fillStyle = subtleBg;
    ctx.fillRect(0, fy, w, footerH);
    ctx.fillStyle = line;
    ctx.fillRect(0, fy, w, Math.max(1.5, Math.round(2 * s)));

    ctx.textBaseline = 'middle';
    const metaRight = [business.taxId, business.website].filter(Boolean).join(' · ');
    const footerMaxLeft = metaRight ? Math.round(innerW * 0.65) : innerW;
    ctx.textAlign = startAlign;
    ctx.fillStyle = muted;
    ctx.font = fontSans(500, 20 * s);
    ctx.fillText(truncateText(ctx, footerText, footerMaxLeft), startX, fy + footerH / 2);

    if (metaRight) {
      ctx.textAlign = endAlign;
      ctx.fillStyle = muted;
      ctx.font = fontMono(500, 19 * s);
      ctx.fillText(truncateText(ctx, metaRight, Math.round(innerW * 0.33)), endX, fy + footerH / 2);
    }
  } else {
    // -------------------------------------------------------------------
    // COMPACT LANDSCAPE THERMAL LABEL / RECEIPT (60×40, 70×40, 80×50, 100×70)
    // -------------------------------------------------------------------
    const s = h / 480; // 1.0 at 40mm height
    const padX = Math.round(w * 0.036);
    const headerH = Math.round(h * 0.21);

    ctx.strokeStyle = isThermal ? '#000000' : '#CBD5E1';
    ctx.lineWidth = Math.max(2, Math.round(3 * s));
    ctx.strokeRect(1, 1, w - 2, h - 2);

    if (isIndustrial || isThermal) {
      ctx.fillStyle = isThermal ? '#000000' : '#0F172A';
      ctx.fillRect(0, 0, w, headerH);
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, headerH);
      ctx.fillStyle = accent;
      ctx.fillRect(0, headerH - Math.round(4 * s), w, Math.round(4 * s));
    }

    const innerW = w - padX * 2;
    const rightColW = Math.round(innerW * 0.38);
    const leftColW = innerW - rightColW - Math.round(16 * s);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = isIndustrial || isThermal ? '#FFFFFF' : ink;
    ctx.font = fontSans(700, Math.min(34 * s, headerH * 0.34));
    ctx.fillText(truncateText(ctx, companyName, leftColW), padX, headerH * 0.38);

    if (business.phone) {
      const iconSz = Math.min(Math.round(18 * s), Math.round(headerH * 0.2));
      const iconGap = Math.round(6 * s);
      ctx.fillStyle = isIndustrial || isThermal ? '#E2E8F0' : muted;
      ctx.font = fontMono(600, Math.min(22 * s, headerH * 0.22));
      drawPhoneGlyph(
        ctx,
        padX,
        headerH * 0.72 - iconSz / 2,
        iconSz,
        isIndustrial || isThermal ? '#E2E8F0' : muted,
      );
      ctx.fillText(truncateText(ctx, business.phone, leftColW - iconSz - iconGap), padX + iconSz + iconGap, headerH * 0.72);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = isIndustrial || isThermal ? '#FFFFFF' : accent;
    ctx.font = fontSans(800, Math.min(24 * s, headerH * 0.24));
    ctx.fillText(truncateText(ctx, labels.compactTitle, rightColW), w - padX, headerH * 0.35);

    ctx.fillStyle = isIndustrial || isThermal ? '#E2E8F0' : ink;
    ctx.font = fontMono(700, Math.min(25 * s, headerH * 0.25));
    ctx.fillText(truncateText(ctx, ticket.ticketNumber || 'FC-0000', rightColW), w - padX, headerH * 0.7);

    // Status & date strip
    const stripY = headerH;
    const stripH = Math.round(h * 0.085);
    ctx.fillStyle = subtleBg;
    ctx.fillRect(0, stripY, w, stripH);
    ctx.fillStyle = line;
    ctx.fillRect(0, stripY + stripH - 2, w, 2);

    ctx.textAlign = 'left';
    ctx.fillStyle = isThermal ? '#000000' : accent;
    ctx.font = fontSans(700, Math.round(stripH * 0.48));
    ctx.fillText(truncateText(ctx, statusText, innerW * 0.52), padX, stripY + stripH / 2);

    ctx.textAlign = 'right';
    ctx.fillStyle = ink;
    ctx.font = fontMono(600, Math.round(stripH * 0.44));
    ctx.fillText(ticket.receivedDate, w - padX, stripY + stripH / 2);

    // Body
    const bodyTop = stripY + stripH + Math.round(14 * s);
    const bodyH = h - bodyTop - Math.round(14 * s);
    const qrSize = Math.min(Math.round(bodyH * 0.84), Math.round(w * 0.27));
    const qrX = w - padX - qrSize;
    const qrY = bodyTop + Math.round((bodyH - qrSize) / 2);

    if (qrImg) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(qrX - 3, qrY - 3, qrSize + 6, qrSize + 6);
      ctx.strokeStyle = line;
      ctx.lineWidth = 2;
      ctx.strokeRect(qrX - 3, qrY - 3, qrSize + 6, qrSize + 6);
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
    }

    const maxTextW = qrX - padX - Math.round(18 * s);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let y = bodyTop + Math.round(4 * s);

    ctx.fillStyle = ink;
    ctx.font = fontSans(700, Math.round(29 * s));
    ctx.fillText(truncateText(ctx, ticket.clientName || '—', maxTextW), padX, y);
    y += Math.round(38 * s);

    if (ticket.clientPhone) {
      ctx.fillStyle = muted;
      ctx.font = fontMono(600, Math.round(22 * s));
      ctx.fillText(truncateText(ctx, ticket.clientPhone, maxTextW), padX, y);
      y += Math.round(30 * s);
    }

    ctx.fillStyle = line;
    ctx.fillRect(padX, y, maxTextW, 1.5);
    y += Math.round(12 * s);

    const dev = [ticket.deviceType, ticket.deviceBrand, ticket.capacity, ticket.refrigerantGas]
      .filter(Boolean)
      .join(' · ');
    ctx.fillStyle = ink;
    ctx.font = fontSans(600, Math.round(24 * s));
    ctx.fillText(truncateText(ctx, dev || '—', maxTextW), padX, y);
    y += Math.round(32 * s);

    if (ticket.serialNumber) {
      ctx.fillStyle = ink;
      ctx.font = fontMono(700, Math.round(20 * s));
      ctx.fillText(truncateText(ctx, `S/N: ${ticket.serialNumber}`, maxTextW), padX, y);
      y += Math.round(28 * s);
    }

    const work = ticket.reportedIssue || ticket.constat || ticket.servicePerformed || '';
    if (work) {
      ctx.fillStyle = muted;
      ctx.font = fontSans(500, Math.round(20 * s));
      const workLines = wrapText(ctx, work, maxTextW, sizeKey === '100x70' ? 2 : 1);
      for (const ln of workLines) {
        ctx.fillText(ln, padX, y);
        y += Math.round(26 * s);
      }
    }

    const financeY = h - Math.round(ticket.warrantyDays > 0 && sizeKey === '100x70' ? 88 * s : 52 * s);
    ctx.fillStyle = line;
    ctx.fillRect(padX, financeY - Math.round(8 * s), maxTextW, 1.5);

    ctx.fillStyle = ink;
    ctx.font = fontMono(700, Math.round(20 * s));
    const finLine = `${labels.total}: ${formatMoney(ticket.estimatedCost, ticket.currency)} · ${labels.balance}: ${formatMoney(balance, ticket.currency)}`;
    ctx.fillText(truncateText(ctx, finLine, maxTextW), padX, financeY);

    if (ticket.warrantyDays > 0 && sizeKey === '100x70') {
      const customTerms = (ticket.warrantyTerms ?? '').trim();
      ctx.fillStyle = muted;
      ctx.font = fontSans(500, Math.round(17 * s));
      ctx.fillText(
        truncateText(
          ctx,
          customTerms
            ? `${labels.warranty}: ${ticket.warrantyDays}${labels.days} · ${customTerms}`
            : `${labels.warranty}: ${ticket.warrantyDays}${labels.days}`,
          maxTextW,
        ),
        padX,
        financeY + Math.round(28 * s),
      );
    }
  }

  const safeRef = (ticket.ticketNumber || 'fiche').replace(/[^a-zA-Z0-9_-]/g, '_');
  triggerDownload(canvas.toDataURL('image/png'), `bon-recu-${safeRef}-${sizeKey}.png`);
}
