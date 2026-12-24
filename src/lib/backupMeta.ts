const BACKUP_META_KEY = 'proair_backup_meta_v1';

export type BackupTargetType = 'drive' | 'json';

export interface BackupMetaState {
  lastBackupAt: string | null;
  lastBackupTarget: BackupTargetType | null;
  reminderDays: number;
  snoozedUntil: string | null;
}

const DEFAULT_META: BackupMetaState = {
  lastBackupAt: null,
  lastBackupTarget: null,
  reminderDays: 7,
  snoozedUntil: null,
};

export function loadBackupMeta(): BackupMetaState {
  try {
    if (typeof window === 'undefined') return DEFAULT_META;
    const raw = window.localStorage.getItem(BACKUP_META_KEY);
    if (!raw) return DEFAULT_META;
    const parsed = JSON.parse(raw) as Partial<BackupMetaState>;
    return {
      lastBackupAt: typeof parsed.lastBackupAt === 'string' ? parsed.lastBackupAt : null,
      lastBackupTarget:
        parsed.lastBackupTarget === 'drive' || parsed.lastBackupTarget === 'json'
          ? parsed.lastBackupTarget
          : null,
      reminderDays:
        typeof parsed.reminderDays === 'number' && parsed.reminderDays >= 1 && parsed.reminderDays <= 90
          ? Math.round(parsed.reminderDays)
          : 7,
      snoozedUntil: typeof parsed.snoozedUntil === 'string' ? parsed.snoozedUntil : null,
    };
  } catch {
    return DEFAULT_META;
  }
}

export function saveBackupMeta(next: BackupMetaState): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(BACKUP_META_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function recordBackupCompleted(target: BackupTargetType): BackupMetaState {
  const current = loadBackupMeta();
  const next: BackupMetaState = {
    ...current,
    lastBackupAt: new Date().toISOString(),
    lastBackupTarget: target,
    snoozedUntil: null,
  };
  saveBackupMeta(next);
  return next;
}

export function snoozeBackupReminder(hours = 24): BackupMetaState {
  const current = loadBackupMeta();
  const next: BackupMetaState = {
    ...current,
    snoozedUntil: new Date(Date.now() + hours * 3600 * 1000).toISOString(),
  };
  saveBackupMeta(next);
  return next;
}

export function getDaysSinceLastBackup(meta: BackupMetaState): number | null {
  if (!meta.lastBackupAt) return null;
  const ts = new Date(meta.lastBackupAt).getTime();
  if (Number.isNaN(ts)) return null;
  return Math.max(0, Math.floor((Date.now() - ts) / 86400000));
}

export function shouldShowBackupReminder(meta: BackupMetaState, hasData: boolean): boolean {
  if (!hasData) return false;
  if (meta.snoozedUntil) {
    const snoozeTs = new Date(meta.snoozedUntil).getTime();
    if (!Number.isNaN(snoozeTs) && snoozeTs > Date.now()) {
      return false;
    }
  }
  const days = getDaysSinceLastBackup(meta);
  if (days === null) return true;
  return days >= meta.reminderDays;
}
