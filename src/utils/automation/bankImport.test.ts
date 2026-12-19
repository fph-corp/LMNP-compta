import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBankStatement } from './bankImport';
import { DEFAULT_CATEGORISATION_RULES } from './rulesEngine';
import { extractInvoiceFieldsFromText } from './ocrInvoice';
import type { Mouvement } from '../../types/lmnp';

test('French CSV parser handles semicolons, split debit/credit, rules, and duplicates', () => {
  const csv = [
    'Date;Libellé;Débit;Crédit',
    '10/01/2025;VIR LOYER JANVIER DUPONT;;950,00',
    '15/01/2025;PRLV EDF FACTURE 12345;84,30;',
    '20/01/2025;APPEL SYNDIC FONCIA T1;240,00;',
  ].join('\n');

  const existing: Mouvement[] = [
    {
      id: 'ex1',
      exercice: 2025,
      logementId: null,
      date: '2025-01-10',
      type: 'recette',
      categorieCode: 'loyer',
      libelle: 'VIR LOYER JANVIER DUPONT',
      tiers: 'Dupont',
      montantCents: 95000,
      pieceRef: '',
      modePaiement: 'virement',
      source: 'manuel',
    },
  ];

  const parsed = parseBankStatement('releve.csv', csv, existing, DEFAULT_CATEGORISATION_RULES);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].estDoublon, true);
  assert.equal(parsed[0].selectionne, false);
  assert.equal(parsed[0].categorieCode, 'loyer');
  assert.equal(parsed[1].type, 'depense');
  assert.equal(parsed[1].montantCents, 8430);
  assert.equal(parsed[1].categorieCode, 'energie_eau');
  assert.equal(parsed[2].categorieCode, 'copropriete');
});

test('OFX parser extracts transactions and applies keyword rules', () => {
  const ofx = `
<OFX>
  <BANKTRANLIST>
    <STMTTRN>
      <DTPOSTED>20250205120000
      <TRNAMT>1120.50
      <NAME>AIRBNB PAYMENTS
    </STMTTRN>
    <STMTTRN>
      <DTPOSTED>20250212
      <TRNAMT>-145.00
      <NAME>LEROY MERLIN
    </STMTTRN>
  </BANKTRANLIST>
</OFX>`;

  const parsed = parseBankStatement('bank.ofx', ofx, [], DEFAULT_CATEGORISATION_RULES);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].date, '2025-02-05');
  assert.equal(parsed[0].montantCents, 112050);
  assert.equal(parsed[0].categorieCode, 'loyer');
  assert.equal(parsed[1].montantCents, 14500);
  assert.equal(parsed[1].categorieCode, 'entretien_reparation');
});

test('OCR text extractor detects date, supplier, total TTC, and 600 EUR threshold alert', () => {
  const text = `
    MAISON DU MEUBLE LYON
    Facture N° 2025-441
    Date : 14/03/2025
    Canapé convertible 3 places : 749,00 €
    Total TTC : 899,00 €
  `;
  const res = extractInvoiceFieldsFromText(text, false);
  assert.equal(res.dateIso, '2025-03-14');
  assert.equal(res.fournisseur, 'MAISON DU MEUBLE LYON');
  assert.equal(res.montantCents, 89900);
  assert.equal(res.alerteSeuilImmobilisation, true);
});
