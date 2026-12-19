/**
 * Plan Comptable Général (PCG) adapté au LMNP au régime réel simplifié,
 * catégories de recettes/dépenses et ventilations standard par composants.
 */

import type { CategorieComptable, ComposantAmortissement, TypeBien } from '../types/lmnp';
import { generateId, splitCentsByPercentages } from './money';

export const COMPTES_PCG: Record<string, string> = {
  '108': "Compte de l'exploitant",
  '110': 'Report à nouveau (solde créditeur)',
  '119': 'Report à nouveau (solde débiteur)',
  '120': "Résultat de l'exercice (bénéfice)",
  '129': "Résultat de l'exercice (perte)",
  '164': 'Emprunts auprès des établissements de crédit',
  '211': 'Terrains',
  '2131': 'Bâtiments - Gros œuvre',
  '2132': 'Bâtiments - Façade & étanchéité',
  '2133': 'Bâtiments - Installations techniques',
  '2135': 'Installations générales, agencements',
  '2183': 'Matériel informatique',
  '2184': 'Mobilier et équipements',
  '28131': 'Amortissements bâtiments - Gros œuvre',
  '28132': 'Amortissements bâtiments - Façade & étanchéité',
  '28133': 'Amortissements installations techniques',
  '28135': 'Amortissements agencements intérieurs',
  '28183': 'Amortissements matériel informatique',
  '28184': 'Amortissements mobilier',
  '401': 'Fournisseurs',
  '411': 'Clients / Locataires',
  '512': 'Banque',
  '606': 'Achats non stockés de matières et fournitures',
  '6063': "Fournitures d'entretien et petit équipement",
  '613': 'Locations et charges locatives',
  '614': 'Charges de copropriété',
  '615': 'Entretien et réparations',
  '616': "Primes d'assurance",
  '6161': 'Assurance emprunteur',
  '622': 'Rémunérations d’intermédiaires et honoraires',
  '6226': 'Honoraires comptables / CGA / agence',
  '623': 'Publicité et annonces',
  '625': 'Déplacements et missions',
  '626': 'Frais postaux et télécommunications',
  '627': 'Services bancaires',
  '6271': 'Frais de dossier bancaires',
  '63511': 'Cotisation Foncière des Entreprises (CFE)',
  '63512': 'Taxe foncière',
  '661': "Charges d'intérêts",
  '68112': 'Dotations aux amortissements des immobilisations corporelles',
  '706': 'Prestations de services - Loyers encaissés',
  '708': 'Produits des activités annexes - Charges refacturées',
  '758': 'Produits divers de gestion courante',
  '791': 'Transferts de charges / Usage personnel',
};

