import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAttachmentFilename,
  sanitizeSupplierName,
} from './attachments.ts';
import { createEmptyState } from '../engine/emptyState.ts';
import {
  computeBalanceSheet,
  computeFiscalResult,
  generateJournalEntries,
  runCoherenceChecks,
} from '../engine/accounting.ts';
import { generateFecContent } from '../engine/fec.ts';

describe('sanitizeSupplierName', () => {
  it('normalise les accents, espaces et caractères spéciaux', () => {
    assert.equal(sanitizeSupplierName('Électricité de France (EDF)'), 'ELECTRICITE_DE_FRANCE_EDF');
    assert.equal(sanitizeSupplierName('IKEA'), 'IKEA');
    assert.equal(sanitizeSupplierName('  Leroy & Merlin  '), 'LEROY_MERLIN');
  });

  it('retourne JUSTIFICATIF si vide ou non alphanumérique', () => {
    assert.equal(sanitizeSupplierName(''), 'JUSTIFICATIF');
    assert.equal(sanitizeSupplierName('---'), 'JUSTIFICATIF');
  });

  it('tronque à 32 caractères', () => {
    const long = 'FOURNISSEUR_TRES_LONG_AVEC_BEAUCOUP_DE_CARACTERES_SUPPLEMENTAIRES';
    assert.ok(sanitizeSupplierName(long).length <= 32);
  });
});

describe('buildAttachmentFilename', () => {
  it('formate le chemin justificatifs/{ANNEE}/{DATE}_{FOURNISSEUR}_{MONTANT}.{ext}', () => {
    const res = buildAttachmentFilename({
      dateIso: '2026-03-02',
      supplier: 'IKEA',
      montantCents: 74900,
      originalFilename: 'scan0012.PDF',
      existingPaths: new Set(),
    });
    assert.equal(res.filename, '2026-03-02_IKEA_749.00.pdf');
    assert.equal(res.relativePath, 'justificatifs/2026/2026-03-02_IKEA_749.00.pdf');
    assert.equal(res.pieceRef, '2026-03-02_IKEA_749.00');
  });

  it('gère les collisions de noms avec _2 et _3', () => {
    const existing = new Set<string>([
      'justificatifs/2026/2026-03-02_IKEA_749.00.pdf',
      'justificatifs/2026/2026-03-02_IKEA_749.00_2.pdf',
    ]);
    const res = buildAttachmentFilename({
      dateIso: '2026-03-02',
      supplier: 'IKEA',
      montantCents: 74900,
      originalFilename: 'facture.pdf',
      existingPaths: existing,
    });
    assert.equal(res.filename, '2026-03-02_IKEA_749.00_3.pdf');
    assert.equal(res.relativePath, 'justificatifs/2026/2026-03-02_IKEA_749.00_3.pdf');
    assert.equal(res.pieceRef, '2026-03-02_IKEA_749.00_3');
  });

  it('déduit l’extension depuis le type MIME si absente', () => {
    const res = buildAttachmentFilename({
      dateIso: '2026-05-10',
      supplier: 'Syndic',
      montantCents: 32050,
      originalFilename: 'justif',
      mimeType: 'image/jpeg',
      existingPaths: new Set(),
    });
    assert.equal(res.filename, '2026-05-10_SYNDIC_320.50.jpg');
  });
});

