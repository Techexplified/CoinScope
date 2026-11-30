import {
  useAppTheme,
  createAdaptiveStyles,
  resolveThemeColor as themeColor,
} from "../lib/theme";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { CoinAnalysis } from "../lib/openrouter";
import { consumePendingCoinReport } from "../lib/pendingCoinReport";
import { addDownloadItem } from "../lib/downloads";
import type { PendingCoinReport } from "../lib/pendingCoinReport";
import { SERIF } from "./components/OnboardingShared";

const BRAND = "#91603A";
const INK = "#29241F";
const PAPER = "#FFFFFF";
const DOWNLOAD_DIRECTORY_KEY = "coinscope:pdf-download-directory";

function formatMoney(symbol: string, amount: number) {
  return `${symbol}${Math.round(amount).toLocaleString("en-IN")}`;
}

function escapeHtml(value: string | number | null | undefined) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function guessMimeType(uri: string, fallback?: string | null) {
  if (fallback) return fallback;
  const path = uri.split("?")[0].toLowerCase();
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

async function imageAsDataUri(
  uri?: string | null,
  base64?: string | null,
  mimeType?: string | null,
) {
  if (base64) {
    return `data:${mimeType || "image/jpeg"};base64,${base64}`;
  }
  if (!uri) return "";
  if (uri.startsWith("data:")) return uri;

  try {
    const encoded = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return `data:${guessMimeType(uri, mimeType)};base64,${encoded}`;
  } catch (error) {
    console.warn("Could not embed a coin photo in the PDF:", error);
    // Expo Print can still resolve some local file URIs directly.
    return uri;
  }
}

function imageMarkup(src: string, label: string) {
  if (!src) {
    return `<div class="coin-placeholder"><span>${escapeHtml(label)}</span></div>`;
  }
  return `<img class="coin-image" src="${escapeHtml(src)}" alt="${escapeHtml(label)}" />`;
}

function buildReportHtml(
  analysis: CoinAnalysis,
  frontImage: string,
  backImage: string,
) {
  const valueRange = `${formatMoney(analysis.currencySymbol, analysis.estimatedValueLow)} – ${formatMoney(analysis.currencySymbol, analysis.estimatedValueHigh)}`;
  const generatedDate = new Date().toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const specificationRows = [
    ["Country", `${analysis.country} ${analysis.countryFlagEmoji}`],
    ["Denomination", analysis.denomination],
    ["Year", analysis.year],
    ["Material", analysis.material],
    ["Weight", analysis.weight],
    ["Diameter", analysis.diameter],
    ["Thickness", analysis.thickness],
    ["Shape", analysis.shape],
    ["Mint", analysis.mint],
    ["Rarity", analysis.rarity],
    ["Condition", analysis.condition],
  ];
  const specsHtml = specificationRows
    .map(
      ([label, value]) =>
        `<tr><td>${escapeHtml(label)}</td><th>${escapeHtml(value)}</th></tr>`,
    )
    .join("");
  const priceRowsHtml = analysis.priceGuide
    .map(
      (row) =>
        `<tr><td>${escapeHtml(row.condition)}</td><td>${escapeHtml(formatMoney(analysis.currencySymbol, row.low))}</td><td>${escapeHtml(formatMoney(analysis.currencySymbol, row.average))}</td><td>${escapeHtml(formatMoney(analysis.currencySymbol, row.high))}</td></tr>`,
    )
    .join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  @page { size: A4; margin: 13mm 13mm 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #29241f; font-family: Georgia, 'Times New Roman', serif; font-size: 9px; }
  .brand { display: flex; align-items: center; gap: 9px; background: #2d3632; color: #f6e8d4; padding: 9px 11px; margin-bottom: 13px; }
  .brand-mark { width: 28px; height: 28px; border-radius: 7px; display: flex; align-items: center; justify-content: center; background: #17221d; color: #d8a65b; font-size: 18px; }
  .brand-title { font-size: 13px; font-weight: bold; }
  .brand-subtitle { margin-top: 2px; color: #d4c7b6; font-size: 7px; }
  .summary { display: flex; align-items: center; gap: 13px; margin-bottom: 13px; }
  .coin-sides { display: flex; gap: 9px; flex-shrink: 0; }
  .side { width: 62px; text-align: center; }
  .coin-image, .coin-placeholder { width: 58px; height: 58px; border-radius: 50%; border: 1px solid #b9b6ad; object-fit: cover; background: #deded8; display: block; margin: 0 auto; }
  .coin-placeholder { display: flex; align-items: center; justify-content: center; color: #777; font-size: 8px; }
  .side-label { font-size: 7px; color: #6d655b; margin-top: 4px; }
  .coin-main { min-width: 0; flex: 1; }
  .coin-name { font-size: 16px; line-height: 1.1; font-weight: bold; }
  .coin-meta { color: #746b60; font-size: 8px; margin-top: 3px; }
  .value-label { color: #746b60; font-size: 7px; margin-top: 9px; }
  .value { color: #925a31; font-size: 13px; font-weight: bold; margin-top: 2px; }
  .condition { color: #746b60; font-size: 7px; margin-top: 3px; }
  h2 { font-size: 10px; margin: 11px 0 5px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .specs td, .specs th { padding: 4px 6px; font-size: 8px; }
  .specs td { width: 48%; color: #766e64; }
  .specs th { text-align: right; font-weight: bold; }
  .specs tr:nth-child(odd) { background: #f2eee7; }
  .prices th, .prices td { padding: 4px 4px; font-size: 7.5px; text-align: right; }
  .prices th:first-child, .prices td:first-child { text-align: left; width: 31%; }
  .prices thead { color: #8a8176; background: #f3efe9; }
  .prices tbody tr:nth-child(even) { background: #f2eee7; }
  .paragraph { font-size: 8px; color: #696157; line-height: 1.45; margin: 0; }
  .footnote { color: #9a9186; font-size: 7px; margin-top: 13px; }
</style>
</head>
<body>
  <div class="brand"><div class="brand-mark">✦</div><div><div class="brand-title">CoinScope coin report</div><div class="brand-subtitle">Generated ${escapeHtml(generatedDate)}</div></div></div>
  <div class="summary">
    <div class="coin-sides">
      <div class="side">${imageMarkup(frontImage, "Front")}<div class="side-label">Front</div></div>
      <div class="side">${imageMarkup(backImage, "Back")}<div class="side-label">Back</div></div>
    </div>
    <div class="coin-main">
      <div class="coin-name">${escapeHtml(analysis.name)}</div>
      <div class="coin-meta">${escapeHtml(analysis.country)} · ${escapeHtml(analysis.year)} · ${escapeHtml(analysis.material)}</div>
      <div class="value-label">Estimated value</div>
      <div class="value">${escapeHtml(valueRange)}</div>
      <div class="condition">Condition: ${escapeHtml(analysis.condition)} · Rarity: ${escapeHtml(analysis.rarity)}</div>
    </div>
  </div>
  <h2>Specifications</h2>
  <table class="specs"><tbody>${specsHtml}</tbody></table>
  <h2>Price by condition</h2>
  <table class="prices"><thead><tr><th>Condition</th><th>Low</th><th>Average</th><th>High</th></tr></thead><tbody>${priceRowsHtml}</tbody></table>
  <h2>About this coin</h2>
  <p class="paragraph">${escapeHtml(analysis.about)}</p>
  <h2>History</h2>
  <p class="paragraph">${escapeHtml(analysis.history)}</p>
  <div class="footnote">Values are estimates for guidance only. Market prices may vary by condition and demand.</div>
</body>
</html>`;
}

function ReportImage({ uri, label }: { uri?: string | null; label: string }) {
  return (
    <View style={styles.sideColumn}>
      {uri ? (
        <Image
          source={{ uri }}
          style={styles.coinSideImage}
          resizeMode="cover"
        />
      ) : (
        <View style={[styles.coinSideImage, styles.coinSidePlaceholder]}>
          <Ionicons
            name="disc-outline"
            size={27}
            color={themeColor("#85877F", "color")}
          />
        </View>
      )}
      <Text style={styles.sideLabel}>{label}</Text>
    </View>
  );
}

function SpecificationRow({
  label,
  value,
  index,
}: {
  label: string;
  value: string;
  index: number;
}) {
  return (
    <View
      style={[styles.specificationRow, index % 2 === 0 && styles.alternateRow]}
    >
      <Text style={styles.specificationLabel}>{label}</Text>
      <Text style={styles.specificationValue}>{value}</Text>
    </View>
  );
}

function CoinReportPage({ report }: { report: PendingCoinReport }) {
  const { analysis } = report;
  const valueRange = `${formatMoney(analysis.currencySymbol, analysis.estimatedValueLow)} – ${formatMoney(analysis.currencySymbol, analysis.estimatedValueHigh)}`;
  const specificationRows = useMemo(
    () => [
      ["Country", `${analysis.country} ${analysis.countryFlagEmoji}`],
      ["Denomination", analysis.denomination],
      ["Year", analysis.year],
      ["Material", analysis.material],
      ["Weight", analysis.weight],
      ["Diameter", analysis.diameter],
      ["Thickness", analysis.thickness],
      ["Shape", analysis.shape],
      ["Mint", analysis.mint],
      ["Rarity", analysis.rarity],
      ["Condition", analysis.condition],
    ],
    [analysis],
  );
  const generatedDate = new Date().toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <View style={styles.document}>
      <View style={styles.reportBrandHeader}>
        <View style={styles.brandMark}>
          <Ionicons
            name="sparkles"
            size={19}
            color={themeColor("#D9A95B", "color")}
          />
        </View>
        <View style={styles.brandTextWrap}>
          <Text style={styles.reportBrandTitle}>CoinScope coin report</Text>
          <Text style={styles.reportBrandSubtitle}>
            Generated {generatedDate}
          </Text>
        </View>
      </View>

      <View style={styles.documentBody}>
        <View style={styles.summaryRow}>
          <View style={styles.coinSidesRow}>
            <ReportImage uri={report.frontImageUri} label="Front" />
            <ReportImage uri={report.backImageUri} label="Back" />
          </View>
          <View style={styles.coinSummary}>
            <Text style={styles.coinName}>{analysis.name}</Text>
            <Text style={styles.coinMeta}>
              {analysis.country} · {analysis.year}
            </Text>
            <Text style={styles.estimatedLabel}>Estimated value</Text>
            <Text style={styles.estimatedValue}>{valueRange}</Text>
            <Text style={styles.coinCondition}>
              Condition: {analysis.condition} · Rarity: {analysis.rarity}
            </Text>
          </View>
        </View>

        <Text style={styles.documentSectionTitle}>Specifications</Text>
        <View style={styles.specificationsTable}>
          {specificationRows.map(([label, value], index) => (
            <SpecificationRow
              key={label}
              label={label}
              value={value}
              index={index}
            />
          ))}
        </View>

        <Text style={styles.documentSectionTitle}>Price by condition</Text>
        <View style={styles.priceTable}>
          <View style={[styles.priceRow, styles.priceHeaderRow]}>
            <Text style={[styles.priceCell, styles.priceConditionCell]}>
              Condition
            </Text>
            <Text style={styles.priceCell}>Low</Text>
            <Text style={styles.priceCell}>Average</Text>
            <Text style={styles.priceCell}>High</Text>
          </View>
          {analysis.priceGuide.map((row, index) => (
            <View
              key={row.condition}
              style={[styles.priceRow, index % 2 === 1 && styles.alternateRow]}
            >
              <Text style={[styles.priceCell, styles.priceConditionCell]}>
                {row.condition}
              </Text>
              <Text style={styles.priceCell}>
                {formatMoney(analysis.currencySymbol, row.low)}
              </Text>
              <Text style={styles.priceCell}>
                {formatMoney(analysis.currencySymbol, row.average)}
              </Text>
              <Text style={styles.priceCell}>
                {formatMoney(analysis.currencySymbol, row.high)}
              </Text>
            </View>
          ))}
        </View>

        <Text style={styles.documentSectionTitle}>About this coin</Text>
        <Text style={styles.documentParagraph}>{analysis.about}</Text>

        <Text style={styles.documentSectionTitle}>History</Text>
        <Text style={styles.documentParagraph}>{analysis.history}</Text>

        <Text style={styles.documentFootnote}>
          Values are estimates for guidance only. Market prices may vary by
          condition and demand.
        </Text>
      </View>
    </View>
  );
}

export default function CoinReportScreen() {
  const appTheme = useAppTheme();
  const router = useRouter();
  const [report] = useState<PendingCoinReport | null>(() =>
    consumePendingCoinReport(),
  );
  const [pdfUri, setPdfUri] = useState<string | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState(1);
  const [pdfSizeKb, setPdfSizeKb] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(true);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    let active = true;

    const generatePdf = async () => {
      if (!report) {
        setIsGenerating(false);
        setGenerationError(
          "No coin report was selected. Return to Coin Details and try again.",
        );
        return;
      }

      try {
        setIsGenerating(true);
        const [frontImage, backImage] = await Promise.all([
          imageAsDataUri(
            report.frontImageUri,
            report.frontBase64,
            report.frontMimeType,
          ),
          imageAsDataUri(
            report.backImageUri,
            report.backBase64,
            report.backMimeType,
          ),
        ]);
        const html = buildReportHtml(report.analysis, frontImage, backImage);
        const result = await Print.printToFileAsync({
          html,
          margins: { left: 30, right: 30, top: 28, bottom: 28 },
        });

        if (!active) return;
        setPdfUri(result.uri);
        setPdfPageCount(result.numberOfPages || 1);

        try {
          const info = await FileSystem.getInfoAsync(result.uri);
          if (info.exists && "size" in info && typeof info.size === "number") {
            setPdfSizeKb(Math.max(1, Math.round(info.size / 1024)));
          }
        } catch {
          // The report is usable even when the file size is unavailable.
        }
      } catch (error) {
        console.error("Unable to generate the coin PDF report:", error);
        if (active) {
          setGenerationError(
            "The PDF could not be created. Check the app permissions and try again.",
          );
        }
      } finally {
        if (active) setIsGenerating(false);
      }
    };

    void generatePdf();
    return () => {
      active = false;
    };
  }, [report]);

  const sharePdf = async () => {
    if (!pdfUri) return;
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        Alert.alert(
          "Sharing unavailable",
          "This device cannot share PDF files right now.",
        );
        return;
      }
      await Sharing.shareAsync(pdfUri, {
        mimeType: "application/pdf",
        UTI: "com.adobe.pdf",
        dialogTitle: report
          ? `Share ${report.analysis.name} report`
          : "Share coin report",
      });
    } catch (error) {
      console.warn("Unable to share the coin PDF:", error);
      Alert.alert("Unable to share PDF", "Please try again.");
    }
  };

  const openWith = async () => {
    if (!pdfUri) return;
    setIsOpening(true);
    try {
      if (Platform.OS === "android") {
        const contentUri = await FileSystem.getContentUriAsync(pdfUri);
        await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
          data: contentUri,
          type: "application/pdf",
          flags: 1,
        });
      } else {
        await sharePdf();
      }
    } catch (error) {
      console.warn("No compatible PDF viewer opened:", error);
      // The share sheet is a useful fallback when no PDF viewer is registered.
      await sharePdf();
    } finally {
      setIsOpening(false);
    }
  };

  const downloadPdf = async () => {
    if (!pdfUri || !report || isDownloading) return;

    setIsDownloading(true);
    const createdAt = Date.now();
    const safeCoinName =
      report.analysis.name
        .trim()
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "") || "Coin";
    const fileBaseName = `CoinScope-${safeCoinName}-${report.analysis.year}-${createdAt}`;
    const fileName = `${fileBaseName}.pdf`;
    let appCopyUri: string | null = null;

    const saveAppCopy = async () => {
      if (!FileSystem.documentDirectory) {
        throw new Error("The app documents folder is unavailable.");
      }
      const downloadDirectory = `${FileSystem.documentDirectory}coinscope-downloads/`;
      const directoryInfo = await FileSystem.getInfoAsync(downloadDirectory);
      if (!directoryInfo.exists) {
        await FileSystem.makeDirectoryAsync(downloadDirectory, {
          intermediates: true,
        });
      }
      const destination = `${downloadDirectory}${fileName}`;
      await FileSystem.copyAsync({ from: pdfUri, to: destination });
      appCopyUri = destination;
      const info = await FileSystem.getInfoAsync(destination);
      const sizeBytes =
        info.exists && "size" in info && typeof info.size === "number"
          ? info.size
          : Math.max(0, (pdfSizeKb || 0) * 1024);
      return sizeBytes;
    };

    const registerSavedReport = async (
      sizeBytes: number,
      externalUri?: string,
    ) => {
      if (!appCopyUri)
        throw new Error("The downloaded report copy was not created.");
      await addDownloadItem({
        id: fileBaseName,
        category: "report",
        title: `${report.analysis.name} (${report.analysis.year}) report`,
        fileName,
        uri: appCopyUri,
        externalUri,
        mimeType: "application/pdf",
        sizeBytes,
        createdAt,
      });
    };

    try {
      const sizeBytes = await saveAppCopy();

      if (Platform.OS === "android") {
        // Save a public copy using Android's Storage Access Framework while
        // keeping an app-owned copy for the in-app Downloads list.
        const base64 = await FileSystem.readAsStringAsync(pdfUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const { StorageAccessFramework } = FileSystem;

        const writeToDirectory = async (directoryUri: string) => {
          const destinationUri = await StorageAccessFramework.createFileAsync(
            directoryUri,
            fileName,
            "application/pdf",
          );
          await FileSystem.writeAsStringAsync(destinationUri, base64, {
            encoding: FileSystem.EncodingType.Base64,
          });
          return destinationUri;
        };

        let externalUri: string | undefined;
        let directoryUri = await AsyncStorage.getItem(DOWNLOAD_DIRECTORY_KEY);

        if (directoryUri) {
          try {
            externalUri = await writeToDirectory(directoryUri);
          } catch (savedFolderError) {
            console.warn(
              "Saved Downloads folder is no longer available:",
              savedFolderError,
            );
            await AsyncStorage.removeItem(DOWNLOAD_DIRECTORY_KEY);
            directoryUri = null;
          }
        }

        if (!externalUri) {
          const downloadsRootUri =
            StorageAccessFramework.getUriForDirectoryInRoot("Download");
          const permission =
            await StorageAccessFramework.requestDirectoryPermissionsAsync(
              downloadsRootUri,
            );
          if (!permission.granted || !permission.directoryUri) {
            if (appCopyUri)
              await FileSystem.deleteAsync(appCopyUri, { idempotent: true });
            appCopyUri = null;
            return;
          }

          directoryUri = permission.directoryUri;
          externalUri = await writeToDirectory(directoryUri);
          await AsyncStorage.setItem(DOWNLOAD_DIRECTORY_KEY, directoryUri);
        }

        await registerSavedReport(sizeBytes, externalUri);
        Alert.alert(
          "PDF downloaded",
          `${fileName} is now available in Downloads and CoinScope.`,
        );
        return;
      }

      if (Platform.OS === "ios") {
        // iOS exports the app-owned file through the system share sheet, where
        // the user can choose Save to Files. It remains listed in CoinScope.
        await registerSavedReport(sizeBytes);
        const available = await Sharing.isAvailableAsync();
        if (!available) {
          Alert.alert(
            "PDF saved",
            "The report is saved in CoinScope Downloads, but sharing is unavailable.",
          );
          return;
        }
        await Sharing.shareAsync(appCopyUri!, {
          mimeType: "application/pdf",
          UTI: "com.adobe.pdf",
          dialogTitle: "Save CoinScope PDF report",
        });
        return;
      }

      await registerSavedReport(sizeBytes);
      await sharePdf();
    } catch (error) {
      console.error("Unable to download the coin PDF:", error);
      if (appCopyUri) {
        try {
          await FileSystem.deleteAsync(appCopyUri, { idempotent: true });
        } catch {
          // Preserve the original save error.
        }
      }
      Alert.alert(
        "Download failed",
        Platform.OS === "android"
          ? "The PDF could not be saved. Please select the Downloads folder and try again."
          : "The PDF could not be exported. Please try again.",
      );
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <StatusBar
        barStyle={appTheme.isDark ? "light-content" : "dark-content"}
        backgroundColor={appTheme.palette.background}
      />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons
            name="chevron-back"
            size={23}
            color={themeColor(INK, "color")}
          />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Coin report</Text>
        <TouchableOpacity
          style={[
            styles.headerButton,
            (!pdfUri || isDownloading) && styles.disabledButton,
          ]}
          onPress={() => void downloadPdf()}
          disabled={!pdfUri || isDownloading}
          accessibilityRole="button"
          accessibilityLabel="Download PDF report"
          accessibilityHint="Saves the report to your phone"
        >
          {isDownloading ? (
            <ActivityIndicator size="small" color={themeColor(INK, "color")} />
          ) : (
            <Ionicons
              name="download-outline"
              size={21}
              color={themeColor(INK, "color")}
            />
          )}
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.previewArea}
        contentContainerStyle={styles.previewContent}
        showsVerticalScrollIndicator={false}
      >
        {report ? (
          <CoinReportPage report={report} />
        ) : (
          <View style={styles.emptyState}>
            <Ionicons
              name="document-text-outline"
              size={42}
              color={themeColor(BRAND, "color")}
            />
            <Text style={styles.emptyStateTitle}>No coin report available</Text>
            <Text style={styles.emptyStateText}>
              Return to Coin Details and select Share PDF report again.
            </Text>
          </View>
        )}
        <Text style={styles.pdfMetadata}>
          {pdfUri
            ? `PDF · ${pdfPageCount} ${pdfPageCount === 1 ? "page" : "pages"}${pdfSizeKb ? ` · ${pdfSizeKb} KB` : ""} · ready to download`
            : isGenerating
              ? "Preparing your PDF report…"
              : generationError || "PDF report unavailable"}
        </Text>
        {generationError && (
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => router.back()}
          >
            <Text style={styles.retryButtonText}>Back to coin details</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[
            styles.bottomButton,
            styles.openButton,
            !pdfUri && styles.disabledButton,
          ]}
          onPress={() => void openWith()}
          disabled={!pdfUri || isOpening}
          activeOpacity={0.8}
        >
          {isOpening ? (
            <ActivityIndicator size="small" color={themeColor(INK, "color")} />
          ) : (
            <Ionicons
              name="document-outline"
              size={20}
              color={themeColor(INK, "color")}
            />
          )}
          <Text style={styles.openButtonText}>Open with</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.bottomButton,
            styles.shareButton,
            !pdfUri && styles.disabledShareButton,
          ]}
          onPress={() => void sharePdf()}
          disabled={!pdfUri}
          activeOpacity={0.8}
        >
          <Ionicons
            name="share-social-outline"
            size={20}
            color={themeColor("#FFFFFF", "color")}
          />
          <Text style={styles.shareButtonText}>Share</Text>
        </TouchableOpacity>
      </View>
      {isGenerating && (
        <View style={styles.generatingPill}>
          <ActivityIndicator size="small" color={themeColor(BRAND, "color")} />
          <Text style={styles.generatingText}>Creating PDF</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = createAdaptiveStyles(
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: "#F1ECE4",
    },
    header: {
      minHeight: 62,
      paddingHorizontal: 17,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: "#F1ECE4",
    },
    headerButton: {
      width: 43,
      height: 43,
      borderRadius: 22,
      backgroundColor: "#FCFAF6",
      borderWidth: 1,
      borderColor: "#DDD4C7",
      alignItems: "center",
      justifyContent: "center",
    },
    headerTitle: {
      fontFamily: SERIF,
      fontSize: 18,
      color: INK,
      fontWeight: "700",
    },
    previewArea: {
      flex: 1,
      backgroundColor: "#E8E4DB",
    },
    previewContent: {
      paddingHorizontal: 19,
      paddingTop: 13,
      paddingBottom: 22,
      alignItems: "center",
    },
    document: {
      width: "100%",
      maxWidth: 520,
      backgroundColor: PAPER,
      borderRadius: 4,
      overflow: "hidden",
      elevation: 2,
      shadowColor: "#000000",
      shadowOpacity: 0.08,
      shadowRadius: 5,
      shadowOffset: { width: 0, height: 2 },
    },
    reportBrandHeader: {
      minHeight: 42,
      backgroundColor: "#2D3632",
      paddingHorizontal: 10,
      paddingVertical: 7,
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
    },
    brandMark: {
      width: 29,
      height: 29,
      borderRadius: 7,
      backgroundColor: "#17221D",
      alignItems: "center",
      justifyContent: "center",
    },
    brandTextWrap: {
      flex: 1,
    },
    reportBrandTitle: {
      color: "#F3D3A5",
      fontFamily: SERIF,
      fontSize: 12.5,
      fontWeight: "700",
    },
    reportBrandSubtitle: {
      color: "#D7C9B6",
      fontFamily: SERIF,
      fontSize: 7.5,
      marginTop: 1,
    },
    documentBody: {
      paddingHorizontal: 12,
      paddingTop: 13,
      paddingBottom: 15,
    },
    summaryRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginBottom: 10,
    },
    coinSidesRow: {
      flexDirection: "row",
      gap: 6,
    },
    sideColumn: {
      width: 58,
      alignItems: "center",
    },
    coinSideImage: {
      width: 54,
      height: 54,
      borderRadius: 27,
      borderWidth: 1,
      borderColor: "#BDBAB1",
      backgroundColor: "#DEDED8",
    },
    coinSidePlaceholder: {
      alignItems: "center",
      justifyContent: "center",
    },
    sideLabel: {
      color: "#6E665D",
      fontFamily: SERIF,
      fontSize: 8.5,
      marginTop: 3,
    },
    coinSummary: {
      flex: 1,
      minWidth: 0,
      paddingLeft: 1,
    },
    coinName: {
      fontFamily: SERIF,
      color: INK,
      fontSize: 16,
      fontWeight: "700",
    },
    coinMeta: {
      fontFamily: SERIF,
      color: "#786F65",
      fontSize: 8.5,
      marginTop: 2,
    },
    estimatedLabel: {
      fontFamily: SERIF,
      color: "#786F65",
      fontSize: 8,
      marginTop: 8,
    },
    estimatedValue: {
      fontFamily: SERIF,
      color: "#925A31",
      fontSize: 13.5,
      fontWeight: "700",
      marginTop: 1,
    },
    coinCondition: {
      fontFamily: SERIF,
      color: "#786F65",
      fontSize: 7.5,
      marginTop: 3,
    },
    documentSectionTitle: {
      fontFamily: SERIF,
      color: INK,
      fontSize: 10.5,
      fontWeight: "700",
      marginTop: 9,
      marginBottom: 4,
    },
    specificationsTable: {
      borderWidth: 1,
      borderColor: "#EEE9E1",
    },
    specificationRow: {
      minHeight: 19,
      paddingHorizontal: 6,
      paddingVertical: 3,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    alternateRow: {
      backgroundColor: "#F2EEE7",
    },
    specificationLabel: {
      flex: 1,
      fontFamily: SERIF,
      color: "#786F65",
      fontSize: 8.5,
    },
    specificationValue: {
      flex: 1,
      textAlign: "right",
      fontFamily: SERIF,
      color: "#302A24",
      fontSize: 8.5,
      fontWeight: "700",
    },
    priceTable: {
      borderWidth: 1,
      borderColor: "#EEE9E1",
    },
    priceRow: {
      minHeight: 20,
      paddingHorizontal: 4,
      flexDirection: "row",
      alignItems: "center",
    },
    priceHeaderRow: {
      backgroundColor: "#F2EEE7",
    },
    priceCell: {
      flex: 1,
      textAlign: "right",
      fontFamily: SERIF,
      color: "#4C443B",
      fontSize: 7.5,
    },
    priceConditionCell: {
      flex: 1.35,
      textAlign: "left",
      fontWeight: "700",
    },
    documentParagraph: {
      fontFamily: SERIF,
      color: "#696157",
      fontSize: 8.5,
      lineHeight: 13,
    },
    documentFootnote: {
      fontFamily: SERIF,
      color: "#9A9186",
      fontSize: 7.5,
      marginTop: 12,
    },
    pdfMetadata: {
      fontFamily: SERIF,
      fontSize: 13,
      color: "#766E64",
      textAlign: "center",
      marginTop: 17,
    },
    emptyState: {
      backgroundColor: "#FCFAF6",
      borderRadius: 18,
      alignItems: "center",
      padding: 25,
      marginTop: 45,
    },
    emptyStateTitle: {
      fontFamily: SERIF,
      fontSize: 16,
      fontWeight: "700",
      color: INK,
      marginTop: 10,
    },
    emptyStateText: {
      fontFamily: SERIF,
      fontSize: 12,
      color: "#766E64",
      textAlign: "center",
      marginTop: 6,
      lineHeight: 18,
    },
    retryButton: {
      marginTop: 12,
      paddingHorizontal: 15,
      paddingVertical: 9,
      borderRadius: 18,
      backgroundColor: "#E9E2D8",
    },
    retryButtonText: {
      color: BRAND,
      fontFamily: SERIF,
      fontSize: 12,
      fontWeight: "700",
    },
    bottomBar: {
      flexDirection: "row",
      gap: 11,
      paddingHorizontal: 23,
      paddingTop: 13,
      paddingBottom: 11,
      backgroundColor: "#F1ECE4",
      borderTopWidth: 1,
      borderTopColor: "#E3DCCF",
    },
    bottomButton: {
      flex: 1,
      height: 53,
      borderRadius: 28,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 9,
    },
    openButton: {
      backgroundColor: "#FCFAF6",
      borderWidth: 1,
      borderColor: "#DCD2C5",
    },
    shareButton: {
      backgroundColor: BRAND,
    },
    disabledButton: {
      opacity: 0.55,
    },
    disabledShareButton: {
      opacity: 0.45,
    },
    openButtonText: {
      fontFamily: SERIF,
      fontSize: 16,
      color: INK,
      fontWeight: "700",
    },
    shareButtonText: {
      fontFamily: SERIF,
      fontSize: 16,
      color: "#FFFFFF",
      fontWeight: "700",
    },
    generatingPill: {
      position: "absolute",
      top: 72,
      alignSelf: "center",
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      paddingVertical: 7,
      paddingHorizontal: 12,
      borderRadius: 16,
      backgroundColor: "#FCFAF6",
      borderWidth: 1,
      borderColor: "#DED6CA",
    },
    generatingText: {
      fontFamily: SERIF,
      fontSize: 11,
      color: "#766E64",
    },
  }),
  {
    // Keep the report page's own document typography and paper colors unchanged.
    // The surrounding navigation and preview chrome still follows app theme.
    preserveColorsFor: [
      "document",
      "documentBody",
      "documentFootnote",
      "documentParagraph",
      "documentSectionTitle",
      "reportBrandHeader",
      "reportBrandTitle",
      "reportBrandSubtitle",
      "brandMark",
      "brandTextWrap",
      "coinSideImage",
      "coinSidePlaceholder",
      "coinSidesRow",
      "sideColumn",
      "sideLabel",
      "coinSummary",
      "coinName",
      "coinMeta",
      "estimatedLabel",
      "estimatedValue",
      "coinCondition",
      "specificationsTable",
      "specificationRow",
      "alternateRow",
      "specificationLabel",
      "specificationValue",
      "priceTable",
      "priceRow",
      "priceHeaderRow",
      "priceCell",
      "priceConditionCell",
    ],
  },
);
