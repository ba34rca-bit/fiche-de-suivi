import type {
  AccentColorHex,
  BrandMarkKey,
  BusinessProfileData,
  EquipmentCategory,
  InterventionType,
  ServiceTicketData,
  StickerSize,
} from '../types';
import { extractPriceSplitTagFromNotes, stripPriceSplitTagFromNotes } from './validation';

export const STICKER_SIZE_META: Record<
  StickerSize,
  { labelFr: string; labelAr: string; dims: string; aspectNoteFr: string; aspectNoteAr: string }
> = {
  '60x40': {
    labelFr: 'Ticket compact',
    labelAr: 'وصل مصغر',
    dims: '60 × 40 mm',
    aspectNoteFr: 'Bon reçu miniature thermique',
    aspectNoteAr: 'وصل حراري مصغر',
  },
  '70x40': {
    labelFr: 'Reçu thermique court',
    labelAr: 'وصل حراري صغير',
    dims: '70 × 40 mm',
    aspectNoteFr: 'Format poche rapide',
    aspectNoteAr: 'وصل سريع للطباعة الحرارية',
  },
  '80x50': {
    labelFr: 'Reçu standard',
    labelAr: 'وصل قياسي',
    dims: '80 × 50 mm',
    aspectNoteFr: 'Bon reçu thermique lisible',
    aspectNoteAr: 'وصل واضح للزبون',
  },
  '100x70': {
    labelFr: 'Reçu moyen',
    labelAr: 'وصل متوسط',
    dims: '100 × 70 mm',
    aspectNoteFr: 'Bon de reçu avec détail paiement',
    aspectNoteAr: 'وصل مع تفاصيل الدفع والضمان',
  },
  '100x150': {
    labelFr: 'Bon de Reçu A6',
    labelAr: 'وصل استلام A6 (موصى به)',
    dims: '100 × 150 mm',
    aspectNoteFr: 'Reçu client complet avec signatures',
    aspectNoteAr: 'وصل كامل للزبون مع التوقيع والختم',
  },
  a5: {
    labelFr: 'Bon de Reçu A5',
    labelAr: 'وصل استلام A5',
    dims: '148 × 210 mm',
    aspectNoteFr: 'Exemplaire client grand format',
    aspectNoteAr: 'نسخة الزبون بحجم كبير مع التوقيع',
  },
};

export const CATEGORY_OPTIONS: { key: EquipmentCategory; prefix: string; fr: string; ar: string }[] = [
  { key: 'clim', prefix: 'CLIM', fr: 'Climatisation', ar: 'تكييف' },
  { key: 'frigo', prefix: 'FRIGO', fr: 'Réfrigérateur / Congél.', ar: 'ثلاجة / مجمد' },
  { key: 'chambre_froide', prefix: 'CF', fr: 'Chambre froide', ar: 'غرفة تبريد' },
  { key: 'vitrine', prefix: 'VIT', fr: 'Vitrine réfrigérée', ar: 'ثلاجة عرض' },
  { key: 'pac', prefix: 'PAC', fr: 'Pompe à chaleur', ar: 'مضخة حرارية' },
  { key: 'autre', prefix: 'FC', fr: 'Autre appareil', ar: 'جهاز آخر' },
];

export const REFRIGERANT_OPTIONS = ['R32', 'R410A', 'R134a', 'R404A', 'R290', 'R600a', 'R22', 'R407C'];

export const INTERVENTION_TYPE_LABELS: Record<InterventionType, { fr: string; ar: string }> = {
  installation: { fr: 'Installation', ar: 'تركيب' },
  maintenance: { fr: 'Entretien', ar: 'صيانة دورية' },
  depannage: { fr: 'Dépannage', ar: 'إصلاح عطل' },
  recharge_gaz: { fr: 'Recharge gaz', ar: 'شحن غاز' },
  garantie: { fr: 'Garantie', ar: 'ضمان' },
  controle: { fr: 'Contrôle', ar: 'فحص' },
};

export const BRAND_MARK_OPTIONS: { key: BrandMarkKey; fr: string; ar: string }[] = [
  { key: 'snowflake', fr: 'Froid', ar: 'تبريد' },
  { key: 'wind', fr: 'Clim', ar: 'تكييف' },
  { key: 'thermometer', fr: 'Thermique', ar: 'حرارة' },
  { key: 'wrench', fr: 'Service', ar: 'صيانة' },
  { key: 'zap', fr: 'Énergie', ar: 'كهرباء' },
  { key: 'shield', fr: 'Garantie', ar: 'ضمان' },
];

