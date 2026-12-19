import type { EvidenceItem, ScanPayload } from './types';

const USER_AGENT = 'FoodSense/1.0 (allergen safety; support@foodsense.app)';
const OFF_BASE = 'https://world.openfoodfacts.org';
const TAVILY_URL = 'https://api.tavily.com/search';
const FIRECRAWL_AGENT_URL = 'https://api.firecrawl.dev/v2/agent';

export type SourceResult = {
  items: EvidenceItem[];
  detail: string;
  skipped?: boolean;
};

export type FirecrawlStart = { jobId: string; detail: string };

export type FirecrawlPoll = {
  status: 'processing' | 'completed' | 'failed';
  detail: string;
  items: EvidenceItem[];
  error?: string;
};

async function fetchJson(
  url: string,
  init: RequestInit,
  timeoutMs = 20_000
): Promise<any> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!response.ok) {
    const message =
      data?.error?.message ||
      data?.error ||
      data?.detail?.error ||
      `HTTP ${response.status}`;
    throw new Error(typeof message === 'string' ? message : `HTTP ${response.status}`);
  }
  return data;
}

export function humanizeTag(tag: string): string {
  return tag
    .replace(/^[a-z]{2}:/i, '')
    .replace(/-/g, ' ')
    .trim();
}

function offProductUrl(code?: string): string | undefined {
  return code ? `${OFF_BASE}/product/${encodeURIComponent(code)}` : undefined;
}

function offEvidence(product: any, index: number): EvidenceItem {
  const code = typeof product?.code === 'string' ? product.code : undefined;
  const name = product?.product_name || 'Open Food Facts product';
  const brand = product?.brands || '';
  const ingredients =
    product?.ingredients_text_en || product?.ingredients_text || '';
  const allergens = Array.isArray(product?.allergens_tags)
    ? product.allergens_tags.map(humanizeTag)
    : [];
  const traces = Array.isArray(product?.traces_tags)
    ? product.traces_tags.map(humanizeTag)
    : [];

  const lines = [
    `${name}${brand ? ` by ${brand}` : ''}`,
    ingredients ? `Ingredients: ${String(ingredients).slice(0, 700)}` : '',
    allergens.length ? `Declared allergens: ${allergens.join(', ')}` : '',
    traces.length ? `May contain: ${traces.join(', ')}` : '',
  ].filter(Boolean);

  return {
    id: `off-${code || index}-${Date.now()}`,
    source: 'openfoodfacts',
    title: `${name}${brand ? ` (${brand})` : ''}`,
    url: offProductUrl(code),
    snippet: lines.join('\n'),
    facts: {
      code,
      productName: name,
      brand,
      ingredientsText: ingredients,
      allergensTags: allergens,
      tracesTags: traces,
      labels: Array.isArray(product?.labels_tags)
        ? product.labels_tags.map(humanizeTag)
        : [],
      categories: Array.isArray(product?.categories_tags)
        ? product.categories_tags.map(humanizeTag)
        : [],
      imageUrl: product?.image_url || undefined,
    },
    fetchedAt: new Date().toISOString(),
  };
}

export async function collectOpenFoodFacts(
  scan: ScanPayload
): Promise<SourceResult> {
  const barcode = scan.barcode?.trim();
  const query = [scan.product, scan.brand].filter(Boolean).join(' ').trim();

  if (barcode) {
    const fields = [
      'code',
      'product_name',
      'brands',
      'ingredients_text',
      'ingredients_text_en',
      'allergens_tags',
      'traces_tags',
      'labels_tags',
      'categories_tags',
      'image_url',
    ].join(',');
    let data: any;
    try {
      data = await fetchJson(
        `${OFF_BASE}/api/v3/product/${encodeURIComponent(
          barcode
        )}?fields=${fields}`,
        { headers: { 'User-Agent': USER_AGENT } },
        15_000
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (/404|not found/i.test(message)) {
        return { items: [], detail: `No Open Food Facts entry for ${barcode}` };
      }
      throw error;
    }
    const product = data?.product;
    if (product?.code || product?.product_name) {
      return {
        items: [offEvidence(product, 0)],
        detail: `Found product ${product.product_name || barcode}`,
      };
    }
    return { items: [], detail: `No Open Food Facts entry for ${barcode}` };
  }

  if (!query) {
    return {
      items: [],
      detail: 'No barcode or product name to look up',
      skipped: true,
    };
  }

  const data = await fetchJson(
    `${OFF_BASE}/cgi/search.pl?search_terms=${encodeURIComponent(
      query
    )}&search_simple=1&action=process&json=1&page_size=5`,
    { headers: { 'User-Agent': USER_AGENT } },
    18_000
  );
  const products: any[] = Array.isArray(data?.products)
    ? data.products.slice(0, 3)
    : [];
  if (products.length === 0) {
    return { items: [], detail: `No Open Food Facts match for "${query}"` };
  }
  return {
    items: products.map((product, index) => offEvidence(product, index)),
    detail: `${products.length} Open Food Facts match${
      products.length === 1 ? '' : 'es'
    }`,
  };
}

export async function collectTavily(scan: ScanPayload): Promise<SourceResult> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) {
    return {
      items: [],
      detail: 'TAVILY_API_KEY is not configured',
      skipped: true,
    };
  }

  const subject =
    [scan.product, scan.brand].filter(Boolean).join(' ') ||
    scan.barcode ||
    'scanned food product';
  const query = `${subject} ingredients allergen statement "may contain" manufacturing shared lines`;
  const data = await fetchJson(
    TAVILY_URL,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        search_depth: 'advanced',
        include_answer: 'advanced',
        max_results: 5,
        chunks_per_source: 2,
      }),
    },
    22_000
  );

  const items: EvidenceItem[] = [];
  if (typeof data?.answer === 'string' && data.answer.trim()) {
    items.push({
      id: `tavily-answer-${Date.now()}`,
      source: 'tavily',
      title: 'Web research summary',
      snippet: data.answer.trim().slice(0, 1200),
      fetchedAt: new Date().toISOString(),
    });
  }
  const results: any[] = Array.isArray(data?.results) ? data.results : [];
  results.slice(0, 5).forEach((result, index) => {
    if (!result?.url) return;
    items.push({
      id: `tavily-${index}-${Date.now()}`,
      source: 'tavily',
      title: String(result.title || result.url),
      url: String(result.url),
      snippet: String(result.content || '').slice(0, 900),
      facts: { score: result.score },
      fetchedAt: new Date().toISOString(),
    });
  });

  return {
    items,
    detail: items.length
      ? `${items.length} web source${items.length === 1 ? '' : 's'}`
      : 'No web results',
  };
}

