#!/usr/bin/env node
/**
 * PS5 Radar IDF 80km — Collecte & préparation des magasins (OpenStreetMap Overpass API)
 *
 * Usage (Windows PowerShell ou Linux/macOS) :
 *   npm run fetch-stores
 *
 * Génère : public/data/stores.json
 * Sources 100 % conformes :
 *   - OpenStreetMap Overpass API (données magasins)
 *   - Base Adresse Nationale api-adresse.data.gouv.fr (complétion ville/code postal manquants)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT_DIR, 'public', 'data', 'stores.json');

const PARIS_CENTER = { lat: 48.8566, lon: 2.3522, label: 'Paris (Centre)' };
const RADIUS_KM = 80;
const DEDUP_DISTANCE_M = 80;

// Bounding box couvrant largement 80 km autour de Paris (filtrage Haversine exact appliqué ensuite)
const BBOX = '48.13,1.24,49.58,3.47';

const OVERPASS_ENDPOINTS = [
  process.env.OVERPASS_URL,
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
].filter(Boolean);

const EARTH_RADIUS_KM = 6371.0088;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Estime grossièrement la surface (m²) de la boîte englobante d'un polygone OSM.
 */
function estimateBoundsAreaM2(bounds) {
  if (!bounds) return 0;
  const { minlat, minlon, maxlat, maxlon } = bounds;
  const midLat = (minlat + maxlat) / 2;
  const heightM = (maxlat - minlat) * 111320;
  const widthM = (maxlon - minlon) * 111320 * Math.cos(toRad(midLat));
  return Math.max(0, heightM * widthM);
}

// ============================================================================
// Traitement strict des numéros de téléphone français (miroir de src/utils/phone.ts)
// ============================================================================

function formatFrenchNational(digits) {
  const clean = digits.replace(/\D/g, '');
  if (clean.length !== 10) return digits.trim();
  return clean.replace(/(\d{2})(?=\d)/g, '$1 ').trim();
}

function toFrenchE164(digits) {
  const clean = digits.replace(/\D/g, '');
  if (clean.length === 10 && clean.startsWith('0')) {
    return `+33${clean.slice(1)}`;
  }
  return clean;
}

function extractFrenchDigits(raw) {
  const cleaned = String(raw)
    .replace(/\((?:0)\)/g, '')
    .replace(/(?:poste|ext\.?|tél\.?|tel\.?|fax)\s*:?\s*\d*/gi, '')
    .trim();

  const hasPlus = cleaned.startsWith('+');
  let digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';

  if (hasPlus && digits.startsWith('33')) {
    digits = digits.slice(2);
    if (digits.length === 9) digits = `0${digits}`;
  } else if (digits.startsWith('0033')) {
    digits = digits.slice(4);
    if (digits.length === 9) digits = `0${digits}`;
  } else if (digits.startsWith('33') && digits.length === 11 && /^[1-9]/.test(digits[2])) {
    digits = `0${digits.slice(2)}`;
  }

  return digits;
}

function classifySinglePhone(raw) {
  const digits = extractFrenchDigits(raw);
  if (!digits) {
    return { status: 'missing', display: null, tel: null, paidDetected: false };
  }

  // Numéros courts (4 chiffres ex. 3235, 3665, 3949) et 118xxx => surtaxés / bloqués
  if (/^\d{4}$/.test(digits) || /^118\d{3}$/.test(digits)) {
    return { status: 'paid', display: null, tel: null, paidDetected: true };
  }

  if (digits.length === 10 && digits.startsWith('0')) {
    if (digits.startsWith('08')) {
      // Seuls les numéros verts 0800 à 0805 sont gratuits
      if (/^080[0-5]\d{6}$/.test(digits)) {
        return {
          status: 'free',
          display: formatFrenchNational(digits),
          tel: toFrenchE164(digits),
          paidDetected: false,
        };
      }
      // 0806–0809, 081x, 082x, 083x–088x, 089x => strictement bloqués
      return { status: 'paid', display: null, tel: null, paidDetected: true };
    }

    // Géographiques (01–05), non-géographiques non surtaxés (09) et mobiles nationaux (06/07)
    if (/^0[1-79]\d{8}$/.test(digits)) {
      return {
        status: 'free',
        display: formatFrenchNational(digits),
        tel: toFrenchE164(digits),
        paidDetected: false,
      };
    }
  }

  return { status: 'missing', display: null, tel: null, paidDetected: false };
}

