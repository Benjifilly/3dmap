import type { PhoneStatus } from '../types/store';

export interface ParsedPhoneResult {
  status: PhoneStatus;
  /** Formatted display number ("01 XX XX XX XX"), strictly null unless status === 'free'. */
  display: string | null;
  /** E.164 callable URI ("+331XXXXXXXX"), strictly null unless status === 'free'. */
  tel: string | null;
  /** True when input contained a surtaxed or short paid French number. */
  paidDetected: boolean;
  /** Optional human-readable rejection reason when validating user input. */
  reason?: string;
}

/**
 * Formats a 10-digit French national number ("0123456789") as "01 23 45 67 89".
 */
export function formatFrenchNational(digits: string): string {
  const clean = digits.replace(/\D/g, '');
  if (clean.length !== 10) return digits.trim();
  return clean.replace(/(\d{2})(?=\d)/g, '$1 ').trim();
}

/**
 * Converts a 10-digit French national number ("0123456789") to E.164 ("+33123456789").
 */
export function toFrenchE164(digits: string): string {
  const clean = digits.replace(/\D/g, '');
  if (clean.length === 10 && clean.startsWith('0')) {
    return `+33${clean.slice(1)}`;
  }
  return clean;
}

/**
 * Normalizes a single raw French phone candidate into digits.
 */
function extractFrenchDigits(raw: string): string {
  // Remove extensions like "poste 12", "ext. 4" or parenthetical notes
  let cleaned = raw
    .replace(/\((?:0)\)/g, '')
    .replace(/(?:poste|ext\.?|tél\.?|tel\.?|fax)\s*:?\s*\d*/gi, '')
    .trim();

  const hasPlus = cleaned.startsWith('+');
  let digits = cleaned.replace(/\D/g, '');

  if (!digits) return '';

  // Handle +33... or 0033...
  if (hasPlus && digits.startsWith('33')) {
    digits = digits.slice(2);
    if (digits.length === 9) {
      digits = `0${digits}`;
    } else if (digits.length === 10 && digits.startsWith('0')) {
      // already 0XXXXXXXXX (from +33 01 ...)
    }
  } else if (digits.startsWith('0033')) {
    digits = digits.slice(4);
    if (digits.length === 9) {
      digits = `0${digits}`;
    }
  } else if (digits.startsWith('33') && digits.length === 11 && /^[1-9]/.test(digits[2])) {
    digits = `0${digits.slice(2)}`;
  }

  return digits;
}

/**
 * Strictly classifies a single French phone number candidate.
 *
 * - `free`:
 *    - Geographic: 01, 02, 03, 04, 05
 *    - Non-geographic non-surcharged: 09
 *    - Toll-free (Numéros Verts): 0800 to 0805
 * - `paid`:
 *    - Surcharged / operator-billed 08: 0806–0809, 081x, 082x, 083x–088x, 089x
 *    - French short codes (4 digits e.g. 3235, 3631, 3949, 36xx, 1xxx) & 118xxx
 * - `missing`: empty, invalid, or unparseable
 */
function classifySingleCandidate(raw: string): ParsedPhoneResult {
  const digits = extractFrenchDigits(raw);

  if (!digits) {
    return { status: 'missing', display: null, tel: null, paidDetected: false };
  }

  // Short French service numbers (4 digits like 3235, 3624, 3665, 3949) or 118xxx
  if (/^\d{4}$/.test(digits) || /^118\d{3}$/.test(digits)) {
    return {
      status: 'paid',
      display: null,
      tel: null,
      paidDetected: true,
      reason: 'Numéro court potentiellement surtaxé (4 chiffres / 118xxx).',
    };
  }

  // Standard 10-digit French numbers starting with 0
  if (digits.length === 10 && digits.startsWith('0')) {
    // 08xx range: strictly allow ONLY 0800–0805 as free
    if (digits.startsWith('08')) {
      if (/^080[0-5]\d{6}$/.test(digits)) {
        return {
          status: 'free',
          display: formatFrenchNational(digits),
          tel: toFrenchE164(digits),
          paidDetected: false,
        };
      }
      // 0806–0809, 081x, 082x, 089x, etc. => strictly paid
      return {
        status: 'paid',
        display: null,
        tel: null,
        paidDetected: true,
        reason: 'Numéro 08 surtaxé ou à tarification spéciale (0806–0809, 081x, 082x, 089x).',
      };
    }

    // Geographic (01–05) and non-geographic free (09)
    if (/^0[1-59]\d{8}$/.test(digits)) {
      return {
        status: 'free',
        display: formatFrenchNational(digits),
        tel: toFrenchE164(digits),
        paidDetected: false,
      };
    }

    // French mobile numbers (06 / 07) — non-surcharged national lines
    if (/^0[67]\d{8}$/.test(digits)) {
      return {
        status: 'free',
        display: formatFrenchNational(digits),
        tel: toFrenchE164(digits),
        paidDetected: false,
      };
    }
  }

  return {
    status: 'missing',
    display: null,
    tel: null,
    paidDetected: false,
    reason: 'Format de numéro français non reconnu (attendu : 10 chiffres, ex. 01 XX XX XX XX).',
  };
}

/**
 * Parses and classifies one or multiple phone numbers (e.g. OSM values separated by ";" or "/").
 * Prefers the first valid `free` number. Never returns a `paid` number in `display` or `tel`.
 */
export function parseAndClassifyPhone(rawInput: string | null | undefined): ParsedPhoneResult {
  if (!rawInput || !rawInput.trim()) {
    return { status: 'missing', display: null, tel: null, paidDetected: false };
  }

  const parts = rawInput
    .split(/[;/,|]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  let sawPaid = false;
  let lastReason: string | undefined;

  for (const part of parts) {
    const res = classifySingleCandidate(part);
    if (res.status === 'free') {
      return res;
    }
    if (res.status === 'paid') {
      sawPaid = true;
      lastReason = res.reason;
    } else if (res.reason) {
      lastReason = res.reason;
    }
  }

  if (sawPaid) {
    return {
      status: 'paid',
      display: null,
      tel: null,
      paidDetected: true,
      reason: lastReason,
    };
  }

  return {
    status: 'missing',
    display: null,
    tel: null,
    paidDetected: false,
    reason: lastReason,
  };
}

/**
 * Builds a targeted Google Search URL to locate a non-surcharged store number.
 */
export function buildGooglePhoneSearchUrl(storeName: string, city: string): string {
  const queryParts = [storeName.trim(), city.trim(), 'téléphone non surtaxé'].filter(Boolean);
  return `https://www.google.com/search?q=${encodeURIComponent(queryParts.join(' '))}`;
}
