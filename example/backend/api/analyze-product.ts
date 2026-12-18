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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!checkAuth(req, res)) return;

  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

  if (!geminiApiKey) {
    return res.status(500).json({
      error:
        'GEMINI_API_KEY is not set in Vercel environment variables. Add it in Vercel Settings -> Environment Variables.',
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

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: rawBase64,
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

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error:
          data?.error?.message ||
          `Gemini API returned HTTP ${response.status}`,
      });
    }

    const rawText: string =
      data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!rawText) {
      return res
        .status(502)
        .json({ error: 'Gemini returned an empty response.' });
    }

    const cleanedJson = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const parsed = JSON.parse(cleanedJson) as Partial<GeminiProductReport>;

    const report: GeminiProductReport = {
      productName: parsed.productName?.trim() || 'Scanned Product',
      brand: parsed.brand?.trim() || '',
      summary:
        parsed.summary?.trim() ||
        'Analyzed the product photo. Please review the ingredient and allergen details below.',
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

    return res.status(200).json({ ok: true, report });
  } catch (error) {
    return res.status(502).json({
      error:
        error instanceof Error
          ? error.message
          : 'Failed to analyze product photo with Gemini',
    });
  }
}
