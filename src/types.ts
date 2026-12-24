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
  | 'delivered'
  | 'unrepairable';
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
  mapUrl?: string;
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
  technicians?: string[];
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
  clientMapUrl?: string;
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
  constat?: string;
  servicePerformed: string;
  technicianName: string;
  receivedDate: string;
  dueDate: string;
  nextMaintenanceDate: string;
  warrantyDays: number;
  warrantyTerms?: string;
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

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'converted';

export interface QuoteItem {
  label: string;
  qty: number;
  unitPrice: number;
}

export interface QuoteData {
  ownerId: string;
  quoteNumber: string;
  status: QuoteStatus;
  issueDate: string;
  validUntil: string;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  equipmentCategory: EquipmentCategory;
  deviceSummary: string;
  items: QuoteItem[];
  discount: number;
  taxRate: number;
  subtotal: number;
  total: number;
  currency: CurrencyCode;
  notes: string;
  convertedTicketNumber: string;
}

export interface QuoteRecord extends QuoteData {
  id: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type InventoryCategory = 'gaz' | 'pieces' | 'consommable' | 'outillage' | 'autre';
export type InventoryUnit = 'pcs' | 'kg' | 'bouteille' | 'm' | 'lot';

export interface InventoryItemData {
  ownerId: string;
  sku: string;
  name: string;
  category: InventoryCategory;
  unit: InventoryUnit;
  quantity: number;
  minThreshold: number;
  unitCost: number;
  salePrice: number;
  currency: CurrencyCode;
  supplier: string;
  note: string;
}

export interface InventoryItemRecord extends InventoryItemData {
  id: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type ContractStatus = 'active' | 'paused' | 'expired';
export type ContractFrequency = 'monthly' | 'quarterly' | 'semiannual' | 'annual';

export interface MaintenanceContractData {
  ownerId: string;
  contractNumber: string;
  status: ContractStatus;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  mapUrl: string;
  siteName: string;
  equipmentSummary: string;
  frequency: ContractFrequency;
  startDate: string;
  endDate: string;
  nextVisitDate: string;
  annualPrice: number;
  currency: CurrencyCode;
  visitsDone: number;
  notes: string;
}

export interface MaintenanceContractRecord extends MaintenanceContractData {
  id: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type AppointmentStatus = 'scheduled' | 'confirmed' | 'done' | 'cancelled';

export interface AppointmentData {
  ownerId: string;
  date: string;
  time: string;
  status: AppointmentStatus;
  clientName: string;
  clientPhone: string;
  address: string;
  mapUrl: string;
  purpose: string;
  technician: string;
  ticketNumber: string;
  notes: string;
}

export interface AppointmentRecord extends AppointmentData {
  id: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PublicTicketSnapshotData {
  ownerId: string;
  ticketId: string;
  ticketNumber: string;
  companyName: string;
  companyPhone: string;
  companyAddress?: string;
  companyMapUrl?: string;
  accentColor: AccentColorHex;
  deviceType: string;
  deviceBrand: string;
  status: TicketStatus;
  receivedDate: string;
  dueDate: string;
  nextMaintenanceDate: string;
  warrantyDays: number;
  warrantyTerms?: string;
  constat?: string;
  serviceSummary: string;
  estimatedCost?: number;
  depositPaid?: number;
  currency?: CurrencyCode;
  publicEnabled: boolean;
}

export interface PublicTicketSnapshotRecord extends PublicTicketSnapshotData {
  token: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type SupplierPaymentStatus = 'unpaid' | 'partial' | 'paid';

export interface SupplierData {
  ownerId: string;
  name: string;
  phone: string;
  address: string;
  mapUrl: string;
  specialty: string;
  notes: string;
}

export interface SupplierRecord extends SupplierData {
  id: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface SupplierPurchaseData {
  ownerId: string;
  supplierId: string;
  supplierName: string;
  date: string;
  partName: string;
  quantity: number;
  unit: InventoryUnit;
  unitPrice: number;
  totalAmount: number;
  paidAmount: number;
  paymentStatus: SupplierPaymentStatus;
  currency: CurrencyCode;
  invoiceRef: string;
  dueDate: string;
  notes: string;
}

export interface SupplierPurchaseRecord extends SupplierPurchaseData {
  id: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type TechnicianCommissionType = 'percent_profit' | 'percent_revenue' | 'fixed';

export interface TechnicianData {
  ownerId: string;
  name: string;
  phone: string;
  email: string;
  specialty: string;
  commissionType: TechnicianCommissionType;
  commissionRate: number;
  active: boolean;
  notes: string;
}

export interface TechnicianRecord extends TechnicianData {
  id: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type TeamMemberStatus = 'invited' | 'active' | 'revoked';

export interface TeamMemberData {
  ownerId: string;
  email: string;
  technicianName: string;
  companyName: string;
  role: 'technician';
  status: TeamMemberStatus;
  memberUid: string;
}

export interface TeamMemberRecord extends TeamMemberData {
  inviteCode: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserRoleData {
  uid: string;
  ownerId: string;
  role: 'technician';
  technicianName: string;
  companyName: string;
  inviteCode: string;
}

export type WorkspaceView =
  | 'dashboard'
  | 'blank_labels'
  | 'tickets'
  | 'agenda'
  | 'quotes'
  | 'contracts'
  | 'suppliers'
  | 'inventory'
  | 'finance'
  | 'technicians'
  | 'clients'
  | 'reminders'
  | 'editor'
  | 'scanner'
  | 'batch'
  | 'business';
