/**
 * Modèles de données stricts de LMNP Studio.
 * Tous les montants monétaires sont stockés en CENTIMES D'EURO (entiers)
 * afin d'éliminer toute erreur d'arrondi en virgule flottante.
 */

export type RegimeFiscal = 'reel_simplifie';
export type TypeExploitation = 'individuel' | 'indivision';
export type TypeBien = 'appartement' | 'maison' | 'studio' | 'meuble_tourisme';

export interface Exploitant {
  id: string;
  nom: string;
  prenom: string;
  quotePartPct: number; // 0 à 100
}

export interface RepriseAnterieure {
  exerciceOrigine: number; // ex: 2025 (année N-1)
  ardReportesCents: number; // Amortissements réputés différés (illimité)
  deficitsParAnnee: DeficitReporte[]; // Déficits reportables 10 ans
  banqueOuvertureCents: number; // Solde 512 au 01/01
  compteExploitantOuvertureCents: number; // Solde 108 au 01/01
  actifActifNetImmobiliseCents?: number; // Optionnel si reprise partielle
}

export interface DeficitReporte {
  anneeOrigine: number;
  montantInitialCents: number;
  montantRestantCents: number;
}

export interface EntiteFiscale {
  raisonSociale: string;
  nomExploitant: string;
  prenomExploitant: string;
  adresse: string;
  codePostal: string;
  ville: string;
  siret: string; // 14 chiffres
  siren: string; // 9 premiers chiffres du SIRET
  dateDebutActivite: string; // YYYY-MM-DD
  regime: RegimeFiscal;
  typeExploitation: TypeExploitation;
  exploitants: Exploitant[];
  serviceImpotsEntreprises: string; // SIE (ex: SIE Paris 11e)
  exerciceMillesime: number; // ex: 2026
  repriseAnterieure: RepriseAnterieure | null;
  assujettiTVA: boolean;
  adherentCGA: boolean; // Informatif (suppression majoration depuis loi de finances 2023)
}

export type TypeComposant =
  | 'terrain'
  | 'gros_oeuvre'
  | 'facade_etancheite'
  | 'installations_techniques'
  | 'agencements_interieurs'
  | 'mobilier';

export interface ComposantAmortissement {
  id: string;
  type: TypeComposant;
  libelle: string;
  compteImmobilisation: string; // ex: 211, 2131, 2135, 2184
  compteAmortissement: string; // ex: '', 28131, 28135, 28184
  quotePartPct: number; // % de la valeur totale du bien
  valeurCents: number; // quote-part en centimes
  dureeAns: number; // 0 pour le terrain (non amortissable)
  amortissable: boolean;
  amortissementsCumulesAnterieursCents: number; // Si reprise N-1
}

export interface Logement {
  id: string;
  nom: string;
  adresse: string;
  codePostal: string;
  ville: string;
  typeBien: TypeBien;
  dateAcquisition: string; // YYYY-MM-DD
  dateMiseEnLocation: string; // YYYY-MM-DD (point de départ amortissement)
  prixAcquisitionCents: number;
  fraisAcquisitionCents: number; // Frais de notaire / agence (charges ou immobilisés)
  fraisEnCharges: boolean; // Option fiscale : déduire frais en charges l'année N
  composants: ComposantAmortissement[];
}

export type CategorieImmobilisation =
  | 'mobilier'
  | 'electromenager'
  | 'travaux_agencement'
  | 'materiel_informatique'
  | 'autre';

export interface Immobilisation {
  id: string;
  logementId: string;
  libelle: string;
  categorie: CategorieImmobilisation;
  dateMiseEnService: string; // YYYY-MM-DD
  montantCents: number; // HT si TVA, TTC sinon (en LMNP franchise en base = TTC)
  dureeAns: number; // ex: 5, 7, 10 ans
  compteImmobilisation: string; // ex: 2184, 2183, 2135
  compteAmortissement: string; // ex: 28184, 28183, 28135
  fournisseur: string;
  pieceRef: string;
  attachmentPath?: string; // Chemin relatif ex: justificatifs/2026/2026-03-02_IKEA_749.00.pdf
  attachmentName?: string; // Nom lisible de la pièce justificative
  amortissementsCumulesAnterieursCents: number;
}

