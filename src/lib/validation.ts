import type {
  AccentColorHex,
  AppointmentData,
  AppointmentStatus,
  BrandMarkKey,
  BusinessProfileData,
  ContractFrequency,
  ContractStatus,
  CurrencyCode,
  EquipmentCategory,
  ExpenseCategory,
  ExpenseEntryData,
  InterventionEntryData,
  InterventionType,
  InventoryCategory,
  InventoryItemData,
  InventoryUnit,
  MaintenanceContractData,
  NumberingMode,
  PublicTicketSnapshotData,
  QuoteData,
  QuoteItem,
  QuoteStatus,
  ServiceTicketData,
  StickerLang,
  StickerSize,
  StickerTheme,
  SupplierData,
  SupplierPaymentStatus,
  SupplierPurchaseData,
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
  mapUrlMax: 400,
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
  constatMax: 300,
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
  'unrepairable',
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
export const ALLOWED_QUOTE_STATUSES: QuoteStatus[] = [
  'draft',
  'sent',
  'accepted',
  'rejected',
  'converted',
];
export const ALLOWED_INVENTORY_CATEGORIES: InventoryCategory[] = [
  'gaz',
  'pieces',
  'consommable',
  'outillage',
  'autre',
];
export const ALLOWED_INVENTORY_UNITS: InventoryUnit[] = ['pcs', 'kg', 'bouteille', 'm', 'lot'];
export const ALLOWED_CONTRACT_STATUSES: ContractStatus[] = ['active', 'paused', 'expired'];
export const ALLOWED_CONTRACT_FREQUENCIES: ContractFrequency[] = [
  'monthly',
  'quarterly',
  'semiannual',
  'annual',
];
export const ALLOWED_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  'scheduled',
  'confirmed',
  'done',
  'cancelled',
];
export const ALLOWED_SUPPLIER_PAYMENT_STATUSES: SupplierPaymentStatus[] = [
  'unpaid',
  'partial',
  'paid',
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
  const cleanLogo = clampStr((input.logoUrl ?? '').replace(/[\r\n]+/g, ''), FIELD_LIMITS.logoUrlMax);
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
    mapUrl: resolveMapUrlInput(input.mapUrl ?? '', FIELD_LIMITS.mapUrlMax),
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
    technicians: Array.from(
      new Set(
        (input.technicians ?? [])
          .map((item) => clampStr(String(item), FIELD_LIMITS.technicianNameMax))
          .filter(Boolean),
      ),
    ).slice(0, 20),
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

  const rawEstimated = Number(clampNum(Number(input.estimatedCost), 0, FIELD_LIMITS.costMax).toFixed(2));
  const rawNotesStr = String(input.notes ?? '');
  const tagSplit = extractPriceSplitTagFromNotes(rawNotesStr);
  const cleanNotes = clampStr(stripPriceSplitTagFromNotes(rawNotesStr), FIELD_LIMITS.notesMax);
  const hasExplicitService =
    input.serviceCost !== undefined &&
    input.serviceCost !== null &&
    Number.isFinite(Number(input.serviceCost));
  const hasExplicitParts =
    input.partsCost !== undefined &&
    input.partsCost !== null &&
    Number.isFinite(Number(input.partsCost));
  const cleanPartsCost = hasExplicitParts
    ? Number(clampNum(Number(input.partsCost), 0, FIELD_LIMITS.costMax).toFixed(2))
    : tagSplit
      ? Number(clampNum(tagSplit.partsCost, 0, FIELD_LIMITS.costMax).toFixed(2))
      : 0;
  const cleanServiceCost = hasExplicitService
    ? Number(clampNum(Number(input.serviceCost), 0, FIELD_LIMITS.costMax).toFixed(2))
    : tagSplit
      ? Number(clampNum(tagSplit.serviceCost, 0, FIELD_LIMITS.costMax).toFixed(2))
      : Number(Math.max(0, rawEstimated - cleanPartsCost).toFixed(2));
  const cleanEstimatedCost =
    hasExplicitService || hasExplicitParts || tagSplit
      ? Number(clampNum(cleanServiceCost + cleanPartsCost, 0, FIELD_LIMITS.costMax).toFixed(2))
      : rawEstimated;

  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    ticketNumber: cleanTicketNumber,
    status: ALLOWED_STATUSES.includes(input.status) ? input.status : 'received',
    priority: ALLOWED_PRIORITIES.includes(input.priority) ? input.priority : 'normal',
    clientName: clampStr(input.clientName, FIELD_LIMITS.clientNameMax),
    clientPhone: clampStr(input.clientPhone, FIELD_LIMITS.clientPhoneMax),
    clientEmail: clampStr(input.clientEmail, FIELD_LIMITS.clientEmailMax),
    clientAddress: clampStr(input.clientAddress, FIELD_LIMITS.clientAddressMax),
    clientMapUrl: resolveMapUrlInput(input.clientMapUrl ?? '', FIELD_LIMITS.mapUrlMax),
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
    constat: clampStr(input.constat ?? '', FIELD_LIMITS.constatMax),
    servicePerformed: clampStr(input.servicePerformed, FIELD_LIMITS.servicePerformedMax),
    technicianName: clampStr(input.technicianName, FIELD_LIMITS.technicianNameMax),
    receivedDate: cleanReceived,
    dueDate: cleanDue,
    nextMaintenanceDate: cleanNextMaint,
    warrantyDays: Math.round(clampNum(Number(input.warrantyDays), 0, FIELD_LIMITS.warrantyDaysMax)),
    warrantyTerms: clampStr(input.warrantyTerms ?? '', FIELD_LIMITS.warrantyNoteMax),
    serviceCost: cleanServiceCost,
    partsCost: cleanPartsCost,
    estimatedCost: cleanEstimatedCost,
    depositPaid: Number(clampNum(Number(input.depositPaid), 0, FIELD_LIMITS.costMax).toFixed(2)),
    currency: ALLOWED_CURRENCIES.includes(input.currency) ? input.currency : 'MAD',
    notes: cleanNotes,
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

function sanitizeHttpsUrl(raw: string, maxLen = 400): string {
  const clean = clampStr(raw, maxLen);
  return clean === '' || REGEX_PATTERNS.httpsUrl.test(clean) ? clean : '';
}

export function normalizeMapUrlInput(raw: string, maxLen = 400): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';

  // 1. Extract an embedded http/https URL (e.g., pasted from Google Maps share text)
  const embeddedUrl = trimmed.match(/https?:\/\/[^\s]+/i)?.[0];
  if (embeddedUrl) {
    const upgraded = embeddedUrl.replace(/^http:\/\//i, 'https://').replace(/[),.;]+$/, '');
    const clean = clampStr(upgraded, maxLen);
    return REGEX_PATTERNS.httpsUrl.test(clean) ? clean : '';
  }

  // 2. Bare Google Maps / short link without https://
  if (/^(?:maps\.app\.goo\.gl|goo\.gl\/maps|maps\.google\.|www\.google\.[a-z.]+\/maps|google\.[a-z.]+\/maps)\S*$/i.test(trimmed)) {
    const clean = clampStr(`https://${trimmed}`, maxLen);
    return REGEX_PATTERNS.httpsUrl.test(clean) ? clean : '';
  }

  // 3. geo:lat,lng or plain lat,lng GPS coordinates
  const geoMatch = trimmed.match(/^geo:\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/i);
  const coordMatch =
    geoMatch ||
    trimmed.match(/^(-?\d{1,3}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)$/);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return clampStr(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`, maxLen);
    }
  }

  return '';
}

export function resolveMapUrlInput(raw: string, maxLen = 400): string {
  const direct = normalizeMapUrlInput(raw, maxLen);
  if (direct) return direct;
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  const searchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`;
  return searchUrl.length <= maxLen ? searchUrl : '';
}

function sanitizeCode(raw: string, fallbackPrefix: string): string {
  const clean = (raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);
  return clean.length >= 3 ? clean : generateFallbackTicketNumber(fallbackPrefix);
}

export function sanitizeQuotePayload(input: QuoteData): QuoteData {
  const today = new Date().toISOString().slice(0, 10);
  const items: QuoteItem[] = (input.items ?? [])
    .slice(0, 20)
    .map((item) => ({
      label: clampStr(item.label, 120),
      qty: Number(clampNum(Number(item.qty), 0, 10000).toFixed(2)),
      unitPrice: Number(clampNum(Number(item.unitPrice), 0, FIELD_LIMITS.costMax).toFixed(2)),
    }))
    .filter((item) => item.label.length > 0);
  const rawSubtotal = items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0);
  const subtotal = Number(clampNum(rawSubtotal, 0, 100000000).toFixed(2));
  const discount = Number(clampNum(Number(input.discount), 0, FIELD_LIMITS.costMax).toFixed(2));
  const taxRate = Number(clampNum(Number(input.taxRate), 0, 100).toFixed(2));
  const taxable = Math.max(0, subtotal - discount);
  const total = Number(clampNum(taxable + taxable * (taxRate / 100), 0, 100000000).toFixed(2));

  const rawConverted = (input.convertedTicketNumber ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);

  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    quoteNumber: sanitizeCode(input.quoteNumber, 'DEV'),
    status: ALLOWED_QUOTE_STATUSES.includes(input.status) ? input.status : 'draft',
    issueDate: REGEX_PATTERNS.date.test(input.issueDate) ? input.issueDate : today,
    validUntil:
      input.validUntil === '' || REGEX_PATTERNS.date.test(input.validUntil)
        ? input.validUntil
        : '',
    clientName: clampStr(input.clientName, FIELD_LIMITS.clientNameMax),
    clientPhone: clampStr(input.clientPhone, FIELD_LIMITS.clientPhoneMax),
    clientAddress: clampStr(input.clientAddress, FIELD_LIMITS.clientAddressMax),
    equipmentCategory: ALLOWED_CATEGORIES.includes(input.equipmentCategory)
      ? input.equipmentCategory
      : 'clim',
    deviceSummary: clampStr(input.deviceSummary, 120),
    items,
    discount,
    taxRate,
    subtotal,
    total,
    currency: ALLOWED_CURRENCIES.includes(input.currency) ? input.currency : 'MAD',
    notes: clampStr(input.notes, 400),
    convertedTicketNumber: rawConverted,
  };
}