function parseOsmPhones(tags) {
  const rawValues = [
    tags?.phone,
    tags?.['contact:phone'],
    tags?.['phone:FR'],
    tags?.telephone,
  ].filter(Boolean);

  if (rawValues.length === 0) {
    return { status: 'missing', display: null, tel: null, paidDetected: false };
  }

  const candidates = rawValues
    .join(';')
    .split(/[;/,|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let sawPaid = false;

  for (const cand of candidates) {
    const res = classifySinglePhone(cand);
    if (res.status === 'free') {
      return res;
    }
    if (res.status === 'paid') {
      sawPaid = true;
    }
  }

  if (sawPaid) {
    return { status: 'paid', display: null, tel: null, paidDetected: true };
  }

  return { status: 'missing', display: null, tel: null, paidDetected: false };
}

// ============================================================================
// Filtrage strict des enseignes et exclusion des petits formats / bruit
// ============================================================================

const GLOBAL_EXCLUDED_SHOPS = new Set([
  'bakery',
  'pastry',
  'butcher',
  'convenience',
  'convenience;gas',
  'gas',
  'fuel',
  'outpost',
  'chemist',
  'pharmacy',
  'optician',
  'travel_agency',
  'car_repair',
  'car_parts',
  'tyres',
  'doityourself',
  'garden_centre',
  'florist',
  'jewelry',
  'pet',
  'beauty',
  'perfumery',
  'cosmetics',
  'hairdresser',
  'laundry',
  'dry_cleaning',
  'kitchen',
  'kitchen;bed',
  'furniture',
  'bed',
  'hardware',
  'sports',
  'locksmith',
  'ticket',
  'newsagent',
  'photo',
  'mobile_phone',
  'second_hand',
  'vacant',
  'no',
  'repair',
  'shoes',
  'clothes',
  'tobacco',
  'alcohol',
  'beverages',
]);

const GLOBAL_EXCLUDED_NAME_RE =
  /\b(station[- ]?service|carburant|essence|lavage|parapharmacie|optique|voyages?|man[eè]ge [àa] bijoux|l'auto|centre auto|location|brico|jardi|animalerie|une heure pour soi|parfumerie|traiteur|fleurs?|banque|spectacles?|pressing|coiffure|boulangerie|p[aâ]tisserie|cordonnerie|distributeur|bornes?|parking|click\s*&?\s*collect|relais|drive|chronodrive|darty cuisine|darty literie|boulanger cuisine|fnac connect|fnac voyages|fnac spectacles|fnac photo|carrefour mobile|auchan t[eé]l[eé]com|auchan photo|auchan direct)\b/i;

const WEBSITE_EXCLUDED_RE =
  /\/(city|express|contact|bio|drive|relais|pieton|supermarche|my-?auchan|chronodrive|voyages|optique|parapharmacie|cuisine)[-_/?]/i;

const SMALL_FORMAT_RE =
  /\b(carrefour\s+(city|express|contact|bio|montagne|bon\s*app|proximit[eé]|proxi)|my\s*auchan|auchan\s+(pi[eé]ton|supermarch[eé]|super|express|city|bio|minute)|e\.?\s*leclerc\s+(express|relais|occasion)|leclerc\s+(express|relais)|supeco)\b/i;

const EXCLUDED_WIKIDATA = new Set([
  'Q105857776', // Auchan Supermarché
  'Q2940187', // Carrefour City
  'Q2940190', // Carrefour Express
  'Q2940188', // Carrefour Contact
  'Q35197214', // Carrefour Bio
  'Q127894630', // MyAuchan
]);

function classifyElement(el) {
  const tags = el.tags || {};
  const shop = (tags.shop || '').toLowerCase().trim();
  const brandRaw = (tags.brand || '').trim();
  const nameRaw = (tags.name || '').trim();
  const operatorRaw = (tags.operator || '').trim();
  const wikidata = (tags['brand:wikidata'] || '').trim();
  const websiteRaw = (tags.website || tags['contact:website'] || '').trim();

  if (!shop || GLOBAL_EXCLUDED_SHOPS.has(shop)) return null;
  if (tags.amenity === 'fuel' || tags.amenity === 'pharmacy' || tags.amenity === 'bank' || tags.amenity === 'parcel_locker') {
    return null;
  }
  if (tags.disused === 'yes' || tags['disused:shop']) return null;
  if (EXCLUDED_WIKIDATA.has(wikidata)) return null;

  const combined = `${brandRaw} ${nameRaw}`.trim();
  if (!combined) return null;

  if (
    GLOBAL_EXCLUDED_NAME_RE.test(combined) ||
    SMALL_FORMAT_RE.test(combined) ||
    (websiteRaw && WEBSITE_EXCLUDED_RE.test(websiteRaw))
  ) {
    return null;
  }

  // 1. Espace Culturel E.Leclerc
  const isLeclercText = /\b(e\.?\s*leclerc|leclerc)\b/i.test(`${combined} ${operatorRaw}`);
  const isCulturalText = /espace\s+culturel/i.test(combined);
  if (isLeclercText && isCulturalText) {
    if (['books', 'electronics', 'music', 'video_games', 'department_store', 'variety_store', 'general', 'yes'].includes(shop)) {
      return {
        brand: 'leclerc',
        brandLabel: 'Espace Culturel E.Leclerc',
        isPriority: true,
        isCulturalSpace: true,
        subFormat: 'Espace Culturel',
      };
    }
    return null;
  }

  // 2. E.Leclerc Hypermarchés
  if (isLeclercText) {
    if (['supermarket', 'hypermarket', 'department_store'].includes(shop)) {
      return {
        brand: 'leclerc',
        brandLabel: 'E.Leclerc',
        isPriority: true,
        isCulturalSpace: false,
        subFormat: 'Hypermarché',
      };
    }
    return null;
  }

  // 3. Auchan (Hypermarchés uniquement)
  if (/\bauchan\b/i.test(combined)) {
    if (['supermarket', 'hypermarket', 'department_store'].includes(shop)) {
      return {
        brand: 'auchan',
        brandLabel: 'Auchan',
        isPriority: true,
        isCulturalSpace: false,
        subFormat: 'Hypermarché',
      };
    }
    return null;
  }

  // 4. Carrefour (Hypermarchés + Carrefour Market majeurs uniquement)
  if (/\bcarrefour\b/i.test(combined)) {
    if (!['supermarket', 'hypermarket', 'department_store'].includes(shop)) {
      return null;
    }

    const isMarket = /\bcarrefour\s+market\b/i.test(combined) || wikidata === 'Q2689639';
    if (isMarket) {
      // Ne conserver que les Carrefour Market majeurs (grands bâtiments indépendants hors petits formats urbains)
      const postcode = (tags['addr:postcode'] || '').trim();
      if (postcode.startsWith('75')) return null;

      const areaM2 = estimateBoundsAreaM2(el.bounds);
      const isMajorWay = el.type !== 'node' && areaM2 >= 2200;
      if (!isMajorWay) return null;

      return {
        brand: 'carrefour',
        brandLabel: 'Carrefour Market',
        isPriority: true,
        isCulturalSpace: false,
        subFormat: 'Carrefour Market (Majeur)',
      };
    }

    return {
      brand: 'carrefour',
      brandLabel: 'Carrefour',
      isPriority: true,
      isCulturalSpace: false,
      subFormat: 'Hypermarché',
    };
  }

  // 5. Cultura
  if (/^cultura\b/i.test(brandRaw) || /^cultura\b/i.test(nameRaw) || wikidata === 'Q3007185') {
    if (['books', 'craft', 'art', 'department_store', 'electronics', 'music', 'video_games', 'general', 'variety_store', 'stationery'].includes(shop)) {
      return {
        brand: 'cultura',
        brandLabel: 'Cultura',
        isPriority: false,
        isCulturalSpace: false,
        subFormat: 'Culture & High-Tech',
      };
    }
    return null;
  }

  // 6. Boulanger (strictement électroménager / multimédia — jamais boulangerie !)
  if (
    (/^boulanger(\b|$)/i.test(brandRaw) || /^boulanger(\s|$|-)/i.test(nameRaw) || wikidata === 'Q2921695') &&
    !/boulangerie|p[aâ]tiss/i.test(combined)
  ) {
    if (['electronics', 'appliance', 'computer', 'department_store', 'hifi', 'video_games', 'electrical'].includes(shop)) {
      return {
        brand: 'boulanger',
        brandLabel: 'Boulanger',
        isPriority: false,
        isCulturalSpace: false,
        subFormat: 'High-Tech & Électroménager',
      };
    }
    return null;
  }

  // 7. Darty
  if (/^darty\b/i.test(brandRaw) || /^darty\b/i.test(nameRaw) || wikidata === 'Q2425054') {
    if (['electronics', 'appliance', 'computer', 'department_store', 'hifi', 'video_games', 'electrical'].includes(shop)) {
      return {
        brand: 'darty',
        brandLabel: 'Darty',
        isPriority: false,
        isCulturalSpace: false,
        subFormat: 'High-Tech & Électroménager',
      };
    }
    return null;
  }

  // 8. Fnac
  if (/^fnac\b/i.test(brandRaw) || /^fnac\b/i.test(nameRaw) || wikidata === 'Q676585') {
    if (['electronics', 'books', 'department_store', 'music', 'video_games', 'computer', 'hifi', 'electronics;books;library'].includes(shop)) {
      return {
        brand: 'fnac',
        brandLabel: 'Fnac',
        isPriority: false,
        isCulturalSpace: false,
        subFormat: 'Culture & High-Tech',
      };
    }
    return null;
  }

  // 9. Micromania / Micromania-Zing
  if (/\bmicromania\b/i.test(combined) || wikidata === 'Q3312277') {
    if (['video_games', 'games', 'electronics', 'toys', 'gift', 'department_store'].includes(shop)) {
      return {
        brand: 'micromania',
        brandLabel: 'Micromania',
        isPriority: false,
        isCulturalSpace: false,
        subFormat: 'Jeux Vidéo',
      };
    }
    return null;
  }

  return null;
}

// ============================================================================
// Requêtage Overpass API avec bascule automatique entre miroirs
// ============================================================================

function buildOverpassQuery() {
  const brandRegex =
    '^(E\\.? ?Leclerc|Espace [Cc]ulturel|Auchan|Carrefour|Cultura|Boulanger($| |-)|Darty|Fnac|FNAC|Micromania)';

  return `[out:json][timeout:75];
(
  nwr["shop"]["brand"~"${brandRegex}",i](${BBOX});
  nwr["shop"]["name"~"${brandRegex}",i](${BBOX});
);
out bb tags;`;
}

async function fetchFromOverpass() {
  const query = buildOverpassQuery();
  let lastError = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    console.log(`[Overpass] Interrogation de ${endpoint} ...`);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 85000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'User-Agent': 'PS5-Radar-IDF/1.0 (OpenStreetMap local cache script)',
        },
        body: new URLSearchParams({ data: query }),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        const snippet = (await response.text()).slice(0, 180).replace(/\s+/g, ' ');
        throw new Error(`HTTP ${response.status} — ${snippet}`);
      }

      const data = await response.json();
      if (!Array.isArray(data?.elements)) {
        throw new Error('Réponse Overpass invalide (champ elements manquant)');
      }

      console.log(`[Overpass] Succès : ${data.elements.length} éléments bruts reçus.`);
      return { data, endpoint };
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      console.warn(`[Overpass] Échec sur ${endpoint} : ${err?.message || err}`);
    }
  }

  throw new Error(`Impossible de joindre un serveur Overpass : ${lastError?.message || lastError}`);
}

