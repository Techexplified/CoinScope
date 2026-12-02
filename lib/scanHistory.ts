import AsyncStorage from "@react-native-async-storage/async-storage";
import { CoinAnalysis } from "./openrouter";
import * as FileSystem from "expo-file-system/legacy";

const STORAGE_KEY = "coinscope:scan_history";
const MAX_HISTORY_ITEMS = 50;
const TOTAL_SCAN_COUNT_KEY = "coinscope:total_scan_count";

export type ScanRecord = {
  id: string;
  imageUri: string;
  analysis: CoinAnalysis;
  scannedAt: number; // epoch ms
  /** Optional images included by newer export/import backups. */
  imageMimeType?: string;
  backImageUri?: string;
  backImageMimeType?: string;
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
  imageMimeType?: string;
  backImageUri?: string | null;
  backImageMimeType?: string | null;
}): Promise<ScanRecord> {
  const record: ScanRecord = {
    id: makeId(),
    imageUri: input.imageUri,
    analysis: input.analysis,
    scannedAt: Date.now(),
    imageMimeType: input.imageMimeType ?? "image/jpeg",
    backImageUri: input.backImageUri ?? undefined,
    backImageMimeType: input.backImageMimeType ?? undefined,
  };

  const existing = await getScanHistory();
  const updated = [record, ...existing].slice(0, MAX_HISTORY_ITEMS);

  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

  // Keep a lifetime counter separately because the visible scan history is capped.
  const storedTotal = await AsyncStorage.getItem(TOTAL_SCAN_COUNT_KEY);
  const parsedTotal = storedTotal ? Number.parseInt(storedTotal, 10) : NaN;
  const total = Number.isFinite(parsedTotal) ? Math.max(parsedTotal, existing.length) : existing.length;
  await AsyncStorage.setItem(TOTAL_SCAN_COUNT_KEY, String(total + 1));
  return record;
}

export async function deleteScanRecord(id: string): Promise<void> {
  const existing = await getScanHistory();

  const record = existing.find((r) => r.id === id);

  // Newer records may contain both front and back photographs.
  for (const imageUri of [record?.imageUri, record?.backImageUri]) {
    if (!imageUri) continue;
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


/** Returns the lifetime number of successful coin scans. Older installs are
 * initialized from the scan records that are still available locally. */
export async function getTotalScanCount(): Promise<number> {
  try {
    const stored = await AsyncStorage.getItem(TOTAL_SCAN_COUNT_KEY);
    if (stored !== null) {
      const parsed = Number.parseInt(stored, 10);
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    }
    const existing = await getScanHistory();
    await AsyncStorage.setItem(TOTAL_SCAN_COUNT_KEY, String(existing.length));
    return existing.length;
  } catch {
    return (await getScanHistory()).length;
  }
}
