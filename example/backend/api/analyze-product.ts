import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkAuth, handlePreflight } from '../lib/vapi';

type AnalyzeProductBody = {
  imageBase64: string;
  mimeType?: string;
  userAllergies?: string[];
  ocrTextHint?: string;
};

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

function normalizeReport(rawText: string): GeminiProductReport | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;

  let parsed: Partial<GeminiProductReport>;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const hasMeaningfulContent =
    !!parsed.productName?.trim() ||
    !!parsed.summary?.trim() ||
    (Array.isArray(parsed.ingredients) && parsed.ingredients.length > 0) ||
    (Array.isArray(parsed.detectedAllergens) &&
      parsed.detectedAllergens.length > 0) ||
    parsed.hasSufficientInfo === true;
  if (!hasMeaningfulContent) return null;

  return {
    productName: parsed.productName?.trim() || 'Scanned Product',
    brand: parsed.brand?.trim() || '',
    summary:
      parsed.summary?.trim() ||
      'Analyzed the photo. Please review the ingredient and allergen details below.',
    riskLevel:
      parsed.riskLevel === 'high' ||
      parsed.riskLevel === 'medium' ||
      parsed.riskLevel === 'low'
        ? parsed.riskLevel
        : 'unknown',
    ingredients: Array.isArray(parsed.ingredients)
      ? parsed.ingredients.map(String).filter(Boolean)
      : [],
    detectedAllergens: Array.isArray(parsed.detectedAllergens)
      ? parsed.detectedAllergens.map(String).filter(Boolean)
      : [],
    matchingUserAllergens: Array.isArray(parsed.matchingUserAllergens)
      ? parsed.matchingUserAllergens.map(String).filter(Boolean)
      : [],
    ambiguousOrHiddenIngredients: Array.isArray(
      parsed.ambiguousOrHiddenIngredients
    )
      ? parsed.ambiguousOrHiddenIngredients.map(String).filter(Boolean)
      : [],
    hasSufficientInfo: Boolean(parsed.hasSufficientInfo),
    insufficientInfoReason: parsed.hasSufficientInfo
      ? null
      : parsed.insufficientInfoReason?.trim() ||
        'The label does not provide complete ingredient sourcing or allergen information.',
  };
}

async function callGemini(input: {
  apiKey: string;
  model: string;
  prompt: string;
  mimeType: string;
  rawBase64: string;
}): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    input.model
  )}:generateContent?key=${encodeURIComponent(input.apiKey)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(40_000),
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: input.prompt },
            {
              inlineData: {
                mimeType: input.mimeType,
                data: input.rawBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      data?.error?.message || `Gemini API returned HTTP ${response.status}`
    );
  }
  const text: string =
    data?.candidates?.[0]?.content?.parts
      ?.map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
      .join('\n')
      .trim() || '';
  if (!text) throw new Error('Gemini returned an empty response');
  return text;
}

