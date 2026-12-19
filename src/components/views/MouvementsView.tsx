import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Search,
  AlertTriangle,
  Check,
  Eye,
  Upload,
  X,
  Paperclip,
} from 'lucide-react';
import type { Immobilisation, Logement, Mouvement, TypeMouvement } from '../../types/lmnp';
import { CATEGORIES_LMNP, getCategorieByCode } from '../../engine/pcg';
import { formatDateFR, formatEurosFromCents, generateId, parseEurosToCents } from '../../engine/money';
import {
  computeMouvementHash,
  detectDuplicateMouvements,
  isAboveImmobilisationThreshold,
} from '../../engine/validation';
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

const ACCEPTED_ATTACHMENT_TYPES = 'application/pdf,image/png,image/jpeg,image/webp';

interface MouvementsViewProps {
  exerciceSelectionne: number;
  mouvements: Mouvement[];
  logements: Logement[];
  assujettiTVA: boolean;
  onSaveMouvement: (mvt: Mouvement, attachmentFile?: File) => Promise<void> | void;
  onDeleteMouvement: (id: string) => void;
  onConvertToImmobilisation: (mvt: Mouvement, immo: Immobilisation) => void;
  onAttachFile: (mvt: Mouvement, file: File) => Promise<void> | void;
  onViewAttachment: (mvt: Mouvement) => void;
  onRemoveAttachment: (mvt: Mouvement) => Promise<void> | void;
}

