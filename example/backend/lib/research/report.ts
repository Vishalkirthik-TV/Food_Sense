import type {
  EvidenceItem,
  ReportBody,
  ReportSource,
  ResearchReport,
  ScanPayload,
  UserProfilePayload,
  ValidationResult,
} from './types';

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

const asText = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback;

function parseJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function numberedEvidence(
  evidence: EvidenceItem[]
): Array<{ id: number; item: EvidenceItem }> {
  const seen = new Set<string>();
  const entries: Array<{ id: number; item: EvidenceItem }> = [];
  for (const item of evidence) {
    const key = (item.url || item.title).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ id: entries.length + 1, item });
  }
  return entries.slice(0, 20);
}

export function toSources(evidence: EvidenceItem[]): ReportSource[] {
  return numberedEvidence(evidence).map(({ id, item }) => ({
    id,
    title: item.title,
    url: item.url,
    source: item.source,
  }));
}

function evidenceDigest(evidence: EvidenceItem[]): string {
  return numberedEvidence(evidence)
    .map(({ id, item }) => {
      const where = item.url ? ` (${item.url})` : '';
      return `[${id}] ${item.source.toUpperCase()}: ${item.title}${where}\n${item.snippet.slice(0, 500)}`;
    })
    .join('\n\n');
}

export function buildPrompt(
  scan: ScanPayload,
  profile: UserProfilePayload,
  validation: ValidationResult,
  evidence: EvidenceItem[]
): string {
  const allergies = cleanList(profile.allergies);
  const sources = toSources(evidence);
  return [
    `You are FoodSense, a food-allergy safety assistant. Write a detailed, personalized report from the evidence below. Always address the user as "you". Respond with ONLY a valid JSON object - no markdown fences, no commentary.`,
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
    `- Scan risk level: ${scan.riskLevel || 'unknown'}`,
    `- Allergens matching the user's profile: ${cleanList(scan.allergens).join(', ') || 'none detected'}`,
    `- Allergens declared by the product: ${cleanList(scan.productAllergens).join(', ') || 'not available'}`,
    `- Ingredients: ${cleanList(scan.ingredients, 60).join(', ') || 'not available'}`,
    ...(scan.preview ? [`- Raw detected text: ${scan.preview.slice(0, 1200)}`] : []),
    ``,
    `RESEARCH EVIDENCE (cite as [n]):`,
    evidenceDigest(evidence) || 'No external evidence was collected.',
    ``,
    `CROSS-VALIDATION RESULT:`,
    `- Verdict: ${validation.verdict}`,
    `- Confidence: ${validation.confidence} (evidence quality ${validation.evidenceQuality}/100)`,
    `- Allergen matches: ${
      validation.matches
        .map((m) => `${m.allergen} (${m.foundIn}, ${m.source})`)
        .join('; ') || 'none'
    }`,
    `- Declared allergens: ${validation.declaredAllergens.join(', ') || 'none'}`,
    `- May contain / traces: ${validation.mayContain.join(', ') || 'none'}`,
    `- Conflicts: ${validation.conflicts.map((c) => c.message).join(' | ') || 'none'}`,
    `- Uncertainties: ${validation.uncertainties.join(' | ') || 'none'}`,
    ``,
    `CRITICAL RULES:`,
    `- NEVER say the product is safe, definitely safe, or safe to eat. The only allowed verdicts are avoid, caution, insufficient evidence, or no match found.`,
    `- If the verdict is "insufficient", the first thing you say is that there is not enough reliable evidence to clear this product.`,
    `- If the verdict is "avoid", state clearly that it matches the user's allergens and should be avoided.`,
    `- If the verdict is "no-match", say no match was found but that this is not proof of safety.`,
    `- Cite sources inline as [1], [2] using the numbered evidence above. Do not invent sources.`,
    `- Do not invent ingredients, brands, or medical facts.`,
    `- Mention conflicts and uncertainty explicitly when they exist.`,
    ``,
    `Return ONLY this exact JSON shape (all keys required):`,
    `{`,
    `  "productSummary": "2-4 sentences: what this product is, the verdict, and how strong the evidence is.",`,
    `  "detailedRiskAssessment": "Which ingredients/allergens matter for this user and why. Cite sources. Mention cross-contamination and hidden sourcing risks.",`,
    `  "alternativeProducts": ["3-5 safer alternative types or brands, each with a short reason"],`,
    `  "nutritionalConsiderations": "What nutrients the user may miss by avoiding this product and how to replace them.",`,
    `  "safetyRecommendations": ["4-6 specific, actionable recommendations"],`,
    `  "emergencyPreparedness": "Symptoms to watch for given the user's allergies and what to do if accidentally consumed.",`,
    `  "shoppingTips": ["3-5 label-reading tips"],`,
    `  "restaurantGuidance": "Specific questions to ask staff when eating out.",`,
    `  "followUpActions": ["3-5 concrete next steps"]`,
    `}`,
    ``,
    `Available sources: ${sources.map((s) => `[${s.id}] ${s.title}`).join(' ')}`,
  ].join('\n');
}

