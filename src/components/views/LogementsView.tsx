import React, { useState } from 'react';
import { Plus, Trash2, Check, Wand2 } from 'lucide-react';
import type { ComposantAmortissement, Logement, TypeBien } from '../../types/lmnp';
import {
  formatEurosFromCents,
  generateId,
  parseEurosToCents,
  splitCentsByPercentages,
} from '../../engine/money';
import { buildDefaultComposants } from '../../engine/pcg';
import {
  ConfirmDialog,
  EmptyState,
  Field,
  InlineNotice,
  PageHeader,
  Panel,
  buttonPrimaryClass,
  buttonSecondaryClass,
  inputClass,
} from '../ui/SectionPrimitives';

interface LogementsViewProps {
  logements: Logement[];
  exerciceSelectionne: number;
  onSaveLogement: (logement: Logement) => void;
  onDeleteLogement: (id: string) => void;
}

const TYPE_LABELS: Record<TypeBien, string> = {
  appartement: 'Appartement',
  studio: 'Studio',
  maison: 'Maison',
  meuble_tourisme: 'Meublé de tourisme',
};

export function LogementsView({
  logements,
  exerciceSelectionne,
  onSaveLogement,
  onDeleteLogement,
}: LogementsViewProps) {
  const [editing, setEditing] = useState<Logement | null>(null);
  const [prixInput, setPrixInput] = useState('');
  const [fraisInput, setFraisInput] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Logement | null>(null);
  const [formError, setFormError] = useState('');

  const startNew = () => {
    const base: Logement = {
      id: generateId('log'),
      nom: '',
      adresse: '',
      codePostal: '',
      ville: '',
      typeBien: 'appartement',
      dateAcquisition: `${exerciceSelectionne}-01-01`,
      dateMiseEnLocation: `${exerciceSelectionne}-01-01`,
      prixAcquisitionCents: 0,
      fraisAcquisitionCents: 0,
      fraisEnCharges: true,
      composants: buildDefaultComposants('appartement', 0),
    };
    setPrixInput('');
    setFraisInput('');
    setFormError('');
    setEditing(base);
  };

  const startEdit = (l: Logement) => {
    setPrixInput((l.prixAcquisitionCents / 100).toFixed(2).replace('.', ','));
    setFraisInput(
      l.fraisAcquisitionCents > 0
        ? (l.fraisAcquisitionCents / 100).toFixed(2).replace('.', ',')
        : ''
    );
    setFormError('');
    setEditing(JSON.parse(JSON.stringify(l)) as Logement);
  };

  const recalculateValues = (
    comps: ComposantAmortissement[],
    prixCents: number,
    fraisCents: number,
    fraisEnCharges: boolean
  ) => {
    const total = Math.max(0, prixCents + (fraisEnCharges ? 0 : fraisCents));
    const shares = splitCentsByPercentages(
      total,
      comps.map((c) => c.quotePartPct)
    );
    return comps.map((c, idx) => ({ ...c, valeurCents: shares[idx] }));
  };

  const applyPreset = () => {
    if (!editing) return;
    const prixCents = parseEurosToCents(prixInput);
    const fraisCents = parseEurosToCents(fraisInput);
    const total = Math.max(0, prixCents + (editing.fraisEnCharges ? 0 : fraisCents));
    setEditing({
      ...editing,
      prixAcquisitionCents: prixCents,
      fraisAcquisitionCents: fraisCents,
      composants: buildDefaultComposants(editing.typeBien, total),
    });
  };

  const handlePriceOrOptionChange = (
    nextPrixStr: string,
    nextFraisStr: string,
    nextFraisEnCharges: boolean
  ) => {
    if (!editing) return;
    setPrixInput(nextPrixStr);
    setFraisInput(nextFraisStr);
    const p = parseEurosToCents(nextPrixStr);
    const f = parseEurosToCents(nextFraisStr);
    setEditing({
      ...editing,
      prixAcquisitionCents: p,
      fraisAcquisitionCents: f,
      fraisEnCharges: nextFraisEnCharges,
      composants: recalculateValues(editing.composants, p, f, nextFraisEnCharges),
    });
  };

  const handleCompChange = (
    idx: number,
    field: 'quotePartPct' | 'dureeAns' | 'amortissementsCumulesAnterieursCents',
    rawValue: number
  ) => {
    if (!editing) return;
    const nextComps = editing.composants.map((c, i) =>
      i === idx ? { ...c, [field]: rawValue } : c
    );
    const p = parseEurosToCents(prixInput);
    const f = parseEurosToCents(fraisInput);
    setEditing({
      ...editing,
      composants:
        field === 'quotePartPct'
          ? recalculateValues(nextComps, p, f, editing.fraisEnCharges)
          : nextComps,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editing.nom.trim()) {
      setFormError('Le nom du logement est obligatoire.');
      return;
    }
    const p = parseEurosToCents(prixInput);
    if (p <= 0) {
      setFormError('Le prix d’acquisition doit être supérieur à 0 €.');
      return;
    }
    const terrain = editing.composants.find((c) => c.type === 'terrain');
    if (!terrain || terrain.quotePartPct <= 0) {
      setFormError('La quote-part du terrain (non amortissable) doit être strictement > 0 %.');
      return;
    }
    const sumPct = editing.composants.reduce((acc, c) => acc + c.quotePartPct, 0);
    if (Math.abs(sumPct - 100) > 0.1) {
      setFormError(`La somme des composants doit être égale à 100 % (actuellement ${sumPct.toFixed(1)} %).`);
      return;
    }
    onSaveLogement({
      ...editing,
      nom: editing.nom.trim(),
      prixAcquisitionCents: p,
      fraisAcquisitionCents: parseEurosToCents(fraisInput),
      composants: recalculateValues(
        editing.composants,
        p,
        parseEurosToCents(fraisInput),
        editing.fraisEnCharges
      ),
    });
    setEditing(null);
  };

  const sumPctEditing = editing
    ? editing.composants.reduce((acc, c) => acc + c.quotePartPct, 0)
    : 100;

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Dossier"
        title="Logements & ventilation par composants"
        description="Déclaration de vos biens meublés avec exclusion stricte du terrain et calcul linéaire prorata temporis."
        actions={
          !editing && (
            <button type="button" onClick={startNew} className={buttonPrimaryClass}>
              <Plus className="h-4 w-4" />
              Ajouter un logement
            </button>
          )
        }
      />

      {editing ? (
        <form onSubmit={handleSubmit}>
          <Panel
            title={logements.some((l) => l.id === editing.id) ? 'Modifier le logement' : 'Nouveau logement meublé'}
            subtitle="Ventilation assistée par composants selon les normes comptables françaises"
            actions={
              <button type="button" onClick={applyPreset} className={buttonSecondaryClass}>
                <Wand2 className="h-4 w-4" />
                Appliquer ventilation standard
              </button>
            }
          >
            <div className="space-y-6">
              {formError && <InlineNotice tone="error">{formError}</InlineNotice>}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Nom du bien" htmlFor="log-nom" required>
                  <input
                    id="log-nom"
                    type="text"
                    value={editing.nom}
                    onChange={(e) => setEditing({ ...editing, nom: e.target.value })}
                    placeholder="Ex : Studio Gambetta"
                    className={inputClass}
                  />
                </Field>
                <Field label="Type de bien" htmlFor="log-type">
                  <select
                    id="log-type"
                    value={editing.typeBien}
                    onChange={(e) =>
                      setEditing({ ...editing, typeBien: e.target.value as TypeBien })
                    }
                    className={inputClass}
                  >
                    <option value="appartement">Appartement</option>
                    <option value="studio">Studio</option>
                    <option value="maison">Maison</option>
                    <option value="meuble_tourisme">Meublé de tourisme</option>
                  </select>
                </Field>
                <Field label="Adresse" htmlFor="log-adr">
                  <input
                    id="log-adr"
                    type="text"
                    value={editing.adresse}
                    onChange={(e) => setEditing({ ...editing, adresse: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Code postal" htmlFor="log-cp">
                  <input
                    id="log-cp"
                    type="text"
                    value={editing.codePostal}
                    onChange={(e) => setEditing({ ...editing, codePostal: e.target.value })}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </Field>
                <Field label="Ville" htmlFor="log-ville">
                  <input
                    id="log-ville"
                    type="text"
                    value={editing.ville}
                    onChange={(e) => setEditing({ ...editing, ville: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Prix d’acquisition (€)" htmlFor="log-prix" required>
                  <input
                    id="log-prix"
                    type="text"
                    inputMode="decimal"
                    value={prixInput}
                    onChange={(e) =>
                      handlePriceOrOptionChange(e.target.value, fraisInput, editing.fraisEnCharges)
                    }
                    placeholder="Ex : 200000"
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </Field>
                <Field label="Frais d’acquisition (€)" htmlFor="log-frais" hint="Notaire, agence">
                  <input
                    id="log-frais"
                    type="text"
                    inputMode="decimal"
                    value={fraisInput}
                    onChange={(e) =>
                      handlePriceOrOptionChange(prixInput, e.target.value, editing.fraisEnCharges)
                    }
                    placeholder="0,00"
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </Field>
                <Field label="Date d’acquisition" htmlFor="log-dacq">
                  <input
                    id="log-dacq"
                    type="date"
                    value={editing.dateAcquisition}
                    onChange={(e) => setEditing({ ...editing, dateAcquisition: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Date de mise en location" htmlFor="log-dloc" hint="Début prorata temporis">
                  <input
                    id="log-dloc"
                    type="date"
                    value={editing.dateMiseEnLocation}
                    onChange={(e) => setEditing({ ...editing, dateMiseEnLocation: e.target.value })}
                    className={inputClass}
                  />
                </Field>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={editing.fraisEnCharges}
                  onChange={(e) =>
                    handlePriceOrOptionChange(prixInput, fraisInput, e.target.checked)
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                Passer les frais d’acquisition en charges la 1re année (décocher pour les incorporer à la base amortissable).
              </label>

              {/* Tableau de ventilation */}
              <div className="border-t border-slate-100 pt-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Ventilation par composants
                  </h3>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      Math.abs(sumPctEditing - 100) <= 0.1
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    Total : {sumPctEditing.toFixed(1)} %
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs text-slate-500">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Composant</th>
                        <th className="py-2 pr-3 font-medium">Compte PCG</th>
                        <th className="py-2 pr-3 text-right font-medium">Quote-part (%)</th>
                        <th className="py-2 pr-3 text-right font-medium">Valeur (€)</th>
                        <th className="py-2 pr-3 text-right font-medium">Durée (ans)</th>
                        <th className="py-2 text-right font-medium">Amort. antérieur (€)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {editing.composants.map((comp, idx) => (
                        <tr key={comp.id}>
                          <td className="py-2.5 pr-3 font-medium text-slate-900">
                            {comp.libelle}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-xs text-slate-500 tabular-nums">
                            {comp.compteImmobilisation}
                            {comp.compteAmortissement ? ` / ${comp.compteAmortissement}` : ''}
                          </td>
                          <td className="py-2.5 pr-3 text-right">
                            <input
                              type="number"
                              min={0}
                              max={99}
                              step={0.5}
                              aria-label={`Quote-part ${comp.libelle}`}
                              value={comp.quotePartPct}
                              onChange={(e) =>
                                handleCompChange(idx, 'quotePartPct', Number(e.target.value))
                              }
                              className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs tabular-nums focus:border-blue-700 focus:outline-none"
                            />
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
                            {formatEurosFromCents(comp.valeurCents)}
                          </td>
                          <td className="py-2.5 pr-3 text-right">
                            {comp.amortissable ? (
                              <input
                                type="number"
                                min={1}
                                max={80}
                                aria-label={`Durée ${comp.libelle}`}
                                value={comp.dureeAns}
                                onChange={(e) =>
                                  handleCompChange(idx, 'dureeAns', Number(e.target.value))
                                }
                                className="w-16 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs tabular-nums focus:border-blue-700 focus:outline-none"
                              />
                            ) : (
                              <span className="text-xs text-slate-400">Exclu</span>
                            )}
                          </td>
                          <td className="py-2.5 text-right">
                            {comp.amortissable ? (
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label={`Amortissement antérieur ${comp.libelle}`}
                                value={
                                  comp.amortissementsCumulesAnterieursCents > 0
                                    ? (comp.amortissementsCumulesAnterieursCents / 100)
                                        .toFixed(2)
                                        .replace('.', ',')
                                    : ''
                                }
                                placeholder="0,00"
                                onChange={(e) =>
                                  handleCompChange(
                                    idx,
                                    'amortissementsCumulesAnterieursCents',
                                    parseEurosToCents(e.target.value)
                                  )
                                }
                                className="w-24 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs tabular-nums focus:border-blue-700 focus:outline-none"
                              />
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className={buttonSecondaryClass}
                >
                  Annuler
                </button>
                <button type="submit" className={buttonPrimaryClass}>
                  <Check className="h-4 w-4" />
                  Enregistrer le logement
                </button>
              </div>
            </div>
          </Panel>
        </form>
      ) : logements.length === 0 ? (
        <EmptyState
          title="Aucun logement enregistré"
          description="Ajoutez votre premier bien meublé pour ventiler le terrain non amortissable et les composants (gros œuvre, façade, installations techniques, agencements)."
          action={
            <button type="button" onClick={startNew} className={buttonPrimaryClass}>
              <Plus className="h-4 w-4" />
              Ajouter mon premier logement
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {logements.map((l) => {
            const terrain = l.composants.find((c) => c.type === 'terrain');
            const totalBase = l.composants.reduce((acc, c) => acc + c.valeurCents, 0);
            const amortBase = l.composants
              .filter((c) => c.amortissable)
              .reduce((acc, c) => acc + c.valeurCents, 0);
            return (
              <Panel
                key={l.id}
                title={l.nom}
                subtitle={`${TYPE_LABELS[l.typeBien]} · ${[l.adresse, l.codePostal, l.ville]
                  .filter(Boolean)
                  .join(' ') || 'Adresse non renseignée'} · Mis en location le ${l.dateMiseEnLocation}`}
                actions={
                  <>
                    <button
                      type="button"
                      onClick={() => startEdit(l)}
                      className={buttonSecondaryClass}
                    >
                      Modifier
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(l)}
                      aria-label={`Supprimer ${l.nom}`}
                      className="rounded-md border border-slate-200 p-2 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                }
              >
                <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-slate-500">Valeur totale inscrite</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                      {formatEurosFromCents(totalBase)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Terrain exclu (non amortissable)</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                      {terrain ? `${formatEurosFromCents(terrain.valeurCents)} (${terrain.quotePartPct} %)` : '0,00 €'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Base amortissable</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-blue-700 tabular-nums">
                      {formatEurosFromCents(amortBase)}
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto border-t border-slate-100 pt-3">
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500">
                      <tr>
                        <th className="py-1.5 pr-3 font-medium">Composant</th>
                        <th className="py-1.5 pr-3 font-medium">Compte</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Part</th>
                        <th className="py-1.5 pr-3 text-right font-medium">Valeur</th>
                        <th className="py-1.5 text-right font-medium">Durée</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {l.composants.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2 pr-3 text-slate-800">{c.libelle}</td>
                          <td className="py-2 pr-3 font-mono text-slate-500 tabular-nums">
                            {c.compteImmobilisation}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {c.quotePartPct} %
                          </td>
                          <td className="py-2 pr-3 text-right font-mono font-medium tabular-nums">
                            {formatEurosFromCents(c.valeurCents)}
                          </td>
                          <td className="py-2 text-right font-mono text-slate-600 tabular-nums">
                            {c.amortissable ? `${c.dureeAns} ans` : 'Non amort.'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer ce logement ?"
        message={`Le logement « ${deleteTarget?.nom} » et ses composants seront retirés du dossier. Les écritures d’amortissement seront recalculées immédiatement.`}
        confirmLabel="Supprimer"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteLogement(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
