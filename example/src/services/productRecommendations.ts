type ProductScan = {
  product: string;
  brand?: string;
  matches: string[];
};

export class RecommendationError extends Error {}

const endpoint = 'https://foodsense-api.vercel.app/api/recommendations';
const maxAlternatives = 4;

export async function requestAlternatives(
  { product, brand, matches }: ProductScan,
  signal: AbortSignal
): Promise<string[]> {
  const response = await fetch(endpoint, {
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
    }),
  });

  if (response.status === 429) {
    throw new RecommendationError('Too many requests. Try again shortly.');
  }
  if (response.status === 504) {
    throw new RecommendationError('Recommendations took too long. Try again.');
  }
  if (!response.ok) {
    throw new RecommendationError(
      'AI recommendations are unavailable right now. Try again shortly.'
    );
  }

  const payload: unknown = await response.json().catch(() => null);
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('names' in payload) ||
    !Array.isArray(payload.names)
  ) {
    throw new RecommendationError(
      'FoodSense received an unreadable recommendation. Try again.'
    );
  }

  const names: string[] = [];
  for (const name of payload.names) {
    if (typeof name !== 'string' || !name.trim()) continue;
    names.push(name.trim());
    if (names.length === maxAlternatives) break;
  }
  return names;
}
