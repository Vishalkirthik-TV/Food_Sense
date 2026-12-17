import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getVapiConfig, handlePreflight } from '../lib/vapi';

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;

  const config = getVapiConfig();
  return res.status(200).json({
    ok: true,
    provider: 'vapi',
    configured: config.configured,
    callerNumber: config.callerNumber,
    missingEnv: [
      ...(!config.privateKey ? ['VAPI_PRIVATE_API_KEY'] : []),
      ...(!config.phoneNumberId ? ['VAPI_PHONE_NUMBER_ID'] : []),
    ],
  });
}
