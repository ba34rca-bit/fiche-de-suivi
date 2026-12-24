import type {
  AppointmentData,
  AppointmentRecord,
  BusinessProfileData,
  ExpenseEntryData,
  ExpenseEntryRecord,
  InventoryItemData,
  InventoryItemRecord,
  MaintenanceContractData,
  MaintenanceContractRecord,
  QuoteData,
  QuoteRecord,
  ServiceTicketData,
  ServiceTicketRecord,
  SupplierData,
  SupplierPurchaseData,
  SupplierPurchaseRecord,
  SupplierRecord,
} from '../types';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
export const DRIVE_BACKUP_FOLDER_NAME = 'ProAirsolutions Backups';

export interface FullBackupPayload {
  app: string;
  version: number;
  exportedAt: string;
  business?: BusinessProfileData;
  tickets: ServiceTicketData[];
  inventory: InventoryItemData[];
  expenses: ExpenseEntryData[];
  quotes: QuoteData[];
  contracts: MaintenanceContractData[];
  appointments: AppointmentData[];
  suppliers: SupplierData[];
  supplierPurchases: SupplierPurchaseData[];
}

export interface BackupRestoreCounts {
  tickets: number;
  inventory: number;
  expenses: number;
  quotes: number;
  contracts: number;
  appointments: number;
  suppliers: number;
  supplierPurchases: number;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime: string;
  size: number;
  description?: string;
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

function stripMeta<T extends { id?: string; createdAt?: unknown; updatedAt?: unknown }>(
  arr: T[],
): Omit<T, 'id' | 'createdAt' | 'updatedAt'>[] {
  return arr.map(({ id: _id, createdAt: _c, updatedAt: _u, ...rest }) => rest);
}

export function buildFullBackupPayload(params: {
  business: BusinessProfileData;
  tickets: ServiceTicketRecord[];
  inventory: InventoryItemRecord[];
  expenses: ExpenseEntryRecord[];
  quotes: QuoteRecord[];
  contracts: MaintenanceContractRecord[];
  appointments: AppointmentRecord[];
  suppliers: SupplierRecord[];
  supplierPurchases: SupplierPurchaseRecord[];
}): FullBackupPayload {
  return {
    app: 'ProAirsolutions',
    version: 3,
    exportedAt: new Date().toISOString(),
    business: params.business,
    tickets: stripMeta(params.tickets) as ServiceTicketData[],
    inventory: stripMeta(params.inventory) as InventoryItemData[],
    expenses: stripMeta(params.expenses) as ExpenseEntryData[],
    quotes: stripMeta(params.quotes) as QuoteData[],
    contracts: stripMeta(params.contracts) as MaintenanceContractData[],
    appointments: stripMeta(params.appointments) as AppointmentData[],
    suppliers: stripMeta(params.suppliers) as SupplierData[],
    supplierPurchases: stripMeta(params.supplierPurchases) as SupplierPurchaseData[],
  };
}

export function parseFullBackupPayload(raw: unknown): FullBackupPayload | null {
  if (Array.isArray(raw)) {
    return {
      app: 'ProAirsolutions',
      version: 1,
      exportedAt: new Date().toISOString(),
      tickets: raw as ServiceTicketData[],
      inventory: [],
      expenses: [],
      quotes: [],
      contracts: [],
      appointments: [],
      suppliers: [],
      supplierPurchases: [],
    };
  }
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<FullBackupPayload>;
  if (!Array.isArray(obj.tickets)) return null;
  return {
    app: typeof obj.app === 'string' ? obj.app : 'ProAirsolutions',
    version: typeof obj.version === 'number' ? obj.version : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    business: obj.business && typeof obj.business === 'object' ? obj.business : undefined,
    tickets: obj.tickets,
    inventory: Array.isArray(obj.inventory) ? obj.inventory : [],
    expenses: Array.isArray(obj.expenses) ? obj.expenses : [],
    quotes: Array.isArray(obj.quotes) ? obj.quotes : [],
    contracts: Array.isArray(obj.contracts) ? obj.contracts : [],
    appointments: Array.isArray(obj.appointments) ? obj.appointments : [],
    suppliers: Array.isArray(obj.suppliers) ? obj.suppliers : [],
    supplierPurchases: Array.isArray(obj.supplierPurchases) ? obj.supplierPurchases : [],
  };
}

export function buildBackupFileName(date: Date = new Date(), withTime = false): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  if (!withTime) {
    return `proairsolutions-backup-${y}-${m}-${d}.json`;
  }
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `proairsolutions-backup-${y}-${m}-${d}-${hh}${mm}.json`;
}

