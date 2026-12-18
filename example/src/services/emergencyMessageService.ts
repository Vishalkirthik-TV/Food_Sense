import { normalizeBaseUrl } from './manufacturerCallService';

const MARKETPLACE_PATTERN =
  /\b(amazon(?:\.[a-z]{2,3}(?:\.[a-z]{2})?)?|flipkart|walmart|target|ebay|bigbasket|zepto|blinkit|instacart|kroger|etsy|aliexpress|meesho|jiomart|dmart|shopify)\b/gi;

/**
 * Product labels scraped from marketplaces can look like
 * "Amazon.in Crispy Moong Dal Samosa". The emergency SMS should name the
 * food, never a shop or a link.
 */
function cleanProductLabel(value: string): string {
  return value
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\bwww\.\S+/gi, ' ')
    .replace(
      /\b[a-z0-9-]+\.(?:com|in|org|net|io|co|uk|de|ca|au)\b/gi,
      ' '
    )
    .replace(MARKETPLACE_PATTERN, ' ')
    .replace(/^[\s\-–|·:,]+|[\s\-–|·:,]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function buildEmergencyMessage(input: {
  productName?: string;
  brand?: string;
  senderName?: string;
}): string {
  const product =
    cleanProductLabel(input.productName || '') || 'a scanned food';
  const brand = cleanProductLabel(input.brand || '');
  const label =
    brand && !product.toLowerCase().includes(brand.toLowerCase())
      ? `${brand} ${product}`
      : product;
  const sender = (input.senderName || '').trim();
  const opening = sender
    ? `Emergency: ${sender} may have`
    : 'Emergency: I may have';
  const prefix = `${opening} had an allergic reaction to `;
  const suffix = '. Please call now.';
  // Keep it to a single SMS segment.
  const maxLabel = Math.max(20, 158 - prefix.length - suffix.length);
  const shortLabel =
    label.length > maxLabel
      ? `${label.slice(0, maxLabel - 1).trimEnd()}…`
      : label;
  return `${prefix}${shortLabel}${suffix}`;
}

export async function sendEmergencySms(input: {
  apiBaseUrl: string;
  to: string;
  message: string;
  productName?: string;
  brand?: string;
}): Promise<{ sid?: string; message: string }> {
  const base = normalizeBaseUrl(input.apiBaseUrl);
  if (!base) {
    throw new Error(
      'The app is not connected to a backend. Set the API URL in your profile settings.'
    );
  }

  const response = await fetch(`${base}/api/email/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      channel: 'sms',
      to: input.to,
      message: input.message,
      productName: input.productName,
      brand: input.brand,
    }),
  });

  const data: any = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      typeof data?.error === 'string' && data.error.trim()
        ? data.error.trim()
        : `Could not send the emergency message (HTTP ${response.status}).`
    );
  }

  return {
    sid: typeof data?.sid === 'string' ? data.sid : undefined,
    message:
      typeof data?.message === 'string' ? data.message : input.message,
  };
}
