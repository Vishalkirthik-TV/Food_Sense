import type { TranscriptEntry } from './vapi';

export type LiveCallState = {
  callId: string;
  status?: string;
  endedReason?: string | null;
  messages: TranscriptEntry[];
  partial?: {
    role: 'assistant' | 'manufacturer';
    text: string;
    timestamp: number;
  } | null;
  updatedAt: number;
};

// Shared across warm invocations of the same Vercel Function instance
const globalStore = globalThis as unknown as {
  __foodsenseLiveCalls?: Map<string, LiveCallState>;
};

function getMemoryMap(): Map<string, LiveCallState> {
  if (!globalStore.__foodsenseLiveCalls) {
    globalStore.__foodsenseLiveCalls = new Map<string, LiveCallState>();
  }
  return globalStore.__foodsenseLiveCalls;
}

function getRedisConfig() {
  const url =
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    process.env.KV_REST_API_URL?.trim() ||
    '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    process.env.KV_REST_API_TOKEN?.trim() ||
    '';
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

export async function getLiveCallState(
  callId: string
): Promise<LiveCallState | null> {
  const redis = getRedisConfig();
  if (redis) {
    try {
      const res = await fetch(
        `${redis.url}/get/${encodeURIComponent(`vapi:call:${callId}`)}`,
        {
          headers: { Authorization: `Bearer ${redis.token}` },
        }
      );
      if (res.ok) {
        const json = await res.json();
        if (typeof json?.result === 'string') {
          return JSON.parse(json.result) as LiveCallState;
        }
      }
    } catch {
      // Fall back to in-memory store
    }
  }
  return getMemoryMap().get(callId) || null;
}

export async function setLiveCallState(state: LiveCallState): Promise<void> {
  const map = getMemoryMap();
  map.set(state.callId, state);

  // Prune old entries (> 30 minutes) to keep memory tidy
  if (map.size > 50) {
    const cutoff = Date.now() - 30 * 60 * 1000;
    for (const [key, val] of map.entries()) {
      if (val.updatedAt < cutoff) map.delete(key);
    }
  }

  const redis = getRedisConfig();
  if (redis) {
    try {
      await fetch(
        `${redis.url}/set/${encodeURIComponent(`vapi:call:${state.callId}`)}?EX=3600`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${redis.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(state),
        }
      );
    } catch {
      // Ignore Redis transient errors; memory store still has the state
    }
  }
}
