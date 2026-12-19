/**
 * Moteur de règles de catégorisation automatique par mots-clés (100 % local).
 */

import type { RegleCategorisation, TypeMouvement } from '../../types/lmnp';

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** Cherche la règle active la plus prioritaire correspondant au libellé et au sens du mouvement. */
export function applyRulesToLabel(
  libelle: string,
  type: TypeMouvement,
  regles: RegleCategorisation[]
): RegleCategorisation | null {
  const haystack = normalizeText(libelle);
  const candidates = regles
    .filter((r) => r.actif && r.type === type && r.motCle.trim().length > 0)
    .sort((a, b) => a.priorite - b.priorite);

  for (const rule of candidates) {
    const keyword = normalizeText(rule.motCle.trim());
    if (haystack.includes(keyword)) {
      return rule;
    }
  }
  return null;
}

/**
 * Règles par défaut proposées comme configuration (AUCUNE écriture comptable fictive).
 * L'utilisateur peut librement les modifier, désactiver ou supprimer.
 */
export const DEFAULT_CATEGORISATION_RULES: RegleCategorisation[] = [
  { id: 'rule_loyer', motCle: 'loyer', type: 'recette', categorieCode: 'loyer', logementId: null, actif: true, priorite: 1 },
  { id: 'rule_airbnb', motCle: 'airbnb', type: 'recette', categorieCode: 'loyer', logementId: null, actif: true, priorite: 2 },
  { id: 'rule_booking', motCle: 'booking', type: 'recette', categorieCode: 'loyer', logementId: null, actif: true, priorite: 3 },
  { id: 'rule_syndic', motCle: 'syndic', type: 'depense', categorieCode: 'copropriete', logementId: null, actif: true, priorite: 10 },
  { id: 'rule_foncia', motCle: 'foncia', type: 'depense', categorieCode: 'copropriete', logementId: null, actif: true, priorite: 11 },
  { id: 'rule_edf', motCle: 'edf', type: 'depense', categorieCode: 'energie_eau', logementId: null, actif: true, priorite: 12 },
  { id: 'rule_engie', motCle: 'engie', type: 'depense', categorieCode: 'energie_eau', logementId: null, actif: true, priorite: 13 },
  { id: 'rule_veolia', motCle: 'veolia', type: 'depense', categorieCode: 'energie_eau', logementId: null, actif: true, priorite: 14 },
  { id: 'rule_tf', motCle: 'taxe fonciere', type: 'depense', categorieCode: 'taxe_fonciere', logementId: null, actif: true, priorite: 15 },
  { id: 'rule_cfe', motCle: 'dgfip cfe', type: 'depense', categorieCode: 'cfe', logementId: null, actif: true, priorite: 16 },
  { id: 'rule_pno', motCle: 'assurance', type: 'depense', categorieCode: 'assurance_pno', logementId: null, actif: true, priorite: 17 },
  { id: 'rule_orange', motCle: 'orange', type: 'depense', categorieCode: 'telecom_internet', logementId: null, actif: true, priorite: 18 },
  { id: 'rule_free', motCle: 'free', type: 'depense', categorieCode: 'telecom_internet', logementId: null, actif: true, priorite: 19 },
  { id: 'rule_leroy', motCle: 'leroy merlin', type: 'depense', categorieCode: 'entretien_reparation', logementId: null, actif: true, priorite: 20 },
  { id: 'rule_ikea', motCle: 'ikea', type: 'depense', categorieCode: 'petit_equipement', logementId: null, actif: true, priorite: 21 },
];