export function sanitizeInventoryItemPayload(input: InventoryItemData): InventoryItemData {
  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    sku: clampStr(input.sku, 40).toUpperCase(),
    name: clampStr(input.name, 100),
    category: ALLOWED_INVENTORY_CATEGORIES.includes(input.category) ? input.category : 'pieces',
    unit: ALLOWED_INVENTORY_UNITS.includes(input.unit) ? input.unit : 'pcs',
    quantity: Number(clampNum(Number(input.quantity), 0, 1000000).toFixed(2)),
    minThreshold: Number(clampNum(Number(input.minThreshold), 0, 1000000).toFixed(2)),
    unitCost: Number(clampNum(Number(input.unitCost), 0, FIELD_LIMITS.costMax).toFixed(2)),
    salePrice: Number(clampNum(Number(input.salePrice), 0, FIELD_LIMITS.costMax).toFixed(2)),
    currency: ALLOWED_CURRENCIES.includes(input.currency) ? input.currency : 'MAD',
    supplier: clampStr(input.supplier, 80),
    note: clampStr(input.note, 200),
  };
}

export function sanitizeContractPayload(
  input: MaintenanceContractData,
): MaintenanceContractData {
  const today = new Date().toISOString().slice(0, 10);
  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    contractNumber: sanitizeCode(input.contractNumber, 'CTR'),
    status: ALLOWED_CONTRACT_STATUSES.includes(input.status) ? input.status : 'active',
    clientName: clampStr(input.clientName, FIELD_LIMITS.clientNameMax),
    clientPhone: clampStr(input.clientPhone, FIELD_LIMITS.clientPhoneMax),
    clientAddress: clampStr(input.clientAddress, FIELD_LIMITS.clientAddressMax),
    mapUrl: resolveMapUrlInput(input.mapUrl, FIELD_LIMITS.mapUrlMax),
    siteName: clampStr(input.siteName, 100),
    equipmentSummary: clampStr(input.equipmentSummary, 240),
    frequency: ALLOWED_CONTRACT_FREQUENCIES.includes(input.frequency)
      ? input.frequency
      : 'quarterly',
    startDate: REGEX_PATTERNS.date.test(input.startDate) ? input.startDate : today,
    endDate: REGEX_PATTERNS.date.test(input.endDate) ? input.endDate : today,
    nextVisitDate:
      input.nextVisitDate === '' || REGEX_PATTERNS.date.test(input.nextVisitDate)
        ? input.nextVisitDate
        : '',
    annualPrice: Number(clampNum(Number(input.annualPrice), 0, 100000000).toFixed(2)),
    currency: ALLOWED_CURRENCIES.includes(input.currency) ? input.currency : 'MAD',
    visitsDone: Math.round(clampNum(Number(input.visitsDone), 0, 10000)),
    notes: clampStr(input.notes, 300),
  };
}

