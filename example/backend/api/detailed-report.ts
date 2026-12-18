import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkAuth, handlePreflight } from '../lib/vapi';
import {
  handleResearchStart,
  handleResearchStatus,
} from '../lib/research/http';
import { handleGetReports, handleSaveReport } from '../lib/reports';
import { handleSaveScan, handleSaveScans } from '../lib/scanStore';

type ScanPayload = {
  type?: 'ingredients' | 'barcode';
  product?: string;
  brand?: string;
  barcode?: string;
  riskLevel?: 'high' | 'medium' | 'low' | 'unknown';
  allergens?: string[];
  productAllergens?: string[];
  ingredients?: string[];
  preview?: string;
};

type UserProfilePayload = {
  allergies?: string[];
  age?: string;
  gender?: string;
  bloodGroup?: string;
};

type DetailedReportBody = {
  productSummary: string;
  detailedRiskAssessment: string;
  alternativeProducts: string[];
  nutritionalConsiderations: string;
  safetyRecommendations: string[];
  emergencyPreparedness: string;
  shoppingTips: string[];
  restaurantGuidance: string;
  followUpActions: string[];
};

export type DetailedReport = DetailedReportBody & {
  format: 'ai' | 'fallback';
  generatedAt: string;
};

const cleanList = (values: unknown, max = 30): string[] => {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(
      values
        .map((value) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean)
    )
  ).slice(0, max);
};

const asText = (value: unknown, fallback: string): string => {
  if (typeof value === 'string' && value.trim()) return value.trim();
  return fallback;
};

const asList = (value: unknown, fallback: string[]): string[] => {
  const list = cleanList(value, 8);
  return list.length > 0 ? list : fallback;
};

function parseReportJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function symptomsForAllergy(allergy: string): string {
  const lower = allergy.toLowerCase();
  if (/(peanut|nut)/.test(lower)) {
    return 'swelling of the face, lips or throat, trouble breathing, hives';
  }
  if (/(milk|dairy)/.test(lower)) {
    return 'vomiting, stomach pain, diarrhea, skin rash, wheezing';
  }
  if (/(wheat|gluten)/.test(lower)) {
    return 'bloating, cramps, diarrhea, fatigue, skin reactions';
  }
  if (/(egg)/.test(lower)) {
    return 'hives, stomach upset, coughing or wheezing';
  }
  if (/(soy)/.test(lower)) {
    return 'skin rash, stomach pain, breathing difficulty';
  }
  if (/(fish|shellfish|shrimp|seafood)/.test(lower)) {
    return 'hives, throat tightness, vomiting, breathing difficulty';
  }
  return 'hives, itching, stomach upset, swelling';
}

