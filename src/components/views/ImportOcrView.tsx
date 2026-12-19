import React, { useState, useRef } from 'react';
import { Upload, ScanText, Check, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import type {
  Immobilisation,
  Logement,
  Mouvement,
  RegleCategorisation,
} from '../../types/lmnp';
import { parseBankStatement, type ParsedBankLine } from '../../utils/automation/bankImport';
import { runLocalInvoiceOcr, type OcrExtractionResult } from '../../utils/automation/ocrInvoice';
import { CATEGORIES_LMNP } from '../../engine/pcg';
import { formatDateFR, formatEurosFromCents, generateId, parseEurosToCents } from '../../engine/money';
import { isAboveImmobilisationThreshold } from '../../engine/validation';
import {
  Field,
  InlineNotice,
  PageHeader,
  Panel,
  buttonPrimaryClass,
  buttonSecondaryClass,
  inputClass,
} from '../ui/SectionPrimitives';

interface ImportOcrViewProps {
  exerciceSelectionne: number;
  logements: Logement[];
  existingMouvements: Mouvement[];
  regles: RegleCategorisation[];
  assujettiTVA: boolean;
  onImportMouvements: (nouveaux: Mouvement[]) => void;
  onCreateImmobilisationFromOcr: (immo: Immobilisation) => void;
}

export function ImportOcrView({
  exerciceSelectionne,
  logements,
  existingMouvements,
  regles,
  assujettiTVA,
  onImportMouvements,
  onCreateImmobilisationFromOcr,
}: ImportOcrViewProps) {
  const [activeTab, setActiveTab] = useState<'releve' | 'ocr'>('releve');

  // --- Import CSV / OFX / QIF ---
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [parsedLines, setParsedLines] = useState<ParsedBankLine[]>([]);
  const [importFilename, setImportFilename] = useState('');
  const [importFeedback, setImportFeedback] = useState('');

  const handleBankFile = async (file: File) => {
    setImportFeedback('');
    const text = await file.text();
    const lines = parseBankStatement(file.name, text, existingMouvements, regles);
    setImportFilename(file.name);
    setParsedLines(lines);
    if (lines.length === 0) {
      setImportFeedback('Aucune transaction exploitable détectée dans ce fichier. Vérifiez le format (CSV, OFX ou QIF).');
    }
  };

  const handleValidateImport = () => {
    const selected = parsedLines.filter((l) => l.selectionne);
    if (selected.length === 0) return;

    const nouveaux: Mouvement[] = selected.map((l) => ({
      id: generateId('mvt'),
      exercice: Number(l.date.slice(0, 4)) || exerciceSelectionne,
      logementId: l.logementId,
      date: l.date,
      type: l.type,
      categorieCode: l.categorieCode,
      libelle: l.libelle,
      tiers: l.tiers,
      montantCents: l.montantCents,
      pieceRef: '',
      modePaiement: 'virement',
      source: l.formatSource,
      hashDoublon: l.hashDoublon,
    }));

    onImportMouvements(nouveaux);
    setImportFeedback(`${nouveaux.length} écriture(s) importée(s) et catégorisée(s) avec succès.`);
    setParsedLines([]);
    setImportFilename('');
  };

  // --- OCR local Tesseract.js ---
  const ocrInputRef = useRef<HTMLInputElement>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState('');
  const [ocrError, setOcrError] = useState('');
  const [ocrResult, setOcrResult] = useState<OcrExtractionResult | null>(null);

  const [ocrDate, setOcrDate] = useState(`${exerciceSelectionne}-01-15`);
  const [ocrFournisseur, setOcrFournisseur] = useState('');
  const [ocrMontant, setOcrMontant] = useState('');
  const [ocrCategorie, setOcrCategorie] = useState('entretien_reparation');
  const [ocrFeedback, setOcrFeedback] = useState('');

  const handleOcrFile = async (file: File) => {
    setOcrError('');
    setOcrFeedback('');
    setOcrResult(null);
    setOcrLoading(true);
    setOcrProgress(0);
    try {
      const res = await runLocalInvoiceOcr(
        file,
        (pct, status) => {
          setOcrProgress(pct);
          setOcrStatus(status);
        },
        assujettiTVA
      );
      setOcrResult(res);
      setOcrDate(res.dateIso);
      setOcrFournisseur(res.fournisseur);
      setOcrMontant(
        res.montantCents > 0 ? (res.montantCents / 100).toFixed(2).replace('.', ',') : ''
      );
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Erreur lors de la lecture OCR locale.');
    } finally {
      setOcrLoading(false);
    }
  };

  const ocrMontantCents = parseEurosToCents(ocrMontant);
  const ocrSeuilAlerte = isAboveImmobilisationThreshold(ocrMontantCents, assujettiTVA);

  const handleOcrToDepense = () => {
    if (ocrMontantCents <= 0) return;
    const mvt: Mouvement = {
      id: generateId('mvt'),
      exercice: Number(ocrDate.slice(0, 4)) || exerciceSelectionne,
      logementId: logements[0]?.id || null,
      date: ocrDate,
      type: 'depense',
      categorieCode: ocrCategorie,
      libelle: `Facture ${ocrFournisseur || 'fournisseur'}`.trim(),
      tiers: ocrFournisseur.trim(),
      montantCents: ocrMontantCents,
      pieceRef: '',
      modePaiement: 'cb',
      source: 'ocr_facture',
    };
    onImportMouvements([mvt]);
    setOcrFeedback('Dépense enregistrée dans votre journal comptable.');
    setOcrResult(null);
    setOcrMontant('');
    setOcrFournisseur('');
  };

  const handleOcrToImmo = () => {
    if (ocrMontantCents <= 0) return;
    onCreateImmobilisationFromOcr({
      id: generateId('imm'),
      logementId: logements[0]?.id || '',
      libelle: ocrFournisseur.trim() || 'Équipement (OCR)',
      categorie: 'mobilier',
      dateMiseEnService: ocrDate,
      montantCents: ocrMontantCents,
      dureeAns: 5,
      compteImmobilisation: '2184',
      compteAmortissement: '28184',
      fournisseur: ocrFournisseur.trim(),
      pieceRef: '',
      amortissementsCumulesAnterieursCents: 0,
    });
    setOcrFeedback('Bien créé directement dans le registre des immobilisations (amortissable sur 5 ans, modifiable).');
    setOcrResult(null);
    setOcrMontant('');
    setOcrFournisseur('');
  };

  const nbSelected = parsedLines.filter((l) => l.selectionne).length;
  const nbDoublons = parsedLines.filter((l) => l.estDoublon).length;

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={`Année fiscale ${exerciceSelectionne}`}
        title="Import bancaire & OCR local"
        description="Traitez vos relevés CSV/OFX/QIF et vos factures en 100 % local sans synchronisation cloud."
      />

      {/* Onglets */}
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'releve'}
          onClick={() => setActiveTab('releve')}
          className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === 'releve'
              ? 'bg-blue-700 text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" />
          Relevé bancaire (CSV / OFX / QIF)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ocr'}
          onClick={() => setActiveTab('ocr')}
          className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === 'ocr'
              ? 'bg-blue-700 text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <ScanText className="h-4 w-4" />
          OCR Facture (Tesseract.js)
        </button>
      </div>

      {activeTab === 'releve' && (
        <div className="space-y-5">
          {importFeedback && (
            <InlineNotice tone={importFeedback.includes('succès') ? 'success' : 'warning'}>
              {importFeedback}
            </InlineNotice>
          )}

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleBankFile(file);
            }}
            className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors ${
              dragOver
                ? 'border-blue-600 bg-blue-50/50'
                : 'border-slate-300 bg-white hover:border-slate-400'
            }`}
          >
            <Upload className="h-8 w-8 text-slate-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              Glissez-déposez un relevé CSV, OFX ou QIF
            </h2>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Analyse locale immédiate : détection automatique du séparateur (; ou ,), repérage des doublons et pré-catégorisation selon vos {regles.filter((r) => r.actif).length} règles actives.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.ofx,.qfx,.qif,.txt"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleBankFile(file);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`mt-5 ${buttonSecondaryClass}`}
            >
              Parcourir un fichier local
            </button>
          </div>

          {parsedLines.length > 0 && (
            <Panel
              title={`Prévisualisation : ${importFilename}`}
              subtitle={`${parsedLines.length} ligne(s) détectée(s) · ${nbDoublons} doublon(s) ignoré(s) par défaut · ${nbSelected} sélectionnée(s)`}
              actions={
                <button
                  type="button"
                  disabled={nbSelected === 0}
                  onClick={handleValidateImport}
                  className={buttonPrimaryClass}
                >
                  <Check className="h-4 w-4" />
                  Importer {nbSelected} écriture(s)
                </button>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-2 font-medium">Importer</th>
                      <th className="py-2 pr-3 font-medium">Date</th>
                      <th className="py-2 pr-3 font-medium">Libellé bancaire</th>
                      <th className="py-2 pr-3 font-medium">Catégorie détectée</th>
                      <th className="py-2 pr-3 font-medium">Logement</th>
                      <th className="py-2 text-right font-medium">Montant</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedLines.map((line, idx) => {
                      const cats = CATEGORIES_LMNP.filter((c) => c.type === line.type);
                      return (
                        <tr
                          key={line.tempId}
                          className={line.estDoublon ? 'bg-amber-50/50 opacity-80' : 'hover:bg-slate-50'}
                        >
                          <td className="py-2 pr-2">
                            <input
                              type="checkbox"
                              checked={line.selectionne}
                              onChange={(e) =>
                                setParsedLines((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, selectionne: e.target.checked } : x
                                  )
                                )
                              }
                              aria-label={`Sélectionner ${line.libelle}`}
                              className="h-4 w-4 rounded border-slate-300 text-blue-700"
                            />
                          </td>
                          <td className="py-2 pr-3 font-mono whitespace-nowrap tabular-nums">
                            {formatDateFR(line.date)}
                          </td>
                          <td className="py-2 pr-3">
                            <p className="font-medium text-slate-900">{line.libelle}</p>
                            {line.estDoublon ? (
                              <p className="text-[11px] font-medium text-amber-800">
                                Doublon déjà présent
                              </p>
                            ) : line.regleAppliquee ? (
                              <p className="text-[11px] text-emerald-700">
                                Règle « {line.regleAppliquee} »
                              </p>
                            ) : null}
                          </td>
                          <td className="py-2 pr-3">
                            <select
                              value={line.categorieCode}
                              onChange={(e) =>
                                setParsedLines((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, categorieCode: e.target.value } : x
                                  )
                                )
                              }
                              className="max-w-[210px] rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              {cats.map((c) => (
                                <option key={c.code} value={c.code}>
                                  {c.libelle}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 pr-3">
                            <select
                              value={line.logementId || ''}
                              onChange={(e) =>
                                setParsedLines((prev) =>
                                  prev.map((x, i) =>
                                    i === idx
                                      ? { ...x, logementId: e.target.value || null }
                                      : x
                                  )
                                )
                              }
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              <option value="">Commun</option>
                              {logements.map((l) => (
                                <option key={l.id} value={l.id}>
                                  {l.nom}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td
                            className={`py-2 text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                              line.type === 'recette' ? 'text-emerald-700' : 'text-slate-900'
                            }`}
                          >
                            {line.type === 'recette' ? '+' : '−'}
                            {formatEurosFromCents(line.montantCents)}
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
      )}

      {activeTab === 'ocr' && (
        <div className="space-y-5">
          {ocrFeedback && <InlineNotice tone="success">{ocrFeedback}</InlineNotice>}
          {ocrError && <InlineNotice tone="error">{ocrError}</InlineNotice>}

          <Panel
            title="Extraction locale de facture (Tesseract.js)"
            subtitle="Aucune image ne quitte votre ordinateur. Déposez une photo ou capture JPG/PNG."
          >
            <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50/50 px-6 py-10 text-center">
              <ScanText className="h-7 w-7 text-slate-400" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-slate-900">
                Déposez une image de facture (PNG, JPG, WEBP)
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Extraction automatique de la date, du fournisseur et du montant TTC.
              </p>
              <input
                ref={ocrInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleOcrFile(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={ocrLoading}
                onClick={() => ocrInputRef.current?.click()}
                className={`mt-4 ${buttonSecondaryClass}`}
              >
                {ocrLoading ? 'Analyse en cours…' : 'Choisir une image de facture'}
              </button>

              {ocrLoading && (
                <div className="mt-5 w-full max-w-sm">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full bg-blue-700 transition-all duration-200"
                      style={{ width: `${ocrProgress}%` }}
                    />
                  </div>
                  <p className="mt-1.5 font-mono text-xs text-slate-600 tabular-nums">
                    {ocrProgress} % · {ocrStatus}
                  </p>
                </div>
              )}
            </div>

            {ocrResult && (
              <div className="mt-6 space-y-4 border-t border-slate-100 pt-5">
                {ocrSeuilAlerte && (
                  <InlineNotice
                    tone="warning"
                    title={`Seuil d’immobilisation dépassé (≥ ${assujettiTVA ? '500 € HT' : '600 € TTC'})`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      S’il s’agit d’un bien durable (mobilier, électroménager, travaux), cliquez sur « Créer comme immobilisation ».
                    </span>
                  </InlineNotice>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Date détectée" htmlFor="ocr-date">
                    <input
                      id="ocr-date"
                      type="date"
                      value={ocrDate}
                      onChange={(e) => setOcrDate(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Fournisseur détecté" htmlFor="ocr-four">
                    <input
                      id="ocr-four"
                      type="text"
                      value={ocrFournisseur}
                      onChange={(e) => setOcrFournisseur(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Montant TTC détecté (€)" htmlFor="ocr-mt">
                    <input
                      id="ocr-mt"
                      type="text"
                      inputMode="decimal"
                      value={ocrMontant}
                      onChange={(e) => setOcrMontant(e.target.value)}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </Field>
                  <Field label="Catégorie si dépense" htmlFor="ocr-cat">
                    <select
                      id="ocr-cat"
                      value={ocrCategorie}
                      onChange={(e) => setOcrCategorie(e.target.value)}
                      className={inputClass}
                    >
                      {CATEGORIES_LMNP.filter((c) => c.type === 'depense').map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.libelle}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5">
                  <button type="button" onClick={handleOcrToImmo} className={buttonSecondaryClass}>
                    Créer comme immobilisation
                  </button>
                  <button type="button" onClick={handleOcrToDepense} className={buttonPrimaryClass}>
                    Enregistrer en dépense
                  </button>
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