export const ACCENT_COLORS: { hex: AccentColorHex; fr: string; ar: string }[] = [
  { hex: '#1D4ED8', fr: 'Bleu froid', ar: 'أزرق تبريد' },
  { hex: '#0F766E', fr: 'Sarcelle', ar: 'أخضر تقني' },
  { hex: '#111827', fr: 'Carbone', ar: 'فحمي' },
  { hex: '#B45309', fr: 'Ambre', ar: 'نحاسي' },
  { hex: '#BE123C', fr: 'Carmin', ar: 'قرمزي' },
];

export const COMMON_ACCESSORIES = [
  { fr: 'Télécommande', ar: 'جهاز تحكم' },
  { fr: 'Support mural', ar: 'حامل خارجي' },
  { fr: 'Tuyauterie cuivre', ar: 'أنابيب نحاس' },
  { fr: 'Disjoncteur', ar: 'مفتاح فصل' },
  { fr: 'Pompe relevage', ar: 'مضخة تصريف' },
  { fr: 'Filtre', ar: 'فلتر احتياطي' },
];

export const DEVICE_TYPE_SUGGESTIONS = [
  'Climatiseur Split',
  'Climatiseur Cassette',
  'Climatisation Gainable',
  'Réfrigérateur',
  'Congélateur',
  'Chambre froide',
  'Vitrine réfrigérée',
  'Fontaine réfrigérée',
  'Pompe à chaleur',
];

export function createDefaultBusinessProfile(ownerId: string): BusinessProfileData {
  return {
    ownerId,
    companyName: '',
    activitySubtitle: 'Installation & Maintenance Froid et Climatisation',
    phone: '',
    secondaryPhone: '',
    email: '',
    website: 'www.frigoriste34.net',
    address: '',
    mapUrl: '',
    taxId: '',
    warrantyNote: 'Présenter ce bon de reçu lors du retrait de l’appareil.',
    defaultCurrency: 'MAD',
    defaultStickerSize: '100x150',
    defaultStickerLang: 'fr',
    brandMark: 'snowflake',
    accentColor: '#1D4ED8',
    logoUrl: '',
    numberingMode: 'category',
    ticketPrefix: 'FC',
    technicians: [],
  };
}

export const DEMO_BUSINESS_PROFILE: BusinessProfileData = {
  ownerId: 'demo',
  companyName: 'ProAirsolutions',
  activitySubtitle: 'Climatisation · Réfrigération · Chauffage',
  phone: '+212 6 12 34 56 78',
  secondaryPhone: '+212 5 22 44 55 66',
  email: 'contact@frigoriste34.net',
  website: 'www.frigoriste34.net',
  address: '42 Bd Hassan II, Casablanca',
  mapUrl: '',
  taxId: 'ICE 002481920000041',
  warrantyNote: 'Service Froid & Clim — Scannez le QR pour l’historique complet.',
  defaultCurrency: 'MAD',
  defaultStickerSize: '70x40',
  defaultStickerLang: 'fr',
  brandMark: 'snowflake',
  accentColor: '#1D4ED8',
  logoUrl: '',
  numberingMode: 'category',
  ticketPrefix: 'FC',
};

export function createEmptyTicketDraft(
  ownerId: string,
  profile: BusinessProfileData,
  ticketNumber: string,
): ServiceTicketData {
  const today = new Date().toISOString().slice(0, 10);
  return {
    ownerId,
    ticketNumber,
    status: 'received',
    priority: 'normal',
    clientName: '',
    clientPhone: '',
    clientEmail: '',
    clientAddress: '',
    clientMapUrl: '',
    equipmentCategory: 'clim',
    deviceType: 'Climatiseur Split',
    deviceBrand: '',
    deviceModel: '',
    capacity: '',
    refrigerantGas: 'R32',
    serialNumber: '',
    conditionNotes: '',
    accessories: [],
    reportedIssue: '',
    constat: '',
    servicePerformed: '',
    technicianName: '',
    receivedDate: today,
    dueDate: '',
    nextMaintenanceDate: '',
    warrantyDays: 90,
    warrantyTerms:
      profile.defaultStickerLang === 'ar'
        ? 'يُعطى الضمان على القطع المغيّرة أو المصلّحة فقط.'
        : 'La garantie couvre uniquement les pièces remplacées ou réparées.',
    serviceCost: 0,
    partsCost: 0,
    estimatedCost: 0,
    depositPaid: 0,
    currency: profile.defaultCurrency || 'MAD',
    notes: '',
    stickerSize: profile.defaultStickerSize || '100x150',
    stickerTheme: 'classic',
    stickerLang: profile.defaultStickerLang || 'fr',
    parentTicketNumber: '',
  };
}