// ============================================================================
// Enrichissement d'adresse (ville / code postal) via api-adresse.data.gouv.fr
// ============================================================================

function parseCsvLine(line) {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result;
}

async function enrichMissingAddressesWithBAN(stores) {
  const needsGeo = stores.filter((s) => !s.city || !s.postcode || !s.address);
  if (needsGeo.length === 0) return;

  console.log(
    `[BAN] Complétion ville/code postal/adresse pour ${needsGeo.length} magasins via api-adresse.data.gouv.fr ...`,
  );

  // Envoi par lots de 250 lignes max
  const batchSize = 250;
  let enriched = 0;

  for (let start = 0; start < needsGeo.length; start += batchSize) {
    const batch = needsGeo.slice(start, start + batchSize);
    const csvLines = ['id,latitude,longitude'];
    for (const st of batch) {
      csvLines.push(`${st.id},${st.lat.toFixed(6)},${st.lon.toFixed(6)}`);
    }

    const form = new FormData();
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8' });
    form.append('data', blob, 'stores.csv');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);

    try {
      const res = await fetch('https://api-adresse.data.gouv.fr/reverse/csv/', {
        method: 'POST',
        body: form,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        console.warn(`[BAN] Lot ${start} ignoré (HTTP ${res.status})`);
        continue;
      }

      const text = await res.text();
      const lines = text.split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) continue;

      const header = parseCsvLine(lines[0]);
      const idxId = header.indexOf('id');
      const idxName = header.indexOf('result_name');
      const idxPostcode = header.indexOf('result_postcode');
      const idxCity = header.indexOf('result_city');
      const idxLabel = header.indexOf('result_label');

      const mapById = new Map(batch.map((s) => [s.id, s]));

      for (let i = 1; i < lines.length; i++) {
        const cols = parseCsvLine(lines[i]);
        const id = cols[idxId];
        const store = mapById.get(id);
        if (!store) continue;

        const rCity = idxCity >= 0 ? (cols[idxCity] || '').trim() : '';
        const rPostcode = idxPostcode >= 0 ? (cols[idxPostcode] || '').trim() : '';
        const rName = idxName >= 0 ? (cols[idxName] || '').trim() : '';
        const rLabel = idxLabel >= 0 ? (cols[idxLabel] || '').trim() : '';

        let touched = false;
        if (!store.city && rCity) {
          store.city = rCity;
          touched = true;
        }
        if (!store.postcode && /^\d{5}$/.test(rPostcode)) {
          store.postcode = rPostcode;
          store.department = rPostcode.slice(0, 2);
          touched = true;
        }
        if (!store.address && (rName || rLabel)) {
          store.address = rName || rLabel;
          touched = true;
        }
        if (touched) enriched++;
      }
    } catch (err) {
      clearTimeout(timer);
      console.warn(`[BAN] Reverse geocoding indisponible : ${err?.message || err}`);
      break;
    }
  }

  // Fallback commune officielle (geo.api.gouv.fr) pour les quelques magasins situés au cœur de grands centres commerciaux
  const stillMissingCity = stores.filter((s) => !s.city || !s.postcode);
  for (const st of stillMissingCity) {
    try {
      const res = await fetch(
        `https://geo.api.gouv.fr/communes?lat=${st.lat}&lon=${st.lon}&fields=nom,codesPostaux,codeDepartement`,
        { signal: AbortSignal.timeout(6000) },
      );
      if (!res.ok) continue;
      const communes = await res.json();
      const first = Array.isArray(communes) ? communes[0] : null;
      if (!first) continue;
      if (!st.city && first.nom) st.city = first.nom;
      if (!st.postcode && Array.isArray(first.codesPostaux) && first.codesPostaux[0]) {
        st.postcode = first.codesPostaux[0];
      }
      if (!st.department && first.codeDepartement) {
        st.department = String(first.codeDepartement);
      }
      enriched++;
    } catch {
      // ignorer silencieusement en cas d'indisponibilité ponctuelle
    }
  }

  console.log(`[BAN] ${enriched} magasins enrichis avec ville/code postal officiels.`);
}