const FIRECRAWL_SCHEMA = {
  type: 'object',
  properties: {
    productName: { type: 'string' },
    brand: { type: 'string' },
    ingredients: { type: 'array', items: { type: 'string' } },
    declaredAllergens: { type: 'array', items: { type: 'string' } },
    mayContain: { type: 'array', items: { type: 'string' } },
    manufacturerStatements: { type: 'array', items: { type: 'string' } },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          claim: { type: 'string' },
          sourceUrl: { type: 'string' },
          confidence: { type: 'string' },
        },
      },
    },
    sources: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          url: { type: 'string' },
        },
      },
    },
  },
};

export async function startFirecrawlAgent(
  scan: ScanPayload
): Promise<FirecrawlStart> {
  const apiKey = process.env.FIRECRAWL_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('FIRECRAWL_API_KEY is not configured');
  }
  const subject =
    [scan.product, scan.brand].filter(Boolean).join(' ') ||
    scan.barcode ||
    'the scanned food product';
  const prompt = [
    `Investigate the food product "${subject}"${
      scan.barcode ? ` (barcode ${scan.barcode})` : ''
    } for allergy safety.`,
    `Find: the official ingredient list, declared allergen statements ("contains"), "may contain"/shared-line warnings, manufacturing or recall notices, and any statements from the brand or regulator.`,
    `Prefer the brand's official website, FDA/EFSA/USDA pages, and major retailers. Do not guess: if a fact cannot be verified, leave it out.`,
  ].join(' ');

  const data = await fetchJson(
    FIRECRAWL_AGENT_URL,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt,
        schema: FIRECRAWL_SCHEMA,
        model: 'spark-2',
        effort: 'low',
        maxCredits: Number(process.env.FIRECRAWL_MAX_CREDITS || 100),
      }),
    },
    25_000
  );
  const jobId = data?.id || data?.jobId;
  if (!jobId) throw new Error('Firecrawl did not return a job id');
  return { jobId: String(jobId), detail: 'Deep investigation started' };
}

export async function pollFirecrawlAgent(
  jobId: string
): Promise<FirecrawlPoll> {
  const apiKey = process.env.FIRECRAWL_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: 'failed',
      detail: 'FIRECRAWL_API_KEY is not configured',
      items: [],
      error: 'FIRECRAWL_API_KEY is not configured',
    };
  }
  const data = await fetchJson(
    `${FIRECRAWL_AGENT_URL}/${encodeURIComponent(jobId)}`,
    { headers: { Authorization: `Bearer ${apiKey}` } },
    20_000
  );

  if (data?.status === 'processing') {
    return { status: 'processing', detail: 'Agent still investigating', items: [] };
  }
  if (data?.status === 'failed') {
    return {
      status: 'failed',
      detail: data?.error || 'Deep investigation failed',
      items: [],
      error: data?.error || 'Deep investigation failed',
    };
  }

  const payload = data?.data && typeof data.data === 'object' ? data.data : {};
  const sources = Array.isArray(payload.sources) ? payload.sources : [];
  const summary = {
    productName: payload.productName,
    brand: payload.brand,
    ingredients: payload.ingredients,
    declaredAllergens: payload.declaredAllergens,
    mayContain: payload.mayContain,
    manufacturerStatements: payload.manufacturerStatements,
    findings: payload.findings,
  };
  const items: EvidenceItem[] = [
    {
      id: `firecrawl-${jobId}`,
      source: 'firecrawl',
      title: 'Firecrawl deep investigation',
      url: sources[0]?.url,
      snippet: JSON.stringify(summary).slice(0, 1600),
      facts: { ...summary, sources },
      fetchedAt: new Date().toISOString(),
    },
  ];
  return {
    status: 'completed',
    detail: `Deep investigation completed${
      sources.length ? ` (${sources.length} sources)` : ''
    }`,
    items,
  };
}
