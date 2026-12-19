import type { ObjectId } from 'mongodb';

import {
  getStoredAlternativesCollection,
  type StoredAlternativeProduct,
} from './db';

export type AlternativeProduct = StoredAlternativeProduct;

type GenerateInput = {
  product: string;
  brand?: string;
  avoidList: string[];
};

type GenerateResult = {
  items: AlternativeProduct[];
  source: string;
};

type Candidate = {
  title: string;
  url: string;
  description: string;
};

const FIRECRAWL_SEARCH_URL = 'https://api.firecrawl.dev/v2/search';
const BLOCKED_HOSTS = [
  'facebook.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  'youtube.com',
  'youtu.be',
  'pinterest.com',
  'tiktok.com',
  'linkedin.com',
];

export function getHostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Product link';
  }
}

function isValidWebUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    const parsed = new URL(url);
    if (BLOCKED_HOSTS.some((host) => parsed.hostname.endsWith(host))) {
      return false;
    }
    if (/\.(pdf|jpg|jpeg|png|gif|svg|zip)$/i.test(parsed.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

function candidateScore(candidate: Candidate): number {
  const host = getHostLabel(candidate.url);
  const blob = `${candidate.title} ${candidate.description}`.toLowerCase();
  let score = 0;
  if (
    /(amazon|flipkart|bigbasket|zepto|blinkit|instacart|walmart|target|kroger|ebay|shop|store)/i.test(
      host
    )
  ) {
    score += 4;
  }
  if (/\b(buy|shop|product|pack|price)\b/i.test(blob)) score += 2;
  if (/\b(alternative|substitute|free from|allergen)\b/i.test(blob)) score += 2;
  if (/\b(recipe|blog|news|forum|reddit)\b/i.test(blob)) score -= 3;
  return score;
}

async function firecrawlSearch(
  query: string,
  limit: number
): Promise<Candidate[]> {
  const apiKey = process.env.FIRECRAWL_API_KEY?.trim();
  if (!apiKey) return [];

  const response = await fetch(FIRECRAWL_SEARCH_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(25_000),
    body: JSON.stringify({
      query: query.slice(0, 500),
      limit,
      country: process.env.RECOMMENDATION_COUNTRY?.trim() || 'IN',
      sources: [{ type: 'web' }],
      timeout: 20_000,
    }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      data?.error || `Firecrawl search returned HTTP ${response.status}`
    );
  }

  const web: any[] = Array.isArray(data?.data?.web) ? data.data.web : [];
  return web
    .map((item) => ({
      title: String(item?.title || '').trim(),
      url: String(item?.url || '').trim(),
      description: String(item?.description || '').trim(),
    }))
    .filter((item) => item.title && isValidWebUrl(item.url));
}

function dedupeCandidates(candidates: Candidate[]): Candidate[] {
  const seen = new Set<string>();
  const unique: Candidate[] = [];
  for (const candidate of candidates) {
    const key = candidate.url.replace(/\/$/, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(candidate);
  }
  return unique.sort((a, b) => candidateScore(b) - candidateScore(a));
}

async function rankWithGemini(
  candidates: Candidate[],
  input: GenerateInput
): Promise<AlternativeProduct[] | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || candidates.length === 0) return null;
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

  const prompt = [
    `Pick up to 4 real alternative products a shopper could buy instead of "${input.product}".`,
    input.avoidList.length
      ? `They must avoid these allergens: ${input.avoidList.join(', ')}. Prefer alternatives that look free of them.`
      : `Prefer clearly labeled allergy-friendly alternatives.`,
    `Only use URLs from the candidate list below. Never invent a URL or a product name.`,
    ``,
    `CANDIDATES:`,
    ...candidates.map(
      (candidate, index) =>
        `${index + 1}. ${candidate.title}\nURL: ${candidate.url}\n${candidate.description.slice(0, 220)}`
    ),
    ``,
    `Return ONLY a JSON array of up to 4 objects:`,
    `[{"name":"Full product name","reason":"1 concise sentence on why it is a good alternative","url":"exact candidate URL"}]`,
    `If none are genuine purchasable alternatives, return [].`,
  ].join('\n');

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    }
  );
  const data = await response.json().catch(() => null);
  if (!response.ok) return null;

  const raw: string =
    data?.candidates?.[0]?.content?.parts
      ?.map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
      .join('\n')
      .trim() || '';
  const start = raw.indexOf('[');
  const end = raw.lastIndexOf(']');
  if (start === -1 || end <= start) return null;

  let parsed: any[];
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;

  const allowedUrls = new Map(
    candidates.map((candidate) => [
      candidate.url.replace(/\/$/, '').toLowerCase(),
      candidate,
    ])
  );
  const items: AlternativeProduct[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') continue;
    const url =
      typeof entry.url === 'string'
        ? entry.url.trim().replace(/\/$/, '').toLowerCase()
        : '';
    const candidate = allowedUrls.get(url);
    if (!candidate) continue;
    const name =
      typeof entry.name === 'string' && entry.name.trim()
        ? entry.name.trim().slice(0, 160)
        : candidate.title.slice(0, 160);
    items.push({
      name,
      reason:
        typeof entry.reason === 'string' && entry.reason.trim()
          ? entry.reason.trim().slice(0, 240)
          : candidate.description.slice(0, 240) ||
            'Alternative found by live web search.',
      url: candidate.url,
      sourceLabel: getHostLabel(candidate.url),
    });
    if (items.length === 4) break;
  }
  return items.length > 0 ? items : null;
}