export function createSampleDemoTicket(): ServiceTicketData {
  const today = new Date().toISOString().slice(0, 10);
  const inSixMonths = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
  return {
    ownerId: 'demo',
    ticketNumber: 'CLIM-2026-0042',
    status: 'ready',
    priority: 'normal',
    clientName: 'Youssef El Amrani',
    clientPhone: '+212 6 61 88 20 14',
    clientEmail: '',
    clientAddress: 'Maarif, Casablanca',
    equipmentCategory: 'clim',
    deviceType: 'Climatiseur Split',
    deviceBrand: 'Samsung',
    deviceModel: 'WindFree Inverter',
    capacity: '12000 BTU',
    refrigerantGas: 'R32',
    serialNumber: 'SM-AC9K2X3',
    conditionNotes: 'Pose unité intérieure et extérieure',
    accessories: ['Télécommande', 'Support mural'],
    reportedIssue: 'Installation complète et mise en service.',
    constat: 'Contrôle d’étanchéité et tirage au vide conformes.',
    servicePerformed: 'Tirage au vide, test étanchéité et contrôle pression R32.',
    technicianName: 'Karim B.',
    receivedDate: today,
    dueDate: today,
    nextMaintenanceDate: inSixMonths,
    warrantyDays: 180,
    estimatedCost: 850,
    depositPaid: 400,
    currency: 'MAD',
    notes: 'Nettoyage filtres conseillé tous les 3 mois.',
    stickerSize: '70x40',
    stickerTheme: 'classic',
    stickerLang: 'fr',
    parentTicketNumber: '',
  };
}

export function createStarterTicketsForUser(
  ownerId: string,
  profile: BusinessProfileData,
): ServiceTicketData[] {
  const today = new Date().toISOString().slice(0, 10);
  const inTwoDays = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const inSixMonths = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
  const year = new Date().getFullYear();

  return [
    {
      ownerId,
      ticketNumber: `CLIM-${year}-0001`,
      status: 'ready',
      priority: 'normal',
      clientName: 'Youssef El Amrani',
      clientPhone: '+212 6 61 88 20 14',
      clientEmail: '',
      clientAddress: 'Casablanca',
      equipmentCategory: 'clim',
      deviceType: 'Climatiseur Split',
      deviceBrand: 'Samsung',
      deviceModel: 'Inverter',
      capacity: '12000 BTU',
      refrigerantGas: 'R32',
      serialNumber: 'SM-8H9K2X3',
      conditionNotes: 'Pose neuve murale',
      accessories: ['Télécommande', 'Support mural'],
      reportedIssue: 'Installation complète et test de pression.',
      constat: 'Circuit conforme sans fuite après mise sous pression azote.',
      servicePerformed: 'Tirage au vide, test fuite azote et contrôle R32.',
      technicianName: 'Karim',
      receivedDate: today,
      dueDate: today,
      nextMaintenanceDate: inSixMonths,
      warrantyDays: 180,
      estimatedCost: 850,
      depositPaid: 400,
      currency: profile.defaultCurrency || 'MAD',
      notes: 'Entretien conseillé avant la saison d’été.',
      stickerSize: profile.defaultStickerSize || '70x40',
      stickerTheme: 'classic',
      stickerLang: 'fr',
      parentTicketNumber: '',
    },
    {
      ownerId,
      ticketNumber: `CF-${year}-0001`,
      status: 'in_progress',
      priority: 'urgent',
      clientName: 'Boulangerie Al Amal',
      clientPhone: '+212 6 44 19 72 05',
      clientEmail: '',
      clientAddress: 'Rabat',
      equipmentCategory: 'chambre_froide',
      deviceType: 'Chambre froide',
      deviceBrand: 'Bitzer',
      deviceModel: 'Positive 0/+4°C',
      capacity: '3 CV',
      refrigerantGas: 'R404A',
      serialNumber: 'CF-2026-88',
      conditionNotes: 'Pression basse sur aspiration',
      accessories: [],
      reportedIssue: 'Baisse de froid et température montée à +8°C.',
      constat: 'Micro-fuite détectée au niveau du raccord dudgeon 3/8".',
      servicePerformed: 'Réparation fuite dudgeon et recharge R404A.',
      technicianName: 'Amine',
      receivedDate: today,
      dueDate: inTwoDays,
      nextMaintenanceDate: inSixMonths,
      warrantyDays: 90,
      estimatedCost: 1650,
      depositPaid: 600,
      currency: profile.defaultCurrency || 'MAD',
      notes: 'Vérifier consigne sous 24h.',
      stickerSize: profile.defaultStickerSize || '70x40',
      stickerTheme: 'thermal',
      stickerLang: 'fr',
      parentTicketNumber: '',
    },
    {
      ownerId,
      ticketNumber: `VIT-${year}-0001`,
      status: 'waiting_parts',
      priority: 'normal',
      clientName: 'Nadia Benali',
      clientPhone: '+212 6 70 33 11 90',
      clientEmail: '',
      clientAddress: 'Marrakech',
      equipmentCategory: 'vitrine',
      deviceType: 'Vitrine réfrigérée',
      deviceBrand: 'AHT',
      deviceModel: 'Miami 185',
      capacity: '1.2 CV',
      refrigerantGas: 'R290',
      serialNumber: 'VT-44210',
      conditionNotes: 'Thermostat bloqué',
      accessories: [],
      reportedIssue: 'Compresseur tourne en continu sans arrêt.',
      constat: 'Sonde et thermostat numérique défectueux hors tolérance.',
      servicePerformed: 'En attente de thermostat numérique Dixell.',
      technicianName: 'Said',
      receivedDate: today,
      dueDate: inTwoDays,
      nextMaintenanceDate: inSixMonths,
      warrantyDays: 60,
      estimatedCost: 520,
      depositPaid: 150,
      currency: profile.defaultCurrency || 'MAD',
      notes: 'Prévenir la cliente dès réception de la pièce.',
      stickerSize: '60x40',
      stickerTheme: 'industrial',
      stickerLang: 'fr',
      parentTicketNumber: '',
    },
  ];
}

