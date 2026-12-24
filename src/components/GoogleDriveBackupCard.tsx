import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  CloudUpload,
  FolderArchive,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  clearDriveAccessToken,
  getDriveAccessToken,
  getFriendlyWriteErrorMessage,
  requestGoogleDriveAccessToken,
} from '../lib/firebase';
import {
  type BackupMetaState,
  getDaysSinceLastBackup,
  loadBackupMeta,
  recordBackupCompleted,
} from '../lib/backupMeta';
import {
  DRIVE_BACKUP_FOLDER_NAME,
  DriveApiError,
  type BackupRestoreCounts,
  type DriveBackupFile,
  type FullBackupPayload,
  deleteDriveBackup,
  downloadDriveBackup,
  formatBackupFileSize,
  listDriveBackups,
  uploadDriveBackup,
} from '../lib/googleDriveBackup';
import type { UiLang } from '../types';

interface GoogleDriveBackupCardProps {
  uiLang: UiLang;
  buildPayload: () => FullBackupPayload;
  onRestoreFullBackup: (payload: FullBackupPayload) => Promise<BackupRestoreCounts>;
  onStatusMessage?: (message: string) => void;
  onBackupCompleted?: (meta: BackupMetaState) => void;
}

type ConfirmActionState =
  | { type: 'overwrite'; file: DriveBackupFile }
  | { type: 'restore'; file: DriveBackupFile }
  | { type: 'delete'; file: DriveBackupFile }
  | null;

