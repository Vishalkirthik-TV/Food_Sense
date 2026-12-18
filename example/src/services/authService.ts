import { normalizeBaseUrl } from './manufacturerCallService';

export type AuthUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  createdAt?: string;
};

export type AuthSession = {
  token: string;
  user: AuthUser;
};

export class AuthError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

function normalizeUser(raw: any): AuthUser | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id : '';
  const email = typeof raw.email === 'string' ? raw.email : '';
  if (!id || !email) return null;
  return {
    id,
    email,
    firstName: typeof raw.firstName === 'string' ? raw.firstName : '',
    lastName: typeof raw.lastName === 'string' ? raw.lastName : '',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : undefined,
  };
}

function parseErrorMessage(payload: any, status: number): string {
  if (typeof payload?.error === 'string' && payload.error.trim()) {
    return payload.error.trim();
  }
  return `Request failed (HTTP ${status}).`;
}

async function postJson(
  apiBaseUrl: string,
  path: string,
  body: unknown
): Promise<any> {
  const base = normalizeBaseUrl(apiBaseUrl);
  if (!base) {
    throw new AuthError('The app is not connected to a server yet.');
  }

  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthError(
      'Could not reach the server. Check your connection and try again.'
    );
  }

  const payload: any = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AuthError(parseErrorMessage(payload, response.status), response.status);
  }
  return payload;
}

function parseSession(payload: any): AuthSession {
  const token = typeof payload?.token === 'string' ? payload.token : '';
  const user = normalizeUser(payload?.user);
  if (!token || !user) {
    throw new AuthError(
      'The server returned an invalid session. Please try again.'
    );
  }
  return { token, user };
}

export async function registerUser(input: {
  apiBaseUrl: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}): Promise<AuthSession> {
  const payload = await postJson(input.apiBaseUrl, '/api/auth/register', {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    password: input.password,
  });
  return parseSession(payload);
}

export async function loginUser(input: {
  apiBaseUrl: string;
  email: string;
  password: string;
}): Promise<AuthSession> {
  const payload = await postJson(input.apiBaseUrl, '/api/auth/login', {
    email: input.email,
    password: input.password,
  });
  return parseSession(payload);
}

/**
 * Validates the stored session and returns a refreshed token when the server
 * rotates it (sliding expiry keeps active users signed in).
 */
export async function fetchCurrentUser(input: {
  apiBaseUrl: string;
  token: string;
}): Promise<{ user: AuthUser; token?: string }> {
  const base = normalizeBaseUrl(input.apiBaseUrl);
  if (!base) {
    throw new AuthError('The app is not connected to a server yet.');
  }

  let response: Response;
  try {
    response = await fetch(`${base}/api/auth/me`, {
      headers: { Authorization: `Bearer ${input.token}` },
    });
  } catch {
    throw new AuthError('Could not reach the server.');
  }

  const payload: any = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AuthError(parseErrorMessage(payload, response.status), response.status);
  }

  const user = normalizeUser(payload?.user);
  if (!user) {
    throw new AuthError('The server returned an invalid user.');
  }
  return {
    user,
    token:
      typeof payload?.token === 'string' && payload.token
        ? payload.token
        : undefined,
  };
}

export type AccountProfile = {
  allergies: string[];
  emergencyContacts: Array<{
    name: string;
    phone: string;
    relationship: string;
  }>;
  profileDetails: {
    age: string;
    gender: string;
    bloodGroup: string;
  };
};

function normalizeAccountProfile(raw: any): AccountProfile {
  return {
    allergies: Array.isArray(raw?.allergies)
      ? raw.allergies.map((item: unknown) => String(item)).filter(Boolean)
      : [],
    emergencyContacts: Array.isArray(raw?.emergencyContacts)
      ? raw.emergencyContacts
          .map((contact: any) => ({
            name: typeof contact?.name === 'string' ? contact.name : '',
            phone: typeof contact?.phone === 'string' ? contact.phone : '',
            relationship:
              typeof contact?.relationship === 'string'
                ? contact.relationship
                : 'Contact',
          }))
          .filter((contact: any) => contact.name && contact.phone)
      : [],
    profileDetails: {
      age:
        typeof raw?.profileDetails?.age === 'string'
          ? raw.profileDetails.age
          : '',
      gender:
        typeof raw?.profileDetails?.gender === 'string'
          ? raw.profileDetails.gender
          : '',
      bloodGroup:
        typeof raw?.profileDetails?.bloodGroup === 'string'
          ? raw.profileDetails.bloodGroup
          : '',
    },
  };
}

async function authedRequest(
  apiBaseUrl: string,
  path: string,
  token: string,
  init?: { method?: 'GET' | 'PUT'; body?: unknown }
): Promise<any> {
  const base = normalizeBaseUrl(apiBaseUrl);
  if (!base) {
    throw new AuthError('The app is not connected to a server yet.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method: init?.method || 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body !== undefined
          ? { 'Content-Type': 'application/json' }
          : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new AuthError('Could not reach the server.');
  } finally {
    clearTimeout(timer);
  }

  const payload: any = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AuthError(parseErrorMessage(payload, response.status), response.status);
  }
  return payload;
}

/** Loads the profile stored on the account (allergies, contacts, details). */
export async function fetchAccountProfile(input: {
  apiBaseUrl: string;
  token: string;
}): Promise<{ user: AuthUser | null; profile: AccountProfile }> {
  const payload = await authedRequest(
    input.apiBaseUrl,
    '/api/auth/profile',
    input.token
  );
  return {
    user: normalizeUser(payload?.user),
    profile: normalizeAccountProfile(payload?.profile),
  };
}

/** Saves profile changes to the account. */
export async function saveAccountProfile(input: {
  apiBaseUrl: string;
  token: string;
  profile: Partial<AccountProfile> & { firstName?: string; lastName?: string };
}): Promise<{ user: AuthUser | null; profile: AccountProfile }> {
  const payload = await authedRequest(
    input.apiBaseUrl,
    '/api/auth/profile',
    input.token,
    { method: 'PUT', body: input.profile }
  );
  return {
    user: normalizeUser(payload?.user),
    profile: normalizeAccountProfile(payload?.profile),
  };
}
