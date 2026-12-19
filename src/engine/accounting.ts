/**
 * Moteur comptable et fiscal déterministe LMNP (Régime Réel Simplifié, BIC).
 * - Véritable comptabilité en partie double (Débit = Crédit)
 * - Application stricte de l'Article 39 C du CGI (plafonnement des amortissements)
 * - Suivi séparé des ARD (illimité) et des déficits antérieurs (10 ans FIFO)
 * - Génération des états 2031-SD, 2033-A, 2033-B, 2033-C et 2042-C-PRO
 * - Contrôles de cohérence bloquants avant liasse
 */

import type {
  BilanComptable,
  ControleCoherence,
  DeficitReporte,
  EcritureComptable,
  EtatApplication,
  FormulaireLiasse,
  LigneCerfa,
  ResultatFiscal,
} from '../types/lmnp';
import { computeAllDepreciationLines } from './amortization';
import { summarizeLoanForYear } from './loan';
import { formatDateFec, roundFiscalEuro } from './money';
import { COMPTES_PCG, getCategorieByCode } from './pcg';
import {
  detectDuplicateMouvements,
  isAboveImmobilisationThreshold,
  validateSiret,
} from './validation';

/** Calcule le résultat fiscal complet d'un exercice en respectant l'article 39 C du CGI. */
export function computeFiscalResult(state: EtatApplication, exercice: number): ResultatFiscal {
  const mouvementsEx = state.mouvements.filter((m) => m.exercice === exercice);
  const usagesEx = state.usagesPersonnels.filter((u) => u.exercice === exercice);

  const recettesTotalCents = mouvementsEx
    .filter((m) => m.type === 'recette')
    .reduce((acc, m) => acc + Math.round(m.montantCents), 0);

  const reintegrationUsagePersoCents = usagesEx.reduce(
    (acc, u) => acc + Math.round(u.nbJoursPerso * u.loyerEquivalentJournalierCents),
    0
  );

  const recettesRetenuesCents = recettesTotalCents + reintegrationUsagePersoCents;

  const chargesExploitationCents = mouvementsEx
    .filter((m) => m.type === 'depense')
    .reduce((acc, m) => acc + Math.round(m.montantCents), 0);

  // Synthèse des emprunts sur l'exercice
  let interetsEmpruntsCents = 0;
  let assurancesEmpruntsCents = 0;
  let fraisDossierEmpruntsCents = 0;
  for (const emp of state.emprunts) {
    const s = summarizeLoanForYear(emp, exercice);
    interetsEmpruntsCents += s.interetsAnneeCents;
    assurancesEmpruntsCents += s.assuranceAnneeCents;
    fraisDossierEmpruntsCents += s.fraisDossierCents;
  }

  // Quote-part non déductible des charges mixtes liée à l'usage personnel
  const quotePartChargesPersoNonDedCents = usagesEx.reduce(
    (acc, u) => acc + Math.round((u.chargesMixtesConcerneesCents * u.quotePartChargesPersoPct) / 100),
    0
  );

  const chargesDeductiblesTotalCents = Math.max(
    0,
    chargesExploitationCents +
      interetsEmpruntsCents +
      assurancesEmpruntsCents +
      fraisDossierEmpruntsCents -
      quotePartChargesPersoNonDedCents
  );

  const resultatAvantAmortissementCents = recettesRetenuesCents - chargesDeductiblesTotalCents;

  // Dotations théoriques par composants & immobilisations (prorata temporis exact)
  const detailDotations = computeAllDepreciationLines(
    state.logements,
    state.immobilisations,
    exercice
  );
  const dotationAmortissementTheoriqueCents = detailDotations.reduce(
    (acc, d) => acc + d.dotationRetenueCents,
    0
  );

  // Récupération du stock d'ARD et de déficits en entrée d'exercice
  // (depuis la clôture N-1 si présente, sinon depuis la reprise d'antériorité)
  const prevClosed = state.exercicesClotures.find((c) => c.exercice === exercice - 1);
  let ardEntrantCents = 0;
  let deficitsEntrants: DeficitReporte[] = [];

  if (prevClosed) {
    ardEntrantCents = prevClosed.ardFinCents;
  } else if (state.entite?.repriseAnterieure) {
    ardEntrantCents = Math.max(0, state.entite.repriseAnterieure.ardReportesCents);
  }

  if (state.entite?.repriseAnterieure?.deficitsParAnnee) {
    // Conserver uniquement les déficits âgés de 10 ans ou moins
    deficitsEntrants = state.entite.repriseAnterieure.deficitsParAnnee
      .filter((d) => exercice - d.anneeOrigine <= 10 && d.montantRestantCents > 0)
      .sort((a, b) => a.anneeOrigine - b.anneeOrigine)
      .map((d) => ({ ...d }));
  }

  const deficitsEntrantsCents = deficitsEntrants.reduce((acc, d) => acc + d.montantRestantCents, 0);

  // === APPLICATION STRICTE DE L'ARTICLE 39 C DU CGI ===
  // La dotation aux amortissements déductible ne peut jamais créer ni aggraver un déficit fiscal.
  const amortissementsDisponiblesCents = ardEntrantCents + dotationAmortissementTheoriqueCents;

  let amortissementsDeduitsArt39CCents = 0;
  let nouvelArdGenereCents = 0;
  let ardSortantCents = 0;
  let deficitGenereExerciceCents = 0;
  let resultatApresAmortissementsCents = 0;

  if (resultatAvantAmortissementCents > 0) {
    amortissementsDeduitsArt39CCents = Math.min(
      resultatAvantAmortissementCents,
      amortissementsDisponiblesCents
    );
    ardSortantCents = amortissementsDisponiblesCents - amortissementsDeduitsArt39CCents;
    // Part de la dotation de l'année non déduite immédiatement (bascule en ARD)
    nouvelArdGenereCents = Math.max(
      0,
      dotationAmortissementTheoriqueCents - amortissementsDeduitsArt39CCents
    );
    resultatApresAmortissementsCents =
      resultatAvantAmortissementCents - amortissementsDeduitsArt39CCents;
  } else {
    // Résultat avant amortissement <= 0 : AUCUN amortissement ne peut être déduit !
    amortissementsDeduitsArt39CCents = 0;
    nouvelArdGenereCents = dotationAmortissementTheoriqueCents;
    ardSortantCents = amortissementsDisponiblesCents;
    deficitGenereExerciceCents = Math.abs(resultatAvantAmortissementCents);
    resultatApresAmortissementsCents = resultatAvantAmortissementCents;
  }

  // Imputation prioritaire des déficits antérieurs (FIFO, 10 ans max) sur le bénéfice résiduel
  let deficitsImputesCents = 0;
  let remainingProfit = Math.max(0, resultatApresAmortissementsCents);
  const deficitsSortantsParAnnee: DeficitReporte[] = [];

  for (const def of deficitsEntrants) {
    if (remainingProfit > 0 && def.montantRestantCents > 0) {
      const used = Math.min(remainingProfit, def.montantRestantCents);
      deficitsImputesCents += used;
      remainingProfit -= used;
      const left = def.montantRestantCents - used;
      if (left > 0) {
        deficitsSortantsParAnnee.push({ ...def, montantRestantCents: left });
      }
    } else if (def.montantRestantCents > 0) {
      deficitsSortantsParAnnee.push({ ...def });
    }
  }

  if (deficitGenereExerciceCents > 0) {
    deficitsSortantsParAnnee.push({
      anneeOrigine: exercice,
      montantInitialCents: deficitGenereExerciceCents,
      montantRestantCents: deficitGenereExerciceCents,
    });
  }

  const deficitsSortantsCents = deficitsSortantsParAnnee.reduce(
    (acc, d) => acc + d.montantRestantCents,
    0
  );

  const resultatFiscalNetCents =
    resultatApresAmortissementsCents >= 0
      ? resultatApresAmortissementsCents - deficitsImputesCents
      : resultatApresAmortissementsCents;

  return {
    exercice,
    recettesTotalCents,
    reintegrationUsagePersoCents,
    recettesRetenuesCents,
    chargesExploitationCents,
    interetsEmpruntsCents,
    assurancesEmpruntsCents,
    fraisDossierEmpruntsCents,
    quotePartChargesPersoNonDedCents,
    chargesDeductiblesTotalCents,
    resultatAvantAmortissementCents,
    dotationAmortissementTheoriqueCents,
    ardEntrantCents,
    amortissementsDisponiblesCents,
    amortissementsDeduitsArt39CCents,
    nouvelArdGenereCents,
    ardSortantCents,
    deficitsEntrantsCents,
    deficitsImputesCents,
    deficitsSortantsParAnnee,
    deficitsSortantsCents,
    resultatFiscalNetCents,
    deficitGenereExerciceCents,
    detailDotations,
  };
}

