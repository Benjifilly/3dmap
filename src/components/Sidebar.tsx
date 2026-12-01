import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  EyeOff,
  Phone,
  PhoneCall,
  Radar,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  BRAND_CONFIG,
  type BrandFilterGroup,
  type BrandKey,
  type OriginPoint,
  type SortMode,
  type StoreWithMeta,
} from '../types/store';
import { formatDistanceKm } from '../utils/geo';
import { OriginPicker } from './OriginPicker';

interface BrandCounts {
  all: number;
  leclerc: number;
  auchan: number;
  carrefour: number;
  autres: number;
}

interface GlobalStats {
  totalInRadius: number;
  displayedCount: number;
  calledCount: number;
  calledNoStockCount: number;
  callbackCount: number;
  remainingCount: number;
  foundCount: number;
}

interface SidebarProps {
  stores: StoreWithMeta[];
  stats: GlobalStats;
  brandCounts: BrandCounts;
  origin: OriginPoint;
  onSelectOrigin: (origin: OriginPoint) => void;
  onResetOrigin: () => void;
  brandGroup: BrandFilterGroup;
  onChangeBrandGroup: (group: BrandFilterGroup) => void;
  secondaryBrand: BrandKey | 'all';
  onChangeSecondaryBrand: (brand: BrandKey | 'all') => void;
  hideCalled: boolean;
  onToggleHideCalled: () => void;
  freePhoneOnly: boolean;
  onToggleFreePhoneOnly: () => void;
  foundOnly: boolean;
  onToggleFoundOnly: () => void;
  maxDistanceKm: number;
  onChangeMaxDistanceKm: (km: number) => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  sortMode: SortMode;
  onChangeSortMode: (mode: SortMode) => void;
  selectedStoreId: string | null;
  onSelectStore: (store: StoreWithMeta) => void;
  nextCallCandidate: StoreWithMeta | null;
  onNextCall: () => void;
  onExportJson: () => void;
  onImportJson: (raw: string) => void;
  onResetAll: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

const SECONDARY_BRANDS: BrandKey[] = ['cultura', 'boulanger', 'darty', 'fnac', 'micromania'];

export function Sidebar({
  stores,
  stats,
  brandCounts,
  origin,
  onSelectOrigin,
  onResetOrigin,
  brandGroup,
  onChangeBrandGroup,
  secondaryBrand,
  onChangeSecondaryBrand,
  hideCalled,
  onToggleHideCalled,
  freePhoneOnly,
  onToggleFreePhoneOnly,
  foundOnly,
  onToggleFoundOnly,
  maxDistanceKm,
  onChangeMaxDistanceKm,
  searchQuery,
  onChangeSearchQuery,
  sortMode,
  onChangeSortMode,
  selectedStoreId,
  onSelectStore,
  nextCallCandidate,
  onNextCall,
  onExportJson,
  onImportJson,
  onResetAll,
  isCollapsed,
  onToggleCollapse,
}: SidebarProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedItemRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (selectedStoreId && selectedItemRef.current) {
      selectedItemRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedStoreId]);

  const progressPct =
    stats.totalInRadius > 0
      ? Math.round((stats.calledCount / stats.totalInRadius) * 100)
      : 0;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  if (isCollapsed) {
    return (
      <div className="pointer-events-auto absolute top-4 left-4 z-20 flex items-center gap-2">
        <button
          type="button"
          id="sidebar-expand-btn"
          onClick={onToggleCollapse}
          className="glass-panel flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-zinc-100 transition-colors hover:bg-zinc-900/95"
          title="Ouvrir le panneau PS5 Radar"
        >
          <Radar className="h-4 w-4 text-sky-400" />
          <span className="font-display tracking-tight">PS5 Radar</span>
          <span className="font-mono-num rounded bg-white/[0.08] px-1.5 py-0.5 text-[11px] text-zinc-300">
            {stats.displayedCount}
          </span>
          {stats.foundCount > 0 && (
            <span className="font-mono-num rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] text-emerald-300">
              {stats.foundCount} PS5
            </span>
          )}
          <ChevronRight className="h-4 w-4 text-zinc-400" />
        </button>

        <button
          type="button"
          onClick={onNextCall}
          disabled={!nextCallCandidate}
          className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2.5 text-xs font-semibold text-zinc-950 shadow-lg transition-colors hover:bg-sky-400 disabled:opacity-40"
        >
          <PhoneCall className="h-3.5 w-3.5" />
          Appel suivant
        </button>
      </div>
    );
  }

