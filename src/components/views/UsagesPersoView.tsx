import React, { useState } from 'react';
import { Plus, Trash2, Check } from 'lucide-react';
import type { Logement, UsagePersonnel } from '../../types/lmnp';
import { daysInYear, formatEurosFromCents, generateId, parseEurosToCents } from '../../engine/money';
import {
  EmptyState,
  Field,
  InlineNotice,
  PageHeader,
  Panel,
  buttonPrimaryClass,
  buttonSecondaryClass,
  inputClass,
} from '../ui/SectionPrimitives';

interface UsagesPersoViewProps {
  exerciceSelectionne: number;
  logements: Logement[];
  usages: UsagePersonnel[];
  onSaveUsage: (u: UsagePersonnel) => void;
  onDeleteUsage: (id: string) => void;
}

export function UsagesPersoView({
  exerciceSelectionne,
  logements,
  usages,
  onSaveUsage,
  onDeleteUsage,
}: UsagesPersoViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [logementId, setLogementId] = useState(logements[0]?.id || '');
  const [description, setDescription] = useState('');
  const [nbJours, setNbJours] = useState('0');
  const [loyerJour, setLoyerJour] = useState('');
  const [chargesMixtes, setChargesMixtes] = useState('');
  const [quotePartPct, setQuotePartPct] = useState('0');

  const usagesEx = usages.filter((u) => u.exercice === exerciceSelectionne);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return;
    onSaveUsage({
      id: generateId('up'),
      exercice: exerciceSelectionne,
      logementId: logementId || logements[0]?.id || '',
      description: description.trim(),
      nbJoursPerso: Math.max(0, Number(nbJours) || 0),
      nbJoursTotalAnnee: daysInYear(exerciceSelectionne),
      loyerEquivalentJournalierCents: Math.max(0, parseEurosToCents(loyerJour)),
      chargesMixtesConcerneesCents: Math.max(0, parseEurosToCents(chargesMixtes)),
      quotePartChargesPersoPct: Math.max(0, Math.min(100, Number(quotePartPct) || 0)),
    });
    setDescription('');
    setNbJours('0');
    setLoyerJour('');
    setChargesMixtes('');
    setQuotePartPct('0');
    setShowForm(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={`Année fiscale ${exerciceSelectionne}`}
        title="Usages personnels & charges mixtes"
        description="Réintégration fiscale obligatoire si vous occupez ponctuellement un meublé de tourisme ou si certaines dépenses comportent une part privée."
        actions={
          <button type="button" onClick={() => setShowForm((v) => !v)} className={buttonPrimaryClass}>
            <Plus className="h-4 w-4" />
            Ajouter une régularisation
          </button>
        }
      />

      <InlineNotice tone="info" title="Principe fiscal">
        En cas d’occupation personnelle d’un bien loué en saisonnier, réintégrez soit un loyer équivalent de marché pour la période occupée, soit la quote-part non déductible des charges mixtes (eau, électricité, internet, copropriété).
      </InlineNotice>

      {showForm && (
        <form onSubmit={handleSubmit}>
          <Panel title="Nouvel ajustement d’usage personnel">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Description" htmlFor="up-desc" required>
                <input
                  id="up-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex : Occupation estivale 10 jours"
                  className={inputClass}
                />
              </Field>
              <Field label="Logement concerné" htmlFor="up-log">
                <select
                  id="up-log"
                  value={logementId}
                  onChange={(e) => setLogementId(e.target.value)}
                  className={inputClass}
                >
                  {logements.length === 0 && <option value="">Activité générale</option>}
                  {logements.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nom}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Nombre de jours occupés" htmlFor="up-jours">
                <input
                  id="up-jours"
                  type="number"
                  min={0}
                  max={366}
                  value={nbJours}
                  onChange={(e) => setNbJours(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Loyer équivalent / jour (€)" htmlFor="up-lj" hint="Réintégré aux recettes">
                <input
                  id="up-lj"
                  type="text"
                  inputMode="decimal"
                  value={loyerJour}
                  onChange={(e) => setLoyerJour(e.target.value)}
                  placeholder="0,00"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Charges mixtes concernées (€)" htmlFor="up-cm">
                <input
                  id="up-cm"
                  type="text"
                  inputMode="decimal"
                  value={chargesMixtes}
                  onChange={(e) => setChargesMixtes(e.target.value)}
                  placeholder="0,00"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Quote-part personnelle (%)" htmlFor="up-qp" hint="Non déductible">
                <input
                  id="up-qp"
                  type="number"
                  min={0}
                  max={100}
                  value={quotePartPct}
                  onChange={(e) => setQuotePartPct(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button type="button" onClick={() => setShowForm(false)} className={buttonSecondaryClass}>
                Annuler
              </button>
              <button type="submit" className={buttonPrimaryClass}>
                <Check className="h-4 w-4" />
                Enregistrer
              </button>
            </div>
          </Panel>
        </form>
      )}

      {usagesEx.length === 0 && !showForm ? (
        <EmptyState
          title="Aucun usage personnel déclaré"
          description="Si vos logements sont dédiés à 100 % à la location meublée durant tout l’exercice, aucune régularisation n’est nécessaire."
        />
      ) : (
        <Panel title={`Régularisations ${exerciceSelectionne}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Description</th>
                  <th className="py-2 pr-3 text-right font-medium">Jours perso</th>
                  <th className="py-2 pr-3 text-right font-medium">Réintégration recettes</th>
                  <th className="py-2 pr-3 text-right font-medium">Charges non déductibles</th>
                  <th className="py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usagesEx.map((u) => {
                  const reint = Math.round(u.nbJoursPerso * u.loyerEquivalentJournalierCents);
                  const nonDed = Math.round(
                    (u.chargesMixtesConcerneesCents * u.quotePartChargesPersoPct) / 100
                  );
                  return (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{u.description}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{u.nbJoursPerso} j</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {formatEurosFromCents(reint)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {formatEurosFromCents(nonDed)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteUsage(u.id)}
                          aria-label={`Supprimer ${u.description}`}
                          className="text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="inline h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
