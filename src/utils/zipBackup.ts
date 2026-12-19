/**
 * Sauvegarde et restauration complète du dossier LMNP Studio au format .zip :
 * - lmnp_data.json (base de données légère sans binaires)
 * - justificatifs/{ANNEE}/... (arborescence complète des pièces)
 * - fec/{SIREN}FEC{YYYYMMDD}.txt (exports FEC réglementaires de chaque exercice)
 */

import JSZip from 'jszip';
import type { EtatApplication } from '../types/lmnp';
import { generateJournalEntries } from '../engine/accounting';
import { generateFecContent, getFecFilename } from '../engine/fec';
import {
  listAllAttachmentPaths,
  readAttachmentBytes,
  writeRawAttachment,
} from './attachments';

export interface ArchiveExportResult {
  filename: string;
  nbAttachments: number;
  nbFecFiles: number;
  sizeBytes: number;
}

/** Génère et télécharge l'archive complète .zip du dossier. */
export async function exportCompleteArchiveZip(
  state: EtatApplication
): Promise<ArchiveExportResult> {
  const zip = new JSZip();

  // 1. Base de données JSON (légère, sans binaires)
  zip.file('lmnp_data.json', JSON.stringify(state, null, 2));

  // 2. Tous les justificatifs présents sur disque / IndexedDB
  const paths = await listAllAttachmentPaths();
  let nbAttachments = 0;
  for (const relPath of paths) {
    const fileData = await readAttachmentBytes(relPath);
    if (fileData) {
      zip.file(relPath, fileData.bytes);
      nbAttachments += 1;
    }
  }

  // 3. Fichiers FEC réglementaires de tous les exercices ouverts & clôturés
  const allYears = Array.from(
    new Set([
      ...state.exercicesOuverts,
      ...state.exercicesClotures.map((c) => c.exercice),
    ])
  ).sort((a, b) => a - b);

  let nbFecFiles = 0;
  for (const yr of allYears) {
    const entries = generateJournalEntries(state, yr);
    if (entries.length === 0) continue;
    const content = generateFecContent(entries);
    const fecName = getFecFilename(state.entite?.siret || '', yr);
    zip.file(`fec/${fecName}`, content);
    nbFecFiles += 1;
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `LMNP_Studio_Archive_${dateStamp}.zip`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);

  return {
    filename,
    nbAttachments,
    nbFecFiles,
    sizeBytes: blob.size,
  };
}

/** Restaure une archive complète .zip (base JSON + toute l'arborescence justificatifs/). */
export async function restoreCompleteArchiveZip(
  file: File
): Promise<{ state: EtatApplication; nbAttachmentsRestored: number }> {
  const zip = await JSZip.loadAsync(file);
  const dbEntry = zip.file('lmnp_data.json');
  if (!dbEntry) {
    throw new Error('Archive invalide : fichier lmnp_data.json introuvable.');
  }

  const rawJson = await dbEntry.async('text');
  const parsed = JSON.parse(rawJson) as EtatApplication;
  if (!parsed || typeof parsed !== 'object' || !('versionSchema' in parsed)) {
    throw new Error('Format de base lmnp_data.json non reconnu.');
  }

  // Restaurer chaque fichier de justificatifs/
  let nbAttachmentsRestored = 0;
  const attachmentEntries = Object.keys(zip.files).filter(
    (name) => name.startsWith('justificatifs/') && !zip.files[name].dir && !name.includes('..')
  );

  for (const relPath of attachmentEntries) {
    const entry = zip.files[relPath];
    const bytes = await entry.async('uint8array');
    await writeRawAttachment(relPath, bytes);
    nbAttachmentsRestored += 1;
  }

  return { state: parsed, nbAttachmentsRestored };
}
