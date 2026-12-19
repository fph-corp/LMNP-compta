import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  Upload,
  Plus,
  FileDown,
} from 'lucide-react';
import type {
  BilanComptable,
  ControleCoherence,
  EtatApplication,
  ResultatFiscal,
  RouteId,
} from '../../types/lmnp';
import { formatEurosFromCents, formatFiscalEuros, roundFiscalEuro } from '../../engine/money';
import { formatSiret, validateSiret } from '../../engine/validation';
import { PageHeader, Panel, buttonPrimaryClass, buttonSecondaryClass } from '../ui/SectionPrimitives';

interface AccueilViewProps {
  state: EtatApplication;
  fiscal: ResultatFiscal;
  bilan: BilanComptable;
  controles: ControleCoherence[];
  onNavigate: (route: RouteId) => void;
  onToggleDeclare: (exercice: number) => void;
}

export function AccueilView({
  state,
  fiscal,
  bilan,
  controles,
  onNavigate,
  onToggleDeclare,
}: AccueilViewProps) {
  const ex = state.exerciceSelectionne;
  const siretOk = validateSiret(state.entite?.siret || '').valid;
  const dossierConfigure = Boolean(siretOk && state.logements.length > 0);
  const mouvementsEx = state.mouvements.filter((m) => m.exercice === ex);
  const aDesSaisies = mouvementsEx.length > 0 || state.emprunts.length > 0;
  const nbBloquants = controles.filter((c) => c.severite === 'bloquant').length;
  const nbAvertissements = controles.filter((c) => c.severite === 'avertissement').length;
  const controlesOk = dossierConfigure && nbBloquants === 0;
  const liassePrete = controlesOk && aDesSaisies;
  const estDeclare = Boolean(state.statutDeclareParExercice[ex]);

  const timeline = [
    { num: 1, label: 'Dossier configuré', done: dossierConfigure, route: 'activite' as RouteId },
    { num: 2, label: 'Imports & Saisies', done: aDesSaisies, route: 'mouvements' as RouteId },
    { num: 3, label: 'Contrôles fiscaux OK', done: controlesOk, route: 'liasse' as RouteId },
    { num: 4, label: 'Liasse EFI & FEC prêts', done: liassePrete, route: 'sauvegardes' as RouteId },
    { num: 5, label: 'Déclaré sur impots.gouv.fr', done: estDeclare, route: 'liasse' as RouteId },
  ];

  const entiteLabel = state.entite
    ? `${state.entite.raisonSociale} · SIRET ${formatSiret(state.entite.siret)}`
    : 'Dossier vierge à configurer';

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={`Exercice fiscal ${ex} · Régime réel simplifié BIC`}
        title="Tableau de bord"
        description={entiteLabel}
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className={buttonSecondaryClass}
            >
              <Upload className="h-4 w-4" />
              Importer un relevé
            </button>
            <button
              type="button"
              onClick={() => onNavigate('mouvements')}
              className={buttonPrimaryClass}
            >
              <Plus className="h-4 w-4" />
              Ajouter une écriture
            </button>
          </>
        }
      />

      {/* Frise de progression 5 étapes */}
      <Panel
        title={`Avancement de l’exercice ${ex}`}
        subtitle="Suivi local de votre liasse jusqu’à la déclaration EFI gratuite sur impots.gouv.fr"
        actions={
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={estDeclare}
              onChange={() => onToggleDeclare(ex)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
            />
            Marquer comme déclaré
          </label>
        }
      >
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {timeline.map((step) => (
            <li key={step.num}>
              <button
                type="button"
                onClick={() => onNavigate(step.route)}
                className={`flex h-full w-full flex-col justify-between rounded-md border p-3.5 text-left transition-colors ${
                  step.done
                    ? 'border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50'
                    : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    Étape {step.num}
                  </span>
                  {step.done ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <span className="text-[11px] font-medium text-slate-500">À faire</span>
                  )}
                </div>
                <p
                  className={`mt-2 text-sm font-medium ${
                    step.done ? 'text-emerald-950' : 'text-slate-800'
                  }`}
                >
                  {step.label}
                </p>
              </button>
            </li>
          ))}
        </ol>
      </Panel>

      {/* Indicateurs fiscaux clés (alignement tabulaire strict) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Recettes retenues</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatEurosFromCents(fiscal.recettesRetenuesCents)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {mouvementsEx.filter((m) => m.type === 'recette').length} encaissement(s)
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Charges déductibles</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatEurosFromCents(fiscal.chargesDeductiblesTotalCents)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            dont intérêts d’emprunt :{' '}
            <span className="font-mono tabular-nums">
              {formatEurosFromCents(fiscal.interetsEmpruntsCents)}
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Amortissements déduits (art. 39 C)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatEurosFromCents(fiscal.amortissementsDeduitsArt39CCents)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Stock ARD fin {ex} :{' '}
            <span className="font-mono tabular-nums">
              {formatEurosFromCents(fiscal.ardSortantCents)}
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Résultat fiscal imposable</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              fiscal.resultatFiscalNetCents > 0
                ? 'text-slate-900'
                : fiscal.resultatFiscalNetCents < 0
                ? 'text-amber-800'
                : 'text-emerald-800'
            }`}
          >
            {formatFiscalEuros(roundFiscalEuro(fiscal.resultatFiscalNetCents))}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Arrondi fiscal DGFiP · Déficit stock :{' '}
            <span className="font-mono tabular-nums">
              {formatEurosFromCents(fiscal.deficitsSortantsCents)}
            </span>
          </p>
        </div>
      </div>

      {/* Contrôles de cohérence & patrimoine */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Panel
          className="lg:col-span-3"
          title="Contrôles de cohérence DGFiP"
          subtitle={
            nbBloquants > 0
              ? `${nbBloquants} point(s) bloquant(s) à corriger avant l’export de la liasse.`
              : nbAvertissements > 0
              ? `Aucun point bloquant · ${nbAvertissements} avertissement(s) à vérifier.`
              : 'Tous les contrôles obligatoires sont validés.'
          }
          actions={
            <button
              type="button"
              onClick={() => onNavigate('liasse')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              Ouvrir la liasse EFI
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          }
        >
          <ul className="divide-y divide-slate-100">
            {controles.map((c) => (
              <li key={c.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                {c.severite === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                ) : c.severite === 'avertissement' ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900">{c.titre}</p>
                    <span className="font-mono text-[11px] text-slate-400">{c.code}</span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{c.message}</p>
                </div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel
          className="lg:col-span-2"
          title="Synthèse patrimoniale"
          subtitle={`Bilan simplifié au 31/12/${ex}`}
          actions={
            <button
              type="button"
              onClick={() => onNavigate('sauvegardes')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              <FileDown className="h-3.5 w-3.5" />
              FEC & Exports
            </button>
          }
        >
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="flex items-center justify-between py-2.5 first:pt-0">
              <dt className="text-slate-600">Biens immobiliers</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums">
                {state.logements.length}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Immobilisations brutes</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums">
                {formatEurosFromCents(bilan.actifImmobiliseBrutCents)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Amortissements cumulés</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums">
                {formatEurosFromCents(bilan.actifAmortissementsCumulesCents)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Capital restant dû (emprunts)</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums">
                {formatEurosFromCents(bilan.passifEmpruntsCents)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5 last:pb-0">
              <dt className="text-slate-600">Équilibre Actif − Passif</dt>
              <dd
                className={`font-mono font-semibold tabular-nums ${
                  bilan.ecartEquilibreCents === 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatEurosFromCents(bilan.ecartEquilibreCents)}
              </dd>
            </div>
          </dl>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="text-xs leading-relaxed text-slate-500">
              Les écritures en partie double sont calculées automatiquement en arrière-plan à chaque saisie. Aucun envoi cloud, aucun abonnement.
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
