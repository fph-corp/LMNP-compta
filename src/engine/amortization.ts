/**
 * Moteur de calcul des amortissements linéaires par composants (prorata temporis en jours exacts).
 * Exclusion stricte du terrain de la base amortissable.
 */

import type { Immobilisation, LigneDotationAmortissement, Logement } from '../types/lmnp';
import { daysBetweenInclusive, daysInYear } from './money';

/**
 * Calcule le cumul théorique des amortissements antérieurs à l'exercice `targetYear`
 * lorsque l'utilisateur n'a pas saisi de reprise manuelle.
 */
function computeTheoreticalPriorAccumulated(
  baseCents: number,
  dureeAns: number,
  dateDebutIso: string,
  targetYear: number
): number {
  if (baseCents <= 0 || dureeAns <= 0 || !dateDebutIso) return 0;
  const startYear = Number(dateDebutIso.slice(0, 4));
  if (startYear >= targetYear) return 0;

  let cumul = 0;
  for (let y = startYear; y < targetYear; y++) {
    const startOfYear = `${y}-01-01`;
    const endOfYear = `${y}-12-31`;
    const effectiveStart = y === startYear ? dateDebutIso : startOfYear;
    const jours = daysBetweenInclusive(effectiveStart, endOfYear);
    const totalDays = daysInYear(y);
    const dotationAnnuelle = Math.round((baseCents / dureeAns) * (jours / totalDays));
    cumul = Math.min(baseCents, cumul + dotationAnnuelle);
    if (cumul >= baseCents) break;
  }
  return cumul;
}

/**
 * Calcule la ligne de dotation d'amortissement d'un composant ou d'une immobilisation
 * pour l'exercice fiscal donné, en jours exacts (365 ou 366).
 */
export function computeSingleDepreciationLine(params: {
  id: string;
  origine: 'composant_bien' | 'immobilisation';
  logementId: string;
  libelle: string;
  compteImmobilisation: string;
  compteAmortissement: string;
  baseCents: number;
  dureeAns: number;
  dateDebut: string;
  exercice: number;
  cumulAnterieurSaisiCents?: number;
  amortissable: boolean;
}): LigneDotationAmortissement | null {
  const {
    id,
    origine,
    logementId,
    libelle,
    compteImmobilisation,
    compteAmortissement,
    baseCents,
    dureeAns,
    dateDebut,
    exercice,
    cumulAnterieurSaisiCents = 0,
    amortissable,
  } = params;

  // Terrain ou composant non amortissable strictement exclu
  if (!amortissable || dureeAns <= 0 || baseCents <= 0 || !dateDebut) {
    return null;
  }

  const startYear = Number(dateDebut.slice(0, 4));
  const joursBaseAnnee = daysInYear(exercice);

  // Pas encore mis en service / loué pendant cet exercice
  if (startYear > exercice) {
    return null;
  }

  const effectiveStart = startYear === exercice ? dateDebut : `${exercice}-01-01`;
  const effectiveEnd = `${exercice}-12-31`;
  const joursExercice = daysBetweenInclusive(effectiveStart, effectiveEnd);

  // Cumul antérieur : priorité à la saisie explicite de reprise N-1 si > 0, sinon calcul exact
  const cumulAnterieurCents =
    cumulAnterieurSaisiCents > 0
      ? Math.min(baseCents, Math.round(cumulAnterieurSaisiCents))
      : computeTheoreticalPriorAccumulated(baseCents, dureeAns, dateDebut, exercice);

  const vncDebut = Math.max(0, baseCents - cumulAnterieurCents);
  const dotationTheoriqueCents = Math.round((baseCents / dureeAns) * (joursExercice / joursBaseAnnee));
  const dotationRetenueCents = Math.min(vncDebut, dotationTheoriqueCents);
  const cumulFinCents = cumulAnterieurCents + dotationRetenueCents;
  const vncFinCents = Math.max(0, baseCents - cumulFinCents);

  return {
    id,
    origine,
    logementId,
    libelle,
    compteImmobilisation,
    compteAmortissement,
    baseAmortissableCents: baseCents,
    dureeAns,
    dateDebut,
    joursExercice,
    joursBaseAnnee,
    cumulAnterieurCents,
    dotationTheoriqueCents,
    dotationRetenueCents,
    cumulFinCents,
    vncFinCents,
  };
}

/** Calcule l'ensemble des dotations aux amortissements de l'exercice pour tous les biens et immobilisations. */
export function computeAllDepreciationLines(
  logements: Logement[],
  immobilisations: Immobilisation[],
  exercice: number
): LigneDotationAmortissement[] {
  const lines: LigneDotationAmortissement[] = [];

  for (const logement of logements) {
    const dateRef = logement.dateMiseEnLocation || logement.dateAcquisition;
    for (const comp of logement.composants) {
      if (!comp.amortissable || comp.type === 'terrain') continue;
      const line = computeSingleDepreciationLine({
        id: comp.id,
        origine: 'composant_bien',
        logementId: logement.id,
        libelle: `${logement.nom} — ${comp.libelle}`,
        compteImmobilisation: comp.compteImmobilisation,
        compteAmortissement: comp.compteAmortissement,
        baseCents: comp.valeurCents,
        dureeAns: comp.dureeAns,
        dateDebut: dateRef,
        exercice,
        cumulAnterieurSaisiCents: comp.amortissementsCumulesAnterieursCents,
        amortissable: comp.amortissable,
      });
      if (line) lines.push(line);
    }
  }

  for (const immo of immobilisations) {
    const line = computeSingleDepreciationLine({
      id: immo.id,
      origine: 'immobilisation',
      logementId: immo.logementId,
      libelle: immo.libelle,
      compteImmobilisation: immo.compteImmobilisation,
      compteAmortissement: immo.compteAmortissement,
      baseCents: immo.montantCents,
      dureeAns: immo.dureeAns,
      dateDebut: immo.dateMiseEnService,
      exercice,
      cumulAnterieurSaisiCents: immo.amortissementsCumulesAnterieursCents,
      amortissable: true,
    });
    if (line) lines.push(line);
  }

  return lines;
}
