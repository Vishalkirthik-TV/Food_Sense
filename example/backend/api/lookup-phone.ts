import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkAuth, handlePreflight } from '../lib/vapi';

type LookupResult = {
  found: boolean;
  phone: string | null;
  displayPhone: string | null;
  source: string | null;
  email: string | null;
  emailSource: string | null;
  website: string | null;
  brand: string;
};

function cleanPhoneCandidate(
  raw: string
): { e164: string; display: string } | null {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');

  // US/Canada 11-digit starting with 1
  if (digits.length === 11 && digits.startsWith('1')) {
    return {
      e164: `+${digits}`,
      display: `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`,
    };
  }
  // US/Canada 10-digit toll-free or standard
  if (
    digits.length === 10 &&
    /^(800|888|877|866|855|844|833|[2-9]\d{2})/.test(digits) &&
    !trimmed.startsWith('+91')
  ) {
    return {
      e164: `+1${digits}`,
      display: `+1 (${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`,
    };
  }
  // India toll-free 1800-xxx-xxxx
  if (
    digits.startsWith('1800') &&
    (digits.length === 10 || digits.length === 11 || digits.length === 12)
  ) {
    return {
      e164: `+91${digits}`,
      display: trimmed,
    };
  }
  // Explicit international E.164 (+XX...)
  if (trimmed.startsWith('+') && digits.length >= 10 && digits.length <= 15) {
    return {
      e164: `+${digits}`,
      display: trimmed,
    };
  }
  return null;
}