export function normalizeLegacyTicket(raw: Record<string, unknown>, id: string): ServiceTicketData & { id: string } {
  return {
    id,
    ownerId: String(raw.ownerId ?? ''),
    ticketNumber: String(raw.ticketNumber ?? 'FC-0000'),
    status: (raw.status as ServiceTicketData['status']) ?? 'received',
    priority: (raw.priority as ServiceTicketData['priority']) ?? 'normal',
    clientName: String(raw.clientName ?? ''),
    clientPhone: String(raw.clientPhone ?? ''),
    clientEmail: String(raw.clientEmail ?? ''),
    clientAddress: String(raw.clientAddress ?? ''),
    clientMapUrl: String(raw.clientMapUrl ?? ''),
    equipmentCategory: (raw.equipmentCategory as EquipmentCategory) ?? 'clim',
    deviceType: String(raw.deviceType ?? ''),
    deviceBrand: String(raw.deviceBrand ?? ''),
    deviceModel: String(raw.deviceModel ?? ''),
    capacity: String(raw.capacity ?? ''),
    refrigerantGas: String(raw.refrigerantGas ?? ''),
    serialNumber: String(raw.serialNumber ?? ''),
    conditionNotes: String(raw.conditionNotes ?? ''),
    accessories: Array.isArray(raw.accessories) ? raw.accessories.map(String) : [],
    reportedIssue: String(raw.reportedIssue ?? ''),
    constat: String(raw.constat ?? ''),
    servicePerformed: String(raw.servicePerformed ?? ''),
    technicianName: String(raw.technicianName ?? ''),
    receivedDate: String(raw.receivedDate ?? new Date().toISOString().slice(0, 10)),
    dueDate: String(raw.dueDate ?? ''),
    nextMaintenanceDate: String(raw.nextMaintenanceDate ?? ''),
    warrantyDays: Number(raw.warrantyDays ?? 0),
    warrantyTerms: String(raw.warrantyTerms ?? ''),
    ...(() => {
      const rawNotes = String(raw.notes ?? '');
      const hasNumService =
        raw.serviceCost !== undefined &&
        raw.serviceCost !== null &&
        Number.isFinite(Number(raw.serviceCost));
      const hasNumParts =
        raw.partsCost !== undefined &&
        raw.partsCost !== null &&
        Number.isFinite(Number(raw.partsCost));
      const tagSplit =
        !hasNumService && !hasNumParts ? extractPriceSplitTagFromNotes(rawNotes) : null;
      return {
        serviceCost: hasNumService
          ? Number(raw.serviceCost)
          : tagSplit
            ? tagSplit.serviceCost
            : undefined,
        partsCost: hasNumParts
          ? Number(raw.partsCost)
          : tagSplit
            ? tagSplit.partsCost
            : undefined,
        notes: stripPriceSplitTagFromNotes(rawNotes),
      };
    })(),
    estimatedCost: Number(raw.estimatedCost ?? 0),
    depositPaid: Number(raw.depositPaid ?? 0),
    currency: (raw.currency as ServiceTicketData['currency']) ?? 'MAD',
    stickerSize: (raw.stickerSize as StickerSize) ?? '70x40',
    stickerTheme: (raw.stickerTheme as ServiceTicketData['stickerTheme']) ?? 'thermal',
    stickerLang: (raw.stickerLang as ServiceTicketData['stickerLang']) ?? 'fr',
    parentTicketNumber: String(raw.parentTicketNumber ?? ''),
  };
}
