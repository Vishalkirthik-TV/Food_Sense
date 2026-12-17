import { Linking, Platform } from 'react-native';

export type ReportIssueType =
  | 'missing_allergen'
  | 'highlight_allergen'
  | 'cross_contamination';

export type CallTranscriptEntry = {
  id: string;
  role: 'assistant' | 'human' | 'manufacturer' | 'system';
  text: string;
  timestamp: number;
};

export type CallStatus =
  | 'queued'
  | 'ringing'
  | 'in-progress'
  | 'forwarding'
  | 'ended';

export type CallOutcome = 'reported' | 'taken_over' | 'ended' | 'failed';

export type StartManufacturerCallParams = {
  apiBaseUrl?: string;
  simulationMode?: boolean;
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

export type StartCallResponse = {
  callId: string;
  status: CallStatus;
  controlUrl: string | null;
  listenUrl: string | null;
  simulation: boolean;
};

export type PollCallResponse = {
  callId: string;
  status: CallStatus;
  endedReason: string | null;
  controlUrl: string | null;
  listenUrl: string | null;
  transcript: CallTranscriptEntry[];
  summary: string | null;
  cost: number | null;
};

export type HealthCheckResponse = {
  ok: boolean;
  configured: boolean;
  callerNumber?: string;
  missingEnv?: string[];
};

export type ManufacturerPhoneLookupResult = {
  found: boolean;
  phone: string | null;
  displayPhone: string | null;
  source: string | null;
  email: string | null;
  emailSource: string | null;
  website: string | null;
  brand: string;
};

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function buildManufacturerEmailDraft(params: {
  callerName?: string;
  productName: string;
  brand?: string;
  barcode?: string;
  allergens: string[];
  listedIngredients?: string[];
  extraNotes?: string;
}): { subject: string; body: string } {
  const caller = params.callerName?.trim() || 'A concerned consumer';
  const productLabel = params.brand?.trim()
    ? `${params.productName} (${params.brand})`
    : params.productName;
  const allergenList =
    params.allergens.length > 0
      ? params.allergens.join(', ')
      : 'potential hidden allergens';

  const subject = `Allergen Sourcing & Labeling Inquiry — ${productLabel}`;

  const lines = [
    `Hello ${params.brand?.trim() || 'Consumer Affairs'} Team,`,
    ``,
    `I am writing regarding "${productLabel}"${params.barcode ? ` (Barcode: ${params.barcode})` : ''}.`,
    ``,
    `I have a food allergy to: ${allergenList}.`,
    ``,
    `Could you please verify and confirm the following:`,
    `1. Are any ingredients in this product sourced from, derived from, or processed using ${allergenList} (including hidden sub-ingredients such as natural flavors, oils, spices, lecithin, or processing aids)?`,
    `2. Is this product manufactured on shared lines or equipment that also process ${allergenList}?`,
    `3. If ${allergenList} is present or used in the sourcing/manufacturing process, could your Quality Assurance team review adding or clarifying it in the ingredient list / allergen warning?`,
    ...(params.listedIngredients && params.listedIngredients.length > 0
      ? [
          ``,
          `Ingredients observed on the package: ${params.listedIngredients.slice(0, 20).join(', ')}`,
        ]
      : []),
    ...(params.extraNotes?.trim()
      ? [``, `Additional details: ${params.extraNotes.trim()}`]
      : []),
    ``,
    `Thank you very much for your help with food allergy safety.`,
    ``,
    `Best regards,`,
    caller,
  ];

  return { subject, body: lines.join('\n') };
}

export async function sendManufacturerEmail(params: {
  apiBaseUrl: string;
  to: string;
  callerName?: string;
  productName: string;
  brand?: string;
  barcode?: string;
  allergens: string[];
  listedIngredients?: string[];
  extraNotes?: string;
}): Promise<{ ok: boolean; id: string | null; to: string }> {
  const base = normalizeBaseUrl(params.apiBaseUrl);
  if (!base) {
    throw new Error('Backend URL is not configured.');
  }
  const { subject, body } = buildManufacturerEmailDraft(params);
  const res = await fetch(`${base}/api/email/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      to: params.to.trim(),
      callerName: params.callerName,
      productName: params.productName,
      brand: params.brand,
      barcode: params.barcode,
      allergens: params.allergens,
      listedIngredients: params.listedIngredients,
      extraNotes: params.extraNotes,
      subject,
      body,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(
      data?.error || `Failed to send email (HTTP ${res.status})`
    ) as Error & { notConfigured?: boolean };
    if (res.status === 501 || data?.configured === false) {
      err.notConfigured = true;
    }
    throw err;
  }
  return {
    ok: true,
    id: data?.id || null,
    to: data?.to || params.to.trim(),
  };
}

export async function openEmailComposerFallback(params: {
  to: string;
  callerName?: string;
  productName: string;
  brand?: string;
  barcode?: string;
  allergens: string[];
  listedIngredients?: string[];
  extraNotes?: string;
}): Promise<boolean> {
  const { subject, body } = buildManufacturerEmailDraft(params);
  const to = params.to.trim();
  const encodedTo = encodeURIComponent(to);
  const encodedSubject = encodeURIComponent(subject);
  const encodedBody = encodeURIComponent(body);

  // On iOS try Gmail app deep link first, then fall back to mailto
  if (Platform.OS === 'ios') {
    const gmailUrl = `googlegmail://co?to=${encodedTo}&subject=${encodedSubject}&body=${encodedBody}`;
    try {
      if (await Linking.canOpenURL(gmailUrl)) {
        await Linking.openURL(gmailUrl);
        return true;
      }
    } catch {
      // fall through to mailto
    }
  }

  // On Android mailto: opens Gmail directly (or user's mail app) with To, Subject & Body pre-filled
  const mailtoUrl = `mailto:${encodedTo}?subject=${encodedSubject}&body=${encodedBody}`;
  try {
    await Linking.openURL(mailtoUrl);
    return true;
  } catch {
    return false;
  }
}

export async function lookupManufacturerPhone(params: {
  apiBaseUrl: string;
  brand?: string;
  productName?: string;
  barcode?: string;
}): Promise<ManufacturerPhoneLookupResult> {
  const base = normalizeBaseUrl(params.apiBaseUrl);
  if (!base) {
    return {
      found: false,
      phone: null,
      displayPhone: null,
      source: null,
      email: null,
      emailSource: null,
      website: null,
      brand: params.brand || '',
    };
  }
  const qs = new URLSearchParams();
  if (params.brand) qs.set('brand', params.brand);
  if (params.productName) qs.set('product', params.productName);
  if (params.barcode) qs.set('barcode', params.barcode);

  const res = await fetch(`${base}/api/lookup-phone?${qs.toString()}`);
  if (!res.ok) {
    return {
      found: false,
      phone: null,
      displayPhone: null,
      source: null,
      email: null,
      emailSource: null,
      website: null,
      brand: params.brand || '',
    };
  }
  return (await res.json()) as ManufacturerPhoneLookupResult;
}

export const ISSUE_TYPE_OPTIONS: Array<{
  value: ReportIssueType;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: 'missing_allergen',
    label: 'Hidden / unlisted allergic ingredient',
    shortLabel: 'Hidden allergen',
    description:
      'Ask about hidden sub-ingredients (flavors, oils, lecithin) or missing allergens and request adding them to the label.',
  },
  {
    value: 'highlight_allergen',
    label: 'Ingredient sourcing & allergen warning',
    shortLabel: 'Sourcing check',
    description:
      'Verify where ambiguous ingredients are sourced from and ask for clear allergen warnings on the package.',
  },
  {
    value: 'cross_contamination',
    label: 'Processing / shared-line allergen risk',
    shortLabel: 'Process risk',
    description:
      'Check if allergens were used during processing or on shared lines and request a clear trace warning.',
  },
];

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function normalizePhoneInput(raw: string): string {
  const cleaned = raw.trim().replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
}

