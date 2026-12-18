import { normalizeBaseUrl } from './manufacturerCallService';

export type ReportSource = {
  id: number;
  title: string;
  url?: string;
  source: string;
};

export type DetailedReport = {
  format: 'ai' | 'fallback';
  productSummary: string;
  detailedRiskAssessment: string;
  alternativeProducts: string[];
  nutritionalConsiderations: string;
  safetyRecommendations: string[];
  emergencyPreparedness: string;
  shoppingTips: string[];
  restaurantGuidance: string;
  followUpActions: string[];
  generatedAt: string;
  verdict?: 'avoid' | 'caution' | 'insufficient' | 'no-match';
  confidence?: 'high' | 'medium' | 'low';
  sources?: ReportSource[];
  conflicts?: string[];
  uncertainties?: string[];
  llm?: string;
};

export type DetailedReportScan = {
  type: 'ingredients' | 'barcode';
  product?: string;
  brand?: string;
  barcode?: string;
  riskLevel: 'high' | 'medium' | 'low' | 'unknown';
  allergens: string[];
  productAllergens?: string[];
  ingredients?: string[];
  preview?: string;
};

export type DetailedReportUserProfile = {
  allergies: string[];
  age?: string;
  gender?: string;
  bloodGroup?: string;
};

type DetailedReportRequest = {
  apiBaseUrl: string;
  scan: DetailedReportScan;
  profile: DetailedReportUserProfile;
};

export class DetailedReportError extends Error {}

const asText = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback;

const asList = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
};

const VERDICTS = ['avoid', 'caution', 'insufficient', 'no-match'] as const;
const CONFIDENCES = ['high', 'medium', 'low'] as const;

function normalizeSources(value: unknown): ReportSource[] {
  if (!Array.isArray(value)) return [];
  return value
    .flatMap((item, index): ReportSource[] => {
      if (!item || typeof item !== 'object') return [];
      const source = item as Record<string, unknown>;
      const title =
        typeof source.title === 'string' && source.title.trim()
          ? source.title.trim()
          : `Source ${index + 1}`;
      const rawUrl =
        typeof source.url === 'string' ? source.url.trim() : '';
      return [
        {
          id: typeof source.id === 'number' ? source.id : index + 1,
          title,
          url: /^https?:\/\//i.test(rawUrl) ? rawUrl : undefined,
          source:
            typeof source.source === 'string' && source.source.trim()
              ? source.source.trim()
              : 'research',
        },
      ];
    })
    .slice(0, 20);
}

function normalizeReport(payload: any): DetailedReport {
  const raw =
    payload?.report && typeof payload.report === 'object' ? payload.report : {};
  const verdict = VERDICTS.includes(raw.verdict) ? raw.verdict : undefined;
  const confidence = CONFIDENCES.includes(raw.confidence)
    ? raw.confidence
    : undefined;
  const report: DetailedReport = {
    format: raw.format === 'ai' ? 'ai' : 'fallback',
    productSummary: asText(raw.productSummary, ''),
    detailedRiskAssessment: asText(raw.detailedRiskAssessment, ''),
    alternativeProducts: asList(raw.alternativeProducts),
    nutritionalConsiderations: asText(raw.nutritionalConsiderations, ''),
    safetyRecommendations: asList(raw.safetyRecommendations),
    emergencyPreparedness: asText(raw.emergencyPreparedness, ''),
    shoppingTips: asList(raw.shoppingTips),
    restaurantGuidance: asText(raw.restaurantGuidance, ''),
    followUpActions: asList(raw.followUpActions),
    generatedAt: asText(raw.generatedAt, new Date().toISOString()),
    verdict,
    confidence,
    sources: normalizeSources(raw.sources),
    conflicts: asList(raw.conflicts),
    uncertainties: asList(raw.uncertainties),
    llm: typeof raw.llm === 'string' ? raw.llm : undefined,
  };

  if (
    !report.productSummary &&
    !report.detailedRiskAssessment &&
    report.alternativeProducts.length === 0 &&
    report.safetyRecommendations.length === 0
  ) {
    throw new DetailedReportError('The report came back empty. Try again.');
  }
  return report;
}

