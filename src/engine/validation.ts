/**
 * Validations fiscales et comptables françaises (SIRET, SIREN, seuils, doublons).
 */

import type { Mouvement } from '../types/lmnp';

/** Seuils d'immobilisation obligatoires (BOFiP / DGFiP). */
export const SEUIL_IMMOBILISATION_HT_CENTS = 50000; // 500,00 € HT
export const SEUIL_IMMOBILISATION_TTC_CENTS = 60000; // 600,00 € TTC (repère en franchise de TVA)

/** Nettoie une chaîne numérique (supprime espaces et tirets). */
export function sanitizeDigits(value: string): string {
  return value.replace(/\D/g, '');
}

/** Vérifie l'algorithme de Luhn (utilisé pour SIRET et SIREN en France). */
export function checkLuhn(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/**
 * Valide un SIRET français (14 chiffres + algorithme de Luhn).
 * Exception légale : certains établissements La Poste (SIREN 356000000) utilisent une somme simple.
 */
export function validateSiret(raw: string): { valid: boolean; reason?: string; clean: string; siren: string } {
  const clean = sanitizeDigits(raw);
  if (clean.length === 0) {
    return { valid: false, reason: 'SIRET non renseigné (14 chiffres obligatoires).', clean, siren: '' };
  }
  if (clean.length !== 14) {
    return {
      valid: false,
      reason: `Le SIRET doit comporter exactement 14 chiffres (${clean.length} saisis).`,
      clean,
      siren: clean.slice(0, 9),
    };
  }
  const siren = clean.slice(0, 9);
  const isLaPoste = siren === '356000000';
  if (isLaPoste) {
    const sum = clean.split('').reduce((acc, d) => acc + Number(d), 0);
    if (sum % 5 !== 0) {
      return { valid: false, reason: 'Clé de contrôle SIRET invalide.', clean, siren };
    }
    return { valid: true, clean, siren };
  }
  if (!checkLuhn(clean)) {
    return { valid: false, reason: 'Clé de contrôle SIRET (Luhn) invalide. Vérifiez la saisie.', clean, siren };
  }
  return { valid: true, clean, siren };
}

/** Formate un SIRET pour affichage lisible : XXX XXX XXX XXXXX. */
export function formatSiret(raw: string): string {
  const c = sanitizeDigits(raw);
  if (c.length !== 14) return raw;
  return `${c.slice(0, 3)} ${c.slice(3, 6)} ${c.slice(6, 9)} ${c.slice(9, 14)}`;
}

/** Empreinte normalisée anti-doublon pour les mouvements bancaires et imports CSV/OFX. */
export function computeMouvementHash(date: string, montantCents: number, libelle: string, type: string): string {
  const normLib = libelle
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 40);
  return `${date}|${type}|${Math.round(montantCents)}|${normLib}`;
}

/** Détecte les mouvements potentiellement en doublon dans un exercice. */
export function detectDuplicateMouvements(mouvements: Mouvement[]): Array<{ hash: string; ids: string[]; libelle: string; montantCents: number; date: string }> {
  const groups = new Map<string, Mouvement[]>();
  for (const m of mouvements) {
    if (m.source === 'emprunt') continue;
    const h = m.hashDoublon || computeMouvementHash(m.date, m.montantCents, m.libelle, m.type);
    const list = groups.get(h) || [];
    list.push(m);
    groups.set(h, list);
  }
  const duplicates: Array<{ hash: string; ids: string[]; libelle: string; montantCents: number; date: string }> = [];
  for (const [hash, list] of groups.entries()) {
    if (list.length > 1) {
      duplicates.push({
        hash,
        ids: list.map((x) => x.id),
        libelle: list[0].libelle,
        montantCents: list[0].montantCents,
        date: list[0].date,
      });
    }
  }
  return duplicates;
}

/** Indique si une dépense franchit le seuil fiscal d'immobilisation (500€ HT / 600€ TTC). */
export function isAboveImmobilisationThreshold(montantCents: number, assujettiTVA = false): boolean {
  const threshold = assujettiTVA ? SEUIL_IMMOBILISATION_HT_CENTS : SEUIL_IMMOBILISATION_TTC_CENTS;
  return montantCents >= threshold;
}