export function sanitizeAppointmentPayload(input: AppointmentData): AppointmentData {
  const today = new Date().toISOString().slice(0, 10);
  const rawTime = clampStr(input.time, 10);
  const cleanTime = rawTime === '' || /^[0-9]{2}:[0-9]{2}$/.test(rawTime) ? rawTime : '';
  const rawRef = (input.ticketNumber ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 32);
  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    date: REGEX_PATTERNS.date.test(input.date) ? input.date : today,
    time: cleanTime,
    status: ALLOWED_APPOINTMENT_STATUSES.includes(input.status) ? input.status : 'scheduled',
    clientName: clampStr(input.clientName, FIELD_LIMITS.clientNameMax),
    clientPhone: clampStr(input.clientPhone, FIELD_LIMITS.clientPhoneMax),
    address: clampStr(input.address, 180),
    mapUrl: resolveMapUrlInput(input.mapUrl, FIELD_LIMITS.mapUrlMax),
    purpose: clampStr(input.purpose, 180),
    technician: clampStr(input.technician, FIELD_LIMITS.technicianNameMax),
    ticketNumber: rawRef,
    notes: clampStr(input.notes, 240),
  };
}

export function sanitizeSupplierPayload(input: SupplierData): SupplierData {
  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    name: clampStr(input.name, 80),
    phone: clampStr(input.phone, FIELD_LIMITS.phoneMax),
    address: clampStr(input.address, FIELD_LIMITS.addressMax),
    mapUrl: resolveMapUrlInput(input.mapUrl ?? '', FIELD_LIMITS.mapUrlMax),
    specialty: clampStr(input.specialty, 80),
    notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
  };
}

