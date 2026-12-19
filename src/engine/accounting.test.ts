import test from 'node:test';
import assert from 'node:assert/strict';
import {
  roundFiscalEuro,
  splitCentsByPercentages,
  daysBetweenInclusive,
  daysInYear,
  formatFecAmount,
  formatEurosFromCents,
} from './money';
import { validateSiret } from './validation';
import { generateLoanSchedule, summarizeLoanForYear } from './loan';
import { buildDefaultComposants } from './pcg';
import { computeSingleDepreciationLine } from './amortization';
import {
  computeBalanceSheet,
  computeFiscalResult,
  generateJournalEntries,
  runCoherenceChecks,
} from './accounting';
import { generateFecContent, getFecFilename, validateFecIntegrity } from './fec';
import { closeYearAndRollover } from './rollover';
import { createEmptyState } from './emptyState';
import type { EtatApplication } from '../types/lmnp';

function makeValidState(): EtatApplication {
  const base = createEmptyState(2025);
  const composants = buildDefaultComposants('appartement', 20_000_000); // 200 000 €
  return {
    ...base,
    onboardingTermine: true,
    entite: {
      raisonSociale: 'Camille Martin',
      nomExploitant: 'Martin',
      prenomExploitant: 'Camille',
      adresse: '10 rue de la République',
      codePostal: '69002',
      ville: 'Lyon',
      siret: '73282932000074', // SIRET valide (Luhn)
      siren: '732829320',
      dateDebutActivite: '2025-01-01',
      regime: 'reel_simplifie',
      typeExploitation: 'individuel',
      exploitants: [{ id: 'e1', nom: 'Martin', prenom: 'Camille', quotePartPct: 100 }],
      serviceImpotsEntreprises: 'SIE Lyon Centre',
      exerciceMillesime: 2025,
      repriseAnterieure: null,
      assujettiTVA: false,
      adherentCGA: false,
    },
    logements: [
      {
        id: 'log1',
        nom: 'T2 Lyon 2e',
        adresse: '10 rue de la République',
        codePostal: '69002',
        ville: 'Lyon',
        typeBien: 'appartement',
        dateAcquisition: '2025-01-01',
        dateMiseEnLocation: '2025-01-01',
        prixAcquisitionCents: 20_000_000,
        fraisAcquisitionCents: 0,
        fraisEnCharges: true,
        composants,
      },
    ],
    emprunts: [
      {
        id: 'emp1',
        logementId: 'log1',
        libelle: 'Prêt principal',
        banque: 'Banque Populaire',
        numeroContrat: 'BP-2025-01',
        capitalEmprunteCents: 15_000_000, // 150 000 €
        tauxAnnuelPct: 3.5,
        dureeMois: 240,
        datePremiereEcheance: '2025-01-05',
        assuranceMensuelleCents: 3000, // 30 €/mois
        fraisDossierCents: 50000, // 500 €
      },
    ],
    mouvements: [
      {
        id: 'm1',
        exercice: 2025,
        logementId: 'log1',
        date: '2025-01-10',
        type: 'recette',
        categorieCode: 'loyer',
        libelle: 'Loyers annuels T2',
        tiers: 'Locataire',
        montantCents: 1_200_000, // 12 000 €
        pieceRef: 'LOY-2025',
        modePaiement: 'virement',
        source: 'manuel',
      },
      {
        id: 'm2',
        exercice: 2025,
        logementId: 'log1',
        date: '2025-10-15',
        type: 'depense',
        categorieCode: 'taxe_fonciere',
        libelle: 'Taxe foncière 2025',
        tiers: 'DGFiP',
        montantCents: 120_000, // 1 200 €
        pieceRef: 'TF-2025',
        modePaiement: 'prelevement',
        source: 'manuel',
      },
    ],
  };
}

test('SIRET validation enforces 14 digits and Luhn checksum', () => {
  assert.equal(validateSiret('73282932000074').valid, true);
  assert.equal(validateSiret('73282932000074').siren, '732829320');
  assert.equal(validateSiret('73282932000075').valid, false);
  assert.equal(validateSiret('12345').valid, false);
});

test('Exact cents splitting and DGFiP fiscal rounding', () => {
  const parts = splitCentsByPercentages(100, [33, 33, 34]);
  assert.equal(parts.reduce((a, b) => a + b, 0), 100);
  assert.equal(roundFiscalEuro(1249), 12);
  assert.equal(roundFiscalEuro(1250), 13);
  assert.equal(roundFiscalEuro(-1250), -13);
  assert.equal(formatFecAmount(123456), '1234,56');
  assert.equal(formatEurosFromCents(-0), '0,00\u00a0€');
});

