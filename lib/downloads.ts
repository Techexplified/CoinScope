import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

const DOWNLOADS_KEY = "coinscope:downloads:v1";
const DOWNLOAD_DIRECTORY_KEY = "coinscope:pdf-download-directory";
const LEGACY_MIGRATION_KEY = "coinscope:downloads:legacy-migrated:v1";

export type DownloadCategory = "report" | "export";

export interface DownloadItem {
  id: string;
  category: DownloadCategory;
  title: string;
  fileName: string;
  /** App-owned file URI used by the Downloads screen for sharing/opening. */
  uri: string;
  /** Optional public Downloads/SAF URI, used for best-effort deletion. */
  externalUri?: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
}

function isDownloadItem(value: unknown): value is DownloadItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<DownloadItem>;
  return (
    typeof item.id === "string" &&
    (item.category === "report" || item.category === "export") &&
    typeof item.title === "string" &&
    typeof item.fileName === "string" &&
    typeof item.uri === "string" &&
    typeof item.mimeType === "string" &&
    typeof item.sizeBytes === "number" &&
    typeof item.createdAt === "number"
  );
}

async function readStoredItems(): Promise<DownloadItem[]> {
  try {
    const raw = await AsyncStorage.getItem(DOWNLOADS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isDownloadItem)
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

function fileNameFromUri(uri: string): string {
  const lastSegment = uri.split("/").pop() || uri;
  try {
    return decodeURIComponent(lastSegment).split("/").pop() || lastSegment;
  } catch {
    return lastSegment.split("/").pop() || lastSegment;
  }
}

function legacyReportDetails(fileName: string, fallbackTime: number) {
  const baseName = fileName.replace(/\.pdf$/i, "");
  const parts = baseName.split("-");
  const possibleTimestamp = parts[parts.length - 1];
  const createdAt = /^\d{13}$/.test(possibleTimestamp)
    ? Number(possibleTimestamp)
    : fallbackTime;
  const hasTimestamp =
    createdAt !== fallbackTime || /^\d{13}$/.test(possibleTimestamp);
  const yearIndex = parts.length - (hasTimestamp ? 2 : 1);
  const year = /^\d{4}$/.test(parts[yearIndex] || "") ? parts[yearIndex] : "";
  const nameEnd = year ? yearIndex : parts.length - (hasTimestamp ? 1 : 0);
  const coinName = parts
    .slice(1, nameEnd)
    .join(" ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  return {
    title: `${coinName || "Coin"}${year ? ` (${year})` : ""} report`,
    createdAt,
  };
}

/**
 * Imports PDFs created by older CoinScope versions. Earlier releases saved
 * directly to Android Downloads or the iOS Documents directory without
 * maintaining an in-app index, so discover those known CoinScope filenames
 * once and add an app-owned copy to the new Downloads list.
 */
async function migrateLegacyReports(
  items: DownloadItem[],
): Promise<DownloadItem[]> {
  if (Platform.OS !== "android" && Platform.OS !== "ios") return items;

  const alreadyMigrated = await AsyncStorage.getItem(LEGACY_MIGRATION_KEY);
  if (alreadyMigrated === "true") return items;

  let legacyFiles: Array<{ uri: string; fileName: string; external: boolean }> =
    [];
  try {
    if (Platform.OS === "android") {
      const directoryUri = await AsyncStorage.getItem(DOWNLOAD_DIRECTORY_KEY);
      if (!directoryUri) return items;
      const uris =
        await FileSystem.StorageAccessFramework.readDirectoryAsync(
          directoryUri,
        );
      legacyFiles = uris
        .map((uri) => ({ uri, fileName: fileNameFromUri(uri), external: true }))
        .filter(
          (file) =>
            file.fileName.startsWith("CoinScope-") &&
            !items.some((item) => item.externalUri === file.uri),
        );
    } else if (FileSystem.documentDirectory) {
      const names = await FileSystem.readDirectoryAsync(
        FileSystem.documentDirectory,
      );
      legacyFiles = names
        .filter((name) => name.startsWith("CoinScope-") && /\.pdf$/i.test(name))
        .map((fileName) => ({
          uri: `${FileSystem.documentDirectory}${fileName}`,
          fileName,
          external: false,
        }))
        .filter(
          (file) => !items.some((item) => item.fileName === file.fileName),
        );
    }
  } catch (error) {
    // A revoked SAF grant or inaccessible documents folder can be retried
    // the next time the Downloads page is opened.
    console.warn("Could not inspect legacy CoinScope downloads:", error);
    return items;
  }

  if (!legacyFiles.length) {
    await AsyncStorage.setItem(LEGACY_MIGRATION_KEY, "true");
    return items;
  }

  const directoryUri = FileSystem.documentDirectory
    ? `${FileSystem.documentDirectory}coinscope-downloads/`
    : null;
  if (!directoryUri) return items;

  try {
    const directoryInfo = await FileSystem.getInfoAsync(directoryUri);
    if (!directoryInfo.exists) {
      await FileSystem.makeDirectoryAsync(directoryUri, {
        intermediates: true,
      });
    }
  } catch (error) {
    console.warn("Could not prepare CoinScope downloads storage:", error);
    return items;
  }

  const migrated: DownloadItem[] = [];
  for (const file of legacyFiles) {
    try {
      const normalizedName = /\.pdf$/i.test(file.fileName)
        ? file.fileName
        : `${file.fileName}.pdf`;
      const safeName = normalizedName.replace(/[^a-z0-9._-]/gi, "-");
      const destination = `${directoryUri}legacy-${safeName}`;
      await FileSystem.copyAsync({ from: file.uri, to: destination });
      const info = await FileSystem.getInfoAsync(destination);
      const fileName = normalizedName;
      const details = legacyReportDetails(file.fileName, Date.now());
      migrated.push({
        id: `legacy-${file.fileName}`,
        category: "report",
        title: details.title,
        fileName,
        uri: destination,
        externalUri: file.external ? file.uri : undefined,
        mimeType: "application/pdf",
        sizeBytes:
          info.exists && "size" in info && typeof info.size === "number"
            ? info.size
            : 0,
        createdAt: details.createdAt,
      });
    } catch (error) {
      console.warn(
        `Could not import earlier download ${file.fileName}:`,
        error,
      );
    }
  }

  if (migrated.length) {
    const next = [...migrated, ...items].sort(
      (a, b) => b.createdAt - a.createdAt,
    );
    await AsyncStorage.setItem(DOWNLOADS_KEY, JSON.stringify(next));
    // Only mark migration complete after every discovered file was imported.
    if (migrated.length === legacyFiles.length) {
      await AsyncStorage.setItem(LEGACY_MIGRATION_KEY, "true");
    }
    return next;
  }

  return items;
}

export async function getDownloadItems(): Promise<DownloadItem[]> {
  const items = await readStoredItems();
  return migrateLegacyReports(items);
}

export async function addDownloadItem(item: DownloadItem): Promise<void> {
  const current = await getDownloadItems();
  const next = [item, ...current.filter((saved) => saved.id !== item.id)];
  await AsyncStorage.setItem(DOWNLOADS_KEY, JSON.stringify(next));
}

export async function removeDownloadItem(id: string): Promise<void> {
  const current = await getDownloadItems();
  await AsyncStorage.setItem(
    DOWNLOADS_KEY,
    JSON.stringify(current.filter((item) => item.id !== id)),
  );
  // Prevent an older on-device PDF from being re-imported after the user
  // explicitly removes its entry from the in-app Downloads list.
  await AsyncStorage.setItem(LEGACY_MIGRATION_KEY, "true");
}

/** Clears only CoinScope's in-app download index. Device files are left untouched. */
export async function clearDownloadItems(): Promise<void> {
  await AsyncStorage.removeItem(DOWNLOADS_KEY);
  await AsyncStorage.setItem(LEGACY_MIGRATION_KEY, "true");
}