export interface Emprunt {
  id: string;
  logementId: string;
  libelle: string;
  banque: string;
  numeroContrat: string;
  capitalEmprunteCents: number;
  tauxAnnuelPct: number; // ex: 3.45
  dureeMois: number; // ex: 240
  datePremiereEcheance: string; // YYYY-MM-DD
  assuranceMensuelleCents: number; // Assurance emprunteur fixe mensuelle
  fraisDossierCents: number;
  capitalRestantDebutAnneeOverrideCents?: number; // Si reprise manuelle
}

export interface EcheanceEmprunt {
  numero: number;
  date: string; // YYYY-MM-DD
  annee: number;
  capitalDebutCents: number;
  mensualiteHorsAssuranceCents: number;
  interetsCents: number;
  capitalRembourseCents: number;
  assuranceCents: number;
  totalEcheanceCents: number;
  capitalFinCents: number;
}

export type TypeMouvement = 'recette' | 'depense';

export interface CategorieComptable {
  code: string;
  libelle: string;
  type: TypeMouvement;
  comptePCG: string;
  compteLibPCG: string;
  ligne2033B: string; // Code ligne compte de résultat
  aide: string;
}

export interface Mouvement {
  id: string;
  exercice: number; // ex: 2026
  logementId: string | null; // null = commun à l'activité
  date: string; // YYYY-MM-DD
  type: TypeMouvement;
  categorieCode: string; // Lien vers CATEGORIES_LMNP
  libelle: string;
  tiers: string;
  montantCents: number; // Toujours positif en centimes
  pieceRef: string;
  attachmentPath?: string; // Chemin relatif ex: justificatifs/2026/2026-03-02_IKEA_749.00.pdf
  attachmentName?: string; // Nom lisible de la pièce justificative
  modePaiement: 'virement' | 'prelevement' | 'cb' | 'cheque' | 'especes';
  source: 'manuel' | 'import_csv' | 'import_ofx' | 'ocr_facture' | 'emprunt';
  hashDoublon?: string; // Empreinte date+montant+libelle pour anti-doublon
  estPayeParExploitant?: boolean; // Si true, contrepartie 108 au lieu de 512
  ignorerAlerteSeuil?: boolean; // Si l'utilisateur confirme que <500€ HT ou consommable
}

export interface UsagePersonnel {
  id: string;
  exercice: number;
  logementId: string;
  description: string;
  nbJoursPerso: number;
  nbJoursTotalAnnee: number; // 365 ou 366
  loyerEquivalentJournalierCents: number; // Avantage en nature à réintégrer (ou quote-part)
  quotePartChargesPersoPct: number; // % de charges mixtes non déductibles
  chargesMixtesConcerneesCents: number;
}

export interface RegleCategorisation {
  id: string;
  motCle: string;
  type: TypeMouvement;
  categorieCode: string;
  logementId: string | null;
  actif: boolean;
  priorite: number;
}

export interface EcritureComptable {
  journalCode: string; // AN, BQ, AC, VE, OD
  journalLib: string;
  ecritureNum: string; // Séquentiel sans rupture (ex: 2026-00001)
  ecritureDate: string; // YYYYMMDD
  compteNum: string;
  compteLib: string;
  compAuxNum: string;
  compAuxLib: string;
  pieceRef: string;
  pieceDate: string; // YYYYMMDD
  ecritureLib: string;
  debitCents: number;
  creditCents: number;
  ecritureLet: string;
  dateLet: string;
  validDate: string; // YYYYMMDD
  montantDeviseCents: number;
  idevise: string; // EUR
}

export interface LigneDotationAmortissement {
  id: string;
  origine: 'composant_bien' | 'immobilisation';
  logementId: string;
  libelle: string;
  compteImmobilisation: string;
  compteAmortissement: string;
  baseAmortissableCents: number;
  dureeAns: number;
  dateDebut: string;
  joursExercice: number;
  joursBaseAnnee: number; // 365 ou 366
  cumulAnterieurCents: number;
  dotationTheoriqueCents: number;
  dotationRetenueCents: number; // Après plafond VNC
  cumulFinCents: number;
  vncFinCents: number;
}

export interface ControleCoherence {
  id: string;
  code: string;
  titre: string;
  message: string;
  severite: 'bloquant' | 'avertissement' | 'ok';
  detail?: string;
}

export interface LigneCerfa {
  caseCode: string; // Code officiel Cerfa / EFI
  libelle: string;
  montantCents: number;
  montantEuro: number; // Arrondi fiscal DGFiP à l'euro le plus proche
  aide?: string;
  estTotal?: boolean;
  estSousTotal?: boolean;
  sens?: 'neutre' | 'positif' | 'negatif';
}

