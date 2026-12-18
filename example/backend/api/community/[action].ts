import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ObjectId, type WithId } from 'mongodb';
import { handlePreflight } from '../../lib/vapi';
import { authenticateRequest } from '../../lib/auth';
import {
  getCommunityProfilesCollection,
  getContributionsCollection,
  getSafePlacesCollection,
  getScanRecordsCollection,
  type ContributionDocument,
  type SafePlaceDocument,
} from '../../lib/db';
import { findAllergenMatches } from '../../lib/research/analyze';
import { getResearchJobsCollection } from '../../lib/research/store';

/**
 * Community food-intelligence routes (one function to stay within the
 * Hobby plan's function limit):
 *   GET  /api/community/list
 *   POST /api/community/create
 *   PUT  /api/community/update
 *   DELETE /api/community/delete?id=...
 *   POST /api/community/corroborate
 */

const MAX_PRODUCT = 160;
const MAX_ALLERGEN = 80;
const MAX_NOTES = 1200;
const MAX_SOURCE = 160;
const MAX_PLACE_NAME = 120;
const MAX_AREA = 120;
const MAX_SOURCE_URL = 320;

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

type PublicContribution = {
  id: string;
  type: ContributionDocument['type'];
  product: string;
  ingredient: string;
  allergen: string;
  reaction: string;
  severity: 'mild' | 'moderate' | 'severe';
  notes: string;
  source: string;
  targetId: string | null;
  authorName: string;
  isOwner: boolean;
  corroborations: number;
  corroboratedByMe: boolean;
  createdAt: string;
  updatedAt: string;
};

