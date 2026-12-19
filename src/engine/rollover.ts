/**
 * Bascule automatique d'un exercice N vers N+1 :
 * - Clôture et archive l'exercice N
 * - Reporte les ARD (illimité), les déficits (10 ans FIFO), le solde bancaire d'ouverture
 * - Conserve les logements, immobilisations (avec amortissements cumulés mis à jour) et emprunts
 * - Ouvre l'exercice N+1 prêt à saisir
 */

import type { EtatApplication, ExerciceCloture } from '../types/lmnp';
import { computeBalanceSheet, computeFiscalResult, generateJournalEntries } from './accounting';

export function closeYearAndRollover(state: EtatApplication, exerciceACloturer: number): EtatApplication {
  const nextYear = exerciceACloturer + 1;
  const fiscal = computeFiscalResult(state, exerciceACloturer);
  const bilan = computeBalanceSheet(state, exerciceACloturer);
  const entries = generateJournalEntries(state, exerciceACloturer);

  const archive: ExerciceCloture = {
    exercice: exerciceACloturer,
    dateCloture: new Date().toISOString().slice(0, 10),
    declareImpotsGouv: Boolean(state.statutDeclareParExercice[exerciceACloturer]),
    recettesCents: fiscal.recettesRetenuesCents,
    chargesCents: fiscal.chargesDeductiblesTotalCents,
    amortissementsDeduitsCents: fiscal.amortissementsDeduitsArt39CCents,
    resultatFiscalNetCents: fiscal.resultatFiscalNetCents,
    ardFinCents: fiscal.ardSortantCents,
    deficitsFinCents: fiscal.deficitsSortantsCents,
    nbEcrituresFec: entries.length,
  };

  // Mettre à jour les amortissements cumulés antérieurs sur les composants et immobilisations
  const depById = new Map(fiscal.detailDotations.map((d) => [d.id, d]));

  const updatedLogements = state.logements.map((logement) => ({
    ...logement,
    composants: logement.composants.map((comp) => {
      const dep = depById.get(comp.id);
      if (!dep) return comp;
      return {
        ...comp,
        amortissementsCumulesAnterieursCents: dep.cumulFinCents,
      };
    }),
  }));

  const updatedImmos = state.immobilisations.map((immo) => {
    const dep = depById.get(immo.id);
    if (!dep) return immo;
    return {
      ...immo,
      amortissementsCumulesAnterieursCents: dep.cumulFinCents,
    };
  });

  // Mettre à jour la reprise antérieure avec les soldes fin N pour que N+1 démarre proprement
  const updatedEntite = state.entite
    ? {
        ...state.entite,
        exerciceMillesime: nextYear,
        repriseAnterieure: {
          exerciceOrigine: exerciceACloturer,
          ardReportesCents: fiscal.ardSortantCents,
          deficitsParAnnee: fiscal.deficitsSortantsParAnnee,
          banqueOuvertureCents: bilan.actifBanqueCents,
          compteExploitantOuvertureCents: bilan.passifCompteExploitantCents,
        },
      }
    : null;

  const cloturesFiltered = state.exercicesClotures.filter(
    (c) => c.exercice !== exerciceACloturer
  );
  const exercicesOuverts = Array.from(
    new Set([...state.exercicesOuverts, nextYear])
  ).sort((a, b) => a - b);

  return {
    ...state,
    derniereModificationIso: new Date().toISOString(),
    exerciceSelectionne: nextYear,
    exercicesOuverts,
    exercicesClotures: [...cloturesFiltered, archive].sort((a, b) => a.exercice - b.exercice),
    entite: updatedEntite,
    logements: updatedLogements,
    immobilisations: updatedImmos,
  };
}
