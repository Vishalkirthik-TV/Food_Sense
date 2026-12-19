export type ScanPayload = {
  type?: 'ingredients' | 'barcode';
  product?: string;
  brand?: string;
  barcode?: string;
  riskLevel?: 'high' | 'medium' | 'low' | 'unknown';
  allergens?: string[];
  productAllergens?: string[];
  ingredients?: string[];
  preview?: string;
};

export type UserProfilePayload = {
  allergies?: string[];
  age?: string;
  gender?: string;
  bloodGroup?: string;
};

export type EvidenceSource = 'openfoodfacts' | 'tavily' | 'firecrawl';

export type EvidenceItem = {
  id: string;
  source: EvidenceSource;
  title: string;
  url?: string;
  snippet: string;
  facts?: Record<string, unknown>;
  fetchedAt: string;
  cached?: boolean;
};

export type Conflict = {
  severity: 'info' | 'warning' | 'critical';
  message: string;
  sources: string[];
};

export type AllergenMatch = {
  allergen: string;
  family: string;
  foundIn: string;
  source: string;
};

export type Verdict = 'avoid' | 'caution' | 'insufficient' | 'no-match';

export type ValidationResult = {
  matches: AllergenMatch[];
  declaredAllergens: string[];
  mayContain: string[];
  conflicts: Conflict[];
  uncertainties: string[];
  verdict: Verdict;
  confidence: 'high' | 'medium' | 'low';
  evidenceQuality: number;
};

export type StageKey =
  | 'openfoodfacts'
  | 'tavily'
  | 'firecrawl'
  | 'validate'
  | 'synthesize';

export type StageStatus =
  | 'pending'
  | 'active'
  | 'done'
  | 'skipped'
  | 'failed';

export type Stage = {
  key: StageKey;
  label: string;
  status: StageStatus;
  detail?: string;
  startedAt?: string;
  finishedAt?: string;
};

export type ReportSource = {
  id: number;
  title: string;
  url?: string;
  source: string;
};

export type ReportBody = {
  productSummary: string;
  detailedRiskAssessment: string;
  alternativeProducts: string[];
  nutritionalConsiderations: string;
  safetyRecommendations: string[];
  emergencyPreparedness: string;
  shoppingTips: string[];
  restaurantGuidance: string;
  followUpActions: string[];
};

export type ResearchReport = ReportBody & {
  format: 'ai' | 'fallback';
  generatedAt: string;
  verdict: Verdict;
  confidence: ValidationResult['confidence'];
  sources: ReportSource[];
  conflicts: string[];
  uncertainties: string[];
  llm?: 'gemini' | 'openrouter' | 'rules';
};

export type ResearchJob = {
  publicId: string;
  status: 'running' | 'complete' | 'error';
  stages: Stage[];
  scan: ScanPayload;
  profile: UserProfilePayload;
  evidence: EvidenceItem[];
  validation?: ValidationResult;
  report?: ResearchReport;
  error?: string;
  meta?: Record<string, string>;
  createdAt: Date;
  updatedAt: Date;
  lockUntil?: Date;
};

export type ResearchSnapshot = {
  ok: true;
  jobId: string;
  status: ResearchJob['status'];
  stages: Stage[];
  evidence: {
    count: number;
    sourceCounts: Record<string, number>;
    items: Array<{ source: string; title: string; url?: string }>;
  };
  matches: string[];
  conflicts: Conflict[];
  uncertainties: string[];
  validation?: Pick<ValidationResult, 'verdict' | 'confidence' | 'evidenceQuality'>;
  report?: ResearchReport;
  error?: string;
  busy?: boolean;
};

export class ResearchConfigError extends Error {}
