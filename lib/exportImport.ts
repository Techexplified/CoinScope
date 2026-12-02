import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as XLSX from "xlsx";

import { getCollection, saveCollectionRecords } from "./collection";
import { addDownloadItem } from "./downloads";
import type { DownloadItem } from "./downloads";
import { getFavoriteIds, setFavoriteIds } from "./favorites";
import type { CoinAnalysis, PriceGuideRow } from "./openrouter";
import { getScanHistory } from "./scanHistory";
import type { ScanRecord } from "./scanHistory";

export type ExportFormat = "csv" | "xlsx" | "pdf";
export type ExportScope = "all" | "favorites" | "selected";
export type ImportConflictMode = "skip" | "replace" | "keep";

export interface ImportCoin {
  record: ScanRecord;
  favorite: boolean;
  frontImageBase64?: string;
  frontMimeType?: string;
  backImageBase64?: string;
  backMimeType?: string;
}

export interface ImportSummary {
  total: number;
  duplicates: number;
  newCoins: number;
}

export interface ImportResult {
  imported: number;
  replaced: number;
  skipped: number;
}

const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const CSV_MIME = "text/csv";
const PDF_MIME = "application/pdf";
const MAX_EXCEL_CELL_CHARS = 30_000;

const COINSCOPE_EXPORT_SIGNATURE = "COINSCOPE_COLLECTION_EXPORT_V1";
const CSV_EXPORT_MARKER = `#${COINSCOPE_EXPORT_SIGNATURE}`;
const XLSX_MANIFEST_SHEET = "_CoinScope";
const PDF_EXPORT_MARKER = `%${COINSCOPE_EXPORT_SIGNATURE}:`;

function utf8ToBytes(value: string): Uint8Array {
  const encoded = encodeURIComponent(value);
  const bytes: number[] = [];
  for (let index = 0; index < encoded.length; index += 1) {
    if (encoded[index] === "%") {
      bytes.push(parseInt(encoded.slice(index + 1, index + 3), 16));
      index += 2;
    } else {
      bytes.push(encoded.charCodeAt(index));
    }
  }
  return Uint8Array.from(bytes);
}

function bytesToUtf8(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let start = 0; start < bytes.length; start += 4096) {
    const end = Math.min(start + 4096, bytes.length);
    let part = "";
    for (let index = start; index < end; index += 1) {
      part += `%${bytes[index].toString(16).padStart(2, "0")}`;
    }
    parts.push(part);
  }
  return decodeURIComponent(parts.join(""));
}

const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function decodeBase64ToBytes(value: string): Uint8Array {
  const source = value.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!source || source.length % 4 === 1 || /[^A-Za-z0-9+/=]/.test(source)) {
    throw new Error("This CoinScope export contains invalid encoded data.");
  }
  const padding = source.endsWith("==") ? 2 : source.endsWith("=") ? 1 : 0;
  const output = new Uint8Array(Math.floor((source.length * 3) / 4) - padding);
  let outputIndex = 0;
  for (let index = 0; index < source.length; index += 4) {
    const a = BASE64_ALPHABET.indexOf(source[index] || "A");
    const b = BASE64_ALPHABET.indexOf(source[index + 1] || "A");
    const c = BASE64_ALPHABET.indexOf(source[index + 2] || "A");
    const d = BASE64_ALPHABET.indexOf(source[index + 3] || "A");
    if (
      a < 0 ||
      b < 0 ||
      (c < 0 && source[index + 2] !== "=") ||
      (d < 0 && source[index + 3] !== "=")
    ) {
      throw new Error("This CoinScope export contains invalid encoded data.");
    }
    const block =
      (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    if (outputIndex < output.length)
      output[outputIndex++] = (block >> 16) & 0xff;
    if (outputIndex < output.length)
      output[outputIndex++] = (block >> 8) & 0xff;
    if (outputIndex < output.length) output[outputIndex++] = block & 0xff;
  }
  return output;
}

function encodeBytesToBase64(bytes: Uint8Array): string {
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index];
    const hasB = index + 1 < bytes.length;
    const hasC = index + 2 < bytes.length;
    const b = hasB ? bytes[index + 1] : 0;
    const c = hasC ? bytes[index + 2] : 0;
    output += BASE64_ALPHABET[(a >> 2) & 0x3f];
    output += BASE64_ALPHABET[((a & 0x03) << 4) | ((b >> 4) & 0x0f)];
    output += hasB
      ? BASE64_ALPHABET[((b & 0x0f) << 2) | ((c >> 6) & 0x03)]
      : "=";
    output += hasC ? BASE64_ALPHABET[c & 0x3f] : "=";
  }
  return output;
}

function findLastByteSequence(bytes: Uint8Array, sequence: Uint8Array): number {
  for (let start = bytes.length - sequence.length; start >= 0; start -= 1) {
    let matches = true;
    for (let offset = 0; offset < sequence.length; offset += 1) {
      if (bytes[start + offset] !== sequence[offset]) {
        matches = false;
        break;
      }
    }
    if (matches) return start;
  }
  return -1;
}

