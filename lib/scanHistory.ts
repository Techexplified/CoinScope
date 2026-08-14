import AsyncStorage from "@react-native-async-storage/async-storage";
import { CoinAnalysis } from "./openrouter";
import * as FileSystem from "expo-file-system";

const STORAGE_KEY = "coinscope:scan_history";
const MAX_HISTORY_ITEMS = 50;

export type ScanRecord = {
  id: string;
  imageUri: string;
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
  analysis: CoinAnalysis;
}): Promise<ScanRecord> {
  const record: ScanRecord = {
    id: makeId(),
    imageUri: input.imageUri,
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

  if (record?.imageUri) {
    try {
      const info = await FileSystem.getInfoAsync(record.imageUri);

      if (info.exists) {
        await FileSystem.deleteAsync(record.imageUri);
      }
    } catch {}
  }

  const updated = existing.filter((r) => r.id !== id);

  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
}

export async function clearScanHistory(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