/**
 * Génère l'intégralité du journal d'écritures comptables en partie double pour un exercice.
 * Chaque lot d'écritures est garanti équilibré : sum(Débit) === sum(Crédit).
 */
export function generateJournalEntries(state: EtatApplication, exercice: number): EcritureComptable[] {
  const entries: EcritureComptable[] = [];
  let seq = 1;
  const nextNum = () => `${exercice}-${String(seq++).padStart(5, '0')}`;
  const openingDate = `${exercice}0101`;
  const closingDate = `${exercice}1231`;

  const pushBalanced = (
    journalCode: string,
    journalLib: string,
    ecritureDate: string,
    pieceRef: string,
    pieceDate: string,
    ecritureLib: string,
    lines: Array<{
      compteNum: string;
      debitCents?: number;
      creditCents?: number;
      compAuxNum?: string;
      compAuxLib?: string;
      lib?: string;
    }>
  ) => {
    const validLines = lines.filter(
      (l) => (l.debitCents || 0) > 0 || (l.creditCents || 0) > 0
    );
    if (validLines.length < 2) return;
    const ecritureNum = nextNum();
    for (const l of validLines) {
      const debit = Math.round(l.debitCents || 0);
      const credit = Math.round(l.creditCents || 0);
      entries.push({
        journalCode,
        journalLib,
        ecritureNum,
        ecritureDate,
        compteNum: l.compteNum,
        compteLib: COMPTES_PCG[l.compteNum] || `Compte ${l.compteNum}`,
        compAuxNum: l.compAuxNum || '',
        compAuxLib: l.compAuxLib || '',
        pieceRef: pieceRef || ecritureNum,
        pieceDate,
        ecritureLib: (l.lib || ecritureLib).slice(0, 120),
        debitCents: debit,
        creditCents: credit,
        ecritureLet: '',
        dateLet: '',
        validDate: ecritureDate,
        montantDeviseCents: 0,
        idevise: 'EUR',
      });
    }
  };

  // 1. Écritures d'à-nouveaux (AN) / Immobilisations initiales & solde emprunts au 01/01
  const anLines: Array<{ compteNum: string; debitCents?: number; creditCents?: number; lib?: string }> = [];
  let anDebitTotal = 0;
  let anCreditTotal = 0;

  const depreciationLines = computeAllDepreciationLines(state.logements, state.immobilisations, exercice);

  // Actifs immobilisés existants (acquis avant ou pendant l'exercice)
  for (const logement of state.logements) {
    const acqYear = Number((logement.dateMiseEnLocation || logement.dateAcquisition).slice(0, 4));
    if (acqYear > exercice) continue;
    const isOpening = acqYear < exercice;
    const targetLines = isOpening ? anLines : [];

    for (const comp of logement.composants) {
      if (comp.valeurCents <= 0) continue;
      if (isOpening) {
        targetLines.push({
          compteNum: comp.compteImmobilisation,
          debitCents: comp.valeurCents,
          lib: `AN ${logement.nom} - ${comp.libelle}`,
        });
        anDebitTotal += comp.valeurCents;

        const depLine = depreciationLines.find((d) => d.id === comp.id);
        if (depLine && depLine.cumulAnterieurCents > 0) {
          targetLines.push({
            compteNum: comp.compteAmortissement,
            creditCents: depLine.cumulAnterieurCents,
            lib: `AN Amort. ${logement.nom} - ${comp.libelle}`,
          });
          anCreditTotal += depLine.cumulAnterieurCents;
        }
      }
    }

    if (!isOpening) {
      const acqDate = formatDateFec(logement.dateMiseEnLocation || logement.dateAcquisition);
      const immoDebitLines = logement.composants
        .filter((c) => c.valeurCents > 0)
        .map((c) => ({
          compteNum: c.compteImmobilisation,
          debitCents: c.valeurCents,
          lib: `Entrée bien ${logement.nom} - ${c.libelle}`,
        }));
      const totalBien = immoDebitLines.reduce((acc, x) => acc + (x.debitCents || 0), 0);
      if (totalBien > 0) {
        // Financement comptable équilibré par compte de l'exploitant (108) — les emprunts sont suivis séparément
        pushBalanced(
          'OD',
          'Opérations diverses',
          acqDate,
          `ACQ-${logement.id.slice(-5).toUpperCase()}`,
          acqDate,
          `Acquisition bien meublé ${logement.nom}`,
          [...immoDebitLines, { compteNum: '108', creditCents: totalBien }]
        );
      }
    }
  }

  for (const immo of state.immobilisations) {
    const startYear = Number(immo.dateMiseEnService.slice(0, 4));
    if (startYear > exercice || immo.montantCents <= 0) continue;
    if (startYear < exercice) {
      anLines.push({
        compteNum: immo.compteImmobilisation,
        debitCents: immo.montantCents,
        lib: `AN Immo. ${immo.libelle}`,
      });
      anDebitTotal += immo.montantCents;
      const depLine = depreciationLines.find((d) => d.id === immo.id);
      if (depLine && depLine.cumulAnterieurCents > 0) {
        anLines.push({
          compteNum: immo.compteAmortissement,
          creditCents: depLine.cumulAnterieurCents,
          lib: `AN Amort. ${immo.libelle}`,
        });
        anCreditTotal += depLine.cumulAnterieurCents;
      }
    } else {
      const d = formatDateFec(immo.dateMiseEnService);
      const ref = immo.pieceRef || immo.attachmentName || `IMM-${immo.id.slice(-4)}`;
      pushBalanced('AC', 'Achats', d, ref, d, `Acquisition ${immo.libelle}`, [
        { compteNum: immo.compteImmobilisation, debitCents: immo.montantCents, compAuxLib: immo.fournisseur },
        { compteNum: '108', creditCents: immo.montantCents },
      ]);
    }
  }

  // Emprunts à l'ouverture ou débloqués dans l'année
  for (const emp of state.emprunts) {
    const summary = summarizeLoanForYear(emp, exercice);
    const firstYear = Number(emp.datePremiereEcheance.slice(0, 4));
    if (firstYear < exercice && summary.capitalRestantDebutAnneeCents > 0) {
      anLines.push({
        compteNum: '164',
        creditCents: summary.capitalRestantDebutAnneeCents,
        lib: `AN Emprunt ${emp.libelle}`,
      });
      anCreditTotal += summary.capitalRestantDebutAnneeCents;
    } else if (firstYear === exercice && emp.capitalEmprunteCents > 0) {
      const d = formatDateFec(emp.datePremiereEcheance);
      pushBalanced('BQ', 'Banque', d, emp.numeroContrat || `EMP-${emp.id.slice(-4)}`, d, `Déblocage emprunt ${emp.libelle}`, [
        { compteNum: '108', debitCents: emp.capitalEmprunteCents },
        { compteNum: '164', creditCents: emp.capitalEmprunteCents },
      ]);
    }
  }

  // Solde bancaire d'ouverture si reprise N-1
  const banqueOuverture = state.entite?.repriseAnterieure?.banqueOuvertureCents || 0;
  if (banqueOuverture > 0) {
    anLines.push({ compteNum: '512', debitCents: banqueOuverture, lib: 'AN Solde bancaire ouverture' });
    anDebitTotal += banqueOuverture;
  } else if (banqueOuverture < 0) {
    anLines.push({ compteNum: '512', creditCents: Math.abs(banqueOuverture), lib: 'AN Découvert bancaire ouverture' });
    anCreditTotal += Math.abs(banqueOuverture);
  }

  // Équilibrage des à-nouveaux sur le compte de l'exploitant (108)
  const anDiff = anDebitTotal - anCreditTotal;
  if (anDiff > 0) {
    anLines.push({
      compteNum: '108',
      creditCents: anDiff,
      lib: "AN Solde net compte de l'exploitant",
    });
  } else if (anDiff < 0) {
    anLines.push({
      compteNum: '108',
      debitCents: Math.abs(anDiff),
      lib: "AN Solde net compte de l'exploitant",
    });
  }

  if (anLines.length >= 2) {
    pushBalanced('AN', 'À-nouveaux', openingDate, `AN-${exercice}`, openingDate, `À-nouveaux exercice ${exercice}`, anLines);
  }

  // 2. Mouvements courants (Recettes & Dépenses) triés chronologiquement
  const mouvementsEx = state.mouvements
    .filter((m) => m.exercice === exercice)
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const m of mouvementsEx) {
    if (m.montantCents <= 0) continue;
    const cat = getCategorieByCode(m.categorieCode);
    const d = formatDateFec(m.date);
    const contrepartie = m.estPayeParExploitant ? '108' : '512';
    const ref = m.pieceRef || m.attachmentName || `MVT-${m.id.slice(-5).toUpperCase()}`;

    if (m.type === 'recette') {
      pushBalanced('BQ', 'Banque', d, ref, d, m.libelle, [
        { compteNum: contrepartie, debitCents: m.montantCents },
        { compteNum: cat.comptePCG, creditCents: m.montantCents, compAuxLib: m.tiers },
      ]);
    } else {
      pushBalanced('BQ', 'Banque', d, ref, d, m.libelle, [
        { compteNum: cat.comptePCG, debitCents: m.montantCents, compAuxLib: m.tiers },
        { compteNum: contrepartie, creditCents: m.montantCents },
      ]);
    }
  }

  // 3. Échéances d'emprunts de l'exercice (capital 164 + intérêts 661 + assurance 6161)
  for (const emp of state.emprunts) {
    const summary = summarizeLoanForYear(emp, exercice);
    if (summary.fraisDossierCents > 0) {
      const d = formatDateFec(emp.datePremiereEcheance);
      pushBalanced('BQ', 'Banque', d, emp.numeroContrat || 'FRAIS-EMP', d, `Frais de dossier ${emp.libelle}`, [
        { compteNum: '6271', debitCents: summary.fraisDossierCents },
        { compteNum: '512', creditCents: summary.fraisDossierCents },
      ]);
    }
    for (const ech of summary.echeancesAnnee) {
      const d = formatDateFec(ech.date);
      const ref = `${emp.numeroContrat || 'EMP'}-${String(ech.numero).padStart(3, '0')}`;
      pushBalanced('BQ', 'Banque', d, ref, d, `Échéance n°${ech.numero} - ${emp.libelle}`, [
        { compteNum: '164', debitCents: ech.capitalRembourseCents },
        { compteNum: '661', debitCents: ech.interetsCents },
        { compteNum: '6161', debitCents: ech.assuranceCents },
        { compteNum: '512', creditCents: ech.totalEcheanceCents },
      ]);
    }
  }

  // 4. Régularisations d'usages personnels (OD de clôture)
  const usagesEx = state.usagesPersonnels.filter((u) => u.exercice === exercice);
  for (const u of usagesEx) {
    const reint = Math.round(u.nbJoursPerso * u.loyerEquivalentJournalierCents);
    if (reint > 0) {
      pushBalanced('OD', 'Opérations diverses', closingDate, `UP-${u.id.slice(-4)}`, closingDate, `Usage personnel - ${u.description}`, [
        { compteNum: '108', debitCents: reint },
        { compteNum: '791', creditCents: reint },
      ]);
    }
    const qpNonDed = Math.round((u.chargesMixtesConcerneesCents * u.quotePartChargesPersoPct) / 100);
    if (qpNonDed > 0) {
      pushBalanced('OD', 'Opérations diverses', closingDate, `QP-${u.id.slice(-4)}`, closingDate, `Quote-part charges perso - ${u.description}`, [
        { compteNum: '108', debitCents: qpNonDed },
        { compteNum: '791', creditCents: qpNonDed },
      ]);
    }
  }

  // 5. Dotations aux amortissements (comptabilisation en 68112 / 281x au 31/12)
  for (const dep of depreciationLines) {
    if (dep.dotationRetenueCents <= 0) continue;
    pushBalanced(
      'OD',
      'Opérations diverses',
      closingDate,
      `DOT-${exercice}`,
      closingDate,
      `Dotation amort. ${dep.libelle}`,
      [
        { compteNum: '68112', debitCents: dep.dotationRetenueCents },
        { compteNum: dep.compteAmortissement, creditCents: dep.dotationRetenueCents },
      ]
    );
  }

  return entries;
}

