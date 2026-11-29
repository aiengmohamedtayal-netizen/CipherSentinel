import { ActiveRsaKeyPair, EncryptedRecord } from '../types';
import { validateEncryptedEnvelope } from './crypto';

const DB_NAME = 'CipherSentinelDB';
const DB_VERSION = 1;
const STORE_VAULT = 'vault_records';
const STORE_KEYRING = 'rsa_keyring';
const STORE_STATE = 'app_state';
const STATE_KEY = 'active';

export interface PersistedAppState {
  id: string;
  activeRsaKeyId: string | null;
  activeAesKeyB64: string;
  sessionOperationsCount: number;
}

export interface PersistedSessionData {
  vaultRecords: EncryptedRecord[];
  rsaKeyring: ActiveRsaKeyPair[];
  activeRsaKeyId: string | null;
  activeAesKeyB64: string;
  sessionOperationsCount: number;
  backend: 'IndexedDB' | 'Memory';
}

export function isIndexedDbAvailable(): boolean {
  return typeof globalThis !== 'undefined' && typeof globalThis.indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }

    const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_VAULT)) {
        db.createObjectStore(STORE_VAULT, { keyPath: 'record_id' });
      }
      if (!db.objectStoreNames.contains(STORE_KEYRING)) {
        db.createObjectStore(STORE_KEYRING, { keyPath: 'keyId' });
      }
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

function readAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error ?? new Error(`Failed reading ${storeName}`));
  });
}

function isValidRsaKeyPair(candidate: unknown): candidate is ActiveRsaKeyPair {
  if (!candidate || typeof candidate !== 'object') return false;
  const k = candidate as Record<string, unknown>;
  return (
    typeof k.keyId === 'string' &&
    k.keyId.length > 0 &&
    typeof k.publicKeyPem === 'string' &&
    k.publicKeyPem.includes('PUBLIC KEY') &&
    typeof k.privateKeyPem === 'string' &&
    k.privateKeyPem.includes('PRIVATE KEY') &&
    typeof k.publicKeyFingerprint === 'string' &&
    typeof k.modulusLength === 'number'
  );
}

export async function loadPersistedData(): Promise<PersistedSessionData> {
  if (!isIndexedDbAvailable()) {
    return {
      vaultRecords: [],
      rsaKeyring: [],
      activeRsaKeyId: null,
      activeAesKeyB64: '',
      sessionOperationsCount: 0,
      backend: 'Memory',
    };
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    const [rawRecords, rawKeys, rawStates] = await Promise.all([
      readAllFromStore<unknown>(db, STORE_VAULT),
      readAllFromStore<unknown>(db, STORE_KEYRING),
      readAllFromStore<PersistedAppState>(db, STORE_STATE),
    ]);

    const vaultRecords: EncryptedRecord[] = [];
    for (const item of rawRecords) {
      try {
        validateEncryptedEnvelope(item);
        vaultRecords.push(item);
      } catch {
        // Ignore corrupted records safely
      }
    }
    vaultRecords.sort((a, b) => b.created_at.localeCompare(a.created_at));

    const rsaKeyring = rawKeys.filter(isValidRsaKeyPair);
    const stateRow = rawStates.find((s) => s.id === STATE_KEY);

    return {
      vaultRecords,
      rsaKeyring,
      activeRsaKeyId: stateRow?.activeRsaKeyId ?? null,
      activeAesKeyB64: typeof stateRow?.activeAesKeyB64 === 'string' ? stateRow.activeAesKeyB64 : '',
      sessionOperationsCount:
        typeof stateRow?.sessionOperationsCount === 'number' && Number.isFinite(stateRow.sessionOperationsCount)
          ? stateRow.sessionOperationsCount
          : 0,
      backend: 'IndexedDB',
    };
  } catch {
    return {
      vaultRecords: [],
      rsaKeyring: [],
      activeRsaKeyId: null,
      activeAesKeyB64: '',
      sessionOperationsCount: 0,
      backend: 'Memory',
    };
  } finally {
    db?.close();
  }
}

async function replaceStoreContents<T>(storeName: string, items: T[]): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.clear();
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`Failed writing ${storeName}`));
    });
  } finally {
    db?.close();
  }
}

export async function saveVaultRecords(records: EncryptedRecord[]): Promise<void> {
  await replaceStoreContents(STORE_VAULT, records);
}

export async function saveRsaKeyring(keys: ActiveRsaKeyPair[]): Promise<void> {
  await replaceStoreContents(STORE_KEYRING, keys);
}

export async function saveAppState(state: Omit<PersistedAppState, 'id'>): Promise<void> {
  await replaceStoreContents<PersistedAppState>(STORE_STATE, [{ id: STATE_KEY, ...state }]);
}

export async function clearVaultRecordsStore(): Promise<void> {
  await replaceStoreContents(STORE_VAULT, []);
}

export async function clearAllPersistedData(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction([STORE_VAULT, STORE_KEYRING, STORE_STATE], 'readwrite');
      tx.objectStore(STORE_VAULT).clear();
      tx.objectStore(STORE_KEYRING).clear();
      tx.objectStore(STORE_STATE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed clearing IndexedDB'));
    });
  } finally {
    db?.close();
  }
}
