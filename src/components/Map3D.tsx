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
  expr.push('#38BDF8');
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
  const [zoomLevel, setZoomLevel] = useState(8.85);
  const [mapReady, setMapReady] = useState(false);

  // Sync lookup ref for click events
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

  // Latest data refs for initial style.load hydration
  const storesGeoJSONRef = useRef(storesGeoJSON);
  storesGeoJSONRef.current = storesGeoJSON;
  const radarGeoJSONRef = useRef(radarGeoJSON);
  radarGeoJSONRef.current = radarGeoJSON;
  const selectedIdRef = useRef(selectedStoreId);
  selectedIdRef.current = selectedStoreId;

  const setupCustomLayers = useCallback((map: maplibregl.Map) => {
    const style = map.getStyle();
    const layers = style?.layers ?? [];

    // Locate first symbol layer so 3D buildings and radar rings stay beneath map labels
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

    // 1. 3D Building Extrusion Layer (OpenMapTiles vector buildings)
    if (map.getSource('openmaptiles') && !map.getLayer('ps5-buildings-3d')) {
      try {
        map.setLight({
          anchor: 'viewport',
          color: '#e2e8f0',
          intensity: 0.45,
          position: [1.3, 210, 35],
        });
      } catch {
        // ignore if style lacks light support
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
              '#222a38',
              18,
              '#2e3a4f',
              45,
              '#3e4f6d',
              100,
              '#53698d',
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
              0.88,
            ],
            'fill-extrusion-vertical-gradient': true,
          },
        },
        beforeLabelId,
      );
    }

    // 2. Radar Circle Sources & Layers (20 km, 40 km, 80 km + active filter ring)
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
            'fill-color': '#0ea5e9',
            'fill-opacity': 0.032,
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
            'fill-color': '#38bdf8',
            'fill-opacity': 0.055,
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
            'line-color': 'rgba(148, 163, 184, 0.25)',
            'line-width': 1,
            'line-dasharray': [4, 4],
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
            'line-color': 'rgba(56, 189, 248, 0.48)',
            'line-width': 1.6,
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
            'line-color': 'rgba(56, 189, 248, 0.85)',
            'line-width': 2,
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
          'text-size': 10.5,
          'text-letter-spacing': 0.08,
          'text-offset': [0, -0.7],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': [
            'case',
            ['==', ['get', 'kind'], 'outer'],
            'rgba(125, 211, 252, 0.78)',
            'rgba(161, 161, 170, 0.65)',
          ],
          'text-halo-color': 'rgba(9, 11, 16, 0.9)',
          'text-halo-width': 1.4,
        },
      });
    }

    // 3. Stores GeoJSON Source & Smart Status-Aware Layers
    if (!map.getSource('ps5-stores')) {
      map.addSource('ps5-stores', {
        type: 'geojson',
        data: storesGeoJSONRef.current,
      });
    }

    const brandColorExpr = createBrandColorExpression();

    // 3a. Called — No Stock (Matte gray, reduced opacity, beneath active stores)
    if (!map.getLayer('ps5-stores-called')) {
      map.addLayer({
        id: 'ps5-stores-called',
        type: 'circle',
        source: 'ps5-stores',
        filter: ['==', ['get', 'status'], 'called_no_stock'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 4.2, 12, 6.2, 16, 8.2],
          'circle-color': '#52525b',
          'circle-opacity': 0.42,
          'circle-stroke-width': 1.2,
          'circle-stroke-color': '#18181b',
          'circle-stroke-opacity': 0.55,
        },
      });
    }

    // 3b. Active (todo) soft luminous halo
    if (!map.getLayer('ps5-stores-todo-halo')) {
      map.addLayer({
        id: 'ps5-stores-todo-halo',
        type: 'circle',
        source: 'ps5-stores',
        filter: ['==', ['get', 'status'], 'todo'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 9.5, 12, 14, 16, 18],
          'circle-color': brandColorExpr,
          'circle-opacity': 0.2,
          'circle-blur': 0.72,
        },
      });
    }

    // 3c. Active (todo) core marker colored by brand
    if (!map.getLayer('ps5-stores-todo')) {
      map.addLayer({
        id: 'ps5-stores-todo',
        type: 'circle',
        source: 'ps5-stores',
        filter: ['==', ['get', 'status'], 'todo'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 5.2, 12, 7.6, 16, 10],
          'circle-color': brandColorExpr,
          'circle-opacity': 0.96,
          'circle-stroke-width': ['case', ['get', 'isCulturalSpace'], 2.2, 1.6],
          'circle-stroke-color': ['case', ['get', 'isCulturalSpace'], '#fbbf24', '#090b10'],
        },
      });
    }

    // 3d. Base WebGL hit circles for callback & found (paired with interactive DOM badges on top)
    if (!map.getLayer('ps5-stores-special')) {
      map.addLayer({
        id: 'ps5-stores-special',
        type: 'circle',
        source: 'ps5-stores',
        filter: ['in', ['get', 'status'], ['literal', ['callback_delivery', 'found']]],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 6.5, 12, 9, 16, 11],
          'circle-color': [
            'match',
            ['get', 'status'],
            'found',
            '#10b981',
            'callback_delivery',
            '#f59e0b',
            '#38bdf8',
          ],
          'circle-opacity': 0.85,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    // 3e. Selected Store Highlight Halo
    if (!map.getLayer('ps5-stores-selected')) {
      map.addLayer({
        id: 'ps5-stores-selected',
        type: 'circle',
        source: 'ps5-stores',
        filter: ['==', ['get', 'id'], selectedIdRef.current ?? ''],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 12, 12, 16, 16, 20],
          'circle-color': 'rgba(255, 255, 255, 0.08)',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#f4f4f5',
        },
      });
    }

    // 3f. Store Name Labels when zoomed into neighborhood level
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
          'text-offset': [0, 1.35],
          'text-anchor': 'top',
          'text-max-width': 16,
        },
        paint: {
          'text-color': [
            'case',
            ['==', ['get', 'status'], 'called_no_stock'],
            'rgba(161, 161, 170, 0.55)',
            '#f4f4f5',
          ],
          'text-halo-color': 'rgba(9, 11, 16, 0.92)',
          'text-halo-width': 1.5,
        },
      });
    }

    styleReadyRef.current = true;
    setMapReady(true);
  }, []);

  // Initialize MapLibre instance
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
        customAttribution: 'Données magasins © OpenStreetMap',
      }),
      'bottom-right',
    );

    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 14,
      maxWidth: '260px',
    });
    popupRef.current = popup;

    map.on('style.load', () => {
      setupCustomLayers(map);
    });

    map.on('error', (ev) => {
      // Fallback to Carto Dark Matter only if the OpenFreeMap style itself fails to load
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

    map.on('zoom', () => {
      setZoomLevel(map.getZoom());
    });

    const interactiveLayers = ['ps5-stores-todo', 'ps5-stores-called', 'ps5-stores-special'];

    const handleLayerMouseMove = (e: maplibregl.MapLayerMouseEvent) => {
      const feat = e.features?.[0];
      if (!feat || feat.geometry.type !== 'Point') return;
      map.getCanvas().style.cursor = 'pointer';

      const props = feat.properties as Record<string, unknown>;
      const coords = feat.geometry.coordinates as [number, number];
      const status = String(props.status || 'todo');
      const statusLabel =
        status === 'found'
          ? '<span style="color:#34d399;font-weight:600">PS5 TROUVÉE !</span>'
          : status === 'callback_delivery'
            ? '<span style="color:#fbbf24;font-weight:600">Livraison / À rappeler</span>'
            : status === 'called_no_stock'
              ? '<span style="color:#a1a1aa">Déjà appelé — Pas de stock</span>'
              : '<span style="color:#38bdf8">À appeler</span>';

      const phoneHtml =
        props.phoneStatus === 'free' && props.phone
          ? `<div style="font-family:var(--font-mono);font-size:11px;color:#34d399;margin-top:3px">${escapeHtml(String(props.phone))}</div>`
          : `<div style="font-size:10.5px;color:#fbbf24;margin-top:3px">Numéro gratuit à vérifier</div>`;

      popup
        .setLngLat(coords)
        .setHTML(
          `<div style="line-height:1.35">
            <div style="font-weight:600;font-size:12.5px;color:#fafafa">${escapeHtml(String(props.name || ''))}</div>
            <div style="font-size:11px;color:#a1a1aa;margin-top:1px">${escapeHtml(String(props.brandLabel || ''))} · ${formatDistanceKm(Number(props.distanceKm || 0))}</div>
            ${phoneHtml}
            <div style="font-size:10.5px;margin-top:4px;border-top:1px solid rgba(255,255,255,0.08);padding-top:3px">${statusLabel}</div>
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

  // Update Stores GeoJSON reactively
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const src = map.getSource('ps5-stores') as maplibregl.GeoJSONSource | undefined;
    src?.setData(storesGeoJSON);
  }, [storesGeoJSON, mapReady]);

  // Update Radar Circles GeoJSON reactively
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const polySrc = map.getSource('ps5-radar-polygons') as maplibregl.GeoJSONSource | undefined;
    const lblSrc = map.getSource('ps5-radar-labels') as maplibregl.GeoJSONSource | undefined;
    polySrc?.setData(radarGeoJSON.polygons);
    lblSrc?.setData(radarGeoJSON.labels);
  }, [radarGeoJSON, mapReady]);

  // Update selected store halo filter reactively
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getLayer('ps5-stores-selected')) return;
    map.setFilter('ps5-stores-selected', ['==', ['get', 'id'], selectedStoreId ?? '']);
  }, [selectedStoreId, mapReady]);

  // Update Origin Beacon DOM Marker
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

  // Sync Animated Pulse Markers (PS5 FOUND) & Clock Markers (Livraison / Rappel)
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
            ? `PS5 TROUVÉE — ${store.name}`
            : `Livraison / Rappel — ${store.name}`;
        el.style.zIndex = st === 'found' ? '30' : '20';

        if (st === 'found') {
          el.className = 'ps5-found-marker';
          el.innerHTML = `
            <span class="ps5-found-marker__ring"></span>
            <span class="ps5-found-marker__ring ps5-found-marker__ring--delay"></span>
            <span class="ps5-found-marker__core"></span>
          `;
        } else {
          el.className = 'ps5-callback-marker';
          el.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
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

    // Clean up removed or status-changed special markers
    for (const [key, marker] of specialMarkersRef.current.entries()) {
      if (!activeSpecialIds.has(key)) {
        marker.remove();
        specialMarkersRef.current.delete(key);
      }
    }
  }, [stores, mapReady]);

  // Imperative camera API
  const flyToStore = useCallback((store: StoreWithMeta) => {
    const map = mapRef.current;
    if (!map) return;
    const currentPitch = map.getPitch();
    map.flyTo({
      center: [store.lon, store.lat],
      zoom: Math.max(map.getZoom(), 15.2),
      pitch: currentPitch > 10 ? 58 : 0,
      bearing: currentPitch > 10 ? -18 : 0,
      duration: 1100,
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
        duration: 900,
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
      map.easeTo({ pitch: 0, bearing: 0, duration: 550 });
      setIs3D(false);
    } else {
      map.easeTo({ pitch: 52, bearing: -15, duration: 550 });
      setIs3D(true);
    }
  };

  const resetNorth = () => {
    mapRef.current?.easeTo({ bearing: 0, duration: 450 });
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#090b10]">
      <div ref={containerRef} id="ps5-map-canvas" className="h-full w-full" />

      {/* Top-right floating 3D telemetry & quick controls */}
      <div className="pointer-events-auto absolute top-4 right-4 z-20 flex flex-col items-end gap-2">
        <div className="glass-chip flex items-center gap-1 rounded-xl p-1">
          <button
            type="button"
            id="map-toggle-3d-btn"
            onClick={toggle2D3D}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              is3D
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-zinc-300 hover:bg-white/[0.08] hover:text-white'
            }`}
            title="Basculer entre la vue 3D inclinée et la vue 2D à plat"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{is3D ? '3D' : '2D'}</span>
          </button>

          <div className="h-4 w-px bg-white/10" />

          <button
            type="button"
            id="map-recenter-btn"
            onClick={() => recenter()}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
            title="Recentrer sur le radar 80 km"
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Recentrer</span>
          </button>

          <div className="h-4 w-px bg-white/10" />

          <button
            type="button"
            onClick={resetNorth}
            className="rounded-lg p-1.5 text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
            title="Réinitialiser l'orientation Nord"
          >
            <Compass
              className="h-3.5 w-3.5 transition-transform duration-150"
              style={{ transform: `rotate(${-bearing}deg)` }}
            />
          </button>

          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn({ duration: 250 })}
            className="rounded-lg p-1.5 text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
            title="Zoomer"
            aria-label="Zoomer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut({ duration: 250 })}
            className="rounded-lg p-1.5 text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
            title="Dézoomer"
            aria-label="Dézoomer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Subtle zoom / 3D building hint */}
        <div className="glass-chip hidden items-center gap-2 rounded-lg px-2.5 py-1 text-[10.5px] text-zinc-400 md:flex">
          <span className="font-mono-num text-zinc-300">Z{zoomLevel.toFixed(1)}</span>
          <span className="text-zinc-600">•</span>
          <span>
            {zoomLevel >= 12.5
              ? 'Bâtiments 3D actifs'
              : 'Zoomez ou sélectionnez un magasin pour la 3D'}
          </span>
        </div>
      </div>

      {/* Bottom-right compact legend */}
      <div className="pointer-events-auto absolute right-4 bottom-8 z-10 hidden sm:block">
        <div className="glass-chip flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-1.5 text-[11px] text-zinc-300">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" />
            E.Leclerc
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
            Auchan
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#38BDF8]" />
            Carrefour
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F97316]" />
            High-Tech
          </span>
          <span className="h-3 w-px bg-white/10" />
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-600 opacity-60" />
            Appelé
          </span>
          <span className="flex items-center gap-1.5 text-amber-300">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Rappel
          </span>
          <span className="flex items-center gap-1.5 text-emerald-300">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
            PS5 !
          </span>
        </div>
      </div>
    </div>
  );
});
