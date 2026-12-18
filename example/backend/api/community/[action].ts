import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ObjectId, type WithId } from 'mongodb';
import { handlePreflight } from '../../lib/vapi';
import { authenticateRequest } from '../../lib/auth';
import {
  getContributionsCollection,
  type ContributionDocument,
} from '../../lib/db';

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

function isConfigError(error: unknown): boolean {
  return error instanceof Error && /not configured/i.test(error.message);
}

async function handleList(req: VercelRequest, res: VercelResponse, viewerId: string) {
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;

  try {
    const auth = await authenticateRequest(req);
    if ('error' in auth) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const userId = auth.user._id.toHexString();
    const action = String(req.query.action || '').toLowerCase();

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
