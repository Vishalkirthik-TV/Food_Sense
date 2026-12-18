import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handlePreflight } from '../../lib/vapi';
import { getUsersCollection } from '../../lib/db';
import {
  authenticateRequest,
  hashPassword,
  signToken,
  toAccountProfile,
  toPublicUser,
  tokenTtl,
  verifyUserPassword,
} from '../../lib/auth';

/**
 * One function for all auth routes (Hobby plan allows max 12 functions):
 *   POST /api/auth/register
 *   POST /api/auth/login
 *   GET|POST /api/auth/me
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** True when the failure is a missing server configuration, not user input. */
function isConfigError(error: unknown): boolean {
  return error instanceof Error && /not configured/i.test(error.message);
}

async function handleRegister(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const firstName =
    typeof body.firstName === 'string' ? body.firstName.trim() : '';
  const lastName =
    typeof body.lastName === 'string' ? body.lastName.trim() : '';

  if (!email || !password || !firstName || !lastName) {
    return res
      .status(400)
      .json({ error: 'Please provide your name, email and password.' });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (password.length < 6) {
    return res
      .status(400)
      .json({ error: 'Password must be at least 6 characters long.' });
  }

  try {
    const users = await getUsersCollection();

    const existing = await users.findOne({ email });
    if (existing) {
      return res
        .status(409)
        .json({ error: 'An account with this email already exists.' });
    }

    const now = new Date();
    const result = await users.insertOne({
      email,
      passwordHash: await hashPassword(password),
      firstName: firstName.slice(0, 80),
      lastName: lastName.slice(0, 80),
      createdAt: now,
      lastLogin: now,
    });

    const user = await users.findOne({ _id: result.insertedId });
    if (!user) {
      return res
        .status(500)
        .json({ error: 'Could not create your account. Please try again.' });
    }

    return res.status(201).json({
      token: signToken(user._id.toHexString()),
      user: toPublicUser(user),
      expiresIn: tokenTtl(),
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      return res
        .status(409)
        .json({ error: 'An account with this email already exists.' });
    }
    if (isConfigError(error)) {
      return res.status(503).json({
        error:
          'Accounts are not configured on the server yet (database or auth settings missing).',
      });
    }
    console.error('Register error:', error);
    return res
      .status(500)
      .json({ error: 'Could not create your account right now.' });
  }
}

async function handleLogin(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !password) {
    return res.status(400).json({ error: 'Please provide email and password.' });
  }

  try {
    const users = await getUsersCollection();
    const user = await users.findOne({ email });

    if (!user || !(await verifyUserPassword(user, password))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    const updates: Record<string, unknown> = { lastLogin: new Date() };
    // Migrate accounts created by the old Foodsafe app to the new hash field.
    if (!user.passwordHash && user.password) {
      updates.passwordHash = await hashPassword(password);
    }
    await users.updateOne({ _id: user._id }, { $set: updates });

    return res.status(200).json({
      token: signToken(user._id.toHexString()),
      user: toPublicUser(user),
      expiresIn: tokenTtl(),
    });
  } catch (error) {
    if (isConfigError(error)) {
      return res.status(503).json({
        error:
          'Accounts are not configured on the server yet (database or auth settings missing).',
      });
    }
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Could not sign you in right now.' });
  }
}

async function handleMe(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const auth = await authenticateRequest(req);
    if ('error' in auth) {
      return res.status(auth.status).json({ error: auth.error });
    }

    return res.status(200).json({
      user: toPublicUser(auth.user),
      ...(auth.refreshedToken ? { token: auth.refreshedToken } : {}),
    });
  } catch (error) {
    console.error('Session check error:', error);
    return res.status(500).json({ error: 'Could not verify your session.' });
  }
}

async function handleProfile(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'PUT') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const auth = await authenticateRequest(req);
  if ('error' in auth) {
    return res.status(auth.status).json({ error: auth.error });
  }

  if (req.method === 'GET') {
    return res.status(200).json({
      user: toPublicUser(auth.user),
      profile: toAccountProfile(auth.user),
    });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {};

  if (typeof body.firstName === 'string' && body.firstName.trim()) {
    updates.firstName = body.firstName.trim().slice(0, 80);
  }
  if (typeof body.lastName === 'string' && body.lastName.trim()) {
    updates.lastName = body.lastName.trim().slice(0, 80);
  }

  if (Array.isArray(body.allergies)) {
    const names = Array.from(
      new Set(
        body.allergies
          .map((item) =>
            typeof item === 'string' ? item.trim().slice(0, 80) : ''
          )
          .filter(Boolean)
      )
    ).slice(0, 60);
    updates.allergies = names.map((name) => ({ name }));
  }

  if (Array.isArray(body.emergencyContacts)) {
    updates.emergencyContacts = body.emergencyContacts
      .map((item: any) => ({
        name:
          typeof item?.name === 'string' ? item.name.trim().slice(0, 80) : '',
        phone:
          typeof item?.phone === 'string' ? item.phone.trim().slice(0, 30) : '',
        relationship:
          typeof item?.relationship === 'string'
            ? item.relationship.trim().slice(0, 40)
            : 'Contact',
      }))
      .filter((contact) => contact.name && contact.phone)
      .slice(0, 20);
  }

  if (body.profileDetails && typeof body.profileDetails === 'object') {
    const details = body.profileDetails as Record<string, unknown>;
    updates.profileDetails = {
      age:
        typeof details.age === 'string' ? details.age.trim().slice(0, 10) : '',
      gender:
        typeof details.gender === 'string'
          ? details.gender.trim().slice(0, 40)
          : '',
      bloodGroup:
        typeof details.bloodGroup === 'string'
          ? details.bloodGroup.trim().slice(0, 10)
          : '',
    };
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'Nothing to update.' });
  }

  try {
    const users = await getUsersCollection();
    await users.updateOne({ _id: auth.user._id }, { $set: updates });
    const updated = await users.findOne({ _id: auth.user._id });
    if (!updated) {
      return res.status(401).json({ error: 'This account no longer exists.' });
    }
    return res.status(200).json({
      user: toPublicUser(updated),
      profile: toAccountProfile(updated),
    });
  } catch (error) {
    if (isConfigError(error)) {
      return res.status(503).json({
        error:
          'Accounts are not configured on the server yet (database or auth settings missing).',
      });
    }
    console.error('Profile update error:', error);
    return res.status(500).json({ error: 'Could not save your profile right now.' });
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;

  const action = String(req.query.action || '').toLowerCase();
  switch (action) {
    case 'register':
      return handleRegister(req, res);
    case 'login':
      return handleLogin(req, res);
    case 'me':
      return handleMe(req, res);
    case 'profile':
      return handleProfile(req, res);
    default:
      return res.status(404).json({ error: 'Not found' });
  }
}
