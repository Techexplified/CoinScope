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

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const CSV_MIME = "text/csv";
const PDF_MIME = "application/pdf";
const MAX_EXCEL_CELL_CHARS = 30_000;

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
  return value.trim().replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "") || "coins";
}

function escapeCsv(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  // Prevent spreadsheet formula execution when a coin field starts with a formula marker.
  if (/^[\s]*[=+@]/.test(text) || /^[\s]*-[A-Za-z]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const CSV_HEADERS = EXPORT_HEADERS.filter((header) => !/image/i.test(header));

function makeCsv(rows: Array<Record<string, unknown>>): string {
  const lines = [CSV_HEADERS.join(",")];
  for (const row of rows) {
    lines.push(CSV_HEADERS.map((header) => escapeCsv(row[header])).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}`;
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
  return String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function valueFromRow(row: Record<string, unknown>, ...names: string[]): unknown {
  const lookup = new Map(Object.entries(row).map(([key, value]) => [normalizeHeader(key), value]));
  for (const name of names) {
    const value = lookup.get(normalizeHeader(name));
    if (value !== undefined && value !== null && String(value).trim() !== "") return value;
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
  const priceGuide = parsePriceGuide(valueFromRow(row, "Price guide JSON", "Price guide"));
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
    currencySymbol: String(valueFromRow(row, "Currency symbol", "Currency") || "₹"),
    estimatedValueLow: parseNumber(valueFromRow(row, "Estimated value low", "Value low")),
    estimatedValueHigh: parseNumber(valueFromRow(row, "Estimated value high", "Value high")),
    about: String(valueFromRow(row, "About", "About this coin") || ""),
    history: String(valueFromRow(row, "History") || ""),
    priceGuide,
  };
}

function mapRowsToImportedCoins(rows: Array<Record<string, unknown>>): ImportCoin[] {
  return rows
    .filter((row) => valueFromRow(row, "Coin name", "Name", "Denomination"))
    .map((row, index) => {
      const scannedRaw = valueFromRow(row, "Scanned at", "Created at");
      const scannedAt = parseNumber(scannedRaw, Date.now() + index);
      const id = String(valueFromRow(row, "Record ID", "ID") || `import-${Date.now()}-${index}`);
      const record = {
        id,
        imageUri: "",
        analysis: createAnalysis(row),
        scannedAt,
        imageMimeType: String(valueFromRow(row, "Front image MIME type") || "image/jpeg"),
        backImageUri: "",
        backImageMimeType: String(valueFromRow(row, "Back image MIME type") || "image/jpeg"),
      } as ScanRecord;
      const favoriteRaw = String(valueFromRow(row, "Favorite", "Is favorite")).toLowerCase();
      return {
        record,
        favorite: favoriteRaw === "true" || favoriteRaw === "1" || favoriteRaw === "yes",
        frontImageBase64: String(valueFromRow(row, "Front image base64") || "") || undefined,
        frontMimeType: String(valueFromRow(row, "Front image MIME type") || "image/jpeg"),
        backImageBase64: String(valueFromRow(row, "Back image base64") || "") || undefined,
        backMimeType: String(valueFromRow(row, "Back image MIME type") || "image/jpeg"),
      };
    });
}

function parseJsonImport(text: string): ImportCoin[] {
  const parsed = JSON.parse(text) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? ((parsed as { coins?: unknown[]; records?: unknown[] }).coins ?? (parsed as { records?: unknown[] }).records ?? [])
      : [];
  if (!Array.isArray(list)) throw new Error("This CoinScope export file is not valid.");

  return list.map((entry, index) => {
    const outer = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
    const source = outer.record && typeof outer.record === "object"
      ? (outer.record as Record<string, unknown>)
      : outer;
    const analysis = (source.analysis && typeof source.analysis === "object")
      ? source.analysis as CoinAnalysis
      : createAnalysis(source);
    const record: ScanRecord = {
      id: String(source.id || `import-${Date.now()}-${index}`),
      imageUri: "",
      analysis,
      scannedAt: parseNumber(source.scannedAt, Date.now() + index),
      imageMimeType: String(outer.frontMimeType || source.imageMimeType || "image/jpeg"),
      backImageUri: "",
      backImageMimeType: String(outer.backMimeType || source.backImageMimeType || "image/jpeg"),
    };
    return {
      record,
      favorite: outer.favorite === true || source.favorite === true,
      frontImageBase64: typeof outer.frontImageBase64 === "string" ? outer.frontImageBase64 : undefined,
      frontMimeType: String(outer.frontMimeType || source.imageMimeType || "image/jpeg"),
      backImageBase64: typeof outer.backImageBase64 === "string" ? outer.backImageBase64 : undefined,
      backMimeType: String(outer.backMimeType || source.backImageMimeType || "image/jpeg"),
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
  ].map((part) => String(part ?? "").trim().toLowerCase().replace(/\s+/g, " ")).join("|");
}

export async function getImportSummary(coins: ImportCoin[]): Promise<ImportSummary> {
  const existing = await getCollection();
  const fingerprints = new Set(existing.map(coinFingerprint));
  const duplicates = coins.reduce((count, coin) => count + (fingerprints.has(coinFingerprint(coin.record)) ? 1 : 0), 0);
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
  if (!directoryInfo.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const extension = mimeType?.includes("png") ? "png" : mimeType?.includes("webp") ? "webp" : "jpg";
  const safeId = safeFilePart(recordId);
  const uri = `${directory}${safeId}-${side}-${Date.now()}.${extension}`;
  await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
  return uri;
}

function makeNewId(): string {
  return `import-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function importCoins(
  coins: ImportCoin[],
  mode: ImportConflictMode,
): Promise<ImportResult> {
  const [existing, history] = await Promise.all([getCollection(), getScanHistory()]);
  const favorites = new Set(await getFavoriteIds());
  const next = [...existing];
  const result: ImportResult = { imported: 0, replaced: 0, skipped: 0 };
  // Avoid colliding with IDs retained in recent scan history as well as the collection.
  const reservedIds = new Set([...existing, ...history].map((record) => record.id));

  for (const item of coins) {
    const fingerprint = coinFingerprint(item.record);
    const duplicateIndex = next.findIndex((record) => coinFingerprint(record) === fingerprint);

    if (duplicateIndex >= 0 && mode === "skip") {
      result.skipped += 1;
      continue;
    }

    const existingMatch = duplicateIndex >= 0 ? next[duplicateIndex] : null;
    const id = existingMatch && mode === "replace"
      ? existingMatch.id
      : (!reservedIds.has(item.record.id) && mode !== "keep" ? item.record.id : makeNewId());

    const frontImageUri = await ensureImportedImage(item.frontImageBase64, item.frontMimeType, id, "front");
    const backImageUri = await ensureImportedImage(item.backImageBase64, item.backMimeType, id, "back");

    const mergedRecord: ScanRecord = {
      ...item.record,
      id,
      imageUri: frontImageUri || existingMatch?.imageUri || "",
      imageMimeType: item.frontMimeType || existingMatch?.imageMimeType || "image/jpeg",
      backImageUri: backImageUri || existingMatch?.backImageUri || "",
      backImageMimeType: item.backMimeType || existingMatch?.backImageMimeType || "image/jpeg",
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

async function readPhotoBase64(uri?: string | null): Promise<string | undefined> {
  if (!uri) return undefined;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return undefined;
    return await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  } catch {
    return undefined;
  }
}

async function prepareExportRows(records: ScanRecord[], includePhotos: boolean) {
  const favoriteIds = new Set(await getFavoriteIds());
  const prepared: Array<{ row: Record<string, unknown>; photos: Array<{ recordId: string; side: string; mimeType: string; base64: string }> }> = [];
  for (const record of records) {
    const frontImageBase64 = includePhotos ? await readPhotoBase64(record.imageUri) : undefined;
    const backImageBase64 = includePhotos ? await readPhotoBase64(record.backImageUri) : undefined;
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
      ...(frontImageBase64 ? [{ recordId: record.id, side: "front", mimeType: frontMimeType, base64: frontImageBase64 }] : []),
      ...(backImageBase64 ? [{ recordId: record.id, side: "back", mimeType: backMimeType, base64: backImageBase64 }] : []),
    ];
    prepared.push({ row, photos });
  }
  return prepared;
}

async function ensureDownloadsDirectory(): Promise<string> {
  if (!FileSystem.documentDirectory) throw new Error("The app's document directory is unavailable.");
  const directory = `${FileSystem.documentDirectory}coinscope-downloads/`;
  const info = await FileSystem.getInfoAsync(directory);
  if (!info.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  return directory;
}

async function registerExport(uri: string, fileName: string, mimeType: string, title: string): Promise<DownloadItem> {
  const info = await FileSystem.getInfoAsync(uri);
  const item: DownloadItem = {
    id: `export-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    category: "export",
    title,
    fileName,
    uri,
    mimeType,
    sizeBytes: info.exists && "size" in info && typeof info.size === "number" ? info.size : 0,
    createdAt: Date.now(),
  };
  await addDownloadItem(item);
  return item;
}

async function exportCsv(records: ScanRecord[], _includePhotos: boolean): Promise<DownloadItem> {
  // CSV is a compact text format; photo binaries are supported in Excel and PDF only.
  const prepared = await prepareExportRows(records, false);
  const csv = makeCsv(prepared.map((entry) => entry.row));
  const timestamp = Date.now();
  const fileName = `CoinScope-collection-${timestamp}.csv`;
  const uri = `${await ensureDownloadsDirectory()}${fileName}`;
  await FileSystem.writeAsStringAsync(uri, csv);
  return registerExport(uri, fileName, CSV_MIME, "CoinScope collection export");
}

async function exportExcel(records: ScanRecord[], includePhotos: boolean): Promise<DownloadItem> {
  const prepared = await prepareExportRows(records, includePhotos);
  const workbook = XLSX.utils.book_new();
  const rows = prepared.map(({ row }) => {
    const copy = { ...row };
    // Images are stored in the companion Photos sheet to avoid overflowing Excel cell limits.
    delete copy["Front image base64"];
    delete copy["Back image base64"];
    copy["Front photo included"] = prepared.some((entry) => entry.row["Record ID"] === row["Record ID"] && entry.photos.some((photo) => photo.side === "front"));
    copy["Back photo included"] = prepared.some((entry) => entry.row["Record ID"] === row["Record ID"] && entry.photos.some((photo) => photo.side === "back"));
    return copy;
  });
  const coinsSheet = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, coinsSheet, "Coins");

  if (includePhotos) {
    const photoRows: Array<Array<string | number>> = [["Record ID", "Side", "MIME type", "Chunk index", "Base64 data"]];
    for (const entry of prepared) {
      for (const photo of entry.photos) {
        for (let offset = 0, chunkIndex = 0; offset < photo.base64.length; offset += MAX_EXCEL_CELL_CHARS, chunkIndex += 1) {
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

  const base64 = XLSX.write(workbook, { bookType: "xlsx", type: "base64" }) as string;
  const timestamp = Date.now();
  const fileName = `CoinScope-collection-${timestamp}.xlsx`;
  const uri = `${await ensureDownloadsDirectory()}${fileName}`;
  await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
  return registerExport(uri, fileName, XLSX_MIME, "CoinScope collection Excel export");
}

function htmlEscape(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char] || char);
}

async function exportPdf(records: ScanRecord[], includePhotos: boolean): Promise<DownloadItem> {
  const prepared = await prepareExportRows(records, includePhotos);
  const favoriteIds = new Set(await getFavoriteIds());
  const rows = prepared.map(({ row, photos }) => {
    const photoHtml = includePhotos && photos.length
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
  const fileName = `CoinScope-catalogue-${Date.now()}.pdf`;
  const uri = `${await ensureDownloadsDirectory()}${fileName}`;
  await FileSystem.copyAsync({ from: printed.uri, to: uri });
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
  const parsed = parseCsv(text);
  if (parsed.length < 2) return [];
  const headers = parsed[0];
  return parsed.slice(1).map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

function parsePhotoWorksheet(workbook: XLSX.WorkBook): Map<string, { front?: string; back?: string; frontMime?: string; backMime?: string }> {
  const result = new Map<string, { front?: string; back?: string; frontMime?: string; backMime?: string }>();
  const sheet = workbook.Sheets["CoinScope Photos"];
  if (!sheet) return result;
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  const grouped = new Map<string, Array<{ side: string; mime: string; index: number; chunk: string }>>();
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
    const front = list.filter((part) => part.side === "front").sort((a, b) => a.index - b.index);
    const back = list.filter((part) => part.side === "back").sort((a, b) => a.index - b.index);
    result.set(id, {
      front: front.length ? front.map((part) => part.chunk).join("") : undefined,
      back: back.length ? back.map((part) => part.chunk).join("") : undefined,
      frontMime: front[0]?.mime,
      backMime: back[0]?.mime,
    });
  }
  return result;
}

export async function parseImportFile(uri: string, fileName: string): Promise<ImportCoin[]> {
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension === "csv") {
    const contents = await FileSystem.readAsStringAsync(uri);
    return mapRowsToImportedCoins(rowsFromCsv(contents));
  }
  if (extension === "xlsx" || extension === "xls") {
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    const workbook = XLSX.read(base64, { type: "base64" });
    const sheetName = workbook.SheetNames.includes("Coins") ? "Coins" : workbook.SheetNames[0];
    if (!sheetName) return [];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName], { defval: "" });
    const photos = parsePhotoWorksheet(workbook);
    return mapRowsToImportedCoins(rows).map((coin) => {
      const media = photos.get(coin.record.id);
      return {
        ...coin,
        frontImageBase64: media?.front,
        frontMimeType: media?.frontMime || coin.frontMimeType,
        backImageBase64: media?.back,
        backMimeType: media?.backMime || coin.backMimeType,
      };
    });
  }
  if (extension === "json" || extension === "coinscope") {
    const contents = await FileSystem.readAsStringAsync(uri);
    return parseJsonImport(contents);
  }
  throw new Error("Choose a CSV, Excel (.xlsx), or CoinScope JSON export file.");
}

export async function pickImportFile(): Promise<DocumentPicker.DocumentPickerAsset | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [CSV_MIME, XLSX_MIME, "application/vnd.ms-excel", "application/json", "application/octet-stream"],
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
  const rows = matrix.slice(1, 13).map((row) =>
    visibleIndices.map(({ index }) => previewValue(row[index])),
  );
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
    const matrix = parseCsv(contents).map((row) => row as unknown[]);
    return buildPreviewData(matrix, "CSV");
  }

  if (extension === "xlsx" || extension === "xls") {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const workbook = XLSX.read(base64, { type: "base64", cellDates: true });
    const sheetName = workbook.SheetNames.includes("Coins")
      ? "Coins"
      : workbook.SheetNames[0];
    if (!sheetName) return { columns: [], rows: [], totalRows: 0 };
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
      header: 1,
      defval: "",
      raw: false,
    });
    return { ...buildPreviewData(matrix, sheetName), sheetCount: workbook.SheetNames.length };
  }

  if (extension === "json" || extension === "coinscope") {
    const contents = await FileSystem.readAsStringAsync(uri);
    const coins = parseJsonImport(contents);
    const matrix: unknown[][] = [
      ["Name", "Country", "Year", "Denomination", "Material", "Value low", "Value high", "Condition", "Rarity"],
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
    return buildPreviewData(matrix, "CoinScope backup");
  }

  throw new Error("Preview is available for CSV, Excel, and CoinScope backup files.");
}
