import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Check,
  AlertTriangle,
  Eye,
  Upload,
  X,
  Paperclip,
} from 'lucide-react';
import type {
  CategorieImmobilisation,
  Immobilisation,
  Logement,
} from '../../types/lmnp';
import { computeSingleDepreciationLine } from '../../engine/amortization';
import { formatDateFR, formatEurosFromCents, generateId, parseEurosToCents } from '../../engine/money';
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

interface ImmobilisationsViewProps {
  immobilisations: Immobilisation[];
  logements: Logement[];
  exerciceSelectionne: number;
  assujettiTVA: boolean;
  onSaveImmobilisation: (immo: Immobilisation, attachmentFile?: File) => Promise<void> | void;
  onDeleteImmobilisation: (id: string) => void;
  onAttachFile: (immo: Immobilisation, file: File) => Promise<void> | void;
  onViewAttachment: (immo: Immobilisation) => void;
  onRemoveAttachment: (immo: Immobilisation) => Promise<void> | void;
}

const CAT_CONFIG: Record<
  CategorieImmobilisation,
  { label: string; compteImmo: string; compteAmort: string; dureeDefaut: number }
> = {
  mobilier: { label: 'Mobilier & literie', compteImmo: '2184', compteAmort: '28184', dureeDefaut: 7 },
  electromenager: { label: 'Électroménager', compteImmo: '2184', compteAmort: '28184', dureeDefaut: 5 },
  travaux_agencement: { label: 'Travaux & agencements', compteImmo: '2135', compteAmort: '28135', dureeDefaut: 10 },
  materiel_informatique: { label: 'Matériel informatique', compteImmo: '2183', compteAmort: '28183', dureeDefaut: 3 },
  autre: { label: 'Autre équipement durable', compteImmo: '2184', compteAmort: '28184', dureeDefaut: 5 },
};

