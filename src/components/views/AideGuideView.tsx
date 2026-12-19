import React from 'react';
import { PageHeader, Panel } from '../ui/SectionPrimitives';

interface AideGuideViewProps {
  exerciceSelectionne: number;
  checklist: Record<string, boolean>;
  onToggleChecklist: (key: string) => void;
}

const CHECKLIST_EFI = [
  {
    id: 'step_1',
    titre: '1. Créer ou ouvrir votre espace professionnel sur impots.gouv.fr',
    detail: 'Rendez-vous dans la rubrique « Déclarer » → « Résultat (BIC) » avec votre numéro SIRET.',
  },
  {
    id: 'step_2',
    titre: '2. Sélectionner le mode EFI (saisie manuelle en ligne, gratuit)',
    detail: 'Choisissez la déclaration de résultat 2031-SD et ses annexes simplifiées 2033-A, 2033-B et 2033-C.',
  },
  {
    id: 'step_3',
    titre: '3. Recopier la liasse 2033-A (Bilan simplifié)',
    detail: 'Utilisez le bouton « Copier » dans Calcul & Liasse EFI. Vérifiez que la case 110 (Total Actif) est exactement égale à la case 180 (Total Passif).',
  },
  {
    id: 'step_4',
    titre: '4. Recopier la liasse 2033-B (Compte de résultat & résultat fiscal)',
    detail: 'Vérifiez particulièrement les cases 318 (réintégration ARD art. 39 C), 370 (bénéfice) ou 372 (déficit).',
  },
  {
    id: 'step_5',
    titre: '5. Recopier la liasse 2033-C (Immobilisations & amortissements)',
    detail: 'Reportez les valeurs brutes (terrain inclus en 440), les amortissements cumulés et le suivi des ARD (cases 980 à 986).',
  },
  {
    id: 'step_6',
    titre: '6. Valider la 2031-SD et reporter sur la 2042-C-PRO personnelle',
    detail: 'Lors de votre déclaration de revenus personnelle, reportez le bénéfice (case 5NA) ou le déficit (case 5NY) et le stock antérieur (5GA…).',
  },
  {
    id: 'step_7',
    titre: '7. Archiver localement votre FEC (.txt), le PDF de la liasse et une sauvegarde .json',
    detail: 'Conservation réglementaire minimale de 6 ans (10 ans recommandés pour le suivi des déficits et immobilisations).',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Que signifie la règle de l’Article 39 C du CGI ?',
    a: 'En LMNP, la dotation aux amortissements ne peut jamais créer ni aggraver un déficit fiscal. Si vos recettes diminuées des charges sont négatives (déficit avant amortissement), votre dotation de l’année est intégralement basculée en Amortissements Réputés Différés (ARD). Si le résultat avant amortissement est positif mais inférieur à la dotation, seule la fraction ramenant le résultat à 0 € est déduite ; le surplus part en ARD reportable sans limite de durée.',
  },
  {
    q: 'Quelle est la différence entre ARD et déficit fiscal antérieur ?',
    a: 'Un déficit fiscal provient d’un excédent de charges déductibles (hors amortissements) sur les recettes : il est reportable pendant 10 ans sur des bénéfices LMNP uniquement. Un ARD provient des amortissements différés par l’article 39 C : il est reportable indéfiniment sur les futurs bénéfices LMNP (après déduction des charges).',
  },
  {
    q: 'Pourquoi le terrain est-il exclu de la base amortissable ?',
    a: 'Selon la doctrine comptable et fiscale française, un terrain ne se déprécie pas par l’usage ou le temps. Sa quote-part (souvent 10 % à 25 % selon la localisation, davantage en centre-ville dense) doit impérativement être isolée en compte 211 et exclue de tout amortissement.',
  },
  {
    q: 'Comment appliquer le seuil de 500 € HT / 600 € TTC ?',
    a: 'Les achats unitaires de biens durables (meubles, literie, électroménager, matériel) dépassant 500 € HT (soit 600 € TTC en franchise en base de TVA, cas standard du LMNP) doivent être inscrits à l’actif en Immobilisations (comptes 218x / 2135) et amortis sur plusieurs années. Les petits consommables et biens unitaires en dessous du seuil peuvent être passés directement en charges (compte 6063).',
  },
  {
    q: 'À quoi sert le fichier FEC généré par LMNP Studio ?',
    a: 'Le Fichier des Écritures Comptables (FEC) est le format réglementaire exigé par l’administration fiscale française en cas de contrôle (article A.47 A-1 du LPF). Il contient 18 colonnes obligatoires séparées par des tabulations, une numérotation séquentielle sans rupture et le nommage exact {SIREN}FEC{YYYYMMDD}.txt.',
  },
  {
    q: 'Ai-je besoin d’un CGA (Centre de Gestion Agréé) ?',
    a: 'La majoration fiscale de non-adhésion à un CGA a été définitivement supprimée à compter des revenus 2023. Vous pouvez déposer votre liasse au régime réel simplifié sans pénalité fiscale, y compris en mode EFI directement depuis impots.gouv.fr.',
  },
];

export function AideGuideView({
  exerciceSelectionne,
  checklist,
  onToggleChecklist,
}: AideGuideViewProps) {
  const doneCount = CHECKLIST_EFI.filter((item) => checklist[`${exerciceSelectionne}:${item.id}`]).length;

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Outils"
        title="Aide fiscale & Guide pas-à-pas EFI"
        description="Repères réglementaires LMNP réel simplifié (DGFiP) et checklist pratique pour déclarer gratuitement sur impots.gouv.fr."
      />

      <Panel
        title={`Checklist de déclaration EFI — Exercice ${exerciceSelectionne}`}
        subtitle={`${doneCount} / ${CHECKLIST_EFI.length} étapes effectuées`}
      >
        <ul className="divide-y divide-slate-100">
          {CHECKLIST_EFI.map((item) => {
            const key = `${exerciceSelectionne}:${item.id}`;
            const checked = Boolean(checklist[key]);
            return (
              <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleChecklist(key)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                  />
                  <div>
                    <p
                      className={`text-sm font-medium ${
                        checked ? 'text-slate-500 line-through' : 'text-slate-900'
                      }`}
                    >
                      {item.titre}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      {item.detail}
                    </p>
                  </div>
                </label>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel title="FAQ fiscale LMNP (Régime Réel Simplifié)">
        <div className="divide-y divide-slate-100">
          {FAQ_ITEMS.map((item) => (
            <div key={item.q} className="py-4 first:pt-0 last:pb-0">
              <h3 className="text-sm font-semibold text-slate-900">{item.q}</h3>
              <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
                {item.a}
              </p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
