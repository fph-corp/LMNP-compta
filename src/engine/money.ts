/**
 * Utilitaires monétaires exacts au centime près.
 * Aucun calcul comptable n'est effectué en flottant : tout passe par des entiers (centimes d'euro).
 */

/** Convertit une saisie texte (ex: "1 234,56" ou "1234.56") en centimes entiers. */
export function parseEurosToCents(input: string | number): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return 0;
    return Math.round(input * 100);
  }
  const cleaned = input
    .trim()
    .replace(/\s+/g, '')
    .replace(/\u00a0/g, '')
    .replace(/€/g, '')
    .replace(/,/g, '.');
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed * 100);
}

/** Arrondi fiscal DGFiP à l'euro le plus proche (demi-euro arrondi à l'entier supérieur en valeur absolue). */
export function roundFiscalEuro(cents: number): number {
  if (cents === 0) return 0;
  const sign = cents < 0 ? -1 : 1;
  const absCents = Math.abs(Math.round(cents));
  const euros = Math.floor((absCents + 50) / 100);
  return sign * euros;
}

/** Formate des centimes en chaîne lisible française (ex: "1 234,56 €"). */
export function formatEurosFromCents(cents: number, withSymbol = true): string {
  const rounded = Math.round(cents);
  const safeCents = rounded === 0 ? 0 : rounded;
  const value = safeCents / 100;
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  return withSymbol ? `${formatted}\u00a0€` : formatted;
}

/** Formate des euros entiers pour la liasse fiscale (ex: "1 235 €"). */
export function formatFiscalEuros(euros: number, withSymbol = true): string {
  const rounded = Math.round(euros);
  const safeEuros = rounded === 0 ? 0 : rounded;
  const formatted = new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: 0,
  }).format(safeEuros);
  return withSymbol ? `${formatted}\u00a0€` : formatted;
}

/** Formate des centimes au format FEC (virgule décimale, sans séparateur de milliers, ex: "1234,56"). */
export function formatFecAmount(cents: number): string {
  const abs = Math.abs(Math.round(cents));
  const euros = Math.floor(abs / 100);
  const rest = abs % 100;
  return `${euros},${String(rest).padStart(2, '0')}`;
}

/** Formate une date YYYY-MM-DD en YYYYMMDD (format FEC). */
export function formatDateFec(isoDate: string): string {
  return isoDate.replace(/-/g, '').slice(0, 8);
}

/** Formate une date YYYY-MM-DD en JJ/MM/AAAA (format français). */
export function formatDateFR(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return isoDate;
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** Répartit un montant entier en centimes selon des pourcentages en garantissant que la somme = total. */
export function splitCentsByPercentages(totalCents: number, percentages: number[]): number[] {
  const sumPct = percentages.reduce((acc, p) => acc + p, 0);
  if (sumPct <= 0 || percentages.length === 0) return percentages.map(() => 0);

  const rawShares = percentages.map((p) => (totalCents * p) / sumPct);
  const floored = rawShares.map((v) => Math.floor(v));
  let remainder = Math.round(totalCents) - floored.reduce((acc, v) => acc + v, 0);

  const indicesByFraction = rawShares
    .map((v, idx) => ({ idx, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remainder; i++) {
    floored[indicesByFraction[i % indicesByFraction.length].idx] += 1;
  }
  return floored;
}

/** Indique si une année civile est bissextile. */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Nombre exact de jours dans l'année fiscale (365 ou 366). */
export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

/** Nombre de jours inclus entre deux dates ISO (UTC pour éviter tout décalage horaire). */
export function daysBetweenInclusive(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 0;
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  if (endUtc < startUtc) return 0;
  return Math.floor((endUtc - startUtc) / 86_400_000) + 1;
}

/** Génère un identifiant court déterministe ou aléatoire local. */
export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