export function formatBackupFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function countBackupRecords(payload: FullBackupPayload): number {
  return (
    payload.tickets.length +
    payload.inventory.length +
    payload.expenses.length +
    payload.quotes.length +
    payload.contracts.length +
    payload.appointments.length +
    payload.suppliers.length +
    payload.supplierPurchases.length
  );
}

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let message = `Google Drive request failed (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        message = errJson.error.message;
      }
    } catch {
      // ignore body parse failure
    }
    throw new DriveApiError(message, res.status);
  }
  return res;
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function findOrCreateBackupFolder(token: string): Promise<string> {
  const q = `name = '${escapeDriveQueryValue(DRIVE_BACKUP_FOLDER_NAME)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const searchUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=10&spaces=drive`;
  const searchRes = await driveFetch(searchUrl, token);
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await driveFetch(`${DRIVE_API_BASE}/files`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: DRIVE_BACKUP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function listDriveBackups(token: string): Promise<DriveBackupFile[]> {
  const folderId = await findOrCreateBackupFolder(token);
  const q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&orderBy=modifiedTime%20desc&fields=files(id,name,mimeType,modifiedTime,size,description)&pageSize=50&spaces=drive`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType?: string;
      modifiedTime?: string;
      size?: string;
      description?: string;
    }>;
  };
  return (data.files ?? [])
    .filter((f) => f.mimeType === 'application/json' || f.name.toLowerCase().endsWith('.json'))
    .map((f) => ({
      id: f.id,
      name: f.name,
      modifiedTime: f.modifiedTime ?? '',
      size: Number(f.size ?? 0),
      description: f.description,
    }));
}

export async function uploadDriveBackup(
  token: string,
  payload: FullBackupPayload,
  options?: { existingFileId?: string; fileName?: string },
): Promise<DriveBackupFile> {
  const fileName = options?.fileName ?? buildBackupFileName(new Date(), true);
  const description = `ProAirsolutions backup v${payload.version} (${payload.tickets.length} fiches, ${payload.inventory.length} stock, ${payload.expenses.length} depenses, ${payload.suppliers.length} fournisseurs)`;

  const metadata: Record<string, unknown> = {
    name: fileName,
    description,
    mimeType: 'application/json',
  };

  let endpoint: string;
  let method: 'POST' | 'PATCH';
  if (options?.existingFileId) {
    endpoint = `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(options.existingFileId)}?uploadType=multipart&fields=id,name,modifiedTime,size,description`;
    method = 'PATCH';
  } else {
    const folderId = await findOrCreateBackupFolder(token);
    metadata.parents = [folderId];
    endpoint = `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,modifiedTime,size,description`;
    method = 'POST';
  }

  const boundary = `proair_boundary_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const jsonContent = JSON.stringify(payload, null, 2);
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(endpoint, token, {
    method,
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  const saved = (await res.json()) as {
    id: string;
    name: string;
    modifiedTime?: string;
    size?: string;
    description?: string;
  };
  return {
    id: saved.id,
    name: saved.name,
    modifiedTime: saved.modifiedTime ?? new Date().toISOString(),
    size: Number(saved.size ?? jsonContent.length),
    description: saved.description,
  };
}

export async function downloadDriveBackup(
  token: string,
  fileId: string,
): Promise<FullBackupPayload> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    token,
  );
  const text = (await res.text()).replace(/^\uFEFF/, '');
  const json = JSON.parse(text) as unknown;
  const parsed = parseFullBackupPayload(json);
  if (!parsed) {
    throw new Error('Invalid backup format.');
  }
  return parsed;
}

export async function deleteDriveBackup(token: string, fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, token, {
    method: 'DELETE',
  });
}