// ============================================================================
// Construction, déduplication (< 80 m) et nettoyage final
// ============================================================================

function buildAddressFromTags(tags) {
  const num = (tags['addr:housenumber'] || '').trim();
  const street = (tags['addr:street'] || tags['addr:place'] || '').trim();
  const full = (tags['addr:full'] || '').trim();
  if (street) return num ? `${num} ${street}` : street;
  return full;
}

function scoreStoreRichness(store) {
  let score = 0;
  if (store.phoneStatus === 'free') score += 1000;
  else if (store.phoneStatus === 'paid') score += 50;
  if (store.openingHours) score += 30;
  if (store.address) score += 20;
  if (store.city) score += 20;
  if (store.postcode) score += 20;
  if (store.website) score += 15;
  if (store.osmType !== 'node') score += 10;
  if (store.name.length > store.brandLabel.length + 2) score += 8;
  return score;
}

function mergeIntoWinner(winner, donor) {
  if (winner.phoneStatus !== 'free' && donor.phoneStatus === 'free') {
    winner.phone = donor.phone;
    winner.phoneTel = donor.phoneTel;
    winner.phoneStatus = 'free';
    winner.paidPhoneDetected = false;
  } else if (winner.phoneStatus === 'missing' && donor.phoneStatus === 'paid') {
    winner.phoneStatus = 'paid';
    winner.paidPhoneDetected = true;
  }

  if (!winner.openingHours && donor.openingHours) winner.openingHours = donor.openingHours;
  if (!winner.address && donor.address) winner.address = donor.address;
  if (!winner.postcode && donor.postcode) {
    winner.postcode = donor.postcode;
    winner.department = donor.department;
  }
  if (!winner.city && donor.city) winner.city = donor.city;
  if (!winner.website && donor.website) winner.website = donor.website;
  if (donor.name.length > winner.name.length && winner.name.toLowerCase() === winner.brandLabel.toLowerCase()) {
    winner.name = donor.name;
  }
}

