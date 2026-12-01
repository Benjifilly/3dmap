import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Map3D, type Map3DHandle } from './components/Map3D';
import { Sidebar } from './components/Sidebar';
import { StoreDetailCard } from './components/StoreDetailCard';
import { DEFAULT_USER_STATE, useStoreTracker } from './hooks/useStoreTracker';
import {
  BRAND_CONFIG,
  BRAND_ONLINE_STOCK_URLS,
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

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const input = document.createElement('input');
      input.value = text;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      const ok = document.execCommand('copy');
      input.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'neutral' | 'emerald';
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
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const mapRef = useRef<Map3DHandle>(null);

  const {
    records,
    origin,
    prefs,
    setStoreStatus,
    markCheckedOnline,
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

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'neutral') => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }, []);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedStoreId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  const storesInRadius = useMemo(
    () => allEnrichedStores.filter((s) => s.distanceKm <= prefs.maxDistanceKm),
    [allEnrichedStores, prefs.maxDistanceKm],
  );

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

  const selectedStore = useMemo(
    () => (selectedStoreId ? allEnrichedStores.find((s) => s.id === selectedStoreId) ?? null : null),
    [allEnrichedStores, selectedStoreId],
  );

  const nextCallCandidate = useMemo(() => {
    const candidates = visibleStores
      .filter((s) => s.userState.status === 'todo' && s.effectivePhoneStatus === 'free')
      .sort((a, b) => a.distanceKm - b.distanceKm);

    if (candidates.length === 0) return null;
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
      showToast('Aucun magasin non appelé avec numéro gratuit dans ce filtre.');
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
        showToast('PS5 trouvée — magasin marqué en vert sur la carte.', 'emerald');
      } else if (status === 'called_no_stock' && prefs.hideCalled) {
        showToast('Magasin marqué appelé et masqué.');
      }
    },
    [records, setStoreStatus, prefs.hideCalled, showToast],
  );

  const handleCheckOnline = useCallback(
    async (store: StoreWithMeta) => {
      const targetUrl = BRAND_ONLINE_STOCK_URLS[store.brand];
      const valueToCopy = store.postcode || store.city;

      markCheckedOnline(store.id);

      if (valueToCopy) {
        await copyTextToClipboard(valueToCopy);
        if (store.postcode) {
          showToast(`Code postal ${store.postcode} copié — colle-le dans 'Choisir mon magasin'`);
        } else {
          showToast(`Ville ${store.city} copiée — colle-la dans 'Choisir mon magasin'`);
        }
      } else {
        showToast(`Ouverture du catalogue PS5 ${store.brandLabel}`);
      }

      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    },
    [markCheckedOnline, showToast],
  );

  const handleSelectOrigin = useCallback(
    (nextOrigin: OriginPoint) => {
      setOrigin(nextOrigin);
      mapRef.current?.recenter(nextOrigin);
      showToast(`Départ : ${nextOrigin.label}`);
    },
    [setOrigin, showToast],
  );

  const handleResetOrigin = useCallback(() => {
    resetOrigin();
    mapRef.current?.recenter({
      label: 'Paris (Centre)',
      lat: 48.8566,
      lon: 2.3522,
      isDefault: true,
    });
    showToast('Point de départ recentré sur Paris.');
  }, [resetOrigin, showToast]);

  const handleExportJson = useCallback(() => {
    exportToJson();
    showToast('Sauvegarde JSON exportée.');
  }, [exportToJson, showToast]);

  const handleImportJson = useCallback(
    (rawText: string) => {
      const res = importFromJson(rawText);
      if (res.ok) {
        showToast(`${res.importedCount} fiches importées.`);
      } else {
        showToast(res.error ?? 'Échec de l’import JSON.');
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
    showToast('Suivi réinitialisé.');
  }, [resetAll, showToast]);

  if (loading) {
    return (
      <main className="flex h-screen w-screen flex-col items-center justify-center bg-[#09090B] text-[#F4F4F5]">
        <div className="surface-panel flex items-center gap-2.5 rounded-xl px-5 py-3.5 text-xs text-[#A1A1AA]">
          <Loader2 className="h-4 w-4 animate-spin text-[#F4F4F5]" />
          <span>Chargement de PS5 Radar IDF…</span>
        </div>
      </main>
    );
  }

  if (loadError || !dataset) {
    return (
      <main className="flex h-screen w-screen flex-col items-center justify-center bg-[#09090B] p-6 text-[#F4F4F5]">
        <div className="surface-panel max-w-md rounded-xl p-6 text-center">
          <AlertTriangle className="mx-auto h-5 w-5 text-[#A1A1AA]" />
          <h1 className="mt-3 text-sm font-semibold text-[#F4F4F5]">Cache magasins introuvable</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
            Impossible de charger <code>public/data/stores.json</code> ({loadError}). Exécutez dans
            PowerShell :
          </p>
          <pre className="mt-3 rounded-md border border-white/[0.08] bg-[#09090B] px-3 py-2 text-xs text-[#F4F4F5]">
            npm run fetch-stores
          </pre>
        </div>
      </main>
    );
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#09090B]">
      {/* Fullscreen 3D Map */}
      <Map3D
        ref={mapRef}
        stores={visibleStores}
        origin={origin}
        maxDistanceKm={prefs.maxDistanceKm}
        selectedStoreId={selectedStoreId}
        onSelectStore={handleSelectStore}
      />

      {/* Discreet Native Toast Notification */}
      {toast && (
        <div
          id="app-toast"
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-3 left-1/2 z-50 -translate-x-1/2"
        >
          <div className="surface-floating animate-panel-enter flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#F4F4F5]">
            {toast.tone === 'emerald' ? (
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />
            ) : (
              <Check className="h-3.5 w-3.5 shrink-0 text-[#A1A1AA]" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Left Collapsible Sidebar */}
      <div className="pointer-events-none fixed inset-y-0 left-0 z-20 p-3">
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

      {/* Right Store Detail Card */}
      {selectedStore && (
        <div className="pointer-events-none fixed right-3 bottom-12 z-30 flex w-[calc(100vw-1.5rem)] justify-end sm:top-14 sm:bottom-auto sm:w-auto">
          <StoreDetailCard
            key={selectedStore.id}
            store={selectedStore}
            onClose={() => setSelectedStoreId(null)}
            onSetStatus={handleSetStatus}
            onCheckOnline={handleCheckOnline}
            onSetNotes={setStoreNotes}
            onSaveCustomPhone={saveCustomPhone}
            onClearCustomPhone={clearCustomPhone}
            onNextCall={handleNextCall}
            hasNextCall={Boolean(nextCallCandidate)}
          />
        </div>
      )}
    </main>
  );
}
