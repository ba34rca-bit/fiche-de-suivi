import type {
  AccentColorHex,
  BrandMarkKey,
  BusinessProfileData,
  CurrencyCode,
  EquipmentCategory,
  ExpenseCategory,
  ExpenseEntryData,
  InterventionEntryData,
  InterventionType,
  NumberingMode,
  ServiceTicketData,
  StickerLang,
  StickerSize,
  StickerTheme,
  TicketPriority,
  TicketStatus,
} from '../types';

export const FIELD_LIMITS = {
  ownerIdMax: 128,
  ticketNumberMin: 3,
  ticketNumberMax: 32,
  companyNameMax: 80,
  activitySubtitleMax: 120,
  phoneMax: 30,
  emailMax: 120,
  websiteMax: 120,
  addressMax: 180,
  taxIdMax: 60,
  warrantyNoteMax: 240,
  logoUrlMax: 300,
  ticketPrefixMin: 2,
  ticketPrefixMax: 8,
  clientNameMax: 80,
  clientPhoneMax: 30,
  clientEmailMax: 120,
  clientAddressMax: 160,
  deviceTypeMax: 60,
  deviceBrandMax: 50,
  deviceModelMax: 60,
  capacityMax: 40,
  refrigerantGasMax: 24,
  serialNumberMax: 64,
  conditionNotesMax: 160,
  accessoriesMaxCount: 10,
  accessoryItemMax: 40,
  reportedIssueMax: 300,
  servicePerformedMax: 300,
  technicianNameMax: 60,
  dateMax: 20,
  notesMax: 240,
  expenseLabelMax: 100,
  expenseNoteMax: 200,
  warrantyDaysMax: 3650,
  costMax: 10000000,
} as const;

export const REGEX_PATTERNS = {
  id: /^[a-zA-Z0-9_-]+$/,
  ticketNumber: /^[A-Z0-9-]+$/,
  prefix: /^[A-Z0-9]+$/,
  date: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  httpsUrl: /^https:\/\/.+$/,
} as const;

export const ALLOWED_CURRENCIES: CurrencyCode[] = [
  'MAD',
  'DZD',
  'TND',
  'EUR',
  'USD',
  'SAR',
  'AED',
];
export const ALLOWED_STICKER_SIZES: StickerSize[] = [
  '60x40',
  '70x40',
  '80x50',
  '100x70',
  '100x150',
  'a5',
];
export const ALLOWED_STICKER_LANGS: StickerLang[] = ['fr', 'bilingual', 'ar'];
export const ALLOWED_STICKER_THEMES: StickerTheme[] = ['thermal', 'classic', 'industrial'];
export const ALLOWED_STATUSES: TicketStatus[] = [
  'received',
  'diagnosing',
  'waiting_parts',
  'in_progress',
  'ready',
  'delivered',
];
export const ALLOWED_PRIORITIES: TicketPriority[] = ['normal', 'urgent'];
export const ALLOWED_CATEGORIES: EquipmentCategory[] = [
  'clim',
  'frigo',
  'chambre_froide',
  'vitrine',
  'pac',
  'autre',
];
export const ALLOWED_NUMBERING_MODES: NumberingMode[] = ['sequential', 'category', 'manual'];
export const ALLOWED_INTERVENTION_TYPES: InterventionType[] = [
  'installation',
  'maintenance',
  'depannage',
  'recharge_gaz',
  'garantie',
  'controle',
];
export const ALLOWED_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'gaz',
  'pieces',
  'transport',
  'outillage',
  'charges',
  'autre',
];
export const ALLOWED_BRAND_MARKS: BrandMarkKey[] = [
  'snowflake',
  'wind',
  'thermometer',
  'wrench',
  'cpu',
  'shield',
  'zap',
  'smartphone',
  'settings',
];
export const ALLOWED_ACCENT_COLORS: AccentColorHex[] = [
  '#1D4ED8',
  '#0F766E',
  '#111827',
  '#B45309',
  '#BE123C',
];

export const CATEGORY_CODE_PREFIX: Record<EquipmentCategory, string> = {
  clim: 'CLIM',
  frigo: 'FRIGO',
  chambre_froide: 'CF',
  vitrine: 'VIT',
  pac: 'PAC',
  autre: 'FC',
};

function clampStr(value: string, maxLen: number): string {
  return (value ?? '').trim().slice(0, maxLen);
}