function validateCoinScopeHeaders(
  headers: string[],
  formatLabel: string,
): void {
  const present = new Set(headers.map(normalizeHeader));
  const missing = CSV_HEADERS.filter(
    (header) => !present.has(normalizeHeader(header)),
  );
  if (missing.length) {
    throw new Error(
      `This ${formatLabel} file is not a CoinScope collection export. Please choose a file exported from CoinScope.`,
    );
  }
}

function readWorkbookManifest(workbook: XLSX.WorkBook): boolean {
  const sheet = workbook.Sheets[XLSX_MANIFEST_SHEET];
  if (!sheet) return false;
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
  });
  const values = new Map<string, string>();
  rows.slice(1).forEach((row) => {
    values.set(String(row[0] ?? "").trim(), String(row[1] ?? "").trim());
  });
  if (
    values.get("signature") !== COINSCOPE_EXPORT_SIGNATURE ||
    values.get("version") !== "1" ||
    values.get("format") !== "xlsx"
  ) {
    throw new Error(
      "This Excel file does not contain a valid CoinScope export signature.",
    );
  }
  return true;
}

function buildPdfManifest(
  records: ScanRecord[],
  prepared: Awaited<ReturnType<typeof prepareExportRows>>,
  favoriteIds: Set<string>,
  includePhotos: boolean,
) {
  return {
    signature: COINSCOPE_EXPORT_SIGNATURE,
    version: 1,
    format: "pdf",
    exportedAt: Date.now(),
    coins: records.map((record) => {
      const preparedCoin = prepared.find(
        (entry) => String(entry.row["Record ID"]) === record.id,
      );
      const front = includePhotos
        ? preparedCoin?.photos.find((photo) => photo.side === "front")
        : undefined;
      const back = includePhotos
        ? preparedCoin?.photos.find((photo) => photo.side === "back")
        : undefined;
      return {
        record: { ...record, imageUri: "", backImageUri: "" },
        favorite: favoriteIds.has(record.id),
        frontImageBase64: front?.base64,
        frontMimeType: front?.mimeType || record.imageMimeType || "image/jpeg",
        backImageBase64: back?.base64,
        backMimeType:
          back?.mimeType || record.backImageMimeType || "image/jpeg",
      };
    }),
  };
}

async function readPdfManifest(uri: string): Promise<ImportCoin[]> {
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const bytes = decodeBase64ToBytes(base64);
  if (
    bytes.length < 8 ||
    bytes[0] !== 0x25 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x44 ||
    bytes[3] !== 0x46 ||
    bytes[4] !== 0x2d
  ) {
    throw new Error("The selected file is not a valid PDF.");
  }

  const marker = utf8ToBytes(PDF_EXPORT_MARKER);
  const markerIndex = findLastByteSequence(bytes, marker);
  const eofIndex = findLastByteSequence(bytes, utf8ToBytes("%%EOF"));
  if (markerIndex < 0 || eofIndex < 0 || markerIndex <= eofIndex) {
    throw new Error(
      "This PDF was not exported by CoinScope. Only CoinScope PDF catalogues can be imported. Please export a new PDF from CoinScope.",
    );
  }

  const payloadStart = markerIndex + marker.length;
  let payloadEnd = payloadStart;
  while (
    payloadEnd < bytes.length &&
    bytes[payloadEnd] !== 0x0a &&
    bytes[payloadEnd] !== 0x0d
  )
    payloadEnd += 1;
  let payloadBase64 = "";
  for (let start = payloadStart; start < payloadEnd; start += 4096) {
    const chunk = bytes.slice(start, Math.min(start + 4096, payloadEnd));
    let text = "";
    for (let index = 0; index < chunk.length; index += 1)
      text += String.fromCharCode(chunk[index]);
    payloadBase64 += text;
  }
  if (!payloadBase64)
    throw new Error("The CoinScope PDF export is missing its collection data.");

  let manifest: unknown;
  try {
    manifest = JSON.parse(bytesToUtf8(decodeBase64ToBytes(payloadBase64)));
  } catch {
    throw new Error(
      "The collection data in this PDF is damaged or incomplete.",
    );
  }
  if (!manifest || typeof manifest !== "object")
    throw new Error(
      "This PDF does not contain a valid CoinScope collection export.",
    );
  const source = manifest as {
    signature?: unknown;
    version?: unknown;
    format?: unknown;
    coins?: unknown;
  };
  if (
    source.signature !== COINSCOPE_EXPORT_SIGNATURE ||
    source.version !== 1 ||
    source.format !== "pdf" ||
    !Array.isArray(source.coins)
  ) {
    throw new Error(
      "This PDF does not contain a valid CoinScope collection export.",
    );
  }
  const imported = parseJsonImport(JSON.stringify({ coins: source.coins }));
  if (!imported.length)
    throw new Error("No coin records were found in this CoinScope PDF export.");
  return imported;
}

const EXPORT_HEADERS = [
  "Record ID",
  "Coin name",
  "Country",
  "Country flag",
  "Year",
  "Denomination",
  "Material",
  "Weight",
  "Diameter",
  "Thickness",
  "Shape",
  "Mint",
  "Rarity",
  "Condition",
  "Currency symbol",
  "Estimated value low",
  "Estimated value high",
  "About",
  "History",
  "Price guide JSON",
  "Favorite",
  "Scanned at",
  "Front image MIME type",
  "Front image base64",
  "Back image MIME type",
  "Back image base64",
] as const;

