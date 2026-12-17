import { normalizeBaseUrl } from './manufacturerCallService';

export type AlternativeProduct = {
  name: string;
  reason: string;
  url: string;
  sourceLabel: string;
};

export type AlternativesResponse = {
  items: AlternativeProduct[];
  usedFallback: boolean;
};

type ProductScan = {
  apiBaseUrl: string;
  product: string;
  brand?: string;
  matches: string[];
  userAllergies?: string[];
};

export class RecommendationError extends Error {}

const maxAlternatives = 4;

export function buildLocalFallbackAlternatives(
  product: string,
  allergens: string[]
): AlternativeProduct[] {
  const uniqueAllergens = Array.from(
    new Set(allergens.map((a) => a.trim()).filter(Boolean))
  );
  const allergenPrefix =
    uniqueAllergens.length > 0
      ? `${uniqueAllergens.slice(0, 2).join(' and ')} free`
      : 'allergen free';
  const labelPrefix =
    allergenPrefix.charAt(0).toUpperCase() + allergenPrefix.slice(1);

  return [
    {
      name: `${labelPrefix} ${product} (Amazon)`,
      reason: `Browse ${allergenPrefix} alternatives to ${product} directly on Amazon.`,
      url: `https://www.amazon.in/s?k=${encodeURIComponent(`${allergenPrefix} ${product}`)}`,
      sourceLabel: 'amazon.in',
    },
    {
      name: `${labelPrefix} ${product} (Flipkart)`,
      reason: `Compare ${allergenPrefix} options for ${product} on Flipkart.`,
      url: `https://www.flipkart.com/search?q=${encodeURIComponent(`${allergenPrefix} ${product}`)}`,
      sourceLabel: 'flipkart.com',
    },
    {
      name: `Best ${allergenPrefix} ${product} brands`,
      reason: `Search top-rated ${allergenPrefix} brands similar to ${product}.`,
      url: `https://www.google.com/search?q=${encodeURIComponent(`best ${allergenPrefix} ${product} brands`)}`,
      sourceLabel: 'google.com',
    },
    {
      name: `Open Food Facts: ${product} alternatives`,
      reason: `Check verified ingredient and allergen labels on Open Food Facts.`,
      url: `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(product)}&search_simple=1`,
      sourceLabel: 'openfoodfacts.org',
    },
  ];
}

export async function requestAlternatives(
  { apiBaseUrl, product, brand, matches, userAllergies = [] }: ProductScan,
  signal: AbortSignal
): Promise<AlternativesResponse> {
  const allAvoid = [...matches, ...userAllergies];
  const base = normalizeBaseUrl(apiBaseUrl);
  if (!base) {
    return {
      items: buildLocalFallbackAlternatives(product, allAvoid),
      usedFallback: true,
    };
  }

  try {
    const response = await fetch(`${base}/api/recommendations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        product: product.trim().slice(0, 200),
        brand: brand?.trim().slice(0, 120) ?? '',
        matches: matches
          .map((name) => name.trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 20),
        userAllergies: userAllergies
          .map((name) => name.trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 20),
      }),
    });

    const payload: any = await response.json().catch(() => null);
    if (!response.ok) {
      // Never dead-end on 429 / rate limit / backend hiccup — return direct alternative links!
      return {
        items: buildLocalFallbackAlternatives(product, allAvoid),
        usedFallback: true,
      };
    }

    if (Array.isArray(payload?.alternatives) && payload.alternatives.length > 0) {
      const items: AlternativeProduct[] = [];
      for (const raw of payload.alternatives) {
        if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) continue;
        const name = raw.name.trim();
        const url =
          typeof raw.url === 'string' && /^https?:\/\//i.test(raw.url.trim())
            ? raw.url.trim()
            : `https://www.google.com/search?q=${encodeURIComponent(name)}`;
        items.push({
          name,
          reason:
            typeof raw.reason === 'string' && raw.reason.trim()
              ? raw.reason.trim()
              : 'Allergy-friendly alternative.',
          url,
          sourceLabel:
            typeof raw.sourceLabel === 'string' && raw.sourceLabel.trim()
              ? raw.sourceLabel.trim()
              : 'Product link',
        });
        if (items.length === maxAlternatives) break;
      }
      if (items.length > 0) {
        return { items, usedFallback: Boolean(payload?.fallback) };
      }
    }

    return {
      items: buildLocalFallbackAlternatives(product, allAvoid),
      usedFallback: true,
    };
  } catch {
    return {
      items: buildLocalFallbackAlternatives(product, allAvoid),
      usedFallback: true,
    };
  }
}
