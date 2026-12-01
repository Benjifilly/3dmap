import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  MapPin,
  Navigation,
  Pencil,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  BRAND_CONFIG,
  type CallStatus,
  type StoreWithMeta,
} from '../types/store';
import { buildGoogleMapsDirectionsUrl, formatDistanceKm } from '../utils/geo';
import { buildGooglePhoneSearchUrl, type ParsedPhoneResult } from '../utils/phone';

interface StoreDetailCardProps {
  store: StoreWithMeta;
  onClose: () => void;
  onSetStatus: (storeId: string, status: CallStatus) => void;
  onCheckOnline: (store: StoreWithMeta) => void;
  onSetNotes: (storeId: string, notes: string) => void;
  onSaveCustomPhone: (storeId: string, rawPhone: string) => ParsedPhoneResult;
  onClearCustomPhone: (storeId: string) => void;
  onNextCall: () => void;
  hasNextCall: boolean;
}

function formatFrenchOpeningHours(raw: string): string {
  return raw
    .replace(/\bMo\b/g, 'Lun')
    .replace(/\bTu\b/g, 'Mar')
    .replace(/\bWe\b/g, 'Mer')
    .replace(/\bTh\b/g, 'Jeu')
    .replace(/\bFr\b/g, 'Ven')
    .replace(/\bSa\b/g, 'Sam')
    .replace(/\bSu\b/g, 'Dim')
    .replace(/\bPH\b/g, 'J. fériés')
    .replace(/\boff\b/gi, 'fermé')
    .replace(/;\s*/g, ' · ');
}

function formatShortTimestamp(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const timeStr = date.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isToday) return timeStr;
  const dateStr = date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
  });
  return `${dateStr} à ${timeStr}`;
}

