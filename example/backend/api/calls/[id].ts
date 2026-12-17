import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  checkAuth,
  extractTranscript,
  getVapiConfig,
  handlePreflight,
  vapiFetch,
} from '../../lib/vapi';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!checkAuth(req, res)) return;

  const config = getVapiConfig();
  if (!config.privateKey) {
    return res.status(500).json({ error: 'VAPI_PRIVATE_API_KEY is not set.' });
  }

  const rawId = req.query.id;
  const callId = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!callId) {
    return res.status(400).json({ error: 'Missing call id.' });
  }

  try {
    const result = await vapiFetch(`/call/${encodeURIComponent(callId)}`, {
      method: 'GET',
      apiKey: config.privateKey,
    });

    if (!result.ok) {
      return res.status(result.status).json({
        error:
          result.data?.message ||
          `Failed to fetch Vapi call (HTTP ${result.status})`,
      });
    }

    const call = result.data;
    const transcript = extractTranscript(call);

    const rawStatus = String(call.status || 'queued').toLowerCase();
    const isEnded =
      rawStatus === 'ended' ||
      rawStatus === 'completed' ||
      rawStatus === 'failed' ||
      rawStatus === 'busy' ||
      rawStatus === 'no-answer' ||
      rawStatus === 'canceled' ||
      Boolean(call.endedAt) ||
      Boolean(call.endedReason);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.status(200).json({
      callId: call.id,
      status: isEnded ? 'ended' : rawStatus,
      endedReason: call.endedReason || null,
      controlUrl: call.monitor?.controlUrl || null,
      listenUrl: call.monitor?.listenUrl || null,
      transcript,
      summary: call.analysis?.summary || call.summary || null,
      startedAt: call.startedAt || null,
      endedAt: call.endedAt || null,
      cost: typeof call.cost === 'number' ? call.cost : null,
    });
  } catch (error) {
    return res.status(502).json({
      error:
        error instanceof Error ? error.message : 'Failed to poll Vapi call',
    });
  }
}