async function callOpenRouter(input: {
  apiKey: string;
  model: string;
  prompt: string;
  mimeType: string;
  rawBase64: string;
}): Promise<string> {
  // openrouter/free routes across free models and filters for the capabilities
  // the request needs - including image understanding for this photo call.
  const response = await fetch(
    'https://openrouter.ai/api/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://foodsense.app',
        'X-Title': 'FoodSense',
      },
      signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({
        model: input.model,
        temperature: 0.2,
        max_tokens: 2200,
        messages: [
          {
            role: 'system',
            content:
              'You are a careful food-allergy safety assistant. Never declare food safe. Reply with JSON only.',
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: input.prompt },
              {
                type: 'image_url',
                image_url: {
                  url: `data:${input.mimeType};base64,${input.rawBase64}`,
                },
              },
            ],
          },
        ],
      }),
    }
  );

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      data?.error?.message ||
        `OpenRouter returned HTTP ${response.status}`
    );
  }
  const text: string = data?.choices?.[0]?.message?.content || '';
  if (!text.trim()) throw new Error('OpenRouter returned an empty response');
  return text;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!checkAuth(req, res)) return;

  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const geminiModel =
    process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const openRouterApiKey = process.env.OPENROUTER_API_KEY?.trim() || '';
  const openRouterModel =
    process.env.OPENROUTER_MODEL?.trim() || 'openrouter/free';

  if (!geminiApiKey && !openRouterApiKey) {
    return res.status(500).json({
      error:
        'No AI provider is configured. Add GEMINI_API_KEY or OPENROUTER_API_KEY in Vercel environment variables.',
    });
  }

  const body = (req.body || {}) as AnalyzeProductBody;
  const rawBase64 = (body.imageBase64 || '')
    .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
    .trim();

  if (!rawBase64) {
    return res.status(400).json({ error: 'Missing product photo imageBase64.' });
  }

  const mimeType = body.mimeType?.trim() || 'image/jpeg';
  const userAllergies = Array.isArray(body.userAllergies)
    ? body.userAllergies.filter(Boolean)
    : [];

  const prompt = [
    `You are a food allergy safety analyst examining a photo of a food product label OR a prepared/unpackaged dish (for example a samosa, noodles, curry, or sandwich).`,
    `The user's configured food allergies are: ${userAllergies.length > 0 ? userAllergies.join(', ') : 'none specified (check all major food allergens)'}.`,
    ...(body.ocrTextHint?.trim()
      ? [`Live OCR hint from camera: ${body.ocrTextHint.trim()}`]
      : []),
    ``,
    `Return ONLY valid JSON matching this exact schema:`,
    `{`,
    `  "productName": "Product or dish name visible or identifiable, else 'Unknown Product'",`,
    `  "brand": "Brand / manufacturer / restaurant name visible or ''",`,
    `  "summary": "Concise 2-3 sentence report explaining what is visible, allergen risks, and whether sourcing/ingredients are clear.",`,
    `  "riskLevel": "high" | "medium" | "low" | "unknown",`,
    `  "ingredients": ["readable ingredients; for a prepared dish prefix inferred items with 'likely:'"],`,
    `  "detectedAllergens": ["all allergens declared or clearly implied"],`,
    `  "matchingUserAllergens": ["allergens matching the user's configured allergies"],`,
    `  "ambiguousOrHiddenIngredients": ["vague ingredients whose allergen sourcing/process is unclear, e.g. 'natural flavors', 'vegetable oil', 'spices', 'lecithin', 'processing aids'"],`,
    `  "hasSufficientInfo": true | false,`,
    `  "insufficientInfoReason": "Null if hasSufficientInfo is true; otherwise a clear 1-sentence reason why the user should contact the company or restaurant."`,
    `}`,
    ``,
    `STRICT RULES for "hasSufficientInfo":`,
    `- Set "hasSufficientInfo" to FALSE if:`,
    `  1. The full ingredients list is not visible, cut off, blurry, or missing.`,
    `  2. There is no clear allergen warning / 'Contains' / shared-line statement.`,
    `  3. Any ingredient is ambiguous or could hide allergens from sourcing/processing (e.g. 'natural flavors', 'spices', 'vegetable oil', 'lecithin', 'mono- and diglycerides', 'modified starch') and the label doesn't clarify its source.`,
    `  4. The product cannot be clearly identified.`,
    `  5. It is a prepared dish and the recipe, cooking oil, flour blend, or shared fryer/kitchen use is not fully known.`,
    `- Set "hasSufficientInfo" to TRUE ONLY when the complete ingredient list AND allergen information are clearly readable with no hidden/ambiguous sourcing gaps.`,
    `- For a prepared dish, never assume it is safe: infer likely ingredients, name the allergens they commonly carry, and recommend confirming with the restaurant or kitchen.`,
  ].join('\n');

  let geminiError = geminiApiKey ? 'not tried' : 'not configured';
  if (geminiApiKey) {
    try {
      const rawText = await callGemini({
        apiKey: geminiApiKey,
        model: geminiModel,
        prompt,
        mimeType,
        rawBase64,
      });
      const report = normalizeReport(rawText);
      if (report) {
        return res.status(200).json({ ok: true, provider: 'gemini', report });
      }
      geminiError = 'Gemini returned an unreadable report';
    } catch (error) {
      geminiError =
        error instanceof Error ? error.message : 'Gemini analysis failed';
      console.error('Gemini photo analysis failed, trying OpenRouter:', error);
    }
  }

  let openRouterError = openRouterApiKey ? 'not tried' : 'not configured';
  if (openRouterApiKey) {
    try {
      const rawText = await callOpenRouter({
        apiKey: openRouterApiKey,
        model: openRouterModel,
        prompt,
        mimeType,
        rawBase64,
      });
      const report = normalizeReport(rawText);
      if (report) {
        return res
          .status(200)
          .json({ ok: true, provider: 'openrouter', report });
      }
      openRouterError = 'OpenRouter returned an unreadable report';
    } catch (error) {
      openRouterError =
        error instanceof Error ? error.message : 'OpenRouter analysis failed';
      console.error('OpenRouter photo analysis failed:', error);
    }
  }

  return res.status(502).json({
    error: `AI analysis failed. Gemini: ${geminiError}. OpenRouter: ${openRouterError}. Please try again.`,
  });
}
