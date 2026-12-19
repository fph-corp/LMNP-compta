/**
 * Fabrique d'état initial STRICTEMENT VIERGE (aucune donnée fictive ni écriture de démonstration).
 */

import type { EtatApplication } from '../types/lmnp';
import { DEFAULT_CATEGORISATION_RULES } from '../utils/automation/rulesEngine';

export function createEmptyState(defaultYear?: number): EtatApplication {
  const year = defaultYear ?? new Date().getFullYear() - 1;
  return {
    versionSchema: 1,
    onboardingTermine: false,
    derniereModificationIso: new Date().toISOString(),
    exerciceSelectionne: year,
    exercicesOuverts: [year],
    exercicesClotures: [],
    entite: null,
    logements: [],
    emprunts: [],
    immobilisations: [],
    mouvements: [],
    usagesPersonnels: [],
    regles: DEFAULT_CATEGORISATION_RULES.map((r) => ({ ...r })),
    casesEfiCochees: {},
    checklistDeclaration: {},
    statutDeclareParExercice: {},
  };
}