function toPublic(
  doc: WithId<ContributionDocument>,
  viewerId?: string
): PublicContribution {
  const corroborations = Array.isArray(doc.corroborations)
    ? doc.corroborations
    : [];
  return {
    id: doc._id.toHexString(),
    type: doc.type === 'correction' ? 'correction' : 'reaction',
    product: doc.product,
    ingredient: doc.ingredient || '',
    allergen: doc.allergen,
    reaction: doc.reaction || '',
    severity:
      doc.severity === 'mild' || doc.severity === 'severe'
        ? doc.severity
        : 'moderate',
    notes: doc.notes || '',
    source: doc.source || '',
    targetId: doc.targetId ? doc.targetId.toHexString() : null,
    authorName: doc.authorName || 'Community member',
    isOwner: viewerId ? doc.userId.toHexString() === viewerId : false,
    corroborations: corroborations.length,
    corroboratedByMe: viewerId
      ? corroborations.some((id) => id.toHexString() === viewerId)
      : false,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

type PublicSafePlace = {
  id: string;
  name: string;
  area: string;
  address: string;
  cuisine: string;
  allergenFreeOptions: string[];
  notes: string;
  sources: SafePlaceDocument['sources'];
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
};

function toPublicPlace(
  doc: WithId<SafePlaceDocument>,
  viewerId: string,
  userAllergies: string[]
): PublicSafePlace {
  const corroborations = Array.isArray(doc.corroborations)
    ? doc.corroborations
    : [];
  const sources = (doc.sources || []).filter(
    (source) =>
      source &&
      typeof source.url === 'string' &&
      /^https?:\/\//i.test(source.url)
  );
  const communityVerified = corroborations.length >= 3;
  const dataVerified = sources.length > 0;
  const verification =
    communityVerified && dataVerified
      ? 'both'
      : communityVerified
        ? 'community'
        : dataVerified
          ? 'data'
          : 'none';

  const options = doc.allergenFreeOptions || [];
  const coveredAllergens = new Set(
    findAllergenMatches(
      options.map((option) => ({ text: option, source: 'place' })),
      userAllergies
    ).map((match) => match.allergen.toLowerCase())
  );
  const missingAllergenCoverage = userAllergies.filter(
    (allergy) => !coveredAllergens.has(allergy.toLowerCase())
  );
  const suitableForYou =
    userAllergies.length > 0 && missingAllergenCoverage.length === 0;
  const coverageTotal = userAllergies.length;
  const coverageCount = coverageTotal - missingAllergenCoverage.length;
  const score =
    corroborations.length * 3 +
    sources.length * 2 +
    options.length +
    (verification === 'both' ? 3 : 0);

  return {
    id: doc._id.toHexString(),
    name: doc.name,
    area: doc.area,
    address: doc.address || '',
    cuisine: doc.cuisine || '',
    allergenFreeOptions: doc.allergenFreeOptions || [],
    notes: doc.notes || '',
    sources,
    authorName: doc.authorName || 'Community member',
    isOwner: doc.createdBy.toHexString() === viewerId,
    corroborations: corroborations.length,
    corroboratedByMe: corroborations.some(
      (entry) => entry.toHexString() === viewerId
    ),
    communityVerified,
    dataVerified,
    verification,
    suitableForYou,
    missingAllergenCoverage,
    coverageCount,
    coverageTotal,
    score,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

type PublicCommunityProfile = {
  id: string;
  displayName: string;
  avatarDataUrl: string;
  allergens: string[];
  isMe: boolean;
  sharedAllergens: string[];
  createdAt: string;
  updatedAt: string;
};

function toPublicProfile(
  doc: WithId<{
    userId: ObjectId;
    displayName: string;
    avatarDataUrl?: string;
    allergens: string[];
    createdAt: Date;
    updatedAt: Date;
  }>,
  viewerId: string,
  myAllergens: string[]
): PublicCommunityProfile {
  const isMe = doc.userId.toHexString() === viewerId;
  const mine = myAllergens.map((allergen) => allergen.toLowerCase());
  const sharedAllergens = isMe
    ? []
    : doc.allergens.filter((allergen) =>
        mine.includes(allergen.toLowerCase())
      );
  return {
    id: doc.userId.toHexString(),
    displayName: doc.displayName,
    avatarDataUrl: doc.avatarDataUrl || '',
    allergens: doc.allergens,
    isMe,
    sharedAllergens,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function isConfigError(error: unknown): boolean {
  return error instanceof Error && /not configured/i.test(error.message);
}async function handleList(req: VercelRequest, res: VercelResponse, viewerId: string) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const contributions = await getContributionsCollection();
  const docs = await contributions
    .find({})
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();
  return res.status(200).json({
    contributions: docs.map((doc) => toPublic(doc, viewerId)),
  });
}

async function handleCreate(
  req: VercelRequest,
  res: VercelResponse,
  user: WithId<{ firstName: string; lastName: string }>,
  userId: string
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const type = body.type === 'correction' ? 'correction' : 'reaction';
  const product = text(body.product, MAX_PRODUCT);
  const allergen = text(body.allergen, MAX_ALLERGEN);
  const ingredient = text(body.ingredient, MAX_ALLERGEN);
  const reaction = text(body.reaction, MAX_ALLERGEN);
  const notes = text(body.notes, MAX_NOTES);
  const source = text(body.source, MAX_SOURCE);
  const severityRaw = text(body.severity, 20);
  const severity: ContributionDocument['severity'] =
    severityRaw === 'mild' || severityRaw === 'severe' ? severityRaw : 'moderate';

  if (!product) {
    return res.status(400).json({ error: 'A product name is required.' });
  }
  if (type === 'reaction' && !allergen) {
    return res.status(400).json({ error: 'An allergen is required.' });
  }
  if (type === 'correction' && !notes) {
    return res
      .status(400)
      .json({ error: 'Describe what should be corrected.' });
  }

  const contributions = await getContributionsCollection();

  let targetId: ObjectId | undefined;
  let effectiveAllergen = allergen;
  if (type === 'correction' && typeof body.targetId === 'string') {
    if (!ObjectId.isValid(body.targetId)) {
      return res.status(400).json({ error: 'Invalid report to correct.' });
    }
    targetId = new ObjectId(body.targetId);
    const target = await contributions.findOne({ _id: targetId });
    if (!target) {
      return res.status(404).json({ error: 'The report no longer exists.' });
    }
    if (!effectiveAllergen) effectiveAllergen = target.allergen;
  }

  const now = new Date();
  const result = await contributions.insertOne({
    userId: new ObjectId(userId),
    authorName: `${user.firstName} ${user.lastName}`.trim() || 'Community member',
    type,
    product,
    ...(ingredient ? { ingredient } : {}),
    allergen: effectiveAllergen,
    ...(reaction ? { reaction } : {}),
    severity,
    ...(notes ? { notes } : {}),
    ...(source ? { source } : {}),
    ...(targetId ? { targetId } : {}),
    corroborations: [],
    createdAt: now,
    updatedAt: now,
  });

  const created = await contributions.findOne({ _id: result.insertedId });
  if (!created) {
    return res.status(500).json({ error: 'Could not save your contribution.' });
  }
  return res.status(201).json({ contribution: toPublic(created, userId) });
}

async function handleUpdate(
  req: VercelRequest,
  res: VercelResponse,
  userId: string
) {
  if (req.method !== 'PUT' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const id = text(body.id, 40);
  if (!ObjectId.isValid(id)) {
    return res.status(400).json({ error: 'Invalid contribution id.' });
  }

  const contributions = await getContributionsCollection();
  const existing = await contributions.findOne({ _id: new ObjectId(id) });
  if (!existing) {
    return res.status(404).json({ error: 'The contribution no longer exists.' });
  }
  if (existing.userId.toHexString() !== userId) {
    return res
      .status(403)
      .json({ error: 'You can only edit your own contributions.' });
  }

  const updates: Partial<ContributionDocument> = { updatedAt: new Date() };
  if (body.product !== undefined) {
    const product = text(body.product, MAX_PRODUCT);
    if (!product) {
      return res.status(400).json({ error: 'A product name is required.' });
    }
    updates.product = product;
  }
  if (body.ingredient !== undefined) {
    updates.ingredient = text(body.ingredient, MAX_ALLERGEN);
  }
  if (body.allergen !== undefined) {
    updates.allergen = text(body.allergen, MAX_ALLERGEN);
  }
  if (body.reaction !== undefined) {
    updates.reaction = text(body.reaction, MAX_ALLERGEN);
  }
  if (body.notes !== undefined) {
    updates.notes = text(body.notes, MAX_NOTES);
  }
  if (body.source !== undefined) {
    updates.source = text(body.source, MAX_SOURCE);
  }
  if (body.severity !== undefined) {
    const severity = text(body.severity, 20);
    updates.severity =
      severity === 'mild' || severity === 'severe' ? severity : 'moderate';
  }

  await contributions.updateOne({ _id: existing._id }, { $set: updates });
  const updated = await contributions.findOne({ _id: existing._id });
  if (!updated) {
    return res.status(500).json({ error: 'Could not update the contribution.' });
  }
  return res.status(200).json({ contribution: toPublic(updated, userId) });
}

async function handleDelete(
  req: VercelRequest,
  res: VercelResponse,
  userId: string
) {
  if (req.method !== 'DELETE' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const id =
    typeof req.query.id === 'string'
      ? req.query.id
      : text((req.body || {}).id, 40);
  if (!ObjectId.isValid(id)) {
    return res.status(400).json({ error: 'Invalid contribution id.' });
  }

  const contributions = await getContributionsCollection();
  const existing = await contributions.findOne({ _id: new ObjectId(id) });
  if (!existing) {
    return res.status(404).json({ error: 'The contribution no longer exists.' });
  }
  if (existing.userId.toHexString() !== userId) {
    return res
      .status(403)
      .json({ error: 'You can only delete your own contributions.' });
  }

  await contributions.deleteOne({ _id: existing._id });
  // Corrections pointing at this report are removed with it.
  await contributions.deleteMany({ targetId: existing._id });

  return res.status(200).json({ ok: true });
}

async function handleCorroborate(
  req: VercelRequest,
  res: VercelResponse,
  userId: string
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const id = text((req.body || {}).id, 40);
  if (!ObjectId.isValid(id)) {
    return res.status(400).json({ error: 'Invalid contribution id.' });
  }

  const contributions = await getContributionsCollection();
  const existing = await contributions.findOne({ _id: new ObjectId(id) });
  if (!existing) {
    return res.status(404).json({ error: 'The contribution no longer exists.' });
  }

  const viewer = new ObjectId(userId);
  const already =
    Array.isArray(existing.corroborations) &&
    existing.corroborations.some((entry) => entry.toHexString() === userId);

  await contributions.updateOne(
    { _id: existing._id },
    already
      ? { $pull: { corroborations: viewer }, $set: { updatedAt: new Date() } }
      : { $addToSet: { corroborations: viewer }, $set: { updatedAt: new Date() } }
  );

  const updated = await contributions.findOne({ _id: existing._id });
  return res.status(200).json({
    corroborationCount: updated?.corroborations.length ?? 0,
    corroboratedByMe: !already,
    contribution: updated ? toPublic(updated, userId) : null,
  });
}

async function handlePlaces(
  req: VercelRequest,
  res: VercelResponse,
  viewerId: string,
  userAllergies: string[]
) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = (req.body || {}) as Record<string, unknown>;
  const effectiveAllergies = Array.isArray(body.allergies)
    ? Array.from(
        new Set(
          body.allergies
            .map((value) =>
              typeof value === 'string' ? value.trim().slice(0, 80) : ''
            )
            .filter(Boolean)
        )
      ).slice(0, 20)
    : userAllergies;

  const places = await getSafePlacesCollection();
  const docs = await places.find({}).sort({ createdAt: -1 }).limit(100).toArray();
  const ratio = (place: PublicSafePlace) =>
    place.coverageTotal > 0 ? place.coverageCount / place.coverageTotal : 0;
  const list = docs
    .map((doc) => toPublicPlace(doc, viewerId, effectiveAllergies))
    .sort(
      (a, b) =>
        ratio(b) - ratio(a) ||
        b.score - a.score ||
        b.corroborations - a.corroborations
    );
  return res.status(200).json({ places: list, userAllergies: effectiveAllergies });
}

async function handlePlaceCreate(
  req: VercelRequest,
  res: VercelResponse,
  user: WithId<{ firstName: string; lastName: string }>,
  userId: string,
  userAllergies: string[]
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const name = text(body.name, MAX_PLACE_NAME);
  const area = text(body.area, MAX_AREA);
  const address = text(body.address, 200);
  const cuisine = text(body.cuisine, MAX_ALLERGEN);
  const notes = text(body.notes, MAX_NOTES);
  if (!name || !area) {
    return res.status(400).json({ error: 'A place name and area are required.' });
  }

  const rawOptions = Array.isArray(body.allergenFreeOptions)
    ? body.allergenFreeOptions
    : [];
  const allergenFreeOptions = Array.from(
    new Set(
      rawOptions
        .map((option) => text(option, 60))
        .filter(Boolean)
    )
  ).slice(0, 20);
  if (allergenFreeOptions.length === 0) {
    return res.status(400).json({
      error: 'List at least one allergen the place can serve without.',
    });
  }

  const rawSources = Array.isArray(body.sources) ? body.sources : [];
  const sources = rawSources
    .flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const source = entry as Record<string, unknown>;
      const url = text(source.url, MAX_SOURCE_URL);
      if (!/^https?:\/\//i.test(url)) return [];
      return [{ label: text(source.label, 80) || 'Source', url }];
    })
    .slice(0, 5);

  const places = await getSafePlacesCollection();
  const existing = await places.findOne({ name, area });
  if (existing) {
    return res.status(409).json({
      error: 'This place is already on the board - confirm it instead.',
    });
  }

  const now = new Date();
  const result = await places.insertOne({
    name,
    area,
    ...(address ? { address } : {}),
    ...(cuisine ? { cuisine } : {}),
    allergenFreeOptions,
    ...(notes ? { notes } : {}),
    sources,
    createdBy: new ObjectId(userId),
    authorName:
      `${user.firstName || ''} ${user.lastName || ''}`.trim() ||
      'Community member',
    corroborations: [],
    createdAt: now,
    updatedAt: now,
  });

  const created = await places.findOne({ _id: result.insertedId });
  if (!created) {
    return res.status(500).json({ error: 'Could not save this place.' });
  }
  return res
    .status(201)
    .json({ place: toPublicPlace(created, userId, userAllergies) });
}

async function handlePlaceCorroborate(
  req: VercelRequest,
  res: VercelResponse,
  userId: string,
  userAllergies: string[]
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const id = text((req.body || {}).id, 40);
  if (!ObjectId.isValid(id)) {
    return res.status(400).json({ error: 'Invalid place id.' });
  }

  const places = await getSafePlacesCollection();
  const existing = await places.findOne({ _id: new ObjectId(id) });
  if (!existing) {
    return res.status(404).json({ error: 'The place no longer exists.' });
  }

  const viewer = new ObjectId(userId);
  const already =
    Array.isArray(existing.corroborations) &&
    existing.corroborations.some((entry) => entry.toHexString() === userId);

  await places.updateOne(
    { _id: existing._id },
    already
      ? { $pull: { corroborations: viewer }, $set: { updatedAt: new Date() } }
      : { $addToSet: { corroborations: viewer }, $set: { updatedAt: new Date() } }
  );

  const updated = await places.findOne({ _id: existing._id });
  return res.status(200).json({
    corroborationCount: updated?.corroborations.length ?? 0,
    corroboratedByMe: !already,
    place: updated
      ? toPublicPlace(updated, userId, userAllergies)
      : null,
  });
}

async function ensureMyProfile(
  user: {
    firstName?: string;
    lastName?: string;
    allergies?: Array<{ name: string } | string>;
  },
  userId: string
) {
  const profiles = await getCommunityProfilesCollection();
  const userObjectId = new ObjectId(userId);
  let mine = await profiles.findOne({ userId: userObjectId });

  if (!mine) {
    const now = new Date();
    const displayName =
      `${user.firstName || ''} ${user.lastName || ''}`.trim() ||
      'Community member';
    // Allergens start empty: the user explicitly reports them from their
    // profile node, so private profile data is never published implicitly.
    const allergens: string[] = [];
    try {
      await profiles.insertOne({
        userId: userObjectId,
        displayName,
        allergens,
        createdAt: now,
        updatedAt: now,
      });
    } catch {
      // A parallel request may have created it first; re-read below.
    }
    mine = await profiles.findOne({ userId: userObjectId });
  }

  if (!mine) {
    throw new Error('Could not load your community profile.');
  }
  return { profiles, mine };
}

async function handleProfiles(
  req: VercelRequest,
  res: VercelResponse,
  user: Parameters<typeof ensureMyProfile>[0],
  userId: string
) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { profiles, mine } = await ensureMyProfile(user, userId);
  const docs = await profiles
    .find({})
    .sort({ updatedAt: -1 })
    .limit(100)
    .toArray();

  const allergenMap = new Map<string, { name: string; userCount: number }>();
  for (const doc of docs) {
    for (const allergen of doc.allergens) {
      const key = allergen.toLowerCase().trim();
      if (!key) continue;
      const existing = allergenMap.get(key);
      if (existing) existing.userCount += 1;
      else allergenMap.set(key, { name: allergen.trim(), userCount: 1 });
    }
  }

  return res.status(200).json({
    me: toPublicProfile(mine, userId, mine.allergens),
    profiles: docs.map((doc, index) => {
      const profile = toPublicProfile(doc, userId, mine.allergens);
      // The people graph only shows a handful of other users; keep the
      // payload small by sending avatars for the first few only.
      if (index >= 12 && !profile.isMe) profile.avatarDataUrl = '';
      return profile;
    }),
    allergens: Array.from(allergenMap.values()).sort(
      (a, b) => b.userCount - a.userCount
    ),
  });
}

async function handleProfileUpdate(
  req: VercelRequest,
  res: VercelResponse,
  user: Parameters<typeof ensureMyProfile>[0],
  userId: string
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { profiles, mine } = await ensureMyProfile(user, userId);
  const body = (req.body || {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  const unset: Record<string, ''> = {};

  if (body.displayName !== undefined) {
    const displayName = text(body.displayName, 80);
    if (!displayName) {
      return res.status(400).json({ error: 'Display name cannot be empty.' });
    }
    updates.displayName = displayName;
  }

  if (body.allergens !== undefined) {
    if (!Array.isArray(body.allergens)) {
      return res
        .status(400)
        .json({ error: 'Allergens must be a list of names.' });
    }
    updates.allergens = Array.from(
      new Set(body.allergens.map((entry) => text(entry, 60)).filter(Boolean))
    ).slice(0, 30);
  }

  if (body.avatarDataUrl !== undefined) {
    const avatar =
      typeof body.avatarDataUrl === 'string'
        ? body.avatarDataUrl.trim()
        : '';
    if (!avatar) {
      unset.avatarDataUrl = '';
    } else {
      if (!/^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=]+$/i.test(avatar)) {
        return res
          .status(400)
          .json({ error: 'Unsupported avatar image format.' });
      }
      if (avatar.length > 120_000) {
        return res
          .status(400)
          .json({ error: 'Avatar is too large. Choose a smaller image.' });
      }
      updates.avatarDataUrl = avatar;
    }
  }

  await profiles.updateOne(
    { _id: mine._id },
    {
      $set: updates,
      ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
    }
  );

  const updated = await profiles.findOne({ _id: mine._id });
  if (!updated) {
    return res
      .status(500)
      .json({ error: 'Could not update your community profile.' });
  }
  return res.status(200).json({
    profile: toPublicProfile(updated, userId, updated.allergens),
  });
}

async function aggregateScanAllergens(userAllergies: string[]): Promise<{
  allergens: Array<{ name: string; count: number; matched: boolean }>;
  scanCount: number;
}> {
  let rows: any[] = [];
  let scanCount = 0;

  const scans = await getScanRecordsCollection();
  scanCount = await scans.countDocuments({});

  if (scanCount > 0) {
    rows = await scans
      .aggregate([
        {
          $project: {
            allergens: {
              $setUnion: [
                { $ifNull: ['$allergens', []] },
                { $ifNull: ['$productAllergens', []] },
              ],
            },
          },
        },
        { $unwind: '$allergens' },
        {
          $group: {
            _id: { $toLower: '$allergens' },
            name: { $first: '$allergens' },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ])
      .toArray();
  }

  if (rows.length === 0) {
    // Older deployments only stored scans inside research jobs.
    const jobs = await getResearchJobsCollection();
    const jobCount = await jobs.countDocuments({
      $or: [
        { 'scan.allergens.0': { $exists: true } },
        { 'scan.productAllergens.0': { $exists: true } },
      ],
    });
    if (jobCount > 0) {
      scanCount = jobCount;
      rows = await jobs
        .aggregate([
          {
            $project: {
              allergens: {
                $setUnion: [
                  { $ifNull: ['$scan.allergens', []] },
                  { $ifNull: ['$scan.productAllergens', []] },
                ],
              },
            },
          },
          { $unwind: '$allergens' },
          {
            $group: {
              _id: { $toLower: '$allergens' },
              name: { $first: '$allergens' },
              count: { $sum: 1 },
            },
          },
          { $sort: { count: -1 } },
          { $limit: 10 },
        ])
        .toArray();
    }
  }

  const allergens = rows
    .map((row) => {
      const name = String(row.name || row._id || '').trim();
      const matched =
        name.length > 0 &&
        findAllergenMatches([{ text: name, source: 'stored scans' }], userAllergies)
          .length > 0;
      return {
        name,
        count: typeof row.count === 'number' ? row.count : 0,
        matched,
      };
    })
    .filter((item) => item.name);

  return { allergens, scanCount };
}

async function handleLeaderboard(
  req: VercelRequest,
  res: VercelResponse,
  userAllergies: string[]
) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const contributions = await getContributionsCollection();
  const rows = (await contributions
    .aggregate([
      { $match: { type: 'reaction' } },
      {
        $project: {
          product: 1,
          allergen: 1,
          severity: 1,
          corroborations: { $size: { $ifNull: ['$corroborations', []] } },
          updatedAt: 1,
        },
      },
      {
        $group: {
          _id: { $toLower: '$product' },
          product: { $first: '$product' },
          allergens: { $addToSet: '$allergen' },
          severities: { $addToSet: '$severity' },
          reports: { $sum: 1 },
          corroborations: { $sum: '$corroborations' },
          lastReported: { $max: '$updatedAt' },
        },
      },
      { $sort: { corroborations: -1, reports: -1 } },
      { $limit: 100 },
    ])
    .toArray()) as any[];

  const severityRank: Record<string, number> = {
    mild: 1,
    moderate: 2,
    severe: 3,
  };

  const items = rows.map((row) => {
    const allergens: string[] = Array.isArray(row.allergens)
      ? Array.from(
          new Set(
            row.allergens
              .map((value: unknown) =>
                typeof value === 'string' ? value.trim() : ''
              )
              .filter(Boolean)
          )
        )
      : [];
    const matches = findAllergenMatches(
      allergens.map((allergen) => ({
        text: allergen,
        source: 'community reports',
      })),
      userAllergies
    );
    const matchedAllergens = Array.from(
      new Set(matches.map((match) => match.allergen))
    );

    let severity: 'mild' | 'moderate' | 'severe' = 'mild';
    for (const value of Array.isArray(row.severities) ? row.severities : []) {
      if (
        typeof value === 'string' &&
        severityRank[value] &&
        severityRank[value]! > severityRank[severity]!
      ) {
        severity = value as 'mild' | 'moderate' | 'severe';
      }
    }

    const reports = typeof row.reports === 'number' ? row.reports : 0;
    const corroborations =
      typeof row.corroborations === 'number' ? row.corroborations : 0;
    const riskScore =
      reports * 2 +
      corroborations * 3 +
      severityRank[severity]! * 2 +
      matchedAllergens.length * 5;

    return {
      product: String(row.product || 'Unknown product'),
      allergens,
      matchedAllergens,
      reports,
      corroborations,
      severity,
      riskScore,
      suitableForYou:
        userAllergies.length > 0 && matchedAllergens.length === 0,
      lastReported:
        row.lastReported instanceof Date
          ? row.lastReported.toISOString()
          : new Date().toISOString(),
    };
  });

  items.sort(
    (a, b) =>
      b.matchedAllergens.length - a.matchedAllergens.length ||
      b.riskScore - a.riskScore
  );

  const scanData = await aggregateScanAllergens(userAllergies);

  return res.status(200).json({
    items: items.slice(0, 50),
    userAllergies,
    scanAllergens: scanData.allergens,
    scanCount: scanData.scanCount,
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {  if (handlePreflight(req, res)) return;

  try {
    const auth = await authenticateRequest(req);
    if ('error' in auth) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const userId = auth.user._id.toHexString();
    const action = String(req.query.action || '').toLowerCase();
    const userAllergies = (auth.user.allergies || [])
      .map((entry) => (typeof entry === 'string' ? entry : entry.name))
      .filter(
        (name): name is string =>
          typeof name === 'string' && name.trim().length > 0
      )
      .map((name) => name.trim());

    switch (action) {
      case 'list':
        return await handleList(req, res, userId);
      case 'create':
        return await handleCreate(req, res, auth.user, userId);
      case 'update':
        return await handleUpdate(req, res, userId);
      case 'delete':
        return await handleDelete(req, res, userId);
      case 'corroborate':
        return await handleCorroborate(req, res, userId);
      case 'places':
        return await handlePlaces(req, res, userId, userAllergies);
      case 'place-create':
        return await handlePlaceCreate(
          req,
          res,
          auth.user,
          userId,
          userAllergies
        );
      case 'place-corroborate':
        return await handlePlaceCorroborate(req, res, userId, userAllergies);
      case 'profiles':
        return await handleProfiles(req, res, auth.user, userId);
      case 'profile-update':
        return await handleProfileUpdate(req, res, auth.user, userId);
      case 'leaderboard':
        return await handleLeaderboard(req, res, userAllergies);
      default:
        return res.status(404).json({ error: 'Not found' });
    }
  } catch (error) {
    if (isConfigError(error)) {
      return res.status(503).json({
        error:
          'Community data is not configured on the server yet (database settings missing).',
      });
    }
    console.error('Community API error:', error);
    return res.status(500).json({ error: 'Something went wrong. Try again.' });
  }
}
