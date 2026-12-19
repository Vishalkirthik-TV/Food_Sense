import type {
  AllergenMatch,
  Conflict,
  EvidenceItem,
  ScanPayload,
  UserProfilePayload,
  ValidationResult,
} from './types';

type AllergenFamily = {
  family: string;
  label: string;
  keywords: string[];
};

const ALLERGEN_FAMILIES: AllergenFamily[] = [
  {
    family: 'milk',
    label: 'milk',
    keywords: [
      'milk',
      'dairy',
      'whey',
      'casein',
      'caseinate',
      'lactose',
      'butter',
      'cream',
      'cheese',
      'yogurt',
      'yoghurt',
      'ghee',
      'paneer',
      'curd',
      'lactalbumin',
    ],
  },
  {
    family: 'egg',
    label: 'egg',
    keywords: ['egg', 'eggs', 'albumin', 'ovalbumin', 'lysozyme', 'mayonnaise'],
  },
  {
    family: 'peanut',
    label: 'peanut',
    keywords: ['peanut', 'peanuts', 'arachis', 'groundnut'],
  },
  {
    family: 'tree-nuts',
    label: 'tree nuts',
    keywords: [
      'almond',
      'cashew',
      'walnut',
      'pistachio',
      'hazelnut',
      'pecan',
      'macadamia',
      'brazil nut',
      'pine nut',
      'chestnut',
      'praline',
    ],
  },
  {
    family: 'wheat',
    label: 'wheat',
    keywords: [
      'wheat',
      'semolina',
      'durum',
      'spelt',
      'barley',
      'rye',
      'malt',
      'gluten',
      'triticale',
    ],
  },
  {
    family: 'soy',
    label: 'soy',
    keywords: ['soy', 'soya', 'soybean', 'tofu', 'edamame', 'tempeh', 'miso'],
  },
  {
    family: 'fish',
    label: 'fish',
    keywords: [
      'fish',
      'cod',
      'salmon',
      'tuna',
      'anchovy',
      'sardine',
      'tilapia',
      'halibut',
      'mackerel',
    ],
  },
  {
    family: 'shellfish',
    label: 'shellfish',
    keywords: [
      'shrimp',
      'prawn',
      'crab',
      'lobster',
      'crayfish',
      'crustacean',
      'shellfish',
    ],
  },
  {
    family: 'molluscs',
    label: 'molluscs',
    keywords: [
      'clam',
      'mussel',
      'oyster',
      'squid',
      'octopus',
      'scallop',
      'snail',
      'mollusc',
    ],
  },
  { family: 'sesame', label: 'sesame', keywords: ['sesame', 'tahini', 'benne'] },
  { family: 'mustard', label: 'mustard', keywords: ['mustard'] },
  { family: 'celery', label: 'celery', keywords: ['celery', 'celeriac'] },
  { family: 'lupin', label: 'lupin', keywords: ['lupin', 'lupine'] },
  {
    family: 'sulphites',
    label: 'sulphites',
    keywords: ['sulphite', 'sulfite', 'sulfur dioxide', 'sulphur dioxide'],
  },
  { family: 'corn', label: 'corn', keywords: ['corn', 'maize'] },
  { family: 'coconut', label: 'coconut', keywords: ['coconut'] },
];

const normalize = (value: string): string =>
  value
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function containsAlias(text: string, alias: string): boolean {
  const normalizedText = normalize(text);
  const normalizedAlias = normalize(alias);
  if (!normalizedAlias) return false;
  const pattern = new RegExp(
    `(^|[^a-z0-9])${escapeRegExp(normalizedAlias)}([^a-z0-9]|$)`,
    'gi'
  );
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(normalizedText)) !== null) {
    const index = match.index + (match[1]?.length || 0);
    const before = normalizedText.slice(Math.max(0, index - 34), index);
    const after = normalizedText.slice(
      index + normalizedAlias.length,
      index + normalizedAlias.length + 16
    );
    // "no milk", "does not contain milk", "without milk", "milk-free"
    const negatedBefore =
      /\b(no|not|without|free from|does not contain|contains no|non|never)[\s-]*$/.test(
        before
      );
    const negatedAfter = /^[\s-]*(free|not detected|absent|none)/.test(after);
    if (!negatedBefore && !negatedAfter) return true;
  }
  return false;
}

function familyForAllergy(allergy: string): AllergenFamily | undefined {
  const norm = normalize(allergy);
  return ALLERGEN_FAMILIES.find(
    (family) =>
      normalize(family.label) === norm ||
      family.keywords.some((keyword) => normalize(keyword) === norm) ||
      norm.includes(normalize(family.label)) ||
      normalize(family.label).includes(norm)
  );
}

function aliasesForAllergy(allergy: string): string[] {
  const family = familyForAllergy(allergy);
  const aliases = new Set<string>([normalize(allergy)]);
  if (family) {
    aliases.add(normalize(family.label));
    family.keywords.forEach((keyword) => aliases.add(normalize(keyword)));
  }
  return Array.from(aliases).filter(Boolean);
}

