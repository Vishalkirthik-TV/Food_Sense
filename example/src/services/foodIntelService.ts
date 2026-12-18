import { normalizeBaseUrl } from './manufacturerCallService';

export type Severity = 'mild' | 'moderate' | 'severe';
export type ContributionType = 'reaction' | 'correction';

export type FoodIntelContribution = {
  id: string;
  type: ContributionType;
  product: string;
  ingredient: string;
  allergen: string;
  reaction: string;
  severity: Severity;
  notes: string;
  source: string;
  targetId: string | null;
  authorName: string;
  isOwner: boolean;
  corroborations: number;
  corroboratedByMe: boolean;
  createdAt: string;
  updatedAt: string;
  /** True for clearly labelled demo entries shown before the backend has data. */
  isSample?: boolean;
};

export type ContributionInput = {
  type?: ContributionType;
  product: string;
  ingredient?: string;
  allergen: string;
  reaction?: string;
  severity?: Severity;
  notes?: string;
  source?: string;
  targetId?: string | null;
};

export class FoodIntelError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

/**
 * Clearly labelled sample reports so the graph and the updates list look real
 * before the community backend has live data. They are never editable.
 */
export const SAMPLE_CONTRIBUTIONS: FoodIntelContribution[] = [
  {
    id: 'sample-1',
    type: 'reaction',
    product: 'Peanut Butter Cookies',
    ingredient: 'peanuts',
    allergen: 'Peanut',
    reaction: 'Hives',
    severity: 'severe',
    notes: 'Hives appeared within 20 minutes of eating two cookies.',
    source: 'Self-reported',
    targetId: null,
    authorName: 'Maya R.',
    isOwner: false,
    corroborations: 4,
    corroboratedByMe: false,
    createdAt: daysAgo(1),
    updatedAt: daysAgo(1),
    isSample: true,
  },
  {
    id: 'sample-2',
    type: 'reaction',
    product: 'Greek Yogurt',
    ingredient: 'whey protein',
    allergen: 'Milk',
    reaction: 'Stomach cramps',
    severity: 'moderate',
    notes: 'Cramps and nausea about an hour after eating.',
    source: 'Self-reported',
    targetId: null,
    authorName: 'Daniel K.',
    isOwner: false,
    corroborations: 3,
    corroboratedByMe: false,
    createdAt: daysAgo(2),
    updatedAt: daysAgo(2),
    isSample: true,
  },
  {
    id: 'sample-3',
    type: 'reaction',
    product: 'Whole Wheat Bread',
    ingredient: 'wheat flour',
    allergen: 'Wheat',
    reaction: 'Bloating',
    severity: 'mild',
    notes: 'Mild bloating after breakfast.',
    source: 'Family report',
    targetId: null,
    authorName: 'Priya S.',
    isOwner: false,
    corroborations: 2,
    corroboratedByMe: false,
    createdAt: daysAgo(4),
    updatedAt: daysAgo(4),
    isSample: true,
  },
  {
    id: 'sample-4',
    type: 'reaction',
    product: 'Pesto Sauce',
    ingredient: 'pine nuts',
    allergen: 'Tree Nuts',
    reaction: 'Lip swelling',
    severity: 'severe',
    notes: 'Lip and tongue swelling, treated with antihistamine.',
    source: 'Self-reported',
    targetId: null,
    authorName: 'Arjun M.',
    isOwner: false,
    corroborations: 5,
    corroboratedByMe: false,
    createdAt: daysAgo(6),
    updatedAt: daysAgo(6),
    isSample: true,
  },
  {
    id: 'sample-5',
    type: 'reaction',
    product: 'Chocolate Hazelnut Spread',
    ingredient: 'hazelnut',
    allergen: 'Tree Nuts',
    reaction: 'Eczema flare',
    severity: 'moderate',
    notes: 'Skin flare-up the next day.',
    source: 'Parent report',
    targetId: null,
    authorName: 'Elena V.',
    isOwner: false,
    corroborations: 3,
    corroboratedByMe: false,
    createdAt: daysAgo(8),
    updatedAt: daysAgo(8),
    isSample: true,
  },
  {
    id: 'sample-6',
    type: 'reaction',
    product: 'Soy Sauce',
    ingredient: 'soybean',
    allergen: 'Soy',
    reaction: 'Vomiting',
    severity: 'moderate',
    notes: 'Vomiting and stomach pain after dinner.',
    source: 'Self-reported',
    targetId: null,
    authorName: 'Noah T.',
    isOwner: false,
    corroborations: 2,
    corroboratedByMe: false,
    createdAt: daysAgo(10),
    updatedAt: daysAgo(10),
    isSample: true,
  },
  {
    id: 'sample-7',
    type: 'reaction',
    product: 'Shrimp Crackers',
    ingredient: 'shrimp',
    allergen: 'Shellfish',
    reaction: 'Anaphylaxis',
    severity: 'severe',
    notes: 'Emergency treatment needed after one cracker.',
    source: 'Clinic case (anonymized)',
    targetId: null,
    authorName: 'Dr. Iyer',
    isOwner: false,
    corroborations: 6,
    corroboratedByMe: false,
    createdAt: daysAgo(12),
    updatedAt: daysAgo(12),
    isSample: true,
  },
  {
    id: 'sample-8',
    type: 'correction',
    product: 'Peanut Butter Cookies',
    ingredient: '',
    allergen: 'Peanut',
    reaction: '',
    severity: 'moderate',
    notes:
      'The label also has a "may contain peanuts" shared-line warning - worth showing in the report.',
    source: 'Label photo checked',
    targetId: 'sample-1',
    authorName: 'Sam L.',
    isOwner: false,
    corroborations: 1,
    corroboratedByMe: false,
    createdAt: daysAgo(1),
    updatedAt: daysAgo(1),
    isSample: true,
  },
];

