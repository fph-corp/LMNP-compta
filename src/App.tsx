import React, { useEffect, useMemo, useState } from 'react';
import { Menu } from 'lucide-react';
import type {
  EntiteFiscale,
  EtatApplication,
  Immobilisation,
  Logement,
  Mouvement,
  RouteId,
} from './types/lmnp';
import {
  buildLiasseFormulaires,
  computeBalanceSheet,
  computeFiscalResult,
  runCoherenceChecks,
} from './engine/accounting';
import { closeYearAndRollover } from './engine/rollover';
import { createEmptyState } from './engine/emptyState';
import { isTauriRuntime, loadAppState, saveAppState } from './utils/storage';
import { deleteAttachmentFile, saveAttachmentFile } from './utils/attachments';
import {
  checkForAppUpdate,
  loadUpdaterPrefs,
  saveUpdaterPrefs,
  type AvailableUpdateInfo,
  type UpdateCheckResult,
  type UpdaterPrefs,
} from './utils/updater';
import { Sidebar } from './components/Sidebar';
import { OnboardingWizard } from './components/OnboardingWizard';
import {
  AttachmentViewerDrawer,
  type ActiveAttachmentView,
} from './components/AttachmentViewerDrawer';
import { UpdateModal } from './components/UpdateModal';
import { AccueilView } from './components/views/AccueilView';
import { ActiviteView } from './components/views/ActiviteView';
import { LogementsView } from './components/views/LogementsView';
import { EmpruntsView } from './components/views/EmpruntsView';
import { ImmobilisationsView } from './components/views/ImmobilisationsView';
import { ImportOcrView } from './components/views/ImportOcrView';
import { MouvementsView } from './components/views/MouvementsView';
import { UsagesPersoView } from './components/views/UsagesPersoView';
import { LiasseEfiView } from './components/views/LiasseEfiView';
import { ReglesView } from './components/views/ReglesView';
import { AideGuideView } from './components/views/AideGuideView';
import { SauvegardesExportsView } from './components/views/SauvegardesExportsView';

