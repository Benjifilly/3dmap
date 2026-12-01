import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  Navigation,
  Pencil,
  Phone,
  PhoneCall,
  PhoneOff,
  RotateCcw,
  Search,
  Sparkles,
  StickyNote,
  X,
  ArrowRight,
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

function formatCalledTimestamp(iso?: string): string | null {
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

  if (isToday) return `Aujourd'hui à ${timeStr}`;
  const dateStr = date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
  });
  return `${dateStr} à ${timeStr}`;
}

export function StoreDetailCard({
  store,
  onClose,
  onSetStatus,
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
  const calledLabel = formatCalledTimestamp(store.userState.calledAt);

  const handleCopyPhone = async () => {
    if (!store.effectivePhone) return;
    try {
      await navigator.clipboard.writeText(store.effectivePhone);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback for restricted clipboard contexts
      const input = document.createElement('input');
      input.value = store.effectivePhone;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleSubmitPhone = (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError(null);
    const res = onSaveCustomPhone(store.id, phoneDraft);
    if (res.status !== 'free') {
      setPhoneError(
        res.paidDetected
          ? 'Numéro surtaxé ou court bloqué (081x, 082x, 089x, 4 chiffres). Saisissez un numéro géographique (01–05), 09 ou 0800–0805.'
          : (res.reason ?? 'Numéro français invalide (ex. 01 42 68 55 00).'),
      );
      return;
    }
    setEditingPhone(false);
    setPhoneSavedFlash(true);
    window.setTimeout(() => setPhoneSavedFlash(false), 2000);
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

  return (
    <aside
      id="store-detail-card"
      aria-label={`Fiche magasin ${store.name}`}
      className="glass-panel-strong animate-card-enter pointer-events-auto flex max-h-[calc(100vh-7.5rem)] w-full max-w-[390px] flex-col overflow-hidden rounded-2xl text-zinc-100"
    >
      {/* Top header */}
      <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] px-4 pt-4 pb-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${brandCfg.badgeBg} ${brandCfg.badgeText}`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: brandCfg.color }}
              />
              {store.brandLabel}
            </span>

            {store.subFormat && store.subFormat !== store.brandLabel && (
              <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[10.5px] font-medium text-zinc-400">
                {store.subFormat}
              </span>
            )}

            <span className="font-mono-num rounded-md bg-sky-500/12 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
              {formatDistanceKm(store.distanceKm)}
            </span>
          </div>

          <h2 className="font-display mt-2 text-base font-bold leading-snug tracking-tight text-white">
            {store.name}
          </h2>

          <div className="mt-1.5 flex items-start gap-1.5 text-xs text-zinc-400">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
            <span>
              {fullAddressLine || 'Adresse non renseignée dans OpenStreetMap'}
              {store.department && (
                <span className="font-mono-num ml-1.5 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-zinc-300">
                  Dép. {store.department}
                </span>
              )}
            </span>
          </div>

          {store.openingHours && (
            <div className="mt-1.5 flex items-start gap-1.5 text-[11.5px] text-zinc-400">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
              <span className="leading-snug">{formatFrenchOpeningHours(store.openingHours)}</span>
            </div>
          )}
        </div>

        <button
          type="button"
          id="detail-close-btn"
          onClick={onClose}
          className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
          title="Fermer la fiche"
          aria-label="Fermer la fiche"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable body */}
      <div className="radar-scroll flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {/* Highlighted Phone Block */}
        <section
          aria-label="Numéro de téléphone non surtaxé"
          className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5"
        >
          {store.effectivePhoneStatus === 'free' && store.effectivePhone && !editingPhone ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                  <Phone className="h-3.5 w-3.5" />
                  {store.hasCustomPhone ? 'Numéro gratuit enregistré' : 'Numéro non surtaxé'}
                </span>

                <div className="flex items-center gap-1">
                  {phoneSavedFlash && (
                    <span className="text-[11px] font-medium text-emerald-400">Sauvegardé</span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPhoneDraft(store.effectivePhone ?? '');
                      setEditingPhone(true);
                    }}
                    className="rounded-md p-1 text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-zinc-100"
                    title="Corriger ou modifier le numéro"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  {store.hasCustomPhone && store.phone && (
                    <button
                      type="button"
                      onClick={() => onClearCustomPhone(store.id)}
                      className="rounded-md p-1 text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-zinc-100"
                      title="Revenir au numéro OpenStreetMap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2">
                <a
                  id="detail-phone-link"
                  href={`tel:${store.effectivePhoneTel ?? store.effectivePhone.replace(/\s+/g, '')}`}
                  className="font-mono-num text-xl font-semibold tracking-tight text-white transition-colors hover:text-emerald-300"
                >
                  {store.effectivePhone}
                </a>

                <button
                  type="button"
                  id="detail-copy-phone-btn"
                  onClick={handleCopyPhone}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                    copied
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-white/[0.07] text-zinc-200 hover:bg-white/[0.14] hover:text-white'
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copié !
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copier
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Numéro gratuit à vérifier
                </span>

                {store.paidPhoneDetected && !editingPhone && (
                  <span className="text-[10.5px] text-zinc-500">N° surtaxé masqué</span>
                )}

                {editingPhone && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPhone(false);
                      setPhoneError(null);
                    }}
                    className="text-[11px] text-zinc-400 hover:text-zinc-200"
                  >
                    Annuler
                  </button>
                )}
              </div>

              {!editingPhone && (
                <div className="mt-2.5 flex items-center gap-2">
                  <a
                    id="detail-google-phone-btn"
                    href={googlePhoneUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-500/18 px-3 py-2 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/28 hover:text-white"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Chercher le n°
                    <ExternalLink className="h-3 w-3 opacity-75" />
                  </a>
                </div>
              )}

              {showInlinePhoneInput && (
                <form onSubmit={handleSubmitPhone} className="mt-2.5">
                  <label
                    htmlFor="custom-phone-input"
                    className="mb-1 block text-[11px] text-zinc-400"
                  >
                    Coller le numéro gratuit trouvé (01–05, 09, 0800–0805) :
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
                      placeholder="Ex. 01 48 63 12 34"
                      className="font-mono-num min-w-0 flex-1 rounded-lg border border-white/[0.1] bg-zinc-950/80 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500/60 focus:outline-none"
                    />
                    <button
                      type="submit"
                      id="custom-phone-save-btn"
                      className="shrink-0 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/30 hover:text-emerald-200"
                    >
                      Enregistrer
                    </button>
                  </div>
                  {phoneError && (
                    <p className="mt-1.5 text-[11px] leading-snug text-rose-400">{phoneError}</p>
                  )}
                </form>
              )}
            </div>
          )}
        </section>

        {/* 4 One-Click Status Buttons */}
        <section aria-label="Statut de l'appel">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Statut d&apos;appel
            </span>
            {calledLabel && (
              <span className="text-[11px] text-zinc-500">Appel : {calledLabel}</span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              id="status-btn-todo"
              onClick={() => onSetStatus(store.id, 'todo')}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-all ${
                currentStatus === 'todo'
                  ? 'border-sky-400/60 bg-sky-500/18 text-sky-100 shadow-sm'
                  : 'border-white/[0.07] bg-white/[0.025] text-zinc-300 hover:bg-white/[0.06]'
              }`}
            >
              <PhoneCall className="h-4 w-4 shrink-0 text-sky-400" />
              <span>À appeler</span>
            </button>

            <button
              type="button"
              id="status-btn-called"
              onClick={() => onSetStatus(store.id, 'called_no_stock')}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-all ${
                currentStatus === 'called_no_stock'
                  ? 'border-zinc-400/50 bg-zinc-600/30 text-zinc-100 shadow-sm'
                  : 'border-white/[0.07] bg-white/[0.025] text-zinc-300 hover:bg-white/[0.06]'
              }`}
            >
              <PhoneOff className="h-4 w-4 shrink-0 text-zinc-400" />
              <span className="leading-tight">Appelé — Pas de stock</span>
            </button>

            <button
              type="button"
              id="status-btn-callback"
              onClick={() => onSetStatus(store.id, 'callback_delivery')}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-all ${
                currentStatus === 'callback_delivery'
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-100 shadow-sm'
                  : 'border-white/[0.07] bg-white/[0.025] text-zinc-300 hover:bg-white/[0.06]'
              }`}
            >
              <Clock className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="leading-tight">Livraison / À rappeler</span>
            </button>

            <button
              type="button"
              id="status-btn-found"
              onClick={() => onSetStatus(store.id, 'found')}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                currentStatus === 'found'
                  ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-100 shadow-sm'
                  : 'border-white/[0.07] bg-white/[0.025] text-zinc-200 hover:border-emerald-500/35 hover:bg-emerald-500/10'
              }`}
            >
              {currentStatus === 'found' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
              )}
              <span>PS5 trouvée !</span>
            </button>
          </div>
        </section>

        {/* Quick Notes */}
        <section aria-label="Notes d'appel">
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="store-notes-textarea"
              className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              <StickyNote className="h-3.5 w-3.5" />
              Notes rapides
            </label>
            <span className="text-[10.5px] text-zinc-500">Sauvegarde auto</span>
          </div>
          <textarea
            id="store-notes-textarea"
            rows={3}
            value={store.userState.notes}
            onChange={(e) => onSetNotes(store.id, e.target.value)}
            placeholder="Ex. Slim Standard 649 €, 2 en stock, demander le rayon multimédia / Livraison jeudi matin 9h..."
            className="w-full resize-none rounded-xl border border-white/[0.08] bg-zinc-950/75 px-3 py-2.5 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500/50 focus:outline-none"
          />
        </section>
      </div>

      {/* Footer Actions */}
      <div className="flex items-center gap-2 border-t border-white/[0.07] bg-black/25 px-4 py-3">
        <a
          id="detail-gmaps-btn"
          href={googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.11] hover:text-white"
        >
          <Navigation className="h-3.5 w-3.5 text-sky-400" />
          Itinéraire Google Maps
        </a>

        <button
          type="button"
          id="detail-next-call-btn"
          onClick={onNextCall}
          disabled={!hasNextCall}
          className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
          title="Passer directement au magasin le plus proche non appelé avec n° gratuit"
        >
          Suivant
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
}
