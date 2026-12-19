import React from 'react';
import {
  Home,
  Building2,
  UserSquare2,
  Landmark,
  Package,
  Upload,
  ReceiptText,
  UserCheck,
  Calculator,
  Wand2,
  BookOpen,
  HardDriveDownload,
  ChevronDown,
  X,
} from 'lucide-react';
import type { RouteId } from '../types/lmnp';

import { APP_VERSION } from '../utils/updater';

interface SidebarProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  exerciceSelectionne: number;
  exercicesOuverts: number[];
  onChangeExercice: (year: number) => void;
  nbAlertesBloquantes: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  availableUpdateVersion?: string | null;
  onOpenUpdateOrCheck: () => void;
}

interface NavItem {
  id: RouteId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number;
}

export function Sidebar({
  activeRoute,
  onNavigate,
  exerciceSelectionne,
  exercicesOuverts,
  onChangeExercice,
  nbAlertesBloquantes,
  mobileOpen,
  onCloseMobile,
  availableUpdateVersion,
  onOpenUpdateOrCheck,
}: SidebarProps) {
  const dossierItems: NavItem[] = [
    { id: 'activite', label: 'Activité & Exploitants', icon: UserSquare2 },
    { id: 'logements', label: 'Logements', icon: Building2 },
    { id: 'emprunts', label: 'Emprunts', icon: Landmark },
    { id: 'immobilisations', label: 'Immobilisations', icon: Package },
  ];

  const fiscalItems: NavItem[] = [
    { id: 'import', label: 'Import & OCR', icon: Upload },
    { id: 'mouvements', label: 'Recettes & Dépenses', icon: ReceiptText },
    { id: 'usages', label: 'Usages personnels', icon: UserCheck },
    {
      id: 'liasse',
      label: 'Calcul & Liasse EFI',
      icon: Calculator,
      count: nbAlertesBloquantes > 0 ? nbAlertesBloquantes : undefined,
    },
  ];

  const outilsItems: NavItem[] = [
    { id: 'regles', label: 'Règles d’automatisation', icon: Wand2 },
    { id: 'aide', label: 'Aide & Guide EFI', icon: BookOpen },
    { id: 'sauvegardes', label: 'Sauvegardes & Exports', icon: HardDriveDownload },
  ];

  const handleNav = (id: RouteId) => {
    onNavigate(id);
    onCloseMobile();
  };

  const renderGroup = (title: string, items: NavItem[]) => (
    <div className="mt-6">
      <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-slate-400">
        {title}
      </p>
      <ul className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeRoute === item.id;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleNav(item.id)}
                className={`flex w-full items-center justify-between gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                  active
                    ? 'bg-blue-700 font-medium text-white'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-white' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`shrink-0 font-mono text-xs tabular-nums ${
                      active ? 'text-blue-100' : 'text-amber-400'
                    }`}
                    title={`${item.count} contrôle(s) bloquant(s)`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#1f2937] text-slate-100">
      {/* Zone marque */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
        <button
          type="button"
          onClick={() => handleNav('accueil')}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-700 font-mono text-xs font-bold tracking-tight text-white">
            LS
          </span>
          <span className="font-display text-base font-semibold tracking-tight text-white whitespace-nowrap">
            LMNP Studio
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fermer le menu"
          className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation principale */}
      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Navigation principale">
        <button
          type="button"
          onClick={() => handleNav('accueil')}
          className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors ${
            activeRoute === 'accueil'
              ? 'bg-blue-700 font-medium text-white'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Home
            className={`h-4 w-4 shrink-0 ${
              activeRoute === 'accueil' ? 'text-white' : 'text-slate-400'
            }`}
          />
          <span className="whitespace-nowrap">Accueil</span>
        </button>

        {renderGroup('Dossier', dossierItems)}
        {renderGroup(`Année fiscale ${exerciceSelectionne}`, fiscalItems)}
        {renderGroup('Outils', outilsItems)}
      </nav>

      {/* Sélecteur d'exercice fiscal en bas */}
      <div className="shrink-0 border-t border-white/10 p-4">
        <label
          htmlFor="sidebar-year-select"
          className="block text-[11px] font-medium text-slate-400"
        >
          Exercice fiscal affiché
        </label>
        <div className="relative mt-1.5">
          <select
            id="sidebar-year-select"
            value={exerciceSelectionne}
            onChange={(e) => onChangeExercice(Number(e.target.value))}
            className="w-full appearance-none rounded-md border border-white/15 bg-slate-900/60 px-3 py-2 pr-8 font-mono text-sm font-medium text-white tabular-nums transition-colors focus:border-blue-500 focus:outline-none"
          >
            {exercicesOuverts.map((y) => (
              <option key={y} value={y} className="bg-slate-900 text-white">
                Exercice {y}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="truncate">Stockage 100 % local</span>
          <button
            type="button"
            onClick={() => {
              onOpenUpdateOrCheck();
              onCloseMobile();
            }}
            className={`shrink-0 font-mono tabular-nums transition-colors ${
              availableUpdateVersion
                ? 'font-semibold text-blue-300 underline hover:text-white'
                : 'text-slate-400 hover:text-white'
            }`}
            title={
              availableUpdateVersion
                ? `Mise à jour v${availableUpdateVersion} disponible`
                : 'Vérifier les mises à jour'
            }
          >
            {availableUpdateVersion ? `MAJ v${availableUpdateVersion}` : `v${APP_VERSION}`}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Sidebar fixe desktop */}
      <aside className="no-print hidden w-64 shrink-0 lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:flex-col">
        {sidebarContent}
      </aside>

      {/* Drawer mobile */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