export function deriveSupplierPaymentStatus(
  paidAmount: number,
  totalAmount: number,
): SupplierPaymentStatus {
  if (totalAmount <= 0) return paidAmount > 0 ? 'paid' : 'unpaid';
  if (paidAmount >= totalAmount) return 'paid';
  if (paidAmount > 0) return 'partial';
  return 'unpaid';
}

export function sanitizeSupplierPurchasePayload(
  input: SupplierPurchaseData,
): SupplierPurchaseData {
  const today = new Date().toISOString().slice(0, 10);
  const quantity = Number(clampNum(Number(input.quantity), 0, 1000000).toFixed(2));
  let unitPrice = Number(clampNum(Number(input.unitPrice), 0, FIELD_LIMITS.costMax).toFixed(2));
  const rawTotal =
    Number.isFinite(Number(input.totalAmount)) && Number(input.totalAmount) >= 0
      ? Number(input.totalAmount)
      : quantity * unitPrice;
  let totalAmount = Number(clampNum(rawTotal, 0, 100000000).toFixed(2));
  if (unitPrice <= 0 && totalAmount > 0 && quantity > 0) {
    unitPrice = Number(clampNum(totalAmount / quantity, 0, FIELD_LIMITS.costMax).toFixed(2));
  } else if (totalAmount <= 0 && unitPrice > 0 && quantity > 0) {
    totalAmount = Number(clampNum(quantity * unitPrice, 0, 100000000).toFixed(2));
  }
  const paidAmount = Number(clampNum(Number(input.paidAmount), 0, totalAmount).toFixed(2));
  const paymentStatus = deriveSupplierPaymentStatus(paidAmount, totalAmount);

  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    supplierId: clampStr(input.supplierId, FIELD_LIMITS.ownerIdMax),
    supplierName: clampStr(input.supplierName, 80),
    date: REGEX_PATTERNS.date.test(input.date) ? input.date : today,
    partName: clampStr(input.partName, 120),
    quantity,
    unit: ALLOWED_INVENTORY_UNITS.includes(input.unit) ? input.unit : 'pcs',
    unitPrice,
    totalAmount,
    paidAmount,
    paymentStatus,
    currency: ALLOWED_CURRENCIES.includes(input.currency) ? input.currency : 'MAD',
    invoiceRef: clampStr(input.invoiceRef, 40),
    dueDate:
      input.dueDate === '' || REGEX_PATTERNS.date.test(input.dueDate) ? input.dueDate : '',
    notes: clampStr(input.notes, FIELD_LIMITS.notesMax),
  };
}

export function sanitizePublicSnapshotPayload(
  input: PublicTicketSnapshotData,
): PublicTicketSnapshotData {
  const today = new Date().toISOString().slice(0, 10);
  return {
    ownerId: clampStr(input.ownerId, FIELD_LIMITS.ownerIdMax),
    ticketId: clampStr(input.ticketId, FIELD_LIMITS.ownerIdMax),
    ticketNumber: sanitizeCode(input.ticketNumber, 'FC'),
    companyName: clampStr(input.companyName, FIELD_LIMITS.companyNameMax) || 'Service Froid & Clim',
    companyPhone: clampStr(input.companyPhone, FIELD_LIMITS.phoneMax),
    companyAddress: clampStr(input.companyAddress ?? '', FIELD_LIMITS.addressMax),
    companyMapUrl: resolveMapUrlInput(input.companyMapUrl ?? '', FIELD_LIMITS.mapUrlMax),
    accentColor: ALLOWED_ACCENT_COLORS.includes(input.accentColor)
      ? input.accentColor
      : '#1D4ED8',
    deviceType: clampStr(input.deviceType, FIELD_LIMITS.deviceTypeMax) || 'Équipement',
    deviceBrand: clampStr(input.deviceBrand, FIELD_LIMITS.deviceBrandMax),
    status: ALLOWED_STATUSES.includes(input.status) ? input.status : 'received',
    receivedDate: REGEX_PATTERNS.date.test(input.receivedDate) ? input.receivedDate : today,
    dueDate:
      input.dueDate === '' || REGEX_PATTERNS.date.test(input.dueDate) ? input.dueDate : '',
    nextMaintenanceDate:
      input.nextMaintenanceDate === '' || REGEX_PATTERNS.date.test(input.nextMaintenanceDate)
        ? input.nextMaintenanceDate
        : '',
    warrantyDays: Math.round(clampNum(Number(input.warrantyDays), 0, FIELD_LIMITS.warrantyDaysMax)),
    warrantyTerms: clampStr(input.warrantyTerms ?? '', FIELD_LIMITS.warrantyNoteMax),
    constat: clampStr(input.constat ?? '', FIELD_LIMITS.constatMax),
    serviceSummary: clampStr(input.serviceSummary, 240),
    estimatedCost: Number(clampNum(Number(input.estimatedCost ?? 0), 0, FIELD_LIMITS.costMax).toFixed(2)),
    depositPaid: Number(clampNum(Number(input.depositPaid ?? 0), 0, FIELD_LIMITS.costMax).toFixed(2)),
    currency: input.currency && ALLOWED_CURRENCIES.includes(input.currency) ? input.currency : 'MAD',
    publicEnabled: Boolean(input.publicEnabled),
  };
}