function normalizeContribution(raw: any): FoodIntelContribution | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  const product = typeof raw.product === 'string' ? raw.product : '';
  if (!product) return null;
  const severity: Severity =
    raw.severity === 'mild' || raw.severity === 'severe'
      ? raw.severity
      : 'moderate';
  return {
    id: raw.id,
    type: raw.type === 'correction' ? 'correction' : 'reaction',
    product,
    ingredient: typeof raw.ingredient === 'string' ? raw.ingredient : '',
    allergen: typeof raw.allergen === 'string' ? raw.allergen : '',
    reaction: typeof raw.reaction === 'string' ? raw.reaction : '',
    severity,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    source: typeof raw.source === 'string' ? raw.source : '',
    targetId: typeof raw.targetId === 'string' ? raw.targetId : null,
    authorName:
      typeof raw.authorName === 'string' && raw.authorName
        ? raw.authorName
        : 'Community member',
    isOwner: Boolean(raw.isOwner),
    corroborations:
      typeof raw.corroborations === 'number' ? raw.corroborations : 0,
    corroboratedByMe: Boolean(raw.corroboratedByMe),
    createdAt:
      typeof raw.createdAt === 'string'
        ? raw.createdAt
        : new Date().toISOString(),
    updatedAt:
      typeof raw.updatedAt === 'string'
        ? raw.updatedAt
        : new Date().toISOString(),
  };
}

