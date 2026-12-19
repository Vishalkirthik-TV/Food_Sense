import type { VercelRequest, VercelResponse } from '@vercel/node';

export const VAPI_BASE_URL = 'https://api.vapi.ai';

export type ReportIssueType =
  | 'missing_allergen'
  | 'highlight_allergen'
  | 'cross_contamination';

export type StartCallRequestBody = {
  manufacturerPhone: string;
  userTakeoverPhone?: string;
  callerName?: string;
  productName: string;
  brand?: string;
  barcode?: string;
  issueType: ReportIssueType;
  allergens: string[];
  listedIngredients?: string[];
  extraNotes?: string;
  customInstructions?: string;
};

export type TranscriptEntry = {
  id: string;
  role: 'assistant' | 'manufacturer' | 'system';
  text: string;
  timestamp: number;
};

export function setCorsHeaders(res: VercelResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-App-Token'
  );
}

export function handlePreflight(
  req: VercelRequest,
  res: VercelResponse
): boolean {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function checkAuth(req: VercelRequest, res: VercelResponse): boolean {
  const expected = process.env.API_ACCESS_TOKEN?.trim();
  if (!expected) return true;
  const provided =
    (req.headers['x-app-token'] as string | undefined)?.trim() ||
    req.headers.authorization?.replace(/^Bearer\s+/i, '').trim();
  if (provided !== expected) {
    res.status(401).json({ error: 'Unauthorized request' });
    return false;
  }
  return true;
}

export function normalizeE164(raw: string): string | null {
  const cleaned = raw.trim().replace(/[^\d+]/g, '');
  if (!cleaned) return null;
  const withPlus = cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  if (!/^\+[1-9]\d{6,14}$/.test(withPlus)) return null;
  return withPlus;
}

export function getVapiConfig() {
  const privateKey = process.env.VAPI_PRIVATE_API_KEY?.trim() || '';
  const publicKey = process.env.VAPI_PUBLIC_API_KEY?.trim() || '';
  const phoneNumberId = process.env.VAPI_PHONE_NUMBER_ID?.trim() || '';
  const modelProvider = process.env.VAPI_MODEL_PROVIDER?.trim() || 'openai';
  const modelName = process.env.VAPI_MODEL_NAME?.trim() || 'gpt-4o-mini';
  const voiceProvider = process.env.VAPI_VOICE_PROVIDER?.trim() || 'openai';
  const voiceId = process.env.VAPI_VOICE_ID?.trim() || 'alloy';
  const callerNumber = process.env.TWILIO_CALLER_NUMBER?.trim() || '+13374265432';

  return {
    privateKey,
    publicKey,
    phoneNumberId,
    modelProvider,
    modelName,
    voiceProvider,
    voiceId,
    callerNumber,
    configured: Boolean(privateKey && phoneNumberId),
  };
}

function describeIssue(issueType: ReportIssueType): string {
  switch (issueType) {
    case 'missing_allergen':
      return 'verify whether any hidden or unlisted allergic ingredients are present (including derivatives, natural flavors, oils, or processing aids) and ask for them to be added to the label if present';
    case 'highlight_allergen':
      return 'verify the sourcing and processing of the product ingredients and request that the allergen be clearly added or highlighted in the allergen warning';
    case 'cross_contamination':
      return 'verify whether allergens were used anywhere in the ingredient sourcing, processing, or shared manufacturing equipment and request clear trace/process labeling';
  }
}

export function buildAllergenAssistantPrompt(
  body: StartCallRequestBody
): { firstMessage: string; systemPrompt: string } {
  const callerName = body.callerName?.trim() || 'a consumer';
  const productLabel = body.brand?.trim()
    ? `${body.productName.trim()} by ${body.brand.trim()}`
    : body.productName.trim();
  const allergenList =
    body.allergens.length > 0
      ? body.allergens.join(', ')
      : 'potential hidden allergens';
  const issueDescription = describeIssue(body.issueType);

  const firstMessage = `Hello! I am an AI voice assistant calling on behalf of ${callerName}, who has a food allergy to ${allergenList}. I'm calling about ${productLabel} to check ingredient sourcing, processing, and any possible hidden allergens that aren't listed on the label. Can you help with that or connect me to consumer affairs?`;

  const lines: string[] = [
    `You are a polite, concise, knowledgeable AI voice assistant calling a food manufacturer or brand's customer care team on behalf of ${callerName}.`,
    `ALWAYS be transparent that you are an AI assistant calling on behalf of ${callerName}.`,
    ``,
    `WHY YOU ARE CALLING:`,
    `Consumers with food allergies often cannot tell from a package label where an ingredient was sourced from, whether allergens were used during processing (processing aids, shared lines, sub-ingredients), or whether hidden allergens exist inside broad terms like "natural flavors", "spices", "vegetable oil", or "lecithin".`,
    ``,
    `CALL DETAILS:`,
    `- Product: ${productLabel}`,
    ...(body.barcode ? [`- Barcode / UPC: ${body.barcode}`] : []),
    `- Primary goal: ${issueDescription}.`,
    `- Allergen(s) of concern: ${allergenList}.`,
    ...(body.listedIngredients && body.listedIngredients.length > 0
      ? [
          `- Ingredients listed on label: ${body.listedIngredients.slice(0, 20).join(', ')}`,
        ]
      : []),
    ...(body.extraNotes?.trim()
      ? [`- Additional consumer notes: ${body.extraNotes.trim()}`]
      : []),
    ...(body.customInstructions?.trim()
      ? [`- Extra instructions from the user: ${body.customInstructions.trim()}`]
      : []),
    ``,
    `CONVERSATION RULES:`,
    `1. Keep every spoken turn brief (1–3 sentences) so the representative can answer naturally.`,
    `2. Ask clearly: (a) Are any ingredients in ${productLabel} sourced from, derived from, or processed using ${allergenList} (including hidden sub-ingredients, flavors, or processing aids)? (b) Is it made on shared lines or equipment with ${allergenList}?`,
    `3. If ${allergenList} IS used in sourcing, processing, or hidden sub-ingredients—or is missing from the label—politely ask the company to log a Quality Assurance / Labeling feedback ticket so they can add or clarify this allergen on the label.`,
    `4. Ask for a case/reference number if they log it, and confirm whether the product is safe for someone allergic to ${allergenList}.`,
    `5. NEVER invent lot numbers, purchase dates, or personal medical details that were not provided. If asked for something not provided, politely say you will check with ${callerName} (who is monitoring live and can type it in or take over the call).`,
    `6. If a system message arrives mid-call from ${callerName}, follow it immediately and naturally.`,
    `7. Once you have clear answers on sourcing/processing and any labeling feedback is logged, thank them warmly and end the call.`,
  ];

  return {
    firstMessage,
    systemPrompt: lines.join('\n'),
  };
}

export function extractTranscript(vapiCall: any): TranscriptEntry[] {
  const rawMessages: any[] =
    vapiCall?.artifact?.messages || vapiCall?.messages || [];

  const entries: TranscriptEntry[] = [];
  rawMessages.forEach((msg, index) => {
    const roleRaw = String(msg?.role || '').toLowerCase();
    const content =
      typeof msg?.message === 'string'
        ? msg.message.trim()
        : typeof msg?.content === 'string'
          ? msg.content.trim()
          : '';
    if (!content) return;

    // Skip the initial long system prompt (index 0)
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
      id: `${index}-${msg?.time ?? index}`,
      role,
      text: content,
      timestamp:
        typeof msg?.time === 'number'
          ? msg.time
          : typeof msg?.secondsFromStart === 'number'
            ? Date.now() - Math.max(0, Math.round(msg.secondsFromStart * 1000))
            : Date.now(),
    });
  });

  return entries;
}

export async function vapiFetch(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'DELETE';
    body?: unknown;
    apiKey: string;
  }
): Promise<{ ok: boolean; status: number; data: any }> {
  const response = await fetch(`${VAPI_BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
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