function formatDriveDate(iso: string, uiLang: UiLang): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(uiLang === 'ar' ? 'ar-DZ' : 'fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

function summarizeRestoreCounts(counts: BackupRestoreCounts, isFr: boolean): string {
  const parts: string[] = [];
  if (counts.tickets > 0) {
    parts.push(isFr ? `${counts.tickets} fiche(s)` : `${counts.tickets} بطاقة`);
  }
  if (counts.inventory > 0) {
    parts.push(isFr ? `${counts.inventory} article(s)` : `${counts.inventory} صنف مخزون`);
  }
  if (counts.expenses > 0) {
    parts.push(isFr ? `${counts.expenses} dépense(s)` : `${counts.expenses} مصروف`);
  }
  if (counts.quotes > 0) {
    parts.push(isFr ? `${counts.quotes} devis` : `${counts.quotes} عرض سعر`);
  }
  if (counts.contracts > 0) {
    parts.push(isFr ? `${counts.contracts} contrat(s)` : `${counts.contracts} عقد`);
  }
  if (counts.appointments > 0) {
    parts.push(isFr ? `${counts.appointments} RDV` : `${counts.appointments} موعد`);
  }
  if (counts.suppliers > 0) {
    parts.push(isFr ? `${counts.suppliers} fournisseur(s)` : `${counts.suppliers} مورد`);
  }
  if (counts.supplierPurchases > 0) {
    parts.push(isFr ? `${counts.supplierPurchases} achat(s)` : `${counts.supplierPurchases} فاتورة شراء`);
  }
  if (parts.length === 0) {
    return isFr
      ? 'Aucune nouvelle donnée à importer (tous les éléments existaient déjà).'
      : 'لا توجد بيانات جديدة للاستعادة (جميع العناصر موجودة بالفعل).';
  }
  return isFr
    ? `Restauré depuis Google Drive : ${parts.join(', ')}.`
    : `تمت الاستعادة من Google Drive: ${parts.join('، ')}.`;
}

export function GoogleDriveBackupCard({
  uiLang,
  buildPayload,
  onRestoreFullBackup,
  onStatusMessage,
  onBackupCompleted,
}: GoogleDriveBackupCardProps) {
  const isFr = uiLang === 'fr';
  const isOnline = useOnlineStatus();

  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getDriveAccessToken()));
  const [backups, setBackups] = useState<DriveBackupFile[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [confirmAction, setConfirmAction] = useState<ConfirmActionState>(null);
  const [lastMeta, setLastMeta] = useState<BackupMetaState>(() => loadBackupMeta());

  const handleAuthError = useCallback(() => {
    clearDriveAccessToken();
    setHasToken(false);
    setErrorMsg(
      isFr
        ? 'Session Google Drive expirée. Cliquez sur « Connecter Google Drive » pour vous reconnecter.'
        : 'انتهت جلسة Google Drive. اضغط على « ربط Google Drive » لإعادة الاتصال.',
    );
  }, [isFr]);

  const fetchBackups = useCallback(
    async (explicitToken?: string) => {
      const token = explicitToken ?? getDriveAccessToken();
      if (!token) {
        setHasToken(false);
        return;
      }
      if (!isOnline) return;
      setLoadingList(true);
      setErrorMsg('');
      try {
        const files = await listDriveBackups(token);
        setBackups(files);
        setHasToken(true);
      } catch (err) {
        if (err instanceof DriveApiError && err.status === 401) {
          handleAuthError();
        } else {
          setErrorMsg(
            isFr
              ? 'Impossible de charger la liste des sauvegardes Google Drive.'
              : 'تعذّر تحميل قائمة النسخ الاحتياطية من Google Drive.',
          );
        }
      } finally {
        setLoadingList(false);
      }
    },
    [handleAuthError, isFr, isOnline],
  );

  useEffect(() => {
    if (isOnline && getDriveAccessToken()) {
      void fetchBackups();
    }
  }, [isOnline, fetchBackups]);

  const handleConnectDrive = async () => {
    if (!isOnline) {
      setErrorMsg(
        isFr
          ? 'Connexion internet requise pour accéder à Google Drive.'
          : 'يلزم توفر الإنترنت للاتصال بـ Google Drive.',
      );
      return;
    }
    setBusyAction('connect');
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const token = await requestGoogleDriveAccessToken();
      setHasToken(true);
      await fetchBackups(token);
      setSuccessMsg(
        isFr ? 'Google Drive connecté avec succès.' : 'تم ربط Google Drive بنجاح.',
      );
    } catch {
      setErrorMsg(
        isFr
          ? 'Connexion à Google Drive annulée ou bloquée. Autorisez les pop-ups puis réessayez.'
          : 'تم إلغاء الربط بـ Google Drive أو حظر النافذة المنبثقة. حاول مرة أخرى.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateNewBackup = async () => {
    if (!isOnline) {
      setErrorMsg(
        isFr
          ? 'Hors ligne : utilisez la sauvegarde JSON locale, puis Google Drive dès le retour du réseau.'
          : 'أنت غير متصل: استخدم حفظ JSON المحلي، ثم Google Drive عند عودة الإنترنت.',
      );
      return;
    }
    const token = getDriveAccessToken();
    if (!token) {
      setHasToken(false);
      setErrorMsg(
        isFr
          ? 'Connectez Google Drive pour enregistrer une sauvegarde.'
          : 'اربط Google Drive أولاً لحفظ نسخة احتياطية.',
      );
      return;
    }
    setBusyAction('create');
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const payload = buildPayload();
      const saved = await uploadDriveBackup(token, payload);
      setBackups((prev) => [saved, ...prev.filter((f) => f.id !== saved.id)]);
      const nextMeta = recordBackupCompleted('drive');
      setLastMeta(nextMeta);
      onBackupCompleted?.(nextMeta);
      const msg = isFr
        ? `Sauvegarde enregistrée sur Google Drive : ${saved.name}`
        : `تم حفظ النسخة الاحتياطية على Google Drive: ${saved.name}`;
      setSuccessMsg(msg);
      onStatusMessage?.(msg);
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        handleAuthError();
      } else {
        setErrorMsg(
          isFr
            ? 'Échec de l’envoi de la sauvegarde vers Google Drive.'
            : 'فشل رفع النسخة الاحتياطية إلى Google Drive.',
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);

    const token = getDriveAccessToken();
    if (!token) {
      setHasToken(false);
      return;
    }
    if (!isOnline) {
      setErrorMsg(
        isFr
          ? 'Connexion internet requise pour cette action Google Drive.'
          : 'يلزم توفر الإنترنت لتنفيذ هذا الإجراء على Google Drive.',
      );
      return;
    }

    setBusyAction(`${action.type}-${action.file.id}`);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      if (action.type === 'overwrite') {
        const payload = buildPayload();
        const updated = await uploadDriveBackup(token, payload, {
          existingFileId: action.file.id,
          fileName: action.file.name,
        });
        setBackups((prev) =>
          [updated, ...prev.filter((f) => f.id !== updated.id)].sort((a, b) =>
            (b.modifiedTime || '').localeCompare(a.modifiedTime || ''),
          ),
        );
        const nextMeta = recordBackupCompleted('drive');
        setLastMeta(nextMeta);
        onBackupCompleted?.(nextMeta);
        const msg = isFr
          ? `Sauvegarde mise à jour : ${updated.name}`
          : `تم تحديث النسخة الاحتياطية: ${updated.name}`;
        setSuccessMsg(msg);
        onStatusMessage?.(msg);
      } else if (action.type === 'restore') {
        const payload = await downloadDriveBackup(token, action.file.id);
        const counts = await onRestoreFullBackup(payload);
        const msg = summarizeRestoreCounts(counts, isFr);
        setSuccessMsg(msg);
        onStatusMessage?.(msg);
      } else if (action.type === 'delete') {
        await deleteDriveBackup(token, action.file.id);
        setBackups((prev) => prev.filter((f) => f.id !== action.file.id));
        const msg = isFr
          ? `Sauvegarde supprimée de Google Drive : ${action.file.name}`
          : `تم حذف النسخة من Google Drive: ${action.file.name}`;
        setSuccessMsg(msg);
        onStatusMessage?.(msg);
      }
    } catch (err) {
      if (err instanceof DriveApiError) {
        if (err.status === 401) {
          handleAuthError();
        } else {
          setErrorMsg(
            isFr
              ? `Erreur Google Drive (${err.status}) : ${err.message}`
              : `خطأ من Google Drive (${err.status}): ${err.message}`,
          );
        }
      } else {
        setErrorMsg(getFriendlyWriteErrorMessage(err, uiLang));
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
            {isOnline ? (
              <Cloud className="w-4.5 h-4.5 text-blue-700" />
            ) : (
              <CloudOff className="w-4.5 h-4.5 text-amber-700" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">
              {isFr ? 'Sauvegarde Google Drive' : 'النسخ الاحتياطي على Google Drive'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 leading-snug">
              {isFr
                ? `Vos archives complètes sont stockées dans le dossier « ${DRIVE_BACKUP_FOLDER_NAME} » de votre compte Google.`
                : `تُحفظ جميع نسخك الكاملة داخل مجلد « ${DRIVE_BACKUP_FOLDER_NAME} » في حسابك على Google Drive.`}
            </p>
            <p className="text-[11px] font-medium text-slate-600 mt-1">
              {lastMeta.lastBackupAt ? (
                <>
                  {isFr ? 'Dernière sauvegarde : ' : 'آخر نسخة احتياطية: '}
                  <span dir="ltr" className="font-mono tabular-nums text-slate-900">
                    {formatDriveDate(lastMeta.lastBackupAt, uiLang)}
                  </span>
                  {(() => {
                    const days = getDaysSinceLastBackup(lastMeta);
                    if (days === null) return null;
                    return (
                      <span className={`ms-1.5 ${days >= lastMeta.reminderDays ? 'text-amber-700 font-semibold' : 'text-emerald-700'}`}>
                        (
                        {days === 0
                          ? isFr
                            ? "aujourd'hui"
                            : 'اليوم'
                          : isFr
                            ? `il y a ${days} j`
                            : `منذ ${days} يوم`}
                        {lastMeta.lastBackupTarget === 'drive' ? ' · Drive' : ' · JSON'})
                      </span>
                    );
                  })()}
                </>
              ) : (
                <span className="text-amber-700 font-semibold">
                  {isFr ? 'Aucune sauvegarde effectuée pour le moment.' : 'لم يتم حفظ أي نسخة احتياطية بعد.'}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!hasToken ? (
            <button
              type="button"
              disabled={!isOnline || busyAction === 'connect'}
              onClick={() => void handleConnectDrive()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-55 transition-colors whitespace-nowrap shadow-xs"
            >
              {busyAction === 'connect' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
              )}
              {isFr ? 'Connecter Google Drive' : 'ربط Google Drive'}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={!isOnline || loadingList}
                onClick={() => void fetchBackups()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-55 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
                {isFr ? 'Actualiser' : 'تحديث'}
              </button>
              <button
                type="button"
                disabled={!isOnline || busyAction !== null}
                onClick={() => void handleCreateNewBackup()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-55 transition-colors whitespace-nowrap"
              >
                {busyAction === 'create' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5" />
                )}
                {isFr ? 'Sauvegarder sur Drive' : 'حفظ نسخة على Drive'}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="p-5 space-y-4">
        {!isOnline && (
          <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span>
              {isFr
                ? 'Mode hors ligne actif : toutes vos fiches et modifications restent enregistrées localement et se synchronisent automatiquement au retour du réseau. Vous pouvez utiliser la sauvegarde JSON locale en attendant.'
                : 'أنت حالياً بدون إنترنت: جميع البطاقات والتعديلات تُحفظ محلياً وتتم مزامنتها تلقائياً عند عودة النت. يمكنك تنزيل نسخة JSON محلية في الوقت الحالي.'}
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            <span>{successMsg}</span>
          </div>
        )}

        {hasToken && (
          <div>
            {loadingList && backups.length === 0 ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                <span>{isFr ? 'Chargement des sauvegardes...' : 'جارٍ تحميل النسخ الاحتياطية...'}</span>
              </div>
            ) : backups.length === 0 ? (
              <div className="py-6 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70">
                <FolderArchive className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-700">
                  {isFr
                    ? 'Aucune sauvegarde trouvée sur Google Drive.'
                    : 'لا توجد نسخ احتياطية محفوظة على Google Drive بعد.'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isFr
                    ? 'Cliquez sur « Sauvegarder sur Drive » pour créer votre première archive cloud.'
                    : 'اضغط على « حفظ نسخة على Drive » لإنشاء أول نسخة احتياطية سحابية.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {backups.map((file) => {
                  const isBusy = busyAction?.endsWith(file.id) ?? false;
                  return (
                    <div
                      key={file.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-slate-50/60 transition-colors"
                    >
                      <div className="min-w-0">
                        <div
                          dir="ltr"
                          className="text-xs font-mono font-semibold text-slate-900 truncate rtl:text-right"
                        >
                          {file.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                          <span dir="ltr" className="font-mono tabular-nums">
                            {formatDriveDate(file.modifiedTime, uiLang)}
                          </span>
                          <span>·</span>
                          <span dir="ltr" className="font-mono tabular-nums">
                            {formatBackupFileSize(file.size)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={!isOnline || busyAction !== null}
                          onClick={() => setConfirmAction({ type: 'overwrite', file })}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                          title={isFr ? 'Remplacer par les données actuelles' : 'تحديث بهذه البيانات'}
                        >
                          <CloudUpload className="w-3.5 h-3.5" />
                          {isFr ? 'Mettre à jour' : 'تحديث'}
                        </button>
                        <button
                          type="button"
                          disabled={!isOnline || busyAction !== null}
                          onClick={() => setConfirmAction({ type: 'restore', file })}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap"
                        >
                          {isBusy && busyAction?.startsWith('restore') ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5" />
                          )}
                          {isFr ? 'Restaurer' : 'استعادة'}
                        </button>
                        <button
                          type="button"
                          disabled={!isOnline || busyAction !== null}
                          onClick={() => setConfirmAction({ type: 'delete', file })}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap"
                          aria-label={isFr ? 'Supprimer' : 'حذف'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Explicit Confirmation Modal for Overwrite / Restore / Delete */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <AlertTriangle
                  className={`w-4.5 h-4.5 shrink-0 ${
                    confirmAction.type === 'delete' ? 'text-rose-600' : 'text-amber-600'
                  }`}
                />
                <span>
                  {confirmAction.type === 'delete'
                    ? isFr
                      ? 'Supprimer la sauvegarde ?'
                      : 'حذف النسخة الاحتياطية؟'
                    : confirmAction.type === 'overwrite'
                      ? isFr
                        ? 'Remplacer cette sauvegarde ?'
                        : 'تحديث واستبدال هذه النسخة؟'
                      : isFr
                        ? 'Restaurer cette sauvegarde ?'
                        : 'استعادة هذه النسخة الاحتياطية؟'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="p-1 text-slate-500 hover:bg-slate-100 rounded-lg"
                aria-label={isFr ? 'Fermer' : 'إغلاق'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-600 leading-relaxed">
              <div
                dir="ltr"
                className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 font-mono text-slate-900 break-all rtl:text-right"
              >
                {confirmAction.file.name}
              </div>
              <p>
                {confirmAction.type === 'delete'
                  ? isFr
                    ? 'Ce fichier sera définitivement supprimé de votre Google Drive. Cette action est irréversible.'
                    : 'سيتم حذف هذا الملف نهائياً من حسابك في Google Drive ولا يمكن التراجع عن ذلك.'
                  : confirmAction.type === 'overwrite'
                    ? isFr
                      ? 'Le contenu actuel de ce fichier sur Google Drive sera remplacé par une nouvelle capture complète de vos données actuelles.'
                      : 'سيتم استبدال محتوى هذا الملف على Google Drive بنسخة جديدة كاملة من بياناتك الحالية.'
                    : isFr
                      ? 'Les fiches, articles de stock, dépenses, devis, contrats, rendez-vous et fournisseurs absents seront importés (les doublons sont automatiquement ignorés).'
                      : 'سيتم استيراد البطاقات والمخزون والمصاريف وعروض الأسعار والعقود والمواعيد والموردين غير الموجودين حالياً (مع تجاهل المكررة تلقائياً).'}
              </p>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                {isFr ? 'Annuler' : 'إلغاء'}
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className={`px-3.5 py-2 text-xs font-semibold text-white rounded-lg ${
                  confirmAction.type === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-blue-700 hover:bg-blue-800'
                }`}
              >
                {confirmAction.type === 'delete'
                  ? isFr
                    ? 'Supprimer'
                    : 'تأكيد الحذف'
                  : confirmAction.type === 'overwrite'
                    ? isFr
                      ? 'Confirmer le remplacement'
                      : 'تأكيد التحديث'
                    : isFr
                      ? 'Confirmer la restauration'
                      : 'تأكيد الاستعادة'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