function safeFilePart(value: string): string {
  return (
    value
      .trim()
      .replace(/[^a-z0-9_-]+/gi, "-")
      .replace(/^-|-$/g, "") || "coins"
  );
}

function escapeCsv(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  // Prevent spreadsheet formula execution when a coin field starts with a formula marker.
  if (/^[\s]*[=+@]/.test(text) || /^[\s]*-[A-Za-z]/.test(text))
    text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const CSV_HEADERS = EXPORT_HEADERS.filter((header) => !/image/i.test(header));

function makeCsv(rows: Array<Record<string, unknown>>): string {
  const lines = [CSV_HEADERS.join(",")];
  for (const row of rows) {
    lines.push(CSV_HEADERS.map((header) => escapeCsv(row[header])).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n${CSV_EXPORT_MARKER}`;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const source = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];
    if (char === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  return rows;
}

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function valueFromRow(
  row: Record<string, unknown>,
  ...names: string[]
): unknown {
  const lookup = new Map(
    Object.entries(row).map(([key, value]) => [normalizeHeader(key), value]),
  );
  for (const name of names) {
    const value = lookup.get(normalizeHeader(name));
    if (value !== undefined && value !== null && String(value).trim() !== "")
      return value;
  }
  return "";
}

function parseNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(String(value ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parsePriceGuide(value: unknown): PriceGuideRow[] {
  if (Array.isArray(value)) return value as PriceGuideRow[];
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed as PriceGuideRow[];
    } catch {
      // Older/hand-edited exports may omit the optional price guide JSON.
    }
  }
  return [];
}

function createAnalysis(row: Record<string, unknown>): CoinAnalysis {
  const priceGuide = parsePriceGuide(
    valueFromRow(row, "Price guide JSON", "Price guide"),
  );
  return {
    name: String(valueFromRow(row, "Coin name", "Name") || "Unknown coin"),
    country: String(valueFromRow(row, "Country") || "Unknown country"),
    countryFlagEmoji: String(valueFromRow(row, "Country flag", "Flag") || ""),
    year: String(valueFromRow(row, "Year") || ""),
    denomination: String(valueFromRow(row, "Denomination") || ""),
    material: String(valueFromRow(row, "Material") || ""),
    weight: String(valueFromRow(row, "Weight") || ""),
    diameter: String(valueFromRow(row, "Diameter") || ""),
    thickness: String(valueFromRow(row, "Thickness") || ""),
    shape: String(valueFromRow(row, "Shape") || ""),
    mint: String(valueFromRow(row, "Mint") || ""),
    rarity: String(valueFromRow(row, "Rarity") || "Common"),
    condition: String(valueFromRow(row, "Condition") || "Good"),
    currencySymbol: String(
      valueFromRow(row, "Currency symbol", "Currency") || "₹",
    ),
    estimatedValueLow: parseNumber(
      valueFromRow(row, "Estimated value low", "Value low"),
    ),
    estimatedValueHigh: parseNumber(
      valueFromRow(row, "Estimated value high", "Value high"),
    ),
    about: String(valueFromRow(row, "About", "About this coin") || ""),
    history: String(valueFromRow(row, "History") || ""),
    priceGuide,
  };
}

function mapRowsToImportedCoins(
  rows: Array<Record<string, unknown>>,
): ImportCoin[] {
  return rows
    .filter((row) => valueFromRow(row, "Coin name", "Name", "Denomination"))
    .map((row, index) => {
      const scannedRaw = valueFromRow(row, "Scanned at", "Created at");
      const scannedAt = parseNumber(scannedRaw, Date.now() + index);
      const id = String(
        valueFromRow(row, "Record ID", "ID") || `import-${Date.now()}-${index}`,
      );
      const record = {
        id,
        imageUri: "",
        analysis: createAnalysis(row),
        scannedAt,
        imageMimeType: String(
          valueFromRow(row, "Front image MIME type") || "image/jpeg",
        ),
        backImageUri: "",
        backImageMimeType: String(
          valueFromRow(row, "Back image MIME type") || "image/jpeg",
        ),
      } as ScanRecord;
      const favoriteRaw = String(
        valueFromRow(row, "Favorite", "Is favorite"),
      ).toLowerCase();
      return {
        record,
        favorite:
          favoriteRaw === "true" ||
          favoriteRaw === "1" ||
          favoriteRaw === "yes",
        frontImageBase64:
          String(valueFromRow(row, "Front image base64") || "") || undefined,
        frontMimeType: String(
          valueFromRow(row, "Front image MIME type") || "image/jpeg",
        ),
        backImageBase64:
          String(valueFromRow(row, "Back image base64") || "") || undefined,
        backMimeType: String(
          valueFromRow(row, "Back image MIME type") || "image/jpeg",
        ),
      };
    });
}

function parseJsonImport(text: string): ImportCoin[] {
  const parsed = JSON.parse(text) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? ((parsed as { coins?: unknown[]; records?: unknown[] }).coins ??
        (parsed as { records?: unknown[] }).records ??
        [])
      : [];
  if (!Array.isArray(list))
    throw new Error("This CoinScope export file is not valid.");

  return list.map((entry, index) => {
    const outer =
      entry && typeof entry === "object"
        ? (entry as Record<string, unknown>)
        : {};
    const source =
      outer.record && typeof outer.record === "object"
        ? (outer.record as Record<string, unknown>)
        : outer;
    const analysis =
      source.analysis && typeof source.analysis === "object"
        ? (source.analysis as CoinAnalysis)
        : createAnalysis(source);
    const record: ScanRecord = {
      id: String(source.id || `import-${Date.now()}-${index}`),
      imageUri: "",
      analysis,
      scannedAt: parseNumber(source.scannedAt, Date.now() + index),
      imageMimeType: String(
        outer.frontMimeType || source.imageMimeType || "image/jpeg",
      ),
      backImageUri: "",
      backImageMimeType: String(
        outer.backMimeType || source.backImageMimeType || "image/jpeg",
      ),
    };
    return {
      record,
      favorite: outer.favorite === true || source.favorite === true,
      frontImageBase64:
        typeof outer.frontImageBase64 === "string"
          ? outer.frontImageBase64
          : undefined,
      frontMimeType: String(
        outer.frontMimeType || source.imageMimeType || "image/jpeg",
      ),
      backImageBase64:
        typeof outer.backImageBase64 === "string"
          ? outer.backImageBase64
          : undefined,
      backMimeType: String(
        outer.backMimeType || source.backImageMimeType || "image/jpeg",
      ),
    };
  });
}

function coinFingerprint(record: ScanRecord): string {
  const analysis = record.analysis;
  return [
    analysis.country,
    analysis.denomination || analysis.name,
    analysis.year,
    analysis.material,
    analysis.mint,
  ]
    .map((part) =>
      String(part ?? "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " "),
    )
    .join("|");
}

export async function getImportSummary(
  coins: ImportCoin[],
): Promise<ImportSummary> {
  const existing = await getCollection();
  const fingerprints = new Set(existing.map(coinFingerprint));
  const duplicates = coins.reduce(
    (count, coin) =>
      count + (fingerprints.has(coinFingerprint(coin.record)) ? 1 : 0),
    0,
  );
  return {
    total: coins.length,
    duplicates,
    newCoins: Math.max(0, coins.length - duplicates),
  };
}

async function ensureImportedImage(
  base64: string | undefined,
  mimeType: string | undefined,
  recordId: string,
  side: "front" | "back",
): Promise<string | undefined> {
  if (!base64 || !FileSystem.documentDirectory) return undefined;
  const directory = `${FileSystem.documentDirectory}coinscope-imported/`;
  const directoryInfo = await FileSystem.getInfoAsync(directory);
  if (!directoryInfo.exists)
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const extension = mimeType?.includes("png")
    ? "png"
    : mimeType?.includes("webp")
      ? "webp"
      : "jpg";
  const safeId = safeFilePart(recordId);
  const uri = `${directory}${safeId}-${side}-${Date.now()}.${extension}`;
  await FileSystem.writeAsStringAsync(uri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return uri;
}

function makeNewId(): string {
  return `import-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function importCoins(
  coins: ImportCoin[],
  mode: ImportConflictMode,
): Promise<ImportResult> {
  const [existing, history] = await Promise.all([
    getCollection(),
    getScanHistory(),
  ]);
  const favorites = new Set(await getFavoriteIds());
  const next = [...existing];
  const result: ImportResult = { imported: 0, replaced: 0, skipped: 0 };
  // Avoid colliding with IDs retained in recent scan history as well as the collection.
  const reservedIds = new Set(
    [...existing, ...history].map((record) => record.id),
  );

  for (const item of coins) {
    const fingerprint = coinFingerprint(item.record);
    const duplicateIndex = next.findIndex(
      (record) => coinFingerprint(record) === fingerprint,
    );

    if (duplicateIndex >= 0 && mode === "skip") {
      result.skipped += 1;
      continue;
    }

    const existingMatch = duplicateIndex >= 0 ? next[duplicateIndex] : null;
    const id =
      existingMatch && mode === "replace"
        ? existingMatch.id
        : !reservedIds.has(item.record.id) && mode !== "keep"
          ? item.record.id
          : makeNewId();

    const frontImageUri = await ensureImportedImage(
      item.frontImageBase64,
      item.frontMimeType,
      id,
      "front",
    );
    const backImageUri = await ensureImportedImage(
      item.backImageBase64,
      item.backMimeType,
      id,
      "back",
    );

    const mergedRecord: ScanRecord = {
      ...item.record,
      id,
      imageUri: frontImageUri || existingMatch?.imageUri || "",
      imageMimeType:
        item.frontMimeType || existingMatch?.imageMimeType || "image/jpeg",
      backImageUri: backImageUri || existingMatch?.backImageUri || "",
      backImageMimeType:
        item.backMimeType || existingMatch?.backImageMimeType || "image/jpeg",
    };

    if (existingMatch && mode === "replace") {
      next[duplicateIndex] = mergedRecord;
      result.replaced += 1;
      reservedIds.add(existingMatch.id);
      if (item.favorite) favorites.add(existingMatch.id);
      else favorites.delete(existingMatch.id);
    } else {
      // Imported records are placed at the top, matching newly added scans.
      next.unshift(mergedRecord);
      reservedIds.add(id);
      result.imported += 1;
      if (item.favorite) favorites.add(id);
    }
  }

  await saveCollectionRecords(next);
  await setFavoriteIds([...favorites]);
  return result;
}

async function readPhotoBase64(
  uri?: string | null,
): Promise<string | undefined> {
  if (!uri) return undefined;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return undefined;
    return await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    return undefined;
  }
}

async function prepareExportRows(
  records: ScanRecord[],
  includePhotos: boolean,
) {
  const favoriteIds = new Set(await getFavoriteIds());
  const prepared: Array<{
    row: Record<string, unknown>;
    photos: Array<{
      recordId: string;
      side: string;
      mimeType: string;
      base64: string;
    }>;
  }> = [];
  for (const record of records) {
    const frontImageBase64 = includePhotos
      ? await readPhotoBase64(record.imageUri)
      : undefined;
    const backImageBase64 = includePhotos
      ? await readPhotoBase64(record.backImageUri)
      : undefined;
    const analysis = record.analysis;
    const frontMimeType = record.imageMimeType || "image/jpeg";
    const backMimeType = record.backImageMimeType || "image/jpeg";
    const row: Record<string, unknown> = {
      "Record ID": record.id,
      "Coin name": analysis.name,
      Country: analysis.country,
      "Country flag": analysis.countryFlagEmoji,
      Year: analysis.year,
      Denomination: analysis.denomination,
      Material: analysis.material,
      Weight: analysis.weight,
      Diameter: analysis.diameter,
      Thickness: analysis.thickness,
      Shape: analysis.shape,
      Mint: analysis.mint,
      Rarity: analysis.rarity,
      Condition: analysis.condition,
      "Currency symbol": analysis.currencySymbol,
      "Estimated value low": analysis.estimatedValueLow,
      "Estimated value high": analysis.estimatedValueHigh,
      About: analysis.about,
      History: analysis.history,
      "Price guide JSON": JSON.stringify(analysis.priceGuide || []),
      Favorite: favoriteIds.has(record.id),
      "Scanned at": record.scannedAt,
      "Front image MIME type": frontMimeType,
      "Front image base64": frontImageBase64 || "",
      "Back image MIME type": backMimeType,
      "Back image base64": backImageBase64 || "",
    };
    const photos = [
      ...(frontImageBase64
        ? [
            {
              recordId: record.id,
              side: "front",
              mimeType: frontMimeType,
              base64: frontImageBase64,
            },
          ]
        : []),
      ...(backImageBase64
        ? [
            {
              recordId: record.id,
              side: "back",
              mimeType: backMimeType,
              base64: backImageBase64,
            },
          ]
        : []),
    ];
    prepared.push({ row, photos });
  }
  return prepared;
}

async function ensureDownloadsDirectory(): Promise<string> {
  if (!FileSystem.documentDirectory)
    throw new Error("The app's document directory is unavailable.");
  const directory = `${FileSystem.documentDirectory}coinscope-downloads/`;
  const info = await FileSystem.getInfoAsync(directory);
  if (!info.exists)
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  return directory;
}

async function registerExport(
  uri: string,
  fileName: string,
  mimeType: string,
  title: string,
): Promise<DownloadItem> {
  const info = await FileSystem.getInfoAsync(uri);
  const item: DownloadItem = {
    id: `export-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    category: "export",
    title,
    fileName,
    uri,
    mimeType,
    sizeBytes:
      info.exists && "size" in info && typeof info.size === "number"
        ? info.size
        : 0,
    createdAt: Date.now(),
  };
  await addDownloadItem(item);
  return item;
}

async function exportCsv(
  records: ScanRecord[],
  _includePhotos: boolean,
): Promise<DownloadItem> {
  // CSV is a compact text format; photo binaries are supported in Excel and PDF only.
  const prepared = await prepareExportRows(records, false);
  const csv = makeCsv(prepared.map((entry) => entry.row));
  const timestamp = Date.now();
  const fileName = `CoinScope-collection-${timestamp}.csv`;
  const uri = `${await ensureDownloadsDirectory()}${fileName}`;
  await FileSystem.writeAsStringAsync(uri, csv);
  return registerExport(uri, fileName, CSV_MIME, "CoinScope collection export");
}

async function exportExcel(
  records: ScanRecord[],
  includePhotos: boolean,
): Promise<DownloadItem> {
  const prepared = await prepareExportRows(records, includePhotos);
  const workbook = XLSX.utils.book_new();
  const rows = prepared.map(({ row }) => {
    const copy = { ...row };
    // Images are stored in the companion Photos sheet to avoid overflowing Excel cell limits.
    delete copy["Front image base64"];
    delete copy["Back image base64"];
    copy["Front photo included"] = prepared.some(
      (entry) =>
        entry.row["Record ID"] === row["Record ID"] &&
        entry.photos.some((photo) => photo.side === "front"),
    );
    copy["Back photo included"] = prepared.some(
      (entry) =>
        entry.row["Record ID"] === row["Record ID"] &&
        entry.photos.some((photo) => photo.side === "back"),
    );
    return copy;
  });
  const coinsSheet = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, coinsSheet, "Coins");

  if (includePhotos) {
    const photoRows: Array<Array<string | number>> = [
      ["Record ID", "Side", "MIME type", "Chunk index", "Base64 data"],
    ];
    for (const entry of prepared) {
      for (const photo of entry.photos) {
        for (
          let offset = 0, chunkIndex = 0;
          offset < photo.base64.length;
          offset += MAX_EXCEL_CELL_CHARS, chunkIndex += 1
        ) {
          photoRows.push([
            photo.recordId,
            photo.side,
            photo.mimeType,
            chunkIndex,
            photo.base64.slice(offset, offset + MAX_EXCEL_CELL_CHARS),
          ]);
        }
      }
    }
    const photosSheet = XLSX.utils.aoa_to_sheet(photoRows);
    XLSX.utils.book_append_sheet(workbook, photosSheet, "CoinScope Photos");
  }

  const manifestSheet = XLSX.utils.aoa_to_sheet([
    ["Key", "Value"],
    ["signature", COINSCOPE_EXPORT_SIGNATURE],
    ["version", "1"],
    ["format", "xlsx"],
  ]);
  XLSX.utils.book_append_sheet(workbook, manifestSheet, XLSX_MANIFEST_SHEET);
  workbook.Workbook = {
    ...workbook.Workbook,
    Sheets: workbook.SheetNames.map((name) => ({
      name,
      Hidden:
        name === XLSX_MANIFEST_SHEET || name === "CoinScope Photos" ? 1 : 0,
    })),
  };

  const base64 = XLSX.write(workbook, {
    bookType: "xlsx",
    type: "base64",
  }) as string;
  const timestamp = Date.now();
  const fileName = `CoinScope-collection-${timestamp}.xlsx`;
  const uri = `${await ensureDownloadsDirectory()}${fileName}`;
  await FileSystem.writeAsStringAsync(uri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return registerExport(
    uri,
    fileName,
    XLSX_MIME,
    "CoinScope collection Excel export",
  );
}

function htmlEscape(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char] || char,
  );
}

async function exportPdf(
  records: ScanRecord[],
  includePhotos: boolean,
): Promise<DownloadItem> {
  const prepared = await prepareExportRows(records, includePhotos);
  const favoriteIds = new Set(await getFavoriteIds());
  const rows = prepared.map(({ row, photos }) => {
    const photoHtml =
      includePhotos && photos.length
        ? `<div class="photos">${photos.map((photo) => `<img src="data:${photo.mimeType};base64,${photo.base64}" />`).join("")}</div>`
        : `<div class="photos"><span class="photo-placeholder">◉</span></div>`;
    const favorite = favoriteIds.has(String(row["Record ID"])) ? " *" : "";
    return `
      <article class="coin-row">
        ${photoHtml}
        <div class="coin-details">
          <strong>${htmlEscape(row["Coin name"])}${favorite}</strong>
          <span>${htmlEscape(row.Country)} · ${htmlEscape(row.Year)} · ${htmlEscape(row.Material)}</span>
          <small>${htmlEscape(row.Condition)} · ${htmlEscape(row.Rarity)}</small>
        </div>
        <b class="value">${htmlEscape(row["Currency symbol"])}${htmlEscape(row["Estimated value low"])} – ${htmlEscape(row["Currency symbol"])}${htmlEscape(row["Estimated value high"])}</b>
      </article>`;
  });

  // Keep the PDF catalogue compact and scannable, like the in-app file preview.
  // Eight entries per printed page keeps the catalogue readable on mobile previews.
  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const pages: string[] = [];
  for (let index = 0; index < rows.length; index += pageSize) {
    const pageNumber = Math.floor(index / pageSize) + 1;
    pages.push(`
      <section class="page">
        <header>
          <div class="mark">✦</div>
          <div><h1>My coin collection</h1><small>${records.length} coins · exported ${htmlEscape(new Date().toLocaleDateString())}</small></div>
        </header>
        <div class="page-heading"><strong>Collection catalogue</strong><span>* = favourite</span></div>
        ${rows.slice(index, index + pageSize).join("")}
        <footer><span>Values are estimates for guidance only.</span><span>Page ${pageNumber} of ${pageCount}</span></footer>
      </section>`);
  }

  const html = `<!doctype html><html><head><meta charset="utf-8"/><style>
    @page{size:A4;margin:24px}*{box-sizing:border-box}body{font-family:Georgia,serif;color:#25211d;margin:0;font-size:10px}
    .page{page-break-after:always;page-break-inside:avoid}.page:last-child{page-break-after:auto}
    header{display:flex;align-items:center;gap:10px;background:#252e29;color:#eee9e0;padding:12px 14px;margin-bottom:15px}
    .mark{width:30px;height:30px;border-radius:8px;background:#101512;color:#d7a867;display:flex;align-items:center;justify-content:center;font-size:19px}
    header h1{font-size:15px;margin:0 0 3px;color:#e7c18b}header small{font-size:7px;color:#ded8cc}
    .page-heading{display:flex;justify-content:space-between;align-items:center;font-size:10px;margin:0 0 8px;padding:0 2px 7px;border-bottom:1px solid #ddd4c8}
    .page-heading span{color:#756d63;font-size:8px}
    .coin-row{display:flex;align-items:center;gap:8px;min-height:54px;padding:6px 2px;border-bottom:1px solid #ded9d1;page-break-inside:avoid}
    .photos{display:flex;gap:3px;flex:0 0 62px;align-items:center}.photos img,.photo-placeholder{width:28px;height:28px;border-radius:50%;border:1px solid #b8b6ad;object-fit:cover;background:#e9e7e0}.photo-placeholder{display:flex;align-items:center;justify-content:center;color:#888}
    .coin-details{display:flex;flex:1;min-width:0;flex-direction:column;gap:3px}.coin-details strong{font-size:9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.coin-details span{font-size:7px;color:#756d63;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.coin-details small{font-size:6.5px;color:#756d63}
    .value{font-size:7.5px;color:#936039;white-space:nowrap;text-align:right;max-width:90px}
    footer{display:flex;justify-content:space-between;margin-top:10px;padding-top:5px;color:#8a837a;font-size:7px}
  </style></head><body>${pages.join("")}</body></html>`;
  const printed = await Print.printToFileAsync({ html });
  const favoriteIdsForManifest = new Set(await getFavoriteIds());
  const manifest = buildPdfManifest(
    records,
    prepared,
    favoriteIdsForManifest,
    includePhotos,
  );
  const manifestBase64 = encodeBytesToBase64(
    utf8ToBytes(JSON.stringify(manifest)),
  );
  const sourcePdfBase64 = await FileSystem.readAsStringAsync(printed.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const sourcePdfBytes = decodeBase64ToBytes(sourcePdfBase64);
  const manifestTrailer = utf8ToBytes(
    `\n${PDF_EXPORT_MARKER}${manifestBase64}\n`,
  );
  const completePdfBytes = new Uint8Array(
    sourcePdfBytes.length + manifestTrailer.length,
  );
  completePdfBytes.set(sourcePdfBytes, 0);
  completePdfBytes.set(manifestTrailer, sourcePdfBytes.length);

  const fileName = `CoinScope-catalogue-${Date.now()}.pdf`;
  const uri = `${await ensureDownloadsDirectory()}${fileName}`;
  await FileSystem.writeAsStringAsync(
    uri,
    encodeBytesToBase64(completePdfBytes),
    {
      encoding: FileSystem.EncodingType.Base64,
    },
  );
  return registerExport(uri, fileName, PDF_MIME, "CoinScope PDF catalogue");
}

export async function exportCollection(
  records: ScanRecord[],
  format: ExportFormat,
  includePhotos: boolean,
): Promise<DownloadItem> {
  if (!records.length) throw new Error("There are no coins to export.");
  if (format === "csv") return exportCsv(records, includePhotos);
  if (format === "xlsx") return exportExcel(records, includePhotos);
  return exportPdf(records, includePhotos);
}

function rowsFromCsv(text: string): Array<Record<string, unknown>> {
  const parsed = parseCsv(text).filter(
    (row) => !(row.length === 1 && row[0].trim() === CSV_EXPORT_MARKER),
  );
  if (parsed.length < 2)
    throw new Error("This CSV does not contain a CoinScope collection export.");
  const headers = parsed[0].map((header) => String(header ?? "").trim());
  validateCoinScopeHeaders(headers, "CSV");
  return parsed
    .slice(1)
    .map((values) =>
      Object.fromEntries(
        headers.map((header, index) => [header, values[index] ?? ""]),
      ),
    );
}

function parsePhotoWorksheet(
  workbook: XLSX.WorkBook,
): Map<
  string,
  { front?: string; back?: string; frontMime?: string; backMime?: string }
> {
  const result = new Map<
    string,
    { front?: string; back?: string; frontMime?: string; backMime?: string }
  >();
  const sheet = workbook.Sheets["CoinScope Photos"];
  if (!sheet) return result;
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
  });
  const grouped = new Map<
    string,
    Array<{ side: string; mime: string; index: number; chunk: string }>
  >();
  for (const row of rows) {
    const id = String(row["Record ID"] ?? "");
    if (!id) continue;
    const list = grouped.get(id) ?? [];
    list.push({
      side: String(row.Side ?? "front"),
      mime: String(row["MIME type"] ?? "image/jpeg"),
      index: parseNumber(row["Chunk index"]),
      chunk: String(row["Base64 data"] ?? ""),
    });
    grouped.set(id, list);
  }
  for (const [id, list] of grouped) {
    const front = list
      .filter((part) => part.side === "front")
      .sort((a, b) => a.index - b.index);
    const back = list
      .filter((part) => part.side === "back")
      .sort((a, b) => a.index - b.index);
    result.set(id, {
      front: front.length
        ? front.map((part) => part.chunk).join("")
        : undefined,
      back: back.length ? back.map((part) => part.chunk).join("") : undefined,
      frontMime: front[0]?.mime,
      backMime: back[0]?.mime,
    });
  }
  return result;
}

export async function parseImportFile(
  uri: string,
  fileName: string,
): Promise<ImportCoin[]> {
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return readPdfManifest(uri);

  if (extension === "csv") {
    const contents = await FileSystem.readAsStringAsync(uri);
    const coins = mapRowsToImportedCoins(rowsFromCsv(contents));
    if (!coins.length)
      throw new Error(
        "No coin records were found in this CoinScope CSV export.",
      );
    return coins;
  }

  if (extension === "xlsx") {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const fileBytes = decodeBase64ToBytes(base64);
    if (
      fileBytes.length < 4 ||
      fileBytes[0] !== 0x50 ||
      fileBytes[1] !== 0x4b
    ) {
      throw new Error("This file is not a valid Excel (.xlsx) workbook.");
    }
    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(base64, { type: "base64" });
    } catch {
      throw new Error("This Excel workbook could not be opened.");
    }
    const sheetName = workbook.SheetNames.includes("Coins") ? "Coins" : "";
    if (!sheetName) {
      throw new Error(
        "This Excel file is not a CoinScope export. The required Coins worksheet is missing.",
      );
    }
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[sheetName],
      { defval: "" },
    );
    const headers = rows.length ? Object.keys(rows[0]) : [];
    validateCoinScopeHeaders(headers, "Excel");
    // New CoinScope workbooks carry a hidden signature sheet. Older CoinScope
    // exports are accepted only when their full CoinScope column schema matches.
    readWorkbookManifest(workbook);
    const photos = parsePhotoWorksheet(workbook);
    const coins = mapRowsToImportedCoins(rows).map((coin) => {
      const media = photos.get(coin.record.id);
      return {
        ...coin,
        frontImageBase64: media?.front,
        frontMimeType: media?.frontMime || coin.frontMimeType,
        backImageBase64: media?.back,
        backMimeType: media?.backMime || coin.backMimeType,
      };
    });
    if (!coins.length)
      throw new Error(
        "No coin records were found in this CoinScope Excel export.",
      );
    return coins;
  }

  throw new Error(
    "Unsupported file type. Import only CoinScope exports in PDF, CSV, or Excel (.xlsx) format.",
  );
}

export async function pickImportFile(): Promise<DocumentPicker.DocumentPickerAsset | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [PDF_MIME, CSV_MIME, XLSX_MIME],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  return result.assets[0];
}

export interface ExportFilePreviewData {
  sheetName?: string;
  sheetCount?: number;
  columns: string[];
  rows: string[][];
  totalRows: number;
}

function previewValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function buildPreviewData(
  matrix: unknown[][],
  sheetName?: string,
): ExportFilePreviewData {
  if (!matrix.length) return { sheetName, columns: [], rows: [], totalRows: 0 };
  const rawHeaders = matrix[0].map(previewValue);
  // Image payloads can be very large and are kept in the workbook's Photos
  // worksheet. Keep the text preview readable without rendering base64 cells.
  const visibleIndices = rawHeaders
    .map((header, index) => ({ header, index }))
    .filter(({ header }) => !/image/i.test(header));
  const columns = visibleIndices.map(({ header }) => header || "Column");
  const rows = matrix
    .slice(1, 13)
    .map((row) => visibleIndices.map(({ index }) => previewValue(row[index])));
  return {
    sheetName,
    columns,
    rows,
    totalRows: Math.max(0, matrix.length - 1),
  };
}

/** Reads a small, display-friendly preview from a generated or imported file. */
export async function getExportFilePreview(
  uri: string,
  fileName: string,
): Promise<ExportFilePreviewData> {
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension === "csv") {
    const contents = await FileSystem.readAsStringAsync(uri);
    const parsed = parseCsv(contents).filter(
      (row) => !(row.length === 1 && row[0].trim() === CSV_EXPORT_MARKER),
    );
    return buildPreviewData(
      parsed.map((row) => row as unknown[]),
      "CSV",
    );
  }

  if (extension === "xlsx") {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const workbook = XLSX.read(base64, { type: "base64", cellDates: true });
    const sheetName = workbook.SheetNames.includes("Coins") ? "Coins" : "";
    if (!sheetName) throw new Error("This is not a CoinScope Excel export.");
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(
      workbook.Sheets[sheetName],
      {
        header: 1,
        defval: "",
        raw: false,
      },
    );
    const visibleSheets = workbook.SheetNames.filter(
      (name) => name !== XLSX_MANIFEST_SHEET && name !== "CoinScope Photos",
    );
    return {
      ...buildPreviewData(matrix, sheetName),
      sheetCount: visibleSheets.length,
    };
  }

  if (extension === "pdf") {
    const coins = await readPdfManifest(uri);
    const matrix: unknown[][] = [
      [
        "Name",
        "Country",
        "Year",
        "Denomination",
        "Material",
        "Value low",
        "Value high",
        "Condition",
        "Rarity",
      ],
      ...coins.map(({ record }) => [
        record.analysis.name,
        record.analysis.country,
        record.analysis.year,
        record.analysis.denomination,
        record.analysis.material,
        record.analysis.estimatedValueLow,
        record.analysis.estimatedValueHigh,
        record.analysis.condition,
        record.analysis.rarity,
      ]),
    ];
    return buildPreviewData(matrix, "PDF catalogue");
  }

  throw new Error(
    "Preview is available for CoinScope PDF, CSV, and Excel (.xlsx) exports.",
  );
}
