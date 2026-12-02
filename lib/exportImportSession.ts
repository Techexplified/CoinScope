import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ScanRecord } from "./scanHistory";
import type { ExportFormat } from "./exportImport";

const COMPLETION_KEY = "coinscope:export-import:last-completion:v1";

export type ImportCompletionFormat = ExportFormat | "json";

export interface ExportImportCompletion {
  action: "export" | "import";
  fileName: string;
  fileUri: string;
  mimeType: string;
  sizeBytes: number;
  coinCount: number;
  format: ImportCompletionFormat;
  summary: string;
  previewRecords: ScanRecord[];
  favoriteIds: string[];
  createdAt: number;
}

export async function saveExportImportCompletion(
  completion: ExportImportCompletion,
): Promise<void> {
  await AsyncStorage.setItem(COMPLETION_KEY, JSON.stringify(completion));
}

export async function getExportImportCompletion(): Promise<ExportImportCompletion | null> {
  try {
    const raw = await AsyncStorage.getItem(COMPLETION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ExportImportCompletion>;
    if (
      (parsed.action !== "export" && parsed.action !== "import") ||
      typeof parsed.fileName !== "string" ||
      typeof parsed.fileUri !== "string" ||
      !Array.isArray(parsed.previewRecords)
    ) return null;
    return parsed as ExportImportCompletion;
  } catch {
    return null;
  }
}

export async function clearExportImportCompletion(): Promise<void> {
  await AsyncStorage.removeItem(COMPLETION_KEY);
}
