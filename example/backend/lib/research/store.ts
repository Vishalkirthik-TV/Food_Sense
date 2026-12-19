import { createHash, randomUUID } from 'node:crypto';
import type { Collection } from 'mongodb';

import { getDb } from '../db';
import type {
  EvidenceItem,
  EvidenceSource,
  ResearchJob,
  ScanPayload,
} from './types';

type EvidenceCacheDocument = {
  key: string;
  source: EvidenceSource;
  items: EvidenceItem[];
  expiresAt: Date;
  updatedAt: Date;
};

let jobsIndexPromise: Promise<unknown> | null = null;
let cacheIndexPromise: Promise<unknown> | null = null;

async function getJobsCollection(): Promise<Collection<ResearchJob>> {
  const db = await getDb();
  const jobs = db.collection<ResearchJob>('researchJobs');
  if (!jobsIndexPromise) {
    jobsIndexPromise = Promise.all([
      jobs.createIndex({ publicId: 1 }, { unique: true }),
      jobs.createIndex({ updatedAt: -1 }),
    ]).catch((error) => {
      jobsIndexPromise = null;
      console.error('Failed to ensure research job indexes:', error);
      return null;
    });
  }
  await jobsIndexPromise;
  return jobs;
}

async function getCacheCollection(): Promise<
  Collection<EvidenceCacheDocument>
> {
  const db = await getDb();
  const cache = db.collection<EvidenceCacheDocument>('researchEvidenceCache');
  if (!cacheIndexPromise) {
    cacheIndexPromise = Promise.all([
      cache.createIndex({ key: 1, source: 1 }, { unique: true }),
      cache.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ]).catch((error) => {
      cacheIndexPromise = null;
      console.error('Failed to ensure research cache indexes:', error);
      return null;
    });
  }
  await cacheIndexPromise;
  return cache;
}

export async function getResearchJobsCollection(): Promise<
  Collection<ResearchJob>
> {
  return getJobsCollection();
}

export function buildProductKey(scan: ScanPayload): string {
  if (scan.barcode?.trim()) return `barcode:${scan.barcode.trim()}`;
  const basis = [
    scan.product || '',
    scan.brand || '',
    ...(scan.ingredients || []),
    scan.preview || '',
  ]
    .join('|')
    .toLowerCase();
  return `text:${createHash('sha1').update(basis).digest('hex')}`;
}

function cacheTtlMs(): number {
  const days = Number(process.env.RESEARCH_CACHE_TTL_DAYS || 14);
  const safeDays = Number.isFinite(days) && days > 0 ? days : 14;
  return safeDays * 24 * 60 * 60 * 1000;
}

export async function getCachedEvidence(
  productKey: string,
  source: EvidenceSource
): Promise<EvidenceItem[] | null> {
  const cache = await getCacheCollection();
  const hit = await cache.findOne({
    key: productKey,
    source,
    expiresAt: { $gt: new Date() },
  });
  if (!hit) return null;
  return hit.items.map((item) => ({ ...item, cached: true }));
}

export async function cacheEvidence(
  productKey: string,
  source: EvidenceSource,
  items: EvidenceItem[]
): Promise<void> {
  if (items.length === 0) return;
  const cache = await getCacheCollection();
  const now = new Date();
  await cache.updateOne(
    { key: productKey, source },
    {
      $set: {
        items,
        updatedAt: now,
        expiresAt: new Date(now.getTime() + cacheTtlMs()),
      },
    },
    { upsert: true }
  );
}

export async function createResearchJob(
  scan: ScanPayload,
  profile: ResearchJob['profile'],
  stages: ResearchJob['stages']
): Promise<ResearchJob> {
  const jobs = await getJobsCollection();
  const now = new Date();
  const job: ResearchJob = {
    publicId: randomUUID(),
    status: 'running',
    stages,
    scan,
    profile,
    evidence: [],
    createdAt: now,
    updatedAt: now,
  };
  await jobs.insertOne(job);
  return job;
}

export async function loadResearchJob(
  publicId: string
): Promise<ResearchJob | null> {
  const jobs = await getJobsCollection();
  return jobs.findOne({ publicId });
}

export async function saveResearchJob(job: ResearchJob): Promise<void> {
  const jobs = await getJobsCollection();
  job.updatedAt = new Date();
  const $set: Record<string, unknown> = {
    status: job.status,
    stages: job.stages,
    evidence: job.evidence,
    updatedAt: job.updatedAt,
  };
  if (job.validation) $set.validation = job.validation;
  if (job.report) $set.report = job.report;
  if (job.error) $set.error = job.error;
  if (job.meta) $set.meta = job.meta;

  await jobs.updateOne(
    { publicId: job.publicId },
    { $set, $unset: { lockUntil: '' } }
  );
}

/**
 * Atomically claim the job so only one poll request can advance it at a time.
 * The lock expires on its own if a function dies mid-stage.
 */
export async function tryLockResearchJob(
  publicId: string
): Promise<ResearchJob | null> {
  const jobs = await getJobsCollection();
  const now = new Date();
  const result = await jobs.updateOne(
    {
      publicId,
      status: 'running',
      $or: [{ lockUntil: { $exists: false } }, { lockUntil: { $lt: now } }],
    },
    { $set: { lockUntil: new Date(now.getTime() + 90_000) } }
  );
  if (result.modifiedCount === 0) return null;
  return loadResearchJob(publicId);
}