  return (
    <aside
      id="radar-sidebar"
      aria-label="Panneau de contrôle et liste des magasins"
      className="glass-panel pointer-events-auto relative flex h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-[392px] flex-col overflow-hidden rounded-2xl text-zinc-100"
    >
      {/* Header + Progress Counter */}
      <div className="border-b border-white/[0.07] px-4 pt-3.5 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
              <Radar className="h-4 w-4" />
            </div>
            <div>
              <h1 className="font-display text-sm font-bold tracking-tight text-white">
                PS5 Radar IDF 80km
              </h1>
              <p className="text-[11px] text-zinc-400">
                Carte 3D &amp; suivi d&apos;appels non surtaxés
              </p>
            </div>
          </div>

          <button
            type="button"
            id="sidebar-collapse-btn"
            onClick={onToggleCollapse}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
            title="Replier le panneau"
            aria-label="Replier le panneau"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        {/* Metrics row */}
        <div className="mt-3 grid grid-cols-3 gap-1.5">
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5">
            <div className="text-[10px] font-medium text-zinc-500">Affichés</div>
            <div className="font-mono-num text-sm font-semibold text-zinc-100">
              {stats.displayedCount}
              <span className="text-[10.5px] font-normal text-zinc-500">
                /{stats.totalInRadius}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5">
            <div className="text-[10px] font-medium text-zinc-500">Appelés</div>
            <div className="font-mono-num text-sm font-semibold text-zinc-200">
              {stats.calledCount}
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5">
            <div className="text-[10px] font-medium text-zinc-500">Restants</div>
            <div className="font-mono-num text-sm font-semibold text-sky-300">
              {stats.remainingCount}
            </div>
          </div>
        </div>

        {/* Progress bar + PS5 trouvées badge */}
        <div className="mt-2.5 flex items-center justify-between gap-2.5">
          <div className="flex flex-1 items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-sky-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="font-mono-num text-[10.5px] text-zinc-400">{progressPct}%</span>
          </div>

          <button
            type="button"
            id="badge-ps5-found"
            onClick={onToggleFoundOnly}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all ${
              stats.foundCount > 0 || foundOnly
                ? 'border-emerald-500/40 bg-emerald-500/18 text-emerald-300 hover:bg-emerald-500/25'
                : 'border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07]'
            }`}
            title="Filtrer uniquement les magasins où une PS5 a été trouvée"
          >
            <Sparkles className="h-3 w-3" />
            <span>PS5 trouvées :</span>
            <span className="font-mono-num">{stats.foundCount}</span>
          </button>
        </div>

        {/* Fast Hunt CTA — Appel suivant */}
        <button
          type="button"
          id="btn-next-call"
          onClick={onNextCall}
          disabled={!nextCallCandidate}
          className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl bg-sky-500 px-3.5 py-2.5 text-left text-zinc-950 shadow-md transition-all hover:bg-sky-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <PhoneCall className="h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold leading-tight">
                Appel suivant · Mode Chasse Rapide
              </div>
              <div className="truncate text-[10.5px] font-medium opacity-80">
                {nextCallCandidate
                  ? `${nextCallCandidate.name} (${formatDistanceKm(nextCallCandidate.distanceKm)})`
                  : 'Aucun magasin non appelé avec n° gratuit dans ce filtre'}
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0" />
        </button>
      </div>

      {/* Controls: Origin + Filters + Search */}
      <div className="space-y-2.5 border-b border-white/[0.07] px-4 py-3">
        <OriginPicker
          origin={origin}
          onSelectOrigin={onSelectOrigin}
          onResetOrigin={onResetOrigin}
        />

        {/* Search input */}
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-500" />
          <input
            id="store-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Nom, ville, CP ou dép. (77, 93, 94, 78, 60...)"
            className="w-full rounded-lg border border-white/[0.08] bg-zinc-950/65 py-1.5 pr-8 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500/50 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onChangeSearchQuery('')}
              className="absolute right-2 rounded p-0.5 text-zinc-500 hover:text-zinc-200"
              aria-label="Effacer la recherche"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Brand Pills */}
        <div className="flex flex-wrap gap-1">
          {(
            [
              { id: 'all', label: 'Tous', count: brandCounts.all },
              { id: 'leclerc', label: 'E.Leclerc', count: brandCounts.leclerc, dot: '#2563EB' },
              { id: 'auchan', label: 'Auchan', count: brandCounts.auchan, dot: '#EF4444' },
              { id: 'carrefour', label: 'Carrefour', count: brandCounts.carrefour, dot: '#38BDF8' },
              { id: 'autres', label: 'Autres', count: brandCounts.autres, dot: '#F97316' },
            ] as const
          ).map((item) => {
            const active = brandGroup === item.id;
            return (
              <button
                key={item.id}
                type="button"
                id={`filter-brand-${item.id}`}
                onClick={() => {
                  onChangeBrandGroup(item.id);
                  if (item.id !== 'autres') onChangeSecondaryBrand('all');
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-all ${
                  active
                    ? 'border-white/25 bg-white/[0.14] text-white'
                    : 'border-white/[0.06] bg-white/[0.025] text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-200'
                }`}
              >
                {'dot' in item && (
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: item.dot }}
                  />
                )}
                <span>{item.label}</span>
                <span className="font-mono-num text-[10px] opacity-70">{item.count}</span>
              </button>
            );
          })}
        </div>

        {/* Optional sub-brand breakdown when "Autres" is active */}
        {brandGroup === 'autres' && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => onChangeSecondaryBrand('all')}
              className={`rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                secondaryBrand === 'all'
                  ? 'bg-white/15 text-white'
                  : 'bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Toutes spé.
            </button>
            {SECONDARY_BRANDS.map((bk) => {
              const cfg = BRAND_CONFIG[bk];
              const active = secondaryBrand === bk;
              return (
                <button
                  key={bk}
                  type="button"
                  onClick={() => onChangeSecondaryBrand(bk)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                    active
                      ? 'bg-white/15 text-white'
                      : 'bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: cfg.color }}
                  />
                  {cfg.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Status / Quality quick toggle pills */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            id="toggle-hide-called"
            onClick={onToggleHideCalled}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-all ${
              hideCalled
                ? 'border-sky-400/50 bg-sky-500/18 text-sky-200'
                : 'border-white/[0.07] bg-white/[0.025] text-zinc-300 hover:bg-white/[0.07]'
            }`}
          >
            {hideCalled ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            <span>Masquer les grisés</span>
            {stats.calledNoStockCount > 0 && (
              <span className="font-mono-num text-[10px] opacity-75">
                ({stats.calledNoStockCount})
              </span>
            )}
          </button>

          <button
            type="button"
            id="toggle-free-phone"
            onClick={onToggleFreePhoneOnly}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-all ${
              freePhoneOnly
                ? 'border-emerald-400/50 bg-emerald-500/16 text-emerald-200'
                : 'border-white/[0.07] bg-white/[0.025] text-zinc-300 hover:bg-white/[0.07]'
            }`}
          >
            <Phone className="h-3 w-3" />
            <span>Uniquement n° gratuits</span>
          </button>
        </div>

        {/* Distance slider + Sort selector */}
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <div className="flex flex-1 items-center gap-2">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            <input
              id="distance-range-slider"
              type="range"
              min={5}
              max={80}
              step={5}
              value={maxDistanceKm}
              onChange={(e) => onChangeMaxDistanceKm(Number(e.target.value))}
              aria-label="Rayon maximum en kilomètres"
              className="radar-slider flex-1"
            />
            <span className="font-mono-num w-12 text-right text-[11px] font-semibold text-sky-300">
              {maxDistanceKm} km
            </span>
          </div>

          <div className="flex shrink-0 rounded-lg border border-white/[0.07] bg-zinc-950/60 p-0.5 text-[10.5px]">
            <button
              type="button"
              id="sort-distance-btn"
              onClick={() => onChangeSortMode('distance')}
              className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                sortMode === 'distance'
                  ? 'bg-white/[0.12] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Dist.
            </button>
            <button
              type="button"
              id="sort-dept-btn"
              onClick={() => onChangeSortMode('department')}
              className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                sortMode === 'department'
                  ? 'bg-white/[0.12] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Dép.
            </button>
          </div>
        </div>
      </div>

      {/* Store List */}
      <div className="radar-scroll flex-1 overflow-y-auto px-2.5 py-2">
        {stores.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
            <Radar className="h-7 w-7 text-zinc-600" />
            <p className="mt-2.5 text-xs font-medium text-zinc-300">
              Aucun magasin ne correspond aux filtres actifs.
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Élargissez le rayon, désactivez un filtre ou effacez la recherche.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {stores.map((store) => {
              const cfg = BRAND_CONFIG[store.brand];
              const status = store.userState.status;
              const isSelected = store.id === selectedStoreId;
              const isGrayed = status === 'called_no_stock';

              return (
                <button
                  key={store.id}
                  ref={isSelected ? selectedItemRef : null}
                  type="button"
                  data-store-id={store.id}
                  onClick={() => onSelectStore(store)}
                  className={`group flex w-full items-start gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-all ${
                    isSelected
                      ? 'border-sky-400/50 bg-sky-500/12'
                      : isGrayed
                        ? 'border-transparent bg-white/[0.012] opacity-55 hover:bg-white/[0.04] hover:opacity-80'
                        : 'border-transparent bg-white/[0.02] hover:border-white/[0.07] hover:bg-white/[0.055]'
                  }`}
                >
                  {/* Status / Brand indicator dot */}
                  <div className="mt-1.5 flex shrink-0 items-center justify-center">
                    {status === 'found' ? (
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981]" />
                    ) : status === 'callback_delivery' ? (
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                    ) : isGrayed ? (
                      <span className="h-2.5 w-2.5 rounded-full bg-zinc-600" />
                    ) : (
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          store.isCulturalSpace ? 'ring-1 ring-amber-400' : ''
                        }`}
                        style={{ backgroundColor: cfg.color }}
                      />
                    )}
                  </div>

                  {/* Store info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`truncate text-xs font-semibold leading-snug ${
                          isGrayed ? 'text-zinc-400 line-through decoration-zinc-600' : 'text-zinc-100'
                        }`}
                      >
                        {store.name}
                      </span>
                      <span className="font-mono-num shrink-0 text-[11px] font-medium text-zinc-400">
                        {formatDistanceKm(store.distanceKm)}
                      </span>
                    </div>

                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-400">
                      <span className="truncate">
                        {store.city || 'IDF'}
                        {store.department ? ` (${store.department})` : ''}
                      </span>

                      <span className="text-zinc-700">·</span>

                      {store.effectivePhoneStatus === 'free' && store.effectivePhone ? (
                        <span className="font-mono-num inline-flex items-center gap-1 text-[10.5px] text-emerald-400/90">
                          <Phone className="h-2.5 w-2.5" />
                          {store.effectivePhone}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10.5px] text-amber-400/80">
                          <AlertCircle className="h-2.5 w-2.5" />
                          N° à vérifier
                        </span>
                      )}
                    </div>

                    {/* Active status / notes line */}
                    {(status === 'found' ||
                      status === 'callback_delivery' ||
                      store.userState.notes.trim()) && (
                      <div className="mt-1 flex items-center gap-1.5">
                        {status === 'found' && (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/18 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            PS5 trouvée
                          </span>
                        )}
                        {status === 'callback_delivery' && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-500/18 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            <Clock className="h-2.5 w-2.5" />
                            Rappel / Livraison
                          </span>
                        )}
                        {store.userState.notes.trim() && (
                          <span className="truncate text-[10.5px] italic text-zinc-500">
                            « {store.userState.notes.trim()} »
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Persistence Footer: Export / Import / Reset */}
      <div className="border-t border-white/[0.07] bg-black/25 px-3 py-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleFileChange}
          className="hidden"
        />

        {!confirmReset ? (
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                id="btn-export-json"
                onClick={onExportJson}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
                title="Exporter ma progression en JSON"
              >
                <Download className="h-3.5 w-3.5" />
                Exporter
              </button>

              <button
                type="button"
                id="btn-import-json"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
                title="Importer une sauvegarde JSON"
              >
                <Upload className="h-3.5 w-3.5" />
                Importer
              </button>
            </div>

            <button
              type="button"
              id="btn-reset-request"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-rose-500/15 hover:text-rose-300"
              title="Réinitialiser tous les statuts et notes"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Réinitialiser
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-rose-300">Tout effacer ?</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg bg-white/[0.07] px-2.5 py-1 font-medium text-zinc-300 hover:bg-white/[0.12]"
              >
                Annuler
              </button>
              <button
                type="button"
                id="btn-reset-confirm"
                onClick={() => {
                  onResetAll();
                  setConfirmReset(false);
                }}
                className="rounded-lg bg-rose-500/25 px-2.5 py-1 font-semibold text-rose-200 hover:bg-rose-500/35"
              >
                Confirmer
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
