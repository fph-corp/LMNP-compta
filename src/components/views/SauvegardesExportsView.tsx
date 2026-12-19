import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileDown,
  HardDriveDownload,
  Upload,
  Printer,
  RotateCcw,
  CalendarPlus,
  CheckCircle2,
  AlertTriangle,
  Archive,
  FolderArchive,
  RefreshCw,
} from 'lucide-react';
import type { EtatApplication, SauvegardeHistorique } from '../../types/lmnp';
import { generateJournalEntries } from '../../engine/accounting';
import { generateFecContent, getFecFilename, validateFecIntegrity } from '../../engine/fec';
import { formatEurosFromCents } from '../../engine/money';
import {
  createSnapshotBackup,
  downloadTextFile,
  isTauriRuntime,
  listSnapshotBackups,
  restoreSnapshotBackup,
} from '../../utils/storage';
import { listAllAttachmentPaths } from '../../utils/attachments';
import {
  exportCompleteArchiveZip,
  restoreCompleteArchiveZip,
} from '../../utils/zipBackup';
import {
  APP_VERSION,
  type UpdateCheckResult,
  type UpdaterPrefs,
} from '../../utils/updater';
import {
  ConfirmDialog,
  InlineNotice,
  PageHeader,
  Panel,
  buttonDangerClass,
  buttonPrimaryClass,
  buttonSecondaryClass,
} from '../ui/SectionPrimitives';

interface SauvegardesExportsViewProps {
  state: EtatApplication;
  nbBloquants: number;
  onReplaceState: (next: EtatApplication) => void;
  onRolloverNextYear: (exerciceACloturer: number) => void;
  onResetEmpty: () => void;
  updaterPrefs: UpdaterPrefs;
  checkingUpdate: boolean;
  lastUpdateResult: UpdateCheckResult | null;
  onUpdatePrefs: (next: UpdaterPrefs) => void;
  onCheckUpdates: () => Promise<void> | void;
}

