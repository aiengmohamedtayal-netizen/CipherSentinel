import React, { createContext, useContext, useState, useEffect } from 'react';
import { EncryptedRecord, TestCase, NavigationTab, ActiveRsaKeyPair } from '../types';
import { INITIAL_VAULT_RECORDS, INITIAL_SECURITY_TEST_CASES } from '../data/reportData';
import {
  generateRsaKeyPair,
  generateRandomAesKey,
  validateEncryptedEnvelope,
} from '../utils/crypto';
import { executeSecurityTestSuite } from '../utils/securityTestSuite';
import {
  loadPersistedData,
  saveVaultRecords,
  saveRsaKeyring,
  saveAppState,
  clearVaultRecordsStore,
  clearAllPersistedData,
  isIndexedDbAvailable,
} from '../utils/storage';

interface SessionContextType {
  activeTab: NavigationTab;
  setActiveTab: (tab: NavigationTab) => void;
  activeRsaKey: ActiveRsaKeyPair | null;
  setActiveRsaKey: (key: ActiveRsaKeyPair | null) => void;
  rsaKeyring: ActiveRsaKeyPair[];
  selectRsaKey: (keyId: string) => void;
  importRsaKeyPair: (keyPair: ActiveRsaKeyPair) => void;
  removeRsaKey: (keyId: string) => void;
  generateNewRsaKey: () => Promise<ActiveRsaKeyPair>;
  activeAesKeyB64: string;
  setActiveAesKeyB64: (keyB64: string) => void;
  generateNewAesKey: () => void;
  sessionOperationsCount: number;
  incrementSessionOps: (amount?: number) => void;
  vaultRecords: EncryptedRecord[];
  addVaultRecord: (record: EncryptedRecord) => void;
  importVaultRecords: (records: unknown[]) => number;
  deleteVaultRecord: (recordId: string) => void;
  updateVaultRecord: (record: EncryptedRecord) => void;
  clearPersistedVault: () => Promise<void>;
  resetAllPersistedData: () => Promise<void>;
  isStorageHydrated: boolean;
  storageBackend: 'IndexedDB' | 'Memory';
  testCases: TestCase[];
  runAllTests: () => Promise<void>;
  isTestingInProgress: boolean;
  lastTestRunTimestamp: string | null;
  stagedMessage: { subject: string; body: string } | null;
  stageMessageForEncryption: (msg: { subject: string; body: string }) => void;
  clearStagedMessage: () => void;
}

const SessionContext = createContext<SessionContextType | undefined>(undefined);