export const CATEGORIES_LMNP: CategorieComptable[] = [
  // RECETTES
  {
    code: 'loyer',
    libelle: 'Loyers meublés encaissés (HC)',
    type: 'recette',
    comptePCG: '706',
    compteLibPCG: 'Prestations de services - Loyers encaissés',
    ligne2033B: '218',
    aide: 'Loyers hors charges ou loyers TCC en location saisonnière / meublé de tourisme.',
  },
  {
    code: 'charges_locataire',
    libelle: 'Provisions / charges récupérées auprès du locataire',
    type: 'recette',
    comptePCG: '708',
    compteLibPCG: 'Produits des activités annexes - Charges refacturées',
    ligne2033B: '218',
    aide: 'En BIC réel simplifié, les provisions sur charges encaissées sont comptabilisées en produits.',
  },
  {
    code: 'autres_recettes',
    libelle: 'Autres produits (indemnités assurance, retenue dépôt)',
    type: 'recette',
    comptePCG: '758',
    compteLibPCG: 'Produits divers de gestion courante',
    ligne2033B: '230',
    aide: 'Remboursements d’assurance, indemnités d’occupation ou retenues définitives sur dépôt de garantie.',
  },
  // DÉPENSES
  {
    code: 'copropriete',
    libelle: 'Charges de copropriété',
    type: 'depense',
    comptePCG: '614',
    compteLibPCG: 'Charges de copropriété',
    ligne2033B: '242',
    aide: 'Appels de fonds courants du syndic (hors travaux structurels à immobiliser).',
  },
  {
    code: 'entretien_reparation',
    libelle: 'Entretien, réparations et maintenance',
    type: 'depense',
    comptePCG: '615',
    compteLibPCG: 'Entretien et réparations',
    ligne2033B: '242',
    aide: 'Dépannages, plomberie, serrurerie, peintures d’entretien (alerte seuil 500€ HT / 600€ TTC).',
  },
  {
    code: 'petit_equipement',
    libelle: 'Petit équipement, linge et fournitures (< 600 € TTC)',
    type: 'depense',
    comptePCG: '6063',
    compteLibPCG: "Fournitures d'entretien et petit équipement",
    ligne2033B: '238',
    aide: 'Consommables, produits d’accueil, vaisselle, petit matériel unitaire inférieur à 500 € HT / 600 € TTC.',
  },
  {
    code: 'energie_eau',
    libelle: 'Électricité, eau, gaz, chauffage',
    type: 'depense',
    comptePCG: '606',
    compteLibPCG: 'Achats non stockés de matières et fournitures',
    ligne2033B: '238',
    aide: 'Factures d’énergie et d’eau à la charge du bailleur.',
  },
  {
    code: 'assurance_pno',
    libelle: 'Assurances (PNO, GLI, multirisque)',
    type: 'depense',
    comptePCG: '616',
    compteLibPCG: "Primes d'assurance",
    ligne2033B: '242',
    aide: 'Assurance Propriétaire Non Occupant, Garantie Loyers Impayés.',
  },
  {
    code: 'taxe_fonciere',
    libelle: 'Taxe foncière (y compris TEOM)',
    type: 'depense',
    comptePCG: '63512',
    compteLibPCG: 'Taxe foncière',
    ligne2033B: '244',
    aide: 'Montant total payé sur l’avis d’imposition (la TEOM remboursée par le locataire va en recette 708).',
  },
  {
    code: 'cfe',
    libelle: 'CFE (Cotisation Foncière des Entreprises)',
    type: 'depense',
    comptePCG: '63511',
    compteLibPCG: 'Cotisation Foncière des Entreprises (CFE)',
    ligne2033B: '244',
    aide: 'Taxe locale due par les loueurs en meublé (sauf exonérations légales).',
  },
  {
    code: 'gestion_honoraires',
    libelle: 'Frais de gestion, agence, conciergerie, comptabilité',
    type: 'depense',
    comptePCG: '6226',
    compteLibPCG: 'Honoraires comptables / CGA / agence',
    ligne2033B: '242',
    aide: 'Commissions Airbnb/Booking, honoraires de conciergerie, gestion locative, expert-comptable.',
  },
  {
    code: 'telecom_internet',
    libelle: 'Internet, téléphone, frais postaux',
    type: 'depense',
    comptePCG: '626',
    compteLibPCG: 'Frais postaux et télécommunications',
    ligne2033B: '242',
    aide: 'Abonnement fibre/box du logement meublé, courriers recommandés.',
  },
  {
    code: 'frais_bancaires',
    libelle: 'Frais bancaires et tenue de compte',
    type: 'depense',
    comptePCG: '627',
    compteLibPCG: 'Services bancaires',
    ligne2033B: '242',
    aide: 'Cotisation du compte dédié à l’activité LMNP, commissions CB.',
  },
  {
    code: 'deplacements',
    libelle: 'Frais de déplacement liés au bien',
    type: 'depense',
    comptePCG: '625',
    compteLibPCG: 'Déplacements et missions',
    ligne2033B: '242',
    aide: 'Déplacements justifiés (visite, état des lieux, assemblée générale de copropriété).',
  },
  {
    code: 'publicite_annonces',
    libelle: 'Publicité et diffusion d’annonces',
    type: 'depense',
    comptePCG: '623',
    compteLibPCG: 'Publicité et annonces',
    ligne2033B: '242',
    aide: 'Frais d’annonce, photographies professionnelles, mise en ligne.',
  },
  {
    code: 'interets_emprunt_manuel',
    libelle: 'Intérêts d’emprunt (hors échéancier auto)',
    type: 'depense',
    comptePCG: '661',
    compteLibPCG: "Charges d'intérêts",
    ligne2033B: '256',
    aide: 'À utiliser uniquement si l’emprunt n’est pas déjà renseigné dans l’onglet Emprunts (évite le doublon).',
  },
  {
    code: 'frais_acquisition_charges',
    libelle: "Frais d'acquisition passés en charges (notaire/agence)",
    type: 'depense',
    comptePCG: '622',
    compteLibPCG: 'Rémunérations d’intermédiaires et honoraires',
    ligne2033B: '242',
    aide: 'Option fiscale exercée sur les frais de notaire et d’agence la 1re année.',
  },
  {
    code: 'autres_charges',
    libelle: 'Autres charges externes déductibles',
    type: 'depense',
    comptePCG: '613',
    compteLibPCG: 'Locations et charges locatives',
    ligne2033B: '242',
    aide: 'Parking loué pour le logement, prestations diverses justifiées.',
  },
];

export function getCategorieByCode(code: string): CategorieComptable {
  return (
    CATEGORIES_LMNP.find((c) => c.code === code) ||
    CATEGORIES_LMNP.find((c) => c.code === 'autres_charges')!
  );
}

export interface ModeleComposant {
  type: ComposantAmortissement['type'];
  libelle: string;
  compteImmobilisation: string;
  compteAmortissement: string;
  quotePartPct: number;
  dureeAns: number;
  amortissable: boolean;
}

/**
 * Grilles indicatives de ventilation par composants couramment admises en LMNP.
 * L'utilisateur peut ajuster librement les pourcentages et durées.
 */