function deduplicateStores(candidates) {
  // Trier du plus riche au moins riche pour prioriser les entrées complètes (téléphone gratuit en tête)
  const sorted = [...candidates].sort((a, b) => scoreStoreRichness(b) - scoreStoreRichness(a));
  const kept = [];
  let mergedCount = 0;

  for (const cand of sorted) {
    const bucket = `${cand.brand}:${cand.isCulturalSpace ? 'culturel' : 'main'}`;
    let matchedWinner = null;

    for (const existing of kept) {
      const existingBucket = `${existing.brand}:${existing.isCulturalSpace ? 'culturel' : 'main'}`;
      if (existingBucket !== bucket) continue;

      const distMeters = haversineDistanceKm(cand.lat, cand.lon, existing.lat, existing.lon) * 1000;
      if (distMeters < DEDUP_DISTANCE_M) {
        matchedWinner = existing;
        break;
      }
    }

    if (matchedWinner) {
      mergeIntoWinner(matchedWinner, cand);
      mergedCount++;
    } else {
      kept.push(cand);
    }
  }

  console.log(`[Déduplication] ${mergedCount} doublons (< ${DEDUP_DISTANCE_M} m) fusionnés.`);
  return kept;
}

function formatCityForDisplay(city, postcode) {
  if (!city) return '';
  const parisMatch = /^750(\d{2})$/.exec(postcode || '');
  if (parisMatch && city.toLowerCase() === 'paris') {
    const arr = Number(parisMatch[1]);
    if (arr === 1) return 'Paris 1er';
    if (arr >= 2 && arr <= 20) return `Paris ${arr}e`;
  }
  return city;
}

