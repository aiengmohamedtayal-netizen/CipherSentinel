import React, { createContext, useContext, useState, useEffect } from 'react';
import { EncryptedRecord, TestCase, NavigationTab, ActiveRsaKeyPair } from '../types';
import { INITIAL_VAULT_RECORDS, INITIAL_SECURITY_TEST_CASES } from '../data/reportData';
import {
  generateRsaKeyPair,
  generateRandomAesKey,
  validateEncryptedEnvelope,
} from '../utils/crypto';
import { executeSecurityTestSuite } from '../utils/securityTestSuite';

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
  clearVault: () => void;
  resetSession: () => Promise<void>;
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

  // Key material is deliberately session-only. Persisting extractable private
  // keys or DEKs in browser storage would expose them to same-origin script.
  const [rsaKeyring, setRsaKeyring] = useState<ActiveRsaKeyPair[]>([]);
  const [activeRsaKey, setActiveRsaKey] = useState<ActiveRsaKeyPair | null>(null);
  const [activeAesKeyB64, setActiveAesKeyB64] = useState<string>('');

  // Operations and encrypted envelopes remain in current-tab memory only.
  const [sessionOperationsCount, setSessionOperationsCount] = useState<number>(0);
  const [vaultRecords, setVaultRecords] = useState<EncryptedRecord[]>(INITIAL_VAULT_RECORDS);

  const [testCases, setTestCases] = useState<TestCase[]>(INITIAL_SECURITY_TEST_CASES);
  const [isTestingInProgress, setIsTestingInProgress] = useState<boolean>(false);
  const [lastTestRunTimestamp, setLastTestRunTimestamp] = useState<string | null>(null);
  const [stagedMessage, setStagedMessage] = useState<{ subject: string; body: string } | null>(null);

  // Generate an initial in-memory key pair for this browser tab.
  useEffect(() => {
    let cancelled = false;

    async function initializeSession() {
      const { keyB64 } = generateRandomAesKey();
      setActiveAesKeyB64(keyB64);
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
      }
    }

    initializeSession();
    return () => {
      cancelled = true;
    };
  }, []);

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

  const clearVault = () => {
    setVaultRecords([]);
  };

  const resetSession = async () => {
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
        clearVault,
        resetSession,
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
