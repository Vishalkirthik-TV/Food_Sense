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

type SendMessageBody = SendEmailBody & {
  channel?: 'email' | 'sms';
  /** SMS text. Built from the product when omitted. */
  message?: string;
};

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function isValidE164(phone: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test(phone.trim());
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function productLabel(productName?: string, brand?: string): string {
  const product = (productName || '').trim() || 'a scanned food product';
  const brandName = (brand || '').trim();
  if (!brandName) return product;
  return product.toLowerCase().includes(brandName.toLowerCase())
    ? product
    : `${brandName} ${product}`;
}

async function handleSms(
  body: SendMessageBody,
  res: VercelResponse
): Promise<VercelResponse> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim() || '';
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim() || '';
  const messagingServiceSid =
    process.env.TWILIO_MESSAGING_SERVICE_SID?.trim() || '';
  const fromNumber =
    process.env.TWILIO_SMS_FROM?.trim() ||
    process.env.TWILIO_CALLER_NUMBER?.trim() ||
    '';

  if (!accountSid || !authToken || (!messagingServiceSid && !fromNumber)) {
    return res.status(501).json({
      configured: false,
      error:
        'Twilio SMS is not configured. Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_SMS_FROM (or TWILIO_MESSAGING_SERVICE_SID) in Vercel environment variables.',
    });
  }

  const to = (body.to || '').trim();
  if (!isValidE164(to)) {
    return res.status(400).json({
      error:
        'The trusted contact number must be in international format, e.g. +919876543210.',
    });
  }

  const message = (
    body.message?.trim() ||
    `Emergency: possible allergic reaction to ${productLabel(
      body.productName,
      body.brand
    )}. Please call now.`
  ).slice(0, 320);
  if (!message) {
    return res.status(400).json({ error: 'Message text is required.' });
  }

  const form = new URLSearchParams();
  form.set('To', to);
  if (messagingServiceSid) {
    form.set('MessagingServiceSid', messagingServiceSid);
  } else {
    form.set('From', fromNumber);
  }
  form.set('Body', message);

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
        accountSid
      )}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(
            `${accountSid}:${authToken}`
          ).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(20_000),
      }
    );
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      return res.status(response.status).json({
        error:
          data?.message ||
          data?.error ||
          `SMS provider returned HTTP ${response.status}`,
      });
    }
    return res.status(200).json({
      ok: true,
      sid: data?.sid || null,
      status: data?.status || 'queued',
      to,
      message,
    });
  } catch (error) {
    return res.status(502).json({
      error: error instanceof Error ? error.message : 'Failed to send SMS',
    });
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!checkAuth(req, res)) return;

  const body = (req.body || {}) as SendMessageBody;
  if (body.channel === 'sms') {
    return handleSms(body, res);
  }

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

  const to = (body.to || '').trim();
  if (!isValidEmail(to)) {
    return res.status(400).json({
      error: 'Please enter a valid company email address.',
    });
  }

  const caller = body.callerName?.trim() || 'A concerned consumer';
  const productName = body.productName?.trim() || 'Food Product';
  const label = productLabel(productName, body.brand);
  const allergens = Array.isArray(body.allergens) && body.allergens.length > 0
    ? body.allergens
    : ['potential hidden allergens'];

  const subject =
    body.subject?.trim() ||
    `Allergen Sourcing & Labeling Inquiry — ${label}`;

  const textBody =
    body.body?.trim() ||
    [
      `Hello ${body.brand?.trim() || 'Consumer Affairs'} Team,`,
      ``,
      `I am writing regarding "${label}"${body.barcode ? ` (Barcode: ${body.barcode})` : ''}.`,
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
