import { Loader2, MapPin, RotateCcw, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { OriginPoint } from '../types/store';

interface BanFeature {
  properties: {
    id: string;
    label: string;
    context?: string;
    postcode?: string;
    city?: string;
  };
  geometry: {
    coordinates: [number, number]; // [lon, lat]
  };
}

interface OriginPickerProps {
  origin: OriginPoint;
  onSelectOrigin: (origin: OriginPoint) => void;
  onResetOrigin: () => void;
}

export function OriginPicker({ origin, onSelectOrigin, onResetOrigin }: OriginPickerProps) {
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<BanFeature[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setEditing(false);
        setResults([]);
        setError(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!editing || trimmed.length < 3) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const url = `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(
          trimmed,
        )}&limit=5&lat=48.8566&lon=2.3522`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { features?: BanFeature[] };
        setResults(json.features ?? []);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError('Service adresse indisponible.');
          setResults([]);
        }
      } finally {
        setLoading(false);
      }
    }, 240);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [editing, query]);

  const handleQueryChange = (value: string) => {
    setQuery(value);
    if (value.trim().length < 3) {
      setResults([]);
      setError(null);
      setLoading(false);
    }
  };

  const handleChoose = (feat: BanFeature) => {
    const [lon, lat] = feat.geometry.coordinates;
    onSelectOrigin({
      label: feat.properties.label,
      lat,
      lon,
      isDefault: false,
    });
    setEditing(false);
    setQuery('');
    setResults([]);
  };

  return (
    <div ref={containerRef} className="relative">
      {!editing ? (
        <div className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-[#1A1A1F]">
          <button
            type="button"
            id="origin-edit-btn"
            onClick={() => setEditing(true)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
            title="Modifier votre point de départ"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#71717A]" />
            <span className="text-[11px] text-[#71717A]">Départ</span>
            <span className="truncate text-xs font-medium text-[#F4F4F5]">{origin.label}</span>
          </button>

          <div className="flex shrink-0 items-center gap-1">
            {!origin.isDefault && (
              <button
                type="button"
                onClick={onResetOrigin}
                className="rounded p-1 text-[#71717A] transition-colors hover:bg-white/[0.06] hover:text-[#F4F4F5]"
                title="Recentrer sur Paris"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[#A1A1AA] transition-colors hover:text-[#F4F4F5]"
            >
              Modifier
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-md border border-white/[0.14] bg-[#0E0E11] px-2.5 py-1.5">
          <div className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#71717A]" />
            <input
              ref={inputRef}
              id="origin-search-input"
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Ville, adresse ou code postal..."
              className="w-full bg-transparent text-xs text-[#F4F4F5] placeholder:text-[#52525B] focus:outline-none"
            />
            {loading && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#A1A1AA]" />}
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setQuery('');
                setResults([]);
              }}
              className="text-[11px] text-[#71717A] hover:text-[#F4F4F5]"
            >
              Annuler
            </button>
          </div>

          {error && <p className="mt-1.5 text-[11px] text-[#A1A1AA]">{error}</p>}

          {results.length > 0 && (
            <ul className="mt-1.5 max-h-44 divide-y divide-white/[0.06] overflow-y-auto rounded-md border border-white/[0.08] bg-[#121215]">
              {results.map((feat) => (
                <li key={feat.properties.id}>
                  <button
                    type="button"
                    onClick={() => handleChoose(feat)}
                    className="flex w-full flex-col px-2.5 py-1.5 text-left transition-colors hover:bg-[#1A1A1F]"
                  >
                    <span className="text-xs font-medium text-[#F4F4F5]">
                      {feat.properties.label}
                    </span>
                    {feat.properties.context && (
                      <span className="text-[10.5px] text-[#71717A]">
                        {feat.properties.context}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!loading && query.trim().length >= 3 && results.length === 0 && !error && (
            <p className="mt-1.5 text-[11px] text-[#52525B]">Aucune adresse trouvée.</p>
          )}
        </div>
      )}
    </div>
  );
}
