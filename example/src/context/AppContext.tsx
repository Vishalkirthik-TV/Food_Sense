import * as React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  CallOutcome,
  CallTranscriptEntry,
  ReportIssueType,
} from '../services/manufacturerCallService';
import type { DetailedReport } from '../services/detailedReportService';
import type { AccountProfile } from '../services/authService';

export type ManufacturerCallRecord = {
  id: string;
  callId: string;
  scanId?: string;
  timestamp: number;
  productName: string;
  brand?: string;
  barcode?: string;
  manufacturerPhone: string;
  issueType: ReportIssueType;
  allergens: string[];
  outcome: CallOutcome;
  summary: string;
  transcript: CallTranscriptEntry[];
  simulation: boolean;
  takenOverByUser: boolean;
};

export type ScanRecord = {
  id: string;
  timestamp: number;
  type: 'ingredients' | 'barcode';
  riskLevel: 'high' | 'medium' | 'low' | 'unknown';
  /** Allergens that match the user's allergy profile */
  allergens: string[];
  preview: string;
  product?: string;
  /** Ingredient scans: full ingredient list */
  ingredients?: string[];
  /** Barcode scans */
  barcode?: string;
  brand?: string;
  productImageUrl?: string;
  /** Local URI of photo captured during AI Capture */
  capturedImageUri?: string;
  /** Barcode scans: every allergen the product declares (not just yours) */
  productAllergens?: string[];
  /** AI-generated detailed report, persisted with the scan */
  detailedReport?: DetailedReport;
};

export type EmergencyContact = {
  id: string;
  name: string;
  phone: string;
  relationship: string;
};

export type ProfileDetails = {
  age: string;
  gender: string;
  bloodGroup: string;
};

export type ScanStats = {
  totalScans: number;
  safeProducts: number;
  allergensFound: number;
};

type AppData = {
  isLoaded: boolean;
  displayName: string;
  setDisplayName: (name: string) => void;
  profile: ProfileDetails;
  setProfileField: (field: keyof ProfileDetails, value: string) => void;
  emergencyContacts: EmergencyContact[];
  addEmergencyContact: (contact: {
    name: string;
    phone: string;
    relationship: string;
  }) => void;
  removeEmergencyContact: (id: string) => void;
  allergies: string[];
  toggleAllergy: (name: string) => void;
  addCustomAllergy: (name: string) => void;
  removeCustomAllergy: (name: string) => void;
  history: ScanRecord[];
  addScan: (record: Omit<ScanRecord, 'id' | 'timestamp'>) => string;
  attachDetailedReport: (scanId: string, report: DetailedReport) => void;
  removeScan: (id: string) => void;
  clearHistory: () => void;
  manufacturerCalls: ManufacturerCallRecord[];
  addManufacturerCall: (
    record: Omit<ManufacturerCallRecord, 'id' | 'timestamp'>
  ) => void;
  callApiBaseUrl: string;
  setCallApiBaseUrl: (url: string) => void;
  userPhone: string;
  setUserPhone: (phone: string) => void;
  /** Replace local profile data with the signed-in account's stored profile. */
  hydrateFromAccount: (
    account: AccountProfile & { displayName?: string }
  ) => void;
  stats: ScanStats;
  /** Human-readable labels of the profile pieces that are still missing */
  profileGaps: string[];
};

const KEYS = {
  name: 'fs_display_name_v1',
  profile: 'fs_profile_v1',
  contacts: 'fs_contacts_v1',
  allergies: 'fs_allergies_v1',
  history: 'fs_scan_history_v1',
  manufacturerCalls: 'fs_manufacturer_calls_v1',
  callApiBaseUrl: 'fs_call_api_base_url_v1',
  userPhone: 'fs_user_phone_v1',
};

const DEFAULT_CALL_API_BASE_URL =
  process.env.EXPO_PUBLIC_CALL_API_BASE_URL?.trim() ||
  'https://foodsenseagentcallerbackend.vercel.app';

const EMPTY_PROFILE: ProfileDetails = { age: '', gender: '', bloodGroup: '' };

const AppDataContext = React.createContext<AppData | undefined>(undefined);

