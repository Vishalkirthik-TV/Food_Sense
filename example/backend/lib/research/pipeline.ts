import type { ResearchJob, ResearchSnapshot, Stage, StageKey } from './types';
import {
  buildProductKey,
  cacheEvidence,
  createResearchJob,
  getCachedEvidence,
} from './store';
import {
  collectOpenFoodFacts,
  collectTavily,
  pollFirecrawlAgent,
  startFirecrawlAgent,
} from './sources';
import { validateEvidence } from './analyze';
import { synthesizeReport } from './report';

const STAGE_DEFS: Array<{ key: StageKey; label: string }> = [
  { key: 'openfoodfacts', label: 'Product database' },
  { key: 'tavily', label: 'Web research' },
  { key: 'firecrawl', label: 'Deep investigation' },
  { key: 'validate', label: 'Cross-validation' },
  { key: 'synthesize', label: 'AI report' },
];

export function initialStages(): Stage[] {
  return STAGE_DEFS.map((stage) => ({ ...stage, status: 'pending' }));
}

export async function startResearchJob(
  scan: ResearchJob['scan'],
  profile: ResearchJob['profile']
): Promise<ResearchJob> {
  return createResearchJob(scan, profile, initialStages());
}

function appendEvidence(job: ResearchJob, items: ResearchJob['evidence']): void {
  const seen = new Set(
    job.evidence.map((item) => `${item.source}|${item.url || item.title}`)
  );
  for (const item of items) {
    const key = `${item.source}|${item.url || item.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    job.evidence.push(item);
  }
}

function finishStage(
  stage: Stage,
  status: Stage['status'],
  detail: string
): void {
  stage.status = status;
  stage.detail = detail;
  stage.finishedAt = new Date().toISOString();
}

/**
 * Advance the job by exactly one step. Firecrawl is async, so its stage can
 * stay active across several polls while the agent job runs.
 */
export async function advanceResearchJob(job: ResearchJob): Promise<void> {
  const productKey = buildProductKey(job.scan);

  for (const stage of job.stages) {
    if (
      stage.status === 'done' ||
      stage.status === 'skipped' ||
      stage.status === 'failed'
    ) {
      continue;
    }

    if (stage.status === 'pending') {
      stage.status = 'active';
      stage.startedAt = new Date().toISOString();
    }

    try {
      if (stage.key === 'openfoodfacts') {
        const cached = await getCachedEvidence(productKey, 'openfoodfacts');
        const result = cached
          ? {
              items: cached,
              detail: `${cached.length} cached result${cached.length === 1 ? '' : 's'}`,
              skipped: false,
            }
          : await collectOpenFoodFacts(job.scan);
        if (!cached && result.items.length > 0) {
          await cacheEvidence(productKey, 'openfoodfacts', result.items);
        }
        appendEvidence(job, result.items);
        finishStage(stage, 'done', result.detail);
      } else if (stage.key === 'tavily') {
        const cached = await getCachedEvidence(productKey, 'tavily');
        const result = cached
          ? {
              items: cached,
              detail: `${cached.length} cached web source${cached.length === 1 ? '' : 's'}`,
              skipped: false,
            }
          : await collectTavily(job.scan);
        if (!cached && result.items.length > 0) {
          await cacheEvidence(productKey, 'tavily', result.items);
        }
        appendEvidence(job, result.items);
        finishStage(
          stage,
          result.skipped ? 'skipped' : 'done',
          result.detail
        );
      } else if (stage.key === 'firecrawl') {
        const cached = await getCachedEvidence(productKey, 'firecrawl');
        if (cached) {
          appendEvidence(job, cached);
          finishStage(
            stage,
            'done',
            `${cached.length} cached deep-research result${cached.length === 1 ? '' : 's'}`
          );
        } else if (!job.meta?.firecrawlJobId) {
          const started = await startFirecrawlAgent(job.scan);
          job.meta = { ...(job.meta || {}), firecrawlJobId: started.jobId };
          stage.detail = started.detail;
          // Keep the stage active; the next poll checks the agent status.
        } else {
          const poll = await pollFirecrawlAgent(job.meta.firecrawlJobId);
          stage.detail = poll.detail;
          if (poll.status === 'processing') {
            // Still working; stay active.
          } else if (poll.status === 'completed') {
            appendEvidence(job, poll.items);
            await cacheEvidence(productKey, 'firecrawl', poll.items);
            finishStage(stage, 'done', poll.detail);
          } else {
            finishStage(stage, 'failed', poll.error || poll.detail);
          }
        }
      } else if (stage.key === 'validate') {
        job.validation = validateEvidence(job.scan, job.profile, job.evidence);
        finishStage(
          stage,
          'done',
          `${job.validation.matches.length} allergen match${
            job.validation.matches.length === 1 ? '' : 'es'
          } · ${job.validation.conflicts.length} conflict${
            job.validation.conflicts.length === 1 ? '' : 's'
          } · ${job.validation.evidenceQuality}/100 evidence`
        );
      } else if (stage.key === 'synthesize') {
        job.validation =
          job.validation ||
          validateEvidence(job.scan, job.profile, job.evidence);
        job.report = await synthesizeReport(
          job.scan,
          job.profile,
          job.validation,
          job.evidence
        );
        job.status = 'complete';
        finishStage(
          stage,
          'done',
          `${job.report.llm || 'rules'} · ${job.report.format}`
        );
      }
    } catch (error) {
      finishStage(
        stage,
        'failed',
        error instanceof Error ? error.message : 'Unexpected source error'
      );
    }

    // One step per poll keeps every serverless request short.
    return;
  }

  if (job.status === 'running') {
    if (job.report) {
      job.status = 'complete';
    } else {
      job.status = 'error';
      job.error =
        'The report could not be generated from the collected evidence.';
    }
  }
}

export function toSnapshot(job: ResearchJob): ResearchSnapshot {
  const sourceCounts: Record<string, number> = {};
  for (const item of job.evidence) {
    sourceCounts[item.source] = (sourceCounts[item.source] || 0) + 1;
  }
  return {
    ok: true,
    jobId: job.publicId,
    status: job.status,
    stages: job.stages,
    evidence: {
      count: job.evidence.length,
      sourceCounts,
      items: job.evidence.slice(0, 20).map((item) => ({
        source: item.source,
        title: item.title,
        url: item.url,
      })),
    },
    matches: job.validation
      ? Array.from(new Set(job.validation.matches.map((match) => match.allergen)))
      : [],
    conflicts: job.validation?.conflicts || [],
    uncertainties: job.validation?.uncertainties || [],
    validation: job.validation
      ? {
          verdict: job.validation.verdict,
          confidence: job.validation.confidence,
          evidenceQuality: job.validation.evidenceQuality,
        }
      : undefined,
    report: job.report,
    error: job.error,
  };
}
