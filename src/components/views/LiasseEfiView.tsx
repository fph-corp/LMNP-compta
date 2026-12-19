import React, { useState } from 'react';
import {
  Copy,
  Check,
  Printer,
  CheckCircle2,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import type {
  BilanComptable,
  ControleCoherence,
  FormulaireLiasse,
  ResultatFiscal,
} from '../../types/lmnp';
import { formatEurosFromCents, formatFiscalEuros, roundFiscalEuro } from '../../engine/money';
import { copyToClipboard } from '../../utils/storage';
import { InlineNotice, PageHeader, Panel, buttonSecondaryClass } from '../ui/SectionPrimitives';

interface LiasseEfiViewProps {
  exerciceSelectionne: number;
  fiscal: ResultatFiscal;
  bilan: BilanComptable;
  controles: ControleCoherence[];
  formulaires: FormulaireLiasse[];
  casesCochees: Record<string, boolean>;
  onToggleCase: (key: string) => void;
  estDeclare: boolean;
  onToggleDeclare: (exercice: number) => void;
}

export function LiasseEfiView({
  exerciceSelectionne,
  fiscal,
  bilan,
  controles,
  formulaires,
  casesCochees,
  onToggleCase,
  estDeclare,
  onToggleDeclare,
}: LiasseEfiViewProps) {
  const [activeFormId, setActiveFormId] = useState<FormulaireLiasse['id']>('2031-SD');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeForm = formulaires.find((f) => f.id === activeFormId) || formulaires[0];
  const nbBloquants = controles.filter((c) => c.severite === 'bloquant').length;

  const formatDeduction = (cents: number) => {
    const abs = Math.abs(Math.round(cents));
    return abs === 0 ? formatEurosFromCents(0) : `−${formatEurosFromCents(abs)}`;
  };

  const handleCopy = async (key: string, value: string) => {
    await copyToClipboard(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  // Progression recopie EFI
  const allKeys = formulaires.flatMap((f) =>
    f.sections.flatMap((s) => s.lignes.map((l) => `${exerciceSelectionne}:${f.id}:${l.caseCode}`))
  );
  const checkedCount = allKeys.filter((k) => casesCochees[k]).length;

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={`Année fiscale ${exerciceSelectionne} · Assistant de saisie EFI`}
        title="Calcul & Liasse EFI (impots.gouv.fr)"
        description={`Cascade fiscale complète (art. 39 C du CGI) et guide ligne par ligne avec montants arrondis à l’euro le plus proche.`}
        actions={
          <>
            <button
              type="button"
              onClick={() => window.print()}
              className={buttonSecondaryClass}
            >
              <Printer className="h-4 w-4" />
              Imprimer / PDF
            </button>
            <label className="no-print flex cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={estDeclare}
                onChange={() => onToggleDeclare(exerciceSelectionne)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              Déclaré sur impots.gouv.fr
            </label>
          </>
        }
      />

      {nbBloquants > 0 ? (
        <InlineNotice
          tone="error"
          title={`${nbBloquants} contrôle(s) bloquant(s) à résoudre avant de recopier votre liasse`}
        >
          Vérifiez les points signalés ci-dessous (SIRET, ventilation terrain &gt; 0 %, équilibre Actif/Passif ou doublons) avant de valider vos formulaires sur impots.gouv.fr.
        </InlineNotice>
      ) : (
        <InlineNotice tone="success" title="Contrôles de cohérence bloquants OK">
          Votre balance en partie double est équilibrée ({formatEurosFromCents(bilan.ecartEquilibreCents)} d’écart) et la règle de l’article 39 C du CGI est strictement appliquée. Avancement de la saisie EFI : {checkedCount} / {allKeys.length} cases cochées.
        </InlineNotice>
      )}

      {/* Cascade fiscale exacte */}
      <Panel
        title="Cascade fiscale (Article 39 C du CGI)"
        subtitle="Les amortissements ne peuvent jamais créer ni aggraver un déficit fiscal"
      >
        <div className="divide-y divide-slate-100 text-sm">
          <div className="flex items-center justify-between py-2.5 first:pt-0">
            <span className="text-slate-700">Recettes retenues (loyers, charges refacturées, usages perso)</span>
            <span className="font-mono font-medium text-slate-900 tabular-nums">
              {formatEurosFromCents(fiscal.recettesRetenuesCents)}
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-slate-700">
              − Charges déductibles (exploitation + intérêts {formatEurosFromCents(fiscal.interetsEmpruntsCents)} + assurance {formatEurosFromCents(fiscal.assurancesEmpruntsCents)})
            </span>
            <span className="font-mono font-medium text-slate-900 tabular-nums">
              {formatDeduction(fiscal.chargesDeductiblesTotalCents)}
            </span>
          </div>
          <div className="flex items-center justify-between bg-slate-50 px-3 py-2.5 font-semibold">
            <span className="text-slate-900">= Résultat avant amortissements</span>
            <span className="font-mono text-slate-900 tabular-nums">
              {formatEurosFromCents(fiscal.resultatAvantAmortissementCents)}
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-slate-700">
              Dotation théorique {exerciceSelectionne} : {formatEurosFromCents(fiscal.dotationAmortissementTheoriqueCents)} · Stock ARD entrant : {formatEurosFromCents(fiscal.ardEntrantCents)}
            </span>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              Dispo : {formatEurosFromCents(fiscal.amortissementsDisponiblesCents)}
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-slate-700">− Amortissements effectivement déduits (plafonnés art. 39 C)</span>
            <span className="font-mono font-medium text-blue-700 tabular-nums">
              {formatDeduction(fiscal.amortissementsDeduitsArt39CCents)}
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-slate-700">− Déficits antérieurs imputés (FIFO, 10 ans max)</span>
            <span className="font-mono font-medium text-slate-900 tabular-nums">
              {formatDeduction(fiscal.deficitsImputesCents)}
            </span>
          </div>
          <div className="flex items-center justify-between bg-blue-50/60 px-3 py-3 font-semibold">
            <span className="text-slate-900">
              = Résultat fiscal net {fiscal.resultatFiscalNetCents >= 0 ? 'imposable' : '(déficit reportable 10 ans)'}
            </span>
            <span className="font-mono text-base text-blue-900 tabular-nums">
              {formatFiscalEuros(roundFiscalEuro(fiscal.resultatFiscalNetCents))}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2">
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <p className="text-xs text-slate-500">Nouveau solde ARD reportable (illimité)</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatEurosFromCents(fiscal.ardSortantCents)}
              </p>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <p className="text-xs text-slate-500">Stock total déficits reportables (10 ans)</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatEurosFromCents(fiscal.deficitsSortantsCents)}
              </p>
            </div>
          </div>
        </div>
      </Panel>

      {/* Onglets formulaires Cerfa */}
      <div className="no-print flex flex-wrap gap-1.5" role="tablist" aria-label="Formulaires officiels Cerfa">
        {formulaires.map((f) => {
          const active = f.id === activeFormId;
          const formKeys = f.sections.flatMap((s) =>
            s.lignes.map((l) => `${exerciceSelectionne}:${f.id}:${l.caseCode}`)
          );
          const formChecked = formKeys.filter((k) => casesCochees[k]).length;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveFormId(f.id)}
              className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'border-blue-700 bg-blue-700 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <span className="font-mono text-xs font-semibold">{f.code}</span>
              <span className={`font-mono text-[11px] tabular-nums ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                {formChecked}/{formKeys.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Formulaire actif */}
      <Panel
        title={`${activeForm.code} — ${activeForm.titre}`}
        subtitle={`${activeForm.sousTitre} · ${activeForm.millesime}`}
      >
        <div className="space-y-6">
          {activeForm.sections.map((section) => (
            <div key={section.titre} className="print-avoid-break">
              <h3 className="mb-2 border-b border-slate-200 pb-1.5 text-xs font-semibold text-slate-700">
                {section.titre}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-[11px] text-slate-500">
                    <tr>
                      <th className="no-print w-10 py-2 font-medium">Fait</th>
                      <th className="w-28 py-2 pr-3 font-medium">Case Cerfa</th>
                      <th className="py-2 pr-3 font-medium">Intitulé de la ligne</th>
                      <th className="w-36 py-2 pr-3 text-right font-medium">Montant (€ arrondi)</th>
                      <th className="no-print w-24 py-2 text-right font-medium">Copie</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {section.lignes.map((ligne) => {
                      const checkKey = `${exerciceSelectionne}:${activeForm.id}:${ligne.caseCode}`;
                      const isChecked = Boolean(casesCochees[checkKey]);
                      const isTextOnly = ligne.caseCode === 'SIRET';
                      const copyValue = isTextOnly
                        ? ligne.libelle
                        : String(Math.round(ligne.montantEuro));
                      const isCopied = copiedKey === checkKey;

                      return (
                        <tr
                          key={ligne.caseCode + ligne.libelle}
                          className={`${
                            ligne.estTotal
                              ? 'bg-slate-50 font-semibold'
                              : ligne.estSousTotal
                              ? 'bg-slate-50/50 font-medium'
                              : 'hover:bg-slate-50/60'
                          } ${isChecked ? 'opacity-70' : ''}`}
                        >
                          <td className="no-print py-2.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => onToggleCase(checkKey)}
                              aria-label={`Marquer case ${ligne.caseCode} saisie`}
                              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                            />
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className="font-mono text-xs font-semibold text-blue-800">
                              {ligne.caseCode}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3">
                            <p className="text-slate-900">{ligne.libelle}</p>
                            {ligne.aide && (
                              <p className="mt-0.5 text-xs font-normal text-slate-500">
                                {ligne.aide}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono text-sm whitespace-nowrap tabular-nums">
                            {isTextOnly ? '—' : formatFiscalEuros(ligne.montantEuro)}
                          </td>
                          <td className="no-print py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => void handleCopy(checkKey, copyValue)}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-700" />
                                  Copié
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  Copier
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {/* Détail des contrôles bloquants */}
      <Panel title="Détail des contrôles de cohérence" subtitle="Vérifications automatiques DGFiP">
        <ul className="divide-y divide-slate-100">
          {controles.map((c) => (
            <li key={c.id} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
              {c.severite === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              ) : c.severite === 'avertissement' ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900">
                  {c.titre}{' '}
                  <span className="font-mono text-xs font-normal text-slate-400">· {c.code}</span>
                </p>
                <p className="text-xs text-slate-600">{c.message}</p>
                {c.detail && <p className="mt-0.5 text-xs text-slate-500">{c.detail}</p>}
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