export interface SectionCerfa {
  titre: string;
  lignes: LigneCerfa[];
}

export interface FormulaireLiasse {
  id: '2031-SD' | '2033-A' | '2033-B' | '2033-C' | '2042-C-PRO';
  code: string;
  titre: string;
  sousTitre: string;
  millesime: string;
  sections: SectionCerfa[];
}

export interface ResultatFiscal {
  exercice: number;
  recettesTotalCents: number;
  reintegrationUsagePersoCents: number;
  recettesRetenuesCents: number;
  chargesExploitationCents: number;
  interetsEmpruntsCents: number;
  assurancesEmpruntsCents: number;
  fraisDossierEmpruntsCents: number;
  quotePartChargesPersoNonDedCents: number;
  chargesDeductiblesTotalCents: number;
  resultatAvantAmortissementCents: number; // Recettes - Charges
  dotationAmortissementTheoriqueCents: number; // Dotation de l'exercice
  ardEntrantCents: number; // Stock d'ARD en début d'exercice
  amortissementsDisponiblesCents: number; // ARD entrant + dotation N
  amortissementsDeduitsArt39CCents: number; // Strictement plafonné si bénéfice avant amort > 0
  nouvelArdGenereCents: number; // Excédent de dotation basculé en ARD
  ardSortantCents: number; // Stock total ARD fin d'exercice (report illimité)
  deficitsEntrantsCents: number; // Total déficits antérieurs (<10 ans)
  deficitsImputesCents: number; // Imputés sur résultat après amortissements
  deficitsSortantsParAnnee: DeficitReporte[];
  deficitsSortantsCents: number;
  resultatFiscalNetCents: number; // Résultat net imposable ou déficit de l'exercice
  deficitGenereExerciceCents: number; // Si résultat avant amort < 0
  detailDotations: LigneDotationAmortissement[];
}

export interface BilanComptable {
  exercice: number;
  // Actif brut / amort / net (en centimes)
  actifTerrainsBrutCents: number;
  actifConstructionsBrutCents: number;
  actifMobilierAutresBrutCents: number;
  actifImmobiliseBrutCents: number;
  actifAmortissementsCumulesCents: number;
  actifImmobiliseNetCents: number;
  actifBanqueCents: number;
  actifCreancesCents: number;
  actifTotalBrutCents: number;
  actifTotalAmortCents: number;
  actifTotalNetCents: number;
  // Passif (en centimes)
  passifCompteExploitantCents: number; // 108 (capital & apports/retraits nets)
  passifReportANouveauCents: number; // 110 / 119
  passifResultatNetComptableCents: number; // 120 / 129 (avant plafond fiscal 39C ou avec dotation comptable)
  passifCapitauxPropresCents: number;
  passifEmpruntsCents: number; // 164
  passifDettesExploitationCents: number; // 401
  passifTotalCents: number;
  ecartEquilibreCents: number; // Actif net - Passif (doit être 0)
}

export interface ExerciceCloture {
  exercice: number;
  dateCloture: string;
  declareImpotsGouv: boolean;
  dateDeclaration?: string;
  recettesCents: number;
  chargesCents: number;
  amortissementsDeduitsCents: number;
  resultatFiscalNetCents: number;
  ardFinCents: number;
  deficitsFinCents: number;
  nbEcrituresFec: number;
}

export interface SauvegardeHistorique {
  id: string;
  dateIso: string;
  label: string;
  tailleOctets: number;
  exerciceActif: number;
}

export interface EtatApplication {
  versionSchema: number;
  onboardingTermine: boolean;
  derniereModificationIso: string;
  exerciceSelectionne: number;
  exercicesOuverts: number[];
  exercicesClotures: ExerciceCloture[];
  entite: EntiteFiscale | null;
  logements: Logement[];
  emprunts: Emprunt[];
  immobilisations: Immobilisation[];
  mouvements: Mouvement[];
  usagesPersonnels: UsagePersonnel[];
  regles: RegleCategorisation[];
  casesEfiCochees: Record<string, boolean>; // Clé: `${exercice}:${formId}:${caseCode}`
  checklistDeclaration: Record<string, boolean>;
  statutDeclareParExercice: Record<number, boolean>;
}

export type RouteId =
  | 'accueil'
  | 'activite'
  | 'logements'
  | 'emprunts'
  | 'immobilisations'
  | 'import'
  | 'mouvements'
  | 'usages'
  | 'liasse'
  | 'regles'
  | 'aide'
  | 'sauvegardes';