export function isValidE164(phone: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test(phone.trim());
}

export function buildCallScriptPreview(params: {
  callerName?: string;
  productName: string;
  brand?: string;
  barcode?: string;
  issueType: ReportIssueType;
  allergens: string[];
  extraNotes?: string;
}): string {
  const caller = params.callerName?.trim() || 'the customer';
  const product = params.brand?.trim()
    ? `${params.productName} (${params.brand})`
    : params.productName;
  const allergensText =
    params.allergens.length > 0
      ? params.allergens.join(', ')
      : 'an unlisted allergen';

  const issueSentence =
    params.issueType === 'missing_allergen'
      ? `check if ${allergensText} is present in any hidden sub-ingredients (like flavors, oils, or processing aids) and request adding it to the label if so`
      : params.issueType === 'highlight_allergen'
        ? `verify the sourcing of the ingredients for ${allergensText} and ask for clear allergen labeling`
        : `confirm whether ${allergensText} is used anywhere in the processing or shared manufacturing lines and ask for a clear warning`;

  const barcodePart = params.barcode ? ` (barcode ${params.barcode})` : '';
  const notesPart = params.extraNotes?.trim()
    ? ` Additional note: "${params.extraNotes.trim()}".`
    : '';

  return `"Hello! I'm an AI assistant calling on behalf of ${caller} about ${product}${barcodePart}. I'd like to ${issueSentence}.${notesPart}"`;
}

