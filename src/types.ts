import type { Timestamp } from 'firebase/firestore';

export type UiLang = 'fr' | 'ar';

export type CurrencyCode = 'MAD' | 'DZD' | 'TND' | 'EUR' | 'USD' | 'SAR' | 'AED';
export type StickerSize = '60x40' | '70x40' | '80x50' | '100x70' | '100x150' | 'a5';
export type StickerLang = 'fr' | 'bilingual' | 'ar';
export type StickerTheme = 'classic' | 'thermal' | 'industrial';
export type TicketStatus =
  | 'received'
  | 'diagnosing'
  | 'waiting_parts'
  | 'in_progress'
  | 'ready'
  | 'delivered';
export type TicketPriority = 'normal' | 'urgent';
export type EquipmentCategory =
  | 'clim'
  | 'frigo'
  | 'chambre_froide'
  | 'vitrine'
  | 'pac'
  | 'autre';
export type NumberingMode = 'sequential' | 'category' | 'manual';
export type InterventionType =
  | 'installation'
  | 'maintenance'
  | 'depannage'
  | 'recharge_gaz'
  | 'garantie'
  | 'controle';
export type BrandMarkKey =
  | 'snowflake'
  | 'wind'
  | 'thermometer'
  | 'wrench'
  | 'cpu'
  | 'shield'
  | 'zap'
  | 'smartphone'
  | 'settings';
export type AccentColorHex = '#1D4ED8' | '#0F766E' | '#111827' | '#B45309' | '#BE123C';

export interface BusinessProfileData {
  ownerId: string;
  companyName: string;
  activitySubtitle: string;
  phone: string;
  secondaryPhone: string;
  email: string;
  website: string;
  address: string;
  taxId: string;
  warrantyNote: string;
  defaultCurrency: CurrencyCode;
  defaultStickerSize: StickerSize;
  defaultStickerLang: StickerLang;
  brandMark: BrandMarkKey;
  accentColor: AccentColorHex;
  logoUrl: string;
  numberingMode: NumberingMode;
  ticketPrefix: string;
}

export interface BusinessProfileRecord extends BusinessProfileData {
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface TicketCounterData {
  ownerId: string;
  seq: number;
  climSeq: number;
  frigoSeq: number;
  cfSeq: number;
  vitSeq: number;
  pacSeq: number;
  autreSeq: number;
}

export interface ServiceTicketData {
  ownerId: string;
  ticketNumber: string;
  status: TicketStatus;
  priority: TicketPriority;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  clientAddress: string;
  equipmentCategory: EquipmentCategory;
  deviceType: string;
  deviceBrand: string;
  deviceModel: string;
  capacity: string;
  refrigerantGas: string;
  serialNumber: string;
  conditionNotes: string;
  accessories: string[];
  reportedIssue: string;
  servicePerformed: string;
  technicianName: string;
  receivedDate: string;
  dueDate: string;
  nextMaintenanceDate: string;
  warrantyDays: number;
  estimatedCost: number;
  depositPaid: number;
  currency: CurrencyCode;
  notes: string;
  stickerSize: StickerSize;
  stickerTheme: StickerTheme;
  stickerLang: StickerLang;
  parentTicketNumber: string;
}

export interface ServiceTicketRecord extends ServiceTicketData {
  id: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface InterventionEntryData {
  ownerId: string;
  ticketId: string;
  date: string;
  type: InterventionType;
  summary: string;
  technician: string;
  cost: number;
}

export interface InterventionEntryRecord extends InterventionEntryData {
  id: string;
  createdAt: Timestamp | null;
}

export type ReferenceStickerSize = '40x25' | '50x30' | '60x40';
export type ReferenceUnitTag = 'both' | 'UI' | 'UE' | 'COMP';
export type PrintStickerMode = 'primary' | 'reference' | 'duo';

export type ExpenseCategory = 'gaz' | 'pieces' | 'transport' | 'outillage' | 'charges' | 'autre';

export interface ExpenseEntryData {
  ownerId: string;
  date: string;
  category: ExpenseCategory;
  label: string;
  amount: number;
  currency: CurrencyCode;
  note: string;
}

export interface ExpenseEntryRecord extends ExpenseEntryData {
  id: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type WorkspaceView =
  | 'tickets'
  | 'finance'
  | 'clients'
  | 'reminders'
  | 'editor'
  | 'scanner'
  | 'batch'
  | 'business';