export function SauvegardesExportsView({
  state,
  nbBloquants,
  onReplaceState,
  onRolloverNextYear,
  onResetEmpty,
  updaterPrefs,
  checkingUpdate,
  lastUpdateResult,
  onUpdatePrefs,
  onCheckUpdates,
}: SauvegardesExportsViewProps) {
  const ex = state.exerciceSelectionne;
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const restoreZipInputRef = useRef<HTMLInputElement>(null);
  const [backups, setBackups] = useState<SauvegardeHistorique[]>(() => listSnapshotBackups());
  const [attachmentCount, setAttachmentCount] = useState<number>(0);
  const [busyZip, setBusyZip] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [showRolloverConfirm, setShowRolloverConfirm] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showFecPreview, setShowFecPreview] = useState(false);

  useEffect(() => {
    let active = true;
    void listAllAttachmentPaths().then((paths) => {
      if (active) setAttachmentCount(paths.length);
    });
    return () => {
      active = false;
    };
  }, [state]);

  const entries = useMemo(() => generateJournalEntries(state, ex), [state, ex]);
  const fecContent = useMemo(() => generateFecContent(entries), [entries]);
  const fecFilename = useMemo(
    () => getFecFilename(state.entite?.siret || '', ex),
    [state.entite?.siret, ex]
  );
  const fecCheck = useMemo(() => validateFecIntegrity(fecContent), [fecContent]);

  const handleExportFec = async () => {
    const savedPath = await downloadTextFile(fecFilename, fecContent, 'text/plain;charset=utf-8');
    setFeedback({
      tone: 'success',
      text: savedPath
        ? `FEC réglementaire enregistré sur le disque : ${savedPath}`
        : `FEC réglementaire généré et téléchargé : ${fecFilename} (${fecCheck.rowCount} lignes, 18 colonnes).`,
    });
  };

  const handleExportZipArchive = async () => {
    setBusyZip(true);
    try {
      const res = await exportCompleteArchiveZip(state);
      const sizeKb = (res.sizeBytes / 1024).toFixed(1);
      setFeedback({
        tone: 'success',
        text: `Archive complète exportée : ${res.filename} (${res.nbAttachments} pièce(s), ${res.nbFecFiles} FEC, ${sizeKb} Ko).`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Échec de création de l’archive .zip.',
      });
    } finally {
      setBusyZip(false);
    }
  };

  const handleRestoreZipFile = async (file: File) => {
    setBusyZip(true);
    try {
      const { state: restoredState, nbAttachmentsRestored } = await restoreCompleteArchiveZip(file);
      onReplaceState(restoredState);
      const refreshedPaths = await listAllAttachmentPaths();
      setAttachmentCount(refreshedPaths.length);
      setFeedback({
        tone: 'success',
        text: `Archive « ${file.name} » restaurée (${nbAttachmentsRestored} pièce(s) justificative(s) réintégrée(s)).`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Impossible de lire l’archive .zip.',
      });
    } finally {
      setBusyZip(false);
    }
  };

  const handleExportJsonBackup = async () => {
    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const filename = `LMNP_Studio_Sauvegarde_${dateStamp}.json`;
    const payload = JSON.stringify(state, null, 2);
    const savedPath = await downloadTextFile(filename, payload, 'application/json;charset=utf-8');
    setBackups(createSnapshotBackup(state, `Export ${filename}`));
    setFeedback({
      tone: 'success',
      text: savedPath
        ? `Sauvegarde complète enregistrée : ${savedPath}`
        : `Sauvegarde complète téléchargée (${filename}). Conservez une copie externe pendant au moins 6 ans.`,
    });
  };

  const handleCreateSnapshot = () => {
    const next = createSnapshotBackup(state);
    setBackups(next);
    setFeedback({
      tone: 'success',
      text: 'Instantané horodaté enregistré localement.',
    });
  };

  const handleRestoreFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as EtatApplication;
      if (!parsed || typeof parsed !== 'object' || !('versionSchema' in parsed)) {
        throw new Error('Format de sauvegarde LMNP Studio invalide.');
      }
      onReplaceState(parsed);
      setFeedback({
        tone: 'success',
        text: `Sauvegarde « ${file.name} » restaurée avec succès.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Impossible de lire le fichier JSON.',
      });
    }
  };

  const handleRestoreSnapshot = (id: string) => {
    const restored = restoreSnapshotBackup(id);
    if (!restored) {
      setFeedback({ tone: 'error', text: 'Instantané introuvable.' });
      return;
    }
    onReplaceState(restored);
    setFeedback({ tone: 'success', text: 'Instantané local restauré.' });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Outils"
        title="Sauvegardes, Exports & Clôture"
        description="Export FEC conforme à l’article A.47 A-1 du LPF, archive complète (.zip avec pièces justificatives), sauvegardes locales (6 ans) et bascule N → N+1."
      />

      {feedback && <InlineNotice tone={feedback.tone}>{feedback.text}</InlineNotice>}

      {/* Export FEC réglementaire */}
      <Panel
        title="Export FEC réglementaire (Article A.47 A-1 du LPF)"
        subtitle={`Fichier texte tabulé UTF-8 · 18 colonnes obligatoires · Nom : ${fecFilename}`}
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowFecPreview((v) => !v)}
              className={buttonSecondaryClass}
            >
              {showFecPreview ? 'Masquer l’aperçu' : 'Aperçu des lignes'}
            </button>
            <button type="button" onClick={() => void handleExportFec()} className={buttonPrimaryClass}>
              <FileDown className="h-4 w-4" />
              Exporter le FEC (.txt)
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <p className="text-xs text-slate-500">Colonnes</p>
            <p className="mt-0.5 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {fecCheck.columnCount} / 18
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <p className="text-xs text-slate-500">Lignes d’écritures</p>
            <p className="mt-0.5 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {fecCheck.rowCount}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <p className="text-xs text-slate-500">Total Débit</p>
            <p className="mt-0.5 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {formatEurosFromCents(fecCheck.totalDebitCents)}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <p className="text-xs text-slate-500">Total Crédit</p>
            <p
              className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${
                fecCheck.isBalanced ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatEurosFromCents(fecCheck.totalCreditCents)}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 text-xs">
          {fecCheck.valid ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Structure FEC conforme (numérotation séquentielle sans rupture, équilibré au centime près).
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-medium text-red-700">
              <AlertTriangle className="h-4 w-4" />
              {fecCheck.errors.join(' ')}
            </span>
          )}
        </div>

        {showFecPreview && (
          <div className="mt-4 space-y-1.5">
            <p className="text-xs text-slate-500">
              Aperçu des 25 premières lignes (séparateur tabulation UTF-8 ; dans Excel ou LibreOffice Calc, choisir « Tabulation »).
            </p>
            <pre className="max-h-64 overflow-auto rounded-md border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
              {fecContent.split('\n').slice(0, 25).join('\n')}
            </pre>
          </div>
        )}
      </Panel>

      {/* Bascule N -> N+1 */}
      <Panel
        title={`Clôture de l’exercice ${ex} & ouverture ${ex + 1}`}
        subtitle="Génère automatiquement les à-nouveaux, reporte le plan d’amortissement, les emprunts, le solde des déficits (10 ans) et les ARD (illimité)."
        actions={
          <button
            type="button"
            disabled={nbBloquants > 0}
            onClick={() => setShowRolloverConfirm(true)}
            className={buttonPrimaryClass}
          >
            <CalendarPlus className="h-4 w-4" />
            Clôturer {ex} et ouvrir {ex + 1}
          </button>
        }
      >
        {nbBloquants > 0 ? (
          <InlineNotice tone="warning">
            Corrigez d’abord les {nbBloquants} contrôle(s) bloquant(s) dans Calcul & Liasse EFI avant de clôturer l’exercice {ex}.
          </InlineNotice>
        ) : (
          <p className="text-sm text-slate-600">
            L’exercice {ex} reste consultable en archive dans le sélecteur d’année en bas de la barre latérale.
          </p>
        )}

        {state.exercicesClotures.length > 0 && (
          <div className="mt-4 overflow-x-auto border-t border-slate-100 pt-4">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Exercice clôturé</th>
                  <th className="py-1.5 pr-3 font-medium">Date</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Résultat fiscal</th>
                  <th className="py-1.5 pr-3 text-right font-medium">ARD reportés</th>
                  <th className="py-1.5 text-right font-medium">Déficits reportés</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.exercicesClotures.map((c) => (
                  <tr key={c.exercice}>
                    <td className="py-2 pr-3 font-mono font-semibold tabular-nums">{c.exercice}</td>
                    <td className="py-2 pr-3 font-mono tabular-nums">{c.dateCloture}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">
                      {formatEurosFromCents(c.resultatFiscalNetCents)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">
                      {formatEurosFromCents(c.ardFinCents)}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums">
                      {formatEurosFromCents(c.deficitsFinCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Archive complète .zip (JSON + justificatifs/ + FEC) */}
      <Panel
        title="Archive complète portable (.zip)"
        subtitle={`Inclut lmnp_data.json, l’arborescence justificatifs/ (${attachmentCount} fichier(s) localisé(s)) et les FEC réglementaires (.txt).`}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={restoreZipInputRef}
              type="file"
              accept=".zip,application/zip"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleRestoreZipFile(file);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              disabled={busyZip}
              onClick={() => restoreZipInputRef.current?.click()}
              className={buttonSecondaryClass}
            >
              <FolderArchive className="h-4 w-4" />
              Restaurer une archive (.zip)
            </button>
            <button
              type="button"
              disabled={busyZip}
              onClick={() => void handleExportZipArchive()}
              className={buttonPrimaryClass}
            >
              <Archive className="h-4 w-4" />
              {busyZip ? 'Création en cours…' : 'Exporter l’archive complète (.zip)'}
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <p className="text-xs text-slate-500">Base structurée</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
              lmnp_data.json
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <p className="text-xs text-slate-500">Pièces justificatives</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {attachmentCount} fichier(s)
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <p className="text-xs text-slate-500">Exercices archivés (FEC)</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {new Set([...state.exercicesOuverts, ...state.exercicesClotures.map((c) => c.exercice)]).size} exercice(s)
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Recommandé pour l’archivage réglementaire de 6 ans minimum sur disque dur externe ou cloud personnel chiffré : les binaires restent hors de la base JSON.
        </p>
      </Panel>

      {/* Sauvegarde JSON & Impression PDF */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel
          title="Sauvegarde locale & Restauration (.json)"
          subtitle={
            isTauriRuntime()
              ? 'Exécution Desktop Tauri détectée : sauvegarde automatique quotidienne sur votre disque.'
              : 'Conservation réglementaire de 6 ans minimum : exportez régulièrement une copie .json.'
          }
        >
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void handleExportJsonBackup()}
              className={buttonPrimaryClass}
            >
              <HardDriveDownload className="h-4 w-4" />
              Télécharger sauvegarde .json
            </button>
            <button type="button" onClick={handleCreateSnapshot} className={buttonSecondaryClass}>
              Créer un instantané local
            </button>
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleRestoreFile(file);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              className={buttonSecondaryClass}
            >
              <Upload className="h-4 w-4" />
              Restaurer un fichier .json
            </button>
          </div>

          {backups.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100 pt-3 text-xs">
              {backups.slice(0, 6).map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-800">{b.label}</p>
                    <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                      Exercice {b.exerciceActif} · {(b.tailleOctets / 1024).toFixed(1)} Ko
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestoreSnapshot(b.id)}
                    className="shrink-0 text-xs font-medium text-blue-700 hover:underline"
                  >
                    Restaurer
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Dossier imprimable & Réinitialisation"
          subtitle="Export PDF via l’impression système ou remise à zéro complète de la base locale"
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Utilisez le bouton ci-dessous pour générer un PDF propre de votre synthèse fiscale ou de la liasse EFI (format A4).
            </p>
            <button type="button" onClick={() => window.print()} className={buttonSecondaryClass}>
              <Printer className="h-4 w-4" />
              Imprimer / Enregistrer en PDF
            </button>

            <div className="border-t border-slate-100 pt-4">
              <p className="mb-2 text-xs text-slate-500">
                Zone sensible : efface toutes les données locales pour repartir d’une base vierge.
              </p>
              <button
                type="button"
                onClick={() => setShowResetConfirm(true)}
                className={buttonDangerClass}
              >
                <RotateCcw className="h-4 w-4" />
                Réinitialiser la base vierge
              </button>
            </div>
          </div>
        </Panel>
      </div>

      {/* Mises à jour de l’application */}
      <Panel
        title="Mises à jour de l’application"
        subtitle={`Version installée : v${APP_VERSION} · Aucun téléchargement ni installation sans votre validation explicite.`}
        actions={
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={() => {
              onUpdatePrefs({ ...updaterPrefs, skippedVersion: null });
              void onCheckUpdates();
            }}
            className={buttonPrimaryClass}
          >
            <RefreshCw className={`h-4 w-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? 'Vérification…' : 'Vérifier maintenant'}
          </button>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
          <label className="flex cursor-pointer items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={updaterPrefs.autoCheck}
              onChange={(e) =>
                onUpdatePrefs({ ...updaterPrefs, autoCheck: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300 text-blue-700"
            />
            Vérifier automatiquement au démarrage
          </label>
          <p className="text-[11px] text-slate-500">
            Dernière vérification :{' '}
            <span className="font-mono tabular-nums">
              {updaterPrefs.lastCheckedIso
                ? new Date(updaterPrefs.lastCheckedIso).toLocaleString('fr-FR', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })
                : 'jamais'}
            </span>
          </p>
        </div>

        {lastUpdateResult && (
          <div className="mt-4">
            <InlineNotice
              tone={
                lastUpdateResult.status === 'available'
                  ? 'info'
                  : lastUpdateResult.status === 'up_to_date'
                  ? 'success'
                  : lastUpdateResult.status === 'error'
                  ? 'error'
                  : 'warning'
              }
            >
              {lastUpdateResult.message}
            </InlineNotice>
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={showRolloverConfirm}
        title={`Clôturer ${ex} et ouvrir ${ex + 1} ?`}
        message={`Les amortissements cumulés, le solde bancaire, les ARD et les déficits reportables seront reportés automatiquement vers l’exercice ${ex + 1}.`}
        confirmLabel={`Ouvrir ${ex + 1}`}
        onCancel={() => setShowRolloverConfirm(false)}
        onConfirm={() => {
          onRolloverNextYear(ex);
          setShowRolloverConfirm(false);
          setFeedback({
            tone: 'success',
            text: `Exercice ${ex} clôturé et archivé. L’exercice ${ex + 1} est ouvert avec tous vos reports.`,
          });
        }}
      />

      <ConfirmDialog
        open={showResetConfirm}
        title="Réinitialiser toutes les données locales ?"
        message="Cette action vide intégralement votre dossier, vos biens, emprunts et écritures. Téléchargez une sauvegarde .json avant de continuer si nécessaire."
        confirmLabel="Tout effacer"
        destructive
        onCancel={() => setShowResetConfirm(false)}
        onConfirm={() => {
          onResetEmpty();
          setShowResetConfirm(false);
        }}
      />
    </div>
  );
}
