export type ScreenshotCategory = 'receipt' | 'ticket' | 'confirmation' | 'address' | 'recipe';

export const SCREENSHOT_CATEGORY_LABELS: Record<ScreenshotCategory, string> = {
  receipt: 'Receipts',
  ticket: 'Tickets',
  confirmation: 'Confirmations',
  address: 'Addresses',
  recipe: 'Recipes',
};

/**
 * Keyword cues per category. A screenshot is only labelled when at least two *different* cues of
 * one category match and no other category ties it, so ambiguous text stays uncategorised.
 */
const CUES: Record<ScreenshotCategory, RegExp[]> = {
  receipt: [
    /\breceipt\b/i,
    /\b(sub)?total\b/i,
    /\b(sales )?tax\b/i,
    /(?:\$|€|£|usd|eur|gbp)\s?\d+(?:[.,]\d{2})\b/i,
    /\b(paid|payment|charged)\b/i,
    /\border\s*(?:#|no\.?|number)\s*[a-z0-9-]+/i,
    /\bthank you for (your )?(order|purchase|shopping)\b/i,
    /\binvoice\b/i,
  ],
  ticket: [
    /\bticket(s)?\b/i,
    /\bboarding\b/i,
    /\bgate\s?[a-z]?\d+\b/i,
    /\bseat\s?[a-z]?\d+[a-z]?\b/i,
    /\badmit\b/i,
    /\b(qr|barcode)\b/i,
    /\bflight\s?[a-z]{2}\s?\d{2,4}\b/i,
    /\bdepart(s|ure|ing)?\b/i,
    /\brow\s?[a-z0-9]{1,3}\b/i,
  ],
  confirmation: [
    /\bconfirmation\b/i,
    /\bconfirmed\b/i,
    /\breservation\b/i,
    /\bbooking\b/i,
    /\breference\s*(?:#|no\.?|number|code)?\s*:?\s*[a-z0-9]{5,}/i,
    /\bconfirmation\s*(?:#|no\.?|number|code)\b/i,
    /\bcheck[- ]?in\b/i,
    /\byour (order|appointment|table|stay) is\b/i,
  ],
  address: [
    /\b\d{1,5}\s+[a-z0-9.'-]+(?:\s+[a-z0-9.'-]+){0,3}\s+(street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|way|court|ct|place|pl|terrace|parkway|pkwy|highway|hwy)\b\.?/i,
    /\b\d{5}(?:-\d{4})?\b/,
    /\b(suite|ste|apt|apartment|unit|floor|fl)\.?\s?#?\d+/i,
    /\b(north|south|east|west|n|s|e|w)\.?\s+[a-z]+\s+(street|st|avenue|ave|road|rd)\b/i,
    /\b[a-z\s]+,\s*[a-z]{2}\s+\d{5}\b/i,
  ],
  recipe: [
    /\bingredients\b/i,
    /\b\d+\s?(cups?|tbsp|tsp|tablespoons?|teaspoons?|grams?|g|oz|ounces?|ml|lbs?)\b/i,
    /\bpreheat\b/i,
    /\b(bake|simmer|whisk|stir|saut[eé]|knead|marinate|roast)\b/i,
    /\bservings?\b|\bserves\s?\d/i,
    /\b\d+\s?(minutes|mins)\b/i,
  ],
};

export const MIN_CUES = 2;

/**
 * Conservative text classification. Returns `null` unless one category clearly wins with at
 * least `MIN_CUES` matches; a tie between categories is treated as "not sure".
 */
export function classifyScreenshotText(text: string): ScreenshotCategory | null {
  if (!text || text.length < 12) {
    return null;
  }
  let best: ScreenshotCategory | null = null;
  let bestCount = 0;
  let tied = false;
  for (const category of Object.keys(CUES) as ScreenshotCategory[]) {
    const count = CUES[category].filter((cue) => cue.test(text)).length;
    if (count > bestCount) {
      best = category;
      bestCount = count;
      tied = false;
    } else if (count === bestCount && count > 0) {
      tied = true;
    }
  }
  return bestCount >= MIN_CUES && !tied ? best : null;
}

export function searchTerms(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6);
}

export interface Snippet {
  before: string;
  match: string;
  after: string;
}

/** A short window of text around the first matching term, for result highlighting. */
export function highlightSnippet(text: string, terms: readonly string[], radius = 36): Snippet | null {
  const flat = text.replace(/\s+/g, ' ').trim();
  const lower = flat.toLowerCase();
  let start = -1;
  let length = 0;
  for (const term of terms) {
    const index = lower.indexOf(term.toLowerCase());
    if (index !== -1 && (start === -1 || index < start)) {
      start = index;
      length = term.length;
    }
  }
  if (start === -1) {
    return null;
  }
  const from = Math.max(0, start - radius);
  const to = Math.min(flat.length, start + length + radius);
  return {
    before: `${from > 0 ? '…' : ''}${flat.slice(from, start)}`,
    match: flat.slice(start, start + length),
    after: `${flat.slice(start + length, to)}${to < flat.length ? '…' : ''}`,
  };
}
