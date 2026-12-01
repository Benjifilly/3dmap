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
          setError('Adresse indisponible (api-adresse.data.gouv.fr).');
          setResults([]);
        }
      } finally {
        setLoading(false);
      }
    }, 260);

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
        <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-2 transition-colors hover:border-white/[0.12]">
          <button
            type="button"
            id="origin-edit-btn"
            onClick={() => setEditing(true)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
            title="Changer votre point de départ pour calculer les distances réelles"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Point de départ
              </div>
              <div className="truncate text-xs font-medium text-zinc-200">{origin.label}</div>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1">
            {!origin.isDefault && (
              <button
                type="button"
                onClick={onResetOrigin}
                className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-zinc-100"
                title="Recentrer sur Paris"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="rounded-md bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.12] hover:text-white"
            >
              Modifier
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-sky-500/40 bg-zinc-950/90 p-2">
          <div className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <input
              ref={inputRef}
              id="origin-search-input"
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Ville, adresse ou code postal (ex. Créteil, 94000)..."
              className="w-full bg-transparent text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
            />
            {loading && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />}
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setQuery('');
                setResults([]);
              }}
              className="text-[11px] text-zinc-400 hover:text-zinc-200"
            >
              Fermer
            </button>
          </div>

          {error && <p className="mt-1.5 text-[11px] text-amber-400">{error}</p>}

          {results.length > 0 && (
            <ul className="mt-2 max-h-48 divide-y divide-white/[0.05] overflow-y-auto rounded-md border border-white/[0.07] bg-zinc-900/95">
              {results.map((feat) => (
                <li key={feat.properties.id}>
                  <button
                    type="button"
                    onClick={() => handleChoose(feat)}
                    className="flex w-full flex-col px-2.5 py-2 text-left transition-colors hover:bg-sky-500/15"
                  >
                    <span className="text-xs font-medium text-zinc-100">
                      {feat.properties.label}
                    </span>
                    {feat.properties.context && (
                      <span className="text-[10px] text-zinc-400">{feat.properties.context}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!loading && query.trim().length >= 3 && results.length === 0 && !error && (
            <p className="mt-1.5 text-[11px] text-zinc-500">
              Aucune adresse trouvée — essayez une ville ou un code postal.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
