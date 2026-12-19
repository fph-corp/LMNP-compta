import React, { useState } from 'react';
import { Plus, Trash2, Check, ChevronDown, ChevronUp } from 'lucide-react';
import type { Emprunt, Logement } from '../../types/lmnp';
import { generateLoanSchedule, summarizeLoanForYear } from '../../engine/loan';
import { formatDateFR, formatEurosFromCents, generateId, parseEurosToCents } from '../../engine/money';
import {
  ConfirmDialog,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  buttonPrimaryClass,
  buttonSecondaryClass,
  inputClass,
} from '../ui/SectionPrimitives';

interface EmpruntsViewProps {
  emprunts: Emprunt[];
  logements: Logement[];
  exerciceSelectionne: number;
  onSaveEmprunt: (emprunt: Emprunt) => void;
  onDeleteEmprunt: (id: string) => void;
}

export function EmpruntsView({
  emprunts,
  logements,
  exerciceSelectionne,
  onSaveEmprunt,
  onDeleteEmprunt,
}: EmpruntsViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Emprunt | null>(null);

  const [libelle, setLibelle] = useState('');
  const [banque, setBanque] = useState('');
  const [numeroContrat, setNumeroContrat] = useState('');
  const [logementId, setLogementId] = useState(logements[0]?.id || '');
  const [capital, setCapital] = useState('');
  const [taux, setTaux] = useState('3,50');
  const [dureeMois, setDureeMois] = useState('240');
  const [datePremiere, setDatePremiere] = useState(`${exerciceSelectionne}-01-05`);
  const [assuranceMensuelle, setAssuranceMensuelle] = useState('');
  const [fraisDossier, setFraisDossier] = useState('');

  const resetForm = () => {
    setLibelle('');
    setBanque('');
    setNumeroContrat('');
    setLogementId(logements[0]?.id || '');
    setCapital('');
    setTaux('3,50');
    setDureeMois('240');
    setDatePremiere(`${exerciceSelectionne}-01-05`);
    setAssuranceMensuelle('');
    setFraisDossier('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const capCents = parseEurosToCents(capital);
    const rate = Number(taux.replace(',', '.'));
    const months = Number(dureeMois);
    if (!libelle.trim() || capCents <= 0 || months <= 0 || !Number.isFinite(rate)) return;

    const newLoan: Emprunt = {
      id: generateId('emp'),
      logementId: logementId || logements[0]?.id || '',
      libelle: libelle.trim(),
      banque: banque.trim(),
      numeroContrat: numeroContrat.trim(),
      capitalEmprunteCents: capCents,
      tauxAnnuelPct: rate,
      dureeMois: months,
      datePremiereEcheance: datePremiere,
      assuranceMensuelleCents: Math.max(0, parseEurosToCents(assuranceMensuelle)),
      fraisDossierCents: Math.max(0, parseEurosToCents(fraisDossier)),
    };
    onSaveEmprunt(newLoan);
    setShowForm(false);
    resetForm();
    setExpandedId(newLoan.id);
  };

  const totalInterets = emprunts.reduce(
    (acc, emp) => acc + summarizeLoanForYear(emp, exerciceSelectionne).interetsAnneeCents,
    0
  );
  const totalAssurance = emprunts.reduce(
    (acc, emp) => acc + summarizeLoanForYear(emp, exerciceSelectionne).assuranceAnneeCents,
    0
  );

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Dossier"
        title="Emprunts & échéanciers"
        description="Génération automatique du tableau d’amortissement et déduction exacte des intérêts, assurances et frais de dossier de l’exercice."
        actions={
          !showForm && emprunts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(true);
              }}
              className={buttonPrimaryClass}
            >
              <Plus className="h-4 w-4" />
              Ajouter un emprunt
            </button>
          )
        }
      />

      {emprunts.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Intérêts déductibles {exerciceSelectionne}</p>
            <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {formatEurosFromCents(totalInterets)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Assurances emprunteur {exerciceSelectionne}</p>
            <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {formatEurosFromCents(totalAssurance)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Total charges financières {exerciceSelectionne}</p>
            <p className="mt-1 font-mono text-xl font-semibold text-blue-700 tabular-nums">
              {formatEurosFromCents(totalInterets + totalAssurance)}
            </p>
          </div>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit}>
          <Panel
            title="Nouvel emprunt immobilier"
            subtitle="Les écritures mensuelles (164 capital, 661 intérêts, 6161 assurance) sont intégrées automatiquement au FEC"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Libellé de l’emprunt" htmlFor="emp-lib" required>
                <input
                  id="emp-lib"
                  type="text"
                  value={libelle}
                  onChange={(e) => setLibelle(e.target.value)}
                  placeholder="Ex : Prêt principal appartement"
                  className={inputClass}
                />
              </Field>
              <Field label="Logement financé" htmlFor="emp-log">
                <select
                  id="emp-log"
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
              <Field label="Banque" htmlFor="emp-bq">
                <input
                  id="emp-bq"
                  type="text"
                  value={banque}
                  onChange={(e) => setBanque(e.target.value)}
                  placeholder="Ex : Crédit Agricole"
                  className={inputClass}
                />
              </Field>
              <Field label="Capital emprunté (€)" htmlFor="emp-cap" required>
                <input
                  id="emp-cap"
                  type="text"
                  inputMode="decimal"
                  value={capital}
                  onChange={(e) => setCapital(e.target.value)}
                  placeholder="Ex : 180000"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Taux nominal annuel (%)" htmlFor="emp-taux" required>
                <input
                  id="emp-taux"
                  type="text"
                  inputMode="decimal"
                  value={taux}
                  onChange={(e) => setTaux(e.target.value)}
                  placeholder="Ex : 3,45"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Durée (mois)" htmlFor="emp-dur" required>
                <input
                  id="emp-dur"
                  type="number"
                  min={1}
                  max={420}
                  value={dureeMois}
                  onChange={(e) => setDureeMois(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Date de 1re échéance" htmlFor="emp-d1" required>
                <input
                  id="emp-d1"
                  type="date"
                  value={datePremiere}
                  onChange={(e) => setDatePremiere(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Assurance mensuelle (€)" htmlFor="emp-ass">
                <input
                  id="emp-ass"
                  type="text"
                  inputMode="decimal"
                  value={assuranceMensuelle}
                  onChange={(e) => setAssuranceMensuelle(e.target.value)}
                  placeholder="Ex : 35,00"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Frais de dossier (€, 1re année)" htmlFor="emp-fd">
                <input
                  id="emp-fd"
                  type="text"
                  inputMode="decimal"
                  value={fraisDossier}
                  onChange={(e) => setFraisDossier(e.target.value)}
                  placeholder="Ex : 500,00"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Numéro de contrat (optionnel)" htmlFor="emp-num">
                <input
                  id="emp-num"
                  type="text"
                  value={numeroContrat}
                  onChange={(e) => setNumeroContrat(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </Field>
            </div>
            <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className={buttonSecondaryClass}
              >
                Annuler
              </button>
              <button type="submit" className={buttonPrimaryClass}>
                <Check className="h-4 w-4" />
                Générer l’échéancier
              </button>
            </div>
          </Panel>
        </form>
      )}

      {emprunts.length === 0 && !showForm ? (
        <EmptyState
          title="Aucun emprunt enregistré"
          description="Renseignez vos prêts immobiliers pour calculer automatiquement les intérêts et assurances déductibles de chaque exercice ainsi que le capital restant dû au bilan."
          action={
            <button type="button" onClick={() => setShowForm(true)} className={buttonPrimaryClass}>
              <Plus className="h-4 w-4" />
              Ajouter mon premier emprunt
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {emprunts.map((emp) => {
            const summary = summarizeLoanForYear(emp, exerciceSelectionne);
            const schedule = generateLoanSchedule(emp);
            const isExpanded = expandedId === emp.id;
            return (
              <Panel
                key={emp.id}
                title={emp.libelle}
                subtitle={`${emp.banque || 'Banque'} · Capital ${formatEurosFromCents(
                  emp.capitalEmprunteCents
                )} · ${emp.tauxAnnuelPct} % sur ${emp.dureeMois} mois`}
                actions={
                  <>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : emp.id)}
                      className={buttonSecondaryClass}
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="h-4 w-4" />
                          Masquer l’échéancier
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-4 w-4" />
                          Voir {exerciceSelectionne} ({summary.echeancesAnnee.length} éch.)
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(emp)}
                      aria-label={`Supprimer ${emp.libelle}`}
                      className="rounded-md border border-slate-200 p-2 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                }
              >
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-slate-500">Intérêts {exerciceSelectionne}</p>
                    <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                      {formatEurosFromCents(summary.interetsAnneeCents)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Assurance {exerciceSelectionne}</p>
                    <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                      {formatEurosFromCents(summary.assuranceAnneeCents)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Capital remboursé {exerciceSelectionne}</p>
                    <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                      {formatEurosFromCents(summary.capitalRembourseAnneeCents)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Capital restant dû 31/12</p>
                    <p className="mt-1 font-mono text-base font-semibold text-blue-700 tabular-nums">
                      {formatEurosFromCents(summary.capitalRestantFinAnneeCents)}
                    </p>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-5 overflow-x-auto border-t border-slate-100 pt-4">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 pr-3 font-medium">N°</th>
                          <th className="py-2 pr-3 font-medium">Date</th>
                          <th className="py-2 pr-3 text-right font-medium">Capital remb.</th>
                          <th className="py-2 pr-3 text-right font-medium">Intérêts (661)</th>
                          <th className="py-2 pr-3 text-right font-medium">Assurance (6161)</th>
                          <th className="py-2 pr-3 text-right font-medium">Mensualité tot.</th>
                          <th className="py-2 text-right font-medium">CRD fin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(summary.echeancesAnnee.length > 0
                          ? summary.echeancesAnnee
                          : schedule.slice(0, 12)
                        ).map((e) => (
                          <tr key={e.numero} className="hover:bg-slate-50">
                            <td className="py-2 pr-3 font-mono tabular-nums">{e.numero}</td>
                            <td className="py-2 pr-3 font-mono tabular-nums">{formatDateFR(e.date)}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">
                              {formatEurosFromCents(e.capitalRembourseCents)}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                              {formatEurosFromCents(e.interetsCents)}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">
                              {formatEurosFromCents(e.assuranceCents)}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">
                              {formatEurosFromCents(e.totalEcheanceCents)}
                            </td>
                            <td className="py-2 text-right font-mono text-slate-600 tabular-nums">
                              {formatEurosFromCents(e.capitalFinCents)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer cet emprunt ?"
        message={`L’emprunt « ${deleteTarget?.libelle} » sera supprimé. Les intérêts, assurances et capital restant dû associés seront retirés du calcul fiscal.`}
        confirmLabel="Supprimer"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteEmprunt(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