function getStoredDisplayName(value: string) {
  if (value.startsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (typeof parsed === 'string') return parsed.trim();
    } catch (error) {
      console.error('Failed to parse stored display name:', error);
    }
  }
  return value.trim();
}

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [isLoaded, setIsLoaded] = React.useState(false);
  const [displayName, setDisplayNameState] = React.useState('');
  const [profile, setProfile] = React.useState<ProfileDetails>(EMPTY_PROFILE);
  const [emergencyContacts, setEmergencyContacts] = React.useState<
    EmergencyContact[]
  >([]);
  const [allergies, setAllergies] = React.useState<string[]>([]);
  const [history, setHistory] = React.useState<ScanRecord[]>([]);
  const [manufacturerCalls, setManufacturerCalls] = React.useState<
    ManufacturerCallRecord[]
  >([]);
  const [callApiBaseUrl, setCallApiBaseUrlState] = React.useState(
    DEFAULT_CALL_API_BASE_URL
  );
  const [userPhone, setUserPhoneState] = React.useState('');

  // Load persisted state once
  React.useEffect(() => {
    (async () => {
      try {
        const [
          name,
          storedProfile,
          storedContacts,
          storedAllergies,
          storedHistory,
          storedCalls,
          storedApiUrl,
          storedUserPhone,
        ] = await Promise.all([
          AsyncStorage.getItem(KEYS.name),
          AsyncStorage.getItem(KEYS.profile),
          AsyncStorage.getItem(KEYS.contacts),
          AsyncStorage.getItem(KEYS.allergies),
          AsyncStorage.getItem(KEYS.history),
          AsyncStorage.getItem(KEYS.manufacturerCalls),
          AsyncStorage.getItem(KEYS.callApiBaseUrl),
          AsyncStorage.getItem(KEYS.userPhone),
        ]);
        if (name) setDisplayNameState(getStoredDisplayName(name));
        if (storedProfile)
          setProfile({ ...EMPTY_PROFILE, ...JSON.parse(storedProfile) });
        if (storedContacts) setEmergencyContacts(JSON.parse(storedContacts));
        if (storedAllergies) setAllergies(JSON.parse(storedAllergies));
        if (storedHistory) setHistory(JSON.parse(storedHistory));
        if (storedCalls) setManufacturerCalls(JSON.parse(storedCalls));
        if (storedApiUrl) {
          const parsedUrl = getStoredDisplayName(storedApiUrl);
          if (parsedUrl) setCallApiBaseUrlState(parsedUrl);
        }
        if (storedUserPhone) {
          setUserPhoneState(getStoredDisplayName(storedUserPhone));
        }
      } catch (error) {
        console.error('Failed to load app data:', error);
      } finally {
        setIsLoaded(true);
      }
    })();
  }, []);

  const persist = React.useCallback(
    (key: string, value: unknown) => {
      AsyncStorage.setItem(key, JSON.stringify(value)).catch((error) =>
        console.error('Failed to persist app data:', error)
      );
    },
    []
  );

  const setDisplayName = React.useCallback(
    (name: string) => {
      setDisplayNameState(name);
      persist(KEYS.name, name.trim());
    },
    [persist]
  );

  const setProfileField = React.useCallback(
    (field: keyof ProfileDetails, value: string) => {
      setProfile((prev) => {
        const next = { ...prev, [field]: value };
        persist(KEYS.profile, next);
        return next;
      });
    },
    [persist]
  );

  const addEmergencyContact = React.useCallback(
    (contact: { name: string; phone: string; relationship: string }) => {
      const name = contact.name.trim();
      const phone = contact.phone.trim();
      if (!name || !phone) return;
      setEmergencyContacts((prev) => {
        const next = [
          ...prev,
          {
            id: `${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
            name,
            phone,
            relationship: contact.relationship.trim() || 'Contact',
          },
        ];
        persist(KEYS.contacts, next);
        return next;
      });
    },
    [persist]
  );

  const removeEmergencyContact = React.useCallback(
    (id: string) => {
      setEmergencyContacts((prev) => {
        const next = prev.filter((c) => c.id !== id);
        persist(KEYS.contacts, next);
        return next;
      });
    },
    [persist]
  );

  const setAllergiesAndPersist = React.useCallback(
    (updater: (prev: string[]) => string[]) => {
      setAllergies((prev) => {
        const next = updater(prev);
        persist(KEYS.allergies, next);
        return next;
      });
    },
    [persist]
  );

  const toggleAllergy = React.useCallback(
    (name: string) => {
      setAllergiesAndPersist((prev) =>
        prev.includes(name)
          ? prev.filter((a) => a !== name)
          : [...prev, name]
      );
    },
    [setAllergiesAndPersist]
  );

  const addCustomAllergy = React.useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setAllergiesAndPersist((prev) =>
        prev.some((a) => a.toLowerCase() === trimmed.toLowerCase())
          ? prev
          : [...prev, trimmed]
      );
    },
    [setAllergiesAndPersist]
  );

  const removeCustomAllergy = React.useCallback(
    (name: string) => {
      setAllergiesAndPersist((prev) => prev.filter((a) => a !== name));
    },
    [setAllergiesAndPersist]
  );

  const addScan = React.useCallback(
    (record: Omit<ScanRecord, 'id' | 'timestamp'>) => {
      const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
      const entry: ScanRecord = { ...record, id, timestamp: Date.now() };
      setHistory((prev) => {
        const next = [entry, ...prev].slice(0, 100); // keep the last 100 scans
        persist(KEYS.history, next);
        return next;
      });
      return id;
    },
    [persist]
  );

  const attachDetailedReport = React.useCallback(
    (scanId: string, report: DetailedReport) => {
      setHistory((prev) => {
        const next = prev.map((record) =>
          record.id === scanId ? { ...record, detailedReport: report } : record
        );
        persist(KEYS.history, next);
        return next;
      });
    },
    [persist]
  );

  const removeScan = React.useCallback(
    (id: string) => {
      setHistory((prev) => {
        const next = prev.filter((r) => r.id !== id);
        persist(KEYS.history, next);
        return next;
      });
    },
    [persist]
  );

  const clearHistory = React.useCallback(() => {
    setHistory([]);
    persist(KEYS.history, []);
  }, [persist]);

  const addManufacturerCall = React.useCallback(
    (record: Omit<ManufacturerCallRecord, 'id' | 'timestamp'>) => {
      setManufacturerCalls((prev) => {
        const next = [
          {
            ...record,
            id: `${Date.now()}-${Math.floor(Math.random() * 1e5)}`,
            timestamp: Date.now(),
          },
          ...prev,
        ].slice(0, 50);
        persist(KEYS.manufacturerCalls, next);
        return next;
      });
    },
    [persist]
  );

  const setCallApiBaseUrl = React.useCallback(
    (url: string) => {
      const trimmed = url.trim();
      setCallApiBaseUrlState(trimmed);
      persist(KEYS.callApiBaseUrl, trimmed);
    },
    [persist]
  );

  const setUserPhone = React.useCallback(
    (phone: string) => {
      const trimmed = phone.trim();
      setUserPhoneState(trimmed);
      persist(KEYS.userPhone, trimmed);
    },
    [persist]
  );

  // Replaces the local profile with the signed-in account's stored data.
  const hydrateFromAccount = React.useCallback(
    (account: AccountProfile & { displayName?: string }) => {
      if (account.displayName !== undefined) {
        setDisplayNameState(account.displayName);
        persist(KEYS.name, account.displayName.trim());
      }

      setAllergies(account.allergies);
      persist(KEYS.allergies, account.allergies);

      const contacts = account.emergencyContacts.map((contact, index) => ({
        ...contact,
        id: `account-${index}-${contact.name.toLowerCase()}`,
      }));
      setEmergencyContacts(contacts);
      persist(KEYS.contacts, contacts);

      setProfile(account.profileDetails);
      persist(KEYS.profile, account.profileDetails);
    },
    [persist]
  );

  const stats = React.useMemo<ScanStats>(
    () => ({
      totalScans: history.length,
      safeProducts: history.filter((h) => h.riskLevel === 'low').length,
      allergensFound: history.filter((h) => h.riskLevel === 'high').length,
    }),
    [history]
  );

  const profileGaps = React.useMemo<string[]>(() => {
    const gaps: string[] = [];
    if (!displayName.trim()) gaps.push('your name');
    if (allergies.length === 0) gaps.push('your allergies');
    if (!profile.bloodGroup) gaps.push('your blood group');
    if (emergencyContacts.length === 0) gaps.push('an emergency contact');
    return gaps;
  }, [displayName, allergies, profile.bloodGroup, emergencyContacts]);

  const value = React.useMemo<AppData>(
    () => ({
      isLoaded,
      displayName,
      setDisplayName,
      profile,
      setProfileField,
      emergencyContacts,
      addEmergencyContact,
      removeEmergencyContact,
      allergies,
      toggleAllergy,
      addCustomAllergy,
      removeCustomAllergy,
      history,
      addScan,
      attachDetailedReport,
      removeScan,
      clearHistory,
      manufacturerCalls,
      addManufacturerCall,
      callApiBaseUrl,
      setCallApiBaseUrl,
      userPhone,
      setUserPhone,
      hydrateFromAccount,
      stats,
      profileGaps,
    }),
    [
      isLoaded,
      displayName,
      setDisplayName,
      profile,
      setProfileField,
      emergencyContacts,
      addEmergencyContact,
      removeEmergencyContact,
      allergies,
      toggleAllergy,
      addCustomAllergy,
      removeCustomAllergy,
      history,
      addScan,
      attachDetailedReport,
      removeScan,
      clearHistory,
      manufacturerCalls,
      addManufacturerCall,
      callApiBaseUrl,
      setCallApiBaseUrl,
      userPhone,
      setUserPhone,
      hydrateFromAccount,
      stats,
      profileGaps,
    ]
  );

  return (
    <AppDataContext.Provider value={value}>
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData(): AppData {
  const context = React.useContext(AppDataContext);
  if (!context) {
    throw new Error('useAppData must be used within an AppDataProvider');
  }
  return context;
}
