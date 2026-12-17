import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  checkAuth,
  getVapiConfig,
  handlePreflight,
  normalizeE164,
  vapiFetch,
} from '../../../lib/vapi';

type ControlActionBody = {
  action: 'guide' | 'say' | 'takeover' | 'end';
  controlUrl?: string;
  text?: string;
  userTakeoverPhone?: string;
  callerName?: string;
};

async function postToControlUrl(
  controlUrl: string,
  payload: Record<string, unknown>,
  publicKey?: string
): Promise<{ ok: boolean; status: number; data: any }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (publicKey) {
    headers.Authorization = `Bearer ${publicKey}`;
  }

  const response = await fetch(controlUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  return { ok: response.ok, status: response.status, data };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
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

  const body = (req.body || {}) as ControlActionBody;
  if (!body.action) {
    return res.status(400).json({ error: 'Missing control action.' });
  }

  // Resolve controlUrl if the mobile client didn't have it yet
  let controlUrl = body.controlUrl?.trim() || '';
  let callAlreadyEnded = false;
  if (!controlUrl || body.action === 'end') {
    const callRes = await vapiFetch(`/call/${encodeURIComponent(callId)}`, {
      method: 'GET',
      apiKey: config.privateKey,
    });
    const callData = callRes.data;
    if (
      callData?.status === 'ended' ||
      callData?.endedAt ||
      callData?.endedReason
    ) {
      callAlreadyEnded = true;
    }
    if (!controlUrl) {
      controlUrl = callData?.monitor?.controlUrl || '';
    }
  }

  if (body.action === 'end' && (callAlreadyEnded || !controlUrl)) {
    return res.status(200).json({ ok: true, action: 'end', alreadyEnded: true });
  }

  if (!controlUrl) {
    return res.status(409).json({
      error:
        'Live call control URL is not available yet. Wait until the call connects and try again.',
    });
  }

  try {
    if (body.action === 'guide') {
      const instruction = body.text?.trim();
      if (!instruction) {
        return res.status(400).json({ error: 'Instruction text is required.' });
      }
      const result = await postToControlUrl(
        controlUrl,
        {
          type: 'add-message',
          message: {
            role: 'system',
            content: `LIVE INSTRUCTION FROM THE USER MONITORING THIS CALL: ${instruction}. Incorporate this right away in your next response.`,
          },
          triggerResponseEnabled: true,
        },
        config.publicKey
      );
      if (!result.ok) {
        return res.status(result.status).json({
          error: result.data?.message || 'Failed to send guide instruction.',
        });
      }
      return res.status(200).json({ ok: true, action: 'guide' });
    }

    if (body.action === 'say') {
      const phrase = body.text?.trim();
      if (!phrase) {
        return res.status(400).json({ error: 'Message text is required.' });
      }
      const result = await postToControlUrl(
        controlUrl,
        {
          type: 'say',
          content: phrase,
          endCallAfterSpoken: false,
          interruptionsEnabled: true,
          interruptAssistantEnabled: true,
        },
        config.publicKey
      );
      if (!result.ok) {
        return res.status(result.status).json({
          error: result.data?.message || 'Failed to speak message.',
        });
      }
      return res.status(200).json({ ok: true, action: 'say' });
    }

    if (body.action === 'takeover') {
      const userPhone = normalizeE164(body.userTakeoverPhone || '');
      if (!userPhone) {
        return res.status(400).json({
          error:
            'Please provide your phone number (E.164 format, e.g. +15551234567) to take over the call.',
        });
      }

      const callerName = body.callerName?.trim() || 'the customer';

      // 1. Immediately mute/terminate the AI assistant so it stops speaking while keeping transcription active
      await postToControlUrl(
        controlUrl,
        {
          type: 'control',
          control: 'mute-assistant',
        },
        config.publicKey
      );

      // 2. Announce the handover briefly before transferring
      await postToControlUrl(
        controlUrl,
        {
          type: 'say',
          content: `One moment please, I am connecting you directly with ${callerName} now.`,
          endCallAfterSpoken: false,
          interruptionsEnabled: false,
          interruptAssistantEnabled: true,
        },
        config.publicKey
      );

      // 3. Transfer the active PSTN leg directly to the user's phone number
      const transferResult = await postToControlUrl(
        controlUrl,
        {
          type: 'transfer',
          destination: {
            type: 'number',
            number: userPhone,
          },
        },
        config.publicKey
      );

      if (!transferResult.ok) {
        return res.status(transferResult.status).json({
          error:
            transferResult.data?.message ||
            'Failed to transfer call to your phone.',
          details: transferResult.data,
        });
      }

      return res.status(200).json({
        ok: true,
        action: 'takeover',
        transferredTo: userPhone,
      });
    }

    if (body.action === 'end') {
      const result = await postToControlUrl(
        controlUrl,
        { type: 'end-call' },
        config.publicKey
      );
      // 404/410/400 on controlUrl usually means the call already terminated
      if (!result.ok && result.status >= 500) {
        return res.status(result.status).json({
          error: result.data?.message || 'Failed to end call.',
        });
      }
      return res.status(200).json({
        ok: true,
        action: 'end',
        alreadyEnded: !result.ok,
      });
    }

    return res.status(400).json({ error: `Unsupported action: ${body.action}` });
  } catch (error) {
    return res.status(502).json({
      error:
        error instanceof Error ? error.message : 'Failed to control live call',
    });
  }
}