function extractPhonesFromHtml(
  html: string
): Array<{ e164: string; display: string; score: number }> {
  const results: Array<{ e164: string; display: string; score: number }> = [];
  const seen = new Set<string>();

  // First extract tel: links from raw HTML before stripping tags
  const telRegex = /href=["']tel:([+\d\s().-]{8,22})["']/gi;
  let telMatch: RegExpExecArray | null;
  while ((telMatch = telRegex.exec(html)) !== null) {
    const cleaned = cleanPhoneCandidate(telMatch[1]);
    if (!cleaned || seen.has(cleaned.e164)) continue;
    if (/(\d)\1{6,}|55501\d{2}|1234567/.test(cleaned.e164)) continue;
    seen.add(cleaned.e164);
    let score = 6;
    if (/^\+1(800|888|877|866|855|844|833)/.test(cleaned.e164)) score += 5;
    if (/^\+911800/.test(cleaned.e164)) score += 5;
    results.push({ ...cleaned, score });
  }

  // Strip scripts, styles, and HTML tags for text scanning
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ');

  const textPatterns = [
    // US/Canada toll-free
    /\b(?:\+?1[\s.-]?)?\(?(?:800|888|877|866|855|844|833)\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
    // India toll-free
    /\b1800[\s.-]?\d{2,4}[\s.-]?\d{3,4}(?:[\s.-]?\d{3,4})?\b/g,
    // International +XX formats
    /\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g,
    // Standard US phone with area code
    /\b(?:\+?1[\s.-])?\([2-9]\d{2}\)[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
  ];

  for (const regex of textPatterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const cleaned = cleanPhoneCandidate(match[0]);
      if (!cleaned || seen.has(cleaned.e164)) continue;
      if (/(\d)\1{6,}|55501\d{2}|1234567/.test(cleaned.e164)) continue;
      seen.add(cleaned.e164);

      // Boost score if nearby words mention customer care / consumer / support / toll-free
      const contextStart = Math.max(0, match.index - 80);
      const contextEnd = Math.min(text.length, match.index + match[0].length + 80);
      const context = text.slice(contextStart, contextEnd).toLowerCase();

      let score = 1;
      if (/^\+1(800|888|877|866|855|844|833)/.test(cleaned.e164)) score += 5;
      if (/^\+911800/.test(cleaned.e164)) score += 5;
      if (/(customer|consumer|care|support|toll[\s-]?free|helpline|contact|call us)/.test(context)) {
        score += 4;
      }
      results.push({ ...cleaned, score });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}

function extractEmailsFromHtml(
  html: string
): Array<{ email: string; score: number }> {
  const results: Array<{ email: string; score: number }> = [];
  const seen = new Set<string>();

  const isJunkEmail = (email: string): boolean => {
    const lower = email.toLowerCase();
    if (
      /(noreply|no-reply|donotreply|example\.com|test\.com|sentry|wixpress|cloudflare|duckduckgo|google\.com|facebook\.com|instagram\.com|twitter\.com|schema\.org|w3\.org)/i.test(
        lower
      )
    ) {
      return true;
    }
    if (/\.(png|jpg|jpeg|gif|svg|webp|css|js)$/i.test(lower)) return true;
    return false;
  };

  const scoreEmail = (email: string, isMailto: boolean): number => {
    let score = isMailto ? 5 : 1;
    const local = email.split('@')[0].toLowerCase();
    if (
      /(care|consumer|customer|support|help|feedback|contact|info|hello|service|quality|allergy|foodsafety|wecare)/.test(
        local
      )
    ) {
      score += 6;
    }
    if (/(press|media|investor|career|jobs|hr|legal|privacy|dmca)/.test(local)) {
      score -= 4;
    }
    return score;
  };

  // 1. mailto: links first
  const mailtoRegex = /href=["']mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})["'?]/gi;
  let m: RegExpExecArray | null;
  while ((m = mailtoRegex.exec(html)) !== null) {
    const email = m[1].trim().toLowerCase();
    if (seen.has(email) || isJunkEmail(email)) continue;
    seen.add(email);
    results.push({ email, score: scoreEmail(email, true) });
  }

  // 2. Plain-text emails in stripped text
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const emailRegex = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
  while ((m = emailRegex.exec(text)) !== null) {
    const email = m[0].trim().toLowerCase();
    if (seen.has(email) || isJunkEmail(email)) continue;
    seen.add(email);
    results.push({ email, score: scoreEmail(email, false) });
  }

  return results.sort((a, b) => b.score - a.score);
}

async function fetchTextWithTimeout(
  url: string,
  timeoutMs = 4000
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/json',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) return null;
    const text = await res.text();
    return text.slice(0, 300_000);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function scrapeWebsiteForContact(
  baseUrl: string,
  brand: string
): Promise<Partial<LookupResult>> {
  const found: Partial<LookupResult> = {};
  try {
    const normalizedBase = baseUrl.replace(/\/+$/, '');
    const host = new URL(normalizedBase).hostname.replace(/^www\./, '');
    const candidates = [
      `${normalizedBase}/contact-us`,
      `${normalizedBase}/contact`,
      normalizedBase,
    ];

    for (const url of candidates) {
      const html = await fetchTextWithTimeout(url, 3200);
      if (!html) continue;

      if (!found.phone) {
        const phones = extractPhonesFromHtml(html);
        if (phones.length > 0) {
          found.phone = phones[0].e164;
          found.displayPhone = phones[0].display;
          found.source = `Scraped from ${host}`;
          found.website = url;
        }
      }
      if (!found.email) {
        const emails = extractEmailsFromHtml(html);
        if (emails.length > 0) {
          found.email = emails[0].email;
          found.emailSource = `Scraped from ${host}`;
          if (!found.website) found.website = url;
        }
      }
      if (found.phone && found.email) break;
    }
  } catch {
    // Ignore invalid URLs
  }
  return found;
}

async function lookupViaGooglePlaces(
  brand: string
): Promise<LookupResult | null> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const res = await fetch(
      'https://places.googleapis.com/v1/places:searchText',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'places.displayName,places.internationalPhoneNumber,places.nationalPhoneNumber,places.websiteUri',
        },
        body: JSON.stringify({
          textQuery: `${brand} customer service consumer affairs`,
          maxResultCount: 3,
        }),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const place = (data?.places || []).find(
      (p: any) => p.internationalPhoneNumber || p.nationalPhoneNumber
    );
    if (!place) return null;
    const raw = place.internationalPhoneNumber || place.nationalPhoneNumber;
    const cleaned = cleanPhoneCandidate(raw);
    if (!cleaned) return null;
    return {
      found: true,
      phone: cleaned.e164,
      displayPhone: cleaned.display,
      source: 'Google Places',
      email: null,
      emailSource: null,
      website: place.websiteUri || null,
      brand,
    };
  } catch {
    return null;
  }
}

async function lookupViaOpenFoodFactsSite(
  barcode: string,
  brand: string
): Promise<Partial<LookupResult>> {
  if (!barcode) return {};
  const jsonText = await fetchTextWithTimeout(
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=link,brands,brand_owner`,
    3500
  );
  if (!jsonText) return {};

  try {
    const data = JSON.parse(jsonText);
    const link: string | undefined = data?.product?.link;
    if (!link || !/^https?:\/\//i.test(link)) return {};
    return await scrapeWebsiteForContact(link, brand);
  } catch {
    return {};
  }
}

function extractDuckDuckGoResultUrls(html: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const regex = /uddg=([^&"']+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    try {
      const decoded = decodeURIComponent(match[1]);
      if (
        /^https?:\/\//i.test(decoded) &&
        !/(facebook|instagram|twitter|x\.com|youtube|linkedin|wikipedia|amazon|flipkart|walmart)/i.test(
          decoded
        ) &&
        !seen.has(decoded)
      ) {
        seen.add(decoded);
        urls.push(decoded);
        if (urls.length >= 3) break;
      }
    } catch {
      // Ignore malformed redirect URLs
    }
  }
  return urls;
}

async function lookupViaDuckDuckGoScrape(
  brand: string
): Promise<Partial<LookupResult>> {
  const found: Partial<LookupResult> = {};
  const query = encodeURIComponent(
    `${brand} customer care email phone number contact`
  );
  const html = await fetchTextWithTimeout(
    `https://html.duckduckgo.com/html/?q=${query}`,
    4500
  );
  if (!html) return found;

  // 1. Check search result snippets directly
  const snippetPhones = extractPhonesFromHtml(html);
  if (snippetPhones.length > 0) {
    found.phone = snippetPhones[0].e164;
    found.displayPhone = snippetPhones[0].display;
    found.source = 'Scraped from web search';
  }
  const snippetEmails = extractEmailsFromHtml(html);
  if (snippetEmails.length > 0) {
    found.email = snippetEmails[0].email;
    found.emailSource = 'Scraped from web search';
  }
  if (found.phone && found.email) return found;

  // 2. Follow top 2 search result pages and scrape them for phone & email
  const resultUrls = extractDuckDuckGoResultUrls(html);
  for (const url of resultUrls.slice(0, 2)) {
    const pageHtml = await fetchTextWithTimeout(url, 3200);
    if (!pageHtml) continue;
    let host = 'company website';
    try {
      host = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      // fallback
    }

    if (!found.phone) {
      const pagePhones = extractPhonesFromHtml(pageHtml);
      if (pagePhones.length > 0) {
        found.phone = pagePhones[0].e164;
        found.displayPhone = pagePhones[0].display;
        found.source = `Scraped from ${host}`;
        found.website = url;
      }
    }
    if (!found.email) {
      const pageEmails = extractEmailsFromHtml(pageHtml);
      if (pageEmails.length > 0) {
        found.email = pageEmails[0].email;
        found.emailSource = `Scraped from ${host}`;
        if (!found.website) found.website = url;
      }
    }
    if (found.phone && found.email) break;
  }

  return found;
}

async function lookupViaWikipediaOfficialSite(
  brand: string
): Promise<Partial<LookupResult>> {
  try {
    const searchJson = await fetchTextWithTimeout(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        `${brand} company`
      )}&srlimit=1&format=json`,
      3000
    );
    if (!searchJson) return {};
    const searchData = JSON.parse(searchJson);
    const title: string | undefined = searchData?.query?.search?.[0]?.title;
    if (!title) return {};

    const extJson = await fetchTextWithTimeout(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        title
      )}&prop=extlinks&ellimit=10&format=json`,
      3000
    );
    if (!extJson) return {};
    const extData = JSON.parse(extJson);
    const pages = extData?.query?.pages || {};
    const firstPage: any = Object.values(pages)[0];
    const links: Array<{ '*': string }> = firstPage?.extlinks || [];

    const official = links
      .map((l) => l['*'])
      .find(
        (u) =>
          typeof u === 'string' &&
          /^https?:\/\//i.test(u) &&
          !/(wikipedia|wikimedia|wikidata|web\.archive|facebook|twitter|instagram|youtube|linkedin|sec\.gov|bloomberg|reuters)/i.test(
            u
          )
      );
    if (!official) return {};

    return await scrapeWebsiteForContact(official, brand);
  } catch {
    return {};
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!checkAuth(req, res)) return;

  const brand = String(req.query.brand || '').trim();
  const product = String(req.query.product || '').trim();
  const barcode = String(req.query.barcode || '').trim();

  const searchName =
    brand &&
    brand.toLowerCase() !== 'unknown' &&
    brand.toLowerCase() !== 'unknown brand'
      ? brand.split(',')[0].trim()
      : product;

  const merged: LookupResult = {
    found: false,
    phone: null,
    displayPhone: null,
    source: null,
    email: null,
    emailSource: null,
    website: null,
    brand: searchName,
  };

  if (!searchName) {
    return res.status(200).json(merged);
  }

  const mergeInto = (partial: Partial<LookupResult> | null) => {
    if (!partial) return;
    if (!merged.phone && partial.phone) {
      merged.phone = partial.phone;
      merged.displayPhone = partial.displayPhone || partial.phone;
      merged.source = partial.source || 'Scraped online';
    }
    if (!merged.email && partial.email) {
      merged.email = partial.email;
      merged.emailSource = partial.emailSource || 'Scraped online';
    }
    if (!merged.website && partial.website) {
      merged.website = partial.website;
    }
    merged.found = Boolean(merged.phone || merged.email);
  };

  // 1. Optional Google Places API
  mergeInto(await lookupViaGooglePlaces(searchName));
  if (merged.phone && merged.email) return res.status(200).json(merged);

  // 2. Scrape manufacturer website from Open Food Facts link
  mergeInto(await lookupViaOpenFoodFactsSite(barcode, searchName));
  if (merged.phone && merged.email) return res.status(200).json(merged);

  // 3. Scrape live web search snippets + follow top contact pages
  mergeInto(await lookupViaDuckDuckGoScrape(searchName));
  if (merged.phone && merged.email) return res.status(200).json(merged);

  // 4. Discover official company site via Wikipedia external links & scrape contact pages
  mergeInto(await lookupViaWikipediaOfficialSite(searchName));

  return res.status(200).json(merged);
}