export type TextChunk = { text: string; source: string };

export function findAllergenMatches(
  chunks: TextChunk[],
  userAllergies: string[]
): AllergenMatch[] {
  const results: AllergenMatch[] = [];
  const seen = new Set<string>();

  for (const allergy of userAllergies) {
    const aliases = aliasesForAllergy(allergy);
    const family = familyForAllergy(allergy);
    for (const chunk of chunks) {
      if (!chunk.text) continue;
      for (const alias of aliases) {
        if (!containsAlias(chunk.text, alias)) continue;
        const key = `${normalize(allergy)}|${alias}`;
        if (seen.has(key)) break;
        seen.add(key);
        results.push({
          allergen: allergy,
          family: family?.family || normalize(allergy),
          foundIn: alias,
          source: chunk.source,
        });
        break;
      }
    }
  }
  return results;
}

function looksLikeAllergen(value: string, userAllergies: string[]): boolean {
  const tokens = [
    ...ALLERGEN_FAMILIES.flatMap((family) => [family.label, ...family.keywords]),
    ...userAllergies,
  ];
  return tokens.some((token) => containsAlias(value, token));
}

function uniqueStrings(values: Array<string | undefined | null>): string[] {  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!value) continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function extractStatements(text: string): {
  declared: string[];
  mayContain: string[];
} {
  const declared: string[] = [];
  const mayContain: string[] = [];
  const normalized = text.replace(/\s+/g, ' ');
  const containsRe = /\bcontains?\s*[:\-]?\s*([^.\n]{2,160})/gi;
  const allergenLabelRe =
    /\ballergens?\s*(?:information)?\s*:\s*([^.\n]{2,160})/gi;
  const mayRe = /\b(?:may|might)\s+contain\s*[:\-]?\s*([^.\n]{2,160})/gi;

  const pushParts = (target: string[], tail: string) => {
    tail
      .split(/,|;|\band\b/i)
      .map((part) => normalize(part))
      .filter((part) => part.length > 1)
      .forEach((part) => target.push(part));
  };

  for (const match of normalized.matchAll(containsRe)) {
    pushParts(declared, match[1] || '');
  }
  for (const match of normalized.matchAll(allergenLabelRe)) {
    pushParts(declared, match[1] || '');
  }
  for (const match of normalized.matchAll(mayRe)) {
    pushParts(mayContain, match[1] || '');
  }
  if (
    /shared (?:equipment|lines?|facility)|made in a (?:factory|facility)|processed (?:in|on)/i.test(
      normalized
    )
  ) {
    mayContain.push('shared equipment or facility');
  }

  return {
    declared: uniqueStrings(declared).slice(0, 25),
    mayContain: uniqueStrings(mayContain).slice(0, 25),
  };
}

