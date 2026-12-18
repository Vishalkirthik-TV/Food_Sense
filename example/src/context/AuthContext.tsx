import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { useAppData } from './AppContext';
import {
  AuthError,
  fetchAccountProfile,
  fetchCurrentUser,
  loginUser,
  registerUser,
  saveAccountProfile,
  type AuthUser,
} from '../services/authService';

const TOKEN_KEY = 'fs_auth_token_v1';
const USER_KEY = 'fs_auth_user_v1';
const ONBOARDING_KEY_PREFIX = 'fs_onboarding_seen_v1:';

export type SignUpInput = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
};

export type ProfileSyncState = 'saved' | 'saving' | 'error';

type AuthContextValue = {
  isAuthLoaded: boolean;
  user: AuthUser | null;
  token: string | null;
  /** True once this user finished (or skipped) the intro + profile setup. */
  hasCompletedOnboarding: boolean;
  completeOnboarding: () => Promise<void>;
  /** True once the account's stored profile has been loaded (or failed to load). */
  isAccountProfileLoaded: boolean;
  /** Status of the automatic profile sync to the account. */
  profileSyncState: ProfileSyncState;
  /** Saves name changes to the account. */
  updateAccount: (changes: {
    firstName?: string;
    lastName?: string;
  }) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: SignUpInput) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = React.createContext<AuthContextValue | undefined>(
  undefined
);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const {
    callApiBaseUrl,
    allergies,
    emergencyContacts,
    profile,
    hydrateFromAccount,
  } = useAppData();
  const [isAuthLoaded, setIsAuthLoaded] = React.useState(false);
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [token, setToken] = React.useState<string | null>(null);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] =
    React.useState(false);
  const [isAccountProfileLoaded, setIsAccountProfileLoaded] =
    React.useState(false);
  const [profileSyncState, setProfileSyncState] =
    React.useState<ProfileSyncState>('saved');
  const hydratedUserIdRef = React.useRef<string | null>(null);
  const lastSyncedRef = React.useRef<string | null>(null);

  // Restore the saved session. The user stays signed in across restarts.
  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [storedToken, storedUser] = await Promise.all([
          AsyncStorage.getItem(TOKEN_KEY),
          AsyncStorage.getItem(USER_KEY),
        ]);
        if (cancelled) return;
        if (storedToken && storedUser) {
          const parsedUser = JSON.parse(storedUser) as AuthUser;
          const onboarding = await AsyncStorage.getItem(
            ONBOARDING_KEY_PREFIX + parsedUser.id
          );
          if (cancelled) return;
          setToken(storedToken);
          setUser(parsedUser);
          setHasCompletedOnboarding(onboarding === 'true');
        }
      } catch (error) {
        console.error('Failed to restore auth session:', error);
      } finally {
        if (!cancelled) setIsAuthLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const clearSession = React.useCallback(async () => {
    setUser(null);
    setToken(null);
    setHasCompletedOnboarding(false);
    setIsAccountProfileLoaded(false);
    setProfileSyncState('saved');
    hydratedUserIdRef.current = null;
    lastSyncedRef.current = null;
    await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]).catch(() => {});
  }, []);

  // Validate the session in the background and accept refreshed tokens.
  React.useEffect(() => {
    if (!isAuthLoaded || !token) return;
    let cancelled = false;

    fetchCurrentUser({ apiBaseUrl: callApiBaseUrl, token })
      .then(async ({ user: freshUser, token: refreshedToken }) => {
        if (cancelled) return;
        setUser(freshUser);
        await AsyncStorage.setItem(USER_KEY, JSON.stringify(freshUser));
        if (refreshedToken) {
          setToken(refreshedToken);
          await AsyncStorage.setItem(TOKEN_KEY, refreshedToken);
        }
      })
      .catch(async (error) => {
        if (cancelled) return;
        // Only sign out when the server explicitly rejects the session.
        // Network errors keep the user signed in for offline use.
        if (error instanceof AuthError && error.status === 401) {
          await clearSession();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthLoaded, token, callApiBaseUrl, clearSession]);

  // Load the profile stored on the account and apply it to the local app data.
  React.useEffect(() => {
    if (!isAuthLoaded) return;
    if (!user || !token) {
      hydratedUserIdRef.current = null;
      setIsAccountProfileLoaded(true);
      return;
    }
    if (hydratedUserIdRef.current === user.id) return;

    let cancelled = false;
    setIsAccountProfileLoaded(false);

    fetchAccountProfile({ apiBaseUrl: callApiBaseUrl, token })
      .then(({ user: freshUser, profile: accountProfile }) => {
        if (cancelled) return;
        hydratedUserIdRef.current = user.id;
        const firstName = freshUser?.firstName ?? user.firstName;
        const lastName = freshUser?.lastName ?? user.lastName;
        const displayName = [firstName, lastName].filter(Boolean).join(' ').trim();
        hydrateFromAccount({ ...accountProfile, displayName });
      })
      .catch((error) => {
        if (cancelled) return;
        // Offline or server unavailable: keep the locally stored profile.
        hydratedUserIdRef.current = user.id;
        console.warn('Could not load the account profile:', error);
      })
      .finally(() => {
        if (!cancelled) setIsAccountProfileLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthLoaded, user, token, callApiBaseUrl, hydrateFromAccount]);

  // Push local profile edits back to the account (debounced).
  React.useEffect(() => {
    if (!isAuthLoaded || !user || !token || !isAccountProfileLoaded) return;

    const snapshot = JSON.stringify({
      allergies,
      emergencyContacts: emergencyContacts.map(
        ({ name, phone, relationship }) => ({ name, phone, relationship })
      ),
      profileDetails: profile,
    });

    if (lastSyncedRef.current === null) {
      lastSyncedRef.current = snapshot;
      setProfileSyncState('saved');
      return;
    }
    if (lastSyncedRef.current === snapshot) {
      setProfileSyncState('saved');
      return;
    }

    setProfileSyncState('saving');
    const timer = setTimeout(() => {
      saveAccountProfile({
        apiBaseUrl: callApiBaseUrl,
        token,
        profile: JSON.parse(snapshot),
      })
        .then(() => {
          lastSyncedRef.current = snapshot;
          setProfileSyncState('saved');
        })
        .catch((error) => {
          setProfileSyncState('error');
          console.warn(
            'Could not sync your profile to your account:',
            error instanceof Error ? error.message : error
          );
        });
    }, 1200);

    return () => clearTimeout(timer);
  }, [
    isAuthLoaded,
    user,
    token,
    isAccountProfileLoaded,
    allergies,
    emergencyContacts,
    profile,
    callApiBaseUrl,
  ]);

  const saveSession = React.useCallback(
    async (session: { token: string; user: AuthUser }) => {
      const onboarding = await AsyncStorage.getItem(
        ONBOARDING_KEY_PREFIX + session.user.id
      );
      await AsyncStorage.multiSet([
        [TOKEN_KEY, session.token],
        [USER_KEY, JSON.stringify(session.user)],
      ]);
      setToken(session.token);
      setUser(session.user);
      setHasCompletedOnboarding(onboarding === 'true');
    },
    []
  );

  const completeOnboarding = React.useCallback(async () => {
    if (!user) return;
    setHasCompletedOnboarding(true);
    await AsyncStorage.setItem(
      ONBOARDING_KEY_PREFIX + user.id,
      'true'
    ).catch((error) =>
      console.error('Failed to persist onboarding state:', error)
    );
  }, [user]);

  const updateAccount = React.useCallback(
    async (changes: { firstName?: string; lastName?: string }) => {
      if (!token) {
        throw new Error('You need to be signed in to update your account.');
      }
      const result = await saveAccountProfile({
        apiBaseUrl: callApiBaseUrl,
        token,
        profile: changes,
      });
      if (result.user) {
        setUser(result.user);
        await AsyncStorage.setItem(USER_KEY, JSON.stringify(result.user));
      }
    },
    [token, callApiBaseUrl]
  );

  const signIn = React.useCallback(
    async (email: string, password: string) => {
      const session = await loginUser({
        apiBaseUrl: callApiBaseUrl,
        email,
        password,
      });
      await saveSession(session);
    },
    [callApiBaseUrl, saveSession]
  );

  const signUp = React.useCallback(
    async (input: SignUpInput) => {
      const session = await registerUser({
        apiBaseUrl: callApiBaseUrl,
        ...input,
      });
      await saveSession(session);
    },
    [callApiBaseUrl, saveSession]
  );

  const value = React.useMemo<AuthContextValue>(
    () => ({
      isAuthLoaded,
      user,
      token,
      hasCompletedOnboarding,
      completeOnboarding,
      isAccountProfileLoaded,
      profileSyncState,
      updateAccount,
      signIn,
      signUp,
      signOut: clearSession,
    }),
    [
      isAuthLoaded,
      user,
      token,
      hasCompletedOnboarding,
      completeOnboarding,
      isAccountProfileLoaded,
      profileSyncState,
      updateAccount,
      signIn,
      signUp,
      clearSession,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
