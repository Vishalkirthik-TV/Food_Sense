import type { VercelRequest, VercelResponse } from '@vercel/node';

import { advanceResearchJob, startResearchJob, toSnapshot } from './pipeline';
import {
  loadResearchJob,
  saveResearchJob,
  tryLockResearchJob,
} from './store';
import {
  hasResearchScanInfo,
  sanitizeResearchProfile,
  sanitizeResearchScan,
} from './input';

/** POST /api/detailed-report?action=research-start */
export async function handleResearchStart(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const body = (req.body || {}) as {
    scan?: unknown;
    userProfile?: unknown;
  };
  const scan = sanitizeResearchScan(body.scan);
  const profile = sanitizeResearchProfile(body.userProfile);

  if (!hasResearchScanInfo(scan)) {
    res.status(400).json({ error: 'Scan data is required.' });
    return;
  }

  try {
    const job = await startResearchJob(scan, profile);
    res.status(200).json({
      ok: true,
      jobId: job.publicId,
      stages: job.stages,
    });
  } catch (error) {
    console.error('Failed to start research job:', error);
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Failed to start the research job.',
    });
  }
}

/** GET /api/detailed-report?id=<jobId> */
export async function handleResearchStatus(
  req: VercelRequest,
  res: VercelResponse,
  id: string
): Promise<void> {
  try {
    let job = await loadResearchJob(id);
    if (!job) {
      res.status(404).json({ error: 'Research job not found.' });
      return;
    }

    if (job.status === 'running') {
      const locked = await tryLockResearchJob(id);
      if (!locked) {
        const fresh = (await loadResearchJob(id)) || job;
        res.status(200).json({ ...toSnapshot(fresh), busy: true });
        return;
      }

      try {
        await advanceResearchJob(locked);
      } catch (error) {
        locked.status = 'error';
        locked.error =
          error instanceof Error ? error.message : 'Research step failed';
        locked.stages = locked.stages.map((stage) =>
          stage.status === 'active'
            ? {
                ...stage,
                status: 'failed',
                detail: locked.error,
                finishedAt: new Date().toISOString(),
              }
            : stage
        );
      }
      await saveResearchJob(locked);
      job = locked;
    }

    res.status(200).json(toSnapshot(job));
  } catch (error) {
    console.error('Research status error:', error);
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Failed to load the research job.',
    });
  }
}
