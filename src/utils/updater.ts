/**
 * Système de mise à jour via GitHub Releases (avec validation explicite de l'utilisateur).
 * - Mode Desktop Tauri signé : utilise @tauri-apps/plugin-updater (vérification cryptographique
 *   Minisign + téléchargement avec progression + installation passive + relance via plugin-process).
 * - Mode fallback / navigateur : interroge l'API publique GitHub Releases (lecture seule) et
 *   propose le lien officiel HTTPS vérifié vers l'installeur .exe / .msi.
 */

import { isTauriRuntime } from './storage.ts';

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.0';

export const DEFAULT_GITHUB_REPO = 'fph-corp/LMNP-compta';

const PREFS_KEY = 'lmnp_studio_updater_prefs_v1';
const GITHUB_REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;

export interface UpdaterPrefs {
  repo: string;
  autoCheck: boolean;
  skippedVersion: string | null;
  lastCheckedIso: string | null;
}

export interface GithubReleaseAsset {
  name: string;
  browser_download_url: string;
  size?: number;
}

export interface AvailableUpdateInfo {
  version: string;
  date?: string;
  notes: string;
  mode: 'tauri_signed' | 'github_release';
  downloadUrl: string | null;
  assetName?: string;
  assetSizeBytes?: number;
  releasePageUrl: string;
}

export interface UpdateCheckResult {
  status: 'up_to_date' | 'available' | 'unconfigured' | 'skipped' | 'error';
  currentVersion: string;
  repo: string;
  checkedAtIso: string;
  update?: AvailableUpdateInfo;
  message: string;
}

export interface UpdateDownloadProgress {
  phase: 'downloading' | 'installing' | 'restarting';
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
}

interface TauriInvoke {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface NativeTauriUpdateHandle {
  version: string;
  date?: string;
  body?: string;
  downloadAndInstall: (
    onEvent?: (event: {
      event: 'Started' | 'Progress' | 'Finished';
      data: { contentLength?: number; chunkLength?: number };
    }) => void
  ) => Promise<void>;
  close?: () => Promise<void>;
}

let activeNativeUpdate: NativeTauriUpdateHandle | null = null;

function getTauriInvoke(): TauriInvoke | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { __TAURI__?: { core?: TauriInvoke } };
  return w.__TAURI__?.core?.invoke ? w.__TAURI__.core : null;
}

/** Retourne vrai si le dépôt GitHub est encore la valeur d'exemple. */
export function isPlaceholderRepo(repo: string): boolean {
  const cleaned = repo.trim();
  return !cleaned || cleaned.toUpperCase().startsWith('VOTRE_COMPTE/');
}

/** Valide strictement un identifiant GitHub au format owner/repo. */
export function validateGithubRepoSlug(raw: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Renseignez le dépôt au format proprietaire/depot.' };
  }
  if (trimmed.includes('..') || !GITHUB_REPO_RE.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Format invalide. Utilisez uniquement proprietaire/depot (ex : mon-compte/lmnp-studio).',
    };
  }
  return { valid: true, normalized: trimmed };
}

/** Autorise uniquement les URL HTTPS officielles de GitHub pour les téléchargements et liens de version. */
export function validateGithubDownloadUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    const allowed =
      host === 'github.com' ||
      host === 'objects.githubusercontent.com' ||
      host === 'release-assets.githubusercontent.com';
    if (!allowed) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
}

/** Parse une version sémantique (accepte le préfixe "v", ex : v1.2.3). */
export function parseSemver(version: string): ParsedSemver | null {
  const match = (version || '')
    .trim()
    .replace(/^v/i, '')
    .match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] || null,
  };
}

/** Compare deux versions sémantiques (> 0 si a > b, 0 si égales, < 0 si a < b). */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;
  if (pa.prerelease && pb.prerelease) {
    return pa.prerelease.localeCompare(pb.prerelease);
  }
  return 0;
}

/** Retourne vrai si la version candidate est strictement plus récente que la version installée. */
export function isNewerVersion(candidate: string, current: string): boolean {
  return compareSemver(candidate, current) > 0;
}

/** Sélectionne l'installeur Windows le plus adapté parmi les assets d'une release GitHub. */
export function pickWindowsInstallerAsset(
  assets: GithubReleaseAsset[],
  fallbackReleasePageUrl: string
): { downloadUrl: string | null; assetName?: string; assetSizeBytes?: number } {
  const safeAssets = (assets || []).filter((a) => Boolean(validateGithubDownloadUrl(a.browser_download_url)));
  const setupExe = safeAssets.find(
    (a) => a.name.toLowerCase().endsWith('.exe') && /setup|nsis|x64/i.test(a.name)
  );
  const anyExe = safeAssets.find((a) => a.name.toLowerCase().endsWith('.exe'));
  const msi = safeAssets.find((a) => a.name.toLowerCase().endsWith('.msi'));
  const chosen = setupExe || anyExe || msi || null;

  if (chosen) {
    return {
      downloadUrl: validateGithubDownloadUrl(chosen.browser_download_url),
      assetName: chosen.name,
      assetSizeBytes: typeof chosen.size === 'number' ? chosen.size : undefined,
    };
  }
  return {
    downloadUrl: validateGithubDownloadUrl(fallbackReleasePageUrl),
  };
}