function buildFallbackReport(
  scan: ScanPayload,
  profile: UserProfilePayload
): DetailedReportBody {
  const allergies = cleanList(profile.allergies);
  const product = (scan.product || '').trim() || 'this product';
  const brand = (scan.brand || '').trim();
  const ingredients = cleanList(scan.ingredients, 40);
  const matching = cleanList(scan.allergens);
  const declared = cleanList(scan.productAllergens);
  const risk = scan.riskLevel || 'unknown';
  const allergyLabel = allergies.length > 0 ? allergies.join(', ') : 'your allergies';
  const avoidLabel = allergies.length > 0 ? `free from ${allergies.join(', ')}` : 'allergen-free';

  const matchedIngredients = ingredients.filter((ingredient) =>
    allergies.some((allergy) => {
      const a = allergy.toLowerCase();
      const i = ingredient.toLowerCase();
      return i.includes(a) || a.includes(i);
    })
  );

  const productSummary = [
    `${product}${brand ? ` by ${brand}` : ''} is a ${scan.type === 'barcode' ? 'packaged food product' : 'food product whose label you scanned'}.`,
    `Your scan rated it ${risk === 'unknown' ? 'as having unknown risk' : `as ${risk} risk`} for your allergy profile (${allergyLabel}).`,
  ].join(' ');

  const riskParts: string[] = [];
  if (matching.length > 0) {
    riskParts.push(
      `It matches allergens you listed: ${matching.join(', ')}.`
    );
  } else if (declared.length > 0) {
    riskParts.push(
      `It declares ${declared.join(', ')}, but none of these match your listed allergies directly - cross-reactions are still possible.`
    );
  } else {
    riskParts.push(
      `No allergens matching your profile were found from the available label data, but incomplete labels can hide allergens.`
    );
  }
  if (matchedIngredients.length > 0) {
    riskParts.push(
      `These listed ingredients are suspect for you: ${matchedIngredients.slice(0, 6).join(', ')}.`
    );
  }
  riskParts.push(
    'Vague terms like "natural flavors", "spices", "vegetable oil" or "lecithin" may contain your allergens through sourcing or shared equipment.'
  );

  const alternativeProducts = [
    `${avoidLabel.charAt(0).toUpperCase() + avoidLabel.slice(1)} version of ${product} - check the label for a certified allergen statement.`,
    `A certified "${avoidLabel}" product from a major brand sold at your usual store.`,
    `A simpler product with a short, clearly labelled ingredient list.`,
  ];

  const emergencyPreparedness = [
    allergies.length > 0
      ? `Given your allergies (${allergyLabel}), watch for: ${allergies
          .map((allergy) => symptomsForAllergy(allergy))
          .join('; ')}.`
      : 'Watch for hives, itching, stomach upset, swelling, or trouble breathing.',
    'Severe reactions can escalate to anaphylaxis - use prescribed emergency medication (such as an auto-injector) immediately and call emergency services (112 in India) if breathing is affected.',
    'Keep your emergency contacts and medication with you, and show this report to medical staff if needed.',
  ].join(' ');

  return {
    productSummary,
    detailedRiskAssessment: riskParts.join(' '),
    alternativeProducts,
    nutritionalConsiderations:
      'Avoiding a product can drop specific nutrients. Check the nutrition label of the replacement and consider alternative sources of protein, fibre, calcium, or vitamins the product provided - a dietitian can help tailor this to you.',
    safetyRecommendations: [
      'Read the full ingredient label every time, even for products you bought before - recipes change.',
      'Watch for "may contain" and shared-equipment warnings that mention your allergens.',
      'Contact the manufacturer if any ingredient sourcing is unclear - the manufacturer card on this scan can call or email them.',
      'Carry your prescribed emergency medication and know how to use it.',
      'Double-check restaurant food even when the dish is normally safe for you.',
    ],
    emergencyPreparedness,
    shoppingTips: [
      `Search for products labelled ${avoidLabel}.`,
      'Prefer products with fewer, clearly named ingredients.',
      'Check the allergen statement in bold near the ingredient list.',
      'Scan the barcode in this app before buying to compare allergens.',
    ],
    restaurantGuidance:
      'Ask staff exactly what is in the dish, whether shared fryers or grills are used, and whether sauces or garnishes contain your allergens. Request to speak with the chef for anything uncertain.',
    followUpActions: [
      'Save or share this report with whoever shops or cooks for you.',
      'Update your allergy profile in Profile if anything changed.',
      'Confirm emergency contacts are current in the Profile tab.',
      'Talk to your allergist about an action plan for accidental exposure.',
    ],
  };
}