async function callGemini(prompt: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured');
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(35_000),
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json',
        },
      }),
    }
  );
  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      data?.error?.message || `Gemini returned HTTP ${response.status}`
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

async function callOpenRouter(prompt: string): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not configured');
  // openrouter/free routes to free, multimodal-capable models and filters by
  // the capabilities each request needs (image understanding included).
  const model = process.env.OPENROUTER_MODEL?.trim() || 'openrouter/free';
  const response = await fetch(
    'https://openrouter.ai/api/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://foodsense.app',
        'X-Title': 'FoodSense',
      },
      signal: AbortSignal.timeout(35_000),
      body: JSON.stringify({
        model,
        temperature: 0.25,
        max_tokens: 4000,
        messages: [
          {
            role: 'system',
            content:
              'You are a careful food-allergy safety assistant. Never declare food safe. Reply with JSON only.',
          },
          { role: 'user', content: prompt },
        ],
      }),
    }
  );
  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      data?.error?.message || `OpenRouter returned HTTP ${response.status}`
    );
  }
  const text: string = data?.choices?.[0]?.message?.content || '';
  if (!text.trim()) throw new Error('OpenRouter returned an empty response');
  return text;
}

const sanitizeText = (value: string): string =>
  value
    .replace(/\b(definitely|certainly|100%|completely)\s+safe\b/gi, 'not confirmed safe')
    .replace(/\bis safe to eat\b/gi, 'cannot be confirmed safe')
    .replace(/\bthis (product|food) is safe\b/gi, 'this product cannot be confirmed safe');

const sanitizeList = (values: string[]): string[] =>
  values.map(sanitizeText);

function normalizeBody(parsed: Record<string, unknown>): ReportBody | null {
  const productSummary = asText(parsed.productSummary, '');
  const detailedRiskAssessment = asText(parsed.detailedRiskAssessment, '');
  if (!productSummary || !detailedRiskAssessment) return null;
  return {
    productSummary: sanitizeText(productSummary),
    detailedRiskAssessment: sanitizeText(detailedRiskAssessment),
    alternativeProducts: sanitizeList(cleanList(parsed.alternativeProducts, 8)),
    nutritionalConsiderations: sanitizeText(
      asText(
        parsed.nutritionalConsiderations,
        'Keep a balanced diet by replacing the avoided food with other protein, fiber, and micronutrient sources.'
      )
    ),
    safetyRecommendations: sanitizeList(
      cleanList(parsed.safetyRecommendations, 8)
    ),
    emergencyPreparedness: sanitizeText(
      asText(
        parsed.emergencyPreparedness,
        'If you accidentally eat this product, watch for hives, swelling, vomiting, or trouble breathing. Use prescribed emergency medication and call emergency services for severe symptoms.'
      )
    ),
    shoppingTips: sanitizeList(cleanList(parsed.shoppingTips, 8)),
    restaurantGuidance: sanitizeText(
      asText(
        parsed.restaurantGuidance,
        'Tell staff about your allergies and ask about shared equipment and hidden ingredients.'
      )
    ),
    followUpActions: sanitizeList(cleanList(parsed.followUpActions, 8)),
  };
}

function verdictSentence(
  verdict: ValidationResult['verdict'],
  product: string,
  allergyLabel: string
): string {
  switch (verdict) {
    case 'avoid':
      return `${product} matched ${allergyLabel} in the available evidence. Treat it as unsafe for you and avoid it.`;
    case 'insufficient':
      return `There is not enough reliable evidence to clear ${product}. Do not assume the product is cleared.`;
    case 'caution':
      return `${product} did not match your allergens, but it declares other allergens. Check the label before eating.`;
    default:
      return `No match to ${allergyLabel} was found in the available evidence for ${product}. That does not clear the product.`;
  }
}

