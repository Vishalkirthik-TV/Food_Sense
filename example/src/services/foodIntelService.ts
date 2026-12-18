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

export type SafePlaceSource = { label: string; url: string };

export type SafePlace = {
  id: string;
  name: string;
  area: string;
  address: string;
  cuisine: string;
  allergenFreeOptions: string[];
  notes: string;
  sources: SafePlaceSource[];
  authorName: string;
  isOwner: boolean;
  corroborations: number;
  corroboratedByMe: boolean;
  communityVerified: boolean;
  dataVerified: boolean;
  verification: 'both' | 'community' | 'data' | 'none';
  suitableForYou: boolean;
  missingAllergenCoverage: string[];
  coverageCount: number;
  coverageTotal: number;
  score: number;
  createdAt: string;
  updatedAt: string;
  /** True for clearly labelled demo entries. */
  isSample?: boolean;
};

export type SafePlaceInput = {
  name: string;
  area: string;
  address?: string;
  cuisine?: string;
  allergenFreeOptions: string[];
  notes?: string;
  sources?: SafePlaceSource[];
};

function normalizeSafePlace(raw: any): SafePlace | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  const name = typeof raw.name === 'string' ? raw.name : '';
  if (!name) return null;
  const verification =
    raw.verification === 'both' ||
    raw.verification === 'community' ||
    raw.verification === 'data'
      ? raw.verification
      : 'none';
  return {
    id: raw.id,
    name,
    area: typeof raw.area === 'string' ? raw.area : '',
    address: typeof raw.address === 'string' ? raw.address : '',
    cuisine: typeof raw.cuisine === 'string' ? raw.cuisine : '',
    allergenFreeOptions: Array.isArray(raw.allergenFreeOptions)
      ? raw.allergenFreeOptions.filter(
          (option: unknown): option is string => typeof option === 'string'
        )
      : [],
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    sources: Array.isArray(raw.sources)
      ? raw.sources
          .filter(
            (source: any) =>
              source &&
              typeof source.url === 'string' &&
              /^https?:\/\//i.test(source.url)
          )
          .map((source: any) => ({
            label:
              typeof source.label === 'string' && source.label
                ? source.label
                : 'Source',
            url: source.url,
          }))
      : [],
    authorName:
      typeof raw.authorName === 'string' && raw.authorName
        ? raw.authorName
        : 'Community member',
    isOwner: Boolean(raw.isOwner),
    corroborations:
      typeof raw.corroborations === 'number' ? raw.corroborations : 0,
    corroboratedByMe: Boolean(raw.corroboratedByMe),
    communityVerified: Boolean(raw.communityVerified),
    dataVerified: Boolean(raw.dataVerified),
    verification,
    suitableForYou: Boolean(raw.suitableForYou),
    missingAllergenCoverage: Array.isArray(raw.missingAllergenCoverage)
      ? raw.missingAllergenCoverage.filter(
          (item: unknown): item is string => typeof item === 'string'
        )
      : [],
    coverageCount:
      typeof raw.coverageCount === 'number' ? raw.coverageCount : 0,
    coverageTotal:
      typeof raw.coverageTotal === 'number' ? raw.coverageTotal : 0,
    score: typeof raw.score === 'number' ? raw.score : 0,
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

export async function fetchSafePlaces(input: {
  apiBaseUrl: string;
  token: string;
  allergies?: string[];
}): Promise<SafePlace[]> {
  const payload = await requestJson(
    input.apiBaseUrl,
    '/api/community/places',
    input.token,
    {
      method: 'POST',
      body: { allergies: input.allergies || [] },
    }
  );
  const list = Array.isArray(payload?.places) ? payload.places : [];
  return list
    .map(normalizeSafePlace)
    .filter((place: SafePlace | null): place is SafePlace => place !== null);
}

export async function createSafePlace(input: {
  apiBaseUrl: string;
  token: string;
  place: SafePlaceInput;
}): Promise<SafePlace> {
  const payload = await requestJson(
    input.apiBaseUrl,
    '/api/community/place-create',
    input.token,
    { method: 'POST', body: input.place }
  );
  const place = normalizeSafePlace(payload?.place);
  if (!place) throw new FoodIntelError('The server returned an invalid place.');
  return place;
}

export async function corroborateSafePlace(input: {
  apiBaseUrl: string;
  token: string;
  id: string;
}): Promise<SafePlace | null> {
  const payload = await requestJson(
    input.apiBaseUrl,
    '/api/community/place-corroborate',
    input.token,
    { method: 'POST', body: { id: input.id } }
  );
  return normalizeSafePlace(payload?.place);
}

export type CommunityProfile = {
  id: string;
  displayName: string;
  avatarDataUrl: string;
  allergens: string[];
  isMe: boolean;
  sharedAllergens: string[];
  createdAt: string;
  updatedAt: string;
  /** True for clearly labelled demo profiles shown before the network grows. */
  isSample?: boolean;
};

/**
 * Clearly labelled mock profiles so the People graph has a network to show
 * before other real users report their allergens. They are never editable.
 */
export const SAMPLE_COMMUNITY_PROFILES: CommunityProfile[] = [
  {
    id: 'sample-profile-maya',
    displayName: 'Maya R.',
    avatarDataUrl: '',
    allergens: ['Peanut', 'Tree nuts'],
    isMe: false,
    sharedAllergens: [],
    createdAt: daysAgo(2),
    updatedAt: daysAgo(2),
    isSample: true,
  },
  {
    id: 'sample-profile-daniel',
    displayName: 'Daniel K.',
    avatarDataUrl: '',
    allergens: ['Milk', 'Egg'],
    isMe: false,
    sharedAllergens: [],
    createdAt: daysAgo(3),
    updatedAt: daysAgo(3),
    isSample: true,
  },
  {
    id: 'sample-profile-priya',
    displayName: 'Priya S.',
    avatarDataUrl: '',
    allergens: ['Wheat', 'Soy'],
    isMe: false,
    sharedAllergens: [],
    createdAt: daysAgo(4),
    updatedAt: daysAgo(4),
    isSample: true,
  },
  {
    id: 'sample-profile-arjun',
    displayName: 'Arjun M.',
    avatarDataUrl: '',
    allergens: ['Shellfish', 'Sesame'],
    isMe: false,
    sharedAllergens: [],
    createdAt: daysAgo(6),
    updatedAt: daysAgo(6),
    isSample: true,
  },
];

export type CommunityProfileData = {
  me: CommunityProfile | null;
  profiles: CommunityProfile[];
  allergens: Array<{ name: string; userCount: number }>;
};

function normalizeCommunityProfile(raw: any): CommunityProfile | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  return {
    id: raw.id,
    displayName:
      typeof raw.displayName === 'string' && raw.displayName
        ? raw.displayName
        : 'Community member',
    avatarDataUrl:
      typeof raw.avatarDataUrl === 'string' ? raw.avatarDataUrl : '',
    allergens: Array.isArray(raw.allergens)
      ? raw.allergens.filter(
          (item: unknown): item is string => typeof item === 'string'
        )
      : [],
    isMe: Boolean(raw.isMe),
    sharedAllergens: Array.isArray(raw.sharedAllergens)
      ? raw.sharedAllergens.filter(
          (item: unknown): item is string => typeof item === 'string'
        )
      : [],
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

export async function fetchCommunityProfiles(input: {
  apiBaseUrl: string;
  token: string;
}): Promise<CommunityProfileData> {
  const payload = await requestJson(
    input.apiBaseUrl,
    '/api/community/profiles',
    input.token
  );
  const profiles = Array.isArray(payload?.profiles)
    ? payload.profiles
        .map(normalizeCommunityProfile)
        .filter((item: CommunityProfile | null): item is CommunityProfile => item !== null)
    : [];
  return {
    me: normalizeCommunityProfile(payload?.me),
    profiles,
    allergens: Array.isArray(payload?.allergens)
      ? payload.allergens
          .filter(
            (item: any) =>
              item && typeof item.name === 'string' && item.name.trim()
          )
          .map((item: any) => ({
            name: item.name.trim(),
            userCount:
              typeof item.userCount === 'number' ? item.userCount : 0,
          }))
      : [],
  };
}

export async function updateCommunityProfile(input: {
  apiBaseUrl: string;
  token: string;
  displayName?: string;
  avatarDataUrl?: string;
  allergens?: string[];
}): Promise<CommunityProfile | null> {
  const payload = await requestJson(
    input.apiBaseUrl,
    '/api/community/profile-update',
    input.token,
    {
      method: 'POST',
      body: {
        displayName: input.displayName,
        avatarDataUrl: input.avatarDataUrl,
        allergens: input.allergens,
      },
    }
  );
  return normalizeCommunityProfile(payload?.profile);
}

export type LeaderboardItem = {
  product: string;
  allergens: string[];
  matchedAllergens: string[];
  reports: number;
  corroborations: number;
  severity: 'mild' | 'moderate' | 'severe';
  riskScore: number;
  suitableForYou: boolean;
  lastReported: string;
};

export type ScanAllergenCount = {
  name: string;
  count: number;
  matched: boolean;
};

export type ProductLeaderboardData = {
  items: LeaderboardItem[];
  scanAllergens: ScanAllergenCount[];
  scanCount: number;
};

export async function fetchProductLeaderboard(input: {
  apiBaseUrl: string;
  token: string;
}): Promise<ProductLeaderboardData> {  const payload = await requestJson(
    input.apiBaseUrl,
    '/api/community/leaderboard',
    input.token
  );
  const list = Array.isArray(payload?.items) ? payload.items : [];
  const items = list.flatMap((raw: any): LeaderboardItem[] => {
    if (!raw || typeof raw.product !== 'string' || !raw.product.trim()) {
      return [];
    }
    const strings = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string')
        : [];
    return [
      {
        product: raw.product.trim(),
        allergens: strings(raw.allergens),
        matchedAllergens: strings(raw.matchedAllergens),
        reports: typeof raw.reports === 'number' ? raw.reports : 0,
        corroborations:
          typeof raw.corroborations === 'number' ? raw.corroborations : 0,
        severity:
          raw.severity === 'severe' || raw.severity === 'mild'
            ? raw.severity
            : 'moderate',
        riskScore: typeof raw.riskScore === 'number' ? raw.riskScore : 0,
        suitableForYou: Boolean(raw.suitableForYou),
        lastReported:
          typeof raw.lastReported === 'string'
            ? raw.lastReported
            : new Date().toISOString(),
      },
    ];
  });

  const scanAllergens: ScanAllergenCount[] = Array.isArray(
    payload?.scanAllergens
  )
    ? payload.scanAllergens
        .filter(
          (item: any) =>
            item && typeof item.name === 'string' && item.name.trim()
        )
        .map((item: any) => ({
          name: item.name.trim(),
          count: typeof item.count === 'number' ? item.count : 0,
          matched: Boolean(item.matched),
        }))
    : [];

  return {
    items,
    scanAllergens,
    scanCount:
      typeof payload?.scanCount === 'number' ? payload.scanCount : 0,
  };
}

function makeSamplePlace(input: {
  id: string;
  name: string;
  area: string;
  address: string;
  cuisine: string;
  allergenFreeOptions: string[];
  notes: string;
  authorName: string;
  corroborations: number;
  sources: SafePlaceSource[];
  days: number;
}): SafePlace {
  const communityVerified = input.corroborations >= 3;
  const dataVerified = input.sources.length > 0;
  return {
    id: input.id,
    name: input.name,
    area: input.area,
    address: input.address,
    cuisine: input.cuisine,
    allergenFreeOptions: input.allergenFreeOptions,
    notes: input.notes,
    sources: input.sources,
    authorName: input.authorName,
    isOwner: false,
    corroborations: input.corroborations,
    corroboratedByMe: false,
    communityVerified,
    dataVerified,
    verification:
      communityVerified && dataVerified
        ? 'both'
        : communityVerified
          ? 'community'
          : dataVerified
            ? 'data'
            : 'none',
    suitableForYou: false,
    missingAllergenCoverage: [],
    coverageCount: 0,
    coverageTotal: 0,
    score:
      input.corroborations * 3 +
      input.sources.length * 2 +
      input.allergenFreeOptions.length +
      (communityVerified && dataVerified ? 3 : 0),
    createdAt: daysAgo(input.days),
    updatedAt: daysAgo(input.days),
    isSample: true,
  };
}

/** Clearly labelled demo places for the Safe Places preview. */
export const SAMPLE_SAFE_PLACES: SafePlace[] = [
  makeSamplePlace({
    id: 'sample-place-green-fork',
    name: 'Green Fork Kitchen',
    area: 'Dharampeth, Nagpur',
    address: 'West High Court Rd, Dharampeth, Nagpur 440010',
    cuisine: 'South Indian · gluten-free menu',
    allergenFreeOptions: ['Milk', 'Peanut', 'Tree nuts'],
    notes:
      'Sample listing. Ask staff about separate fryers and prep surfaces.',
    authorName: 'Demo community',
    corroborations: 5,
    sources: [
      {
        label: 'Open Food Facts (sample source)',
        url: 'https://world.openfoodfacts.org',
      },
    ],
    days: 2,
  }),
  makeSamplePlace({
    id: 'sample-place-saffron-leaf',
    name: 'Saffron Leaf',
    area: 'Sadar, Nagpur',
    address: 'Sadar Residency Rd, Sadar, Nagpur 440001',
    cuisine: 'North Indian · Jain options',
    allergenFreeOptions: ['Wheat', 'Soy', 'Egg'],
    notes: 'Sample listing for preview.',
    authorName: 'Demo community',
    corroborations: 4,
    sources: [],
    days: 4,
  }),
  makeSamplePlace({
    id: 'sample-place-casa-verde',
    name: 'Casa Verde Hotel',
    area: 'Civil Lines, Nagpur',
    address: 'Civil Lines, Nagpur 440001',
    cuisine: 'Hotel · breakfast & restaurant',
    allergenFreeOptions: ['Milk', 'Egg', 'Peanut', 'Shellfish'],
    notes:
      'Sample hotel listing. Confirm allergens with the kitchen before ordering.',
    authorName: 'Demo community',
    corroborations: 2,
    sources: [
      {
        label: 'Open Food Facts (sample source)',
        url: 'https://world.openfoodfacts.org',
      },
    ],
    days: 5,
  }),
  makeSamplePlace({
    id: 'sample-place-mango-tree',
    name: 'Mango Tree Cafe',
    area: 'Sitabuldi, Nagpur',
    address: 'Main Rd, Sitabuldi, Nagpur 440012',
    cuisine: 'Cafe · bakery',
    allergenFreeOptions: ['Peanut', 'Tree nuts', 'Sesame'],
    notes: 'Sample listing for preview.',
    authorName: 'Demo community',
    corroborations: 3,
    sources: [],
    days: 7,
  }),
  makeSamplePlace({
    id: 'sample-place-lakeside',
    name: 'Lakeside Retreat',
    area: 'Futala Lake, Nagpur',
    address: 'Futala Lake Rd, Dharampeth, Nagpur 440010',
    cuisine: 'Hotel · multi-cuisine',
    allergenFreeOptions: ['Milk', 'Wheat', 'Soy'],
    notes:
      'Sample hotel listing. Always speak to the chef about cross-contact.',
    authorName: 'Demo community',
    corroborations: 6,
    sources: [
      {
        label: 'Open Food Facts (sample source)',
        url: 'https://world.openfoodfacts.org',
      },
    ],
    days: 9,
  }),
];
