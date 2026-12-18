# FoodSense Vapi + Twilio Backend (Vercel Functions)

Serverless backend for placing outbound AI voice calls to food manufacturers via **Vapi** using your imported **Twilio** number (`+1 337 426 5432`), with live transcript polling, mid-call **Type-to-Guide**, and instant **Interrupt & Take Over** (`transfer`).

## 1. Import Your Twilio Number into Vapi
1. Log in to [Vapi Dashboard](https://dashboard.vapi.ai).
2. Go to **Phone Numbers → Import Twilio**.
3. Enter:
   - **Twilio Phone Number:** `+13374265432`
   - **Twilio Account SID:** from [Twilio Console](https://console.twilio.com)
   - **Twilio Auth Token:** from [Twilio Console](https://console.twilio.com)
4. Copy the generated **Phone Number ID** (UUID) from Vapi.
5. Go to **Vapi Dashboard → API Keys** and copy your **Private API Key**.

## 2. Deploy to Vercel
From this `backend/` folder:

```bash
npx vercel --prod
```

Or connect your repository in the Vercel Dashboard with **Root Directory** set to `backend`.

## 3. Add Environment Variables in Vercel
In your Vercel Project → **Settings → Environment Variables**, add:

| Variable | Required | Value |
| :--- | :---: | :--- |
| `VAPI_PRIVATE_API_KEY` | Yes | Your Vapi Private API Key |
| `VAPI_PHONE_NUMBER_ID` | Yes | UUID of your imported `+13374265432` number in Vapi |
| `TWILIO_CALLER_NUMBER` | Optional | `+13374265432` |
| `VAPI_MODEL_PROVIDER` | Optional | `openai` (default) |
| `VAPI_MODEL_NAME` | Optional | `gpt-4o-mini` (default — lowest cost on \$5 credit) |
| `VAPI_VOICE_PROVIDER` | Optional | `openai` (default) |
| `VAPI_VOICE_ID` | Optional | `alloy` (default) |
| `API_ACCESS_TOKEN` | Optional | Shared secret if you want to lock down endpoints |

> **Tip for Twilio Trial accounts:** If your Twilio account is still on trial, verify any phone numbers you want to dial (including your own phone for takeover testing) under **Twilio Console → Phone Numbers → Verified Caller IDs**.

## 4. Connect the Mobile App
Copy your deployed Vercel URL (e.g. `https://your-backend.vercel.app`) and either:
- Paste it directly inside the **Call Manufacturer → Backend Settings** card in the app, **or**
- Set `EXPO_PUBLIC_CALL_API_BASE_URL=https://your-backend.vercel.app` in your Expo `.env`.

## Endpoints
- `GET /api/health` — Verifies Vapi env vars are configured.
- `POST /api/calls/start` — Starts an outbound Vapi call with allergen report prompt & `monitorPlan`.
- `GET /api/calls/:id` — Returns live status, transcript messages, `controlUrl`, and summary.
- `POST /api/calls/:id/control` — Executes `guide` (`add-message`), `say`, `takeover` (`transfer` to your phone), or `end` (`end-call`).
- `POST /api/detailed-report?action=research-start` — Creates a research job for a scan + allergy profile and returns its `jobId`.
- `GET /api/detailed-report?id=:jobId` — Advances the job one step and returns real-time stage progress, collected evidence, validation and (when finished) the report.
- `POST /api/detailed-report` — Direct one-shot Gemini report (legacy path used by older clients).
- `POST /api/recommendations` — Finds alternate products with Firecrawl web search (+ optional Gemini ranking) and stores them per user/scan.
- `GET /api/recommendations?scanId=:id` — Returns the stored alternate products for a scan.
- `POST /api/email/send` — Sends a manufacturer email, or an emergency SMS when `channel` is `"sms"` (Twilio).

## Research pipeline

The detailed-report flow is a staged job so the mobile UI can show real-time progress:

1. **Open Food Facts** – structured product, ingredient and allergen/trace data.
2. **Tavily** – web research with citations.
3. **Firecrawl Agent** – deep investigation of official statements, shared-line warnings and recalls.
4. **Cross-validation** – ingredient/allergen matching against the user's profile, conflict and uncertainty detection.
5. **AI report** – Gemini first, OpenRouter free multimodal models as fallback, then a rule-based report that never declares food safe when evidence is insufficient.

Each source's evidence is cached in MongoDB (`researchEvidenceCache`) keyed by barcode/product, and job progress is stored in `researchJobs`, so retries resume instead of repeating requests. Missing `TAVILY_API_KEY` / `FIRECRAWL_API_KEY` / `OPENROUTER_API_KEY` degrade gracefully: that source is skipped and the report notes the lower evidence quality.