export function StoreDetailCard({
  store,
  onClose,
  onSetStatus,
  onCheckOnline,
  onSetNotes,
  onSaveCustomPhone,
  onClearCustomPhone,
  onNextCall,
  hasNextCall,
}: StoreDetailCardProps) {
  const [copied, setCopied] = useState(false);
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState(store.effectivePhone ?? '');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [phoneSavedFlash, setPhoneSavedFlash] = useState(false);

  const brandCfg = BRAND_CONFIG[store.brand];
  const currentStatus = store.userState.status;
  const calledTime = formatShortTimestamp(store.userState.calledAt);
  const checkedOnlineTime = formatShortTimestamp(store.userState.checkedOnlineAt);

  const handleCopyPhone = async () => {
    if (!store.effectivePhone) return;
    try {
      await navigator.clipboard.writeText(store.effectivePhone);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      const input = document.createElement('input');
      input.value = store.effectivePhone;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  const handleSubmitPhone = (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError(null);
    const res = onSaveCustomPhone(store.id, phoneDraft);
    if (res.status !== 'free') {
      setPhoneError(
        res.paidDetected
          ? 'Numéro surtaxé ou court bloqué (081x, 082x, 089x, 4 chiffres). Saisissez un numéro 01–05, 09 ou 0800–0805.'
          : (res.reason ?? 'Format français invalide (ex. 01 42 68 55 00).'),
      );
      return;
    }
    setEditingPhone(false);
    setPhoneSavedFlash(true);
    window.setTimeout(() => setPhoneSavedFlash(false), 1800);
  };

  const fullAddressLine = [
    store.address,
    [store.postcode, store.city].filter(Boolean).join(' '),
  ]
    .filter(Boolean)
    .join(', ');

  const googlePhoneUrl = buildGooglePhoneSearchUrl(store.name, store.city);
  const googleMapsUrl = buildGoogleMapsDirectionsUrl(store.lat, store.lon, store.name);
  const showInlinePhoneInput = store.effectivePhoneStatus !== 'free' || editingPhone;
  const copyHintLabel = store.postcode ? `CP ${store.postcode}` : store.city;

  return (
    <aside
      id="store-detail-card"
      aria-label={`Fiche magasin ${store.name}`}
      className="surface-panel animate-panel-enter pointer-events-auto flex max-h-[calc(100vh-5.5rem)] w-full max-w-[360px] flex-col overflow-hidden rounded-xl text-[#F4F4F5]"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[11px] text-[#A1A1AA]">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: brandCfg.color }}
            />
            <span className="truncate font-medium text-[#D4D4D8]">{store.brandLabel}</span>
            <span className="text-[#52525B]">·</span>
            <span className="tabular-nums-strict shrink-0 text-[#A1A1AA]">
              {formatDistanceKm(store.distanceKm)}
            </span>
            {store.department && (
              <>
                <span className="text-[#52525B]">·</span>
                <span className="tabular-nums-strict text-[#71717A]">{store.department}</span>
              </>
            )}
          </div>

          <h2 className="mt-1.5 text-[15px] font-semibold leading-snug tracking-[-0.015em] text-[#F4F4F5]">
            {store.name}
          </h2>

          <div className="mt-1.5 flex items-start gap-1.5 text-xs text-[#A1A1AA]">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#52525B]" />
            <span className="leading-snug">
              {fullAddressLine || 'Adresse non renseignée dans OpenStreetMap'}
            </span>
          </div>

          {store.openingHours && (
            <div className="mt-1 flex items-start gap-1.5 text-[11px] text-[#71717A]">
              <Clock className="mt-0.5 h-3 w-3 shrink-0 text-[#52525B]" />
              <span className="tabular-nums-strict leading-snug">
                {formatFrenchOpeningHours(store.openingHours)}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          id="detail-close-btn"
          onClick={onClose}
          className="rounded-md p-1 text-[#71717A] transition-colors hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
          title="Fermer (Échap)"
          aria-label="Fermer la fiche"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable body with crisp hairline section dividers (no nested cards) */}
      <div className="radar-scroll flex-1 divide-y divide-white/[0.08] overflow-y-auto">
        {/* Phone Block */}
        <section aria-label="Téléphone non surtaxé" className="px-4 py-3.5">
          {store.effectivePhoneStatus === 'free' && store.effectivePhone && !editingPhone ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#71717A]">
                  {store.hasCustomPhone ? 'Numéro enregistré (non surtaxé)' : 'Numéro non surtaxé'}
                </span>

                <div className="flex items-center gap-1">
                  {phoneSavedFlash && (
                    <span className="text-[11px] text-[#A1A1AA]">Enregistré</span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPhoneDraft(store.effectivePhone ?? '');
                      setEditingPhone(true);
                    }}
                    className="rounded p-1 text-[#71717A] transition-colors hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
                    title="Modifier le numéro"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  {store.hasCustomPhone && store.phone && (
                    <button
                      type="button"
                      onClick={() => onClearCustomPhone(store.id)}
                      className="rounded p-1 text-[#71717A] transition-colors hover:bg-[#1A1A1F] hover:text-[#F4F4F5]"
                      title="Revenir au numéro OpenStreetMap"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-between gap-2">
                <a
                  id="detail-phone-link"
                  href={`tel:${store.effectivePhoneTel ?? store.effectivePhone.replace(/\s+/g, '')}`}
                  className="tabular-nums-strict text-lg font-semibold tracking-tight text-[#F4F4F5] transition-colors hover:text-white"
                >
                  {store.effectivePhone}
                </a>

                <button
                  type="button"
                  id="detail-copy-phone-btn"
                  onClick={handleCopyPhone}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#16161A] px-2.5 py-1.5 text-xs font-medium text-[#F4F4F5] transition-colors hover:bg-[#1A1A1F]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#10B981]" />
                      Copié
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#A1A1AA]" />
                      Copier
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#A1A1AA]">
                  Numéro gratuit à vérifier
                </span>

                {store.paidPhoneDetected && !editingPhone && (
                  <span className="text-[11px] text-[#52525B]">N° surtaxé masqué</span>
                )}

                {editingPhone && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPhone(false);
                      setPhoneError(null);
                    }}
                    className="text-[11px] text-[#71717A] hover:text-[#F4F4F5]"
                  >
                    Annuler
                  </button>
                )}
              </div>

              {!editingPhone && (
                <a
                  id="detail-google-phone-btn"
                  href={googlePhoneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-white/[0.08] bg-[#16161A] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] transition-colors hover:bg-[#1A1A1F]"
                >
                  <Search className="h-3.5 w-3.5 text-[#A1A1AA]" />
                  Chercher le n°
                  <ExternalLink className="h-3 w-3 text-[#71717A]" />
                </a>
              )}

              {showInlinePhoneInput && (
                <form onSubmit={handleSubmitPhone} className="mt-2.5">
                  <label
                    htmlFor="custom-phone-input"
                    className="mb-1 block text-[11px] text-[#71717A]"
                  >
                    Coller un numéro gratuit (01–05, 09, 0800–0805)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="custom-phone-input"
                      type="tel"
                      value={phoneDraft}
                      onChange={(e) => {
                        setPhoneDraft(e.target.value);
                        if (phoneError) setPhoneError(null);
                      }}
                      placeholder="01 48 63 12 34"
                      className="tabular-nums-strict min-w-0 flex-1 rounded-md border border-white/[0.08] bg-[#09090B] px-2.5 py-1.5 text-xs text-[#F4F4F5] placeholder:text-[#52525B] focus:border-white/25 focus:outline-none"
                    />
                    <button
                      type="submit"
                      id="custom-phone-save-btn"
                      className="shrink-0 rounded-md bg-[#F4F4F5] px-2.5 py-1.5 text-xs font-medium text-[#09090B] transition-colors hover:bg-white"
                    >
                      Enregistrer
                    </button>
                  </div>
                  {phoneError && (
                    <p className="mt-1.5 text-[11px] leading-snug text-red-400">{phoneError}</p>
                  )}
                </form>
              )}
            </div>
          )}
        </section>

        {/* Online Stock Verification (Zero Scraping) */}
        <section aria-label="Vérification en ligne" className="px-4 py-3">
          <button
            type="button"
            id="detail-check-online-btn"
            onClick={() => onCheckOnline(store)}
            className="flex w-full items-center justify-between gap-2 rounded-md border border-white/[0.08] bg-[#16161A] px-3 py-2 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-white/[0.14] hover:bg-[#1A1A1F]"
          >
            <span className="flex items-center gap-2">
              <ExternalLink className="h-3.5 w-3.5 text-[#A1A1AA]" />
              <span>Vérifier le stock en ligne</span>
            </span>
            {copyHintLabel && (
              <span className="tabular-nums-strict text-[11px] font-normal text-[#71717A]">
                {copyHintLabel}
              </span>
            )}
          </button>

          {checkedOnlineTime && (
            <div
              id="detail-checked-online-indicator"
              className="tabular-nums-strict mt-2 flex items-center gap-1.5 text-[11px] text-[#A1A1AA]"
            >
              <Globe className="h-3 w-3 shrink-0 text-[#71717A]" />
              <span>Vérifié en ligne à {checkedOnlineTime}</span>
            </div>
          )}
        </section>

        {/* 4 One-Click Call Status Buttons */}
        <section aria-label="Statut d'appel" className="px-4 py-3.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#71717A]">Statut d&apos;appel</span>
            {calledTime && (
              <span className="tabular-nums-strict text-[11px] text-[#52525B]">
                Appelé à {calledTime}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              id="status-btn-todo"
              onClick={() => onSetStatus(store.id, 'todo')}
              className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                currentStatus === 'todo'
                  ? 'border-white/25 bg-[#202026] text-[#F4F4F5]'
                  : 'border-white/[0.08] bg-[#16161A] text-[#A1A1AA] hover:bg-[#1A1A1F] hover:text-[#F4F4F5]'
              }`}
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#F4F4F5]" />
              <span>À appeler</span>
            </button>

            <button
              type="button"
              id="status-btn-called"
              onClick={() => onSetStatus(store.id, 'called_no_stock')}
              className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                currentStatus === 'called_no_stock'
                  ? 'border-white/25 bg-[#202026] text-[#F4F4F5]'
                  : 'border-white/[0.08] bg-[#16161A] text-[#A1A1AA] hover:bg-[#1A1A1F] hover:text-[#F4F4F5]'
              }`}
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#52525B]" />
              <span className="truncate">Pas de stock</span>
            </button>

            <button
              type="button"
              id="status-btn-callback"
              onClick={() => onSetStatus(store.id, 'callback_delivery')}
              className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                currentStatus === 'callback_delivery'
                  ? 'border-amber-500/40 bg-[#1E1A12] text-[#F4F4F5]'
                  : 'border-white/[0.08] bg-[#16161A] text-[#A1A1AA] hover:bg-[#1A1A1F] hover:text-[#F4F4F5]'
              }`}
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" />
              <span className="truncate">Livraison / Rappel</span>
            </button>

            <button
              type="button"
              id="status-btn-found"
              onClick={() => onSetStatus(store.id, 'found')}
              className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                currentStatus === 'found'
                  ? 'border-emerald-500/45 bg-emerald-500/[0.12] text-emerald-300'
                  : 'border-white/[0.08] bg-[#16161A] text-[#A1A1AA] hover:bg-[#1A1A1F] hover:text-[#F4F4F5]'
              }`}
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />
              <span>PS5 trouvée</span>
            </button>
          </div>
        </section>

        {/* Quick Notes */}
        <section aria-label="Notes" className="px-4 py-3.5">
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="store-notes-textarea" className="text-[11px] font-medium text-[#71717A]">
              Notes
            </label>
            <span className="text-[10.5px] text-[#52525B]">Sauvegarde auto</span>
          </div>
          <textarea
            id="store-notes-textarea"
            rows={3}
            value={store.userState.notes}
            onChange={(e) => onSetNotes(store.id, e.target.value)}
            placeholder="Ex. Slim Standard 649 €, 2 en stock, livraison jeudi 9h..."
            className="w-full resize-none rounded-md border border-white/[0.08] bg-[#09090B] px-2.5 py-2 text-xs leading-relaxed text-[#F4F4F5] placeholder:text-[#52525B] focus:border-white/20 focus:outline-none"
          />
        </section>
      </div>

      {/* Footer Actions */}
      <div className="flex items-center gap-2 border-t border-white/[0.08] px-4 py-3">
        <a
          id="detail-gmaps-btn"
          href={googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-white/[0.08] bg-[#16161A] px-3 py-2 text-xs font-medium text-[#F4F4F5] transition-colors hover:bg-[#1A1A1F]"
        >
          <Navigation className="h-3.5 w-3.5 text-[#A1A1AA]" />
          Itinéraire
        </a>

        <button
          type="button"
          id="detail-next-call-btn"
          onClick={onNextCall}
          disabled={!hasNextCall}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#F4F4F5] px-3 py-2 text-xs font-medium text-[#09090B] transition-colors hover:bg-white disabled:cursor-not-allowed disabled:bg-[#202026] disabled:text-[#52525B]"
          title="Magasin le plus proche non appelé avec n° gratuit"
        >
          Suivant
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
}
