import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Building2, UserSquare2, History } from 'lucide-react';
import type { EntiteFiscale, Logement, TypeBien } from '../types/lmnp';
import { generateId, parseEurosToCents, formatEurosFromCents } from '../engine/money';
import { buildDefaultComposants } from '../engine/pcg';
import { sanitizeDigits, validateSiret } from '../engine/validation';
import {
  Field,
  InlineNotice,
  buttonPrimaryClass,
  buttonSecondaryClass,
  inputClass,
} from './ui/SectionPrimitives';

interface OnboardingWizardProps {
  defaultYear: number;
  onComplete: (payload: {
    entite: EntiteFiscale;
    logement: Logement | null;
    exerciceSelectionne: number;
  }) => void;
  onSkipToEmpty: () => void;
}

export function OnboardingWizard({
  defaultYear,
  onComplete,
  onSkipToEmpty,
}: OnboardingWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Étape 1 : Identité & SIRET
  const [prenom, setPrenom] = useState('');
  const [nom, setNom] = useState('');
  const [raisonSociale, setRaisonSociale] = useState('');
  const [siret, setSiret] = useState('');
  const [adresse, setAdresse] = useState('');
  const [codePostal, setCodePostal] = useState('');
  const [ville, setVille] = useState('');
  const [sie, setSie] = useState('');
  const [dateDebutActivite, setDateDebutActivite] = useState(`${defaultYear}-01-01`);
  const [exercice, setExercice] = useState(String(defaultYear));
  const [step1Error, setStep1Error] = useState('');

  // Étape 2 : Premier bien (optionnel si l'utilisateur préfère l'ajouter plus tard)
  const [ajouterBien, setAjouterBien] = useState(true);
  const [bienNom, setBienNom] = useState('');
  const [bienType, setBienType] = useState<TypeBien>('appartement');
  const [bienAdresse, setBienAdresse] = useState('');
  const [bienCodePostal, setBienCodePostal] = useState('');
  const [bienVille, setBienVille] = useState('');
  const [bienPrix, setBienPrix] = useState('');
  const [bienFrais, setBienFrais] = useState('');
  const [bienFraisEnCharges, setBienFraisEnCharges] = useState(true);
  const [bienDateAcq, setBienDateAcq] = useState(`${defaultYear}-01-01`);
  const [bienDateLoc, setBienDateLoc] = useState(`${defaultYear}-01-01`);
  const [terrainPct, setTerrainPct] = useState('15');
  const [step2Error, setStep2Error] = useState('');

  // Étape 3 : Reprise d'antériorité optionnelle
  const [hasReprise, setHasReprise] = useState(false);
  const [ardReportes, setArdReportes] = useState('');
  const [deficitAnnee, setDeficitAnnee] = useState(String(defaultYear - 1));
  const [deficitMontant, setDeficitMontant] = useState('');
  const [banqueOuverture, setBanqueOuverture] = useState('');

  const siretResult = validateSiret(siret);
  const parsedPrixCents = parseEurosToCents(bienPrix);
  const parsedFraisCents = parseEurosToCents(bienFrais);
  const baseImmobilisableCents = parsedPrixCents + (bienFraisEnCharges ? 0 : parsedFraisCents);

  const handleNextStep1 = () => {
    if (!nom.trim() || !prenom.trim()) {
      setStep1Error('Veuillez renseigner votre nom et votre prénom.');
      return;
    }
    if (!siretResult.valid) {
      setStep1Error(siretResult.reason || 'Veuillez saisir un SIRET valide (14 chiffres).');
      return;
    }
    if (!dateDebutActivite) {
      setStep1Error('Veuillez indiquer la date de début d’activité.');
      return;
    }
    setStep1Error('');
    setStep(2);
  };

  const handleNextStep2 = () => {
    if (ajouterBien) {
      if (!bienNom.trim()) {
        setStep2Error('Veuillez donner un nom à votre logement (ex : Appartement Lyon 6e).');
        return;
      }
      if (parsedPrixCents <= 0) {
        setStep2Error('Veuillez saisir le prix d’acquisition du bien en euros.');
        return;
      }
      const pct = Number(terrainPct);
      if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) {
        setStep2Error('La quote-part du terrain doit être strictement comprise entre 1 % et 99 %.');
        return;
      }
    }
    setStep2Error('');
    setStep(3);
  };

  const handleFinish = () => {
    const exYear = Number(exercice) || defaultYear;
    const ardCents = hasReprise ? Math.max(0, parseEurosToCents(ardReportes)) : 0;
    const defCents = hasReprise ? Math.max(0, parseEurosToCents(deficitMontant)) : 0;
    const defYear = Number(deficitAnnee) || exYear - 1;
    const banqueCents = hasReprise ? parseEurosToCents(banqueOuverture) : 0;

    const entite: EntiteFiscale = {
      raisonSociale: raisonSociale.trim() || `${prenom.trim()} ${nom.trim()}`,
      nomExploitant: nom.trim(),
      prenomExploitant: prenom.trim(),
      adresse: adresse.trim(),
      codePostal: codePostal.trim(),
      ville: ville.trim(),
      siret: siretResult.clean,
      siren: siretResult.siren,
      dateDebutActivite,
      regime: 'reel_simplifie',
      typeExploitation: 'individuel',
      exploitants: [
        {
          id: generateId('exp'),
          nom: nom.trim(),
          prenom: prenom.trim(),
          quotePartPct: 100,
        },
      ],
      serviceImpotsEntreprises: sie.trim(),
      exerciceMillesime: exYear,
      assujettiTVA: false,
      adherentCGA: false,
      repriseAnterieure: hasReprise
        ? {
            exerciceOrigine: exYear - 1,
            ardReportesCents: ardCents,
            deficitsParAnnee:
              defCents > 0
                ? [
                    {
                      anneeOrigine: defYear,
                      montantInitialCents: defCents,
                      montantRestantCents: defCents,
                    },
                  ]
                : [],
            banqueOuvertureCents: banqueCents,
            compteExploitantOuvertureCents: 0,
          }
        : null,
    };

    let logement: Logement | null = null;
    if (ajouterBien && parsedPrixCents > 0) {
      const defaultComps = buildDefaultComposants(bienType, baseImmobilisableCents);
      const customTerrainPct = Math.max(1, Math.min(95, Number(terrainPct) || 15));
      const oldTerrainPct = defaultComps[0].quotePartPct;
      const diff = customTerrainPct - oldTerrainPct;
      const adjusted = defaultComps.map((c, idx) => {
        if (idx === 0) return { ...c, quotePartPct: customTerrainPct };
        if (idx === 1) return { ...c, quotePartPct: Math.max(1, c.quotePartPct - diff) };
        return c;
      });
      // Recalculer exactement les centimes pour garantir la somme = baseImmobilisableCents
      const sumPct = adjusted.reduce((a, b) => a + b.quotePartPct, 0);
      let running = 0;
      const finalComps = adjusted.map((c, idx) => {
        if (idx === adjusted.length - 1) {
          return { ...c, valeurCents: Math.max(0, baseImmobilisableCents - running) };
        }
        const v = Math.round((baseImmobilisableCents * c.quotePartPct) / sumPct);
        running += v;
        return { ...c, valeurCents: v };
      });

      logement = {
        id: generateId('log'),
        nom: bienNom.trim(),
        adresse: bienAdresse.trim(),
        codePostal: bienCodePostal.trim(),
        ville: bienVille.trim(),
        typeBien: bienType,
        dateAcquisition: bienDateAcq,
        dateMiseEnLocation: bienDateLoc || bienDateAcq,
        prixAcquisitionCents: parsedPrixCents,
        fraisAcquisitionCents: parsedFraisCents,
        fraisEnCharges: bienFraisEnCharges,
        composants: finalComps,
      };
    }

    onComplete({ entite, logement, exerciceSelectionne: exYear });
  };

  const stepsMeta = [
    { num: 1, title: 'Identité & SIRET', icon: UserSquare2 },
    { num: 2, title: 'Premier bien', icon: Building2 },
    { num: 3, title: 'Reprise N-1', icon: History },
  ];

  return (
    <div className="min-h-screen bg-[#f8fafc] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        {/* En-tête sobre */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[#1f2937] font-mono text-sm font-bold text-white">
              LS
            </span>
            <div>
              <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900">
                Bienvenue sur LMNP Studio
              </h1>
              <p className="text-xs text-slate-500">
                Base locale vierge · Aucune donnée fictive · 100 % hors ligne
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSkipToEmpty}
            className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline"
          >
            Configurer plus tard
          </button>
        </div>

        {/* Frise d'étapes */}
        <ol className="mb-6 grid grid-cols-3 gap-3" aria-label="Étapes de configuration initiale">
          {stepsMeta.map((s) => {
            const Icon = s.icon;
            const active = step === s.num;
            const done = step > s.num;
            return (
              <li
                key={s.num}
                className={`flex items-center gap-2.5 rounded-md border px-3.5 py-2.5 text-sm transition-colors ${
                  active
                    ? 'border-blue-700 bg-white font-semibold text-slate-900'
                    : done
                    ? 'border-emerald-200 bg-emerald-50/60 font-medium text-emerald-900'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs ${
                    active
                      ? 'bg-blue-700 text-white'
                      : done
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : s.num}
                </span>
                <Icon className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
                <span className="truncate">{s.title}</span>
              </li>
            );
          })}
        </ol>

        {/* Contenu de l'étape */}
        <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  1. Identité fiscale de l’exploitant
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Ces informations servent à nommer le FEC réglementaire et à pré-remplir votre guide de saisie EFI.
                </p>
              </div>

              {step1Error && <InlineNotice tone="error">{step1Error}</InlineNotice>}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Prénom" htmlFor="ob-prenom" required>
                  <input
                    id="ob-prenom"
                    type="text"
                    value={prenom}
                    onChange={(e) => setPrenom(e.target.value)}
                    placeholder="Ex : Camille"
                    className={inputClass}
                  />
                </Field>
                <Field label="Nom" htmlFor="ob-nom" required>
                  <input
                    id="ob-nom"
                    type="text"
                    value={nom}
                    onChange={(e) => setNom(e.target.value)}
                    placeholder="Ex : Martin"
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  label="SIRET de l’activité LMNP (14 chiffres)"
                  htmlFor="ob-siret"
                  required
                  hint={
                    siret.length > 0 && siretResult.valid
                      ? `Valide · SIREN extrait : ${siretResult.siren}`
                      : 'Vérifié par l’algorithme officiel de Luhn.'
                  }
                  error={siret.length > 0 && !siretResult.valid ? siretResult.reason : undefined}
                >
                  <input
                    id="ob-siret"
                    type="text"
                    inputMode="numeric"
                    maxLength={17}
                    value={siret}
                    onChange={(e) => setSiret(sanitizeDigits(e.target.value).slice(0, 14))}
                    placeholder="Ex : 12345678900018"
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </Field>
                <Field label="Nom commercial / libellé (optionnel)" htmlFor="ob-raison">
                  <input
                    id="ob-raison"
                    type="text"
                    value={raisonSociale}
                    onChange={(e) => setRaisonSociale(e.target.value)}
                    placeholder="Par défaut : Prénom Nom"
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label="Exercice à déclarer" htmlFor="ob-ex" required>
                  <input
                    id="ob-ex"
                    type="number"
                    min={2018}
                    max={2035}
                    value={exercice}
                    onChange={(e) => setExercice(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </Field>
                <Field label="Date de début d’activité" htmlFor="ob-debut" required>
                  <input
                    id="ob-debut"
                    type="date"
                    value={dateDebutActivite}
                    onChange={(e) => setDateDebutActivite(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field label="SIE de rattachement" htmlFor="ob-sie">
                  <input
                    id="ob-sie"
                    type="text"
                    value={sie}
                    onChange={(e) => setSie(e.target.value)}
                    placeholder="Ex : SIE Lyon Centre"
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <Field label="Adresse du domicile / siège" htmlFor="ob-adr">
                    <input
                      id="ob-adr"
                      type="text"
                      value={adresse}
                      onChange={(e) => setAdresse(e.target.value)}
                      placeholder="Numéro et rue"
                      className={inputClass}
                    />
                  </Field>
                </div>
                <Field label="Code postal" htmlFor="ob-cp">
                  <input
                    id="ob-cp"
                    type="text"
                    value={codePostal}
                    onChange={(e) => setCodePostal(e.target.value)}
                    placeholder="Ex : 69006"
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Ville" htmlFor="ob-ville">
                    <input
                      id="ob-ville"
                      type="text"
                      value={ville}
                      onChange={(e) => setVille(e.target.value)}
                      placeholder="Ex : Lyon"
                      className={inputClass}
                    />
                  </Field>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    2. Ajouter votre premier bien meublé
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Une ventilation standard par composants sera proposée (modifiable à tout moment dans Logements).
                  </p>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={ajouterBien}
                    onChange={(e) => setAjouterBien(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />
                  Créer maintenant
                </label>
              </div>

              {step2Error && <InlineNotice tone="error">{step2Error}</InlineNotice>}

              {ajouterBien ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Nom du logement" htmlFor="ob-bien-nom" required>
                      <input
                        id="ob-bien-nom"
                        type="text"
                        value={bienNom}
                        onChange={(e) => setBienNom(e.target.value)}
                        placeholder="Ex : T2 Rue Garibaldi"
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Type de bien" htmlFor="ob-bien-type">
                      <select
                        id="ob-bien-type"
                        value={bienType}
                        onChange={(e) => setBienType(e.target.value as TypeBien)}
                        className={inputClass}
                      >
                        <option value="appartement">Appartement</option>
                        <option value="studio">Studio</option>
                        <option value="maison">Maison</option>
                        <option value="meuble_tourisme">Meublé de tourisme</option>
                      </select>
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Field label="Prix d’acquisition (€)" htmlFor="ob-bien-prix" required>
                      <input
                        id="ob-bien-prix"
                        type="text"
                        inputMode="decimal"
                        value={bienPrix}
                        onChange={(e) => setBienPrix(e.target.value)}
                        placeholder="Ex : 200000"
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </Field>
                    <Field label="Frais d’acquisition (€)" htmlFor="ob-bien-frais" hint="Notaire, agence">
                      <input
                        id="ob-bien-frais"
                        type="text"
                        inputMode="decimal"
                        value={bienFrais}
                        onChange={(e) => setBienFrais(e.target.value)}
                        placeholder="Ex : 15000"
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </Field>
                    <Field label="Quote-part terrain (%)" htmlFor="ob-bien-terrain" hint="Non amortissable (> 0 %)">
                      <input
                        id="ob-bien-terrain"
                        type="number"
                        min={1}
                        max={95}
                        value={terrainPct}
                        onChange={(e) => setTerrainPct(e.target.value)}
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </Field>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={bienFraisEnCharges}
                      onChange={(e) => setBienFraisEnCharges(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                    />
                    Option fiscale : passer les frais de notaire/agence en charges déductibles la 1re année (sinon incorporés au bien).
                  </label>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Date d’acquisition" htmlFor="ob-bien-dacq">
                      <input
                        id="ob-bien-dacq"
                        type="date"
                        value={bienDateAcq}
                        onChange={(e) => setBienDateAcq(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field
                      label="Date de mise en location"
                      htmlFor="ob-bien-dloc"
                      hint="Point de départ du prorata temporis"
                    >
                      <input
                        id="ob-bien-dloc"
                        type="date"
                        value={bienDateLoc}
                        onChange={(e) => setBienDateLoc(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Field label="Adresse du bien" htmlFor="ob-bien-adr">
                      <input
                        id="ob-bien-adr"
                        type="text"
                        value={bienAdresse}
                        onChange={(e) => setBienAdresse(e.target.value)}
                        placeholder="Numéro et rue"
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Code postal" htmlFor="ob-bien-cp">
                      <input
                        id="ob-bien-cp"
                        type="text"
                        value={bienCodePostal}
                        onChange={(e) => setBienCodePostal(e.target.value)}
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </Field>
                    <Field label="Ville" htmlFor="ob-bien-ville">
                      <input
                        id="ob-bien-ville"
                        type="text"
                        value={bienVille}
                        onChange={(e) => setBienVille(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                  </div>

                  {baseImmobilisableCents > 0 && (
                    <InlineNotice tone="info" title="Base retenue pour la ventilation par composants">
                      Valeur totale :{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {formatEurosFromCents(baseImmobilisableCents)}
                      </span>{' '}
                      dont{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {terrainPct || 0} %
                      </span>{' '}
                      en terrain non amortissable.
                    </InlineNotice>
                  )}
                </div>
              ) : (
                <InlineNotice tone="info">
                  Vous pourrez ajouter vos logements à tout moment depuis le menu Dossier → Logements.
                </InlineNotice>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  3. Reprise d’antériorité (optionnel)
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Si vous démarrez votre activité cette année, laissez décoché. Si vous venez d’un autre logiciel ou d’un cabinet comptable, reportez vos soldes N-1.
                </p>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={hasReprise}
                  onChange={(e) => setHasReprise(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                Je reprends une comptabilité LMNP existante (soldes N-1)
              </label>

              {hasReprise ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field
                    label="Stock d’ARD reportés (€)"
                    htmlFor="ob-ard"
                    hint="Amortissements réputés différés (illimité)"
                  >
                    <input
                      id="ob-ard"
                      type="text"
                      inputMode="decimal"
                      value={ardReportes}
                      onChange={(e) => setArdReportes(e.target.value)}
                      placeholder="Ex : 4200,00"
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </Field>
                  <Field
                    label="Solde bancaire au 01/01 (€)"
                    htmlFor="ob-banque"
                    hint="Compte 512 à l’ouverture"
                  >
                    <input
                      id="ob-banque"
                      type="text"
                      inputMode="decimal"
                      value={banqueOuverture}
                      onChange={(e) => setBanqueOuverture(e.target.value)}
                      placeholder="Ex : 1250,00"
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </Field>
                  <Field label="Année du déficit antérieur principal" htmlFor="ob-def-annee">
                    <input
                      id="ob-def-annee"
                      type="number"
                      value={deficitAnnee}
                      onChange={(e) => setDeficitAnnee(e.target.value)}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </Field>
                  <Field
                    label="Montant du déficit reportable (€)"
                    htmlFor="ob-def-mt"
                    hint="Reportable 10 ans sur bénéfices LMNP"
                  >
                    <input
                      id="ob-def-mt"
                      type="text"
                      inputMode="decimal"
                      value={deficitMontant}
                      onChange={(e) => setDeficitMontant(e.target.value)}
                      placeholder="Ex : 850,00"
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </Field>
                </div>
              ) : (
                <InlineNotice tone="success" title="Démarrage à neuf prêt">
                  Votre dossier démarrera avec des soldes d’ouverture à 0,00 €, aucune écriture fictive et vos règles de catégorisation automatiques prêtes à l’emploi.
                </InlineNotice>
              )}
            </div>
          )}

          {/* Boutons navigation */}
          <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s - 1) as 1 | 2)}
                className={buttonSecondaryClass}
              >
                <ArrowLeft className="h-4 w-4" />
                Précédent
              </button>
            ) : (
              <span />
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={step === 1 ? handleNextStep1 : handleNextStep2}
                className={buttonPrimaryClass}
              >
                Continuer
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button type="button" onClick={handleFinish} className={buttonPrimaryClass}>
                <Check className="h-4 w-4" />
                Créer mon dossier local
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