export function generatePublicTrackingToken(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'TRK-';
  const cryptoObj = typeof crypto !== 'undefined' ? crypto : null;
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(12);
    cryptoObj.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) {
      out += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 12; i += 1) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return out;
}

export function buildPublicTrackingUrl(token: string): string {
  const base =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://etiquette-pro.app/';
  return `${base}?track=${encodeURIComponent(token)}`;
}

export function buildMapsHref(mapUrl: string, address: string): string {
  const directMap = resolveMapUrlInput(mapUrl, FIELD_LIMITS.mapUrlMax);
  if (directMap) return directMap;
  const addrAsMap = normalizeMapUrlInput(address, FIELD_LIMITS.mapUrlMax);
  if (addrAsMap) return addrAsMap;
  const cleanAddr = (address ?? '').trim();
  if (!cleanAddr) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanAddr)}`;
}

export function getLocalIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addMonthsToIsoDate(isoDate: string, months: number): string {
  const base = REGEX_PATTERNS.date.test(isoDate)
    ? new Date(`${isoDate}T12:00:00`)
    : new Date();
  base.setMonth(base.getMonth() + months);
  return base.toISOString().slice(0, 10);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  if (!REGEX_PATTERNS.date.test(isoDate) || !Number.isFinite(days) || days <= 0) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Math.round(days)));
  return dt.toISOString().slice(0, 10);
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

export function extractTrackTokenFromQr(rawText: string): string {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsedUrl = new URL(trimmed);
    const param = parsedUrl.searchParams.get('track');
    if (param) {
      const clean = param.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32);
      if (clean.length >= 12) return clean;
    }
  } catch {
    // Not a URL, check direct tracking token
  }
  const upper = trimmed.toUpperCase();
  if (/^TRK-[A-Z0-9]{8,}$/.test(upper)) return upper.slice(0, 32);
  return '';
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

export function formatCurrencyCode(currency: CurrencyCode): string {
  return currency === 'DZD' ? 'DA' : currency;
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const rounded = Math.round(safe * 100) / 100;
  const clean = rounded === 0 ? 0 : rounded;
  const formatted = Number.isInteger(clean) ? String(clean) : clean.toFixed(2);
  return `${formatted} ${formatCurrencyCode(currency)}`;
}

const TICKET_PRICE_SPLIT_TAG_RE = /\s*\[PRIX:(\d+(?:\.\d{1,2})?)\|(\d+(?:\.\d{1,2})?)\]\s*/gi;

export function stripPriceSplitTagFromNotes(notes: string): string {
  return (notes ?? '').replace(TICKET_PRICE_SPLIT_TAG_RE, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function extractPriceSplitTagFromNotes(
  notes: string,
): { serviceCost: number; partsCost: number } | null {
  const match = (notes ?? '').match(/\[PRIX:(\d+(?:\.\d{1,2})?)\|(\d+(?:\.\d{1,2})?)\]/i);
  if (!match) return null;
  const serviceCost = Number(match[1]);
  const partsCost = Number(match[2]);
  if (!Number.isFinite(serviceCost) || !Number.isFinite(partsCost)) return null;
  return {
    serviceCost: Math.max(0, Number(serviceCost.toFixed(2))),
    partsCost: Math.max(0, Number(partsCost.toFixed(2))),
  };
}

export function encodePriceSplitIntoNotes(
  rawNotes: string,
  serviceCost: number,
  partsCost: number,
): string {
  const cleanNote = stripPriceSplitTagFromNotes(rawNotes);
  const s = Math.max(0, Number(serviceCost.toFixed(2)));
  const p = Math.max(0, Number(partsCost.toFixed(2)));
  const tag = `[PRIX:${s}|${p}]`;
  const maxNoteLen = Math.max(0, FIELD_LIMITS.notesMax - tag.length - 1);
  if (!cleanNote) return tag.slice(0, FIELD_LIMITS.notesMax);
  return `${cleanNote.slice(0, maxNoteLen).trim()} ${tag}`.slice(0, FIELD_LIMITS.notesMax);
}

export function toLegacyCompatibleTicketPayload<T extends object>(
  clean: T,
): Record<string, unknown> {
  const { serviceCost, partsCost, notes, estimatedCost, ...rest } = clean as Record<string, unknown>;
  const est = Number.isFinite(Number(estimatedCost))
    ? Math.max(0, Number(Number(estimatedCost).toFixed(2)))
    : 0;
  const p = Number.isFinite(Number(partsCost))
    ? Math.max(0, Number(clampNum(Number(partsCost), 0, FIELD_LIMITS.costMax).toFixed(2)))
    : 0;
  const s = Number.isFinite(Number(serviceCost))
    ? Math.max(0, Number(clampNum(Number(serviceCost), 0, FIELD_LIMITS.costMax).toFixed(2)))
    : Math.max(0, Number((est - p).toFixed(2)));
  return {
    ...rest,
    estimatedCost: Number(clampNum(s + p, 0, FIELD_LIMITS.costMax).toFixed(2)),
    notes: encodePriceSplitIntoNotes(String(notes ?? ''), s, p),
  };
}

export function toMinimalLegacyTicketPayload<T extends object>(
  clean: T,
): Record<string, unknown> {
  const legacy = toLegacyCompatibleTicketPayload(clean);
  const {
    clientMapUrl: _m,
    constat: _c,
    warrantyTerms: _w,
    ...core
  } = legacy;
  return core;
}

export const TICKET_REQUIRED_KEYS = [
  'ownerId', 'ticketNumber', 'status', 'priority',
  'clientName', 'clientPhone', 'clientEmail', 'clientAddress',
  'equipmentCategory', 'deviceType', 'deviceBrand', 'deviceModel',
  'capacity', 'refrigerantGas', 'serialNumber',
  'conditionNotes', 'accessories', 'reportedIssue', 'servicePerformed',
  'technicianName', 'receivedDate', 'dueDate', 'nextMaintenanceDate',
  'warrantyDays', 'estimatedCost', 'depositPaid', 'currency', 'notes',
  'stickerSize', 'stickerTheme', 'stickerLang', 'parentTicketNumber',
  'createdAt', 'updatedAt',
] as const;

export const TICKET_ALLOWED_KEYS = new Set<string>([
  ...TICKET_REQUIRED_KEYS,
  'clientMapUrl',
  'constat',
  'warrantyTerms',
  'serviceCost',
  'partsCost',
]);

export function diagnoseTicketPayload(
  data: Record<string, unknown>,
  activeUid: string,
  existingData?: Record<string, unknown>,
): string[] {
  const issues: string[] = [];
  for (const key of Object.keys(data)) {
    if (!TICKET_ALLOWED_KEYS.has(key)) issues.push(`unknown:${key}`);
  }
  for (const req of TICKET_REQUIRED_KEYS) {
    if (req === 'updatedAt') continue;
    if (!(req in data)) issues.push(`missing:${req}`);
  }
  const checkStr = (key: string, min: number, max: number, re?: RegExp) => {
    if (!(key in data)) return;
    const v = data[key];
    if (typeof v !== 'string') {
      issues.push(`${key}:type=${typeof v}`);
      return;
    }
    if (v.length < min || v.length > max) {
      issues.push(`${key}:len=${v.length}`);
      return;
    }
    if (re && !re.test(v)) {
      issues.push(`${key}:regex`);
    }
  };
  const checkOptionalStr = (key: string, max: number, re?: RegExp) => {
    if (!(key in data)) return;
    const v = data[key];
    if (typeof v !== 'string') {
      issues.push(`${key}:type=${typeof v}`);
      return;
    }
    if (v.length > max) {
      issues.push(`${key}:len=${v.length}`);
      return;
    }
    if (re && v !== '' && !re.test(v)) {
      issues.push(`${key}:regex`);
    }
  };
  const checkNum = (key: string, min: number, max: number) => {
    if (!(key in data)) return;
    const v = data[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
      issues.push(`${key}:num=${String(v)}`);
    }
  };
  const checkEnum = (key: string, allowed: readonly string[]) => {
    if (!(key in data)) return;
    const v = data[key];
    if (typeof v !== 'string' || !allowed.includes(v)) {
      issues.push(`${key}:enum=${String(v)}`);
    }
  };

  if (data.ownerId !== activeUid) issues.push('ownerId:mismatch');
  if (typeof data.ownerId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(data.ownerId)) {
    issues.push('ownerId:regex');
  }
  checkStr('ticketNumber', 3, 32, /^[A-Z0-9-]+$/);
  checkEnum('status', ALLOWED_STATUSES);
  checkEnum('priority', ALLOWED_PRIORITIES);
  checkStr('clientName', 1, 80);
  checkStr('clientPhone', 1, 30);
  checkStr('clientEmail', 0, 120);
  checkStr('clientAddress', 0, 160);
  checkOptionalStr('clientMapUrl', 400, /^https:\/\/.+$/);
  checkEnum('equipmentCategory', ALLOWED_CATEGORIES);
  checkStr('deviceType', 1, 60);
  checkStr('deviceBrand', 0, 50);
  checkStr('deviceModel', 0, 60);
  checkStr('capacity', 0, 40);
  checkStr('refrigerantGas', 0, 24);
  checkStr('serialNumber', 0, 64);
  checkStr('conditionNotes', 0, 160);
  if (!Array.isArray(data.accessories)) {
    issues.push(`accessories:type=${typeof data.accessories}`);
  } else if (data.accessories.length > 10) {
    issues.push(`accessories:len=${data.accessories.length}`);
  } else if (data.accessories.length > 0 && (typeof data.accessories[0] !== 'string' || data.accessories[0].length > 40)) {
    issues.push('accessories[0]:invalid');
  }
  checkStr('reportedIssue', 1, 300);
  checkOptionalStr('constat', 300);
  checkStr('servicePerformed', 0, 300);
  checkStr('technicianName', 0, 60);
  checkStr('receivedDate', 10, 20, /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
  checkOptionalStr('dueDate', 20, /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
  checkOptionalStr('nextMaintenanceDate', 20, /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
  checkNum('warrantyDays', 0, 3650);
  checkOptionalStr('warrantyTerms', 240);
  checkNum('serviceCost', 0, 10000000);
  checkNum('partsCost', 0, 10000000);
  checkNum('estimatedCost', 0, 10000000);
  checkNum('depositPaid', 0, 10000000);
  checkEnum('currency', ALLOWED_CURRENCIES);
  checkStr('notes', 0, 240);
  checkEnum('stickerSize', ALLOWED_STICKER_SIZES);
  checkEnum('stickerTheme', ALLOWED_STICKER_THEMES);
  checkEnum('stickerLang', ALLOWED_STICKER_LANGS);
  checkOptionalStr('parentTicketNumber', 32, /^[A-Z0-9-]+$/);

  const isRealTimestamp = (v: unknown) =>
    Boolean(v && typeof v === 'object' && typeof (v as { toMillis?: unknown }).toMillis === 'function');
  if (!('createdAt' in data)) {
    issues.push('createdAt:missing');
  } else if (!isRealTimestamp(data.createdAt)) {
    issues.push(`createdAt:type=${data.createdAt === null ? 'null' : typeof data.createdAt}`);
  }
  if (existingData) {
    if (existingData.ownerId !== activeUid) issues.push('existing.ownerId:mismatch');
    if (existingData.ticketNumber !== data.ticketNumber) issues.push('ticketNumber:changed');
    if (!isRealTimestamp(existingData.createdAt)) {
      issues.push(`existing.createdAt:type=${existingData.createdAt === null ? 'null' : typeof existingData.createdAt}`);
    }
  }
  return issues;
}

export function getTicketPriceBreakdown(ticket: {
  estimatedCost?: number;
  serviceCost?: number;
  partsCost?: number;
  notes?: string;
}): { serviceCost: number; partsCost: number; totalCost: number; hasSplit: boolean } {
  const estimated = Math.max(0, Number(ticket.estimatedCost ?? 0));
  const hasService =
    ticket.serviceCost !== undefined &&
    ticket.serviceCost !== null &&
    Number.isFinite(Number(ticket.serviceCost));
  const hasParts =
    ticket.partsCost !== undefined &&
    ticket.partsCost !== null &&
    Number.isFinite(Number(ticket.partsCost));
  if (hasService || hasParts) {
    const partsCost = hasParts ? Math.max(0, Number(Number(ticket.partsCost).toFixed(2))) : 0;
    const serviceCost = hasService
      ? Math.max(0, Number(Number(ticket.serviceCost).toFixed(2)))
      : Math.max(0, Number((estimated - partsCost).toFixed(2)));
    const totalCost = Number((serviceCost + partsCost).toFixed(2));
    return { serviceCost, partsCost, totalCost, hasSplit: true };
  }
  const tagSplit = extractPriceSplitTagFromNotes(ticket.notes ?? '');
  if (tagSplit) {
    const totalCost = Number((tagSplit.serviceCost + tagSplit.partsCost).toFixed(2));
    return {
      serviceCost: tagSplit.serviceCost,
      partsCost: tagSplit.partsCost,
      totalCost,
      hasSplit: true,
    };
  }
  return {
    serviceCost: Number(estimated.toFixed(2)),
    partsCost: 0,
    totalCost: Number(estimated.toFixed(2)),
    hasSplit: false,
  };
}

export function buildTelHref(phone: string): string {
  const clean = (phone ?? '').replace(/[^0-9+*#]/g, '');
  return clean ? `tel:${clean}` : '';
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

const EXPENSE_TICKET_PREFIX_RE = /^\[([A-Z0-9-]{3,32})\](\[STOCK\])?\s*/i;
const EXPENSE_STOCK_ONLY_RE = /^\[STOCK\]\s*/i;
const EXPENSE_CAISSE_PREFIX_RE = /^\[CAISSE\]\s*/i;
const AUTO_STOCK_SUPPLIER_EXPENSE_LABEL_RE =
  /^(?:Achat stock|Réappro stock|Fournisseur|Règlement|Règlement global|شراء مخزون|تزويد المخزون|مورد|تسديد مورد|تسديد كلي لمورد)\s*:/i;

export function extractLinkedTicketNumber(note: string): string {
  const match = (note ?? '').trim().match(EXPENSE_TICKET_PREFIX_RE);
  return match?.[1] ? match[1].toUpperCase() : '';
}

export function isStockAllocationNote(note: string): boolean {
  const trimmed = (note ?? '').trim();
  const match = trimmed.match(EXPENSE_TICKET_PREFIX_RE);
  if (match?.[2]) return true;
  return EXPENSE_STOCK_ONLY_RE.test(trimmed);
}

export function isExplicitCaisseNote(note: string): boolean {
  return EXPENSE_CAISSE_PREFIX_RE.test((note ?? '').trim());
}

export function buildExplicitCaisseNote(rawNote: string): string {
  const clean = (rawNote ?? '').trim().replace(EXPENSE_CAISSE_PREFIX_RE, '').trim();
  return (clean ? `[CAISSE] ${clean}` : '[CAISSE]').slice(0, FIELD_LIMITS.expenseNoteMax);
}

export function isAutoStockOrSupplierExpense(label: string, note?: string): boolean {
  if (isExplicitCaisseNote(note || '')) return false;
  return AUTO_STOCK_SUPPLIER_EXPENSE_LABEL_RE.test((label ?? '').trim());
}

export function isExcludedFromCaisse(expense: { label: string; note?: string }): boolean {
  return (
    isStockAllocationNote(expense.note || '') ||
    isAutoStockOrSupplierExpense(expense.label, expense.note)
  );
}

export function stripTicketRefFromNote(note: string): string {
  return (note ?? '')
    .trim()
    .replace(EXPENSE_TICKET_PREFIX_RE, '')
    .replace(EXPENSE_STOCK_ONLY_RE, '')
    .replace(EXPENSE_CAISSE_PREFIX_RE, '')
    .trim();
}

export function buildNoteWithTicketRef(
  ticketNumber: string,
  rawNote: string,
  fromStock = false,
): string {
  const cleanNote = stripTicketRefFromNote(rawNote);
  const ref = (ticketNumber ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32);
  if (!ref) {
    const tag = fromStock ? '[STOCK]' : '';
    if (!tag) return cleanNote.slice(0, FIELD_LIMITS.expenseNoteMax);
    return (cleanNote ? `${tag} ${cleanNote}` : tag).slice(0, FIELD_LIMITS.expenseNoteMax);
  }
  const prefix = fromStock ? `[${ref}][STOCK]` : `[${ref}]`;
  if (!cleanNote) return prefix.slice(0, FIELD_LIMITS.expenseNoteMax);
  return `${prefix} ${cleanNote}`.slice(0, FIELD_LIMITS.expenseNoteMax);
}

export function computeWeightedAverageCost(
  oldQty: number,
  oldUnitCost: number,
  addedQty: number,
  incomingUnitCost: number,
): number {
  const safeOldQty = Math.max(0, Number(oldQty) || 0);
  const safeOldCost = Math.max(0, Number(oldUnitCost) || 0);
  const safeAddQty = Math.max(0, Number(addedQty) || 0);
  const safeInCost = Math.max(0, Number(incomingUnitCost) || 0);
  if (safeAddQty <= 0) return Number(safeOldCost.toFixed(2));
  if (safeInCost <= 0) return Number(safeOldCost.toFixed(2));
  const totalQty = safeOldQty + safeAddQty;
  if (safeOldQty <= 0 || safeOldCost <= 0 || totalQty <= 0) {
    return Number(safeInCost.toFixed(2));
  }
  return Number((((safeOldQty * safeOldCost) + (safeAddQty * safeInCost)) / totalQty).toFixed(2));
}

export function extractStockSaleUnitPriceFromNote(note: string): number | null {
  const match = (note ?? '').match(/\bPV:(\d+(?:\.\d{1,2})?)\b/i);
  if (!match) return null;
  const val = Number(match[1]);
  return Number.isFinite(val) && val >= 0 ? Number(val.toFixed(2)) : null;
}

export function buildStockOutNote(
  ticketNumber: string,
  baseText: string,
  sku?: string,
  unitSalePrice?: number,
): string {
  const parts = [baseText.trim()];
  if (sku && sku.trim()) parts.push(sku.trim());
  if (unitSalePrice !== undefined && Number.isFinite(unitSalePrice) && unitSalePrice >= 0) {
    parts.push(`PV:${Number(unitSalePrice.toFixed(2))}`);
  }
  return buildNoteWithTicketRef(ticketNumber, parts.filter(Boolean).join(' · '), true);
}

export function compareTicketsNewestFirst(
  a: { receivedDate?: string; createdAt?: { toMillis?: () => number } | null; ticketNumber?: string },
  b: { receivedDate?: string; createdAt?: { toMillis?: () => number } | null; ticketNumber?: string },
): number {
  const dateCmp = (b.receivedDate || '').localeCompare(a.receivedDate || '');
  if (dateCmp !== 0) return dateCmp;
  const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
  const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
  if (timeB !== timeA) return timeB - timeA;
  return (b.ticketNumber || '').localeCompare(a.ticketNumber || '', undefined, { numeric: true });
}

export function compareDatedNewestFirst(
  a: { date?: string; createdAt?: { toMillis?: () => number } | null; id?: string },
  b: { date?: string; createdAt?: { toMillis?: () => number } | null; id?: string },
): number {
  const dateCmp = (b.date || '').localeCompare(a.date || '');
  if (dateCmp !== 0) return dateCmp;
  const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
  const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : Number.MAX_SAFE_INTEGER;
  if (timeB !== timeA) return timeB - timeA;
  return (b.id || '').localeCompare(a.id || '');
}
