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
  stored?: boolean;
};

type ProductScan = {
  apiBaseUrl: string;
  scanId?: string;
  token?: string;
  product: string;
  brand?: string;
  barcode?: string;
  matches: string[];
  userAllergies?: string[];
  refresh?: boolean;
};

type StoredRequest = {
  apiBaseUrl: string;
  token: string;
  scanId: string;
};

export class RecommendationError extends Error {}

const maxAlternatives = 4;

function normalizeItems(raw: unknown): AlternativeProduct[] {
  if (!Array.isArray(raw)) return [];
  const items: AlternativeProduct[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const url = typeof item.url === 'string' ? item.url.trim() : '';
    if (!name || !/^https?:\/\//i.test(url)) continue;
    items.push({
      name: name.slice(0, 160),
      reason:
        typeof item.reason === 'string' && item.reason.trim()
          ? item.reason.trim().slice(0, 240)
          : 'Alternative found by live web search.',
      url,
      sourceLabel:
        typeof item.sourceLabel === 'string' && item.sourceLabel.trim()
          ? item.sourceLabel.trim()
          : 'Product link',
    });
    if (items.length === maxAlternatives) break;
  }
  return items;
}

export async function requestAlternatives(
  {
    apiBaseUrl,
    scanId,
    token,
    product,
    brand,
    barcode,
    matches,
    userAllergies = [],
    refresh = false,
  }: ProductScan,
  signal: AbortSignal
): Promise<AlternativesResponse> {
  const base = normalizeBaseUrl(apiBaseUrl);
  if (!base) {
    throw new RecommendationError(
      'Connect the app to your FoodSense backend to find alternate products.'
    );
  }

  const response = await fetch(`${base}/api/recommendations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal,
    body: JSON.stringify({
      scanId: scanId?.slice(0, 120) ?? '',
      product: product.trim().slice(0, 200),
      brand: brand?.trim().slice(0, 120) ?? '',
      barcode: barcode?.trim().slice(0, 80) ?? '',
      matches: matches
        .map((name) => name.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 20),
      userAllergies: userAllergies
        .map((name) => name.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 20),
      refresh,
    }),
  });

  const payload: any = await response.json().catch(() => null);
  if (!response.ok) {
    throw new RecommendationError(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : `Could not find alternate products (HTTP ${response.status}).`
    );
  }

  return {
    items: normalizeItems(payload?.alternatives),
    usedFallback: Boolean(payload?.fallback),
    stored: Boolean(payload?.stored),
  };
}

export async function fetchStoredAlternatives({
  apiBaseUrl,
  token,
  scanId,
}: StoredRequest): Promise<AlternativeProduct[]> {
  const base = normalizeBaseUrl(apiBaseUrl);
  if (!base || !token) return [];

  const response = await fetch(
    `${base}/api/recommendations?scanId=${encodeURIComponent(scanId)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (response.status === 404) return [];
  const payload: any = await response.json().catch(() => null);
  if (!response.ok) return [];
  return normalizeItems(payload?.alternatives);
}
