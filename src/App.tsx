import { AlertTriangle, CheckCircle2, Loader2, Radar } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfettiBurst } from './components/ConfettiBurst';
import { Map3D, type Map3DHandle } from './components/Map3D';
import { Sidebar } from './components/Sidebar';
import { StoreDetailCard } from './components/StoreDetailCard';
import { DEFAULT_USER_STATE, useStoreTracker } from './hooks/useStoreTracker';
import {
  BRAND_CONFIG,
  type BrandFilterGroup,
  type BrandKey,
  type CallStatus,
  type OriginPoint,
  type SortMode,
  type StoreDataset,
  type StoreWithMeta,
} from './types/store';
import { haversineDistanceKm } from './utils/geo';

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warn';
}

export default function App() {
  const [dataset, setDataset] = useState<StoreDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [brandGroup, setBrandGroup] = useState<BrandFilterGroup>('all');
  const [secondaryBrand, setSecondaryBrand] = useState<BrandKey | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('distance');
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [confettiKey, setConfettiKey] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const mapRef = useRef<Map3DHandle>(null);

  const {
    records,
    origin,
    prefs,
    setStoreStatus,
    setStoreNotes,
    saveCustomPhone,
    clearCustomPhone,
    setOrigin,
    resetOrigin,
    updatePrefs,
    exportToJson,
    importFromJson,
    resetAll,
  } = useStoreTracker();

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3000);
  }, []);

  // Load cached OpenStreetMap dataset from public/data/stores.json
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}data/stores.json`, {
          cache: 'no-cache',
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as StoreDataset;
        if (!Array.isArray(json.stores)) {
          throw new Error('Format stores.json invalide');
        }
        if (active) {
          setDataset(json);
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Impossible de charger public/data/stores.json',
          );
          setLoading(false);
        }
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  // Keyboard Escape closes detail card
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedStoreId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Merge static OSM stores with live distances from origin + persisted user tracking state
  const allEnrichedStores: StoreWithMeta[] = useMemo(() => {
    if (!dataset) return [];
    return dataset.stores.map((store) => {
      const userState = records[store.id] ?? DEFAULT_USER_STATE;
      const hasCustomPhone = Boolean(userState.customPhone);
      const effectivePhone = userState.customPhone ?? store.phone;
      const effectivePhoneTel = userState.customPhoneTel ?? store.phoneTel;
      const effectivePhoneStatus = hasCustomPhone ? 'free' : store.phoneStatus;

      return {
        ...store,
        distanceKm: haversineDistanceKm(origin.lat, origin.lon, store.lat, store.lon),
        userState,
        effectivePhone,
        effectivePhoneTel,
        effectivePhoneStatus,
        hasCustomPhone,
      };
    });
  }, [dataset, records, origin.lat, origin.lon]);

  // Stores within chosen distance slider (from current origin)
  const storesInRadius = useMemo(
    () => allEnrichedStores.filter((s) => s.distanceKm <= prefs.maxDistanceKm),
    [allEnrichedStores, prefs.maxDistanceKm],
  );

  // Stores matching non-brand filters (used to compute accurate brand pill counts)
  const preBrandFiltered = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    return storesInRadius.filter((s) => {
      if (prefs.hideCalled && s.userState.status === 'called_no_stock') return false;
      if (prefs.freePhoneOnly && s.effectivePhoneStatus !== 'free') return false;
      if (prefs.foundOnly && s.userState.status !== 'found') return false;

      if (q) {
        const haystack = normalizeSearch(
          `${s.name} ${s.brandLabel} ${s.city} ${s.postcode} ${s.department} ${s.address} ${s.userState.notes}`,
        );
        // Support space-separated multi-token queries (e.g. "leclerc 77" or "carrefour 94")
        const tokens = q.split(/\s+/).filter(Boolean);
        if (!tokens.every((tok) => haystack.includes(tok))) return false;
      }

      return true;
    });
  }, [storesInRadius, prefs.hideCalled, prefs.freePhoneOnly, prefs.foundOnly, searchQuery]);

  const brandCounts = useMemo(() => {
    const counts = {
      all: preBrandFiltered.length,
      leclerc: 0,
      auchan: 0,
      carrefour: 0,
      autres: 0,
    };
    for (const s of preBrandFiltered) {
      const grp = BRAND_CONFIG[s.brand].group;
      counts[grp]++;
    }
    return counts;
  }, [preBrandFiltered]);

  // Final filtered & sorted list powering BOTH the 3D Map and Sidebar list
  const visibleStores = useMemo(() => {
    const filtered = preBrandFiltered.filter((s) => {
      if (brandGroup === 'all') return true;
      const grp = BRAND_CONFIG[s.brand].group;
      if (grp !== brandGroup) return false;
      if (brandGroup === 'autres' && secondaryBrand !== 'all') {
        return s.brand === secondaryBrand;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === 'department') {
        const da = a.department || '99';
        const db = b.department || '99';
        if (da !== db) return da.localeCompare(db, 'fr');
      }
      return a.distanceKm - b.distanceKm;
    });
  }, [preBrandFiltered, brandGroup, secondaryBrand, sortMode]);

  // Global progress stats within active radius
  const stats = useMemo(() => {
    let calledNoStockCount = 0;
    let callbackCount = 0;
    let foundCount = 0;
    let remainingCount = 0;

    for (const s of storesInRadius) {
      const st = s.userState.status;
      if (st === 'called_no_stock') calledNoStockCount++;
      else if (st === 'callback_delivery') callbackCount++;
      else if (st === 'found') foundCount++;
      else remainingCount++;
    }

    return {
      totalInRadius: storesInRadius.length,
      displayedCount: visibleStores.length,
      calledCount: calledNoStockCount + callbackCount + foundCount,
      calledNoStockCount,
      callbackCount,
      remainingCount,
      foundCount,
    };
  }, [storesInRadius, visibleStores.length]);

  // Currently selected store object (stays accessible even if user just hid grayed stores after marking it)
  const selectedStore = useMemo(
    () => (selectedStoreId ? allEnrichedStores.find((s) => s.id === selectedStoreId) ?? null : null),
    [allEnrichedStores, selectedStoreId],
  );

  // Closest uncalled store with a verified free number (Mode Chasse Rapide)
  const nextCallCandidate = useMemo(() => {
    const candidates = visibleStores
      .filter((s) => s.userState.status === 'todo' && s.effectivePhoneStatus === 'free')
      .sort((a, b) => a.distanceKm - b.distanceKm);

    if (candidates.length === 0) return null;
    // If the currently open store is already the closest candidate and another exists, advance to the next one
    if (selectedStoreId && candidates[0].id === selectedStoreId && candidates.length > 1) {
      return candidates[1];
    }
    return candidates[0];
  }, [visibleStores, selectedStoreId]);

  const handleSelectStore = useCallback((store: StoreWithMeta) => {
    setSelectedStoreId(store.id);
    mapRef.current?.flyToStore(store);
  }, []);

  const handleNextCall = useCallback(() => {
    if (!nextCallCandidate) {
      showToast('Aucun magasin non appelé avec numéro gratuit dans ce filtre.', 'warn');
      return;
    }
    setSelectedStoreId(nextCallCandidate.id);
    mapRef.current?.flyToStore(nextCallCandidate);
  }, [nextCallCandidate, showToast]);

  const handleSetStatus = useCallback(
    (storeId: string, status: CallStatus) => {
      const prevStatus = records[storeId]?.status ?? 'todo';
      setStoreStatus(storeId, status);

      if (status === 'found' && prevStatus !== 'found') {
        setConfettiKey((k) => k + 1);
        showToast('PS5 trouvée ! Marqueur mis en évidence sur la carte.', 'success');
      } else if (status === 'called_no_stock' && prefs.hideCalled) {
        showToast('Magasin marqué appelé et masqué (filtre « Masquer les grisés » actif).', 'info');
      }
    },
    [records, setStoreStatus, prefs.hideCalled, showToast],
  );

  const handleSelectOrigin = useCallback(
    (nextOrigin: OriginPoint) => {
      setOrigin(nextOrigin);
      mapRef.current?.recenter(nextOrigin);
      showToast(`Point de départ défini : ${nextOrigin.label}`, 'info');
    },
    [setOrigin, showToast],
  );

  const handleResetOrigin = useCallback(() => {
    resetOrigin();
    mapRef.current?.recenter({ label: 'Paris (Centre)', lat: 48.8566, lon: 2.3522, isDefault: true });
    showToast('Point de départ recentré sur Paris.', 'info');
  }, [resetOrigin, showToast]);

  const handleExportJson = useCallback(() => {
    exportToJson();
    showToast('Sauvegarde JSON téléchargée.', 'success');
  }, [exportToJson, showToast]);

  const handleImportJson = useCallback(
    (rawText: string) => {
      const res = importFromJson(rawText);
      if (res.ok) {
        showToast(`${res.importedCount} fiches de suivi importées avec succès.`, 'success');
      } else {
        showToast(res.error ?? 'Échec de l’import JSON.', 'warn');
      }
    },
    [importFromJson, showToast],
  );

  const handleResetAll = useCallback(() => {
    resetAll();
    setSelectedStoreId(null);
    setBrandGroup('all');
    setSecondaryBrand('all');
    setSearchQuery('');
    showToast('Suivi d’appels entièrement réinitialisé.', 'info');
  }, [resetAll, showToast]);

  if (loading) {
    return (
      <main className="flex h-screen w-screen flex-col items-center justify-center bg-[#090b10] text-zinc-200">
        <div className="glass-panel flex flex-col items-center gap-3 rounded-2xl px-8 py-6">
          <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
          <div className="font-display text-sm font-semibold tracking-tight text-white">
            Chargement de PS5 Radar IDF 80km…
          </div>
          <p className="text-xs text-zinc-400">
            Initialisation des magasins OpenStreetMap et de la carte 3D
          </p>
        </div>
      </main>
    );
  }

  if (loadError || !dataset) {
    return (
      <main className="flex h-screen w-screen flex-col items-center justify-center bg-[#090b10] p-6 text-zinc-200">
        <div className="glass-panel max-w-md rounded-2xl p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h1 className="font-display mt-3 text-base font-bold text-white">
            Cache magasins introuvable
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
            Le fichier <code className="font-mono-num text-zinc-200">public/data/stores.json</code>{' '}
            n&apos;a pas pu être chargé ({loadError}). Exécutez la commande suivante dans PowerShell :
          </p>
          <pre className="font-mono-num mt-3 rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-sky-300">
            npm run fetch-stores
          </pre>
        </div>
      </main>
    );
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#090b10]">
      {/* Fullscreen Interactive 3D Map */}
      <Map3D
        ref={mapRef}
        stores={visibleStores}
        origin={origin}
        maxDistanceKm={prefs.maxDistanceKm}
        selectedStoreId={selectedStoreId}
        onSelectStore={handleSelectStore}
      />

      {/* Top-center transient toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-4 left-1/2 z-40 -translate-x-1/2"
        >
          <div
            className={`glass-chip animate-card-enter flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium ${
              toast.tone === 'success'
                ? 'border-emerald-500/35 text-emerald-200'
                : toast.tone === 'warn'
                  ? 'border-amber-500/35 text-amber-200'
                  : 'text-zinc-200'
            }`}
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            ) : toast.tone === 'warn' ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            ) : (
              <Radar className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Floating Left Collapsible Sidebar */}
      <div className="pointer-events-none fixed inset-y-0 left-0 z-20 p-4">
        <Sidebar
          stores={visibleStores}
          stats={stats}
          brandCounts={brandCounts}
          origin={origin}
          onSelectOrigin={handleSelectOrigin}
          onResetOrigin={handleResetOrigin}
          brandGroup={brandGroup}
          onChangeBrandGroup={setBrandGroup}
          secondaryBrand={secondaryBrand}
          onChangeSecondaryBrand={setSecondaryBrand}
          hideCalled={prefs.hideCalled}
          onToggleHideCalled={() => updatePrefs({ hideCalled: !prefs.hideCalled })}
          freePhoneOnly={prefs.freePhoneOnly}
          onToggleFreePhoneOnly={() => updatePrefs({ freePhoneOnly: !prefs.freePhoneOnly })}
          foundOnly={prefs.foundOnly}
          onToggleFoundOnly={() => updatePrefs({ foundOnly: !prefs.foundOnly })}
          maxDistanceKm={prefs.maxDistanceKm}
          onChangeMaxDistanceKm={(km) => updatePrefs({ maxDistanceKm: km })}
          searchQuery={searchQuery}
          onChangeSearchQuery={setSearchQuery}
          sortMode={sortMode}
          onChangeSortMode={setSortMode}
          selectedStoreId={selectedStoreId}
          onSelectStore={handleSelectStore}
          nextCallCandidate={nextCallCandidate}
          onNextCall={handleNextCall}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onResetAll={handleResetAll}
          isCollapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        />
      </div>

      {/* Floating Right Store Detail Card */}
      {selectedStore && (
        <div className="pointer-events-none fixed right-4 bottom-12 z-30 flex w-[calc(100vw-2rem)] justify-end sm:top-24 sm:bottom-auto sm:w-auto">
          <StoreDetailCard
            key={selectedStore.id}
            store={selectedStore}
            onClose={() => setSelectedStoreId(null)}
            onSetStatus={handleSetStatus}
            onSetNotes={setStoreNotes}
            onSaveCustomPhone={saveCustomPhone}
            onClearCustomPhone={clearCustomPhone}
            onNextCall={handleNextCall}
            hasNextCall={Boolean(nextCallCandidate)}
          />
        </div>
      )}

      {/* Discreet celebratory confetti on PS5 found */}
      <ConfettiBurst triggerKey={confettiKey} />
    </main>
  );
}
