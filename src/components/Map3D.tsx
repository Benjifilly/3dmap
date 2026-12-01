import type { FeatureCollection, Point } from 'geojson';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Compass, Crosshair, Layers, Minus, Plus } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BRAND_CONFIG, type OriginPoint, type StoreWithMeta } from '../types/store';
import { buildRadarGeoJSON, formatDistanceKm } from '../utils/geo';

maplibregl.setWorkerUrl(
  typeof window !== 'undefined'
    ? new URL(maplibreWorkerUrl, window.location.href).href
    : maplibreWorkerUrl,
);

const PRIMARY_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const FALLBACK_STYLE_URL = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

export interface Map3DHandle {
  flyToStore: (store: StoreWithMeta) => void;
  recenter: (targetOrigin?: OriginPoint) => void;
}

interface Map3DProps {
  stores: StoreWithMeta[];
  origin: OriginPoint;
  maxDistanceKm: number;
  selectedStoreId: string | null;
  onSelectStore: (store: StoreWithMeta) => void;
}

function getZoomForRadius(radiusKm: number): number {
  if (radiusKm <= 15) return 11.1;
  if (radiusKm <= 30) return 10.2;
  if (radiusKm <= 55) return 9.4;
  return 8.85;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createBrandColorExpression(): maplibregl.ExpressionSpecification {
  const expr: (string | maplibregl.ExpressionSpecification)[] = ['match', ['get', 'brand']];
  for (const cfg of Object.values(BRAND_CONFIG)) {
    expr.push(cfg.key, cfg.color);
  }
  expr.push('#A1A1AA');
  return expr as unknown as maplibregl.ExpressionSpecification;
}

function buildStoresGeoJSON(stores: StoreWithMeta[]): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: stores.map((s) => ({
      type: 'Feature',
      id: s.osmId,
      properties: {
        id: s.id,
        name: s.name,
        brand: s.brand,
        brandLabel: s.brandLabel,
        isCulturalSpace: Boolean(s.isCulturalSpace),
        status: s.userState.status,
        city: s.city,
        department: s.department,
        distanceKm: Number(s.distanceKm.toFixed(1)),
        phone: s.effectivePhone ?? '',
        phoneStatus: s.effectivePhoneStatus,
      },
      geometry: {
        type: 'Point',
        coordinates: [s.lon, s.lat],
      },
    })),
  };
}

