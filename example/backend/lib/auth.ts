import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { ObjectId, type WithId } from 'mongodb';
import type { VercelRequest } from '@vercel/node';

import { getUsersCollection, type UserDocument } from './db';

export type PublicUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  createdAt: string;
};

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

/** Refresh the token when it is this close to expiring (keeps active users signed in). */
const REFRESH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function tokenTtl(): string {
  return process.env.AUTH_TOKEN_TTL?.trim() || '30d';
}

function jwtSecret(): string | null {
  return process.env.JWT_SECRET?.trim() || null;
}

export function toPublicUser(user: WithId<UserDocument>): PublicUser {
  return {
    id: user._id.toHexString(),
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    createdAt: user.createdAt.toISOString(),
  };
}

/** Normalizes the stored profile fields (old app documents have a different shape). */
export function toAccountProfile(user: WithId<UserDocument>): AccountProfile {
  const allergies = Array.isArray(user.allergies)
    ? user.allergies
        .map((item) =>
          typeof item === 'string' ? item : String(item?.name || '')
        )
        .map((name) => name.trim())
        .filter(Boolean)
    : [];

  const emergencyContacts = Array.isArray(user.emergencyContacts)
    ? user.emergencyContacts
        .map((contact) => ({
          name: String(contact?.name || '').trim(),
          phone: String(contact?.phone || '').trim(),
          relationship: String(contact?.relationship || 'Contact').trim(),
        }))
        .filter((contact) => contact.name && contact.phone)
    : [];

  return {
    allergies: Array.from(new Set(allergies)),
    emergencyContacts,
    profileDetails: {
      age: user.profileDetails?.age || '',
      gender: user.profileDetails?.gender || '',
      bloodGroup: user.profileDetails?.bloodGroup || '',
    },
  };
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export function verifyUserPassword(
  user: { passwordHash?: string; password?: string },
  password: string
): Promise<boolean> {
  const hash = user.passwordHash || user.password;
  if (!hash) return Promise.resolve(false);
  return bcrypt.compare(password, hash);
}

export function signToken(userId: string): string {
  const secret = jwtSecret();
  if (!secret) {
    throw new Error('JWT_SECRET is not configured on the server.');
  }
  return jwt.sign({ userId }, secret, {
    expiresIn: tokenTtl() as SignOptions['expiresIn'],
  });
}

function readBearerToken(req: VercelRequest): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, value] = header.split(' ');
  if (!value || scheme.toLowerCase() !== 'bearer') return null;
  return value.trim() || null;
}

export type AuthResult =
  | { user: WithId<UserDocument>; refreshedToken?: string }
  | { error: string; status: 401 | 500 };

/**
 * Verifies the bearer token and loads the user. Also implements a sliding
 * session: a fresh token is returned when the current one nears expiry.
 */
export async function authenticateRequest(
  req: VercelRequest
): Promise<AuthResult> {
  const secret = jwtSecret();
  if (!secret) {
    return {
      error: 'Auth is not configured on the server (JWT_SECRET missing).',
      status: 500,
    };
  }

  const token = readBearerToken(req);
  if (!token) {
    return { error: 'Please sign in to continue.', status: 401 };
  }

  let decoded: jwt.JwtPayload;
  try {
    decoded = jwt.verify(token, secret) as jwt.JwtPayload;
  } catch {
    return { error: 'Your session expired. Please sign in again.', status: 401 };
  }

  const userId = typeof decoded.userId === 'string' ? decoded.userId : '';
  if (!ObjectId.isValid(userId)) {
    return { error: 'Invalid session. Please sign in again.', status: 401 };
  }

  const users = await getUsersCollection();
  const user = await users.findOne({ _id: new ObjectId(userId) });
  if (!user) {
    return { error: 'This account no longer exists.', status: 401 };
  }

  let refreshedToken: string | undefined;
  const expiresAt = typeof decoded.exp === 'number' ? decoded.exp * 1000 : 0;
  if (expiresAt && expiresAt - Date.now() < REFRESH_WINDOW_MS) {
    refreshedToken = signToken(userId);
  }

  return { user, refreshedToken };
}
