/**
 * Gestionnaire local de pièces justificatives (zéro binaire en base JSON/localStorage).
 * - Mode Desktop Tauri : fichiers écrits sur le disque dans {app_data_dir}/justificatifs/{ANNEE}/
 * - Mode navigateur (aperçu) : fichiers stockés dans IndexedDB (base dédiée lmnp_studio_attachments_v1)
 */

const IDB_NAME = 'lmnp_studio_attachments_v1';
const IDB_STORE = 'files';

interface StoredAttachmentRecord {
  path: string;
  blob: Blob;
  mimeType: string;
  originalName: string;
  updatedAt: string;
}

interface TauriInvoke {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInvoke(): TauriInvoke | null {
  const w = window as unknown as { __TAURI__?: { core?: TauriInvoke } };
  return w.__TAURI__?.core?.invoke ? w.__TAURI__.core : null;
}

/** Nettoie un nom de fournisseur / tiers pour l'utiliser sans risque dans un nom de fichier. */
export function sanitizeSupplierName(name: string): string {
  const cleaned = (name || 'JUSTIFICATIF')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return cleaned || 'JUSTIFICATIF';
}

/** Extrait l'extension minuscule d'un nom de fichier (pdf, jpg, png, etc.). */
export function extractFileExtension(filename: string, mimeType?: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot >= 0 && dot < filename.length - 1) {
    const ext = filename.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ext) return ext;
  }
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  return 'bin';
}

/** Déduit le type MIME probable d'après l'extension d'un chemin de fichier. */
export function guessMimeTypeFromPath(path: string): string {
  const ext = extractFileExtension(path);
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  return 'application/octet-stream';
}

/**
 * Construit le chemin relatif normalisé avec gestion automatique des collisions (_2, _3, ...).
 * Format exact : justificatifs/{ANNEE}/{YYYY-MM-DD}_{FOURNISSEUR_SANITISE}_{MONTANT_TTC}.{ext}
 */
export function buildAttachmentFilename(params: {
  dateIso: string;
  supplier: string;
  montantCents: number;
  originalFilename: string;
  mimeType?: string;
  existingPaths: Set<string>;
}): { relativePath: string; filename: string; pieceRef: string } {
  const safeDate = /^\d{4}-\d{2}-\d{2}/.test(params.dateIso)
    ? params.dateIso.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const year = safeDate.slice(0, 4);
  const safeSupplier = sanitizeSupplierName(params.supplier);
  const amountStr = (Math.abs(Math.round(params.montantCents)) / 100).toFixed(2);
  const ext = extractFileExtension(params.originalFilename, params.mimeType);

  const baseName = `${safeDate}_${safeSupplier}_${amountStr}`;
  let candidateName = `${baseName}.${ext}`;
  let relativePath = `justificatifs/${year}/${candidateName}`;
  let counter = 2;

  while (params.existingPaths.has(relativePath)) {
    candidateName = `${baseName}_${counter}.${ext}`;
    relativePath = `justificatifs/${year}/${candidateName}`;
    counter += 1;
  }

  // PieceRef lisible et stable pour la colonne PieceRef du FEC
  const pieceRef = candidateName.replace(/\.[^.]+$/, '');
  return { relativePath, filename: candidateName, pieceRef };
}