export function generateTranscriptSummary(params: {
  productName: string;
  brand?: string;
  manufacturerPhone: string;
  allergens: string[];
  takenOverByUser?: boolean;
  transcript: CallTranscriptEntry[];
}): string {
  const {
    productName,
    brand,
    manufacturerPhone,
    allergens,
    takenOverByUser,
    transcript,
  } = params;

  const spoken = transcript.filter((t) => t.role !== 'system');
  const repTurns = spoken.filter((t) => t.role === 'manufacturer');
  const aiTurns = spoken.filter((t) => t.role === 'assistant');
  const humanTurns = spoken.filter((t) => t.role === 'human');

  const allText = spoken.map((t) => t.text).join(' ');
  const refMatch = allText.match(
    /(?:reference|case|ticket|ref|confirmation)\s*(?:number|no\.?|#)?\s*[:#-]?\s*([A-Z0-9-]{4,})/i
  );

  const parts: string[] = [
    `Called ${brand ? `${brand} (${manufacturerPhone})` : manufacturerPhone} about ${productName} regarding ${allergens.join(', ') || 'allergen labeling'}.`,
    `Exchange: ${aiTurns.length} AI turn${aiTurns.length === 1 ? '' : 's'}, ${repTurns.length} company rep turn${repTurns.length === 1 ? '' : 's'}${humanTurns.length > 0 ? `, ${humanTurns.length} live human turn${humanTurns.length === 1 ? '' : 's'}` : ''}.`,
  ];

  if (takenOverByUser) {
    parts.push('You interrupted the AI and took over the call directly.');
  }
  if (refMatch) {
    parts.push(`Reference logged: ${refMatch[1]}.`);
  }
  const lastRep = repTurns[repTurns.length - 1];
  if (lastRep) {
    parts.push(`Last company response: "${lastRep.text}"`);
  }

  return parts.join(' ');
}

export type GeminiProductReport = {
  productName: string;
  brand: string;
  summary: string;
  riskLevel: 'high' | 'medium' | 'low' | 'unknown';
  ingredients: string[];
  detectedAllergens: string[];
  matchingUserAllergens: string[];
  ambiguousOrHiddenIngredients: string[];
  hasSufficientInfo: boolean;
  insufficientInfoReason: string | null;
};

export async function analyzeProductPhotoWithGemini(params: {
  apiBaseUrl: string;
  imageBase64: string;
  mimeType?: string;
  userAllergies: string[];
  ocrTextHint?: string;
}): Promise<GeminiProductReport> {
  const base = normalizeBaseUrl(params.apiBaseUrl);
  if (!base) {
    throw new Error('Backend URL is not configured.');
  }
  const res = await fetch(`${base}/api/analyze-product`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: params.imageBase64,
      mimeType: params.mimeType || 'image/jpeg',
      userAllergies: params.userAllergies,
      ocrTextHint: params.ocrTextHint,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data?.report) {
    throw new Error(
      data?.error || `Gemini analysis failed (HTTP ${res.status})`
    );
  }
  return data.report as GeminiProductReport;
}

export async function checkBackendHealth(
  apiBaseUrl: string
): Promise<HealthCheckResponse> {
  const base = normalizeBaseUrl(apiBaseUrl);
  if (!base) {
    throw new Error('Enter your deployed Vercel backend URL first.');
  }
  const res = await fetch(`${base}/api/health`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Health check failed (HTTP ${res.status})`);
  }
  return data as HealthCheckResponse;
}

export async function startManufacturerCall(
  params: StartManufacturerCallParams
): Promise<StartCallResponse> {
  if (params.simulationMode) {
    return {
      callId: `sim-${Date.now()}`,
      status: 'ringing',
      controlUrl: 'simulation://control',
      listenUrl: null,
      simulation: true,
    };
  }

  const base = normalizeBaseUrl(params.apiBaseUrl || '');
  if (!base) {
    throw new Error(
      'Backend URL is not configured. Add your Vercel URL or switch to Demo Mode.'
    );
  }

  const res = await fetch(`${base}/api/calls/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      manufacturerPhone: params.manufacturerPhone,
      userTakeoverPhone: params.userTakeoverPhone || undefined,
      callerName: params.callerName,
      productName: params.productName,
      brand: params.brand,
      barcode: params.barcode,
      issueType: params.issueType,
      allergens: params.allergens,
      listedIngredients: params.listedIngredients,
      extraNotes: params.extraNotes,
      customInstructions: params.customInstructions,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Could not start call (HTTP ${res.status})`);
  }

  return {
    callId: data.callId,
    status: (data.status as CallStatus) || 'queued',
    controlUrl: data.controlUrl || null,
    listenUrl: data.listenUrl || null,
    simulation: false,
  };
}

export async function pollManufacturerCall(
  apiBaseUrl: string,
  callId: string
): Promise<PollCallResponse> {
  const base = normalizeBaseUrl(apiBaseUrl);
  const res = await fetch(
    `${base}/api/calls/live?id=${encodeURIComponent(callId)}&t=${Date.now()}`,
    {
      method: 'GET',
      headers: {
        'Cache-Control': 'no-cache, no-store',
        Pragma: 'no-cache',
      },
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Failed to fetch call status (${res.status})`);
  }
  return {
    callId: data.callId || callId,
    status: (data.status as CallStatus) || 'in-progress',
    endedReason: data.endedReason || null,
    controlUrl: data.controlUrl || null,
    listenUrl: data.listenUrl || null,
    transcript: Array.isArray(data.transcript) ? data.transcript : [],
    summary: data.summary || null,
    cost: typeof data.cost === 'number' ? data.cost : null,
  };
}

export async function sendCallControl(params: {
  apiBaseUrl: string;
  callId: string;
  controlUrl?: string | null;
  action: 'guide' | 'say' | 'takeover' | 'end';
  text?: string;
  userTakeoverPhone?: string;
  callerName?: string;
}): Promise<{ ok: boolean; transferredTo?: string }> {
  const base = normalizeBaseUrl(params.apiBaseUrl);
  const res = await fetch(
    `${base}/api/calls/${encodeURIComponent(params.callId)}/control`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: params.action,
        controlUrl: params.controlUrl || undefined,
        text: params.text,
        userTakeoverPhone: params.userTakeoverPhone,
        callerName: params.callerName,
      }),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      data?.error || `Failed to run "${params.action}" (HTTP ${res.status})`
    );
  }
  return data;
}
