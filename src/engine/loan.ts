/**
 * Générateur déterministe de tableau d'amortissement d'emprunt immobilier.
 * Calcul exact en centimes d'euro avec ajustement automatique de la dernière échéance
 * pour garantir un capital restant dû exactement égal à 0,00 €.
 */

import type { EcheanceEmprunt, Emprunt } from '../types/lmnp';

/** Ajoute N mois à une date ISO YYYY-MM-DD en gérant proprement la fin de mois. */
function addMonthsIso(isoDate: string, monthsToAdd: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const totalMonths = y * 12 + (m - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDayInMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(d || 1, maxDayInMonth);
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

/** Génère l'intégralité de l'échéancier mensuel d'un emprunt. */
export function generateLoanSchedule(emprunt: Emprunt): EcheanceEmprunt[] {
  const { capitalEmprunteCents, tauxAnnuelPct, dureeMois, datePremiereEcheance, assuranceMensuelleCents } = emprunt;
  if (capitalEmprunteCents <= 0 || dureeMois <= 0 || !datePremiereEcheance) {
    return [];
  }

  const r = tauxAnnuelPct / 100 / 12;
  let mensualiteHorsAssuranceCents: number;
  if (r === 0) {
    mensualiteHorsAssuranceCents = Math.round(capitalEmprunteCents / dureeMois);
  } else {
    const factor = Math.pow(1 + r, dureeMois);
    mensualiteHorsAssuranceCents = Math.round((capitalEmprunteCents * (r * factor)) / (factor - 1));
  }

  const schedule: EcheanceEmprunt[] = [];
  let capitalRestant = Math.round(capitalEmprunteCents);

  for (let i = 1; i <= dureeMois; i++) {
    const date = addMonthsIso(datePremiereEcheance, i - 1);
    const annee = Number(date.slice(0, 4));
    const interetsCents = r === 0 ? 0 : Math.round(capitalRestant * r);

    let capitalRembourseCents: number;
    let mensualiteEffectiveCents: number;

    if (i === dureeMois || mensualiteHorsAssuranceCents - interetsCents >= capitalRestant) {
      capitalRembourseCents = capitalRestant;
      mensualiteEffectiveCents = capitalRembourseCents + interetsCents;
    } else {
      capitalRembourseCents = Math.max(0, mensualiteHorsAssuranceCents - interetsCents);
      mensualiteEffectiveCents = mensualiteHorsAssuranceCents;
    }

    const capitalFinCents = Math.max(0, capitalRestant - capitalRembourseCents);
    const assuranceCents = Math.max(0, Math.round(assuranceMensuelleCents));

    schedule.push({
      numero: i,
      date,
      annee,
      capitalDebutCents: capitalRestant,
      mensualiteHorsAssuranceCents: mensualiteEffectiveCents,
      interetsCents,
      capitalRembourseCents,
      assuranceCents,
      totalEcheanceCents: mensualiteEffectiveCents + assuranceCents,
      capitalFinCents,
    });

    capitalRestant = capitalFinCents;
    if (capitalRestant === 0 && i < dureeMois) {
      break;
    }
  }

  return schedule;
}

export interface LoanAnnualSummary {
  empruntId: string;
  libelle: string;
  annee: number;
  echeancesAnnee: EcheanceEmprunt[];
  interetsAnneeCents: number;
  assuranceAnneeCents: number;
  capitalRembourseAnneeCents: number;
  fraisDossierCents: number;
  capitalRestantDebutAnneeCents: number;
  capitalRestantFinAnneeCents: number;
  estPremiereAnnee: boolean;
}

/** Synthèse annuelle des intérêts, assurances et capital restant dû pour un exercice donné. */
export function summarizeLoanForYear(emprunt: Emprunt, year: number): LoanAnnualSummary {
  const schedule = generateLoanSchedule(emprunt);
  const echeancesAnnee = schedule.filter((e) => e.annee === year);
  const firstYear = schedule.length > 0 ? schedule[0].annee : year;
  const estPremiereAnnee = firstYear === year;

  const interetsAnneeCents = echeancesAnnee.reduce((acc, e) => acc + e.interetsCents, 0);
  const assuranceAnneeCents = echeancesAnnee.reduce((acc, e) => acc + e.assuranceCents, 0);
  const capitalRembourseAnneeCents = echeancesAnnee.reduce((acc, e) => acc + e.capitalRembourseCents, 0);
  const fraisDossierCents = estPremiereAnnee ? Math.max(0, Math.round(emprunt.fraisDossierCents)) : 0;

  let capitalRestantDebutAnneeCents = 0;
  let capitalRestantFinAnneeCents = 0;

  if (echeancesAnnee.length > 0) {
    capitalRestantDebutAnneeCents = echeancesAnnee[0].capitalDebutCents;
    capitalRestantFinAnneeCents = echeancesAnnee[echeancesAnnee.length - 1].capitalFinCents;
  } else {
    const pastEcheances = schedule.filter((e) => e.annee < year);
    if (pastEcheances.length > 0) {
      capitalRestantDebutAnneeCents = pastEcheances[pastEcheances.length - 1].capitalFinCents;
      capitalRestantFinAnneeCents = capitalRestantDebutAnneeCents;
    } else if (year < firstYear) {
      capitalRestantDebutAnneeCents = 0;
      capitalRestantFinAnneeCents = 0;
    }
  }

  return {
    empruntId: emprunt.id,
    libelle: emprunt.libelle,
    annee: year,
    echeancesAnnee,
    interetsAnneeCents,
    assuranceAnneeCents,
    capitalRembourseAnneeCents,
    fraisDossierCents,
    capitalRestantDebutAnneeCents,
    capitalRestantFinAnneeCents,
    estPremiereAnnee,
  };
}