export const Map3D = forwardRef<Map3DHandle, Map3DProps>(function Map3D(
  { stores, origin, maxDistanceKm, selectedStoreId, onSelectStore },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const originMarkerRef = useRef<maplibregl.Marker | null>(null);
  const specialMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const styleReadyRef = useRef(false);
  const fallbackUsedRef = useRef(false);

  const storesByIdRef = useRef<Map<string, StoreWithMeta>>(new Map());
  const onSelectStoreRef = useRef(onSelectStore);
  onSelectStoreRef.current = onSelectStore;

  const [is3D, setIs3D] = useState(true);
  const [bearing, setBearing] = useState(-15);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    const map = new Map<string, StoreWithMeta>();
    for (const s of stores) map.set(s.id, s);
    storesByIdRef.current = map;
  }, [stores]);

  const storesGeoJSON = useMemo(() => buildStoresGeoJSON(stores), [stores]);
  const radarGeoJSON = useMemo(
    () => buildRadarGeoJSON(origin.lat, origin.lon, maxDistanceKm),
    [origin.lat, origin.lon, maxDistanceKm],
  );

  const storesGeoJSONRef = useRef(storesGeoJSON);
  storesGeoJSONRef.current = storesGeoJSON;
  const radarGeoJSONRef = useRef(radarGeoJSON);
  radarGeoJSONRef.current = radarGeoJSON;
  const selectedIdRef = useRef(selectedStoreId);
  selectedIdRef.current = selectedStoreId;

  const setupCustomLayers = useCallback((map: maplibregl.Map) => {
    const style = map.getStyle();
    const layers = style?.layers ?? [];

    const firstSymbolLayer = layers.find(
      (layer) =>
        layer.type === 'symbol' &&
        layer.layout &&
        Boolean((layer.layout as Record<string, unknown>)['text-field']),
    );
    const beforeLabelId = firstSymbolLayer?.id;
    const rawStyleFont = (firstSymbolLayer?.layout as Record<string, unknown> | undefined)?.[
      'text-font'
    ];
    const styleTextFont =
      Array.isArray(rawStyleFont) && rawStyleFont.every((f) => typeof f === 'string')
        ? (rawStyleFont as string[])
        : ['Noto Sans Regular'];

    // Subtle Apple Maps Dark contrast refinement on base dark tiles
    try {
      if (map.getLayer('background')) {
        map.setPaintProperty('background', 'background-color', '#09090B');
      }
      if (map.getLayer('water')) {
        map.setPaintProperty('water', 'fill-color', '#141519');
      }
    } catch {
      // ignore if fallback style uses different layer ids
    }

    // 1. Architectural 3D Building Extrusions (matte zinc tones, clean directional lighting)
    if (map.getSource('openmaptiles') && !map.getLayer('ps5-buildings-3d')) {
      try {
        map.setLight({
          anchor: 'viewport',
          color: '#e4e4e7',
          intensity: 0.42,
          position: [1.25, 210, 38],
        });
      } catch {
        // ignore if unsupported
      }

      map.addLayer(
        {
          id: 'ps5-buildings-3d',
          type: 'fill-extrusion',
          source: 'openmaptiles',
          'source-layer': 'building',
          minzoom: 12.2,
          filter: ['!', ['has', 'hide_3d']],
          paint: {
            'fill-extrusion-color': [
              'interpolate',
              ['linear'],
              ['coalesce', ['get', 'render_height'], 12],
              0,
              '#18181c',
              18,
              '#222228',
              45,
              '#2e2e36',
              100,
              '#3d3d47',
            ],
            'fill-extrusion-height': [
              'interpolate',
              ['linear'],
              ['zoom'],
              12.2,
              0,
              13.4,
              ['coalesce', ['get', 'render_height'], 12],
            ],
            'fill-extrusion-base': [
              'interpolate',
              ['linear'],
              ['zoom'],
              12.2,
              0,
              13.4,
              ['coalesce', ['get', 'render_min_height'], 0],
            ],
            'fill-extrusion-opacity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              12.2,
              0.0,
              13.2,
              0.9,
            ],
            'fill-extrusion-vertical-gradient': true,
          },
        },
        beforeLabelId,
      );
    }

    // 2. Understated Monochrome Radar Circles (20 / 40 / 80 km + active radius)
    if (!map.getSource('ps5-radar-polygons')) {
      map.addSource('ps5-radar-polygons', {
        type: 'geojson',
        data: radarGeoJSONRef.current.polygons,
      });
    }
    if (!map.getSource('ps5-radar-labels')) {
      map.addSource('ps5-radar-labels', {
        type: 'geojson',
        data: radarGeoJSONRef.current.labels,
      });
    }

    if (!map.getLayer('ps5-radar-fill-outer')) {
      map.addLayer(
        {
          id: 'ps5-radar-fill-outer',
          type: 'fill',
          source: 'ps5-radar-polygons',
          filter: ['==', ['get', 'kind'], 'outer'],
          paint: {
            'fill-color': '#ffffff',
            'fill-opacity': 0.014,
          },
        },
        beforeLabelId,
      );
    }

    if (!map.getLayer('ps5-radar-fill-active')) {
      map.addLayer(
        {
          id: 'ps5-radar-fill-active',
          type: 'fill',
          source: 'ps5-radar-polygons',
          filter: ['==', ['get', 'kind'], 'active'],
          paint: {
            'fill-color': '#ffffff',
            'fill-opacity': 0.025,
          },
        },
        beforeLabelId,
      );
    }

    if (!map.getLayer('ps5-radar-ring-inner')) {
      map.addLayer(
        {
          id: 'ps5-radar-ring-inner',
          type: 'line',
          source: 'ps5-radar-polygons',
          filter: ['==', ['get', 'kind'], 'inner'],
          paint: {
            'line-color': 'rgba(255, 255, 255, 0.12)',
            'line-width': 1,
            'line-dasharray': [3, 4],
          },
        },
        beforeLabelId,
      );
    }

    if (!map.getLayer('ps5-radar-ring-outer')) {
      map.addLayer(
        {
          id: 'ps5-radar-ring-outer',
          type: 'line',
          source: 'ps5-radar-polygons',
          filter: ['==', ['get', 'kind'], 'outer'],
          paint: {
            'line-color': 'rgba(255, 255, 255, 0.28)',
            'line-width': 1.2,
          },
        },
        beforeLabelId,
      );
    }

    if (!map.getLayer('ps5-radar-ring-active')) {
      map.addLayer(
        {
          id: 'ps5-radar-ring-active',
          type: 'line',
          source: 'ps5-radar-polygons',
          filter: ['==', ['get', 'kind'], 'active'],
          paint: {
            'line-color': 'rgba(244, 244, 245, 0.65)',
            'line-width': 1.4,
          },
        },
        beforeLabelId,
      );
    }

    if (!map.getLayer('ps5-radar-ring-labels')) {
      map.addLayer({
        id: 'ps5-radar-ring-labels',
        type: 'symbol',
        source: 'ps5-radar-labels',
        maxzoom: 11.8,
        layout: {
          'text-field': ['get', 'label'],
          'text-font': styleTextFont,
          'text-size': 10,
          'text-letter-spacing': 0.05,
          'text-offset': [0, -0.65],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': [
            'case',
            ['==', ['get', 'kind'], 'outer'],
            '#a1a1aa',
            '#71717a',
          ],
          'text-halo-color': '#09090b',
          'text-halo-width': 1.5,
        },
      });
    }

    // 3. Minimalist Crisp Store Markers (no halos, clean dark border)
    if (!map.getSource('ps5-stores')) {
      map.addSource('ps5-stores', {
        type: 'geojson',
        data: storesGeoJSONRef.current,
      });
    }

    const brandColorExpr = createBrandColorExpression();

    // 3a. Called — No Stock (Matte muted zinc)
    if (!map.getLayer('ps5-stores-called')) {
      map.addLayer({
        id: 'ps5-stores-called',
        type: 'circle',
        source: 'ps5-stores',
        filter: ['==', ['get', 'status'], 'called_no_stock'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 3.8, 12, 5.4, 16, 7.2],
          'circle-color': '#3f3f46',
          'circle-opacity': 0.45,
          'circle-stroke-width': 1,
          'circle-stroke-color': '#09090b',
          'circle-stroke-opacity': 0.6,
        },
      });
    }

    // 3b. Active (todo) crisp solid circles with thin dark border (zero blur halo)
    if (!map.getLayer('ps5-stores-todo')) {
      map.addLayer({
        id: 'ps5-stores-todo',
        type: 'circle',
        source: 'ps5-stores',
        filter: ['==', ['get', 'status'], 'todo'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 4.6, 12, 6.6, 16, 8.6],
          'circle-color': brandColorExpr,
          'circle-opacity': 0.95,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#09090b',
        },
      });
    }

    // 3c. Base WebGL hit circles for callback & found
    if (!map.getLayer('ps5-stores-special')) {
      map.addLayer({
        id: 'ps5-stores-special',
        type: 'circle',
        source: 'ps5-stores',
        filter: ['in', ['get', 'status'], ['literal', ['callback_delivery', 'found']]],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 5.5, 12, 7.5, 16, 9.5],
          'circle-color': [
            'match',
            ['get', 'status'],
            'found',
            '#10b981',
            'callback_delivery',
            '#f59e0b',
            '#f4f4f5',
          ],
          'circle-opacity': 0.9,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#09090b',
        },
      });
    }

    // 3d. Clean White Focus Ring on Selected Store
    if (!map.getLayer('ps5-stores-selected')) {
      map.addLayer({
        id: 'ps5-stores-selected',
        type: 'circle',
        source: 'ps5-stores',
        filter: ['==', ['get', 'id'], selectedIdRef.current ?? ''],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 9.5, 12, 12.5, 16, 15.5],
          'circle-color': 'rgba(255, 255, 255, 0.04)',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#f4f4f5',
        },
      });
    }

    // 3e. Store Name Labels when zoomed in
    if (!map.getLayer('ps5-stores-labels')) {
      map.addLayer({
        id: 'ps5-stores-labels',
        type: 'symbol',
        source: 'ps5-stores',
        minzoom: 12.2,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': styleTextFont,
          'text-size': 11,
          'text-offset': [0, 1.25],
          'text-anchor': 'top',
          'text-max-width': 16,
        },
        paint: {
          'text-color': [
            'case',
            ['==', ['get', 'status'], 'called_no_stock'],
            '#71717a',
            '#f4f4f5',
          ],
          'text-halo-color': '#09090b',
          'text-halo-width': 1.5,
        },
      });
    }

    styleReadyRef.current = true;
    setMapReady(true);
  }, []);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: PRIMARY_STYLE_URL,
      center: [origin.lon, origin.lat],
      zoom: getZoomForRadius(maxDistanceKm),
      pitch: 50,
      bearing: -15,
      maxPitch: 75,
      minZoom: 6.5,
      maxZoom: 18.5,
      attributionControl: false,
    });

    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: '© OpenStreetMap',
      }),
      'bottom-right',
    );

    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
      maxWidth: '240px',
    });
    popupRef.current = popup;

    map.on('style.load', () => {
      setupCustomLayers(map);
    });

    map.on('error', (ev) => {
      const msg = String(ev?.error?.message ?? '');
      if (
        !styleReadyRef.current &&
        !fallbackUsedRef.current &&
        ev?.error &&
        !msg.toLowerCase().includes('worker')
      ) {
        fallbackUsedRef.current = true;
        map.setStyle(FALLBACK_STYLE_URL);
      }
    });

    map.on('pitch', () => {
      setIs3D(map.getPitch() > 10);
    });

    map.on('rotate', () => {
      setBearing(map.getBearing());
    });

    const interactiveLayers = ['ps5-stores-todo', 'ps5-stores-called', 'ps5-stores-special'];

    const handleLayerMouseMove = (e: maplibregl.MapLayerMouseEvent) => {
      const feat = e.features?.[0];
      if (!feat || feat.geometry.type !== 'Point') return;
      map.getCanvas().style.cursor = 'pointer';

      const props = feat.properties as Record<string, unknown>;
      const coords = feat.geometry.coordinates as [number, number];
      const status = String(props.status || 'todo');
      const statusHtml =
        status === 'found'
          ? '<span style="color:#10b981;font-weight:500">PS5 trouvée</span>'
          : status === 'callback_delivery'
            ? '<span style="color:#f59e0b;font-weight:500">Livraison / À rappeler</span>'
            : status === 'called_no_stock'
              ? '<span style="color:#71717a">Appelé — Pas de stock</span>'
              : '<span style="color:#a1a1aa">À appeler</span>';

      const phoneHtml =
        props.phoneStatus === 'free' && props.phone
          ? `<div style="font-variant-numeric:tabular-nums;font-size:11px;color:#f4f4f5;margin-top:3px">${escapeHtml(String(props.phone))}</div>`
          : `<div style="font-size:10.5px;color:#71717a;margin-top:3px">N° gratuit à vérifier</div>`;

      popup
        .setLngLat(coords)
        .setHTML(
          `<div style="line-height:1.35">
            <div style="font-weight:600;font-size:12px;color:#f4f4f5">${escapeHtml(String(props.name || ''))}</div>
            <div style="font-size:11px;color:#a1a1aa;margin-top:1px;font-variant-numeric:tabular-nums">${escapeHtml(String(props.brandLabel || ''))} · ${formatDistanceKm(Number(props.distanceKm || 0))}</div>
            ${phoneHtml}
            <div style="font-size:10.5px;margin-top:4px;border-top:1px solid rgba(255,255,255,0.08);padding-top:3px">${statusHtml}</div>
          </div>`,
        )
        .addTo(map);
    };

    const handleLayerMouseLeave = () => {
      map.getCanvas().style.cursor = '';
      popup.remove();
    };

    const handleLayerClick = (e: maplibregl.MapLayerMouseEvent) => {
      const feat = e.features?.[0];
      if (!feat) return;
      const storeId = String((feat.properties as Record<string, unknown>)?.id ?? '');
      const store = storesByIdRef.current.get(storeId);
      if (store) {
        popup.remove();
        onSelectStoreRef.current(store);
      }
    };

    for (const layerId of interactiveLayers) {
      map.on('mousemove', layerId, handleLayerMouseMove);
      map.on('mouseleave', layerId, handleLayerMouseLeave);
      map.on('click', layerId, handleLayerClick);
    }

    mapRef.current = map;
    const specialMarkers = specialMarkersRef.current;

    return () => {
      popup.remove();
      originMarkerRef.current?.remove();
      originMarkerRef.current = null;
      for (const m of specialMarkers.values()) m.remove();
      specialMarkers.clear();
      map.remove();
      mapRef.current = null;
      styleReadyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupCustomLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const src = map.getSource('ps5-stores') as maplibregl.GeoJSONSource | undefined;
    src?.setData(storesGeoJSON);
  }, [storesGeoJSON, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const polySrc = map.getSource('ps5-radar-polygons') as maplibregl.GeoJSONSource | undefined;
    const lblSrc = map.getSource('ps5-radar-labels') as maplibregl.GeoJSONSource | undefined;
    polySrc?.setData(radarGeoJSON.polygons);
    lblSrc?.setData(radarGeoJSON.labels);
  }, [radarGeoJSON, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getLayer('ps5-stores-selected')) return;
    map.setFilter('ps5-stores-selected', ['==', ['get', 'id'], selectedStoreId ?? '']);
  }, [selectedStoreId, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!originMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'origin-beacon';
      el.innerHTML = `<div class="origin-beacon__halo"></div><div class="origin-beacon__dot"></div>`;
      originMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([origin.lon, origin.lat])
        .addTo(map);
    } else {
      originMarkerRef.current.setLngLat([origin.lon, origin.lat]);
    }
  }, [origin.lat, origin.lon, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeSpecialIds = new Set<string>();

    for (const store of stores) {
      const st = store.userState.status;
      if (st !== 'found' && st !== 'callback_delivery') continue;

      const markerKey = `${store.id}:${st}`;
      activeSpecialIds.add(markerKey);

      if (!specialMarkersRef.current.has(markerKey)) {
        const el = document.createElement('div');
        el.title =
          st === 'found'
            ? `PS5 trouvée — ${store.name}`
            : `Livraison / Rappel — ${store.name}`;
        el.style.zIndex = st === 'found' ? '30' : '20';

        if (st === 'found') {
          el.className = 'ps5-found-marker';
          el.innerHTML = `
            <span class="ps5-found-marker__ring"></span>
            <span class="ps5-found-marker__core"></span>
          `;
        } else {
          el.className = 'ps5-callback-marker';
          el.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
        }

        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const current = storesByIdRef.current.get(store.id);
          if (current) onSelectStoreRef.current(current);
        });

        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([store.lon, store.lat])
          .addTo(map);

        specialMarkersRef.current.set(markerKey, marker);
      }
    }

    for (const [key, marker] of specialMarkersRef.current.entries()) {
      if (!activeSpecialIds.has(key)) {
        marker.remove();
        specialMarkersRef.current.delete(key);
      }
    }
  }, [stores, mapReady]);

  const flyToStore = useCallback((store: StoreWithMeta) => {
    const map = mapRef.current;
    if (!map) return;
    const currentPitch = map.getPitch();
    map.flyTo({
      center: [store.lon, store.lat],
      zoom: Math.max(map.getZoom(), 15.2),
      pitch: currentPitch > 10 ? 58 : 0,
      bearing: currentPitch > 10 ? -18 : 0,
      duration: 950,
      essential: true,
    });
  }, []);

  const recenter = useCallback(
    (targetOrigin?: OriginPoint) => {
      const map = mapRef.current;
      if (!map) return;
      const pt = targetOrigin ?? origin;
      map.flyTo({
        center: [pt.lon, pt.lat],
        zoom: getZoomForRadius(maxDistanceKm),
        pitch: is3D ? 50 : 0,
        bearing: is3D ? -15 : 0,
        duration: 800,
        essential: true,
      });
    },
    [origin, maxDistanceKm, is3D],
  );

  useImperativeHandle(ref, () => ({ flyToStore, recenter }), [flyToStore, recenter]);

  const toggle2D3D = () => {
    const map = mapRef.current;
    if (!map) return;
    if (is3D) {
      map.easeTo({ pitch: 0, bearing: 0, duration: 450 });
      setIs3D(false);
    } else {
      map.easeTo({ pitch: 52, bearing: -15, duration: 450 });
      setIs3D(true);
    }
  };

  const resetNorth = () => {
    mapRef.current?.easeTo({ bearing: 0, duration: 380 });
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#09090B]">
      <div ref={containerRef} id="ps5-map-canvas" className="h-full w-full" />

      {/* Top-right native matte map toolbar */}
      <div className="pointer-events-auto absolute top-3 right-3 z-20">
        <div className="surface-floating flex items-center rounded-lg p-0.5">
          <button
            type="button"
            id="map-toggle-3d-btn"
            onClick={toggle2D3D}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              is3D
                ? 'bg-[#202026] text-[#F4F4F5]'
                : 'text-[#A1A1AA] hover:bg-[#1A1A1F] hover:text-[#F4F4F5]'
            }`}
            title="Basculer entre 3D et 2D"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{is3D ? '3D' : '2D'}</span>
          </button>

          <div className="mx-0.5 h-4 w-px bg-white/[0.08]" />

          <button
            type="button"
            id="map-recenter-btn"
            onClick={() => recenter()}
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] transition-colors hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
            title="Recentrer sur le radar"
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Recentrer</span>
          </button>

          <div className="mx-0.5 h-4 w-px bg-white/[0.08]" />

          <button
            type="button"
            onClick={resetNorth}
            className="rounded-md p-1.5 text-[#A1A1AA] transition-colors hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
            title="Réinitialiser l'orientation Nord"
          >
            <Compass
              className="h-3.5 w-3.5 transition-transform duration-150"
              style={{ transform: `rotate(${-bearing}deg)` }}
            />
          </button>

          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn({ duration: 220 })}
            className="rounded-md p-1.5 text-[#A1A1AA] transition-colors hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
            title="Zoomer"
            aria-label="Zoomer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut({ duration: 220 })}
            className="rounded-md p-1.5 text-[#A1A1AA] transition-colors hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
            title="Dézoomer"
            aria-label="Dézoomer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom-right understated monochrome legend */}
      <div className="pointer-events-auto absolute right-3 bottom-7 z-10 hidden sm:block">
        <div className="surface-floating flex items-center gap-3 rounded-lg px-2.5 py-1.5 text-[11px] text-[#A1A1AA]">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />
            Leclerc
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#EF4444]" />
            Auchan
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#60A5FA]" />
            Carrefour
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#FB923C]" />
            Autres
          </span>
          <span className="h-3 w-px bg-white/[0.08]" />
          <span className="flex items-center gap-1.5 text-[#71717A]">
            <span className="h-2 w-2 rounded-full bg-[#3F3F46]" />
            Appelé
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
            Rappel
          </span>
          <span className="flex items-center gap-1.5 text-[#F4F4F5]">
            <span className="h-2 w-2 rounded-full bg-[#10B981]" />
            PS5
          </span>
        </div>
      </div>
    </div>
  );
});