export default function App() {
  const [state, setState] = useState<EtatApplication | null>(null);
  const [activeRoute, setActiveRoute] = useState<RouteId>('accueil');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [viewerTarget, setViewerTarget] = useState<{
    kind: 'mouvement' | 'immobilisation';
    id: string;
  } | null>(null);
  const [updaterPrefs, setUpdaterPrefs] = useState<UpdaterPrefs>(() => loadUpdaterPrefs());
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [lastUpdateResult, setLastUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdateInfo | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  // Chargement initial local (Tauri disque ou localStorage) — base strictement vierge au 1er lancement
  useEffect(() => {
    const autostart =
      new URLSearchParams(window.location.search).get('autostart') === '1';
    void loadAppState().then((loaded) => {
      if (autostart && !loaded.onboardingTermine) {
        setState({ ...loaded, onboardingTermine: true });
      } else {
        setState(loaded);
      }
    });
  }, []);

  // Vérification silencieuse des MAJ au démarrage (Desktop Tauri uniquement ; jamais de téléchargement sans validation)
  useEffect(() => {
    if (!isTauriRuntime() || !updaterPrefs.autoCheck) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void checkForAppUpdate().then((res) => {
        if (!active) return;
        setLastUpdateResult(res);
        setUpdaterPrefs(loadUpdaterPrefs());
        if (res.status === 'available' && res.update) {
          setAvailableUpdate(res.update);
          setUpdateModalOpen(true);
        }
      });
    }, 1500);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sauvegarde automatique locale à chaque modification
  useEffect(() => {
    if (!state) return;
    void saveAppState(state);
  }, [state]);

  // Moteur comptable & fiscal déterministe (recalculé instantanément)
  const computed = useMemo(() => {
    if (!state) return null;
    const ex = state.exerciceSelectionne;
    const fiscal = computeFiscalResult(state, ex);
    const bilan = computeBalanceSheet(state, ex);
    const controles = runCoherenceChecks(state, ex, fiscal, bilan);
    const formulaires = buildLiasseFormulaires(state, fiscal, bilan);
    const nbBloquants = controles.filter((c) => c.severite === 'bloquant').length;
    return { fiscal, bilan, controles, formulaires, nbBloquants };
  }, [state]);

  if (!state || !computed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] text-sm text-slate-500">
        Chargement de votre base locale…
      </div>
    );
  }

  // Assistant de premier lancement si dossier vierge non configuré
  if (!state.onboardingTermine) {
    return (
      <OnboardingWizard
        defaultYear={state.exerciceSelectionne}
        onSkipToEmpty={() =>
          setState((prev) => (prev ? { ...prev, onboardingTermine: true } : prev))
        }
        onComplete={({ entite, logement, exerciceSelectionne }) =>
          setState((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              onboardingTermine: true,
              exerciceSelectionne,
              exercicesOuverts: Array.from(
                new Set([...prev.exercicesOuverts, exerciceSelectionne])
              ).sort((a, b) => a - b),
              entite,
              logements: logement ? [logement] : [],
            };
          })
        }
      />
    );
  }

  const updateState = (updater: (prev: EtatApplication) => EtatApplication) => {
    setState((prev) => (prev ? updater(prev) : prev));
  };

  const handleSaveEntite = (entite: EntiteFiscale) => {
    updateState((prev) => ({ ...prev, entite }));
  };

  const handleSaveLogement = (logement: Logement) => {
    updateState((prev) => {
      const exists = prev.logements.some((l) => l.id === logement.id);
      return {
        ...prev,
        logements: exists
          ? prev.logements.map((l) => (l.id === logement.id ? logement : l))
          : [...prev.logements, logement],
      };
    });
  };

  const handleToggleDeclare = (year: number) => {
    updateState((prev) => ({
      ...prev,
      statutDeclareParExercice: {
        ...prev.statutDeclareParExercice,
        [year]: !prev.statutDeclareParExercice[year],
      },
    }));
  };

  const handleConvertMouvementToImmo = (mvt: Mouvement, immo: Immobilisation) => {
    updateState((prev) => ({
      ...prev,
      mouvements: prev.mouvements.filter((x) => x.id !== mvt.id),
      immobilisations: [...prev.immobilisations, immo],
    }));
    setActiveRoute('immobilisations');
  };

  const collectExistingPaths = (s: EtatApplication): string[] => {
    const paths: string[] = [];
    for (const m of s.mouvements) {
      if (m.attachmentPath) paths.push(m.attachmentPath);
    }
    for (const im of s.immobilisations) {
      if (im.attachmentPath) paths.push(im.attachmentPath);
    }
    return paths;
  };

  const handleAttachToMouvement = async (mvt: Mouvement, file: File) => {
    const prevPath = mvt.attachmentPath;
    const saved = await saveAttachmentFile({
      file,
      dateIso: mvt.date,
      supplier: mvt.tiers || mvt.libelle,
      montantCents: mvt.montantCents,
      existingPaths: collectExistingPaths(state).filter((p) => p !== prevPath),
    });
    if (prevPath && prevPath !== saved.attachmentPath) {
      await deleteAttachmentFile(prevPath);
    }
    updateState((prev) => ({
      ...prev,
      mouvements: prev.mouvements.map((m) =>
        m.id === mvt.id
          ? {
              ...m,
              attachmentPath: saved.attachmentPath,
              attachmentName: saved.attachmentName,
              pieceRef: m.pieceRef || saved.pieceRef,
            }
          : m
      ),
    }));
  };

  const handleRemoveAttachmentFromMouvement = async (mvt: Mouvement) => {
    if (mvt.attachmentPath) {
      await deleteAttachmentFile(mvt.attachmentPath);
    }
    const autoRef = mvt.attachmentName?.replace(/\.[^.]+$/, '');
    updateState((prev) => ({
      ...prev,
      mouvements: prev.mouvements.map((m) =>
        m.id === mvt.id
          ? {
              ...m,
              attachmentPath: undefined,
              attachmentName: undefined,
              pieceRef: autoRef && m.pieceRef === autoRef ? '' : m.pieceRef,
            }
          : m
      ),
    }));
    if (viewerTarget?.kind === 'mouvement' && viewerTarget.id === mvt.id) {
      setViewerTarget(null);
    }
  };

  const handleAttachToImmobilisation = async (immo: Immobilisation, file: File) => {
    const prevPath = immo.attachmentPath;
    const saved = await saveAttachmentFile({
      file,
      dateIso: immo.dateMiseEnService,
      supplier: immo.fournisseur || immo.libelle,
      montantCents: immo.montantCents,
      existingPaths: collectExistingPaths(state).filter((p) => p !== prevPath),
    });
    if (prevPath && prevPath !== saved.attachmentPath) {
      await deleteAttachmentFile(prevPath);
    }
    updateState((prev) => ({
      ...prev,
      immobilisations: prev.immobilisations.map((i) =>
        i.id === immo.id
          ? {
              ...i,
              attachmentPath: saved.attachmentPath,
              attachmentName: saved.attachmentName,
              pieceRef: i.pieceRef || saved.pieceRef,
            }
          : i
      ),
    }));
  };

  const handleRemoveAttachmentFromImmobilisation = async (immo: Immobilisation) => {
    if (immo.attachmentPath) {
      await deleteAttachmentFile(immo.attachmentPath);
    }
    const autoRef = immo.attachmentName?.replace(/\.[^.]+$/, '');
    updateState((prev) => ({
      ...prev,
      immobilisations: prev.immobilisations.map((i) =>
        i.id === immo.id
          ? {
              ...i,
              attachmentPath: undefined,
              attachmentName: undefined,
              pieceRef: autoRef && i.pieceRef === autoRef ? '' : i.pieceRef,
            }
          : i
      ),
    }));
    if (viewerTarget?.kind === 'immobilisation' && viewerTarget.id === immo.id) {
      setViewerTarget(null);
    }
  };

  const handleSaveMouvementWithFile = async (mvt: Mouvement, file?: File) => {
    updateState((prev) => ({
      ...prev,
      mouvements: [...prev.mouvements, mvt],
    }));
    if (file) {
      await handleAttachToMouvement(mvt, file);
    }
  };

  const handleSaveImmobilisationWithFile = async (immo: Immobilisation, file?: File) => {
    updateState((prev) => ({
      ...prev,
      immobilisations: [...prev.immobilisations, immo],
    }));
    if (file) {
      await handleAttachToImmobilisation(immo, file);
    }
  };

  const handleDeleteMouvement = (id: string) => {
    const target = state.mouvements.find((m) => m.id === id);
    if (target?.attachmentPath) {
      void deleteAttachmentFile(target.attachmentPath);
    }
    if (viewerTarget?.kind === 'mouvement' && viewerTarget.id === id) {
      setViewerTarget(null);
    }
    updateState((prev) => ({
      ...prev,
      mouvements: prev.mouvements.filter((m) => m.id !== id),
    }));
  };

  const handleDeleteImmobilisation = (id: string) => {
    const target = state.immobilisations.find((i) => i.id === id);
    if (target?.attachmentPath) {
      void deleteAttachmentFile(target.attachmentPath);
    }
    if (viewerTarget?.kind === 'immobilisation' && viewerTarget.id === id) {
      setViewerTarget(null);
    }
    updateState((prev) => ({
      ...prev,
      immobilisations: prev.immobilisations.filter((i) => i.id !== id),
    }));
  };

  let activeViewerItem: ActiveAttachmentView | null = null;
  if (viewerTarget?.kind === 'mouvement') {
    const mvt = state.mouvements.find((m) => m.id === viewerTarget.id);
    if (mvt?.attachmentPath) {
      activeViewerItem = {
        title: mvt.libelle,
        attachmentPath: mvt.attachmentPath,
        attachmentName: mvt.attachmentName,
        pieceRef: mvt.pieceRef,
        onReplace: (file) => handleAttachToMouvement(mvt, file),
        onDelete: () => handleRemoveAttachmentFromMouvement(mvt),
      };
    }
  } else if (viewerTarget?.kind === 'immobilisation') {
    const immo = state.immobilisations.find((i) => i.id === viewerTarget.id);
    if (immo?.attachmentPath) {
      activeViewerItem = {
        title: immo.libelle,
        attachmentPath: immo.attachmentPath,
        attachmentName: immo.attachmentName,
        pieceRef: immo.pieceRef,
        onReplace: (file) => handleAttachToImmobilisation(immo, file),
        onDelete: () => handleRemoveAttachmentFromImmobilisation(immo),
      };
    }
  }

  const routeTitles: Record<RouteId, string> = {
    accueil: 'Accueil',
    activite: 'Dossier / Activité & Exploitants',
    logements: 'Dossier / Logements',
    emprunts: 'Dossier / Emprunts',
    immobilisations: 'Dossier / Immobilisations',
    import: `Exercice ${state.exerciceSelectionne} / Import & OCR`,
    mouvements: `Exercice ${state.exerciceSelectionne} / Recettes & Dépenses`,
    usages: `Exercice ${state.exerciceSelectionne} / Usages personnels`,
    liasse: `Exercice ${state.exerciceSelectionne} / Calcul & Liasse EFI`,
    regles: 'Outils / Règles d’automatisation',
    aide: 'Outils / Aide & Guide EFI',
    sauvegardes: 'Outils / Sauvegardes & Exports',
  };

  const handleUpdatePrefs = (next: UpdaterPrefs) => {
    setUpdaterPrefs(next);
    saveUpdaterPrefs(next);
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    try {
      const res = await checkForAppUpdate({
        ignoreSkipped: true,
      });
      setLastUpdateResult(res);
      setUpdaterPrefs(loadUpdaterPrefs());
      if (res.status === 'available' && res.update) {
        setAvailableUpdate(res.update);
        setUpdateModalOpen(true);
      } else if (res.status !== 'skipped') {
        setAvailableUpdate(null);
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleOpenUpdateOrCheck = () => {
    if (availableUpdate) {
      setUpdateModalOpen(true);
    } else {
      setActiveRoute('sauvegardes');
      void handleCheckUpdates();
    }
  };

  const handleSkipUpdateVersion = (version: string) => {
    const next = { ...updaterPrefs, skippedVersion: version };
    handleUpdatePrefs(next);
    setAvailableUpdate(null);
    setUpdateModalOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <Sidebar
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
        exerciceSelectionne={state.exerciceSelectionne}
        exercicesOuverts={state.exercicesOuverts}
        onChangeExercice={(year) =>
          updateState((prev) => ({ ...prev, exerciceSelectionne: year }))
        }
        nbAlertesBloquantes={computed.nbBloquants}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        availableUpdateVersion={availableUpdate?.version ?? null}
        onOpenUpdateOrCheck={handleOpenUpdateOrCheck}
      />

      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Barre supérieure sobre (fil d'Ariane + menu mobile) */}
        <header className="app-topbar no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir le menu de navigation"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <p className="truncate text-sm font-medium text-slate-600">
              {routeTitles[activeRoute]}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3 text-xs text-slate-500">
            <span className="hidden sm:inline whitespace-nowrap">
              {state.entite?.raisonSociale || 'Dossier non configuré'}
            </span>
            <span className="hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="font-mono font-medium text-slate-700 tabular-nums whitespace-nowrap">
              {state.exerciceSelectionne}
            </span>
          </div>
        </header>

        {/* Contenu principal */}
        <main className="app-main mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {activeRoute === 'accueil' && (
            <AccueilView
              state={state}
              fiscal={computed.fiscal}
              bilan={computed.bilan}
              controles={computed.controles}
              onNavigate={setActiveRoute}
              onToggleDeclare={handleToggleDeclare}
            />
          )}

          {activeRoute === 'activite' && (
            <ActiviteView
              entite={state.entite}
              exerciceSelectionne={state.exerciceSelectionne}
              onSaveEntite={handleSaveEntite}
            />
          )}

          {activeRoute === 'logements' && (
            <LogementsView
              logements={state.logements}
              exerciceSelectionne={state.exerciceSelectionne}
              onSaveLogement={handleSaveLogement}
              onDeleteLogement={(id) =>
                updateState((prev) => ({
                  ...prev,
                  logements: prev.logements.filter((l) => l.id !== id),
                }))
              }
            />
          )}

          {activeRoute === 'emprunts' && (
            <EmpruntsView
              emprunts={state.emprunts}
              logements={state.logements}
              exerciceSelectionne={state.exerciceSelectionne}
              onSaveEmprunt={(emp) =>
                updateState((prev) => ({ ...prev, emprunts: [...prev.emprunts, emp] }))
              }
              onDeleteEmprunt={(id) =>
                updateState((prev) => ({
                  ...prev,
                  emprunts: prev.emprunts.filter((e) => e.id !== id),
                }))
              }
            />
          )}

          {activeRoute === 'immobilisations' && (
            <ImmobilisationsView
              immobilisations={state.immobilisations}
              logements={state.logements}
              exerciceSelectionne={state.exerciceSelectionne}
              assujettiTVA={Boolean(state.entite?.assujettiTVA)}
              onSaveImmobilisation={handleSaveImmobilisationWithFile}
              onDeleteImmobilisation={handleDeleteImmobilisation}
              onAttachFile={handleAttachToImmobilisation}
              onViewAttachment={(immo) =>
                setViewerTarget({ kind: 'immobilisation', id: immo.id })
              }
              onRemoveAttachment={handleRemoveAttachmentFromImmobilisation}
            />
          )}

          {activeRoute === 'import' && (
            <ImportOcrView
              exerciceSelectionne={state.exerciceSelectionne}
              logements={state.logements}
              existingMouvements={state.mouvements}
              regles={state.regles}
              assujettiTVA={Boolean(state.entite?.assujettiTVA)}
              onImportMouvements={(nouveaux) =>
                updateState((prev) => ({
                  ...prev,
                  mouvements: [...prev.mouvements, ...nouveaux],
                }))
              }
              onCreateImmobilisationFromOcr={(immo) =>
                updateState((prev) => ({
                  ...prev,
                  immobilisations: [...prev.immobilisations, immo],
                }))
              }
            />
          )}

          {activeRoute === 'mouvements' && (
            <MouvementsView
              exerciceSelectionne={state.exerciceSelectionne}
              mouvements={state.mouvements}
              logements={state.logements}
              assujettiTVA={Boolean(state.entite?.assujettiTVA)}
              onSaveMouvement={handleSaveMouvementWithFile}
              onDeleteMouvement={handleDeleteMouvement}
              onConvertToImmobilisation={handleConvertMouvementToImmo}
              onAttachFile={handleAttachToMouvement}
              onViewAttachment={(mvt) =>
                setViewerTarget({ kind: 'mouvement', id: mvt.id })
              }
              onRemoveAttachment={handleRemoveAttachmentFromMouvement}
            />
          )}

          {activeRoute === 'usages' && (
            <UsagesPersoView
              exerciceSelectionne={state.exerciceSelectionne}
              logements={state.logements}
              usages={state.usagesPersonnels}
              onSaveUsage={(u) =>
                updateState((prev) => ({
                  ...prev,
                  usagesPersonnels: [...prev.usagesPersonnels, u],
                }))
              }
              onDeleteUsage={(id) =>
                updateState((prev) => ({
                  ...prev,
                  usagesPersonnels: prev.usagesPersonnels.filter((x) => x.id !== id),
                }))
              }
            />
          )}

          {activeRoute === 'liasse' && (
            <LiasseEfiView
              exerciceSelectionne={state.exerciceSelectionne}
              fiscal={computed.fiscal}
              bilan={computed.bilan}
              controles={computed.controles}
              formulaires={computed.formulaires}
              casesCochees={state.casesEfiCochees}
              onToggleCase={(key) =>
                updateState((prev) => ({
                  ...prev,
                  casesEfiCochees: {
                    ...prev.casesEfiCochees,
                    [key]: !prev.casesEfiCochees[key],
                  },
                }))
              }
              estDeclare={Boolean(state.statutDeclareParExercice[state.exerciceSelectionne])}
              onToggleDeclare={handleToggleDeclare}
            />
          )}

          {activeRoute === 'regles' && (
            <ReglesView
              regles={state.regles}
              logements={state.logements}
              onSaveRegle={(regle) =>
                updateState((prev) => ({ ...prev, regles: [...prev.regles, regle] }))
              }
              onToggleRegle={(id) =>
                updateState((prev) => ({
                  ...prev,
                  regles: prev.regles.map((r) =>
                    r.id === id ? { ...r, actif: !r.actif } : r
                  ),
                }))
              }
              onDeleteRegle={(id) =>
                updateState((prev) => ({
                  ...prev,
                  regles: prev.regles.filter((r) => r.id !== id),
                }))
              }
            />
          )}

          {activeRoute === 'aide' && (
            <AideGuideView
              exerciceSelectionne={state.exerciceSelectionne}
              checklist={state.checklistDeclaration}
              onToggleChecklist={(key) =>
                updateState((prev) => ({
                  ...prev,
                  checklistDeclaration: {
                    ...prev.checklistDeclaration,
                    [key]: !prev.checklistDeclaration[key],
                  },
                }))
              }
            />
          )}

          {activeRoute === 'sauvegardes' && (
            <SauvegardesExportsView
              state={state}
              nbBloquants={computed.nbBloquants}
              onReplaceState={(next) => setState(next)}
              onRolloverNextYear={(year) =>
                updateState((prev) => closeYearAndRollover(prev, year))
              }
              onResetEmpty={() => setState(createEmptyState())}
              updaterPrefs={updaterPrefs}
              checkingUpdate={checkingUpdate}
              lastUpdateResult={lastUpdateResult}
              onUpdatePrefs={handleUpdatePrefs}
              onCheckUpdates={handleCheckUpdates}
            />
          )}
        </main>
      </div>

      <AttachmentViewerDrawer
        item={activeViewerItem}
        onClose={() => setViewerTarget(null)}
      />

      <UpdateModal
        open={updateModalOpen}
        currentVersion={typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.0'}
        update={availableUpdate}
        onClose={() => setUpdateModalOpen(false)}
        onSkipVersion={handleSkipUpdateVersion}
      />
    </div>
  );
}
