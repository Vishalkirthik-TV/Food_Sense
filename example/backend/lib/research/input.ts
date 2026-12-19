import type { ScanPayload, UserProfilePayload } from './types';

const cleanStrings = (
  values: unknown,
  max: number,
  maxLength: number
): string[] => {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(
      values
        .map((value) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean)
        .map((value) => value.slice(0, maxLength))
    )
  ).slice(0, max);
};

export function sanitizeResearchScan(raw: unknown): ScanPayload {
  const scan = (raw || {}) as ScanPayload;
  return {
    type: scan.type === 'barcode' ? 'barcode' : 'ingredients',
    product:
      typeof scan.product === 'string'
        ? scan.product.trim().slice(0, 200)
        : '',
    brand:
      typeof scan.brand === 'string' ? scan.brand.trim().slice(0, 120) : '',
    barcode:
      typeof scan.barcode === 'string'
        ? scan.barcode.trim().slice(0, 80)
        : '',
    riskLevel:
      scan.riskLevel === 'high' ||
      scan.riskLevel === 'medium' ||
      scan.riskLevel === 'low'
        ? scan.riskLevel
        : 'unknown',
    allergens: cleanStrings(scan.allergens, 20, 80),
    productAllergens: cleanStrings(scan.productAllergens, 30, 80),
    ingredients: cleanStrings(scan.ingredients, 60, 160),
    preview:
      typeof scan.preview === 'string' ? scan.preview.slice(0, 2000) : '',
  };
}

export function sanitizeResearchProfile(raw: unknown): UserProfilePayload {
  const profile = (raw || {}) as UserProfilePayload;
  return {
    allergies: cleanStrings(profile.allergies, 20, 80),
    age:
      typeof profile.age === 'string' ? profile.age.trim().slice(0, 10) : '',
    gender:
      typeof profile.gender === 'string'
        ? profile.gender.trim().slice(0, 40)
        : '',
    bloodGroup:
      typeof profile.bloodGroup === 'string'
        ? profile.bloodGroup.trim().slice(0, 10)
        : '',
  };
}

export function hasResearchScanInfo(scan: ScanPayload): boolean {
  return (
    !!scan.product ||
    !!scan.barcode ||
    (scan.ingredients?.length || 0) > 0 ||
    (scan.allergens?.length || 0) > 0 ||
    !!scan.preview
  );
}