function clampNum(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function sanitizeBusinessProfilePayload(
  input: BusinessProfileData,
): BusinessProfileData {
  const cleanLogo = clampStr(input.logoUrl, FIELD_LIMITS.logoUrlMax);
  const validLogo = cleanLogo === '' || REGEX_PATTERNS.httpsUrl.test(cleanLogo) ? cleanLogo : '';
  const rawPrefix = (input.ticketPrefix ?? 'FC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, FIELD_LIMITS.ticketPrefixMax);
  const cleanPrefix = rawPrefix.length >= FIELD_LIMITS.ticketPrefixMin ? rawPrefix : 'FC';

  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    companyName: clampStr(input.companyName, FIELD_LIMITS.companyNameMax),
    activitySubtitle: clampStr(input.activitySubtitle, FIELD_LIMITS.activitySubtitleMax),
    phone: clampStr(input.phone, FIELD_LIMITS.phoneMax),
    secondaryPhone: clampStr(input.secondaryPhone, FIELD_LIMITS.phoneMax),
    email: clampStr(input.email, FIELD_LIMITS.emailMax),
    website: clampStr(input.website, FIELD_LIMITS.websiteMax),
    address: clampStr(input.address, FIELD_LIMITS.addressMax),
    taxId: clampStr(input.taxId, FIELD_LIMITS.taxIdMax),
    warrantyNote: clampStr(input.warrantyNote, FIELD_LIMITS.warrantyNoteMax),
    defaultCurrency: ALLOWED_CURRENCIES.includes(input.defaultCurrency)
      ? input.defaultCurrency
      : 'MAD',
    defaultStickerSize: ALLOWED_STICKER_SIZES.includes(input.defaultStickerSize)
      ? input.defaultStickerSize
      : '70x40',
    defaultStickerLang: ALLOWED_STICKER_LANGS.includes(input.defaultStickerLang)
      ? input.defaultStickerLang
      : 'fr',
    brandMark: ALLOWED_BRAND_MARKS.includes(input.brandMark) ? input.brandMark : 'snowflake',
    accentColor: ALLOWED_ACCENT_COLORS.includes(input.accentColor)
      ? input.accentColor
      : '#1D4ED8',
    logoUrl: validLogo,
    numberingMode: ALLOWED_NUMBERING_MODES.includes(input.numberingMode)
      ? input.numberingMode
      : 'sequential',
    ticketPrefix: cleanPrefix,
  };
}

export function sanitizeTicketPayload(input: ServiceTicketData): ServiceTicketData {
  const today = new Date().toISOString().slice(0, 10);
  const cleanReceived = REGEX_PATTERNS.date.test(input.receivedDate) ? input.receivedDate : today;
  const cleanDue =
    input.dueDate === '' || REGEX_PATTERNS.date.test(input.dueDate) ? input.dueDate : '';
  const cleanNextMaint =
    input.nextMaintenanceDate === '' || REGEX_PATTERNS.date.test(input.nextMaintenanceDate)
      ? input.nextMaintenanceDate
      : '';
  const rawNumber = (input.ticketNumber ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, FIELD_LIMITS.ticketNumberMax);
  const cleanTicketNumber =
    rawNumber.length >= FIELD_LIMITS.ticketNumberMin ? rawNumber : generateFallbackTicketNumber();

  const rawParent = (input.parentTicketNumber ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, FIELD_LIMITS.ticketNumberMax);

  const cleanAccessories = Array.from(
    new Set(
      (input.accessories ?? [])
        .map((item) => clampStr(item, FIELD_LIMITS.accessoryItemMax))
        .filter(Boolean),
    ),
  ).slice(0, FIELD_LIMITS.accessoriesMaxCount);

  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    ticketNumber: cleanTicketNumber,
    status: ALLOWED_STATUSES.includes(input.status) ? input.status : 'received',
    priority: ALLOWED_PRIORITIES.includes(input.priority) ? input.priority : 'normal',
    clientName: clampStr(input.clientName, FIELD_LIMITS.clientNameMax),
    clientPhone: clampStr(input.clientPhone, FIELD_LIMITS.clientPhoneMax),
    clientEmail: clampStr(input.clientEmail, FIELD_LIMITS.clientEmailMax),
    clientAddress: clampStr(input.clientAddress, FIELD_LIMITS.clientAddressMax),
    equipmentCategory: ALLOWED_CATEGORIES.includes(input.equipmentCategory)
      ? input.equipmentCategory
      : 'clim',
    deviceType: clampStr(input.deviceType, FIELD_LIMITS.deviceTypeMax),
    deviceBrand: clampStr(input.deviceBrand, FIELD_LIMITS.deviceBrandMax),
    deviceModel: clampStr(input.deviceModel, FIELD_LIMITS.deviceModelMax),
    capacity: clampStr(input.capacity, FIELD_LIMITS.capacityMax),
    refrigerantGas: clampStr(input.refrigerantGas, FIELD_LIMITS.refrigerantGasMax),
    serialNumber: clampStr(input.serialNumber, FIELD_LIMITS.serialNumberMax),
    conditionNotes: clampStr(input.conditionNotes, FIELD_LIMITS.conditionNotesMax),
    accessories: cleanAccessories,
    reportedIssue: clampStr(input.reportedIssue, FIELD_LIMITS.reportedIssueMax),
    servicePerformed: clampStr(input.servicePerformed, FIELD_LIMITS.servicePerformedMax),
    technicianName: clampStr(input.technicianName, FIELD_LIMITS.technicianNameMax),
    receivedDate: cleanReceived,
    dueDate: cleanDue,
    nextMaintenanceDate: cleanNextMaint,
    warrantyDays: Math.round(clampNum(Number(input.warrantyDays), 0, FIELD_LIMITS.warrantyDaysMax)),
    estimatedCost: Number(clampNum(Number(input.estimatedCost), 0, FIELD_LIMITS.costMax).toFixed(2)),
    depositPaid: Number(clampNum(Number(input.depositPaid), 0, FIELD_LIMITS.costMax).toFixed(2)),
    currency: ALLOWED_CURRENCIES.includes(input.currency) ? input.currency : 'MAD',
    notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
    stickerSize: ALLOWED_STICKER_SIZES.includes(input.stickerSize) ? input.stickerSize : '70x40',
    stickerTheme: ALLOWED_STICKER_THEMES.includes(input.stickerTheme)
      ? input.stickerTheme
      : 'thermal',
    stickerLang: ALLOWED_STICKER_LANGS.includes(input.stickerLang)
      ? input.stickerLang
      : 'fr',
    parentTicketNumber: rawParent,
  };
}