// --- IndexedDB fallback (navigateur) ---
function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'path' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(record: StoredAttachmentRecord): Promise<void> {
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function idbGet(path: string): Promise<StoredAttachmentRecord | null> {
  const db = await openIdb();
  const res = await new Promise<StoredAttachmentRecord | null>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(path);
    req.onsuccess = () => resolve((req.result as StoredAttachmentRecord) || null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return res;
}

async function idbDelete(path: string): Promise<void> {
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(path);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function idbListKeys(): Promise<string[]> {
  const db = await openIdb();
  const keys = await new Promise<string[]>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).getAllKeys();
    req.onsuccess = () => resolve((req.result as string[]) || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return keys.sort();
}

/** Liste tous les chemins relatifs de pièces stockées dans justificatifs/. */
export async function listAllAttachmentPaths(): Promise<string[]> {
  const tauri = getTauriInvoke();
  if (tauri) {
    try {
      return await tauri.invoke<string[]>('list_attachments');
    } catch {
      return [];
    }
  }
  try {
    return await idbListKeys();
  } catch {
    return [];
  }
}

/** Enregistre un fichier justificatif avec renommage automatique et gestion des collisions. */
export async function saveAttachmentFile(params: {
  file: File;
  dateIso: string;
  supplier: string;
  montantCents: number;
  existingPaths?: Iterable<string>;
}): Promise<{ attachmentPath: string; attachmentName: string; pieceRef: string }> {
  const diskPaths = await listAllAttachmentPaths();
  const existingSet = new Set<string>([...diskPaths, ...(params.existingPaths || [])]);

  const { relativePath, filename, pieceRef } = buildAttachmentFilename({
    dateIso: params.dateIso,
    supplier: params.supplier,
    montantCents: params.montantCents,
    originalFilename: params.file.name,
    mimeType: params.file.type,
    existingPaths: existingSet,
  });

  const tauri = getTauriInvoke();
  if (tauri) {
    const buffer = await params.file.arrayBuffer();
    await tauri.invoke('save_attachment', {
      relativePath,
      bytes: Array.from(new Uint8Array(buffer)),
    });
  } else {
    await idbPut({
      path: relativePath,
      blob: params.file,
      mimeType: params.file.type || guessMimeTypeFromPath(relativePath),
      originalName: params.file.name,
      updatedAt: new Date().toISOString(),
    });
  }

  return {
    attachmentPath: relativePath,
    attachmentName: filename,
    pieceRef,
  };
}

/** Écrit un fichier brut directement à son chemin relatif (utilisé lors d'une restauration .zip). */
export async function writeRawAttachment(
  relativePath: string,
  bytes: Uint8Array,
  mimeType?: string
): Promise<void> {
  const resolvedMime = mimeType || guessMimeTypeFromPath(relativePath);
  const tauri = getTauriInvoke();
  if (tauri) {
    await tauri.invoke('save_attachment', {
      relativePath,
      bytes: Array.from(bytes),
    });
    return;
  }
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: resolvedMime });
  await idbPut({
    path: relativePath,
    blob,
    mimeType: resolvedMime,
    originalName: relativePath.split('/').pop() || relativePath,
    updatedAt: new Date().toISOString(),
  });
}

/** Lit les octets bruts et le type MIME d'un justificatif. */
export async function readAttachmentBytes(
  relativePath: string
): Promise<{ bytes: Uint8Array; mimeType: string; filename: string } | null> {
  const filename = relativePath.split('/').pop() || relativePath;
  const tauri = getTauriInvoke();
  if (tauri) {
    try {
      const data = await tauri.invoke<number[]>('read_attachment', { relativePath });
      return {
        bytes: new Uint8Array(data),
        mimeType: guessMimeTypeFromPath(relativePath),
        filename,
      };
    } catch {
      return null;
    }
  }
  try {
    const rec = await idbGet(relativePath);
    if (!rec) return null;
    const buffer = await rec.blob.arrayBuffer();
    return {
      bytes: new Uint8Array(buffer),
      mimeType: rec.mimeType || guessMimeTypeFromPath(relativePath),
      filename,
    };
  } catch {
    return null;
  }
}

/** Crée une Object URL temporaire pour l'aperçu intégré (à libérer avec URL.revokeObjectURL). */
export async function readAttachmentObjectUrl(
  relativePath: string
): Promise<{ url: string; mimeType: string; filename: string } | null> {
  const data = await readAttachmentBytes(relativePath);
  if (!data) return null;
  const safeCopy = new Uint8Array(data.bytes.byteLength);
  safeCopy.set(data.bytes);
  const blob = new Blob([safeCopy], { type: data.mimeType });
  return {
    url: URL.createObjectURL(blob),
    mimeType: data.mimeType,
    filename: data.filename,
  };
}

/** Supprime un justificatif du disque ou d'IndexedDB. */
export async function deleteAttachmentFile(relativePath: string): Promise<void> {
  if (!relativePath) return;
  const tauri = getTauriInvoke();
  if (tauri) {
    try {
      await tauri.invoke('delete_attachment', { relativePath });
    } catch {
      // Fichier déjà absent
    }
    return;
  }
  try {
    await idbDelete(relativePath);
  } catch {
    // Ignorer
  }
}

/** Ouvre la pièce justificative avec le lecteur par défaut du système (ou nouvel onglet en mode web). */
export async function openAttachmentWithSystem(relativePath: string): Promise<boolean> {
  const tauri = getTauriInvoke();
  if (tauri) {
    try {
      await tauri.invoke('open_attachment_system', { relativePath });
      return true;
    } catch {
      return false;
    }
  }
  const obj = await readAttachmentObjectUrl(relativePath);
  if (!obj) return false;
  const a = document.createElement('a');
  a.href = obj.url;
  a.download = obj.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(obj.url), 2000);
  return true;
}

/** Déclenche le téléchargement local d'une pièce justificative. */
export async function downloadAttachmentFile(relativePath: string): Promise<boolean> {
  const obj = await readAttachmentObjectUrl(relativePath);
  if (!obj) return false;
  const a = document.createElement('a');
  a.href = obj.url;
  a.download = obj.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(obj.url), 2000);
  return true;
}
