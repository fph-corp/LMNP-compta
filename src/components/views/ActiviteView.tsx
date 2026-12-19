import React, { useState, useEffect } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import type { DeficitReporte, EntiteFiscale, Exploitant } from '../../types/lmnp';
import { generateId, parseEurosToCents, formatEurosFromCents } from '../../engine/money';
import { sanitizeDigits, validateSiret } from '../../engine/validation';
import {
  Field,
  InlineNotice,
  PageHeader,
  Panel,
  buttonPrimaryClass,
  buttonSecondaryClass,
  inputClass,
} from '../ui/SectionPrimitives';

interface ActiviteViewProps {
  entite: EntiteFiscale | null;
  exerciceSelectionne: number;
  onSaveEntite: (entite: EntiteFiscale) => void;
}

export function ActiviteView({
  entite,
  exerciceSelectionne,
  onSaveEntite,
}: ActiviteViewProps) {
  const [prenom, setPrenom] = useState(entite?.prenomExploitant || '');
  const [nom, setNom] = useState(entite?.nomExploitant || '');
  const [raisonSociale, setRaisonSociale] = useState(entite?.raisonSociale || '');
  const [siret, setSiret] = useState(entite?.siret || '');
  const [adresse, setAdresse] = useState(entite?.adresse || '');
  const [codePostal, setCodePostal] = useState(entite?.codePostal || '');
  const [ville, setVille] = useState(entite?.ville || '');
  const [sie, setSie] = useState(entite?.serviceImpotsEntreprises || '');
  const [dateDebut, setDateDebut] = useState(
    entite?.dateDebutActivite || `${exerciceSelectionne}-01-01`
  );
  const [typeExploitation, setTypeExploitation] = useState<'individuel' | 'indivision'>(
    entite?.typeExploitation || 'individuel'
  );
  const [assujettiTVA, setAssujettiTVA] = useState(Boolean(entite?.assujettiTVA));
  const [exploitants, setExploitants] = useState<Exploitant[]>(
    entite?.exploitants?.length ? entite.exploitants : []
  );

  // Reprise N-1
  const [ardInput, setArdInput] = useState(
    entite?.repriseAnterieure?.ardReportesCents
      ? (entite.repriseAnterieure.ardReportesCents / 100).toFixed(2).replace('.', ',')
      : ''
  );
  const [banqueInput, setBanqueInput] = useState(
    entite?.repriseAnterieure?.banqueOuvertureCents
      ? (entite.repriseAnterieure.banqueOuvertureCents / 100).toFixed(2).replace('.', ',')
      : ''
  );
  const [deficits, setDeficits] = useState<DeficitReporte[]>(
    entite?.repriseAnterieure?.deficitsParAnnee || []
  );
  const [newDefYear, setNewDefYear] = useState(String(exerciceSelectionne - 1));
  const [newDefAmount, setNewDefAmount] = useState('');
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    if (!entite) return;
    setPrenom(entite.prenomExploitant);
    setNom(entite.nomExploitant);
    setRaisonSociale(entite.raisonSociale);
    setSiret(entite.siret);
    setAdresse(entite.adresse);
    setCodePostal(entite.codePostal);
    setVille(entite.ville);
    setSie(entite.serviceImpotsEntreprises);
    setDateDebut(entite.dateDebutActivite);
    setTypeExploitation(entite.typeExploitation);
    setAssujettiTVA(entite.assujettiTVA);
    setExploitants(entite.exploitants || []);
    setDeficits(entite.repriseAnterieure?.deficitsParAnnee || []);
    setArdInput(
      entite.repriseAnterieure?.ardReportesCents
        ? (entite.repriseAnterieure.ardReportesCents / 100).toFixed(2).replace('.', ',')
        : ''
    );
    setBanqueInput(
      entite.repriseAnterieure?.banqueOuvertureCents
        ? (entite.repriseAnterieure.banqueOuvertureCents / 100).toFixed(2).replace('.', ',')
        : ''
    );
  }, [entite]);

  const siretCheck = validateSiret(siret);

  const handleAddDeficit = () => {
    const cents = parseEurosToCents(newDefAmount);
    const yr = Number(newDefYear);
    if (cents <= 0 || !yr) return;
    setDeficits((prev) => [
      ...prev.filter((d) => d.anneeOrigine !== yr),
      { anneeOrigine: yr, montantInitialCents: cents, montantRestantCents: cents },
    ].sort((a, b) => a.anneeOrigine - b.anneeOrigine));
    setNewDefAmount('');
  };

  const handleAddExploitant = () => {
    setExploitants((prev) => [
      ...prev,
      { id: generateId('exp'), nom: '', prenom: '', quotePartPct: 0 },
    ]);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const ardCents = Math.max(0, parseEurosToCents(ardInput));
    const banqueCents = parseEurosToCents(banqueInput);
    const finalExploitants =
      typeExploitation === 'indivision' && exploitants.length > 0
        ? exploitants
        : [{ id: entite?.exploitants?.[0]?.id || generateId('exp'), nom: nom.trim(), prenom: prenom.trim(), quotePartPct: 100 }];

    const updated: EntiteFiscale = {
      raisonSociale: raisonSociale.trim() || `${prenom.trim()} ${nom.trim()}`.trim() || 'Exploitant LMNP',
      nomExploitant: nom.trim(),
      prenomExploitant: prenom.trim(),
      adresse: adresse.trim(),
      codePostal: codePostal.trim(),
      ville: ville.trim(),
      siret: siretCheck.clean,
      siren: siretCheck.siren,
      dateDebutActivite: dateDebut,
      regime: 'reel_simplifie',
      typeExploitation,
      exploitants: finalExploitants,
      serviceImpotsEntreprises: sie.trim(),
      exerciceMillesime: exerciceSelectionne,
      assujettiTVA,
      adherentCGA: false,
      repriseAnterieure:
        ardCents > 0 || deficits.length > 0 || banqueCents !== 0
          ? {
              exerciceOrigine: exerciceSelectionne - 1,
              ardReportesCents: ardCents,
              deficitsParAnnee: deficits,
              banqueOuvertureCents: banqueCents,
              compteExploitantOuvertureCents: entite?.repriseAnterieure?.compteExploitantOuvertureCents || 0,
            }
          : null,
    };
    onSaveEntite(updated);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2500);
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <PageHeader
        kicker="Dossier"
        title="Activité & Exploitants"
        description="Identification fiscale DGFiP (SIRET, régime BIC réel simplifié) et reprise des soldes antérieurs (ARD et déficits 10 ans)."
        actions={
          <button type="submit" className={buttonPrimaryClass}>
            <Check className="h-4 w-4" />
            {savedFeedback ? 'Enregistré' : 'Enregistrer le dossier'}
          </button>
        }
      />

      {savedFeedback && (
        <InlineNotice tone="success">
          Les informations fiscales ont été sauvegardées localement sur votre appareil.
        </InlineNotice>
      )}

      <Panel
        title="Identification de l’activité LMNP"
        subtitle="Utilisée pour nommer votre FEC ({SIREN}FEC{YYYYMMDD}.txt) et préparer le formulaire 2031-SD"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Prénom de l’exploitant" htmlFor="act-prenom" required>
            <input
              id="act-prenom"
              type="text"
              value={prenom}
              onChange={(e) => setPrenom(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Nom de l’exploitant" htmlFor="act-nom" required>
            <input
              id="act-nom"
              type="text"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Dénomination / Raison sociale" htmlFor="act-rs">
            <input
              id="act-rs"
              type="text"
              value={raisonSociale}
              onChange={(e) => setRaisonSociale(e.target.value)}
              placeholder="Par défaut : Prénom Nom"
              className={inputClass}
            />
          </Field>
          <Field
            label="Numéro SIRET (14 chiffres)"
            htmlFor="act-siret"
            required
            hint={
              siretCheck.valid
                ? `SIRET valide · SIREN : ${siretCheck.siren}`
                : undefined
            }
            error={siret.length > 0 && !siretCheck.valid ? siretCheck.reason : undefined}
          >
            <input
              id="act-siret"
              type="text"
              inputMode="numeric"
              maxLength={17}
              value={siret}
              onChange={(e) => setSiret(sanitizeDigits(e.target.value).slice(0, 14))}
              placeholder="14 chiffres"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Date de début d’activité" htmlFor="act-debut" required>
            <input
              id="act-debut"
              type="date"
              value={dateDebut}
              onChange={(e) => setDateDebut(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Service des Impôts des Entreprises (SIE)" htmlFor="act-sie">
            <input
              id="act-sie"
              type="text"
              value={sie}
              onChange={(e) => setSie(e.target.value)}
              placeholder="Ex : SIE Paris 11e"
              className={inputClass}
            />
          </Field>
          <div className="sm:col-span-2 lg:col-span-2">
            <Field label="Adresse du domicile fiscal / établissement principal" htmlFor="act-adr">
              <input
                id="act-adr"
                type="text"
                value={adresse}
                onChange={(e) => setAdresse(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code postal" htmlFor="act-cp">
              <input
                id="act-cp"
                type="text"
                value={codePostal}
                onChange={(e) => setCodePostal(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Ville" htmlFor="act-ville">
              <input
                id="act-ville"
                type="text"
                value={ville}
                onChange={(e) => setVille(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-6 border-t border-slate-100 pt-4 text-sm">
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-slate-600">Forme :</span>
            <select
              value={typeExploitation}
              onChange={(e) => setTypeExploitation(e.target.value as 'individuel' | 'indivision')}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              <option value="individuel">Exploitation individuelle</option>
              <option value="indivision">Indivision / co-exploitants</option>
            </select>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={assujettiTVA}
              onChange={(e) => setAssujettiTVA(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-700"
            />
            Assujetti à la TVA (bascule le seuil d’immobilisation à 500 € HT au lieu de 600 € TTC)
          </label>
          <span className="text-xs text-slate-500">
            Régime : <strong className="font-medium text-slate-800">BIC Réel Simplifié</strong>
          </span>
        </div>

        {typeExploitation === 'indivision' && (
          <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700">Répartition des co-exploitants (indivision)</p>
              <button
                type="button"
                onClick={handleAddExploitant}
                className={buttonSecondaryClass}
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter un co-exploitant
              </button>
            </div>
            {exploitants.map((exp, idx) => (
              <div key={exp.id} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <input
                  type="text"
                  placeholder="Prénom"
                  value={exp.prenom}
                  onChange={(e) =>
                    setExploitants((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, prenom: e.target.value } : x))
                    )
                  }
                  className={inputClass}
                />
                <input
                  type="text"
                  placeholder="Nom"
                  value={exp.nom}
                  onChange={(e) =>
                    setExploitants((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, nom: e.target.value } : x))
                    )
                  }
                  className={inputClass}
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="Quote-part %"
                  value={exp.quotePartPct}
                  onChange={(e) =>
                    setExploitants((prev) =>
                      prev.map((x, i) =>
                        i === idx ? { ...x, quotePartPct: Number(e.target.value) } : x
                      )
                    )
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
                <button
                  type="button"
                  onClick={() => setExploitants((prev) => prev.filter((_, i) => i !== idx))}
                  className="inline-flex items-center justify-center rounded-md border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel
        title="Reprise d’antériorité N-1 (ARD & Déficits)"
        subtitle="Suivi fiscal séparé : ARD reportables sans limite de durée, déficits antérieurs reportables 10 ans."
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Stock d’ARD reportés à l’ouverture (€)"
            htmlFor="act-ard"
            hint="Reportables sans limite de durée sur des bénéfices futurs"
          >
            <input
              id="act-ard"
              type="text"
              inputMode="decimal"
              value={ardInput}
              onChange={(e) => setArdInput(e.target.value)}
              placeholder="0,00"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field
            label="Solde bancaire d’ouverture au 01/01 (€)"
            htmlFor="act-bq"
            hint="Compte 512 reporté dans les à-nouveaux"
          >
            <input
              id="act-bq"
              type="text"
              inputMode="decimal"
              value={banqueInput}
              onChange={(e) => setBanqueInput(e.target.value)}
              placeholder="0,00"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
        </div>

        <div className="mt-6 border-t border-slate-100 pt-5">
          <h3 className="text-sm font-semibold text-slate-900">
            Déficits fiscaux antérieurs par année d’origine (reportables 10 ans)
          </h3>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="w-32">
              <Field label="Année" htmlFor="def-yr">
                <input
                  id="def-yr"
                  type="number"
                  value={newDefYear}
                  onChange={(e) => setNewDefYear(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
            </div>
            <div className="w-48">
              <Field label="Montant restant (€)" htmlFor="def-mt">
                <input
                  id="def-mt"
                  type="text"
                  inputMode="decimal"
                  value={newDefAmount}
                  onChange={(e) => setNewDefAmount(e.target.value)}
                  placeholder="Ex : 1200,00"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
            </div>
            <button type="button" onClick={handleAddDeficit} className={buttonSecondaryClass}>
              <Plus className="h-4 w-4" />
              Ajouter ce déficit
            </button>
          </div>

          {deficits.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Année d’origine</th>
                    <th className="py-2 pr-4 font-medium">Expire après</th>
                    <th className="py-2 pr-4 text-right font-medium">Montant restant</th>
                    <th className="py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {deficits.map((d) => (
                    <tr key={d.anneeOrigine}>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">{d.anneeOrigine}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-600 tabular-nums">
                        {d.anneeOrigine + 10}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono font-medium tabular-nums">
                        {formatEurosFromCents(d.montantRestantCents)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setDeficits((prev) =>
                              prev.filter((x) => x.anneeOrigine !== d.anneeOrigine)
                            )
                          }
                          aria-label={`Supprimer déficit ${d.anneeOrigine}`}
                          className="text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="inline h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">
              Aucun déficit antérieur renseigné.
            </p>
          )}
        </div>
      </Panel>
    </form>
  );
}