/** Formate une taille en octets lisible en français (Ko / Mo). */
export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

/** Charge les préférences de mise à jour stockées localement. */
export function loadUpdaterPrefs(): UpdaterPrefs {
  const defaults: UpdaterPrefs = {
    repo: DEFAULT_GITHUB_REPO,
    autoCheck: true,
    skippedVersion: null,
    lastCheckedIso: null,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<UpdaterPrefs>;
    return {
      repo: DEFAULT_GITHUB_REPO,
      autoCheck: typeof parsed.autoCheck === 'boolean' ? parsed.autoCheck : true,
      skippedVersion: typeof parsed.skippedVersion === 'string' ? parsed.skippedVersion : null,
      lastCheckedIso: typeof parsed.lastCheckedIso === 'string' ? parsed.lastCheckedIso : null,
    };
  } catch {
    return defaults;
  }
}

/** Enregistre les préférences de mise à jour localement. */
export function saveUpdaterPrefs(next: UpdaterPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignorer si quota plein
  }
}

function clearActiveNativeUpdate(): void {
  if (activeNativeUpdate?.close) {
    void activeNativeUpdate.close().catch(() => {});
  }
  activeNativeUpdate = null;
}

/**
 * Vérifie si une mise à jour est disponible sur GitHub Releases sans rien télécharger.
 * 1. En mode Desktop Tauri (si le dépôt configuré correspond à tauri.conf.json), essaie
 *    d'abord @tauri-apps/plugin-updater (vérification de signature cryptographique).
 * 2. Sinon (ou si la clé de signature n'est pas encore renseignée), interroge l'API REST
 *    publique GitHub Releases pour afficher la dernière version disponible.
 */