function finalizeDisplayName(store) {
  const baseName = store.name.trim() || store.brandLabel;
  if (!store.city) return baseName;

  const displayCity = formatCityForDisplay(store.city, store.postcode);
  const normName = baseName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const normCity = store.city
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const genericMatches =
    normName === store.brandLabel.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') ||
    normName === 'e. leclerc' ||
    normName === 'leclerc' ||
    normName === 'fnac' ||
    normName === 'micromania-zing' ||
    normName === 'espace culturel e. leclerc' ||
    normName === 'e.leclerc espace culturel' ||
    normName === 'espace culturel leclerc';

  if (genericMatches && !normName.includes(normCity)) {
    return `${baseName} — ${displayCity}`;
  }
  return baseName;
}

async function main() {
  console.log('=== PS5 Radar IDF 80km — Collecte OpenStreetMap Overpass ===');
  const { data, endpoint } = await fetchFromOverpass();

  const rawCandidates = [];
  const seenOsmKeys = new Set();

  for (const el of data.elements) {
    const osmKey = `${el.type}/${el.id}`;
    if (seenOsmKeys.has(osmKey)) continue;
    seenOsmKeys.add(osmKey);

    let lat;
    let lon;
    if (el.type === 'node') {
      lat = el.lat;
      lon = el.lon;
    } else if (el.center) {
      lat = el.center.lat;
      lon = el.center.lon;
    } else if (el.bounds) {
      lat = (el.bounds.minlat + el.bounds.maxlat) / 2;
      lon = (el.bounds.minlon + el.bounds.maxlon) / 2;
    }
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;

    // Filtre strict dans le rayon de 80 km autour de Paris
    const distKm = haversineDistanceKm(PARIS_CENTER.lat, PARIS_CENTER.lon, lat, lon);
    if (distKm > RADIUS_KM) continue;

    const classification = classifyElement(el);
    if (!classification) continue;

    const tags = el.tags || {};
    const phoneResult = parseOsmPhones(tags);
    const postcode = (tags['addr:postcode'] || '').trim().replace(/\s+/g, '');
    const validPostcode = /^\d{5}$/.test(postcode) ? postcode : '';
    const city = (tags['addr:city'] || tags['addr:municipality'] || '').trim();
    const rawName = (tags.name || tags.brand || classification.brandLabel).trim();

    rawCandidates.push({
      id: osmKey,
      osmId: el.id,
      osmType: el.type,
      name: rawName,
      brand: classification.brand,
      brandLabel: classification.brandLabel,
      isPriority: classification.isPriority,
      isCulturalSpace: classification.isCulturalSpace || false,
      subFormat: classification.subFormat,
      lat: Number(lat.toFixed(6)),
      lon: Number(lon.toFixed(6)),
      address: buildAddressFromTags(tags),
      postcode: validPostcode,
      city,
      department: validPostcode ? validPostcode.slice(0, 2) : '',
      phone: phoneResult.status === 'free' ? phoneResult.display : null,
      phoneTel: phoneResult.status === 'free' ? phoneResult.tel : null,
      phoneStatus: phoneResult.status,
      paidPhoneDetected: phoneResult.paidDetected,
      openingHours: (tags.opening_hours || '').trim() || null,
      website: (tags.website || tags['contact:website'] || '').trim() || null,
    });
  }

  console.log(`[Filtrage] ${rawCandidates.length} magasins éligibles dans le rayon de ${RADIUS_KM} km.`);

  const deduped = deduplicateStores(rawCandidates);

  // Enrichissement des villes/codes postaux manquants via la Base Adresse Nationale (officiel & gratuit)
  await enrichMissingAddressesWithBAN(deduped);

  // Finalisation des noms et tri par distance croissante depuis Paris
  for (const store of deduped) {
    store.name = finalizeDisplayName(store);
    if (!store.department && /^\d{5}$/.test(store.postcode)) {
      store.department = store.postcode.slice(0, 2);
    }
  }

  deduped.sort((a, b) => {
    const da = haversineDistanceKm(PARIS_CENTER.lat, PARIS_CENTER.lon, a.lat, a.lon);
    const db = haversineDistanceKm(PARIS_CENTER.lat, PARIS_CENTER.lon, b.lat, b.lon);
    return da - db;
  });

  // Vérification de sécurité anti-numéro surtaxé avant écriture
  for (const s of deduped) {
    if (s.phoneStatus !== 'free' && (s.phone !== null || s.phoneTel !== null)) {
      throw new Error(`Invariant violé : numéro non gratuit exposé sur ${s.id}`);
    }
    if (s.phone && /^08(0[6-9]|[1-9])/.test(s.phone.replace(/\s+/g, ''))) {
      throw new Error(`Invariant violé : numéro surtaxé détecté dans phone sur ${s.id} (${s.phone})`);
    }
  }

  const byBrand = {
    leclerc: 0,
    auchan: 0,
    carrefour: 0,
    cultura: 0,
    boulanger: 0,
    darty: 0,
    fnac: 0,
    micromania: 0,
  };
  let freePhoneCount = 0;
  let paidPhoneFilteredCount = 0;
  let missingPhoneCount = 0;

  for (const s of deduped) {
    byBrand[s.brand] = (byBrand[s.brand] || 0) + 1;
    if (s.phoneStatus === 'free') freePhoneCount++;
    else if (s.phoneStatus === 'paid') paidPhoneFilteredCount++;
    else missingPhoneCount++;
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    center: PARIS_CENTER,
    radiusKm: RADIUS_KM,
    source: `OpenStreetMap Overpass (${new URL(endpoint).hostname})`,
    stats: {
      total: deduped.length,
      freePhoneCount,
      paidPhoneFilteredCount,
      missingPhoneCount,
      byBrand,
    },
    stores: deduped,
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2), 'utf8');

  console.log('\n=== Résumé généré dans public/data/stores.json ===');
  console.log(`Total magasins (rayon ${RADIUS_KM} km) : ${deduped.length}`);
  console.log('Répartition par enseigne :', byBrand);
  console.log(
    `Téléphones : ${freePhoneCount} gratuits | ${paidPhoneFilteredCount} surtaxés masqués | ${missingPhoneCount} manquants`,
  );
  const missingCity = deduped.filter((s) => !s.city).length;
  console.log(`Villes renseignées : ${deduped.length - missingCity}/${deduped.length}`);
}

main().catch((err) => {
  console.error('\n[ERREUR]', err?.message || err);
  process.exitCode = 1;
});