function normalizeReport(
  parsed: Record<string, unknown>,
  format: DetailedReport['format']
): DetailedReport {
  const fallback = buildFallbackReport({}, {});
  return {
    format,
    productSummary: asText(parsed.productSummary, fallback.productSummary),
    detailedRiskAssessment: asText(
      parsed.detailedRiskAssessment,
      fallback.detailedRiskAssessment
    ),
    alternativeProducts: asList(
      parsed.alternativeProducts,
      fallback.alternativeProducts
    ),
    nutritionalConsiderations: asText(
      parsed.nutritionalConsiderations,
      fallback.nutritionalConsiderations
    ),
    safetyRecommendations: asList(
      parsed.safetyRecommendations,
      fallback.safetyRecommendations
    ),
    emergencyPreparedness: asText(
      parsed.emergencyPreparedness,
      fallback.emergencyPreparedness
    ),
    shoppingTips: asList(parsed.shoppingTips, fallback.shoppingTips),
    restaurantGuidance: asText(
      parsed.restaurantGuidance,
      fallback.restaurantGuidance
    ),
    followUpActions: asList(parsed.followUpActions, fallback.followUpActions),
    generatedAt: new Date().toISOString(),
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;

  const action = Array.isArray(req.query.action)
    ? req.query.action[0]
    : req.query.action;
  const jobId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;

  // Per-user detailed report storage (authenticated with the app session JWT).
  if (req.method === 'POST' && action === 'save-report') {
    return handleSaveReport(req, res);
  }
  if (req.method === 'POST' && action === 'save-scan') {
    return handleSaveScan(req, res);
  }
  if (req.method === 'POST' && action === 'save-scans') {
    return handleSaveScans(req, res);
  }
  if (req.method === 'GET' && action === 'reports') {
    return handleGetReports(req, res);
  }

  // Research pipeline shares this function to stay within Vercel's
  // 12-serverless-function limit on the Hobby plan.
  if (req.method === 'GET' && typeof jobId === 'string' && jobId) {
    if (!checkAuth(req, res)) return;
    return handleResearchStatus(req, res, jobId);
  }
  if (req.method === 'POST' && action === 'research-start') {
    if (!checkAuth(req, res)) return;
    return handleResearchStart(req, res);
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!checkAuth(req, res)) return;

  const body = (req.body || {}) as {
    scan?: ScanPayload;
    userProfile?: UserProfilePayload;
  };
  const scan = body.scan || {};
  const profile = body.userProfile || {};

  const hasScanInfo =
    (typeof scan.product === 'string' && scan.product.trim()) ||
    (Array.isArray(scan.ingredients) && scan.ingredients.length > 0) ||
    (Array.isArray(scan.allergens) && scan.allergens.length > 0) ||
    (typeof scan.preview === 'string' && scan.preview.trim());

  if (!hasScanInfo) {
    return res.status(400).json({ error: 'Scan data is required.' });
  }

  const sendFallback = () =>
    res.status(200).json({
      ok: true,
      report: {
        ...buildFallbackReport(scan, profile),
        format: 'fallback',
        generatedAt: new Date().toISOString(),
      } satisfies DetailedReport,
    });

  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  if (!geminiApiKey) {
    return sendFallback();
  }

  const allergies = cleanList(profile.allergies);
  const ingredients = cleanList(scan.ingredients, 40);
  const matching = cleanList(scan.allergens);
  const declared = cleanList(scan.productAllergens);

  const prompt = [
    `You are a food-allergy safety assistant writing a detailed, personalized product report. Always address the user as "you". Respond with ONLY a valid JSON object - no markdown fences, no commentary.`,
    ``,
    `USER PROFILE:`,
    `- Allergies: ${allergies.join(', ') || 'none listed'}`,
    `- Age: ${(profile.age || '').trim() || 'not specified'}`,
    `- Gender: ${(profile.gender || '').trim() || 'not specified'}`,
    `- Blood group: ${(profile.bloodGroup || '').trim() || 'not specified'}`,
    ``,
    `SCANNED PRODUCT:`,
    `- Scan type: ${scan.type === 'barcode' ? 'barcode (product database)' : 'ingredient label (camera/OCR)'}`,
    `- Product: ${(scan.product || '').trim() || 'unknown'}`,
    `- Brand: ${(scan.brand || '').trim() || 'unknown'}`,
    ...(scan.barcode ? [`- Barcode: ${scan.barcode}`] : []),
    `- Risk level: ${scan.riskLevel || 'unknown'}`,
    `- Allergens matching the user's profile: ${matching.join(', ') || 'none detected'}`,
    `- Allergens declared by the product: ${declared.join(', ') || 'not available'}`,
    `- Ingredients: ${ingredients.join(', ') || 'not available'}`,
    ...(scan.preview
      ? [`- Raw detected text: ${scan.preview.slice(0, 1200)}`]
      : []),
    ``,
    `CRITICAL RULES:`,
    `- Be specific to THIS product and THIS user's allergy list.`,
    `- Never claim the product is definitely safe. If information is missing, say what must be verified.`,
    `- Do not invent ingredients, brands, or medical facts that are not implied by the data.`,
    `- If an allergy is life-threatening, keep emergency advice calm but direct.`,
    ``,
    `Return ONLY this exact JSON shape (all keys required):`,
    `{`,
    `  "productSummary": "2-4 sentences: what this product is, its category and typical use.",`,
    `  "detailedRiskAssessment": "Which listed ingredients/allergens matter for the user's allergies and why. Mention cross-contamination and hidden-sourcing risks when relevant.",`,
    `  "alternativeProducts": ["3-5 safer alternatives described by type or brand, each with a short reason"],`,
    `  "nutritionalConsiderations": "What nutrients the user may miss by avoiding this product and how to replace them.",`,
    `  "safetyRecommendations": ["4-6 specific, actionable recommendations for this user"],`,
    `  "emergencyPreparedness": "Symptoms to watch for given the user's allergies and what to do if accidentally consumed.",`,
    `  "shoppingTips": ["3-5 label-reading or shopping tips tailored to the user"],`,
    `  "restaurantGuidance": "Specific questions to ask staff when eating out.",`,
    `  "followUpActions": ["3-5 concrete next steps"]`,
    `}`,
  ].join('\n');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: 'application/json',
        },
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return sendFallback();
    }

    const rawText: string =
      data?.candidates?.[0]?.content?.parts
        ?.map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
        .join('\n')
        .trim() || '';

    const parsed = parseReportJson(rawText);
    if (!parsed) {
      return sendFallback();
    }

    return res.status(200).json({
      ok: true,
      report: normalizeReport(parsed, 'ai'),
    });
  } catch {
    return sendFallback();
  }
}