export async function requestDetailedReport(
  { apiBaseUrl, scan, profile }: DetailedReportRequest,
  signal: AbortSignal
): Promise<DetailedReport> {
  const base = normalizeBaseUrl(apiBaseUrl);
  if (!base) {
    throw new DetailedReportError(
      'No report backend is configured. Set the API base URL in your profile settings.'
    );
  }

  let response: Response;
  try {
    response = await fetch(`${base}/api/detailed-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        scan: {
          type: scan.type,
          product: scan.product?.trim().slice(0, 200) ?? '',
          brand: scan.brand?.trim().slice(0, 120) ?? '',
          barcode: scan.barcode?.trim().slice(0, 80) ?? '',
          riskLevel: scan.riskLevel,
          allergens: scan.allergens.map((a) => a.trim().slice(0, 80)).filter(Boolean).slice(0, 20),
          productAllergens: (scan.productAllergens || [])
            .map((a) => a.trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 30),
          ingredients: (scan.ingredients || [])
            .map((i) => i.trim().slice(0, 160))
            .filter(Boolean)
            .slice(0, 60),
          preview: scan.preview?.slice(0, 2000) ?? '',
        },
        userProfile: {
          allergies: profile.allergies
            .map((a) => a.trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 20),
          age: profile.age?.trim().slice(0, 10) ?? '',
          gender: profile.gender?.trim().slice(0, 40) ?? '',
          bloodGroup: profile.bloodGroup?.trim().slice(0, 10) ?? '',
        },
      }),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new DetailedReportError(
      'Could not reach the report service. Check your connection and try again.'
    );
  }

  const payload: any = await response.json().catch(() => null);
  if (!response.ok) {
    throw new DetailedReportError(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : `Report service returned HTTP ${response.status}.`
    );
  }

  return normalizeReport(payload);
}

// ---- Research pipeline (Tavily + Firecrawl + Open Food Facts + LLM) ----

export type ResearchStageStatus =
  | 'pending'
  | 'active'
  | 'done'
  | 'skipped'
  | 'failed';

export type ResearchStage = {
  key: string;
  label: string;
  status: ResearchStageStatus;
  detail?: string;
};

export type ResearchConflict = {
  severity: 'info' | 'warning' | 'critical';
  message: string;
  sources: string[];
};

export type ResearchProgress = {
  jobId?: string;
  status: 'running' | 'complete' | 'error';
  stages: ResearchStage[];
  evidenceCount: number;
  sourceCounts: Record<string, number>;
  matches: string[];
  conflicts: ResearchConflict[];
  uncertainties: string[];
  validation?: {
    verdict: 'avoid' | 'caution' | 'insufficient' | 'no-match';
    confidence: 'high' | 'medium' | 'low';
    evidenceQuality: number;
  };
  reportReady: boolean;
};

type ResearchSnapshotPayload = {
  ok?: boolean;
  jobId?: string;
  status?: 'running' | 'complete' | 'error';
  stages?: ResearchStage[];
  evidence?: { count?: number; sourceCounts?: Record<string, number> };
  matches?: string[];
  conflicts?: ResearchConflict[];
  uncertainties?: string[];
  validation?: ResearchProgress['validation'];
  report?: any;
  error?: string;
  busy?: boolean;
};

function toProgress(snapshot: ResearchSnapshotPayload): ResearchProgress {
  return {
    jobId: snapshot.jobId,
    status: snapshot.status || 'running',
    stages: Array.isArray(snapshot.stages) ? snapshot.stages : [],
    evidenceCount: snapshot.evidence?.count || 0,
    sourceCounts: snapshot.evidence?.sourceCounts || {},
    matches: Array.isArray(snapshot.matches) ? snapshot.matches : [],
    conflicts: Array.isArray(snapshot.conflicts) ? snapshot.conflicts : [],
    uncertainties: Array.isArray(snapshot.uncertainties)
      ? snapshot.uncertainties
      : [],
    validation: snapshot.validation,
    reportReady: !!snapshot.report,
  };
}

function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function readJson(
  response: Response
): Promise<Record<string, unknown> | null> {
  return response.json().catch(() => null);
}

type RunResearchReportOptions = DetailedReportRequest & {
  signal: AbortSignal;
  onProgress?: (progress: ResearchProgress) => void;
  /** Continue polling an unfinished job instead of starting a new one. */
  resumeJobId?: string;
};

export async function runResearchReport({
  apiBaseUrl,
  scan,
  profile,
  signal,
  onProgress,
  resumeJobId,
}: RunResearchReportOptions): Promise<DetailedReport> {
  const base = normalizeBaseUrl(apiBaseUrl);
  if (!base) {
    throw new DetailedReportError(
      'No report backend is configured. Set the API base URL in your profile settings.'
    );
  }

  let jobId = resumeJobId;
  if (!jobId) {
    let startResponse: Response;
    try {
      startResponse = await fetch(`${base}/api/detailed-report?action=research-start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          scan: {
            type: scan.type,
            product: scan.product?.trim().slice(0, 200) ?? '',
            brand: scan.brand?.trim().slice(0, 120) ?? '',
            barcode: scan.barcode?.trim().slice(0, 80) ?? '',
            riskLevel: scan.riskLevel,
            allergens: scan.allergens
              .map((a) => a.trim().slice(0, 80))
              .filter(Boolean)
              .slice(0, 20),
            productAllergens: (scan.productAllergens || [])
              .map((a) => a.trim().slice(0, 80))
              .filter(Boolean)
              .slice(0, 30),
            ingredients: (scan.ingredients || [])
              .map((i) => i.trim().slice(0, 160))
              .filter(Boolean)
              .slice(0, 60),
            preview: scan.preview?.slice(0, 2000) ?? '',
          },
          userProfile: {
            allergies: profile.allergies
              .map((a) => a.trim().slice(0, 80))
              .filter(Boolean)
              .slice(0, 20),
            age: profile.age?.trim().slice(0, 10) ?? '',
            gender: profile.gender?.trim().slice(0, 40) ?? '',
            bloodGroup: profile.bloodGroup?.trim().slice(0, 10) ?? '',
          },
        }),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      throw new DetailedReportError(
        'Could not reach the research service. Check your connection and try again.'
      );
    }

    const startPayload = (await readJson(startResponse)) as {
      jobId?: string;
      stages?: ResearchStage[];
      error?: string;
    } | null;

    if (!startResponse.ok || !startPayload?.jobId) {
      throw new DetailedReportError(
        startPayload?.error ||
          `Research service returned HTTP ${startResponse.status}.`
      );
    }

    jobId = startPayload.jobId;
    if (Array.isArray(startPayload.stages)) {
      onProgress?.({
        jobId,
        status: 'running',
        stages: startPayload.stages,
        evidenceCount: 0,
        sourceCounts: {},
        matches: [],
        conflicts: [],
        uncertainties: [],
        reportReady: false,
      });
    }
  }

  const startedAt = Date.now();
  const maxDurationMs = 6 * 60 * 1000;

  for (;;) {
    if (signal.aborted) throw abortError();

    let statusResponse: Response;
    try {
      statusResponse = await fetch(
        `${base}/api/detailed-report?id=${encodeURIComponent(jobId)}`,
        { method: 'GET', signal }
      );
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      throw new DetailedReportError(
        'Lost connection to the research service. Your collected evidence is cached - try again.'
      );
    }

    const snapshot = (await readJson(statusResponse)) as ResearchSnapshotPayload | null;
    if (!statusResponse.ok || !snapshot) {
      throw new DetailedReportError(
        (snapshot as any)?.error ||
          `Research service returned HTTP ${statusResponse.status}.`
      );
    }

    onProgress?.(toProgress(snapshot));

    if (snapshot.status === 'complete' && snapshot.report) {
      return normalizeReport({ report: snapshot.report });
    }
    if (snapshot.status === 'error') {
      throw new DetailedReportError(
        snapshot.error || 'The research job failed. Evidence collected so far is cached.'
      );
    }
    if (Date.now() - startedAt > maxDurationMs) {
      throw new DetailedReportError(
        'Research is taking longer than expected. Try again - cached evidence will be reused.'
      );
    }

    await sleep(snapshot.busy ? 1500 : 700, signal);
  }
}