export function sanitizeInterventionPayload(input: InterventionEntryData): InterventionEntryData {
  const today = new Date().toISOString().slice(0, 10);
  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    ticketId: clampStr(input.ticketId, FIELD_LIMITS.ownerIdMax),
    date: REGEX_PATTERNS.date.test(input.date) ? input.date : today,
    type: ALLOWED_INTERVENTION_TYPES.includes(input.type) ? input.type : 'maintenance',
    summary: clampStr(input.summary, FIELD_LIMITS.reportedIssueMax),
    technician: clampStr(input.technician, FIELD_LIMITS.technicianNameMax),
    cost: Number(clampNum(Number(input.cost), 0, FIELD_LIMITS.costMax).toFixed(2)),
  };
}

export function sanitizeExpensePayload(input: ExpenseEntryData): ExpenseEntryData {
  const today = new Date().toISOString().slice(0, 10);
  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    date: REGEX_PATTERNS.date.test(input.date) ? input.date : today,
    category: ALLOWED_EXPENSE_CATEGORIES.includes(input.category) ? input.category : 'autre',
    label: clampStr(input.label, FIELD_LIMITS.expenseLabelMax),
    amount: Number(clampNum(Number(input.amount), 0, FIELD_LIMITS.costMax).toFixed(2)),
    currency: ALLOWED_CURRENCIES.includes(input.currency) ? input.currency : 'MAD',
    note: clampStr(input.note, FIELD_LIMITS.expenseNoteMax),
  };
}

export function printWithDocumentTitle(pdfTitle: string): void {
  const prevTitle = document.title;
  const cleanTitle = pdfTitle.replace(/[\\/:*?"<>|]+/g, '-').trim();
  if (cleanTitle) {
    document.title = cleanTitle;
  }
  const restore = () => {
    document.title = prevTitle;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  window.print();
  setTimeout(restore, 1500);
}

export function generateFallbackTicketNumber(prefix = 'FC'): string {
  const year = new Date().getFullYear();
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefix}-${year}-${rand}`;
}

export function formatSequentialNumber(prefix: string, seq: number): string {
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}

export function extractFicheRefFromQr(rawText: string): string {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsedUrl = new URL(trimmed);
    const param = parsedUrl.searchParams.get('fiche');
    if (param) return param.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32);
  } catch {
    // Not a URL, check line-based or raw reference
  }
  const refLine = trimmed.match(/REF[:\s]+([A-Z0-9-]+)/i);
  if (refLine?.[1]) return refLine[1].toUpperCase().slice(0, 32);
  const direct = trimmed.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32);
  return direct.length >= 3 ? direct : '';
}

export function buildFicheDeepLink(ticketNumber: string): string {
  const base =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://etiquette-pro.app/';
  return `${base}?fiche=${encodeURIComponent(ticketNumber)}`;
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${safe.toLocaleString('en-US', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

export function buildWhatsAppUrl(
  phone: string,
  message: string,
): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const normalized = digits.startsWith('00') ? digits.slice(2) : digits;
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
