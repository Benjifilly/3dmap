import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Globe,
  Phone,
  PhoneCall,
  RotateCcw,
  Search,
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
      <div className="pointer-events-auto absolute top-3 left-3 z-20 flex items-center gap-2">
        <button
          type="button"
          id="sidebar-expand-btn"
          onClick={onToggleCollapse}
          className="surface-floating flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#F4F4F5] transition-colors hover:bg-[#1A1A1F]"
          title="Ouvrir le panneau"
        >
          <span>PS5 Radar</span>
          <span className="tabular-nums-strict text-[#A1A1AA]">{stats.displayedCount}</span>
          {stats.foundCount > 0 && (
            <span className="tabular-nums-strict inline-flex items-center gap-1 text-[#10B981]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              {stats.foundCount}
            </span>
          )}
          <ChevronRight className="h-3.5 w-3.5 text-[#71717A]" />
        </button>

        <button
          type="button"
          onClick={onNextCall}
          disabled={!nextCallCandidate}
          className="flex items-center gap-1.5 rounded-lg bg-[#F4F4F5] px-3 py-2 text-xs font-medium text-[#09090B] transition-colors hover:bg-white disabled:bg-[#202026] disabled:text-[#52525B]"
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
      aria-label="Liste des magasins et filtres"
      className="surface-panel pointer-events-auto relative flex h-[calc(100vh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-[348px] flex-col overflow-hidden rounded-xl text-[#F4F4F5]"
    >
      {/* Header + Compact Progress + White Primary CTA */}
      <div className="border-b border-white/[0.08] px-3.5 pt-3 pb-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#F4F4F5]">
            PS5 Radar IDF{' '}
            <span className="tabular-nums-strict font-normal text-[#71717A]">80 km</span>
          </h1>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              id="badge-ps5-found"
              onClick={onToggleFoundOnly}
              className={`tabular-nums-strict inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                stats.foundCount > 0 || foundOnly
                  ? 'border-emerald-500/40 bg-emerald-500/[0.12] text-emerald-300'
                  : 'border-white/[0.08] bg-[#16161A] text-[#A1A1AA] hover:bg-[#1A1A1F] hover:text-[#F4F4F5]'
              }`}
              title="Afficher uniquement les magasins où une PS5 a été trouvée"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  stats.foundCount > 0 ? 'bg-[#10B981]' : 'bg-[#52525B]'
                }`}
              />
              <span>PS5 trouvées : {stats.foundCount}</span>
            </button>

            <button
              type="button"
              id="sidebar-collapse-btn"
              onClick={onToggleCollapse}
              className="rounded-md p-1 text-[#71717A] transition-colors hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
              title="Replier le panneau"
              aria-label="Replier le panneau"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Clean single-line metrics (no nested boxes) */}
        <div className="tabular-nums-strict mt-2 flex items-center justify-between text-[11.5px] text-[#A1A1AA]">
          <div className="flex items-center gap-2">
            <span>
              <strong className="font-medium text-[#F4F4F5]">{stats.displayedCount}</strong>{' '}
              affichés
            </span>
            <span className="text-[#52525B]">·</span>
            <span>
              <strong className="font-medium text-[#F4F4F5]">{stats.calledCount}</strong> appelés
            </span>
            <span className="text-[#52525B]">·</span>
            <span>
              <strong className="font-medium text-[#F4F4F5]">{stats.remainingCount}</strong>{' '}
              restants
            </span>
          </div>
          <span className="text-[11px] text-[#52525B]">{progressPct}%</span>
        </div>

        {/* Hairline progress bar */}
        <div className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="h-full bg-[#F4F4F5] transition-all duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Primary Action CTA: Sober White Button, Black Text */}
        <button
          type="button"
          id="btn-next-call"
          onClick={onNextCall}
          disabled={!nextCallCandidate}
          className="mt-3 flex w-full items-center justify-between gap-2 rounded-lg bg-[#F4F4F5] px-3 py-2 text-left text-[#09090B] transition-colors hover:bg-white active:bg-[#E4E4E7] disabled:cursor-not-allowed disabled:bg-[#202026] disabled:text-[#52525B]"
        >
          <div className="flex min-w-0 items-center gap-2">
            <PhoneCall className="h-3.5 w-3.5 shrink-0" />
            <span className="shrink-0 text-xs font-semibold">Appel suivant</span>
            {nextCallCandidate && (
              <span className="tabular-nums-strict truncate text-[11px] font-normal text-[#52525B]">
                · {nextCallCandidate.name} ({formatDistanceKm(nextCallCandidate.distanceKm)})
              </span>
            )}
          </div>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </button>
      </div>

      {/* Filters & Controls */}
      <div className="space-y-2 border-b border-white/[0.08] px-3.5 py-2.5">
        <OriginPicker
          origin={origin}
          onSelectOrigin={onSelectOrigin}
          onResetOrigin={onResetOrigin}
        />

        {/* Search bar */}
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#52525B]" />
          <input
            id="store-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Nom, ville, CP ou dép. (77, 93, 94...)"
            className="w-full rounded-md border border-white/[0.08] bg-[#09090B] py-1.5 pr-7 pl-8 text-xs text-[#F4F4F5] placeholder:text-[#52525B] focus:border-white/20 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onChangeSearchQuery('')}
              className="absolute right-2 rounded p-0.5 text-[#71717A] hover:text-[#F4F4F5]"
              aria-label="Effacer la recherche"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Monochrome Brand Pills with 8px dot */}
        <div className="flex flex-wrap gap-1">
          {(
            [
              { id: 'all', label: 'Tous', count: brandCounts.all },
              { id: 'leclerc', label: 'Leclerc', count: brandCounts.leclerc, dot: '#3B82F6' },
              { id: 'auchan', label: 'Auchan', count: brandCounts.auchan, dot: '#EF4444' },
              { id: 'carrefour', label: 'Carrefour', count: brandCounts.carrefour, dot: '#60A5FA' },
              { id: 'autres', label: 'Autres', count: brandCounts.autres, dot: '#FB923C' },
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
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-white/20 bg-[#202026] text-[#F4F4F5]'
                    : 'border-white/[0.06] bg-transparent text-[#A1A1AA] hover:bg-[#1A1A1F] hover:text-[#F4F4F5]'
                }`}
              >
                {'dot' in item && (
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: item.dot }}
                  />
                )}
                <span>{item.label}</span>
                <span className="tabular-nums-strict text-[10.5px] text-[#71717A]">
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Optional specialized sub-brands when "Autres" is active */}
        {brandGroup === 'autres' && (
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => onChangeSecondaryBrand('all')}
              className={`rounded px-1.5 py-0.5 text-[10.5px] font-medium transition-colors ${
                secondaryBrand === 'all'
                  ? 'bg-[#202026] text-[#F4F4F5]'
                  : 'text-[#71717A] hover:text-[#F4F4F5]'
              }`}
            >
              Toutes
            </button>
            {SECONDARY_BRANDS.map((bk) => {
              const cfg = BRAND_CONFIG[bk];
              const active = secondaryBrand === bk;
              return (
                <button
                  key={bk}
                  type="button"
                  onClick={() => onChangeSecondaryBrand(bk)}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium transition-colors ${
                    active
                      ? 'bg-[#202026] text-[#F4F4F5]'
                      : 'text-[#71717A] hover:text-[#F4F4F5]'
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

        {/* Quick Status Toggles */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            id="toggle-hide-called"
            onClick={onToggleHideCalled}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
              hideCalled
                ? 'border-white/20 bg-[#202026] text-[#F4F4F5]'
                : 'border-white/[0.06] bg-transparent text-[#A1A1AA] hover:bg-[#1A1A1F] hover:text-[#F4F4F5]'
            }`}
          >
            {hideCalled ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            <span>Masquer grisés</span>
            {stats.calledNoStockCount > 0 && (
              <span className="tabular-nums-strict text-[10.5px] text-[#71717A]">
                ({stats.calledNoStockCount})
              </span>
            )}
          </button>

          <button
            type="button"
            id="toggle-free-phone"
            onClick={onToggleFreePhoneOnly}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
              freePhoneOnly
                ? 'border-white/20 bg-[#202026] text-[#F4F4F5]'
                : 'border-white/[0.06] bg-transparent text-[#A1A1AA] hover:bg-[#1A1A1F] hover:text-[#F4F4F5]'
            }`}
          >
            <Phone className="h-3 w-3" />
            <span>N° gratuits</span>
          </button>
        </div>

        {/* Distance Slider + Sort Segmented Switch */}
        <div className="flex items-center justify-between gap-2.5 pt-0.5">
          <div className="flex flex-1 items-center gap-2">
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
            <span className="tabular-nums-strict w-11 text-right text-[11px] font-medium text-[#A1A1AA]">
              {maxDistanceKm} km
            </span>
          </div>

          <div className="flex shrink-0 rounded-md border border-white/[0.08] bg-[#09090B] p-0.5 text-[10.5px]">
            <button
              type="button"
              id="sort-distance-btn"
              onClick={() => onChangeSortMode('distance')}
              className={`rounded px-1.5 py-0.5 font-medium transition-colors ${
                sortMode === 'distance'
                  ? 'bg-[#202026] text-[#F4F4F5]'
                  : 'text-[#71717A] hover:text-[#A1A1AA]'
              }`}
            >
              Dist.
            </button>
            <button
              type="button"
              id="sort-dept-btn"
              onClick={() => onChangeSortMode('department')}
              className={`rounded px-1.5 py-0.5 font-medium transition-colors ${
                sortMode === 'department'
                  ? 'bg-[#202026] text-[#F4F4F5]'
                  : 'text-[#71717A] hover:text-[#A1A1AA]'
              }`}
            >
              Dép.
            </button>
          </div>
        </div>
      </div>

      {/* Dense Single-Line Store List: [Brand Dot + Name + City] | [Distance | Status] */}
      <div className="radar-scroll flex-1 overflow-y-auto px-1.5 py-1.5">
        {stores.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-xs font-medium text-[#A1A1AA]">Aucun magasin dans ce filtre.</p>
            <p className="mt-1 text-[11px] text-[#52525B]">
              Élargissez le rayon ou réinitialisez la recherche.
            </p>
          </div>
        ) : (
          <div className="space-y-px">
            {stores.map((store) => {
              const cfg = BRAND_CONFIG[store.brand];
              const status = store.userState.status;
              const isSelected = store.id === selectedStoreId;
              const isGrayed = status === 'called_no_stock';
              const hasCheckedOnline = Boolean(store.userState.checkedOnlineAt);
              const nameIncludesCity =
                store.city && store.name.toLowerCase().includes(store.city.toLowerCase());

              return (
                <button
                  key={store.id}
                  ref={isSelected ? selectedItemRef : null}
                  type="button"
                  data-store-id={store.id}
                  onClick={() => onSelectStore(store)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-[7px] text-left transition-colors ${
                    isSelected
                      ? 'bg-[#202026] text-[#F4F4F5]'
                      : isGrayed
                        ? 'text-[#52525B] hover:bg-[#1A1A1F] hover:text-[#A1A1AA]'
                        : 'text-[#F4F4F5] hover:bg-[#1A1A1F]'
                  }`}
                >
                  {/* Left: 8px Brand Dot + Single-line Name + City */}
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{
                        backgroundColor: isGrayed ? '#3F3F46' : cfg.color,
                      }}
                    />

                    <span
                      className={`truncate text-[12.5px] leading-none ${
                        isGrayed
                          ? 'text-[#71717A] line-through decoration-[#52525B]'
                          : 'font-medium text-[#F4F4F5]'
                      }`}
                    >
                      {store.name}
                    </span>

                    {!nameIncludesCity && store.city && (
                      <span className="hidden shrink-0 truncate text-[11px] text-[#71717A] sm:inline">
                        {store.city}
                      </span>
                    )}
                  </div>

                  {/* Right: Tabular Distance + Compact Status / Phone Indicator */}
                  <div className="flex shrink-0 items-center gap-2">
                    {hasCheckedOnline && (
                      <span title="Stock vérifié en ligne">
                        <Globe className="h-3 w-3 text-[#71717A]" />
                      </span>
                    )}

                    <span className="tabular-nums-strict text-[11.5px] text-[#A1A1AA]">
                      {formatDistanceKm(store.distanceKm)}
                    </span>

                    <span
                      className="flex w-3 items-center justify-center"
                      title={
                        status === 'found'
                          ? 'PS5 trouvée'
                          : status === 'callback_delivery'
                            ? 'Livraison / À rappeler'
                            : isGrayed
                              ? 'Appelé — Pas de stock'
                              : store.effectivePhoneStatus === 'free'
                                ? `N° gratuit : ${store.effectivePhone}`
                                : 'N° gratuit à vérifier'
                      }
                    >
                      {status === 'found' ? (
                        <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                      ) : status === 'callback_delivery' ? (
                        <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                      ) : isGrayed ? (
                        <span className="h-2 w-2 rounded-full bg-[#52525B]" />
                      ) : store.effectivePhoneStatus === 'free' ? (
                        <Phone className="h-3 w-3 text-[#A1A1AA]" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#3F3F46]" />
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer: Export / Import / Reset */}
      <div className="border-t border-white/[0.08] px-2.5 py-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleFileChange}
          className="hidden"
        />

        {!confirmReset ? (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                id="btn-export-json"
                onClick={onExportJson}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-[#A1A1AA] transition-colors hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
                title="Exporter ma progression (JSON)"
              >
                <Download className="h-3 w-3" />
                Exporter
              </button>

              <button
                type="button"
                id="btn-import-json"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-[#A1A1AA] transition-colors hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
                title="Importer une sauvegarde (JSON)"
              >
                <Upload className="h-3 w-3" />
                Importer
              </button>
            </div>

            <button
              type="button"
              id="btn-reset-request"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#71717A] transition-colors hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
              title="Réinitialiser tous les statuts et notes"
            >
              <RotateCcw className="h-3 w-3" />
              Réinitialiser
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
            <span className="font-medium text-[#F4F4F5]">Tout réinitialiser ?</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-md px-2 py-1 text-[#A1A1AA] hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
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
                className="rounded-md bg-[#F4F4F5] px-2 py-1 font-medium text-[#09090B] hover:bg-white"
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
