import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkAuth, handlePreflight } from '../../lib/vapi';

type SendEmailBody = {
  to: string;
  replyTo?: string;
  callerName?: string;
  productName: string;
  brand?: string;
  barcode?: string;
  allergens?: string[];
  listedIngredients?: string[];
  extraNotes?: string;
  subject?: string;
  body?: string;
};

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!checkAuth(req, res)) return;

  const resendKey = process.env.RESEND_API_KEY?.trim() || '';
  const fromAddress =
    process.env.EMAIL_FROM?.trim() ||
    'FoodSense Allergen Alert <onboarding@resend.dev>';

  if (!resendKey) {
    return res.status(501).json({
      configured: false,
      error:
        'RESEND_API_KEY is not configured in Vercel environment variables yet.',
    });
  }

  const body = (req.body || {}) as SendEmailBody;
  const to = (body.to || '').trim();
  if (!isValidEmail(to)) {
    return res.status(400).json({
      error: 'Please enter a valid company email address.',
    });
  }

  const caller = body.callerName?.trim() || 'A concerned consumer';
  const productName = body.productName?.trim() || 'Food Product';
  const productLabel = body.brand?.trim()
    ? `${productName} (${body.brand.trim()})`
    : productName;
  const allergens = Array.isArray(body.allergens) && body.allergens.length > 0
    ? body.allergens
    : ['potential hidden allergens'];

  const subject =
    body.subject?.trim() ||
    `Allergen Sourcing & Labeling Inquiry — ${productLabel}`;

  const textBody =
    body.body?.trim() ||
    [
      `Hello ${body.brand?.trim() || 'Consumer Affairs'} Team,`,
      ``,
      `I am writing regarding "${productLabel}"${body.barcode ? ` (Barcode: ${body.barcode})` : ''}.`,
      ``,
      `Allergen(s) of concern: ${allergens.join(', ')}.`,
      ``,
      `Could you please verify and confirm:`,
      `1. Are any ingredients sourced from, derived from, or processed using ${allergens.join(', ')} (including hidden sub-ingredients such as natural flavors, oils, spices, lecithin, or processing aids)?`,
      `2. Is this product manufactured on shared lines or equipment that also process ${allergens.join(', ')}?`,
      `3. If present or used during processing, could Quality Assurance review adding or clarifying this on the label?`,
      ...(body.listedIngredients && body.listedIngredients.length > 0
        ? [
            ``,
            `Ingredients listed on package: ${body.listedIngredients.slice(0, 20).join(', ')}`,
          ]
        : []),
      ...(body.extraNotes?.trim()
        ? [``, `Additional notes: ${body.extraNotes.trim()}`]
        : []),
      ``,
      `Thank you for your help with food allergy safety.`,
      ``,
      `Best regards,`,
      caller,
    ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #202B24; line-height: 1.6; max-width: 600px;">
      <p style="white-space: pre-line;">${escapeHtml(textBody)}</p>
      <hr style="border: none; border-top: 1px solid #E5E4DB; margin: 20px 0;" />
      <p style="font-size: 12px; color: #59665E;">Sent via FoodSense Allergen Safety Reporter</p>
    </div>
  `.trim();

  const payload: Record<string, unknown> = {
    from: fromAddress,
    to: [to],
    subject,
    text: textBody,
    html: htmlBody,
  };
  if (body.replyTo && isValidEmail(body.replyTo)) {
    payload.reply_to = body.replyTo.trim();
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error:
          data?.message ||
          data?.error ||
          `Email provider returned HTTP ${response.status}`,
      });
    }

    return res.status(200).json({
      ok: true,
      id: data?.id || null,
      to,
      subject,
    });
  } catch (error) {
    return res.status(502).json({
      error:
        error instanceof Error ? error.message : 'Failed to send email',
    });
  }
}
