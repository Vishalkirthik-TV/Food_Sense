import * as React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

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
  /** Barcode scans: every allergen the product declares (not just yours) */
  productAllergens?: string[];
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
  addScan: (record: Omit<ScanRecord, 'id' | 'timestamp'>) => void;
  removeScan: (id: string) => void;
  clearHistory: () => void;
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
};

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
        ] = await Promise.all([
          AsyncStorage.getItem(KEYS.name),
          AsyncStorage.getItem(KEYS.profile),
          AsyncStorage.getItem(KEYS.contacts),
          AsyncStorage.getItem(KEYS.allergies),
          AsyncStorage.getItem(KEYS.history),
        ]);
        if (name) setDisplayNameState(getStoredDisplayName(name));
        if (storedProfile)
          setProfile({ ...EMPTY_PROFILE, ...JSON.parse(storedProfile) });
        if (storedContacts) setEmergencyContacts(JSON.parse(storedContacts));
        if (storedAllergies) setAllergies(JSON.parse(storedAllergies));
        if (storedHistory) setHistory(JSON.parse(storedHistory));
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
      setHistory((prev) => {
        const next = [
          { ...record, id: `${Date.now()}`, timestamp: Date.now() },
          ...prev,
        ].slice(0, 100); // keep the last 100 scans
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
      removeScan,
      clearHistory,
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
      removeScan,
      clearHistory,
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
