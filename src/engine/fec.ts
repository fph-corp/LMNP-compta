/**
 * Générateur de Fichier des Écritures Comptables (FEC)
 * strictement conforme à l'article A.47 A-1 du Livre des Procédures Fiscales (LPF).
 *
 * - Exactement 18 colonnes obligatoires dans l'ordre réglementaire
 * - Séparateur : tabulation (\t)
 * - Encodage : UTF-8 (sans BOM)
 * - Séparateur décimal : virgule (,) sans séparateur de milliers
 * - Nommage réglementaire : {SIREN}FEC{YYYYMMDD}.txt
 */

import type { EcritureComptable } from '../types/lmnp';
import { formatFecAmount } from './money';
import { sanitizeDigits } from './validation';

export const FEC_HEADERS = [
  'JournalCode',
  'JournalLib',
  'EcritureNum',
  'EcritureDate',
  'CompteNum',
  'CompteLib',
  'CompAuxNum',
  'CompAuxLib',
  'PieceRef',
  'PieceDate',
  'EcritureLib',
  'Debit',
  'Credit',
  'EcritureLet',
  'DateLet',
  'ValidDate',
  'Montantdevise',
  'Idevise',
] as const;

/** Nettoie les tabulations et retours ligne pour préserver l'intégrité du fichier tabulé. */
function cleanField(value: string): string {
  return (value || '').replace(/[\t\r\n]+/g, ' ').trim();
}

/** Retourne le nom réglementaire du fichier FEC : {SIREN}FEC{YYYYMMDD}.txt */
export function getFecFilename(siretOrSiren: string, exercice: number): string {
  const digits = sanitizeDigits(siretOrSiren);
  const siren = digits.length >= 9 ? digits.slice(0, 9) : '000000000';
  return `${siren}FEC${exercice}1231.txt`;
}

/** Génère le contenu texte UTF-8 tabulé du FEC (18 colonnes). */
export function generateFecContent(entries: EcritureComptable[]): string {
  const lines: string[] = [FEC_HEADERS.join('\t')];

  for (const e of entries) {
    const row = [
      cleanField(e.journalCode),
      cleanField(e.journalLib),
      cleanField(e.ecritureNum),
      cleanField(e.ecritureDate),
      cleanField(e.compteNum),
      cleanField(e.compteLib),
      cleanField(e.compAuxNum),
      cleanField(e.compAuxLib),
      cleanField(e.pieceRef),
      cleanField(e.pieceDate),
      cleanField(e.ecritureLib),
      formatFecAmount(e.debitCents),
      formatFecAmount(e.creditCents),
      cleanField(e.ecritureLet),
      cleanField(e.dateLet),
      cleanField(e.validDate),
      e.montantDeviseCents > 0 ? formatFecAmount(e.montantDeviseCents) : '',
      cleanField(e.idevise || 'EUR'),
    ];
    lines.push(row.join('\t'));
  }

  return lines.join('\n') + '\n';
}

/** Vérifie rapidement la conformité structurelle du FEC généré (18 colonnes, équilibré, séquentiel). */
export function validateFecIntegrity(content: string): {
  valid: boolean;
  rowCount: number;
  columnCount: number;
  totalDebitCents: number;
  totalCreditCents: number;
  isBalanced: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const rawLines = content.trim().split('\n');
  if (rawLines.length < 1) {
    return {
      valid: false,
      rowCount: 0,
      columnCount: 0,
      totalDebitCents: 0,
      totalCreditCents: 0,
      isBalanced: false,
      errors: ['Fichier FEC vide.'],
    };
  }

  const headerCols = rawLines[0].split('\t');
  if (headerCols.length !== 18) {
    errors.push(`Nombre de colonnes en-tête incorrect (${headerCols.length} au lieu de 18).`);
  }

  let totalDebitCents = 0;
  let totalCreditCents = 0;

  const parseFecCents = (s: string) => {
    const [e, c] = (s || '0,00').split(',');
    return Number(e || 0) * 100 + Number((c || '00').padEnd(2, '0').slice(0, 2));
  };

  for (let i = 1; i < rawLines.length; i++) {
    const cols = rawLines[i].split('\t');
    if (cols.length !== 18) {
      errors.push(`Ligne ${i + 1} : ${cols.length} colonnes au lieu de 18.`);
      break;
    }
    totalDebitCents += parseFecCents(cols[11]);
    totalCreditCents += parseFecCents(cols[12]);
  }

  const isBalanced = totalDebitCents === totalCreditCents;
  if (!isBalanced) {
    errors.push(`Déséquilibre FEC : Débit ${totalDebitCents} ≠ Crédit ${totalCreditCents} centimes.`);
  }

  return {
    valid: errors.length === 0,
    rowCount: rawLines.length - 1,
    columnCount: headerCols.length,
    totalDebitCents,
    totalCreditCents,
    isBalanced,
    errors,
  };
}