/**
 * Calcule le bilan comptable exact au 31/12 à partir de la balance générale
 * issue des écritures en partie double (garantit Actif = Passif au centime près).
 */
export function computeBalanceSheet(state: EtatApplication, exercice: number): BilanComptable {
  const entries = generateJournalEntries(state, exercice);
  const soldeDebiteur = new Map<string, number>();

  for (const e of entries) {
    const prev = soldeDebiteur.get(e.compteNum) || 0;
    soldeDebiteur.set(e.compteNum, prev + e.debitCents - e.creditCents);
  }

  const sumDeb = (predicate: (compte: string) => boolean): number => {
    let total = 0;
    for (const [k, v] of soldeDebiteur.entries()) {
      if (predicate(k)) total += v;
    }
    return total;
  };

  const actifTerrainsBrutCents = sumDeb((c) => c === '211');
  const actifConstructionsBrutCents = sumDeb((c) => c.startsWith('213'));
  const actifMobilierAutresBrutCents = sumDeb((c) => c.startsWith('218'));
  const actifImmobiliseBrutCents =
    actifTerrainsBrutCents + actifConstructionsBrutCents + actifMobilierAutresBrutCents;

  const neg = (n: number): number => (n === 0 ? 0 : -n);

  // Les comptes 281x sont normalement créditeurs -> valeur positive en amortissements cumulés
  const actifAmortissementsCumulesCents = Math.max(0, neg(sumDeb((c) => c.startsWith('28'))));
  const actifImmobiliseNetCents = actifImmobiliseBrutCents - actifAmortissementsCumulesCents;

  const banqueSolde = sumDeb((c) => c === '512');
  const actifBanqueCents = banqueSolde;
  const actifCreancesCents = Math.max(0, sumDeb((c) => c === '411'));

  const actifTotalBrutCents = actifImmobiliseBrutCents + Math.max(0, actifBanqueCents) + actifCreancesCents;
  const actifTotalAmortCents = actifAmortissementsCumulesCents;
  const actifTotalNetCents = actifImmobiliseNetCents + actifBanqueCents + actifCreancesCents;

  // Passif : soldes créditeurs = -(soldeDebiteur)
  const passifCompteExploitantCents = neg(sumDeb((c) => c === '108'));
  const passifReportANouveauCents = neg(sumDeb((c) => c === '110' || c === '119'));

  // Résultat net comptable = Produits (7xx crédit) - Charges (6xx débit)
  const produitsCents = neg(sumDeb((c) => c.startsWith('7')));
  const chargesCents = sumDeb((c) => c.startsWith('6'));
  const passifResultatNetComptableCents = produitsCents - chargesCents;

  const passifCapitauxPropresCents =
    passifCompteExploitantCents + passifReportANouveauCents + passifResultatNetComptableCents;

  const passifEmpruntsCents = neg(sumDeb((c) => c === '164'));
  const passifDettesExploitationCents = neg(sumDeb((c) => c === '401'));

  const passifTotalCents =
    passifCapitauxPropresCents + passifEmpruntsCents + passifDettesExploitationCents;

  const ecartEquilibreCents = actifTotalNetCents - passifTotalCents;

  return {
    exercice,
    actifTerrainsBrutCents,
    actifConstructionsBrutCents,
    actifMobilierAutresBrutCents,
    actifImmobiliseBrutCents,
    actifAmortissementsCumulesCents,
    actifImmobiliseNetCents,
    actifBanqueCents,
    actifCreancesCents,
    actifTotalBrutCents,
    actifTotalAmortCents,
    actifTotalNetCents,
    passifCompteExploitantCents,
    passifReportANouveauCents,
    passifResultatNetComptableCents,
    passifCapitauxPropresCents,
    passifEmpruntsCents,
    passifDettesExploitationCents,
    passifTotalCents,
    ecartEquilibreCents,
  };
}

