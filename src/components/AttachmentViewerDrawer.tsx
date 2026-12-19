import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ExternalLink,
  Download,
  Upload,
  Trash2,
  FileText,
  Image as ImageIcon,
} from 'lucide-react';
import {
  downloadAttachmentFile,
  openAttachmentWithSystem,
  readAttachmentObjectUrl,
} from '../utils/attachments';
import {
  buttonDangerClass,
  buttonPrimaryClass,
  buttonSecondaryClass,
} from './ui/SectionPrimitives';

export interface ActiveAttachmentView {
  title: string;
  subtitle?: string;
  attachmentPath: string;
  attachmentName?: string;
  pieceRef?: string;
  onReplace: (file: File) => Promise<void> | void;
  onDelete: () => Promise<void> | void;
}

interface AttachmentViewerDrawerProps {
  item: ActiveAttachmentView | null;
  onClose: () => void;
}

export function AttachmentViewerDrawer({
  item,
  onClose,
}: AttachmentViewerDrawerProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const replaceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    let currentUrl: string | null = null;

    if (!item) {
      setObjectUrl(null);
      setMimeType('');
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    void readAttachmentObjectUrl(item.attachmentPath)
      .then((res) => {
        if (!active) {
          if (res?.url) URL.revokeObjectURL(res.url);
          return;
        }
        if (!res) {
          setError('Le fichier est introuvable dans le stockage local (disque ou navigateur).');
          setObjectUrl(null);
        } else {
          currentUrl = res.url;
          setObjectUrl(res.url);
          setMimeType(res.mimeType);
        }
      })
      .catch(() => {
        if (active) setError('Impossible de charger l’aperçu de la pièce justificative.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [item?.attachmentPath]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const isPdf = mimeType === 'application/pdf' || item.attachmentPath.toLowerCase().endsWith('.pdf');
  const isImage = mimeType.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(item.attachmentPath);

  return (
    <div className="no-print fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Visionneuse de pièce justificative">
      <div
        className="fixed inset-0 bg-slate-900/45 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-3xl flex-col border-l border-slate-200 bg-white shadow-2xl">
        {/* En-tête */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              {isPdf ? (
                <FileText className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
              ) : (
                <ImageIcon className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              )}
              <span>Pièce justificative</span>
              {item.pieceRef && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-600">{item.pieceRef}</span>
                </>
              )}
            </div>
            <h2 className="mt-1 truncate text-base font-semibold text-slate-900">
              {item.title}
            </h2>
            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
              {item.attachmentPath}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la visionneuse"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Barre d'actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void openAttachmentWithSystem(item.attachmentPath)}
              className={`${buttonPrimaryClass} whitespace-nowrap`}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Ouvrir avec le lecteur système
            </button>
            <button
              type="button"
              onClick={() => void downloadAttachmentFile(item.attachmentPath)}
              className={`${buttonSecondaryClass} whitespace-nowrap`}
            >
              <Download className="h-3.5 w-3.5" />
              Télécharger
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={replaceInputRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void item.onReplace(file);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => replaceInputRef.current?.click()}
              className={`${buttonSecondaryClass} whitespace-nowrap`}
            >
              <Upload className="h-3.5 w-3.5" />
              Remplacer
            </button>
            <button
              type="button"
              onClick={() => void item.onDelete()}
              className={`${buttonDangerClass} whitespace-nowrap`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Supprimer
            </button>
          </div>
        </div>

        {/* Zone d'aperçu */}
        <div className="flex-1 overflow-auto bg-slate-100 p-4">
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-500">
              Chargement de l’aperçu…
            </div>
          ) : error ? (
            <div className="flex h-full flex-col items-center justify-center rounded-md border border-dashed border-red-200 bg-white p-6 text-center">
              <p className="text-sm font-medium text-red-800">{error}</p>
              <p className="mt-1 text-xs text-slate-500">
                Vous pouvez rattacher à nouveau le fichier avec le bouton « Remplacer ».
              </p>
            </div>
          ) : objectUrl && isPdf ? (
            <iframe
              src={objectUrl}
              title={item.attachmentName || item.title}
              className="h-full min-h-[540px] w-full rounded-md border border-slate-200 bg-white"
            />
          ) : objectUrl && isImage ? (
            <div className="flex min-h-full items-center justify-center rounded-md border border-slate-200 bg-white p-3">
              <img
                src={objectUrl}
                alt={item.attachmentName || item.title}
                className="max-h-[75vh] max-w-full rounded object-contain"
              />
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center rounded-md border border-slate-200 bg-white p-6 text-center">
              <p className="text-sm font-medium text-slate-800">
                Aperçu direct non disponible pour ce format.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Utilisez « Ouvrir avec le lecteur système » ou « Télécharger » pour consulter le document.
              </p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