// ---- Per-user report storage in MongoDB ----

export async function saveDetailedReport(input: {
  apiBaseUrl: string;
  token: string;
  scanId: string;
  report: DetailedReport;
  product?: string;
  barcode?: string;
}): Promise<void> {
  const base = normalizeBaseUrl(input.apiBaseUrl);
  if (!base || !input.token) return;

  let response: Response;
  try {
    response = await fetch(
      `${base}/api/detailed-report?action=save-report`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${input.token}`,
        },
        body: JSON.stringify({
          scanId: input.scanId,
          report: input.report,
          product: input.product,
          barcode: input.barcode,
        }),
      }
    );
  } catch {
    throw new DetailedReportError(
      'Could not reach the server to save the report.'
    );
  }

  if (!response.ok) {
    const payload: any = await response.json().catch(() => null);
    throw new DetailedReportError(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : `Saving the report failed (HTTP ${response.status}).`
    );
  }
}

export async function fetchDetailedReport(input: {
  apiBaseUrl: string;
  token: string;
  scanId: string;
}): Promise<DetailedReport | null> {
  const base = normalizeBaseUrl(input.apiBaseUrl);
  if (!base || !input.token) return null;

  const response = await fetch(
    `${base}/api/detailed-report?action=reports&scanId=${encodeURIComponent(
      input.scanId
    )}`,
    {
      headers: { Authorization: `Bearer ${input.token}` },
    }
  );
  if (response.status === 404) return null;

  const payload: any = await response.json().catch(() => null);
  if (!response.ok) {
    throw new DetailedReportError(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : `Loading the saved report failed (HTTP ${response.status}).`
    );
  }
  if (!payload?.report) return null;
  return normalizeReport({ report: payload.report });
}

export type CloudScanPayload = {
  type: 'ingredients' | 'barcode' | 'food';
  product?: string;
  brand?: string;
  barcode?: string;
  riskLevel: 'high' | 'medium' | 'low' | 'unknown';
  allergens: string[];
  productAllergens?: string[];
  ingredients?: string[];
  preview?: string;
  timestamp?: number;
};

/** Mirrors a local scan into MongoDB so the leaderboard can aggregate it. */
export async function syncScanToCloud(input: {
  apiBaseUrl: string;
  token: string;
  scanId: string;
  scan: CloudScanPayload;
}): Promise<void> {
  const base = normalizeBaseUrl(input.apiBaseUrl);
  if (!base || !input.token) return;

  const response = await fetch(
    `${base}/api/detailed-report?action=save-scan`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.token}`,
      },
      body: JSON.stringify({ scanId: input.scanId, ...input.scan }),
    }
  );
  if (!response.ok) {
    const payload: any = await response.json().catch(() => null);
    throw new DetailedReportError(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : `Syncing the scan failed (HTTP ${response.status}).`
    );
  }
}

/** Backfills a whole local history in one request. */
export async function syncScansToCloud(input: {
  apiBaseUrl: string;
  token: string;
  scans: Array<{ scanId: string; scan: CloudScanPayload }>;
}): Promise<number> {
  const base = normalizeBaseUrl(input.apiBaseUrl);
  if (!base || !input.token || input.scans.length === 0) return 0;

  const response = await fetch(
    `${base}/api/detailed-report?action=save-scans`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.token}`,
      },
      body: JSON.stringify({ scans: input.scans.slice(0, 200) }),
    }
  );
  const payload: any = await response.json().catch(() => null);
  if (!response.ok) {
    throw new DetailedReportError(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : `Syncing scan history failed (HTTP ${response.status}).`
    );
  }
  return typeof payload?.saved === 'number'
    ? payload.saved
    : input.scans.length;
}
