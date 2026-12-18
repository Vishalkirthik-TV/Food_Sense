import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getVapiConfig, handlePreflight } from '../lib/vapi';

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;

  const config = getVapiConfig();
  const authMissingEnv = [
    ...(!process.env.MONGODB_URI?.trim() ? ['MONGODB_URI'] : []),
    ...(!process.env.JWT_SECRET?.trim() ? ['JWT_SECRET'] : []),
  ];

  return res.status(200).json({
    ok: true,
    provider: 'vapi',
    configured: config.configured,
    authConfigured: authMissingEnv.length === 0,
    callerNumber: config.callerNumber,
    research: {
      gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
      openFoodFacts: true,
      tavily: Boolean(process.env.TAVILY_API_KEY?.trim()),
      firecrawl: Boolean(process.env.FIRECRAWL_API_KEY?.trim()),
      openRouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
      mongoCache: Boolean(process.env.MONGODB_URI?.trim()),
    },
    missingEnv: [
      ...(!config.privateKey ? ['VAPI_PRIVATE_API_KEY'] : []),
      ...(!config.phoneNumberId ? ['VAPI_PHONE_NUMBER_ID'] : []),
      ...authMissingEnv,
    ],
  });
}
