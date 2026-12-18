import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkAuth, handlePreflight } from '../lib/vapi';

type RecommendationsRequest = {
  product: string;
  brand?: string;
  matches?: string[];
  userAllergies?: string[];
};

export type AlternativeProduct = {
  name: string;
  brand?: string;
  reason: string;
  url: string;
  sourceLabel: string;
};

function getHostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Product link';
  }
}

function buildSmartFallbackLinks(
  product: string,
  avoidList: string[]
): AlternativeProduct[] {
  const allergenFreePrefix =
    avoidList.length > 0 ? `${avoidList.slice(0, 2).join(' and ')} free` : 'allergen free';
  const cleanProduct = product.replace(/\b(pack|box|pouch|jar|bottle)\b/gi, '').trim() || product;

  const queries = [
    {
      name: `${allergenFreePrefix.replace(/^./, (c) => c.toUpperCase())} ${cleanProduct} (Amazon)`,
      reason: `Direct Amazon search filtered for ${allergenFreePrefix} alternatives to ${product}.`,
      url: `https://www.amazon.in/s?k=${encodeURIComponent(`${allergenFreePrefix} ${cleanProduct}`)}`,
      sourceLabel: 'amazon.in',
    },
    {
      name: `${allergenFreePrefix.replace(/^./, (c) => c.toUpperCase())} ${cleanProduct} (Flipkart)`,
      reason: `Browse ${allergenFreePrefix} options for ${product} on Flipkart.`,
      url: `https://www.flipkart.com/search?q=${encodeURIComponent(`${allergenFreePrefix} ${cleanProduct}`)}`,
      sourceLabel: 'flipkart.com',
    },
    {
      name: `Top rated ${allergenFreePrefix} ${cleanProduct} brands`,
      reason: `Web search for verified ${allergenFreePrefix} brands similar to ${product}.`,
      url: `https://www.google.com/search?q=${encodeURIComponent(`best ${allergenFreePrefix} ${cleanProduct} brands`)}`,
      sourceLabel: 'google.com',
    },
    {
      name: `Open Food Facts: ${allergenFreePrefix} ${cleanProduct}`,
      reason: `Compare full ingredient & allergen labels on Open Food Facts.`,
      url: `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(cleanProduct)}&search_simple=1`,
      sourceLabel: 'openfoodfacts.org',
    },
  ];

  return queries;
}

async function fetchOpenFoodFactsAlternatives(
  product: string,
  avoidList: string[]
): Promise<AlternativeProduct[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
        product
      )}&search_simple=1&action=process&json=1&page_size=12`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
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
      const allergenBlob = `${p?.allergens || ''} ${(p?.allergens_tags || []).join(' ')} ${p?.ingredients_text || ''}`.toLowerCase();
      if (avoidLower.some((a) => a && allergenBlob.includes(a))) {
        continue;
      }
      seen.add(name.toLowerCase());
      const fullName = brand ? `${name} (${brand})` : name;
      const url = code
        ? `https://world.openfoodfacts.org/product/${encodeURIComponent(code)}`
        : `https://www.amazon.in/s?k=${encodeURIComponent(fullName)}`;
      matches.push({
        name: fullName,
        reason:
          avoidList.length > 0
            ? `No ${avoidList.join(', ')} listed in Open Food Facts label data.`
            : 'Similar product with transparent Open Food Facts ingredient data.',
        url,
        sourceLabel: code ? 'openfoodfacts.org' : 'amazon.in',
      });
      if (matches.length >= 4) break;
    }
    return matches;
  } catch {
    return [];
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!checkAuth(req, res)) return;

  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

  const body = (req.body || {}) as RecommendationsRequest;
  const product = (body.product || '').trim();
  const brand = (body.brand || '').trim();
  if (!product) {
    return res.status(400).json({ error: 'Product name is required.' });
  }

  const avoidSet = new Set<string>(
    [...(body.matches || []), ...(body.userAllergies || [])]
      .map((a) => String(a).trim())
      .filter(Boolean)
  );
  const avoidList = Array.from(avoidSet);

  const sendFallback = async () => {
    const offAlts = await fetchOpenFoodFactsAlternatives(product, avoidList);
    const alternatives =
      offAlts.length >= 2
        ? offAlts
        : [...offAlts, ...buildSmartFallbackLinks(product, avoidList)].slice(0, 4);
    return res.status(200).json({
      ok: true,
      fallback: true,
      alternatives,
      names: alternatives.map((a) => a.name),
    });
  };

  if (!geminiApiKey) {
    return sendFallback();
  }

  const prompt = [
    `Find 4 real, purchasable alternative food products to "${product}"${brand ? ` by ${brand}` : ''}.`,
    avoidList.length > 0
      ? `The user MUST AVOID these allergens: ${avoidList.join(', ')}. Every recommended product must be clearly free of those allergens.`
      : `Recommend well-known allergy-friendly / cleaner-label alternatives.`,
    `Use Google Search to find real products and real product/store URLs (e.g., official brand pages, Amazon, Flipkart, BigBasket, Target, Walmart).`,
    ``,
    `Return ONLY a valid JSON array (no markdown fences, no commentary) of up to 4 objects:`,
    `[`,
    `  {`,
    `    "name": "Full Product Name (including brand)",`,
    `    "reason": "1 concise sentence explaining why it is a safer alternative",`,
    `    "url": "https://... direct product page or store URL found via search"`,
    `  }`,
    `]`,
  ].join('\n');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.3,
        },
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return sendFallback();
    }

    const candidate = data?.candidates?.[0];
    const rawText: string =
      candidate?.content?.parts
        ?.map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
        .join('\n')
        .trim() || '';

    // Collect real grounding URLs returned by Gemini's Google Search tool
    const groundingChunks: Array<{ uri?: string; title?: string }> =
      (candidate?.groundingMetadata?.groundingChunks || [])
        .map((c: any) => c?.web)
        .filter((w: any) => w && typeof w.uri === 'string');

    // Parse JSON array out of Gemini response
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
    if (!arrayMatch) {
      return sendFallback();
    }

    const parsed = JSON.parse(arrayMatch[0]) as Array<{
      name?: string;
      reason?: string;
      url?: string;
    }>;

    const alternatives: AlternativeProduct[] = [];
    for (let i = 0; i < parsed.length && alternatives.length < 4; i++) {
      const item = parsed[i];
      const name = typeof item?.name === 'string' ? item.name.trim() : '';
      if (!name) continue;

      const reason =
        typeof item?.reason === 'string' && item.reason.trim()
          ? item.reason.trim()
          : avoidList.length > 0
            ? `Suggested alternative free from ${avoidList.join(', ')}.`
            : 'Allergy-friendly alternative product.';

      let url =
        typeof item?.url === 'string' && /^https?:\/\//i.test(item.url.trim())
          ? item.url.trim()
          : '';

      // Prefer a matching grounding URL if model omitted one
      if (!url && groundingChunks[i]?.uri) {
        url = groundingChunks[i].uri!;
      }
      if (!url) {
        url = `https://www.google.com/search?q=${encodeURIComponent(name)}`;
      }

      alternatives.push({
        name,
        reason,
        url,
        sourceLabel: getHostLabel(url),
      });
    }

    if (alternatives.length === 0) {
      return sendFallback();
    }

    return res.status(200).json({
      ok: true,
      fallback: false,
      alternatives,
      names: alternatives.map((a) => a.name),
    });
  } catch {
    return sendFallback();
  }
}
