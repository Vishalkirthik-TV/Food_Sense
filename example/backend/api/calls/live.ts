import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  getLiveCallState,
  setLiveCallState,
  type LiveCallState,
} from '../../lib/liveStore';
import {
  checkAuth,
  extractTranscript,
  getVapiConfig,
  handlePreflight,
  vapiFetch,
  type TranscriptEntry,
} from '../../lib/vapi';

function normalizeWebhookMessages(rawMessages: any[]): TranscriptEntry[] {
  const entries: TranscriptEntry[] = [];
  rawMessages.forEach((msg, index) => {
    const roleRaw = String(msg?.role || '').toLowerCase();
    const text =
      typeof msg?.message === 'string'
        ? msg.message.trim()
        : typeof msg?.content === 'string'
          ? msg.content.trim()
          : '';
    if (!text) return;
    if (roleRaw === 'system' && index === 0) return;

    let role: TranscriptEntry['role'];
    if (roleRaw === 'assistant' || roleRaw === 'bot') {
      role = 'assistant';
    } else if (roleRaw === 'user') {
      role = 'manufacturer';
    } else if (roleRaw === 'system') {
      role = 'system';
    } else {
      return;
    }

    entries.push({
      id: `live-${index}-${msg?.time ?? index}`,
      role,
      text,
      timestamp: typeof msg?.time === 'number' ? msg.time : Date.now(),
    });
  });
  return entries;
}

async function handleVapiWebhook(req: VercelRequest, res: VercelResponse) {
  const envelope = req.body || {};
  const msg = envelope.message || envelope;
  const callId: string = msg?.call?.id || envelope?.call?.id || '';
  const type: string = msg?.type || '';

  if (!callId) {
    return res.status(200).json({ ok: true, ignored: true });
  }

  const existing: LiveCallState = (await getLiveCallState(callId)) || {
    callId,
    messages: [],
    partial: null,
    updatedAt: Date.now(),
  };

  if (type === 'status-update') {
    if (msg.status) existing.status = String(msg.status).toLowerCase();
    if (msg.endedReason) existing.endedReason = String(msg.endedReason);
    if (existing.status === 'ended') existing.partial = null;
  } else if (type === 'conversation-update') {
    const raw = msg.messages || msg.conversation || [];
    if (Array.isArray(raw) && raw.length > 0) {
      const normalized = normalizeWebhookMessages(raw);
      if (normalized.length >= existing.messages.length) {
        existing.messages = normalized;
      }
    }
    existing.partial = null;
  } else if (type === 'transcript') {
    const text = typeof msg.transcript === 'string' ? msg.transcript.trim() : '';
    const roleRaw = String(msg.role || '').toLowerCase();
    const role: 'assistant' | 'manufacturer' =
      roleRaw === 'assistant' || roleRaw === 'bot'
        ? 'assistant'
        : 'manufacturer';
    const transcriptType = String(msg.transcriptType || 'final').toLowerCase();

    if (text) {
      if (transcriptType === 'partial') {
        existing.partial = { role, text, timestamp: Date.now() };
      } else {
        existing.partial = null;
        const last = existing.messages[existing.messages.length - 1];
        // Avoid duplicating identical consecutive message
        if (!last || last.role !== role || last.text !== text) {
          existing.messages = [
            ...existing.messages,
            {
              id: `tr-${Date.now()}-${existing.messages.length}`,
              role,
              text,
              timestamp: Date.now(),
            },
          ];
        }
      }
    }
  } else if (type === 'end-of-call-report') {
    existing.status = 'ended';
    existing.partial = null;
    if (msg.endedReason) existing.endedReason = String(msg.endedReason);
    const raw = msg.artifact?.messages || msg.messages || [];
    if (Array.isArray(raw) && raw.length > 0) {
      existing.messages = normalizeWebhookMessages(raw);
    }
  }

  existing.updatedAt = Date.now();
  await setLiveCallState(existing);

  return res.status(200).json({ ok: true });
}

async function handlePollCall(req: VercelRequest, res: VercelResponse) {
  if (!checkAuth(req, res)) return;

  const config = getVapiConfig();
  if (!config.privateKey) {
    return res.status(500).json({ error: 'VAPI_PRIVATE_API_KEY is not set.' });
  }

  const rawId = req.query.id;
  const callId = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!callId) {
    return res.status(400).json({ error: 'Missing call id query parameter.' });
  }

  const [liveState, vapiRes] = await Promise.all([
    getLiveCallState(callId),
    vapiFetch(`/call/${encodeURIComponent(callId)}`, {
      method: 'GET',
      apiKey: config.privateKey,
    }),
  ]);

  if (!vapiRes.ok && !liveState) {
    return res.status(vapiRes.status).json({
      error:
        vapiRes.data?.message ||
        `Failed to fetch Vapi call (HTTP ${vapiRes.status})`,
    });
  }

  const call = vapiRes.data || {};
  const vapiMessages = extractTranscript(call);

  const rawStatus = String(
    call.status || liveState?.status || 'queued'
  ).toLowerCase();
  const isEnded =
    rawStatus === 'ended' ||
    rawStatus === 'completed' ||
    rawStatus === 'failed' ||
    rawStatus === 'busy' ||
    rawStatus === 'no-answer' ||
    rawStatus === 'canceled' ||
    liveState?.status === 'ended' ||
    Boolean(call.endedAt) ||
    Boolean(call.endedReason);

  // Use Vapi's final artifact messages once available, otherwise live webhook messages
  const baseMessages =
    vapiMessages.length >= (liveState?.messages.length || 0)
      ? vapiMessages
      : liveState?.messages || [];

  const transcript: TranscriptEntry[] = [...baseMessages];
  if (!isEnded && liveState?.partial?.text) {
    const last = transcript[transcript.length - 1];
    if (
      !last ||
      last.role !== liveState.partial.role ||
      last.text !== liveState.partial.text
    ) {
      transcript.push({
        id: `partial-${liveState.partial.role}`,
        role: liveState.partial.role,
        text: `${liveState.partial.text}...`,
        timestamp: liveState.partial.timestamp,
      });
    }
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.status(200).json({
    callId,
    status: isEnded ? 'ended' : rawStatus,
    endedReason: call.endedReason || liveState?.endedReason || null,
    controlUrl: call.monitor?.controlUrl || null,
    listenUrl: call.monitor?.listenUrl || null,
    transcript,
    summary: null,
    startedAt: call.startedAt || null,
    endedAt: call.endedAt || null,
    cost: typeof call.cost === 'number' ? call.cost : null,
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;

  if (req.method === 'POST') {
    return handleVapiWebhook(req, res);
  }
  if (req.method === 'GET') {
    return handlePollCall(req, res);
  }
  return res.status(405).json({ error: 'Method not allowed' });
}
