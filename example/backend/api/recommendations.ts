import type { VercelRequest, VercelResponse } from '@vercel/node';

import { authenticateRequest } from '../lib/auth';
import { handlePreflight } from '../lib/vapi';
import {
  generateAlternatives,
  loadStoredAlternatives,
  saveStoredAlternatives,
} from '../lib/alternatives';

type RecommendationsRequest = {
  scanId?: string;
  product?: string;
  brand?: string;
  barcode?: string;
  matches?: string[];
  userAllergies?: string[];
  refresh?: boolean;
};

const cleanList = (values: unknown, max = 20): string[] => {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(
      values
        .map((value) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean)
        .map((value) => value.slice(0, 80))
    )
  ).slice(0, max);
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const auth = await authenticateRequest(req).catch(() => null);
  const userId = auth && 'user' in auth ? auth.user._id : null;

  if (req.method === 'GET') {
    const rawScanId = req.query.scanId;
    const scanId = Array.isArray(rawScanId) ? rawScanId[0] : rawScanId;
    if (!scanId || typeof scanId !== 'string') {
      return res.status(400).json({ error: 'scanId is required.' });
    }
    if (!userId) {
      return res
        .status(401)
        .json({ error: 'Sign in to load saved alternate products.' });
    }
    const stored = await loadStoredAlternatives(userId, scanId);
    if (!stored) {
      return res.status(404).json({ error: 'No saved alternatives.' });
    }
    return res.status(200).json({
      ok: true,
      alternatives: stored,
      names: stored.map((item) => item.name),
      stored: true,
    });
  }

  const body = (req.body || {}) as RecommendationsRequest;
  const product = typeof body.product === 'string' ? body.product.trim() : '';
  const brand = typeof body.brand === 'string' ? body.brand.trim() : '';
  const barcode = typeof body.barcode === 'string' ? body.barcode.trim() : '';
  const scanId =
    typeof body.scanId === 'string' ? body.scanId.trim().slice(0, 120) : '';
  if (!product) {
    return res.status(400).json({ error: 'Product name is required.' });
  }

  const avoidList = Array.from(
    new Set([...cleanList(body.matches), ...cleanList(body.userAllergies)])
  );

  try {
    if (userId && scanId && !body.refresh) {
      const stored = await loadStoredAlternatives(userId, scanId);
      if (stored) {
        return res.status(200).json({
          ok: true,
          fallback: false,
          stored: true,
          alternatives: stored,
          names: stored.map((item) => item.name),
        });
      }
    }

    const { items, source } = await generateAlternatives({
      product: product.slice(0, 200),
      brand: brand.slice(0, 120),
      avoidList,
    });

    if (userId && scanId && items.length > 0) {
      await saveStoredAlternatives({
        userId,
        scanId,
        product: product.slice(0, 200),
        barcode: barcode.slice(0, 80),
        alternatives: items,
        source,
      });
    }

    return res.status(200).json({
      ok: true,
      fallback: source === 'openfoodfacts' || items.length === 0,
      stored: Boolean(userId && scanId && items.length > 0),
      source,
      alternatives: items,
      names: items.map((item) => item.name),
    });
  } catch (error) {
    return res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Could not find alternate products.',
    });
  }
}