function mapCandidates(candidates: Candidate[]): AlternativeProduct[] {
  return candidates.slice(0, 4).map((candidate) => ({
    name: candidate.title
      .replace(/\s*[|\-–]\s*(Amazon\.in|Flipkart|Walmart|Target).*$/i, '')
      .trim()
      .slice(0, 160),
    reason:
      candidate.description.slice(0, 240) ||
      'Alternative found by live web search.',
    url: candidate.url,
    sourceLabel: getHostLabel(candidate.url),
  }));
}

async function fetchOpenFoodFactsAlternatives(
  product: string,
  avoidList: string[]
): Promise<AlternativeProduct[]> {
  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
        product.slice(0, 120)
      )}&search_simple=1&action=process&json=1&page_size=12`,
      {
        headers: {
          'User-Agent': 'FoodSense/1.0 (allergen safety; support@foodsense.app)',
        },
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const products: any[] = Array.isArray(data?.products) ? data.products : [];
    const avoidLower = avoidList.map((a) => a.toLowerCase());
    const origLower = product.toLowerCase();

    const matches: AlternativeProduct[] = [];
    const seen = new Set<string>();
    for (const p of products) {
      const name = String(p?.product_name || '').trim();
      const brand = String(p?.brands || '').trim();
      const code = String(p?.code || '').trim();
      if (!name || name.toLowerCase() === origLower || seen.has(name.toLowerCase())) {
        continue;
      }
      const allergenBlob = `${p?.allergens || ''} ${(p?.allergens_tags || []).join(
        ' '
      )} ${p?.ingredients_text || ''}`.toLowerCase();
      if (avoidLower.some((a) => a && allergenBlob.includes(a))) continue;
      if (!code) continue;
      seen.add(name.toLowerCase());
      matches.push({
        name: brand ? `${name} (${brand})` : name,
        reason:
          avoidList.length > 0
            ? `Open Food Facts label data does not list ${avoidList.join(', ')}.`
            : 'Similar product with Open Food Facts ingredient data.',
        url: `https://world.openfoodfacts.org/product/${encodeURIComponent(code)}`,
        sourceLabel: 'openfoodfacts.org',
      });
      if (matches.length >= 4) break;
    }
    return matches;
  } catch {
    return [];
  }
}

export async function generateAlternatives(
  input: GenerateInput
): Promise<GenerateResult> {
  const avoidText = input.avoidList.slice(0, 3).join(' ');
  const subject = `${input.product}${input.brand ? ` ${input.brand}` : ''}`.trim();

  if (process.env.FIRECRAWL_API_KEY?.trim()) {
    const queries = avoidText
      ? [
          `${subject} ${avoidText} free alternative buy`,
          `best ${avoidText} free substitute for ${input.product}`,
        ]
      : [
          `${subject} alternative product buy`,
          `best alternatives to ${input.product}`,
        ];

    const results = await Promise.allSettled(
      queries.map((query) => firecrawlSearch(query, 8))
    );
    const candidates = dedupeCandidates(
      results.flatMap((result) =>
        result.status === 'fulfilled' ? result.value : []
      )
    );

    if (candidates.length > 0) {
      const ranked = await rankWithGemini(candidates, input).catch(() => null);
      return {
        items: ranked || mapCandidates(candidates),
        source: ranked ? 'firecrawl+gemini' : 'firecrawl',
      };
    }
  }

  const offAlternatives = await fetchOpenFoodFactsAlternatives(
    input.product,
    input.avoidList
  );
  return { items: offAlternatives, source: 'openfoodfacts' };
}

export async function loadStoredAlternatives(
  userId: ObjectId,
  scanId: string
): Promise<AlternativeProduct[] | null> {
  const collection = await getStoredAlternativesCollection();
  const stored = await collection.findOne({ userId, scanId });
  return stored?.alternatives || null;
}

export async function saveStoredAlternatives(input: {
  userId: ObjectId;
  scanId: string;
  product?: string;
  barcode?: string;
  alternatives: AlternativeProduct[];
  source: string;
}): Promise<void> {
  if (input.alternatives.length === 0) return;
  const collection = await getStoredAlternativesCollection();
  const now = new Date();
  await collection.updateOne(
    { userId: input.userId, scanId: input.scanId },
    {
      $set: {
        alternatives: input.alternatives,
        source: input.source,
        product: input.product,
        barcode: input.barcode,
        updatedAt: now,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );
}