export const SessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Primary navigation: Default directly to 'crypto-lab'
  const [activeTab, setActiveTab] = useState<NavigationTab>('crypto-lab');

  // Cryptographic Keys State (Persisted in IndexedDB keyring)
  const [rsaKeyring, setRsaKeyring] = useState<ActiveRsaKeyPair[]>([]);
  const [activeRsaKey, setActiveRsaKey] = useState<ActiveRsaKeyPair | null>(null);
  const [activeAesKeyB64, setActiveAesKeyB64] = useState<string>('');

  // Operations & Persistence State
  const [sessionOperationsCount, setSessionOperationsCount] = useState<number>(0);
  const [vaultRecords, setVaultRecords] = useState<EncryptedRecord[]>(INITIAL_VAULT_RECORDS);
  const [isStorageHydrated, setIsStorageHydrated] = useState<boolean>(false);
  const [storageBackend, setStorageBackend] = useState<'IndexedDB' | 'Memory'>(() =>
    isIndexedDbAvailable() ? 'IndexedDB' : 'Memory'
  );

  const [testCases, setTestCases] = useState<TestCase[]>(INITIAL_SECURITY_TEST_CASES);
  const [isTestingInProgress, setIsTestingInProgress] = useState<boolean>(false);
  const [lastTestRunTimestamp, setLastTestRunTimestamp] = useState<string | null>(null);
  const [stagedMessage, setStagedMessage] = useState<{ subject: string; body: string } | null>(null);

  // Hydrate persistent IndexedDB state on start, generating initial keys only when empty
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const persisted = await loadPersistedData();
      if (cancelled) return;

      setStorageBackend(persisted.backend);
      if (persisted.vaultRecords.length > 0) {
        setVaultRecords(persisted.vaultRecords);
      }
      if (persisted.sessionOperationsCount > 0) {
        setSessionOperationsCount(persisted.sessionOperationsCount);
      }

      if (persisted.activeAesKeyB64) {
        setActiveAesKeyB64(persisted.activeAesKeyB64);
      } else {
        const { keyB64 } = generateRandomAesKey();
        setActiveAesKeyB64(keyB64);
      }

      if (persisted.rsaKeyring.length > 0) {
        setRsaKeyring(persisted.rsaKeyring);
        const preferred =
          persisted.rsaKeyring.find((k) => k.keyId === persisted.activeRsaKeyId) ??
          persisted.rsaKeyring[0];
        setActiveRsaKey(preferred);
        setIsStorageHydrated(true);
        return;
      }

      try {
        const keyPair = await generateRsaKeyPair(3072);
        if (cancelled) return;
        const initialKey: ActiveRsaKeyPair = {
          keyId: keyPair.keyId,
          publicKeyPem: keyPair.publicKeyPem,
          privateKeyPem: keyPair.privateKeyPem,
          publicKeyFingerprint: keyPair.publicKeyFingerprint,
          modulusLength: keyPair.modulusLength,
          createdAt: new Date().toLocaleTimeString(),
        };
        setRsaKeyring([initialKey]);
        setActiveRsaKey(initialKey);
      } catch (err) {
        console.warn('Initial RSA key generation note:', err);
      } finally {
        if (!cancelled) {
          setIsStorageHydrated(true);
        }
      }
    }

    hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist vault records to IndexedDB
  useEffect(() => {
    if (!isStorageHydrated) return;
    saveVaultRecords(vaultRecords).catch((err) => {
      console.warn('Unable to persist vault records:', err);
    });
  }, [vaultRecords, isStorageHydrated]);

  // Persist RSA keyring to IndexedDB
  useEffect(() => {
    if (!isStorageHydrated) return;
    saveRsaKeyring(rsaKeyring).catch((err) => {
      console.warn('Unable to persist RSA keyring:', err);
    });
  }, [rsaKeyring, isStorageHydrated]);

  // Persist active key pointers & session counter to IndexedDB
  useEffect(() => {
    if (!isStorageHydrated) return;
    saveAppState({
      activeRsaKeyId: activeRsaKey?.keyId ?? null,
      activeAesKeyB64,
      sessionOperationsCount,
    }).catch((err) => {
      console.warn('Unable to persist application state:', err);
    });
  }, [activeRsaKey, activeAesKeyB64, sessionOperationsCount, isStorageHydrated]);

  const generateNewRsaKey = async (): Promise<ActiveRsaKeyPair> => {
    const keyPair = await generateRsaKeyPair(3072);
    const newKey: ActiveRsaKeyPair = {
      keyId: keyPair.keyId,
      publicKeyPem: keyPair.publicKeyPem,
      privateKeyPem: keyPair.privateKeyPem,
      publicKeyFingerprint: keyPair.publicKeyFingerprint,
      modulusLength: keyPair.modulusLength,
      createdAt: new Date().toLocaleTimeString(),
    };
    setRsaKeyring((prev) => [newKey, ...prev.filter((k) => k.keyId !== newKey.keyId)]);
    setActiveRsaKey(newKey);
    incrementSessionOps(1);
    return newKey;
  };

  const selectRsaKey = (keyId: string) => {
    const match = rsaKeyring.find((k) => k.keyId === keyId);
    if (match) {
      setActiveRsaKey(match);
    }
  };

  const importRsaKeyPair = (keyPair: ActiveRsaKeyPair) => {
    setRsaKeyring((prev) => [keyPair, ...prev.filter((k) => k.keyId !== keyPair.keyId)]);
    setActiveRsaKey(keyPair);
    incrementSessionOps(1);
  };

  const removeRsaKey = (keyId: string) => {
    setRsaKeyring((prev) => {
      const remaining = prev.filter((k) => k.keyId !== keyId);
      if (activeRsaKey?.keyId === keyId) {
        setActiveRsaKey(remaining[0] ?? null);
      }
      return remaining;
    });
  };

  const generateNewAesKey = () => {
    const { keyB64 } = generateRandomAesKey();
    setActiveAesKeyB64(keyB64);
    incrementSessionOps(1);
  };

  const incrementSessionOps = (amount: number = 1) => {
    setSessionOperationsCount((prev) => prev + amount);
  };

  const addVaultRecord = (record: EncryptedRecord) => {
    setVaultRecords((prev) => [record, ...prev]);
    incrementSessionOps(1);
  };

  const importVaultRecords = (records: unknown[]): number => {
    const valid: EncryptedRecord[] = [];
    for (const item of records) {
      try {
        validateEncryptedEnvelope(item);
        valid.push(item);
      } catch {
        // Skip invalid envelope entries
      }
    }
    if (valid.length === 0) return 0;

    let addedCount = 0;
    setVaultRecords((prev) => {
      const existingIds = new Set(prev.map((r) => r.record_id));
      const fresh = valid.filter((r) => !existingIds.has(r.record_id));
      addedCount = fresh.length;
      return [...fresh, ...prev];
    });
    if (valid.length > 0) {
      incrementSessionOps(1);
    }
    return addedCount || valid.length;
  };

  const deleteVaultRecord = (recordId: string) => {
    setVaultRecords((prev) => prev.filter((r) => r.record_id !== recordId));
  };

  const updateVaultRecord = (record: EncryptedRecord) => {
    setVaultRecords((prev) => prev.map((r) => (r.record_id === record.record_id ? record : r)));
  };

  const clearPersistedVault = async () => {
    setVaultRecords([]);
    await clearVaultRecordsStore();
  };

  const resetAllPersistedData = async () => {
    await clearAllPersistedData();
    setVaultRecords([]);
    setSessionOperationsCount(0);
    const { keyB64 } = generateRandomAesKey();
    setActiveAesKeyB64(keyB64);
    const keyPair = await generateRsaKeyPair(3072);
    const freshKey: ActiveRsaKeyPair = {
      keyId: keyPair.keyId,
      publicKeyPem: keyPair.publicKeyPem,
      privateKeyPem: keyPair.privateKeyPem,
      publicKeyFingerprint: keyPair.publicKeyFingerprint,
      modulusLength: keyPair.modulusLength,
      createdAt: new Date().toLocaleTimeString(),
    };
    setRsaKeyring([freshKey]);
    setActiveRsaKey(freshKey);
  };

  const stageMessageForEncryption = (msg: { subject: string; body: string }) => {
    setStagedMessage(msg);
    setActiveTab('hybrid');
  };

  const clearStagedMessage = () => setStagedMessage(null);

  const runAllTests = async () => {
    setIsTestingInProgress(true);
    try {
      const executed = await executeSecurityTestSuite();
      setTestCases(executed);
      setLastTestRunTimestamp(new Date().toLocaleTimeString());
      incrementSessionOps(executed.length);
    } finally {
      setIsTestingInProgress(false);
    }
  };

  return (
    <SessionContext.Provider
      value={{
        activeTab,
        setActiveTab,
        activeRsaKey,
        setActiveRsaKey,
        rsaKeyring,
        selectRsaKey,
        importRsaKeyPair,
        removeRsaKey,
        generateNewRsaKey,
        activeAesKeyB64,
        setActiveAesKeyB64,
        generateNewAesKey,
        sessionOperationsCount,
        incrementSessionOps,
        vaultRecords,
        addVaultRecord,
        importVaultRecords,
        deleteVaultRecord,
        updateVaultRecord,
        clearPersistedVault,
        resetAllPersistedData,
        isStorageHydrated,
        storageBackend,
        testCases,
        runAllTests,
        isTestingInProgress,
        lastTestRunTimestamp,
        stagedMessage,
        stageMessageForEncryption,
        clearStagedMessage,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
};

export const useSessionActivity = (): SessionContextType => {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSessionActivity must be used within a SessionProvider');
  }
  return context;
};