export function MouvementsView({
  exerciceSelectionne,
  mouvements,
  logements,
  assujettiTVA,
  onSaveMouvement,
  onDeleteMouvement,
  onConvertToImmobilisation,
  onAttachFile,
  onViewAttachment,
  onRemoveAttachment,
}: MouvementsViewProps) {
  const [filterType, setFilterType] = useState<'tous' | TypeMouvement>('tous');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Mouvement | null>(null);
  const [dragRowId, setDragRowId] = useState<string | null>(null);
  const [formDragOver, setFormDragOver] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const rowFileInputRef = useRef<HTMLInputElement>(null);
  const formFileInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetMvtRef = useRef<Mouvement | null>(null);

  const [type, setType] = useState<TypeMouvement>('recette');
  const [date, setDate] = useState(`${exerciceSelectionne}-01-15`);
  const [categorieCode, setCategorieCode] = useState('loyer');
  const [logementId, setLogementId] = useState(logements[0]?.id || '');
  const [libelle, setLibelle] = useState('');
  const [tiers, setTiers] = useState('');
  const [montant, setMontant] = useState('');
  const [pieceRef, setPieceRef] = useState('');
  const [estExploitant, setEstExploitant] = useState(false);

  const mouvementsEx = useMemo(
    () =>
      mouvements
        .filter((m) => m.exercice === exerciceSelectionne)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [mouvements, exerciceSelectionne]
  );

  const missingCount = useMemo(
    () => mouvementsEx.filter((m) => !m.attachmentPath).length,
    [mouvementsEx]
  );

  const duplicates = useMemo(() => detectDuplicateMouvements(mouvementsEx), [mouvementsEx]);
  const duplicateIds = useMemo(
    () => new Set(duplicates.flatMap((d) => d.ids)),
    [duplicates]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mouvementsEx.filter((m) => {
      if (filterType !== 'tous' && m.type !== filterType) return false;
      if (onlyMissing && m.attachmentPath) return false;
      if (!q) return true;
      const cat = getCategorieByCode(m.categorieCode);
      return (
        m.libelle.toLowerCase().includes(q) ||
        m.tiers.toLowerCase().includes(q) ||
        cat.libelle.toLowerCase().includes(q) ||
        cat.comptePCG.includes(q) ||
        (m.attachmentName || '').toLowerCase().includes(q) ||
        (m.pieceRef || '').toLowerCase().includes(q)
      );
    });
  }, [mouvementsEx, filterType, onlyMissing, search]);

  const totalRecettes = mouvementsEx
    .filter((m) => m.type === 'recette')
    .reduce((acc, m) => acc + m.montantCents, 0);
  const totalDepenses = mouvementsEx
    .filter((m) => m.type === 'depense')
    .reduce((acc, m) => acc + m.montantCents, 0);

  const handleTypeChange = (next: TypeMouvement) => {
    setType(next);
    setCategorieCode(next === 'recette' ? 'loyer' : 'copropriete');
  };

  const triggerRowUpload = (mvt: Mouvement) => {
    uploadTargetMvtRef.current = mvt;
    rowFileInputRef.current?.click();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const montantCents = parseEurosToCents(montant);
    if (!libelle.trim() || montantCents <= 0) return;
    const hashDoublon = computeMouvementHash(date, montantCents, libelle.trim(), type);
    const fileToAttach = pendingFile || undefined;
    void onSaveMouvement(
      {
        id: generateId('mvt'),
        exercice: exerciceSelectionne,
        logementId: logementId || null,
        date,
        type,
        categorieCode,
        libelle: libelle.trim(),
        tiers: tiers.trim(),
        montantCents,
        pieceRef: pieceRef.trim(),
        modePaiement: 'virement',
        source: 'manuel',
        hashDoublon,
        estPayeParExploitant: estExploitant,
      },
      fileToAttach
    );
    setLibelle('');
    setTiers('');
    setMontant('');
    setPieceRef('');
    setPendingFile(null);
    setShowForm(false);
  };

  const formMontantCents = parseEurosToCents(montant);
  const showSeuilAlert =
    type === 'depense' &&
    isAboveImmobilisationThreshold(formMontantCents, assujettiTVA) &&
    !['taxe_fonciere', 'cfe', 'copropriete', 'assurance_pno', 'gestion_honoraires', 'frais_acquisition_charges'].includes(
      categorieCode
    );

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={`Année fiscale ${exerciceSelectionne}`}
        title="Recettes & Dépenses"
        description="Journal de trésorerie synchronisé automatiquement avec le grand livre en partie double (comptes 706, 708, 606 à 661, 512 / 108)."
        actions={
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className={buttonPrimaryClass}
          >
            <Plus className="h-4 w-4" />
            {showForm ? 'Fermer le formulaire' : 'Ajouter un mouvement'}
          </button>
        }
      />

      {duplicates.length > 0 && (
        <InlineNotice
          tone="error"
          title={`${duplicates.length} doublon(s) détecté(s) sur l’exercice ${exerciceSelectionne}`}
        >
          Des lignes partagent la même date, le même montant et le même libellé. Supprimez les doublons surlignés avant d’éditer la liasse EFI.
        </InlineNotice>
      )}

      {showForm && (
        <form onSubmit={handleSubmit}>
          <Panel title="Nouvelle recette ou dépense">
            <div className="space-y-4">
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => handleTypeChange('recette')}
                  className={`rounded px-4 py-1.5 text-sm font-medium transition-colors ${
                    type === 'recette' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Recette (encaissement)
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('depense')}
                  className={`rounded px-4 py-1.5 text-sm font-medium transition-colors ${
                    type === 'depense' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Dépense (charge)
                </button>
              </div>

              {showSeuilAlert && (
                <InlineNotice
                  tone="warning"
                  title={`Rappel seuil d’immobilisation (≥ ${assujettiTVA ? '500 € HT' : '600 € TTC'})`}
                >
                  Pour un bien durable (meuble, électroménager, travaux d’agencement), enregistrez cet achat dans Dossier → Immobilisations afin de l’amortir correctement.
                </InlineNotice>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Date" htmlFor="mvt-date" required>
                  <input
                    id="mvt-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Montant (€)" htmlFor="mvt-mt" required>
                  <input
                    id="mvt-mt"
                    type="text"
                    inputMode="decimal"
                    value={montant}
                    onChange={(e) => setMontant(e.target.value)}
                    placeholder="Ex : 950,00"
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </Field>
                <div className="lg:col-span-2">
                  <Field label="Catégorie comptable (PCG)" htmlFor="mvt-cat" required>
                    <select
                      id="mvt-cat"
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
                <div className="lg:col-span-2">
                  <Field label="Libellé" htmlFor="mvt-lib" required>
                    <input
                      id="mvt-lib"
                      type="text"
                      value={libelle}
                      onChange={(e) => setLibelle(e.target.value)}
                      placeholder={
                        type === 'recette' ? 'Ex : Loyer janvier T2' : 'Ex : Appel de charges syndic T1'
                      }
                      className={inputClass}
                    />
                  </Field>
                </div>
                <Field label="Tiers / Fournisseur" htmlFor="mvt-tiers">
                  <input
                    id="mvt-tiers"
                    type="text"
                    value={tiers}
                    onChange={(e) => setTiers(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Logement" htmlFor="mvt-log">
                  <select
                    id="mvt-log"
                    value={logementId}
                    onChange={(e) => setLogementId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Commun à l’activité</option>
                    {logements.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.nom}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Référence pièce (FEC)" htmlFor="mvt-ref">
                  <input
                    id="mvt-ref"
                    type="text"
                    value={pieceRef}
                    onChange={(e) => setPieceRef(e.target.value)}
                    placeholder="Auto-remplie si fichier joint"
                    className={`${inputClass} font-mono`}
                  />
                </Field>
                <div className="sm:col-span-2 lg:col-span-3">
                  <span className="mb-1 block text-xs font-medium text-slate-700">
                    Pièce justificative (PDF, JPG, PNG, WEBP — optionnel)
                  </span>
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setFormDragOver(true);
                    }}
                    onDragLeave={() => setFormDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setFormDragOver(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) setPendingFile(file);
                    }}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed px-3.5 py-2.5 text-xs transition-colors ${
                      formDragOver
                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                        : 'border-slate-300 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <input
                      ref={formFileInputRef}
                      type="file"
                      accept={ACCEPTED_ATTACHMENT_TYPES}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setPendingFile(file);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                    {pendingFile ? (
                      <div className="flex min-w-0 items-center gap-2 font-medium text-emerald-800">
                        <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{pendingFile.name}</span>
                        <span className="font-normal text-slate-500">
                          (sera renommé automatiquement à l’enregistrement)
                        </span>
                      </div>
                    ) : (
                      <span>
                        Glissez-déposez une facture ou quittance ici, ou sélectionnez un fichier.
                      </span>
                    )}
                    <div className="flex shrink-0 items-center gap-2">
                      {pendingFile && (
                        <button
                          type="button"
                          onClick={() => setPendingFile(null)}
                          aria-label="Retirer le fichier sélectionné"
                          className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => formFileInputRef.current?.click()}
                        className={buttonSecondaryClass}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {pendingFile ? 'Changer' : 'Parcourir'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={estExploitant}
                    onChange={(e) => setEstExploitant(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  Payé / encaissé sur compte personnel (contrepartie 108 Exploitant au lieu de 512 Banque)
                </label>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingFile(null);
                      setShowForm(false);
                    }}
                    className={buttonSecondaryClass}
                  >
                    Annuler
                  </button>
                  <button type="submit" className={buttonPrimaryClass}>
                    <Check className="h-4 w-4" />
                    Enregistrer
                  </button>
                </div>
              </div>
            </div>
          </Panel>
        </form>
      )}

      {/* Input fichier caché pour l'attachement rapide sur chaque ligne */}
      <input
        ref={rowFileInputRef}
        type="file"
        accept={ACCEPTED_ATTACHMENT_TYPES}
        onChange={(e) => {
          const file = e.target.files?.[0];
          const target = uploadTargetMvtRef.current;
          if (file && target) void onAttachFile(target, file);
          uploadTargetMvtRef.current = null;
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Résumé + filtres */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Recettes {exerciceSelectionne}</p>
          <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
            {formatEurosFromCents(totalRecettes)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Dépenses {exerciceSelectionne}</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatEurosFromCents(totalDepenses)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Solde de trésorerie (hors emprunts)</p>
          <p className="mt-1 font-mono text-xl font-semibold text-blue-700 tabular-nums">
            {formatEurosFromCents(totalRecettes - totalDepenses)}
          </p>
        </div>
      </div>

      {mouvementsEx.length === 0 ? (
        <EmptyState
          title={`Aucun mouvement pour l’exercice ${exerciceSelectionne}`}
          description="Saisissez manuellement vos loyers et charges ou importez votre relevé bancaire (CSV/OFX/QIF) pour alimenter automatiquement la comptabilité."
          action={
            <button type="button" onClick={() => setShowForm(true)} className={buttonPrimaryClass}>
              <Plus className="h-4 w-4" />
              Saisir ma première écriture
            </button>
          }
        />
      ) : (
        <Panel
          title={`Écritures de l’exercice ${exerciceSelectionne} (${filtered.length})`}
          subtitle="Glissez-déposez un PDF ou une image directement sur une ligne pour y joindre le justificatif."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={onlyMissing}
                  onChange={(e) => setOnlyMissing(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600"
                />
                <span>Afficher uniquement les pièces manquantes</span>
                {missingCount > 0 && (
                  <span className="font-mono text-amber-800 tabular-nums">({missingCount})</span>
                )}
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  placeholder="Rechercher…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-44 rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs shrink-0">
                {(['tous', 'recette', 'depense'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFilterType(t)}
                    className={`rounded px-2.5 py-1 font-medium capitalize whitespace-nowrap ${
                      filterType === t
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t === 'tous' ? 'Tous' : t === 'recette' ? 'Recettes' : 'Dépenses'}
                  </button>
                ))}
              </div>
            </div>
          }
        >
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              {onlyMissing
                ? 'Toutes les écritures affichées disposent déjà d’une pièce justificative.'
                : 'Aucune écriture ne correspond à votre recherche.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 pr-3 font-medium">Libellé</th>
                    <th className="py-2 pr-3 font-medium">Catégorie & Compte</th>
                    <th className="py-2 pr-3 font-medium">Logement</th>
                    <th className="py-2 pr-3 font-medium">Justificatif</th>
                    <th className="py-2 pr-3 text-right font-medium">Montant</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((m) => {
                    const cat = getCategorieByCode(m.categorieCode);
                    const isDup = duplicateIds.has(m.id);
                    const isDragOver = dragRowId === m.id;
                    const logementName =
                      logements.find((l) => l.id === m.logementId)?.nom || 'Commun';
                    const warnSeuil =
                      m.type === 'depense' &&
                      !m.ignorerAlerteSeuil &&
                      !['taxe_fonciere', 'cfe', 'copropriete', 'assurance_pno', 'gestion_honoraires', 'frais_acquisition_charges'].includes(
                        m.categorieCode
                      ) &&
                      isAboveImmobilisationThreshold(m.montantCents, assujettiTVA);

                    return (
                      <tr
                        key={m.id}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragRowId !== m.id) setDragRowId(m.id);
                        }}
                        onDragLeave={() => {
                          if (dragRowId === m.id) setDragRowId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragRowId(null);
                          const file = e.dataTransfer.files?.[0];
                          if (file) void onAttachFile(m, file);
                        }}
                        className={
                          isDragOver
                            ? 'bg-blue-50 outline-2 -outline-offset-2 outline-dashed outline-blue-600'
                            : isDup
                            ? 'bg-red-50/50'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-2.5 pr-3 font-mono text-xs whitespace-nowrap tabular-nums">
                          {formatDateFR(m.date)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-slate-900">{m.libelle}</p>
                          <p className="text-xs text-slate-500">
                            {m.tiers || 'Sans tiers'} · {m.estPayeParExploitant ? '108 Exploitant' : '512 Banque'}
                            {isDup && (
                              <span className="ml-2 font-medium text-red-700">
                                Doublon potentiel
                              </span>
                            )}
                          </p>
                          {warnSeuil && (
                            <button
                              type="button"
                              onClick={() =>
                                onConvertToImmobilisation(m, {
                                  id: generateId('imm'),
                                  logementId: m.logementId || logements[0]?.id || '',
                                  libelle: m.libelle,
                                  categorie: 'mobilier',
                                  dateMiseEnService: m.date,
                                  montantCents: m.montantCents,
                                  dureeAns: 5,
                                  compteImmobilisation: '2184',
                                  compteAmortissement: '28184',
                                  fournisseur: m.tiers,
                                  pieceRef: m.pieceRef,
                                  attachmentPath: m.attachmentPath,
                                  attachmentName: m.attachmentName,
                                  amortissementsCumulesAnterieursCents: 0,
                                })
                              }
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 underline hover:text-amber-950"
                            >
                              <AlertTriangle className="h-3 w-3" />
                              ≥ {assujettiTVA ? '500 € HT' : '600 € TTC'} : basculer en immobilisation
                            </button>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-700">
                          <span className="font-mono text-slate-500 tabular-nums">{cat.comptePCG}</span>{' '}
                          · {cat.libelle}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-600">{logementName}</td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {m.attachmentPath ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onViewAttachment(m)}
                                title={m.attachmentName || m.attachmentPath}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50 hover:text-emerald-950 whitespace-nowrap"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                Voir
                              </button>
                              <button
                                type="button"
                                onClick={() => triggerRowUpload(m)}
                                title="Remplacer la pièce justificative"
                                aria-label={`Remplacer la pièce de ${m.libelle}`}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-700"
                              >
                                <Upload className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onRemoveAttachment(m)}
                                title="Retirer la pièce justificative"
                                aria-label={`Retirer la pièce de ${m.libelle}`}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-700"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => triggerRowUpload(m)}
                              title="Cliquer ou glisser-déposer un PDF/JPG/PNG sur cette ligne"
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50 hover:text-amber-950 whitespace-nowrap"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              Pièce manquante
                            </button>
                          )}
                        </td>
                        <td
                          className={`py-2.5 pr-3 text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                            m.type === 'recette' ? 'text-emerald-700' : 'text-slate-900'
                          }`}
                        >
                          {m.type === 'recette' ? '+' : '−'}
                          {formatEurosFromCents(m.montantCents)}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(m)}
                            aria-label={`Supprimer ${m.libelle}`}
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
          )}
        </Panel>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer ce mouvement ?"
        message={`L’écriture « ${deleteTarget?.libelle} » (${deleteTarget ? formatEurosFromCents(deleteTarget.montantCents) : ''}) sera retirée de la comptabilité et du FEC.`}
        confirmLabel="Supprimer"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteMouvement(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