/** Exécute les contrôles de cohérence bloquants et avertissements avant génération de la liasse. */
export function runCoherenceChecks(
  state: EtatApplication,
  exercice: number,
  fiscal: ResultatFiscal,
  bilan: BilanComptable
): ControleCoherence[] {
  const checks: ControleCoherence[] = [];

  // 1. SIRET valide (14 chiffres + Luhn)
  const siretCheck = validateSiret(state.entite?.siret || '');
  if (siretCheck.valid) {
    checks.push({
      id: 'siret',
      code: 'CTRL-01',
      titre: 'Identifiant SIRET valide',
      message: `SIRET ${siretCheck.clean} vérifié (SIREN ${siretCheck.siren}).`,
      severite: 'ok',
    });
  } else {
    checks.push({
      id: 'siret',
      code: 'CTRL-01',
      titre: 'SIRET invalide ou manquant',
      message: siretCheck.reason || 'Le SIRET doit comporter 14 chiffres valides.',
      severite: 'bloquant',
      detail: 'Corrigez le SIRET dans Dossier → Activité & Exploitants.',
    });
  }

  // 2. Présence d'au moins un logement
  if (state.logements.length === 0) {
    checks.push({
      id: 'logement',
      code: 'CTRL-02',
      titre: 'Aucun logement enregistré',
      message: 'Ajoutez au moins un bien meublé pour calculer les amortissements et la liasse.',
      severite: 'bloquant',
    });
  } else {
    // 3. Part terrain > 0% et ventilation = 100%
    const badTerrain = state.logements.filter((l) => {
      const terrain = l.composants.find((c) => c.type === 'terrain');
      return !terrain || terrain.quotePartPct <= 0 || terrain.valeurCents <= 0;
    });
    if (badTerrain.length > 0) {
      checks.push({
        id: 'terrain',
        code: 'CTRL-03',
        titre: 'Quote-part de terrain manquante (0 %)',
        message: `Le terrain n’est jamais amortissable (bien(s) : ${badTerrain.map((b) => b.nom).join(', ')}).`,
        severite: 'bloquant',
        detail: 'Renseignez une quote-part de terrain > 0 % dans Dossier → Logements.',
      });
    } else {
      checks.push({
        id: 'terrain',
        code: 'CTRL-03',
        titre: 'Exclusion stricte du terrain vérifiée',
        message: 'Chaque bien comporte une quote-part terrain non amortissable > 0 %.',
        severite: 'ok',
      });
    }

    const badSum = state.logements.filter((l) => {
      const sum = l.composants.reduce((acc, c) => acc + c.quotePartPct, 0);
      return Math.abs(sum - 100) > 0.1;
    });
    if (badSum.length > 0) {
      checks.push({
        id: 'ventilation_sum',
        code: 'CTRL-04',
        titre: 'Ventilation composants ≠ 100 %',
        message: `Vérifiez la somme des composants pour : ${badSum.map((b) => b.nom).join(', ')}.`,
        severite: 'bloquant',
      });
    } else {
      checks.push({
        id: 'ventilation_sum',
        code: 'CTRL-04',
        titre: 'Ventilation composants égale à 100 %',
        message: `${state.logements.length} logement(s) ventilé(s) à 100 %.`,
        severite: 'ok',
      });
    }
  }

  // 4. Équilibre Bilan Actif = Passif au centime près
  if (bilan.ecartEquilibreCents === 0) {
    checks.push({
      id: 'bilan_equilibre',
      code: 'CTRL-05',
      titre: 'Équilibre comptable Actif = Passif',
      message: 'Balance générale et bilan équilibrés au centime près (écart : 0,00 €).',
      severite: 'ok',
    });
  } else {
    checks.push({
      id: 'bilan_equilibre',
      code: 'CTRL-05',
      titre: 'Déséquilibre Actif / Passif',
      message: `Écart détecté de ${(bilan.ecartEquilibreCents / 100).toFixed(2)} € entre l’actif et le passif.`,
      severite: 'bloquant',
    });
  }

  // 5. Absence de doublons d'écritures
  const mouvementsEx = state.mouvements.filter((m) => m.exercice === exercice);
  const duplicates = detectDuplicateMouvements(mouvementsEx);
  if (duplicates.length > 0) {
    checks.push({
      id: 'doublons',
      code: 'CTRL-06',
      titre: `${duplicates.length} doublon(s) potentiel(s) détecté(s)`,
      message: `Écritures identiques (date, montant, libellé) : ${duplicates
        .slice(0, 2)
        .map((d) => d.libelle)
        .join(', ')}.`,
      severite: 'bloquant',
      detail: 'Supprimez les doublons dans Année fiscale → Recettes & Dépenses.',
    });
  } else {
    checks.push({
      id: 'doublons',
      code: 'CTRL-06',
      titre: 'Aucun doublon détecté',
      message: `${mouvementsEx.length} mouvement(s) vérifié(s) sans doublon.`,
      severite: 'ok',
    });
  }

  // 6. Rappel seuil d'immobilisation 500 € HT / 600 € TTC
  const assujetti = Boolean(state.entite?.assujettiTVA);
  const highExpenses = mouvementsEx.filter(
    (m) =>
      m.type === 'depense' &&
      !m.ignorerAlerteSeuil &&
      !['taxe_fonciere', 'cfe', 'copropriete', 'assurance_pno', 'gestion_honoraires', 'frais_acquisition_charges', 'interets_emprunt_manuel'].includes(
        m.categorieCode
      ) &&
      isAboveImmobilisationThreshold(m.montantCents, assujetti)
  );
  if (highExpenses.length > 0) {
    checks.push({
      id: 'seuil_immo',
      code: 'CTRL-07',
      titre: `${highExpenses.length} dépense(s) ≥ ${assujetti ? '500 € HT' : '600 € TTC'} à vérifier`,
      message:
        'Un bien durable (mobilier, électroménager, travaux) dépassant ce seuil doit être immobilisé plutôt que passé en charges.',
      severite: 'avertissement',
      detail: highExpenses.map((e) => `${e.libelle} (${(e.montantCents / 100).toFixed(2)} €)`).join(' · '),
    });
  } else {
    checks.push({
      id: 'seuil_immo',
      code: 'CTRL-07',
      titre: 'Distinction charges / immobilisations vérifiée',
      message: `Aucune dépense courante suspecte au-dessus du seuil de ${assujetti ? '500 € HT' : '600 € TTC'}.`,
      severite: 'ok',
    });
  }

  // 7. Vérification article 39 C CGI
  checks.push({
    id: 'art_39c',
    code: 'CTRL-08',
    titre: 'Règle Article 39 C du CGI respectée',
    message:
      fiscal.nouvelArdGenereCents > 0
        ? `Excédent d’amortissement plafonné et basculé en ARD reportable sans limite de durée.`
        : 'Aucune création ni aggravation de déficit par les amortissements.',
    severite: 'ok',
  });

  // 8. Avertissement conservation des pièces justificatives (6 ans minimum, non bloquant)
  const missingDepenses = mouvementsEx.filter((m) => m.type === 'depense' && !m.attachmentPath);
  const immosEx = state.immobilisations.filter(
    (im) => Number((im.dateMiseEnService || '').slice(0, 4)) === exercice
  );
  const missingImmos = immosEx.filter((im) => !im.attachmentPath);
  const totalMissing = missingDepenses.length + missingImmos.length;

  if (totalMissing > 0) {
    checks.push({
      id: 'justificatifs_manquants',
      code: 'CTRL-09',
      titre: `${totalMissing} pièce(s) justificative(s) manquante(s)`,
      message: `${missingDepenses.length} dépense(s) et ${missingImmos.length} immobilisation(s) de l’exercice ${exercice} n’ont pas de justificatif attaché (conservation légale : 6 ans minimum).`,
      severite: 'avertissement',
      detail: 'Utilisez le filtre « Afficher uniquement les pièces manquantes » dans Recettes & Dépenses ou Immobilisations.',
    });
  } else if (mouvementsEx.some((m) => m.type === 'depense') || immosEx.length > 0) {
    checks.push({
      id: 'justificatifs_manquants',
      code: 'CTRL-09',
      titre: 'Toutes les pièces justificatives sont jointes',
      message: `Les dépenses et immobilisations de l’exercice ${exercice} disposent d’un justificatif archivé localement.`,
      severite: 'ok',
    });
  }

  return checks;
}