export const MODELES_VENTILATION: Record<TypeBien, ModeleComposant[]> = {
  appartement: [
    { type: 'terrain', libelle: 'Terrain (non amortissable)', compteImmobilisation: '211', compteAmortissement: '', quotePartPct: 15, dureeAns: 0, amortissable: false },
    { type: 'gros_oeuvre', libelle: 'Gros œuvre & structure', compteImmobilisation: '2131', compteAmortissement: '28131', quotePartPct: 45, dureeAns: 50, amortissable: true },
    { type: 'facade_etancheite', libelle: 'Façade, toiture & étanchéité', compteImmobilisation: '2132', compteAmortissement: '28132', quotePartPct: 15, dureeAns: 25, amortissable: true },
    { type: 'installations_techniques', libelle: 'Installations techniques (élec., plomberie, chauffage)', compteImmobilisation: '2133', compteAmortissement: '28133', quotePartPct: 15, dureeAns: 20, amortissable: true },
    { type: 'agencements_interieurs', libelle: 'Agencements intérieurs', compteImmobilisation: '2135', compteAmortissement: '28135', quotePartPct: 10, dureeAns: 15, amortissable: true },
  ],
  studio: [
    { type: 'terrain', libelle: 'Terrain (non amortissable)', compteImmobilisation: '211', compteAmortissement: '', quotePartPct: 15, dureeAns: 0, amortissable: false },
    { type: 'gros_oeuvre', libelle: 'Gros œuvre & structure', compteImmobilisation: '2131', compteAmortissement: '28131', quotePartPct: 42, dureeAns: 50, amortissable: true },
    { type: 'facade_etancheite', libelle: 'Façade, toiture & étanchéité', compteImmobilisation: '2132', compteAmortissement: '28132', quotePartPct: 13, dureeAns: 25, amortissable: true },
    { type: 'installations_techniques', libelle: 'Installations techniques (élec., plomberie, chauffage)', compteImmobilisation: '2133', compteAmortissement: '28133', quotePartPct: 17, dureeAns: 20, amortissable: true },
    { type: 'agencements_interieurs', libelle: 'Agencements intérieurs', compteImmobilisation: '2135', compteAmortissement: '28135', quotePartPct: 13, dureeAns: 15, amortissable: true },
  ],
  maison: [
    { type: 'terrain', libelle: 'Terrain (non amortissable)', compteImmobilisation: '211', compteAmortissement: '', quotePartPct: 20, dureeAns: 0, amortissable: false },
    { type: 'gros_oeuvre', libelle: 'Gros œuvre & structure', compteImmobilisation: '2131', compteAmortissement: '28131', quotePartPct: 40, dureeAns: 50, amortissable: true },
    { type: 'facade_etancheite', libelle: 'Façade, toiture & étanchéité', compteImmobilisation: '2132', compteAmortissement: '28132', quotePartPct: 15, dureeAns: 25, amortissable: true },
    { type: 'installations_techniques', libelle: 'Installations techniques (élec., plomberie, chauffage)', compteImmobilisation: '2133', compteAmortissement: '28133', quotePartPct: 15, dureeAns: 20, amortissable: true },
    { type: 'agencements_interieurs', libelle: 'Agencements intérieurs', compteImmobilisation: '2135', compteAmortissement: '28135', quotePartPct: 10, dureeAns: 15, amortissable: true },
  ],
  meuble_tourisme: [
    { type: 'terrain', libelle: 'Terrain (non amortissable)', compteImmobilisation: '211', compteAmortissement: '', quotePartPct: 15, dureeAns: 0, amortissable: false },
    { type: 'gros_oeuvre', libelle: 'Gros œuvre & structure', compteImmobilisation: '2131', compteAmortissement: '28131', quotePartPct: 40, dureeAns: 50, amortissable: true },
    { type: 'facade_etancheite', libelle: 'Façade, toiture & étanchéité', compteImmobilisation: '2132', compteAmortissement: '28132', quotePartPct: 15, dureeAns: 25, amortissable: true },
    { type: 'installations_techniques', libelle: 'Installations techniques (élec., plomberie, chauffage)', compteImmobilisation: '2133', compteAmortissement: '28133', quotePartPct: 15, dureeAns: 20, amortissable: true },
    { type: 'agencements_interieurs', libelle: 'Agencements intérieurs', compteImmobilisation: '2135', compteAmortissement: '28135', quotePartPct: 15, dureeAns: 12, amortissable: true },
  ],
};

/** Construit les composants avec valeurs en centimes exactes à partir du modèle choisi. */
export function buildDefaultComposants(
  typeBien: TypeBien,
  baseTotaleCents: number
): ComposantAmortissement[] {
  const model = MODELES_VENTILATION[typeBien];
  const values = splitCentsByPercentages(
    baseTotaleCents,
    model.map((m) => m.quotePartPct)
  );
  return model.map((m, idx) => ({
    id: generateId('cmp'),
    type: m.type,
    libelle: m.libelle,
    compteImmobilisation: m.compteImmobilisation,
    compteAmortissement: m.compteAmortissement,
    quotePartPct: m.quotePartPct,
    valeurCents: values[idx],
    dureeAns: m.dureeAns,
    amortissable: m.amortissable,
    amortissementsCumulesAnterieursCents: 0,
  }));
}
