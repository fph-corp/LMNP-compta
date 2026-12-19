import React, { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  downloadAndInstallSignedUpdate,
  formatBytes,
  openVerifiedGithubUrl,
  validateGithubDownloadUrl,
  type AvailableUpdateInfo,
  type UpdateDownloadProgress,
} from '../utils/updater';
import { isTauriRuntime } from '../utils/storage';
import {
  InlineNotice,
  buttonPrimaryClass,
  buttonSecondaryClass,
} from './ui/SectionPrimitives';

interface UpdateModalProps {
  open: boolean;
  currentVersion: string;
  update: AvailableUpdateInfo | null;
  onClose: () => void;
  onSkipVersion: (version: string) => void;
}

export function UpdateModal({
  open,
  currentVersion,
  update,
  onClose,
  onSkipVersion,
}: UpdateModalProps) {
  const [progress, setProgress] = useState<UpdateDownloadProgress | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setProgress(null);
      setError('');
    }
  }, [open]);

  useEffect(() => {
    if (!open || progress) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, progress, onClose]);

  if (!open || !update) return null;

  const isBusy = Boolean(progress);
  const safeDownloadUrl = update.downloadUrl
    ? validateGithubDownloadUrl(update.downloadUrl)
    : null;
  const safeReleaseUrl =
    validateGithubDownloadUrl(update.releasePageUrl) || safeDownloadUrl;

  const formattedDate = update.date
    ? (() => {
        const d = new Date(update.date);
        return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('fr-FR');
      })()
    : null;

  const handleConfirmSignedInstall = async () => {
    setError('');
    try {
      await downloadAndInstallSignedUpdate((next) => setProgress(next));
    } catch (err) {
      setProgress(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Le téléchargement ou la vérification de signature de la mise à jour a échoué.'
      );
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-modal-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-2xl">
        {/* En-tête */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-blue-700">
              Nouvelle version disponible
            </p>
            <h2
              id="update-modal-title"
              className="mt-1 text-lg font-semibold text-slate-900"
            >
              LMNP Studio{' '}
              <span className="font-mono text-slate-500">v{currentVersion}</span>
              {' → '}
              <span className="font-mono text-blue-700">v{update.version}</span>
            </h2>
            {formattedDate && (
              <p className="mt-0.5 text-xs text-slate-500">
                Publiée le {formattedDate}
                {update.assetSizeBytes ? ` · ${formatBytes(update.assetSizeBytes)}` : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Fermer la fenêtre de mise à jour"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Contenu */}
        <div className="space-y-4 px-6 py-5">
          <div className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <p>
              {update.mode === 'tauri_signed'
                ? 'Mise à jour automatique signée : l’intégrité de l’exécutable est vérifiée cryptographiquement avant installation. Vos données locales et justificatifs restent intacts.'
                : 'Téléchargement officiel sécurisé (lien HTTPS vérifié). Vos données locales et justificatifs sont conservés lors de la mise à jour.'}
            </p>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-700">
              Notes de version
            </p>
            <div className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">
              {update.notes}
            </div>
          </div>

          {progress && (
            <div className="space-y-2 rounded-md border border-blue-200 bg-blue-50/60 p-3.5">
              <div className="flex items-center justify-between text-xs font-medium text-blue-900">
                <span className="inline-flex items-center gap-1.5">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  {progress.phase === 'downloading'
                    ? 'Téléchargement en cours…'
                    : progress.phase === 'installing'
                    ? 'Vérification et installation…'
                    : 'Redémarrage de LMNP Studio…'}
                </span>
                <span className="font-mono tabular-nums">
                  {progress.percent !== null ? `${progress.percent} %` : formatBytes(progress.downloadedBytes)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-blue-100">
                <div
                  className="h-full rounded-full bg-blue-700 transition-all duration-200"
                  style={{ width: `${progress.percent ?? 35}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <InlineNotice tone="error" title="Échec de la mise à jour">
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {error}
              </span>
            </InlineNotice>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onSkipVersion(update.version)}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 disabled:opacity-40"
          >
            Ignorer cette version
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className={buttonSecondaryClass}
            >
              Plus tard
            </button>

            {update.mode === 'tauri_signed' ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleConfirmSignedInstall()}
                className={buttonPrimaryClass}
              >
                <Download className="h-4 w-4" />
                {isBusy ? 'Installation…' : 'Télécharger et installer'}
              </button>
            ) : isTauriRuntime() && safeDownloadUrl ? (
              <button
                type="button"
                onClick={() => {
                  void openVerifiedGithubUrl(safeDownloadUrl);
                  onClose();
                }}
                className={buttonPrimaryClass}
              >
                <Download className="h-4 w-4" />
                Télécharger la mise à jour
              </button>
            ) : safeReleaseUrl ? (
              <a
                href={safeDownloadUrl || safeReleaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className={buttonPrimaryClass}
              >
                <ExternalLink className="h-4 w-4" />
                Télécharger la mise à jour
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
