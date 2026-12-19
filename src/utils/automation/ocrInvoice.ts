/**
 * Module OCR 100 % local via Tesseract.js pour analyser des factures (image / photo).
 * Extrait la date, le fournisseur probable et le montant TTC (avec détection du seuil 600 € TTC / 500 € HT).
 */

import { parseEurosToCents } from '../../engine/money';
import { isAboveImmobilisationThreshold } from '../../engine/validation';

export interface OcrExtractionResult {
  rawText: string;
  dateIso: string;
  fournisseur: string;
  montantCents: number;
  alerteSeuilImmobilisation: boolean;
}

/** Analyse un texte OCR brut de facture française pour en extraire date, fournisseur et montant TTC. */
export function extractInvoiceFieldsFromText(
  rawText: string,
  assujettiTVA = false
): OcrExtractionResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  // Date : JJ/MM/AAAA ou JJ-MM-AAAA ou JJ.MM.AAAA
  let dateIso = new Date().toISOString().slice(0, 10);
  const dateMatch = rawText.match(/\b(\d{2})[./-](\d{2})[./-](20\d{2})\b/);
  if (dateMatch) {
    dateIso = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
  }

  // Fournisseur : première ligne non numérique significative
  const fournisseur =
    lines.find((l) => /[a-zA-ZÀ-ÿ]{3,}/.test(l) && !/facture|invoice|date|client|siret/i.test(l)) ||
    'Fournisseur à préciser';

  // Montant TTC : privilégier les lignes contenant "TOTAL TTC" / "NET A PAYER" / "TOTAL"
  let montantCents = 0;
  const amountRegex = /(\d{1,3}(?:[\s.]\d{3})*|\d+)[,.](\d{2})\s*€?/g;

  const prioritizedLine = lines.find((l) => /total\s*ttc|net\s*[àa]\s*payer|montant\s*ttc/i.test(l));
  if (prioritizedLine) {
    const matches = [...prioritizedLine.matchAll(amountRegex)];
    if (matches.length > 0) {
      montantCents = parseEurosToCents(matches[matches.length - 1][0]);
    }
  }

  if (montantCents === 0) {
    // Repli : montant le plus élevé détecté sur la facture (souvent le TTC)
    let maxFound = 0;
    for (const m of rawText.matchAll(amountRegex)) {
      const cents = parseEurosToCents(m[0]);
      if (cents > maxFound && cents < 50_000_000) {
        maxFound = cents;
      }
    }
    montantCents = maxFound;
  }

  return {
    rawText,
    dateIso,
    fournisseur: fournisseur.slice(0, 60),
    montantCents,
    alerteSeuilImmobilisation: isAboveImmobilisationThreshold(montantCents, assujettiTVA),
  };
}

/** Exécute Tesseract.js en local dans le navigateur/webview Tauri (sans envoyer la facture à un serveur). */
export async function runLocalInvoiceOcr(
  file: File,
  onProgress?: (pct: number, statusLabel: string) => void,
  assujettiTVA = false
): Promise<OcrExtractionResult> {
  if (file.type === 'application/pdf') {
    throw new Error(
      'Pour une précision optimale hors ligne, exportez la page de la facture PDF en image PNG ou JPG avant de la déposer.'
    );
  }

  onProgress?.(5, 'Chargement du moteur OCR local…');
  const Tesseract = await import('tesseract.js');

  const result = await Tesseract.recognize(file, 'fra', {
    logger: (m: { status?: string; progress?: number }) => {
      if (typeof m.progress === 'number') {
        const pct = Math.max(10, Math.min(98, Math.round(m.progress * 100)));
        onProgress?.(pct, m.status || 'Analyse du document…');
      }
    },
  });

  onProgress?.(100, 'Extraction terminée');
  return extractInvoiceFieldsFromText(result.data?.text || '', assujettiTVA);
}