export async function checkForAppUpdate(options?: {
  repo?: string;
  ignoreSkipped?: boolean;
  currentVersion?: string;
}): Promise<UpdateCheckResult> {
  const prefs = loadUpdaterPrefs();
  const repo = options?.repo ?? prefs.repo;
  const currentVersion = options?.currentVersion ?? APP_VERSION;
  const checkedAtIso = new Date().toISOString();

  saveUpdaterPrefs({ ...prefs, repo, lastCheckedIso: checkedAtIso });

  // 1. Tentative via le plugin natif Tauri v2 (mise à jour signée in-app)
  if (typeof window !== 'undefined' && isTauriRuntime()) {
    try {
      const updaterMod = await import('@tauri-apps/plugin-updater');
      const nativeUpdate = await updaterMod.check();
      if (nativeUpdate) {
        if (!options?.ignoreSkipped && prefs.skippedVersion === nativeUpdate.version) {
          await nativeUpdate.close().catch(() => {});
          return {
            status: 'skipped',
            currentVersion,
            repo,
            checkedAtIso,
            message: `La version v${nativeUpdate.version} est ignorée.`,
          };
        }
        clearActiveNativeUpdate();
        activeNativeUpdate = nativeUpdate as unknown as NativeTauriUpdateHandle;
        const releasePageUrl =
          validateGithubDownloadUrl(`https://github.com/${repo}/releases/tag/v${nativeUpdate.version}`) ||
          `https://github.com/${repo}/releases`;
        return {
          status: 'available',
          currentVersion,
          repo,
          checkedAtIso,
          update: {
            version: nativeUpdate.version,
            date: nativeUpdate.date,
            notes: nativeUpdate.body?.trim() || 'Nouvelle version disponible.',
            mode: 'tauri_signed',
            downloadUrl: null,
            releasePageUrl,
          },
          message: `Nouvelle version v${nativeUpdate.version} prête à être téléchargée et installée.`,
        };
      }
      clearActiveNativeUpdate();
      return {
        status: 'up_to_date',
        currentVersion,
        repo,
        checkedAtIso,
        message: `LMNP Studio est à jour (v${currentVersion}).`,
      };
    } catch {
      // Fallback transparent vers l'API GitHub Releases si pubkey vide ou dépôt personnalisé
      clearActiveNativeUpdate();
    }
  }

  // 2. Vérification via l'API publique GitHub Releases
  if (isPlaceholderRepo(repo)) {
    return {
      status: 'unconfigured',
      currentVersion,
      repo,
      checkedAtIso,
      message: 'Le service de mise à jour n’est pas encore configuré.',
    };
  }

  const repoCheck = validateGithubRepoSlug(repo);
  if (!repoCheck.valid) {
    return {
      status: 'error',
      currentVersion,
      repo,
      checkedAtIso,
      message: 'Configuration du service de mise à jour invalide.',
    };
  }

  try {
    const apiUrl = `https://api.github.com/repos/${repoCheck.normalized}/releases/latest`;
    const response = await fetch(apiUrl, {
      headers: { Accept: 'application/vnd.github+json' },
    });

    if (response.status === 404) {
      return {
        status: 'up_to_date',
        currentVersion,
        repo: repoCheck.normalized,
        checkedAtIso,
        message: 'Aucune mise à jour publiée pour l’instant.',
      };
    }
    if (!response.ok) {
      return {
        status: 'error',
        currentVersion,
        repo: repoCheck.normalized,
        checkedAtIso,
        message: `Service de mise à jour indisponible (code ${response.status}).`,
      };
    }

    const release = (await response.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      published_at?: string;
      html_url?: string;
      assets?: GithubReleaseAsset[];
    };

    const rawTag = release.tag_name || release.name || '';
    const candidateVersion = rawTag.trim().replace(/^v/i, '');
    if (!parseSemver(candidateVersion)) {
      return {
        status: 'error',
        currentVersion,
        repo: repoCheck.normalized,
        checkedAtIso,
        message: `Numéro de version distant non reconnu : « ${rawTag || 'vide'} ».`,
      };
    }

    if (!isNewerVersion(candidateVersion, currentVersion)) {
      return {
        status: 'up_to_date',
        currentVersion,
        repo: repoCheck.normalized,
        checkedAtIso,
        message: `LMNP Studio est à jour (v${currentVersion}).`,
      };
    }

    if (!options?.ignoreSkipped && prefs.skippedVersion === candidateVersion) {
      return {
        status: 'skipped',
        currentVersion,
        repo: repoCheck.normalized,
        checkedAtIso,
        message: `La version v${candidateVersion} est ignorée.`,
      };
    }

    const safeReleasePage =
      validateGithubDownloadUrl(release.html_url || '') ||
      `https://github.com/${repoCheck.normalized}/releases/latest`;
    const asset = pickWindowsInstallerAsset(release.assets || [], safeReleasePage);

    return {
      status: 'available',
      currentVersion,
      repo: repoCheck.normalized,
      checkedAtIso,
      update: {
        version: candidateVersion,
        date: release.published_at,
        notes: release.body?.trim() || 'Nouvelle version disponible.',
        mode: 'github_release',
        downloadUrl: asset.downloadUrl,
        assetName: asset.assetName,
        assetSizeBytes: asset.assetSizeBytes,
        releasePageUrl: safeReleasePage,
      },
      message: `Nouvelle version v${candidateVersion} disponible.`,
    };
  } catch {
    return {
      status: 'error',
      currentVersion,
      repo: repoCheck.normalized,
      checkedAtIso,
      message: 'Vérification des mises à jour impossible (mode hors ligne ou accès réseau bloqué).',
    };
  }
}

/**
 * Télécharge, vérifie cryptographiquement, installe la mise à jour Tauri signée puis relance l'application.
 * Ne doit être appelée qu'après validation explicite de l'utilisateur.
 */
export async function downloadAndInstallSignedUpdate(
  onProgress: (progress: UpdateDownloadProgress) => void
): Promise<void> {
  if (!activeNativeUpdate) {
    throw new Error('Aucune mise à jour signée prête à installer.');
  }
  let downloadedBytes = 0;
  let totalBytes: number | null = null;

  onProgress({ phase: 'downloading', downloadedBytes: 0, totalBytes: null, percent: 0 });

  await activeNativeUpdate.downloadAndInstall((event) => {
    if (event.event === 'Started') {
      totalBytes = event.data.contentLength || null;
      downloadedBytes = 0;
      onProgress({
        phase: 'downloading',
        downloadedBytes,
        totalBytes,
        percent: totalBytes ? 0 : null,
      });
    } else if (event.event === 'Progress') {
      downloadedBytes += event.data.chunkLength || 0;
      const percent = totalBytes
        ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
        : null;
      onProgress({ phase: 'downloading', downloadedBytes, totalBytes, percent });
    } else if (event.event === 'Finished') {
      onProgress({
        phase: 'installing',
        downloadedBytes,
        totalBytes,
        percent: 100,
      });
    }
  });

  onProgress({
    phase: 'restarting',
    downloadedBytes,
    totalBytes,
    percent: 100,
  });

  clearActiveNativeUpdate();
  const processMod = await import('@tauri-apps/plugin-process');
  await processMod.relaunch();
}

/** Ouvre un lien HTTPS GitHub vérifié dans le navigateur système (mode Desktop Tauri). */
export async function openVerifiedGithubUrl(url: string): Promise<boolean> {
  const safe = validateGithubDownloadUrl(url);
  if (!safe) return false;
  const tauri = getTauriInvoke();
  if (tauri) {
    try {
      await tauri.invoke('open_external_url', { url: safe });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
