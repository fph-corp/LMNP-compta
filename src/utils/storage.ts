/**
 * Adaptateur de persistance 100 % local :
 * - En mode Desktop Tauri : écrit sur le disque local via les commandes Rust (avec sauvegarde auto horodatée ≥ 6 ans).
 * - En mode navigateur : persiste dans localStorage avec snapshots horodatés et téléchargement/import .json.
 */

import type { EtatApplication, SauvegardeHistorique } from '../types/lmnp';
import { createEmptyState } from '../engine/emptyState';

const STORAGE_KEY = 'lmnp_studio_db_v1';
const BACKUPS_KEY = 'lmnp_studio_backups_v1';
const MAX_LOCAL_BACKUPS = 20;

interface TauriInvoke {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInvoke(): TauriInvoke | null {
  const w = window as unknown as { __TAURI__?: { core?: TauriInvoke }; __TAURI_INTERNALS__?: unknown };
  if (w.__TAURI__?.core?.invoke) return w.__TAURI__.core;
  return null;
}

export function isTauriRuntime(): boolean {
  const w = window as unknown as { __TAURI_INTERNALS__?: unknown; __TAURI__?: unknown };
  return Boolean(w.__TAURI_INTERNALS__ || w.__TAURI__);
}

/** Charge l'état localement depuis Tauri (disque) ou localStorage. */
export async function loadAppState(): Promise<EtatApplication> {
  const tauri = getTauriInvoke();
  if (tauri) {
    try {
      const raw = await tauri.invoke<string | null>('load_database');
      if (raw) {
        const parsed = JSON.parse(raw) as EtatApplication;
        if (parsed && typeof parsed === 'object' && 'versionSchema' in parsed) {
          return parsed;
        }
      }
      return createEmptyState();
    } catch {
      return createEmptyState();
    }
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw) as EtatApplication;
    if (parsed && typeof parsed === 'object' && 'versionSchema' in parsed) {
      return parsed;
    }
  } catch {
    // Base corrompue ou vide
  }
  return createEmptyState();
}

/** Enregistre l'état localement et crée une sauvegarde automatique quotidienne. */
export async function saveAppState(state: EtatApplication): Promise<void> {
  const payload = JSON.stringify(
    { ...state, derniereModificationIso: new Date().toISOString() },
    null,
    2
  );

  const tauri = getTauriInvoke();
  if (tauri) {
    try {
      await tauri.invoke('save_database', { payload });
      return;
    } catch {
      // Fallback localStorage si nécessaire
    }
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, payload);
  } catch {
    // Quota localStorage plein
  }
}

/** Crée un instantané horodaté manuel dans l'historique local. */
export function createSnapshotBackup(state: EtatApplication, label?: string): SauvegardeHistorique[] {
  const serialized = JSON.stringify(state);
  const now = new Date();
  const id = `snap_${now.getTime()}`;
  const entry: SauvegardeHistorique = {
    id,
    dateIso: now.toISOString(),
    label: label || `Sauvegarde du ${now.toLocaleDateString('fr-FR')} à ${now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
    tailleOctets: new Blob([serialized]).size,
    exerciceActif: state.exerciceSelectionne,
  };

  try {
    const existing = listSnapshotBackups();
    const updated = [entry, ...existing].slice(0, MAX_LOCAL_BACKUPS);
    window.localStorage.setItem(BACKUPS_KEY, JSON.stringify(updated));
    window.localStorage.setItem(`${BACKUPS_KEY}_${id}`, serialized);
    return updated;
  } catch {
    return listSnapshotBackups();
  }
}

export function listSnapshotBackups(): SauvegardeHistorique[] {
  try {
    const raw = window.localStorage.getItem(BACKUPS_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as SauvegardeHistorique[];
  } catch {
    return [];
  }
}

export function restoreSnapshotBackup(id: string): EtatApplication | null {
  try {
    const raw = window.localStorage.getItem(`${BACKUPS_KEY}_${id}`);
    if (!raw) return null;
    return JSON.parse(raw) as EtatApplication;
  } catch {
    return null;
  }
}

/** Télécharge un fichier texte UTF-8 (FEC .txt ou sauvegarde .json) en local. */
export async function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): Promise<string | null> {
  const tauri = getTauriInvoke();
  if (tauri) {
    try {
      const savedPath = await tauri.invoke<string>('export_text_file', { filename, content });
      return savedPath;
    } catch {
      // Fallback téléchargement web standard
    }
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return null;
}

/** Copie du texte dans le presse-papiers avec fallback propre. */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  }
}
