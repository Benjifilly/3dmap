export type BrandKey =
  | 'leclerc'
  | 'auchan'
  | 'carrefour'
  | 'cultura'
  | 'boulanger'
  | 'darty'
  | 'fnac'
  | 'micromania';

export type BrandFilterGroup = 'all' | 'leclerc' | 'auchan' | 'carrefour' | 'autres';

export type PhoneStatus = 'free' | 'paid' | 'missing';

export type CallStatus = 'todo' | 'called_no_stock' | 'callback_delivery' | 'found';

export type SortMode = 'distance' | 'department';

export interface OriginPoint {
  label: string;
  lat: number;
  lon: number;
  isDefault?: boolean;
}

export interface Store {
  id: string;
  osmId: number;
  osmType: 'node' | 'way' | 'relation';
  name: string;
  brand: BrandKey;
  brandLabel: string;
  isPriority: boolean;
  isCulturalSpace?: boolean;
  subFormat?: string;
  lat: number;
  lon: number;
  address: string;
  postcode: string;
  city: string;
  department: string;
  /** Normalized display number ("01 XX XX XX XX"), ONLY populated when phoneStatus === 'free'. */
  phone: string | null;
  /** Normalized E.164 tel string ("+331XXXXXXXX"), ONLY populated when phoneStatus === 'free'. */
  phoneTel: string | null;
  phoneStatus: PhoneStatus;
  /** True when OSM contained a surtaxed/short number that was intentionally filtered out. */
  paidPhoneDetected?: boolean;
  openingHours: string | null;
  website: string | null;
}

export interface StoreDataset {
  generatedAt: string;
  center: {
    lat: number;
    lon: number;
    label: string;
  };
  radiusKm: number;
  source: string;
  stats: {
    total: number;
    freePhoneCount: number;
    paidPhoneFilteredCount: number;
    missingPhoneCount: number;
    byBrand: Record<BrandKey, number>;
  };
  stores: Store[];
}

export interface StoreUserState {
  status: CallStatus;
  notes: string;
  calledAt?: string;
  /** ISO timestamp recorded when user clicks "Vérifier le stock en ligne" (independent of phone calls). */
  checkedOnlineAt?: string;
  updatedAt: string;
  /** User-entered verified free phone number ("01 XX XX XX XX"). */
  customPhone?: string;
  /** User-entered E.164 tel string ("+33..."). */
  customPhoneTel?: string;
}

export interface StoreWithMeta extends Store {
  distanceKm: number;
  userState: StoreUserState;
  effectivePhone: string | null;
  effectivePhoneTel: string | null;
  effectivePhoneStatus: PhoneStatus;
  hasCustomPhone: boolean;
}

export interface TrackerExportPayload {
  app: 'ps5-radar-idf';
  version: 1;
  exportedAt: string;
  origin?: OriginPoint;
  records: Record<string, StoreUserState>;
}

export interface BrandVisualConfig {
  key: BrandKey;
  label: string;
  shortLabel: string;
  color: string;
  group: Exclude<BrandFilterGroup, 'all'>;
}

/**
 * Official PS5 catalog pages by retailer (zero scraping — direct user navigation).
 */
export const BRAND_ONLINE_STOCK_URLS: Record<BrandKey, string> = {
  leclerc: 'https://www.e.leclerc/cat/playstation-5',
  auchan: 'https://www.auchan.fr/jouets-jeux-video-loisirs/jeux-video/ps5/ca-120620201349',
  carrefour: 'https://www.carrefour.fr/r/jeux-videos-culture/playstation-5/console-ps5',
  fnac: 'https://www.fnac.com/n560824/PS5/Consoles-PS5-Slim',
  boulanger: 'https://www.boulanger.com/c/console-playstation-5',
  darty: 'https://www.darty.com/nav/achat/jeux_video/ps5/console_ps5/index.html',
  micromania: 'https://www.micromania.fr/c/consoles-ps5',
  cultura: 'https://www.cultura.com/jeux-video/playstation-5/consoles-ps5.html',
};

export const BRAND_CONFIG: Record<BrandKey, BrandVisualConfig> = {
  leclerc: {
    key: 'leclerc',
    label: 'E.Leclerc',
    shortLabel: 'Leclerc',
    color: '#3B82F6',
    group: 'leclerc',
  },
  auchan: {
    key: 'auchan',
    label: 'Auchan',
    shortLabel: 'Auchan',
    color: '#EF4444',
    group: 'auchan',
  },
  carrefour: {
    key: 'carrefour',
    label: 'Carrefour',
    shortLabel: 'Carrefour',
    color: '#60A5FA',
    group: 'carrefour',
  },
  cultura: {
    key: 'cultura',
    label: 'Cultura',
    shortLabel: 'Cultura',
    color: '#2DD4BF',
    group: 'autres',
  },
  boulanger: {
    key: 'boulanger',
    label: 'Boulanger',
    shortLabel: 'Boulanger',
    color: '#FB923C',
    group: 'autres',
  },
  darty: {
    key: 'darty',
    label: 'Darty',
    shortLabel: 'Darty',
    color: '#FACC15',
    group: 'autres',
  },
  fnac: {
    key: 'fnac',
    label: 'Fnac',
    shortLabel: 'Fnac',
    color: '#D97706',
    group: 'autres',
  },
  micromania: {
    key: 'micromania',
    label: 'Micromania',
    shortLabel: 'Micromania',
    color: '#38BDF8',
    group: 'autres',
  },
};

export const STATUS_COLORS: Record<CallStatus, string> = {
  todo: '#F4F4F5',
  called_no_stock: '#52525B',
  callback_delivery: '#F59E0B',
  found: '#10B981',
};

export const PARIS_DEFAULT_ORIGIN: OriginPoint = {
  label: 'Paris (Centre)',
  lat: 48.8566,
  lon: 2.3522,
  isDefault: true,
};