export function buildRuleBody(
  scan: ScanPayload,
  profile: UserProfilePayload,
  validation: ValidationResult,
  evidence: EvidenceItem[]
): ReportBody {
  const allergies = cleanList(profile.allergies);
  const allergyLabel = allergies.length ? allergies.join(', ') : 'your allergy profile';
  const product = (scan.product || '').trim() || 'This product';
  const brand = (scan.brand || '').trim();
  const matchLines = Array.from(
    new Set(
      validation.matches.map(
        (match) => `${match.allergen} found as "${match.foundIn}" (${match.source})`
      )
    )
  );
  const sources = toSources(evidence);

  return {
    productSummary: `${product}${brand ? ` by ${brand}` : ''}. ${verdictSentence(
      validation.verdict,
      product,
      allergyLabel
    )} Evidence quality: ${validation.evidenceQuality}/100 (${
      validation.confidence
    } confidence). ${sources.length} external source${
      sources.length === 1 ? '' : 's'
    } checked.`,
    detailedRiskAssessment: [
      matchLines.length
        ? `Allergen matches: ${matchLines.join('; ')}.`
        : 'No allergen match was found in the readable evidence.',
      validation.declaredAllergens.length
        ? `Declared allergens: ${validation.declaredAllergens.join(', ')}.`
        : 'No declared allergen statement was readable.',
      validation.mayContain.length
        ? `May contain / shared-facility warnings: ${validation.mayContain.join(', ')}.`
        : '',
      validation.conflicts.length
        ? `Conflicts to resolve: ${validation.conflicts
            .map((conflict) => conflict.message)
            .join(' ')}`
        : '',
      'Cross-contact and hidden sourcing (flavors, oils, processing aids) can still hide an allergen even when the label looks clean.',
    ]
      .filter(Boolean)
      .join(' '),
    alternativeProducts: [
      `Choose a product with a complete ingredient list and no "may contain" warning for ${allergyLabel}.`,
      'Prefer products with a clear "Contains" statement and a manufacturer contact on the package.',
      'If you must avoid multiple allergens, use a certified allergen-free line where possible.',
    ],
    nutritionalConsiderations:
      'Replacing this product may reduce your intake of some nutrients. Balance it with other protein, fiber, and micronutrient sources, and ask a dietitian if you avoid entire food groups.',
    safetyRecommendations: [
      `Read the full label every time - recipes and suppliers change.`,
      `Avoid the product if it lists or may contain ${allergyLabel}.`,
      'Carry your prescribed emergency medication and know how to use it.',
      'Contact the manufacturer if ingredient sourcing is unclear.',
      'Do not eat food during or after a reaction without medical advice.',
    ],
    emergencyPreparedness:
      'Watch for hives, face or throat swelling, vomiting, stomach pain, wheezing, or trouble breathing. Use prescribed emergency medication immediately and call emergency services for severe symptoms.',
    shoppingTips: [
      'Check both the ingredient list and the "Contains"/"May contain" statements.',
      'Be cautious with bakery, deli, and bulk-bin items that share equipment.',
      'Photograph the label so you can compare it later.',
      'When in doubt, choose a product with fewer ambiguous ingredients.',
    ],
    restaurantGuidance:
      'Tell staff about your allergies, ask which dishes share fryers or prep surfaces, and ask them to check the ingredient labels they use. Speak to a manager if they cannot answer.',
    followUpActions: [
      'Save this scan and show it to your allergist if needed.',
      'Call or email the manufacturer to confirm ambiguous ingredients.',
      'Update your emergency contacts and action plan.',
      'Re-check the product label before your next purchase.',
    ],
  };
}

export async function synthesizeReport(
  scan: ScanPayload,
  profile: UserProfilePayload,
  validation: ValidationResult,
  evidence: EvidenceItem[]
): Promise<ResearchReport> {
  const prompt = buildPrompt(scan, profile, validation, evidence);
  const sources = toSources(evidence);

  let body: ReportBody | null = null;
  let llm: ResearchReport['llm'] = 'rules';

  try {
    const parsed = parseJson(await callGemini(prompt));
    if (parsed) body = normalizeBody(parsed);
    if (body) llm = 'gemini';
  } catch (error) {
    console.error('Gemini report generation failed:', error);
  }

  if (!body) {
    try {
      const parsed = parseJson(await callOpenRouter(prompt));
      if (parsed) body = normalizeBody(parsed);
      if (body) llm = 'openrouter';
    } catch (error) {
      console.error('OpenRouter report generation failed:', error);
    }
  }

  if (!body) {
    body = buildRuleBody(scan, profile, validation, evidence);
    llm = 'rules';
  }

  return {
    ...body,
    format: llm === 'rules' ? 'fallback' : 'ai',
    generatedAt: new Date().toISOString(),
    verdict: validation.verdict,
    confidence: validation.confidence,
    sources,
    conflicts: validation.conflicts.map((conflict) => conflict.message),
    uncertainties: validation.uncertainties,
    llm,
  };
}
