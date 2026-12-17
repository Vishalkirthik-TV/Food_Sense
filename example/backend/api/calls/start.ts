import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  buildAllergenAssistantPrompt,
  checkAuth,
  getVapiConfig,
  handlePreflight,
  normalizeE164,
  vapiFetch,
  type StartCallRequestBody,
} from '../../lib/vapi';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!checkAuth(req, res)) return;

  const config = getVapiConfig();
  if (!config.configured) {
    return res.status(500).json({
      error:
        'Vapi backend is not configured yet. Set VAPI_PRIVATE_API_KEY and VAPI_PHONE_NUMBER_ID in Vercel environment variables.',
    });
  }

  const body = (req.body || {}) as StartCallRequestBody;
  const manufacturerPhone = normalizeE164(body.manufacturerPhone || '');
  if (!manufacturerPhone) {
    return res.status(400).json({
      error:
        'Please provide a valid manufacturer phone number in E.164 format (e.g. +18005551234).',
    });
  }

  const userTakeoverPhone = body.userTakeoverPhone
    ? normalizeE164(body.userTakeoverPhone)
    : null;
  if (body.userTakeoverPhone && !userTakeoverPhone) {
    return res.status(400).json({
      error:
        'Your takeover phone number must be in E.164 format (e.g. +15551234567).',
    });
  }

  if (!body.productName?.trim()) {
    return res.status(400).json({ error: 'Product name is required.' });
  }

  const { firstMessage, systemPrompt } = buildAllergenAssistantPrompt(body);

  const forwardedHost =
    (req.headers['x-forwarded-host'] as string | undefined) ||
    req.headers.host ||
    '';
  const proto =
    (req.headers['x-forwarded-proto'] as string | undefined) || 'https';
  const webhookUrl = forwardedHost
    ? `${proto}://${forwardedHost}/api/calls/live`
    : undefined;

  const assistantConfig: Record<string, unknown> = {
    name: 'FoodSense Allergen Reporter',
    firstMessage,
    firstMessageMode: 'assistant-speaks-first',
    ...(webhookUrl
      ? {
          server: { url: webhookUrl },
          serverMessages: [
            'transcript',
            'conversation-update',
            'status-update',
            'end-of-call-report',
          ],
        }
      : {}),
    model: {
      provider: config.modelProvider,
      model: config.modelName,
      temperature: 0.3,
      messages: [
        {
          role: 'system',
          content: systemPrompt,
        },
      ],
    },
    voice: {
      provider: config.voiceProvider,
      voiceId: config.voiceId,
    },
    monitorPlan: {
      listenEnabled: true,
      controlEnabled: true,
    },
    analysisPlan: {
      summaryPlan: { enabled: false },
      structuredDataPlan: { enabled: false },
      successEvaluationPlan: { enabled: false },
    },
    endCallMessage:
      'Thank you very much for your time and help with food allergy safety. Have a great day!',
    maxDurationSeconds: 600,
    silenceTimeoutSeconds: 30,
    backgroundDenoisingEnabled: true,
  };

  // Allow the AI itself to transfer to the user if the representative specifically asks to speak with them
  if (userTakeoverPhone) {
    assistantConfig.forwardingPhoneNumber = userTakeoverPhone;
  }

  const payload = {
    phoneNumberId: config.phoneNumberId,
    customer: {
      number: manufacturerPhone,
      name: body.brand?.trim() || 'Manufacturer Support',
    },
    assistant: assistantConfig,
  };

  try {
    const result = await vapiFetch('/call', {
      method: 'POST',
      apiKey: config.privateKey,
      body: payload,
    });

    if (!result.ok) {
      const message =
        result.data?.message ||
        result.data?.error ||
        `Vapi returned HTTP ${result.status}`;
      return res.status(result.status).json({
        error: Array.isArray(message) ? message.join('; ') : String(message),
        details: result.data,
      });
    }

    const call = result.data;
    return res.status(200).json({
      callId: call.id,
      status: call.status || 'queued',
      controlUrl: call.monitor?.controlUrl || null,
      listenUrl: call.monitor?.listenUrl || null,
      manufacturerPhone,
      userTakeoverPhone,
      createdAt: call.createdAt || new Date().toISOString(),
    });
  } catch (error) {
    return res.status(502).json({
      error:
        error instanceof Error
          ? error.message
          : 'Failed to contact Vapi API',
    });
  }
}
