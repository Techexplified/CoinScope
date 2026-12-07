import AsyncStorage from "@react-native-async-storage/async-storage";
import { CoinAnalysis } from "./openrouter";
import * as FileSystem from "expo-file-system";

const STORAGE_KEY = "coinscope:scan_history";
const MAX_HISTORY_ITEMS = 50;

export type ScanRecord = {
  id: string;
  /** Permanently stored front-side coin photo. */
  imageUri: string;
  /** Permanently stored reverse-side photo, when the user captured both sides. */
  backImageUri?: string | null;
  analysis: CoinAnalysis;
  scannedAt: number; // epoch ms
};

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function getScanHistory(): Promise<ScanRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ScanRecord[];
    // Newest first.
    return parsed.sort((a, b) => b.scannedAt - a.scannedAt);
  } catch {
    return [];
  }
}

export async function getScanRecordById(
  id: string,
): Promise<ScanRecord | null> {
  const history = await getScanHistory();
  return history.find((record) => record.id === id) ?? null;
}

export async function saveScanRecord(input: {
  imageUri: string;
  backImageUri?: string | null;
  analysis: CoinAnalysis;
}): Promise<ScanRecord> {
  const record: ScanRecord = {
    id: makeId(),
    imageUri: input.imageUri,
    backImageUri: input.backImageUri ?? null,
    analysis: input.analysis,
    scannedAt: Date.now(),
  };

  const existing = await getScanHistory();
  const updated = [record, ...existing].slice(0, MAX_HISTORY_ITEMS);

  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return record;
}

export async function deleteScanRecord(id: string): Promise<void> {
  const existing = await getScanHistory();

  const record = existing.find((r) => r.id === id);

  // A collection entry can reference the same permanent files as scan history.
  // Keep those photos while the coin is still saved in the Collection.
  const collectionImageUris = new Set<string>();
  try {
    const collectionRaw = await AsyncStorage.getItem("@coin_scope_collection");
    const collectionRecords = collectionRaw ? JSON.parse(collectionRaw) : [];
    if (Array.isArray(collectionRecords)) {
      for (const collectionRecord of collectionRecords) {
        if (typeof collectionRecord?.imageUri === "string") {
          collectionImageUris.add(collectionRecord.imageUri);
        }
        if (typeof collectionRecord?.backImageUri === "string") {
          collectionImageUris.add(collectionRecord.backImageUri);
        }
      }
    }
  } catch {
    // A malformed collection cache should not block deletion of scan metadata.
  }

  // Remove both saved sides when no collection entry still references them.
  const imageUris = Array.from(
    new Set([record?.imageUri, record?.backImageUri].filter(Boolean)),
  ) as string[];

  for (const imageUri of imageUris) {
    if (collectionImageUris.has(imageUri)) continue;
    try {
      const info = await FileSystem.getInfoAsync(imageUri);
      if (info.exists) await FileSystem.deleteAsync(imageUri);
    } catch {}
  }

  const updated = existing.filter((r) => r.id !== id);

  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
}

export async function clearScanHistory(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
