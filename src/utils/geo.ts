import type { Feature, FeatureCollection, Point, Polygon } from 'geojson';

const EARTH_RADIUS_KM = 6371.0088;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes the great-circle Haversine distance in kilometers between two WGS84 points.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Formats distance cleanly in French (e.g. "0,8 km", "14,2 km").
 */
export function formatDistanceKm(km: number): string {
  if (km < 10) {
    return `${km.toFixed(1).replace('.', ',')} km`;
  }
  return `${Math.round(km)} km`;
}

/**
 * Generates a geodesic GeoJSON Polygon ring representing a circle of `radiusKm` around [lon, lat].
 * Uses spherical destination-point math so circles remain accurate at 48.85°N latitude.
 */
export function createGeoCircleFeature(
  lat: number,
  lon: number,
  radiusKm: number,
  properties: Record<string, unknown> = {},
  steps = 96,
): Feature<Polygon> {
  const coords: [number, number][] = [];
  const latRad = toRad(lat);
  const lonRad = toRad(lon);
  const angularDist = radiusKm / EARTH_RADIUS_KM;

  for (let i = 0; i <= steps; i++) {
    const bearing = (2 * Math.PI * i) / steps;
    const destLat = Math.asin(
      Math.sin(latRad) * Math.cos(angularDist) +
        Math.cos(latRad) * Math.sin(angularDist) * Math.cos(bearing),
    );
    const destLon =
      lonRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularDist) * Math.cos(latRad),
        Math.cos(angularDist) - Math.sin(latRad) * Math.sin(destLat),
      );
    coords.push([(destLon * 180) / Math.PI, (destLat * 180) / Math.PI]);
  }

  return {
    type: 'Feature',
    properties: {
      radiusKm,
      ...properties,
    },
    geometry: {
      type: 'Polygon',
      coordinates: [coords],
    },
  };
}

/**
 * Computes a point directly north (bearing 0°) at `radiusKm` from [lon, lat],
 * useful for placing radar distance ring labels ("20 km", "40 km", "80 km").
 */
export function getNorthPointAtRadius(
  lat: number,
  lon: number,
  radiusKm: number,
): [number, number] {
  const deltaLat = (radiusKm / EARTH_RADIUS_KM) * (180 / Math.PI);
  return [lon, lat + deltaLat];
}

/**
 * Builds the GeoJSON FeatureCollection containing the concentric radar rings (20 / 40 / 80 km)
 * plus optional active filter ring.
 */
export function buildRadarGeoJSON(
  lat: number,
  lon: number,
  activeRadiusKm: number,
): {
  polygons: FeatureCollection<Polygon>;
  labels: FeatureCollection<Point>;
} {
  const rings = [80, 40, 20];
  const polygonFeatures: Feature<Polygon>[] = rings.map((r) =>
    createGeoCircleFeature(lat, lon, r, {
      kind: r === 80 ? 'outer' : 'inner',
      radiusKm: r,
    }),
  );

  // Add active filter circle when user narrows the slider below 80 km
  if (activeRadiusKm < 80) {
    polygonFeatures.push(
      createGeoCircleFeature(lat, lon, activeRadiusKm, {
        kind: 'active',
        radiusKm: activeRadiusKm,
      }),
    );
  }

  const labelFeatures: Feature<Point>[] = rings.map((r) => ({
    type: 'Feature',
    properties: {
      label: `${r} km`,
      kind: r === 80 ? 'outer' : 'inner',
    },
    geometry: {
      type: 'Point',
      coordinates: getNorthPointAtRadius(lat, lon, r),
    },
  }));

  return {
    polygons: { type: 'FeatureCollection', features: polygonFeatures },
    labels: { type: 'FeatureCollection', features: labelFeatures },
  };
}

/**
 * Builds a direct Google Maps directions URL to a store.
 */
export function buildGoogleMapsDirectionsUrl(
  lat: number,
  lon: number,
  storeName?: string,
): string {
  const destination = storeName
    ? `${storeName} @${lat.toFixed(6)},${lon.toFixed(6)}`
    : `${lat.toFixed(6)},${lon.toFixed(6)}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}