export function validateEvidence(
  scan: ScanPayload,
  profile: UserProfilePayload,
  evidence: EvidenceItem[]
): ValidationResult {
  const userAllergies = uniqueStrings(profile.allergies || []);
  const offEvidence = evidence.filter((item) => item.source === 'openfoodfacts');
  const webEvidence = evidence.filter((item) => item.source === 'tavily');
  const deepEvidence = evidence.filter((item) => item.source === 'firecrawl');

  const ingredientTexts: TextChunk[] = [];
  if (scan.ingredients?.length) {
    ingredientTexts.push({
      text: scan.ingredients.join(', '),
      source: 'scanned label ingredients',
    });
  }
  if (scan.preview) {
    ingredientTexts.push({ text: scan.preview, source: 'scanned label text' });
  }

  const declaredAllergens: string[] = [...(scan.productAllergens || [])];
  const mayContain: string[] = [];

  for (const item of offEvidence) {
    const facts = item.facts || {};
    const ingredients = typeof facts.ingredientsText === 'string'
      ? facts.ingredientsText
      : '';
    if (ingredients) {
      ingredientTexts.push({
        text: ingredients,
        source: 'Open Food Facts ingredients',
      });
    }
    if (Array.isArray(facts.allergensTags)) {
      declaredAllergens.push(...facts.allergensTags.map(String));
    }
    if (Array.isArray(facts.tracesTags)) {
      mayContain.push(...facts.tracesTags.map(String));
    }
  }

  for (const item of deepEvidence) {
    const facts = item.facts || {};
    if (Array.isArray(facts.ingredients)) {
      ingredientTexts.push({
        text: facts.ingredients.map(String).join(', '),
        source: 'Firecrawl ingredients',
      });
    }
    if (Array.isArray(facts.declaredAllergens)) {
      declaredAllergens.push(...facts.declaredAllergens.map(String));
    }
    if (Array.isArray(facts.mayContain)) {
      mayContain.push(...facts.mayContain.map(String));
    }
  }

  const webChunks: TextChunk[] = webEvidence.map((item) => ({
    text: `${item.title}. ${item.snippet}`,
    source: `web: ${item.title}`.slice(0, 120),
  }));
  const deepChunks: TextChunk[] = deepEvidence.map((item) => ({
    text: item.snippet,
    source: 'Firecrawl deep research',
  }));

  for (const chunk of [...webChunks, ...deepChunks]) {
    const statements = extractStatements(chunk.text);
    declaredAllergens.push(
      ...statements.declared.filter((value) =>
        looksLikeAllergen(value, userAllergies)
      )
    );
    mayContain.push(
      ...statements.mayContain.filter(
        (value) =>
          value === 'shared equipment or facility' ||
          looksLikeAllergen(value, userAllergies)
      )
    );
  }

  const declared = uniqueStrings(declaredAllergens);
  const traces = uniqueStrings(mayContain);

  const matches = findAllergenMatches(
    [
      ...ingredientTexts,
      ...webChunks,
      ...deepChunks,
      ...(declared.length
        ? [{ text: declared.join(', '), source: 'declared allergen list' }]
        : []),
      ...(traces.length
        ? [{ text: traces.join(', '), source: '"may contain" statement' }]
        : []),
    ],
    userAllergies
  );

  const conflicts: Conflict[] = [];
  const ingredientSources = [...ingredientTexts, ...webChunks, ...deepChunks];

  for (const allergy of userAllergies) {
    const aliases = aliasesForAllergy(allergy);
    const inIngredients = ingredientSources.some((chunk) =>
      aliases.some((alias) => containsAlias(chunk.text, alias))
    );
    const inDeclared = declared.some((value) =>
      aliases.some((alias) => containsAlias(value, alias))
    );
    if (inIngredients && !inDeclared) {
      conflicts.push({
        severity: 'warning',
        message: `${allergy} appears in the ingredient/evidence text but is not in the declared allergen list.`,
        sources: ['label / research evidence', 'declared allergens'],
      });
    }

    const saysFreeFrom = [...webChunks, ...deepChunks].some((chunk) =>
      aliases.some((alias) =>
        new RegExp(
          `(free from|does not contain|contains no|without)\\s+[^.]{0,30}${escapeRegExp(
            alias
          )}`,
          'i'
        ).test(normalize(chunk.text))
      )
    );
    if (inDeclared && saysFreeFrom) {
      conflicts.push({
        severity: 'critical',
        message: `Sources disagree about ${allergy}: it is declared on one source but described as "free from" in another.`,
        sources: ['declared allergens', 'web research'],
      });
    }

    const inTraces = traces.some((value) =>
      aliases.some((alias) => containsAlias(value, alias))
    );
    if (inTraces) {
      conflicts.push({
        severity: 'info',
        message: `"May contain" / shared-facility warning mentions ${allergy}.`,
        sources: ['traces / may contain'],
      });
    }
  }

  const uncertainties: string[] = [];
  if (userAllergies.length === 0) {
    uncertainties.push('No allergy profile was provided, so nothing can be matched.');
  }
  if (offEvidence.length === 0) {
    uncertainties.push('No Open Food Facts product record was found.');
  }
  if (ingredientTexts.length === 0) {
    uncertainties.push('No ingredient list was available.');
  }
  if (webEvidence.length === 0 && deepEvidence.length === 0) {
    uncertainties.push('No web or deep-research evidence was collected.');
  }
  if (conflicts.some((conflict) => conflict.severity === 'critical')) {
    uncertainties.push('Sources give conflicting allergen information.');
  }
  if (traces.length > 0) {
    uncertainties.push('"May contain" / shared-facility warnings are present.');
  }
  if (declared.length === 0) {
    uncertainties.push('No declared allergen statement was readable.');
  }

  let evidenceQuality = 15;
  if (offEvidence.length > 0) evidenceQuality += 30;
  if (ingredientTexts.length > 0) evidenceQuality += 15;
  if (declared.length > 0) evidenceQuality += 10;
  evidenceQuality += Math.min(16, webEvidence.length * 8);
  if (deepEvidence.length > 0) evidenceQuality += 12;
  evidenceQuality -= conflicts.filter((c) => c.severity === 'critical').length * 20;
  evidenceQuality -= Math.min(
    16,
    conflicts.filter((c) => c.severity === 'warning').length * 8
  );
  if (traces.length > 0) evidenceQuality -= 10;
  evidenceQuality = Math.max(0, Math.min(100, evidenceQuality));

  const verdict: ValidationResult['verdict'] =
    matches.length > 0
      ? 'avoid'
      : conflicts.some((conflict) => conflict.severity === 'critical') ||
          evidenceQuality < 45 ||
          traces.length > 0 ||
          userAllergies.length === 0
        ? 'insufficient'
        : declared.length > 0
          ? 'caution'
          : 'no-match';

  const confidence: ValidationResult['confidence'] =
    evidenceQuality >= 75 && !conflicts.some((c) => c.severity === 'critical')
      ? 'high'
      : evidenceQuality >= 50
        ? 'medium'
        : 'low';

  return {
    matches,
    declaredAllergens: declared,
    mayContain: traces,
    conflicts,
    uncertainties: uniqueStrings(uncertainties),
    verdict,
    confidence,
    evidenceQuality,
  };
}