export function ImmobilisationsView({
  immobilisations,
  logements,
  exerciceSelectionne,
  assujettiTVA,
  onSaveImmobilisation,
  onDeleteImmobilisation,
  onAttachFile,
  onViewAttachment,
  onRemoveAttachment,
}: ImmobilisationsViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Immobilisation | null>(null);
  const [dragRowId, setDragRowId] = useState<string | null>(null);
  const [formDragOver, setFormDragOver] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const rowFileInputRef = useRef<HTMLInputElement>(null);
  const formFileInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetImmoRef = useRef<Immobilisation | null>(null);

  const [libelle, setLibelle] = useState('');
  const [categorie, setCategorie] = useState<CategorieImmobilisation>('mobilier');
  const [logementId, setLogementId] = useState(logements[0]?.id || '');
  const [dateService, setDateService] = useState(`${exerciceSelectionne}-01-15`);
  const [montant, setMontant] = useState('');
  const [dureeAns, setDureeAns] = useState('7');
  const [fournisseur, setFournisseur] = useState('');
  const [pieceRef, setPieceRef] = useState('');

  const missingCount = useMemo(
    () => immobilisations.filter((i) => !i.attachmentPath).length,
    [immobilisations]
  );

  const filteredImmos = useMemo(
    () => (onlyMissing ? immobilisations.filter((i) => !i.attachmentPath) : immobilisations),
    [immobilisations, onlyMissing]
  );

  const handleCategorieChange = (cat: CategorieImmobilisation) => {
    setCategorie(cat);
    setDureeAns(String(CAT_CONFIG[cat].dureeDefaut));
  };

  const triggerRowUpload = (immo: Immobilisation) => {
    uploadTargetImmoRef.current = immo;
    rowFileInputRef.current?.click();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const montantCents = parseEurosToCents(montant);
    const dur = Number(dureeAns);
    if (!libelle.trim() || montantCents <= 0 || dur <= 0) return;
    const cfg = CAT_CONFIG[categorie];
    const fileToAttach = pendingFile || undefined;
    void onSaveImmobilisation(
      {
        id: generateId('imm'),
        logementId: logementId || logements[0]?.id || '',
        libelle: libelle.trim(),
        categorie,
        dateMiseEnService: dateService,
        montantCents,
        dureeAns: dur,
        compteImmobilisation: cfg.compteImmo,
        compteAmortissement: cfg.compteAmort,
        fournisseur: fournisseur.trim(),
        pieceRef: pieceRef.trim(),
        amortissementsCumulesAnterieursCents: 0,
      },
      fileToAttach
    );
    setShowForm(false);
    setLibelle('');
    setMontant('');
    setFournisseur('');
    setPieceRef('');
    setPendingFile(null);
  };

  const totalBrut = immobilisations.reduce((acc, i) => acc + i.montantCents, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Dossier"
        title="Immobilisations (mobilier & travaux)"
        description={`Tout achat durable dépassant ${
          assujettiTVA ? '500 € HT' : '600 € TTC'
        } doit être immobilisé et amorti selon sa durée d’usage plutôt que passé en charge immédiate.`}
        actions={
          !showForm && (
            <button type="button" onClick={() => setShowForm(true)} className={buttonPrimaryClass}>
              <Plus className="h-4 w-4" />
              Ajouter une immobilisation
            </button>
          )
        }
      />

      <InlineNotice tone="info" title="Seuil fiscal d’immobilisation">
        En LMNP en franchise en base de TVA, retenez le repère pratique de <strong>600 € TTC</strong> (500 € HT si assujetti à TVA) par bien unitaire durable (canapé, cuisine équipée, électroménager, travaux d’agencement).
      </InlineNotice>

      {showForm && (
        <form onSubmit={handleSubmit}>
          <Panel title="Nouvelle immobilisation corporelle">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Désignation" htmlFor="im-lib" required>
                <input
                  id="im-lib"
                  type="text"
                  value={libelle}
                  onChange={(e) => setLibelle(e.target.value)}
                  placeholder="Ex : Canapé convertible"
                  className={inputClass}
                />
              </Field>
              <Field label="Catégorie comptable" htmlFor="im-cat">
                <select
                  id="im-cat"
                  value={categorie}
                  onChange={(e) => handleCategorieChange(e.target.value as CategorieImmobilisation)}
                  className={inputClass}
                >
                  {Object.entries(CAT_CONFIG).map(([key, cfg]) => (
                    <option key={key} value={key}>
                      {cfg.label} ({cfg.compteImmo})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Logement rattaché" htmlFor="im-log">
                <select
                  id="im-log"
                  value={logementId}
                  onChange={(e) => setLogementId(e.target.value)}
                  className={inputClass}
                >
                  {logements.length === 0 && <option value="">Commun / non affecté</option>}
                  {logements.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nom}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={assujettiTVA ? 'Montant HT (€)' : 'Montant TTC (€)'} htmlFor="im-mt" required>
                <input
                  id="im-mt"
                  type="text"
                  inputMode="decimal"
                  value={montant}
                  onChange={(e) => setMontant(e.target.value)}
                  placeholder="Ex : 1200,00"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Date de mise en service" htmlFor="im-date" required>
                <input
                  id="im-date"
                  type="date"
                  value={dateService}
                  onChange={(e) => setDateService(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Durée d’amortissement (ans)" htmlFor="im-dur" required>
                <input
                  id="im-dur"
                  type="number"
                  min={1}
                  max={50}
                  value={dureeAns}
                  onChange={(e) => setDureeAns(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Fournisseur" htmlFor="im-four">
                <input
                  id="im-four"
                  type="text"
                  value={fournisseur}
                  onChange={(e) => setFournisseur(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Référence facture" htmlFor="im-ref">
                <input
                  id="im-ref"
                  type="text"
                  value={pieceRef}
                  onChange={(e) => setPieceRef(e.target.value)}
                  placeholder="Auto-remplie si fichier joint"
                  className={`${inputClass} font-mono`}
                />
              </Field>
              <div className="sm:col-span-2 lg:col-span-3">
                <span className="mb-1 block text-xs font-medium text-slate-700">
                  Facture / justificatif d’acquisition (PDF, JPG, PNG, WEBP — optionnel)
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
                      Glissez-déposez la facture d’achat ici, ou sélectionnez un fichier.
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
            <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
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
                Enregistrer l’immobilisation
              </button>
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
          const target = uploadTargetImmoRef.current;
          if (file && target) void onAttachFile(target, file);
          uploadTargetImmoRef.current = null;
          e.target.value = '';
        }}
        className="hidden"
      />

      {immobilisations.length === 0 && !showForm ? (
        <EmptyState
          title="Aucune immobilisation mobilière ou de travaux"
          description="Enregistrez ici le mobilier, l’électroménager et les travaux amortissables acquis séparément du bien immobilier."
          action={
            <button type="button" onClick={() => setShowForm(true)} className={buttonPrimaryClass}>
              <Plus className="h-4 w-4" />
              Ajouter une immobilisation
            </button>
          }
        />
      ) : (
        <Panel
          title={`Registre des immobilisations (${filteredImmos.length})`}
          subtitle={`Valeur brute totale : ${formatEurosFromCents(totalBrut)} · Glissez-déposez un fichier sur une ligne pour le joindre.`}
          actions={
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
          }
        >
          {filteredImmos.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              Toutes les immobilisations disposent déjà d’une pièce justificative.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Désignation</th>
                    <th className="py-2 pr-3 font-medium">Compte</th>
                    <th className="py-2 pr-3 font-medium">Mise en service</th>
                    <th className="py-2 pr-3 font-medium">Justificatif</th>
                    <th className="py-2 pr-3 text-right font-medium">Valeur brute</th>
                    <th className="py-2 pr-3 text-right font-medium">Durée</th>
                    <th className="py-2 pr-3 text-right font-medium">Dotation {exerciceSelectionne}</th>
                    <th className="py-2 pr-3 text-right font-medium">VNC fin</th>
                    <th className="py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredImmos.map((im) => {
                    const isDragOver = dragRowId === im.id;
                    const line = computeSingleDepreciationLine({
                      id: im.id,
                      origine: 'immobilisation',
                      logementId: im.logementId,
                      libelle: im.libelle,
                      compteImmobilisation: im.compteImmobilisation,
                      compteAmortissement: im.compteAmortissement,
                      baseCents: im.montantCents,
                      dureeAns: im.dureeAns,
                      dateDebut: im.dateMiseEnService,
                      exercice: exerciceSelectionne,
                      cumulAnterieurSaisiCents: im.amortissementsCumulesAnterieursCents,
                      amortissable: true,
                    });
                    return (
                      <tr
                        key={im.id}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragRowId !== im.id) setDragRowId(im.id);
                        }}
                        onDragLeave={() => {
                          if (dragRowId === im.id) setDragRowId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragRowId(null);
                          const file = e.dataTransfer.files?.[0];
                          if (file) void onAttachFile(im, file);
                        }}
                        className={
                          isDragOver
                            ? 'bg-blue-50 outline-2 -outline-offset-2 outline-dashed outline-blue-600'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-slate-900">{im.libelle}</p>
                          <p className="text-xs text-slate-500">
                            {CAT_CONFIG[im.categorie].label}
                            {im.fournisseur ? ` · ${im.fournisseur}` : ''}
                          </p>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-xs text-slate-500 tabular-nums">
                          {im.compteImmobilisation}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-xs whitespace-nowrap tabular-nums">
                          {formatDateFR(im.dateMiseEnService)}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {im.attachmentPath ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onViewAttachment(im)}
                                title={im.attachmentName || im.attachmentPath}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50 hover:text-emerald-950 whitespace-nowrap"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                Voir
                              </button>
                              <button
                                type="button"
                                onClick={() => triggerRowUpload(im)}
                                title="Remplacer la facture"
                                aria-label={`Remplacer la pièce de ${im.libelle}`}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-700"
                              >
                                <Upload className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onRemoveAttachment(im)}
                                title="Retirer la facture"
                                aria-label={`Retirer la pièce de ${im.libelle}`}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-700"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => triggerRowUpload(im)}
                              title="Cliquer ou glisser-déposer une facture sur cette ligne"
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50 hover:text-amber-950 whitespace-nowrap"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              Pièce manquante
                            </button>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono whitespace-nowrap tabular-nums">
                          {formatEurosFromCents(im.montantCents)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-xs whitespace-nowrap tabular-nums">
                          {im.dureeAns} ans
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-medium text-blue-700 whitespace-nowrap tabular-nums">
                          {line ? formatEurosFromCents(line.dotationRetenueCents) : '0,00 €'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-700 whitespace-nowrap tabular-nums">
                          {line ? formatEurosFromCents(line.vncFinCents) : formatEurosFromCents(im.montantCents)}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(im)}
                            aria-label={`Supprimer ${im.libelle}`}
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
        title="Supprimer cette immobilisation ?"
        message={`L’immobilisation « ${deleteTarget?.libelle} » sera retirée du registre et du plan d’amortissement.`}
        confirmLabel="Supprimer"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteImmobilisation(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