function makeLine(
  caseCode: string,
  libelle: string,
  montantCents: number,
  options?: Partial<Pick<LigneCerfa, 'aide' | 'estTotal' | 'estSousTotal' | 'sens'>>
): LigneCerfa {
  return {
    caseCode,
    libelle,
    montantCents,
    montantEuro: roundFiscalEuro(montantCents),
    ...options,
  };
}

/**
 * Construit les 5 formulaires officiels prêts à recopier ligne par ligne sur impots.gouv.fr (mode EFI).
 */
export function buildLiasseFormulaires(
  state: EtatApplication,
  fiscal: ResultatFiscal,
  bilan: BilanComptable
): FormulaireLiasse[] {
  const ex = fiscal.exercice;
  const millesime = `Millésime fiscal ${ex} (déclaration au printemps ${ex + 1})`;
  const mouvementsEx = state.mouvements.filter((m) => m.exercice === ex);

  const sumCat = (codes: string[]) =>
    mouvementsEx
      .filter((m) => codes.includes(m.categorieCode))
      .reduce((acc, m) => acc + m.montantCents, 0);

  const achatsFournitures = sumCat(['petit_equipement', 'energie_eau']);
  const autresChargesExt = sumCat([
    'copropriete',
    'entretien_reparation',
    'assurance_pno',
    'gestion_honoraires',
    'telecom_internet',
    'frais_bancaires',
    'deplacements',
    'publicite_annonces',
    'frais_acquisition_charges',
    'autres_charges',
  ]) + fiscal.assurancesEmpruntsCents + fiscal.fraisDossierEmpruntsCents;
  const impotsTaxes = sumCat(['taxe_fonciere', 'cfe']);
  const chargesFinancieres =
    sumCat(['interets_emprunt_manuel']) + fiscal.interetsEmpruntsCents;

  const produitsExploitation = sumCat(['loyer', 'charges_locataire']);
  const autresProduits = sumCat(['autres_recettes']) + fiscal.reintegrationUsagePersoCents;

  const beneficeAvantDeficit = Math.max(
    0,
    fiscal.resultatAvantAmortissementCents - fiscal.amortissementsDeduitsArt39CCents
  );
  const deficitExercice = fiscal.deficitGenereExerciceCents;

  // 2033-C valeurs
  const immoBrutDebut = bilan.actifImmobiliseBrutCents;
  const amortCumulTotal = fiscal.detailDotations.reduce((acc, d) => acc + d.cumulFinCents, 0);
  const dotationExercice = fiscal.dotationAmortissementTheoriqueCents;
  const amortCumulDebut = Math.max(0, amortCumulTotal - dotationExercice);

  return [
    {
      id: '2031-SD',
      code: '2031-SD',
      titre: 'Déclaration de résultat BIC',
      sousTitre: 'Synthèse annuelle du bénéfice industriel et commercial (LMNP réel simplifié)',
      millesime,
      sections: [
        {
          titre: 'C. Récapitulation des éléments d’imposition',
          lignes: [
            makeLine('1 / Bénéfice', 'Bénéfice imposable de l’exercice (après art. 39 C et déficits)', Math.max(0, fiscal.resultatFiscalNetCents), {
              estTotal: true,
              sens: 'positif',
              aide: 'Si ce montant est > 0, il est à reporter également en 2042-C-PRO.',
            }),
            makeLine('1 / Déficit', 'Déficit fiscal reportable de l’exercice (10 ans)', deficitExercice, {
              estTotal: true,
              sens: deficitExercice > 0 ? 'negatif' : 'neutre',
              aide: 'Hors amortissements (conformément à l’article 39 C du CGI).',
            }),
            makeLine('ARD', 'Amortissements réputés différés (ARD) restant à reporter', fiscal.ardSortantCents, {
              aide: 'Stock cumulé reportable sans limite de durée.',
            }),
            makeLine('DEF', 'Stock total des déficits antérieurs reportables (10 ans)', fiscal.deficitsSortantsCents, {
              aide: 'Déficits LMNP imputables uniquement sur des bénéfices LMNP.',
            }),
          ],
        },
        {
          titre: 'Identification de l’activité',
          lignes: [
            makeLine('SIRET', state.entite?.siret || 'À renseigner', 0, {
              aide: 'Numéro SIRET à 14 chiffres de l’établissement LMNP.',
            }),
          ],
        },
      ],
    },
    {
      id: '2033-A',
      code: '2033-A',
      titre: 'Bilan simplifié',
      sousTitre: 'Actif et Passif au 31 décembre ' + ex,
      millesime,
      sections: [
        {
          titre: 'Actif (valeurs brutes / amortissements / net)',
          lignes: [
            makeLine('028', 'Immobilisations corporelles — Brut (terrain + constructions + mobilier)', bilan.actifImmobiliseBrutCents, {
              aide: 'Inclut le terrain (211), les constructions (213x) et le mobilier/matériel (218x).',
            }),
            makeLine('030', 'Amortissements cumulés sur immobilisations corporelles', bilan.actifAmortissementsCumulesCents),
            makeLine('048', 'Total I — Actif immobilisé net', bilan.actifImmobiliseNetCents, { estSousTotal: true }),
            makeLine('068', 'Clients et comptes rattachés', bilan.actifCreancesCents),
            makeLine('084', 'Disponibilités (compte bancaire 512)', Math.max(0, bilan.actifBanqueCents)),
            makeLine('096', 'Total II — Actif circulant net', Math.max(0, bilan.actifBanqueCents) + bilan.actifCreancesCents, {
              estSousTotal: true,
            }),
            makeLine('110', 'Total général de l’Actif net (I + II)', bilan.actifTotalNetCents, {
              estTotal: true,
              aide: 'Doit être exactement égal au total du Passif (case 180).',
            }),
          ],
        },
        {
          titre: 'Passif',
          lignes: [
            makeLine('120', 'Capital social ou individuel (compte de l’exploitant 108)', bilan.passifCompteExploitantCents, {
              aide: 'Apports et retraits nets de l’exploitant.',
            }),
            makeLine('134', 'Report à nouveau', bilan.passifReportANouveauCents),
            makeLine('136', 'Résultat comptable de l’exercice', bilan.passifResultatNetComptableCents, {
              aide: 'Résultat comptable (avant plafonnement fiscal 39 C).',
            }),
            makeLine('142', 'Total I — Capitaux propres', bilan.passifCapitauxPropresCents, { estSousTotal: true }),
            makeLine('156', 'Emprunts et dettes assimilées (capital restant dû 164)', bilan.passifEmpruntsCents),
            makeLine('166', 'Fournisseurs et comptes rattachés (401)', bilan.passifDettesExploitationCents),
            makeLine('176', 'Total III — Dettes', bilan.passifEmpruntsCents + bilan.passifDettesExploitationCents, {
              estSousTotal: true,
            }),
            makeLine('180', 'Total général du Passif (I + III)', bilan.passifTotalCents, {
              estTotal: true,
              aide:
                bilan.ecartEquilibreCents === 0
                  ? 'Équilibré avec l’Actif (110).'
                  : `Écart détecté : ${(bilan.ecartEquilibreCents / 100).toFixed(2)} €`,
            }),
          ],
        },
      ],
    },
    {
      id: '2033-B',
      code: '2033-B',
      titre: 'Compte de résultat simplifié',
      sousTitre: 'Produits, charges et passage du résultat comptable au résultat fiscal',
      millesime,
      sections: [
        {
          titre: 'A. Résultat comptable',
          lignes: [
            makeLine('218', 'Production vendue — Services (loyers & charges refacturées)', produitsExploitation),
            makeLine('230', 'Autres produits', autresProduits),
            makeLine('232', 'Total des produits d’exploitation (I)', produitsExploitation + autresProduits, {
              estSousTotal: true,
            }),
            makeLine('238', 'Achats stockés / non stockés (petit équipement, énergie, eau)', achatsFournitures),
            makeLine('242', 'Autres charges externes (copro, entretien, assurance, gestion…)', autresChargesExt),
            makeLine('244', 'Impôts, taxes et versements assimilés (Taxe foncière, CFE)', impotsTaxes),
            makeLine('254', 'Dotations aux amortissements comptables', dotationExercice),
            makeLine('264', 'Total des charges d’exploitation (II)', achatsFournitures + autresChargesExt + impotsTaxes + dotationExercice, {
              estSousTotal: true,
            }),
            makeLine('270', 'Résultat d’exploitation (I − II)', produitsExploitation + autresProduits - (achatsFournitures + autresChargesExt + impotsTaxes + dotationExercice), {
              estSousTotal: true,
            }),
            makeLine('294', 'Charges financières (intérêts d’emprunts)', chargesFinancieres),
            makeLine('310', 'Bénéfice ou perte comptable (avant retraitement fiscal)', bilan.passifResultatNetComptableCents, {
              estTotal: true,
            }),
          ],
        },
        {
          titre: 'B. Résultat fiscal (retraitements art. 39 C CGI)',
          lignes: [
            makeLine('312', 'Bénéfice comptable de l’exercice', Math.max(0, bilan.passifResultatNetComptableCents)),
            makeLine('314', 'Déficit comptable de l’exercice', Math.max(0, -bilan.passifResultatNetComptableCents)),
            makeLine('318', 'Amortissements non déductibles (art. 39 C — basculés en ARD)', fiscal.nouvelArdGenereCents, {
              aide: 'Réintégration fiscale obligatoire pour ne pas créer ou aggraver de déficit.',
            }),
            makeLine('316', 'Quote-part de charges personnelles non déductibles', fiscal.quotePartChargesPersoNonDedCents),
            makeLine('350', 'Déductions diverses (ARD antérieurs imputés sur bénéfice N)', Math.max(0, fiscal.amortissementsDeduitsArt39CCents - dotationExercice), {
              aide: 'Part du stock d’ARD antérieur consommée cette année.',
            }),
            makeLine('360', 'Déficits antérieurs imputés sur le résultat', fiscal.deficitsImputesCents),
            makeLine('370', 'Résultat fiscal — Bénéfice imposable', Math.max(0, fiscal.resultatFiscalNetCents), {
              estTotal: true,
              sens: 'positif',
            }),
            makeLine('372', 'Résultat fiscal — Déficit reportable', deficitExercice, {
              estTotal: true,
              sens: deficitExercice > 0 ? 'negatif' : 'neutre',
            }),
          ],
        },
      ],
    },
    {
      id: '2033-C',
      code: '2033-C',
      titre: 'Immobilisations et amortissements',
      sousTitre: 'Détail des valeurs brutes et mouvements d’amortissements (hors terrain)',
      millesime,
      sections: [
        {
          titre: 'I. Immobilisations corporelles (terrain inclus en brut)',
          lignes: [
            makeLine('440', 'Terrains (non amortissables)', bilan.actifTerrainsBrutCents),
            makeLine('450', 'Constructions & agencements (gros œuvre, façade, installations)', bilan.actifConstructionsBrutCents),
            makeLine('460', 'Autres immobilisations corporelles (mobilier, électroménager)', bilan.actifMobilierAutresBrutCents),
            makeLine('490', 'Total des immobilisations brutes', immoBrutDebut, { estTotal: true }),
          ],
        },
        {
          titre: 'II. Amortissements (art. 39 C suivi séparé)',
          lignes: [
            makeLine('540', 'Cumul des amortissements au début de l’exercice', amortCumulDebut),
            makeLine('542', 'Dotations comptables de l’exercice (linéaire prorata temporis)', dotationExercice),
            makeLine('548', 'Cumul des amortissements en fin d’exercice', amortCumulTotal, { estTotal: true }),
            makeLine('980', 'Amortissements réputés différés (ARD) en début d’exercice', fiscal.ardEntrantCents),
            makeLine('982', 'Dotation différée sur l’exercice (art. 39 C)', fiscal.nouvelArdGenereCents),
            makeLine('984', 'ARD imputés sur le bénéfice de l’exercice', Math.max(0, fiscal.amortissementsDeduitsArt39CCents - dotationExercice)),
            makeLine('986', 'Stock d’ARD restant à reporter fin ' + ex, fiscal.ardSortantCents, { estTotal: true }),
          ],
        },
      ],
    },
    {
      id: '2042-C-PRO',
      code: '2042-C-PRO',
      titre: 'Déclaration complémentaire des revenus',
      sousTitre: 'À reporter dans votre déclaration personnelle de revenus sur impots.gouv.fr',
      millesime,
      sections: [
        {
          titre: 'Revenus des locations meublées non professionnelles — Régime réel',
          lignes: [
            makeLine('5NA', 'Revenus nets positifs de l’année ' + ex + ' (déclarant 1, sans CGA)', beneficeAvantDeficit - fiscal.deficitsImputesCents, {
              estTotal: true,
              sens: 'positif',
              aide: 'Case 5NA si régime réel sans CGA (depuis la suppression de la majoration de 10%/15%).',
            }),
            makeLine('5NY', 'Déficits de l’année ' + ex + ' (déclarant 1)', deficitExercice, {
              estTotal: true,
              sens: deficitExercice > 0 ? 'negatif' : 'neutre',
              aide: 'Montant du déficit fiscal courant de l’exercice (hors ARD).',
            }),
            makeLine('5GA', 'Déficits antérieurs non encore imputés (stock total fin ' + ex + ')', fiscal.deficitsSortantsCents, {
              aide: 'Reportez dans la case correspondant à l’année d’origine du déficit (5GA à 5GJ selon année).',
            }),
          ],
        },
      ],
    },
  ];
}
