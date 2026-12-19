import type { VercelRequest, VercelResponse } from '@vercel/node';

import { authenticateRequest } from './auth';
import {
  getScanRecordsCollection,
  type ScanRecordDocument,
} from './db';

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

const list = (value: unknown, max: number, maxLength: number): string[] => {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
        .map((item) => item.slice(0, maxLength))
    )
  ).slice(0, max);
};

type ParsedScan = Omit<ScanRecordDocument, 'userId' | 'createdAt' | 'updatedAt'>;

function parseScan(raw: Record<string, unknown>): ParsedScan | null {
  const scanId = text(raw.scanId, 120);
  if (!scanId) return null;

  const type =
    raw.type === 'barcode' ? 'barcode' : raw.type === 'food' ? 'food' : 'ingredients';
  const riskLevel =
    raw.riskLevel === 'high' ||
    raw.riskLevel === 'medium' ||
    raw.riskLevel === 'low'
      ? raw.riskLevel
      : 'unknown';
  const timestamp =
    typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp)
      ? raw.timestamp
      : Date.now();

  return {
    scanId,
    type,
    riskLevel,
    product: text(raw.product, 200),
    brand: text(raw.brand, 120),
    barcode: text(raw.barcode, 80),
    allergens: list(raw.allergens, 30, 80),
    productAllergens: list(raw.productAllergens, 40, 80),
    ingredients: list(raw.ingredients, 80, 160),
    preview: text(raw.preview, 2000),
    timestamp,
  };
}

function updateFor(scan: ParsedScan, now: Date) {
  const { scanId: _scanId, ...fields } = scan;
  return {
    $set: { ...fields, updatedAt: now },
    $setOnInsert: { createdAt: now },
  };
}

async function requireUser(req: VercelRequest, res: VercelResponse) {
  const auth = await authenticateRequest(req).catch(() => null);
  if (!auth || 'error' in auth) {
    res.status(auth && 'error' in auth ? auth.status : 500).json({
      error:
        auth && 'error' in auth
          ? auth.error
          : 'Could not authenticate your account right now.',
    });
    return null;
  }
  return auth.user;
}

/** POST /api/detailed-report?action=save-scan */
export async function handleSaveScan(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const user = await requireUser(req, res);
  if (!user) return;

  const scan = parseScan((req.body || {}) as Record<string, unknown>);
  if (!scan) {
    res.status(400).json({ error: 'scanId is required.' });
    return;
  }

  const now = new Date();
  const scans = await getScanRecordsCollection();
  await scans.updateOne(
    { userId: user._id, scanId: scan.scanId },
    updateFor(scan, now),
    { upsert: true }
  );

  res.status(200).json({ ok: true, scanId: scan.scanId });
}

/** POST /api/detailed-report?action=save-scans */
export async function handleSaveScans(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const user = await requireUser(req, res);
  if (!user) return;

  const body = (req.body || {}) as Record<string, unknown>;
  const rawScans = Array.isArray(body.scans) ? body.scans : [];
  const now = new Date();
  const parsed = rawScans
    .slice(0, 200)
    .map((entry) =>
      entry && typeof entry === 'object'
        ? parseScan(entry as Record<string, unknown>)
        : null
    )
    .filter((entry): entry is ParsedScan => entry !== null);

  if (parsed.length === 0) {
    res.status(400).json({ error: 'No valid scans were provided.' });
    return;
  }

  const scans = await getScanRecordsCollection();
  const operations = parsed.map((scan) => ({
    updateOne: {
      filter: { userId: user._id, scanId: scan.scanId },
      update: updateFor(scan, now),
      upsert: true,
    },
  }));

  await scans.bulkWrite(operations as any, { ordered: false });
  res.status(200).json({ ok: true, saved: parsed.length });
}