async function requestJson(
  apiBaseUrl: string,
  path: string,
  token: string,
  init?: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown }
): Promise<any> {
  const base = normalizeBaseUrl(apiBaseUrl);
  if (!base) {
    throw new FoodIntelError('The app is not connected to a server yet.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method: init?.method || 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body !== undefined
          ? { 'Content-Type': 'application/json' }
          : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new FoodIntelError(
      'Could not reach the community service. Check your connection.'
    );
  } finally {
    clearTimeout(timer);
  }

  const payload: any = await response.json().catch(() => null);
  if (!response.ok) {
    throw new FoodIntelError(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : `Request failed (HTTP ${response.status}).`,
      response.status
    );
  }
  return payload;
}

export async function fetchContributions(input: {
  apiBaseUrl: string;
  token: string;
}): Promise<FoodIntelContribution[]> {
  const payload = await requestJson(
    input.apiBaseUrl,
    '/api/community/list',
    input.token
  );
  const list = Array.isArray(payload?.contributions)
    ? payload.contributions
    : [];
  return list
    .map(normalizeContribution)
    .filter((item: FoodIntelContribution | null): item is FoodIntelContribution => item !== null);
}

export async function createContribution(input: {
  apiBaseUrl: string;
  token: string;
  contribution: ContributionInput;
}): Promise<FoodIntelContribution> {
  const payload = await requestJson(
    input.apiBaseUrl,
    '/api/community/create',
    input.token,
    { method: 'POST', body: input.contribution }
  );
  const contribution = normalizeContribution(payload?.contribution);
  if (!contribution) {
    throw new FoodIntelError('The server returned an invalid contribution.');
  }
  return contribution;
}

export async function updateContribution(input: {
  apiBaseUrl: string;
  token: string;
  id: string;
  contribution: ContributionInput;
}): Promise<FoodIntelContribution> {
  const payload = await requestJson(
    input.apiBaseUrl,
    '/api/community/update',
    input.token,
    { method: 'PUT', body: { id: input.id, ...input.contribution } }
  );
  const contribution = normalizeContribution(payload?.contribution);
  if (!contribution) {
    throw new FoodIntelError('The server returned an invalid contribution.');
  }
  return contribution;
}

export async function deleteContribution(input: {
  apiBaseUrl: string;
  token: string;
  id: string;
}): Promise<void> {
  await requestJson(
    input.apiBaseUrl,
    `/api/community/delete?id=${encodeURIComponent(input.id)}`,
    input.token,
    { method: 'DELETE' }
  );
}

export async function corroborateContribution(input: {
  apiBaseUrl: string;
  token: string;
  id: string;
}): Promise<FoodIntelContribution | null> {
  const payload = await requestJson(
    input.apiBaseUrl,
    '/api/community/corroborate',
    input.token,
    { method: 'POST', body: { id: input.id } }
  );
  return normalizeContribution(payload?.contribution);
}

export type GraphNodeType = 'product' | 'ingredient' | 'allergen' | 'reaction';

export type GraphNode = {
  id: string;
  label: string;
  type: GraphNodeType;
  /** How often this node was reported (weighted by corroborations). */
  mentions: number;
};

export type GraphEdge = {
  id: string;
  from: string;
  to: string;
  weight: number;
};

/** Turns community reports into nodes (products, ingredients, allergens, reactions) and edges. */
export function buildGraph(contributions: FoodIntelContribution[]): {
  nodes: GraphNode[];
  edges: GraphEdge[];
} {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();

  const addNode = (type: GraphNodeType, label: string, weight: number) => {
    const key = `${type}:${label.trim().toLowerCase()}`;
    const existing = nodes.get(key);
    if (existing) {
      existing.mentions += weight;
    } else {
      nodes.set(key, { id: key, label: label.trim(), type, mentions: weight });
    }
    return key;
  };

  const addEdge = (from: string, to: string, weight: number) => {
    if (from === to) return;
    const key = [from, to].sort().join('|');
    const existing = edges.get(key);
    if (existing) {
      existing.weight += weight;
    } else {
      edges.set(key, { id: key, from, to, weight });
    }
  };

  for (const contribution of contributions) {
    if (contribution.type === 'correction') continue;
    const weight = 1 + contribution.corroborations;

    const productId = addNode('product', contribution.product, weight);
    const allergenId = contribution.allergen
      ? addNode('allergen', contribution.allergen, weight)
      : null;
    const ingredientId = contribution.ingredient
      ? addNode('ingredient', contribution.ingredient, weight)
      : null;
    const reactionId = contribution.reaction
      ? addNode('reaction', contribution.reaction, weight)
      : null;

    if (allergenId) addEdge(productId, allergenId, weight);
    if (ingredientId) {
      addEdge(productId, ingredientId, weight);
      if (allergenId) addEdge(ingredientId, allergenId, weight);
    }
    if (allergenId && reactionId) addEdge(allergenId, reactionId, weight);
  }

  return { nodes: Array.from(nodes.values()), edges: Array.from(edges.values()) };
}