describe('FEC PieceRef et contrôle CTRL-09', () => {
  it('propage pieceRef / attachmentName dans la colonne PieceRef du FEC et alerte CTRL-09', () => {
    const state = createEmptyState(2026);
    state.entite = {
      raisonSociale: 'Test LMNP',
      nomExploitant: 'Dupont',
      prenomExploitant: 'Jean',
      adresse: '1 rue de Paris',
      codePostal: '75001',
      ville: 'Paris',
      siret: '12345678900012',
      siren: '123456789',
      dateDebutActivite: '2026-01-01',
      regime: 'reel_simplifie',
      typeExploitation: 'individuel',
      exploitants: [{ id: 'exp_1', nom: 'Dupont', prenom: 'Jean', quotePartPct: 100 }],
      serviceImpotsEntreprises: 'SIE Paris 1er',
      exerciceMillesime: 2026,
      repriseAnterieure: null,
      assujettiTVA: false,
      adherentCGA: false,
    };
    state.logements = [
      {
        id: 'log_1',
        nom: 'Studio Test',
        adresse: '2 rue de Lyon',
        codePostal: '69001',
        ville: 'Lyon',
        typeBien: 'studio',
        dateAcquisition: '2026-01-01',
        dateMiseEnLocation: '2026-01-01',
        prixAcquisitionCents: 15000000,
        fraisAcquisitionCents: 0,
        fraisEnCharges: true,
        composants: [],
      },
    ];
    state.mouvements = [
      {
        id: 'mvt_1',
        exercice: 2026,
        logementId: 'log_1',
        date: '2026-03-02',
        type: 'depense',
        categorieCode: 'copropriete',
        libelle: 'Appel charges T1',
        tiers: 'Syndic Alpha',
        montantCents: 45000,
        pieceRef: '',
        attachmentPath: 'justificatifs/2026/2026-03-02_SYNDIC_ALPHA_450.00.pdf',
        attachmentName: '2026-03-02_SYNDIC_ALPHA_450.00.pdf',
        modePaiement: 'virement',
        source: 'manuel',
        hashDoublon: 'h1',
        estPayeParExploitant: false,
      },
      {
        id: 'mvt_2',
        exercice: 2026,
        logementId: 'log_1',
        date: '2026-04-02',
        type: 'depense',
        categorieCode: 'assurance_pno',
        libelle: 'Assurance PNO',
        tiers: 'Assureur',
        montantCents: 18000,
        pieceRef: '',
        modePaiement: 'virement',
        source: 'manuel',
        hashDoublon: 'h2',
        estPayeParExploitant: false,
      },
    ];
    state.immobilisations = [
      {
        id: 'imm_1',
        logementId: 'log_1',
        libelle: 'Canapé',
        categorie: 'mobilier',
        dateMiseEnService: '2026-03-02',
        montantCents: 74900,
        dureeAns: 5,
        compteImmobilisation: '2184',
        compteAmortissement: '28184',
        fournisseur: 'IKEA',
        pieceRef: '2026-03-02_IKEA_749.00',
        attachmentPath: 'justificatifs/2026/2026-03-02_IKEA_749.00.pdf',
        attachmentName: '2026-03-02_IKEA_749.00.pdf',
        amortissementsCumulesAnterieursCents: 0,
      },
    ];

    const entries = generateJournalEntries(state, 2026);
    const fec = generateFecContent(entries);
    assert.ok(fec.includes('2026-03-02_SYNDIC_ALPHA_450.00.pdf'));
    assert.ok(fec.includes('2026-03-02_IKEA_749.00'));

    const fiscal = computeFiscalResult(state, 2026);
    const bilan = computeBalanceSheet(state, 2026);
    const checksBefore = runCoherenceChecks(state, 2026, fiscal, bilan);
    const ctrl09Before = checksBefore.find((c) => c.code === 'CTRL-09');
    assert.ok(ctrl09Before);
    assert.equal(ctrl09Before.severite, 'avertissement');
    assert.ok(ctrl09Before.message.includes('1 dépense'));

    // Une fois la pièce attachée, CTRL-09 passe à 'ok'
    state.mouvements[1].attachmentPath = 'justificatifs/2026/2026-04-02_ASSUREUR_180.00.pdf';
    state.mouvements[1].attachmentName = '2026-04-02_ASSUREUR_180.00.pdf';
    const checksAfter = runCoherenceChecks(state, 2026, fiscal, bilan);
    const ctrl09After = checksAfter.find((c) => c.code === 'CTRL-09');
    assert.ok(ctrl09After);
    assert.equal(ctrl09After.severite, 'ok');
  });
});