test('Daily prorata temporis depreciation excludes land and handles leap year', () => {
  assert.equal(daysInYear(2024), 366);
  assert.equal(daysInYear(2025), 365);
  assert.equal(daysBetweenInclusive('2025-07-01', '2025-12-31'), 184);

  const terrainLine = computeSingleDepreciationLine({
    id: 't1',
    origine: 'composant_bien',
    logementId: 'log1',
    libelle: 'Terrain',
    compteImmobilisation: '211',
    compteAmortissement: '',
    baseCents: 3_000_000,
    dureeAns: 0,
    dateDebut: '2025-01-01',
    exercice: 2025,
    amortissable: false,
  });
  assert.equal(terrainLine, null);

  const buildingLine = computeSingleDepreciationLine({
    id: 'b1',
    origine: 'composant_bien',
    logementId: 'log1',
    libelle: 'Gros œuvre',
    compteImmobilisation: '2131',
    compteAmortissement: '28131',
    baseCents: 10_000_000, // 100 000 € sur 50 ans = 2 000 €/an
    dureeAns: 50,
    dateDebut: '2025-07-01',
    exercice: 2025,
    amortissable: true,
  });
  assert.ok(buildingLine);
  assert.equal(buildingLine.joursExercice, 184);
  assert.equal(buildingLine.dotationRetenueCents, Math.round((10_000_000 / 50) * (184 / 365)));
});

test('Loan amortization schedule ends at exact 0.00 EUR remaining capital', () => {
  const state = makeValidState();
  const schedule = generateLoanSchedule(state.emprunts[0]);
  assert.equal(schedule.length, 240);
  assert.equal(schedule[schedule.length - 1].capitalFinCents, 0);

  const summary = summarizeLoanForYear(state.emprunts[0], 2025);
  assert.equal(summary.echeancesAnnee.length, 12);
  assert.ok(summary.interetsAnneeCents > 0);
  assert.equal(summary.assuranceAnneeCents, 36_000);
  assert.equal(summary.fraisDossierCents, 50_000);
});

test('Article 39 C CGI strictly prevents depreciation from creating or worsening a deficit', () => {
  const state = makeValidState();
  const fiscal = computeFiscalResult(state, 2025);

  assert.ok(fiscal.resultatAvantAmortissementCents > 0);
  // Dotation théorique (~5 667 €) > résultat avant amort (~4 780 €) -> plafonné !
  assert.ok(fiscal.amortissementsDeduitsArt39CCents <= fiscal.resultatAvantAmortissementCents);
  assert.equal(fiscal.resultatFiscalNetCents, 0);
  assert.ok(fiscal.ardSortantCents > 0);

  // Cas déficit avant amortissements : 0 € d'amortissement déduit !
  const deficitState: EtatApplication = {
    ...state,
    mouvements: [
      {
        ...state.mouvements[0],
        montantCents: 300_000, // 3 000 € de loyers seulement
      },
      state.mouvements[1],
    ],
  };
  const deficitFiscal = computeFiscalResult(deficitState, 2025);
  assert.ok(deficitFiscal.resultatAvantAmortissementCents < 0);
  assert.equal(deficitFiscal.amortissementsDeduitsArt39CCents, 0);
  assert.equal(deficitFiscal.ardSortantCents, deficitFiscal.dotationAmortissementTheoriqueCents);
  assert.equal(deficitFiscal.deficitGenereExerciceCents, Math.abs(deficitFiscal.resultatAvantAmortissementCents));
});

test('Double-entry balance sheet is balanced to the exact cent and FEC has 18 columns', () => {
  const state = makeValidState();
  const fiscal = computeFiscalResult(state, 2025);
  const bilan = computeBalanceSheet(state, 2025);
  const checks = runCoherenceChecks(state, 2025, fiscal, bilan);

  assert.equal(bilan.ecartEquilibreCents, 0);
  assert.equal(checks.filter((c) => c.severite === 'bloquant').length, 0);

  const entries = generateJournalEntries(state, 2025);
  const fec = generateFecContent(entries);
  const filename = getFecFilename(state.entite!.siret, 2025);
  assert.equal(filename, '732829320FEC20251231.txt');

  const check = validateFecIntegrity(fec);
  assert.equal(check.valid, true);
  assert.equal(check.columnCount, 18);
  assert.equal(check.isBalanced, true);
  assert.ok(check.rowCount > 10);
});

test('Rollover N -> N+1 carries forward ARD, bank balance, and accumulated depreciation', () => {
  const state = makeValidState();
  const fiscal2025 = computeFiscalResult(state, 2025);
  const next = closeYearAndRollover(state, 2025);

  assert.equal(next.exerciceSelectionne, 2026);
  assert.ok(next.exercicesOuverts.includes(2026));
  assert.equal(next.exercicesClotures.length, 1);
  assert.equal(next.exercicesClotures[0].ardFinCents, fiscal2025.ardSortantCents);

  const fiscal2026 = computeFiscalResult(next, 2026);
  assert.equal(fiscal2026.ardEntrantCents, fiscal2025.ardSortantCents);
});
