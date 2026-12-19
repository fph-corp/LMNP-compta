import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Logement, RegleCategorisation, TypeMouvement } from '../../types/lmnp';
import { CATEGORIES_LMNP, getCategorieByCode } from '../../engine/pcg';
import { generateId } from '../../engine/money';
import {
  Field,
  PageHeader,
  Panel,
  buttonPrimaryClass,
  inputClass,
} from '../ui/SectionPrimitives';

interface ReglesViewProps {
  regles: RegleCategorisation[];
  logements: Logement[];
  onSaveRegle: (regle: RegleCategorisation) => void;
  onToggleRegle: (id: string) => void;
  onDeleteRegle: (id: string) => void;
}

export function ReglesView({
  regles,
  logements,
  onSaveRegle,
  onToggleRegle,
  onDeleteRegle,
}: ReglesViewProps) {
  const [motCle, setMotCle] = useState('');
  const [type, setType] = useState<TypeMouvement>('depense');
  const [categorieCode, setCategorieCode] = useState('entretien_reparation');
  const [logementId, setLogementId] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!motCle.trim()) return;
    onSaveRegle({
      id: generateId('rule'),
      motCle: motCle.trim(),
      type,
      categorieCode,
      logementId: logementId || null,
      actif: true,
      priorite: regles.length + 1,
    });
    setMotCle('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Outils"
        title="Règles d’automatisation"
        description="Catégorisation automatique 100 % locale de vos relevés bancaires CSV/OFX/QIF par recherche de mots-clés dans le libellé."
      />

      <form onSubmit={handleSubmit}>
        <Panel title="Ajouter une règle par mot-clé">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Mot-clé contenu dans le libellé" htmlFor="reg-kw" required>
              <input
                id="reg-kw"
                type="text"
                value={motCle}
                onChange={(e) => setMotCle(e.target.value)}
                placeholder="Ex : syndic, airbnb, edf"
                className={inputClass}
              />
            </Field>
            <Field label="Sens" htmlFor="reg-type">
              <select
                id="reg-type"
                value={type}
                onChange={(e) => {
                  const next = e.target.value as TypeMouvement;
                  setType(next);
                  setCategorieCode(next === 'recette' ? 'loyer' : 'entretien_reparation');
                }}
                className={inputClass}
              >
                <option value="recette">Recette</option>
                <option value="depense">Dépense</option>
              </select>
            </Field>
            <div className="lg:col-span-2">
              <Field label="Catégorie comptable attribuée" htmlFor="reg-cat">
                <select
                  id="reg-cat"
                  value={categorieCode}
                  onChange={(e) => setCategorieCode(e.target.value)}
                  className={inputClass}
                >
                  {CATEGORIES_LMNP.filter((c) => c.type === type).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.comptePCG} — {c.libelle}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Logement" htmlFor="reg-log">
              <select
                id="reg-log"
                value={logementId}
                onChange={(e) => setLogementId(e.target.value)}
                className={inputClass}
              >
                <option value="">Commun</option>
                {logements.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nom}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="mt-4 flex justify-end">
            <button type="submit" className={buttonPrimaryClass}>
              <Plus className="h-4 w-4" />
              Ajouter la règle
            </button>
          </div>
        </Panel>
      </form>

      <Panel
        title={`Règles configurées (${regles.length})`}
        subtitle="Les règles actives sont appliquées par ordre de priorité lors de chaque import bancaire."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="w-16 py-2 pr-3 font-medium">Actif</th>
                <th className="py-2 pr-3 font-medium">Mot-clé</th>
                <th className="py-2 pr-3 font-medium">Sens</th>
                <th className="py-2 pr-3 font-medium">Catégorie & Compte PCG</th>
                <th className="py-2 pr-3 font-medium">Logement</th>
                <th className="py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {regles.map((r) => {
                const cat = getCategorieByCode(r.categorieCode);
                const logName = logements.find((l) => l.id === r.logementId)?.nom || 'Commun';
                return (
                  <tr key={r.id} className={!r.actif ? 'opacity-55' : 'hover:bg-slate-50'}>
                    <td className="py-2.5 pr-3">
                      <input
                        type="checkbox"
                        checked={r.actif}
                        onChange={() => onToggleRegle(r.id)}
                        aria-label={`Activer la règle ${r.motCle}`}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700"
                      />
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-slate-900">
                      {r.motCle}
                    </td>
                    <td className="py-2.5 pr-3 text-xs">
                      {r.type === 'recette' ? (
                        <span className="font-medium text-emerald-700">Recette</span>
                      ) : (
                        <span className="font-medium text-slate-700">Dépense</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-slate-700">
                      <span className="font-mono text-slate-500 tabular-nums">{cat.comptePCG}</span> ·{' '}
                      {cat.libelle}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-slate-600">{logName}</td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteRegle(r.id)}
                        aria-label={`Supprimer règle ${r.motCle}`}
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
    </div>
  );
}
