/**
 * Parseur local de relevés bancaires CSV / OFX / QIF (zéro cloud).
 * Prend en charge :
 * - CSV français (séparateur ; , ou tab, colonnes débit/crédit séparées ou montant signé)
 * - OFX (balises <STMTTRN>, <DTPOSTED>, <TRNAMT>, <NAME>/<MEMO>)
 * - QIF (lignes D, T, P/M, ^)
 */

import type { Mouvement, RegleCategorisation, TypeMouvement } from '../../types/lmnp';
import { computeMouvementHash } from '../../engine/validation';
import { parseEurosToCents } from '../../engine/money';
import { applyRulesToLabel } from './rulesEngine';

export interface ParsedBankLine {
  tempId: string;
  date: string; // YYYY-MM-DD
  libelle: string;
  tiers: string;
  montantCents: number; // positif
  type: TypeMouvement;
  categorieCode: string;
  logementId: string | null;
  hashDoublon: string;
  estDoublon: boolean;
  selectionne: boolean;
  formatSource: 'import_csv' | 'import_ofx';
  regleAppliquee?: string;
}

/** Normalise une date française JJ/MM/AAAA, JJ-MM-AAAA, AAAAMMJJ ou ISO en YYYY-MM-DD. */
export function normalizeBankDate(raw: string): string {
  const s = (raw || '').trim().replace(/"/g, '');
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d{8}/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  const fr = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (fr) {
    const day = fr[1].padStart(2, '0');
    const month = fr[2].padStart(2, '0');
    let year = fr[3];
    if (year.length === 2) year = Number(year) > 70 ? `19${year}` : `20${year}`;
    return `${year}-${month}-${day}`;
  }
  return '';
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function detectDelimiter(headerLine: string): string {
  const counts = [
    { d: ';', c: (headerLine.match(/;/g) || []).length },
    { d: '\t', c: (headerLine.match(/\t/g) || []).length },
    { d: ',', c: (headerLine.match(/,/g) || []).length },
  ].sort((a, b) => b.c - a.c);
  return counts[0].c > 0 ? counts[0].d : ';';
}

function finalizeLine(
  index: number,
  date: string,
  libelle: string,
  signedCents: number,
  formatSource: 'import_csv' | 'import_ofx',
  existingHashes: Set<string>,
  regles: RegleCategorisation[]
): ParsedBankLine | null {
  if (!date || signedCents === 0) return null;
  const type: TypeMouvement = signedCents > 0 ? 'recette' : 'depense';
  const montantCents = Math.abs(signedCents);
  const cleanLib = libelle.replace(/\s+/g, ' ').trim() || (type === 'recette' ? 'Encaissement bancaire' : 'Paiement bancaire');
  const match = applyRulesToLabel(cleanLib, type, regles);
  const hashDoublon = computeMouvementHash(date, montantCents, cleanLib, type);
  const estDoublon = existingHashes.has(hashDoublon);

  return {
    tempId: `imp_${index}_${date}_${montantCents}`,
    date,
    libelle: cleanLib,
    tiers: cleanLib.split(' ').slice(0, 3).join(' '),
    montantCents,
    type,
    categorieCode: match?.categorieCode || (type === 'recette' ? 'loyer' : 'autres_charges'),
    logementId: match?.logementId ?? null,
    hashDoublon,
    estDoublon,
    selectionne: !estDoublon,
    formatSource,
    regleAppliquee: match?.motCle,
  };
}

/** Parse un fichier CSV bancaire français ou international. */
export function parseCsvBankFile(
  content: string,
  existingMouvements: Mouvement[],
  regles: RegleCategorisation[]
): ParsedBankLine[] {
  const existingHashes = new Set(
    existingMouvements.map((m) => m.hashDoublon || computeMouvementHash(m.date, m.montantCents, m.libelle, m.type))
  );
  const rawLines = content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (rawLines.length < 2) return [];

  // Trouver la ligne d'en-tête (certaines banques ajoutent 2-3 lignes d'intro)
  let headerIdx = 0;
  for (let i = 0; i < Math.min(rawLines.length, 10); i++) {
    const low = rawLines[i].toLowerCase();
    if (low.includes('date') && (low.includes('libell') || low.includes('montant') || low.includes('debit') || low.includes('débit') || low.includes('label') || low.includes('amount'))) {
      headerIdx = i;
      break;
    }
  }

  const delimiter = detectDelimiter(rawLines[headerIdx]);
  const headers = splitCsvLine(rawLines[headerIdx], delimiter).map((h) =>
    h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  );

  const dateCol = headers.findIndex((h) => h.includes('date'));
  const libCol = headers.findIndex((h) => h.includes('libel') || h.includes('label') || h.includes('description') || h.includes('memo') || h.includes('operation'));
  const amountCol = headers.findIndex((h) => h === 'montant' || h.includes('amount') || h.includes('valeur'));
  const debitCol = headers.findIndex((h) => h.includes('debit'));
  const creditCol = headers.findIndex((h) => h.includes('credit'));

  const parsed: ParsedBankLine[] = [];
  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const cols = splitCsvLine(rawLines[i], delimiter);
    if (cols.length < 2) continue;

    const date = normalizeBankDate(cols[dateCol >= 0 ? dateCol : 0]);
    const libelle = cols[libCol >= 0 ? libCol : 1] || '';

    let signedCents = 0;
    if (amountCol >= 0 && cols[amountCol]) {
      signedCents = parseEurosToCents(cols[amountCol]);
    } else if (debitCol >= 0 || creditCol >= 0) {
      const deb = debitCol >= 0 && cols[debitCol] ? Math.abs(parseEurosToCents(cols[debitCol])) : 0;
      const cred = creditCol >= 0 && cols[creditCol] ? Math.abs(parseEurosToCents(cols[creditCol])) : 0;
      signedCents = cred > 0 ? cred : deb > 0 ? -deb : 0;
    } else {
      // Fallback: 3e colonne montant
      signedCents = parseEurosToCents(cols[2] || '0');
    }

    const line = finalizeLine(i, date, libelle, signedCents, 'import_csv', existingHashes, regles);
    if (line) parsed.push(line);
  }

  return parsed;
}

/** Parse un fichier OFX (Open Financial Exchange). */
export function parseOfxBankFile(
  content: string,
  existingMouvements: Mouvement[],
  regles: RegleCategorisation[]
): ParsedBankLine[] {
  const existingHashes = new Set(
    existingMouvements.map((m) => m.hashDoublon || computeMouvementHash(m.date, m.montantCents, m.libelle, m.type))
  );
  const blocks = content.split(/<STMTTRN>/i).slice(1);
  const parsed: ParsedBankLine[] = [];

  blocks.forEach((block, idx) => {
    const getTag = (tag: string) => {
      const m = block.match(new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i'));
      return m ? m[1].trim() : '';
    };
    const rawDate = getTag('DTPOSTED') || getTag('DTUSER');
    const rawAmount = getTag('TRNAMT');
    const name = getTag('NAME');
    const memo = getTag('MEMO');
    const libelle = [name, memo].filter(Boolean).join(' — ');
    const line = finalizeLine(
      idx,
      normalizeBankDate(rawDate),
      libelle,
      parseEurosToCents(rawAmount),
      'import_ofx',
      existingHashes,
      regles
    );
    if (line) parsed.push(line);
  });

  return parsed;
}

/** Parse un fichier QIF (Quicken Interchange Format). */
export function parseQifBankFile(
  content: string,
  existingMouvements: Mouvement[],
  regles: RegleCategorisation[]
): ParsedBankLine[] {
  const existingHashes = new Set(
    existingMouvements.map((m) => m.hashDoublon || computeMouvementHash(m.date, m.montantCents, m.libelle, m.type))
  );
  const entries = content.split(/\^\s*\r?\n/);
  const parsed: ParsedBankLine[] = [];

  entries.forEach((entry, idx) => {
    const lines = entry.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let date = '';
    let amount = '';
    let payee = '';
    let memo = '';
    for (const l of lines) {
      if (l.startsWith('D')) date = l.slice(1);
      else if (l.startsWith('T')) amount = l.slice(1);
      else if (l.startsWith('P')) payee = l.slice(1);
      else if (l.startsWith('M')) memo = l.slice(1);
    }
    const line = finalizeLine(
      idx,
      normalizeBankDate(date),
      [payee, memo].filter(Boolean).join(' — '),
      parseEurosToCents(amount),
      'import_csv',
      existingHashes,
      regles
    );
    if (line) parsed.push(line);
  });

  return parsed;
}

/** Détecte automatiquement le format (OFX / QIF / CSV) et parse le relevé. */
export function parseBankStatement(
  filename: string,
  content: string,
  existingMouvements: Mouvement[],
  regles: RegleCategorisation[]
): ParsedBankLine[] {
  const ext = filename.toLowerCase().split('.').pop();
  if (ext === 'ofx' || ext === 'qfx' || content.includes('<STMTTRN>')) {
    return parseOfxBankFile(content, existingMouvements, regles);
  }
  if (ext === 'qif' || content.trim().startsWith('!Type:')) {
    return parseQifBankFile(content, existingMouvements, regles);
  }
  return parseCsvBankFile(content, existingMouvements, regles);
}
