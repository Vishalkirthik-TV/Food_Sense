import type { VercelRequest, VercelResponse } from '@vercel/node';

import { authenticateRequest } from './auth';
import { getStoredReportsCollection } from './db';

const asShortString = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/** POST /api/detailed-report?action=save-report */
export async function handleSaveReport(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const auth = await authenticateRequest(req).catch(() => null);
  if (!auth || 'error' in auth) {
    res.status(auth && 'error' in auth ? auth.status : 500).json({
      error:
        auth && 'error' in auth
          ? auth.error
          : 'Could not authenticate your account right now.',
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const scanId = asShortString(body.scanId, 120);
  const report = body.report;

  if (!scanId) {
    res.status(400).json({ error: 'scanId is required.' });
    return;
  }
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    res.status(400).json({ error: 'A report object is required.' });
    return;
  }

  const now = new Date();
  const reports = await getStoredReportsCollection();
  const updates: Record<string, unknown> = {
    report: report as Record<string, unknown>,
    updatedAt: now,
  };
  const product = asShortString(body.product, 200);
  const barcode = asShortString(body.barcode, 80);
  if (product) updates.product = product;
  if (barcode) updates.barcode = barcode;

  await reports.updateOne(
    { userId: auth.user._id, scanId },
    {
      $set: updates,
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );

  res.status(200).json({
    ok: true,
    scanId,
    updatedAt: now.toISOString(),
  });
}

/** GET /api/detailed-report?action=reports[&scanId=...] */
export async function handleGetReports(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const auth = await authenticateRequest(req).catch(() => null);
  if (!auth || 'error' in auth) {
    res.status(auth && 'error' in auth ? auth.status : 500).json({
      error:
        auth && 'error' in auth
          ? auth.error
          : 'Could not authenticate your account right now.',
    });
    return;
  }

  const rawScanId = req.query.scanId;
  const scanId = asShortString(
    Array.isArray(rawScanId) ? rawScanId[0] : rawScanId,
    120
  );
  const reports = await getStoredReportsCollection();

  if (scanId) {
    const stored = await reports.findOne({
      userId: auth.user._id,
      scanId,
    });
    if (!stored) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.status(200).json({
      ok: true,
      scanId: stored.scanId,
      product: stored.product,
      barcode: stored.barcode,
      report: stored.report,
      updatedAt: stored.updatedAt.toISOString(),
    });
    return;
  }

  const list = await reports
    .find({ userId: auth.user._id })
    .sort({ updatedAt: -1 })
    .limit(100)
    .toArray();

  res.status(200).json({
    ok: true,
    reports: list.map((stored) => ({
      scanId: stored.scanId,
      product: stored.product,
      barcode: stored.barcode,
      report: stored.report,
      updatedAt: stored.updatedAt.toISOString(),
    })),
  });
}
