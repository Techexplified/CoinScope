import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  ActivityIndicator,
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Sharing from "expo-sharing";
import * as IntentLauncher from "expo-intent-launcher";
import * as FileSystem from "expo-file-system/legacy";

import { getExportFilePreview } from "../lib/exportImport";
import {
  getExportImportCompletion,
  type ExportImportCompletion,
} from "../lib/exportImportSession";
import type { ExportFilePreviewData } from "../lib/exportImport";
import type { ScanRecord } from "../lib/scanHistory";
import { useAppTheme } from "../lib/theme";
import { SERIF } from "./components/OnboardingShared";

const DOWNLOAD_DIRECTORY_KEY = "coinscope:pdf-download-directory";

function formatBytes(bytes: number): string {
  if (!bytes) return "Size unavailable";
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function extension(fileName: string): string {
  return fileName.split(".").pop()?.toLowerCase() || "";
}

function chunkRecords(records: ScanRecord[], size: number): ScanRecord[][] {
  const pages: ScanRecord[][] = [];
  for (let index = 0; index < records.length; index += size)
    pages.push(records.slice(index, index + size));
  return pages.length ? pages : [[]];
}

function valueRange(record: ScanRecord): string {
  const analysis = record.analysis;
  const symbol = analysis.currencySymbol || "";
  return `${symbol}${analysis.estimatedValueLow ?? 0} – ${symbol}${analysis.estimatedValueHigh ?? 0}`;
}

function CoinThumb({
  uri,
  palette,
}: {
  uri?: string;
  palette: ReturnType<typeof useAppTheme>["palette"];
}) {
  if (uri) {
    return (
      <Image
        source={{ uri }}
        resizeMode="cover"
        style={[styles.coinThumb, { borderColor: palette.border }]}
      />
    );
  }
  return (
    <View
      style={[
        styles.coinThumb,
        styles.coinThumbFallback,
        { backgroundColor: palette.tile, borderColor: palette.border },
      ]}
    >
      <Ionicons name="ellipse-outline" size={22} color={palette.muted} />
    </View>
  );
}

export default function ExportFilePreviewScreen() {
  const router = useRouter();
  const { palette, isDark } = useAppTheme();
  const { width: windowWidth } = useWindowDimensions();
  const [completion, setCompletion] = useState<ExportImportCompletion | null>(
    null,
  );
  const [tablePreview, setTablePreview] =
    useState<ExportFilePreviewData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [pageIndex, setPageIndex] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setError("");
      getExportImportCompletion()
        .then(async (saved) => {
          if (!active) return;
          if (!saved) {
            setCompletion(null);
            setError("There is no recent file to preview.");
            return;
          }
          setCompletion(saved);
          if (saved.format !== "pdf") {
            const preview = await getExportFilePreview(
              saved.fileUri,
              saved.fileName,
            );
            if (active) setTablePreview(preview);
          } else {
            setTablePreview(null);
          }
        })
        .catch((reason) => {
          if (active)
            setError(
              reason instanceof Error
                ? reason.message
                : "Couldn't load this file preview.",
            );
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  const shareFile = async () => {
    if (!completion) return;
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert(
          "Sharing unavailable",
          "File sharing isn't available on this device.",
        );
        return;
      }
      await Sharing.shareAsync(completion.fileUri, {
        mimeType: completion.mimeType,
        dialogTitle: `Share ${completion.fileName}`,
      });
    } catch (reason) {
      Alert.alert(
        "Couldn't share file",
        reason instanceof Error ? reason.message : "Please try again.",
      );
    }
  };

  const openWith = async () => {
    if (!completion) return;
    if (Platform.OS === "android") {
      try {
        const contentUri = await FileSystem.getContentUriAsync(
          completion.fileUri,
        );
        await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
          data: contentUri,
          type: completion.mimeType,
          flags: 1,
        });
        return;
      } catch (reason) {
        console.warn(
          "Could not open file directly; showing app chooser instead:",
          reason,
        );
      }
    }
    await shareFile();
  };

  const downloadFile = async () => {
    if (!completion || isDownloading) return;
    setIsDownloading(true);
    try {
      const sourceInfo = await FileSystem.getInfoAsync(completion.fileUri);
      if (!sourceInfo.exists) {
        throw new Error(
          "The file is no longer available. Please export it again.",
        );
      }

      if (Platform.OS === "android") {
        const base64 = await FileSystem.readAsStringAsync(completion.fileUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const { StorageAccessFramework } = FileSystem;

        const extensionMatch = /\.[^.]+$/.exec(completion.fileName);
        const extension = extensionMatch?.[0] ?? "";
        const baseName = extension
          ? completion.fileName.slice(0, -extension.length)
          : completion.fileName;

        const writeCopy = async (directoryUri: string): Promise<string> => {
          const writeWithName = async (name: string) => {
            const destinationUri = await StorageAccessFramework.createFileAsync(
              directoryUri,
              name,
              completion.mimeType,
            );
            await FileSystem.writeAsStringAsync(destinationUri, base64, {
              encoding: FileSystem.EncodingType.Base64,
            });
            return name;
          };

          try {
            return await writeWithName(completion.fileName);
          } catch (firstError) {
            // If the same name already exists, save a uniquely named copy.
            const copyName = `${baseName}-${Date.now()}${extension}`;
            try {
              return await writeWithName(copyName);
            } catch {
              throw firstError;
            }
          }
        };

        let directoryUri = await AsyncStorage.getItem(DOWNLOAD_DIRECTORY_KEY);
        if (directoryUri) {
          try {
            const savedName = await writeCopy(directoryUri);
            Alert.alert(
              "Download complete",
              `${savedName} was saved to your Downloads folder.`,
            );
            return;
          } catch (savedFolderError) {
            console.warn(
              "Saved Downloads folder permission is unavailable:",
              savedFolderError,
            );
            await AsyncStorage.removeItem(DOWNLOAD_DIRECTORY_KEY);
            directoryUri = null;
          }
        }

        const downloadsRoot =
          StorageAccessFramework.getUriForDirectoryInRoot("Download");
        const permission =
          await StorageAccessFramework.requestDirectoryPermissionsAsync(
            downloadsRoot,
          );
        if (!permission.granted || !permission.directoryUri) return;

        directoryUri = permission.directoryUri;
        const savedName = await writeCopy(directoryUri);
        await AsyncStorage.setItem(DOWNLOAD_DIRECTORY_KEY, directoryUri);
        Alert.alert(
          "Download complete",
          `${savedName} was saved to your selected folder.`,
        );
        return;
      }

      // iOS doesn't expose a public Downloads folder. The system file sheet lets
      // the user choose "Save to Files" and select a location on their device.
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        Alert.alert(
          "Download unavailable",
          "File saving isn't available on this device.",
        );
        return;
      }
      await Sharing.shareAsync(completion.fileUri, {
        mimeType: completion.mimeType,
        dialogTitle: `Save ${completion.fileName}`,
        UTI: completion.format === "pdf" ? "com.adobe.pdf" : undefined,
      });
    } catch (reason) {
      console.warn("Could not download export file:", reason);
      Alert.alert(
        "Couldn't download file",
        reason instanceof Error ? reason.message : "Please try again.",
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const fileType = completion ? extension(completion.fileName) : "";
  const isPdf = fileType === "pdf";
  const pdfPages = useMemo(
    () => chunkRecords(completion?.previewRecords || [], 8),
    [completion?.previewRecords],
  );
  const documentWidth = Math.min(windowWidth - 42, 560);
  const tableColumns = tablePreview?.columns || [];
  const tableRows = tablePreview?.rows || [];
  const totalRows = tablePreview?.totalRows || 0;
  const columnWidth = (index: number) =>
    index === 0 ? 148 : index === 1 ? 118 : 96;

  const handlePageScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / windowWidth);
    setPageIndex(Math.max(0, Math.min(pdfPages.length - 1, next)));
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
      edges={["top", "bottom"]}
    >
      <StatusBar
        barStyle={isDark ? "light-content" : "dark-content"}
        backgroundColor={palette.background}
      />
      <View style={styles.header}>
        <TouchableOpacity
          style={[
            styles.headerButton,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={21} color={palette.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: palette.text }]}>
          File preview
        </Text>
        <TouchableOpacity
          style={[
            styles.headerButton,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
          onPress={() => void downloadFile()}
          disabled={!completion || isDownloading}
          accessibilityRole="button"
          accessibilityLabel="Download file"
        >
          {isDownloading ? (
            <ActivityIndicator size="small" color={palette.text} />
          ) : (
            <Ionicons name="download-outline" size={21} color={palette.text} />
          )}
        </TouchableOpacity>
      </View>

      {completion ? (
        <View
          style={[
            styles.fileMetaCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <View style={[styles.fileIcon, { backgroundColor: palette.tile }]}>
            <Ionicons
              name="document-outline"
              size={22}
              color={palette.accent}
            />
            <Text style={[styles.fileIconLabel, { color: palette.accent }]}>
              {fileType.toUpperCase()}
            </Text>
          </View>
          <View style={styles.fileMetaText}>
            <Text
              numberOfLines={1}
              style={[styles.fileName, { color: palette.text }]}
            >
              {completion.fileName}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.fileDescription, { color: palette.muted }]}
            >
              {isPdf
                ? `PDF catalogue · ${completion.coinCount} coins · ${formatBytes(completion.sizeBytes)}`
                : fileType === "xlsx" || fileType === "xls"
                  ? `Excel workbook · ${tablePreview?.sheetCount ?? 1} ${(tablePreview?.sheetCount ?? 1) === 1 ? "sheet" : "sheets"} · ${completion.coinCount} coins · ${formatBytes(completion.sizeBytes)}`
                  : fileType === "csv"
                    ? `CSV · ${completion.coinCount} coins · ${formatBytes(completion.sizeBytes)} · comma separated`
                    : `CoinScope backup · ${completion.coinCount} coins · ${formatBytes(completion.sizeBytes)}`}
            </Text>
          </View>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.centerState}>
          <Text style={[styles.stateText, { color: palette.muted }]}>
            Preparing preview…
          </Text>
        </View>
      ) : error ? (
        <View style={styles.centerState}>
          <Ionicons
            name="alert-circle-outline"
            size={30}
            color={palette.muted}
          />
          <Text style={[styles.stateText, { color: palette.muted }]}>
            {error}
          </Text>
        </View>
      ) : isPdf && completion ? (
        <View style={styles.pdfPreviewWrap}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={handlePageScroll}
            contentContainerStyle={styles.pdfPages}
          >
            {pdfPages.map((pageRecords, index) => (
              <View
                key={`pdf-page-${index}`}
                style={[
                  styles.pdfPage,
                  { width: documentWidth, backgroundColor: "#FFFFFF" },
                ]}
              >
                <View style={styles.pdfHeader}>
                  <View style={styles.pdfLogo}>
                    <Ionicons name="sparkles" size={17} color="#D7A867" />
                  </View>
                  <View style={styles.pdfHeaderText}>
                    <Text style={styles.pdfHeaderTitle}>
                      My coin collection
                    </Text>
                    <Text style={styles.pdfHeaderSubtitle}>
                      {completion.coinCount} coins · exported{" "}
                      {new Date(completion.createdAt).toLocaleDateString()}
                    </Text>
                  </View>
                </View>
                <Text style={styles.pdfSubheading}>Collection catalogue</Text>
                {pageRecords.map((record) => {
                  const analysis = record.analysis;
                  const isFavorite = completion.favoriteIds.includes(record.id);
                  return (
                    <View key={record.id} style={styles.pdfCoinRow}>
                      <View style={styles.pdfPhotos}>
                        <CoinThumb uri={record.imageUri} palette={palette} />
                        <CoinThumb
                          uri={record.backImageUri}
                          palette={palette}
                        />
                      </View>
                      <View style={styles.pdfCoinDetails}>
                        <Text numberOfLines={1} style={styles.pdfCoinName}>
                          {analysis.name || analysis.denomination || "Coin"}
                          {isFavorite ? " *" : ""}
                        </Text>
                        <Text numberOfLines={1} style={styles.pdfCoinMeta}>
                          {analysis.country} · {analysis.year} ·{" "}
                          {analysis.material}
                        </Text>
                        <Text numberOfLines={1} style={styles.pdfCoinCondition}>
                          {analysis.condition} · {analysis.rarity}
                        </Text>
                      </View>
                      <Text numberOfLines={1} style={styles.pdfPrice}>
                        {valueRange(record)}
                      </Text>
                    </View>
                  );
                })}
                <View style={styles.pdfFooter}>
                  <Text style={styles.pdfFooterText}>
                    Values are estimates for guidance only.
                  </Text>
                  <Text style={styles.pdfFooterText}>
                    Page {index + 1} of {pdfPages.length}
                  </Text>
                </View>
              </View>
            ))}
          </ScrollView>
          <View style={styles.pageDots}>
            {pdfPages.map((_, index) => (
              <View
                key={index}
                style={[
                  styles.pageDot,
                  {
                    backgroundColor:
                      pageIndex === index ? palette.accent : palette.border,
                  },
                ]}
              />
            ))}
          </View>
          <Text style={[styles.pageMeta, { color: palette.muted }]}>
            PDF catalogue · {pdfPages.length}{" "}
            {pdfPages.length === 1 ? "page" : "pages"} · {completion.coinCount}{" "}
            coins
          </Text>
        </View>
      ) : tablePreview ? (
        <View style={styles.tablePreviewWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View
              style={[
                styles.sheet,
                {
                  backgroundColor: palette.surfaceRaised,
                  borderColor: palette.border,
                },
              ]}
            >
              {fileType === "xlsx" || fileType === "xls" ? (
                <View
                  style={[
                    styles.columnLetters,
                    {
                      backgroundColor: palette.tile,
                      borderBottomColor: palette.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.rowNumberCell,
                      { borderRightColor: palette.border },
                    ]}
                  />
                  {tableColumns.map((_, index) => (
                    <View
                      key={`letter-${index}`}
                      style={[
                        styles.columnLetterCell,
                        {
                          width: columnWidth(index),
                          borderRightColor: palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.columnLetterText,
                          { color: palette.muted },
                        ]}
                      >
                        {String.fromCharCode(65 + (index % 26))}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
              <View
                style={[
                  styles.tableRow,
                  styles.tableHeaderRow,
                  {
                    backgroundColor: palette.tile,
                    borderBottomColor: palette.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.rowNumberCell,
                    { borderRightColor: palette.border },
                  ]}
                >
                  <Text
                    style={[styles.rowNumberText, { color: palette.muted }]}
                  >
                    1
                  </Text>
                </View>
                {tableColumns.map((column, index) => (
                  <View
                    key={`header-${index}`}
                    style={[
                      styles.tableCell,
                      {
                        width: columnWidth(index),
                        borderRightColor: palette.border,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={2}
                      style={[
                        styles.tableHeaderText,
                        { color: palette.accent },
                      ]}
                    >
                      {column}
                    </Text>
                  </View>
                ))}
              </View>
              {tableRows.map((row, rowIndex) => (
                <View
                  key={`row-${rowIndex}`}
                  style={[
                    styles.tableRow,
                    {
                      borderBottomColor: palette.border,
                      backgroundColor:
                        rowIndex % 2 === 0
                          ? palette.surface
                          : palette.surfaceRaised,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.rowNumberCell,
                      { borderRightColor: palette.border },
                    ]}
                  >
                    <Text
                      style={[styles.rowNumberText, { color: palette.muted }]}
                    >
                      {rowIndex + 2}
                    </Text>
                  </View>
                  {tableColumns.map((_, columnIndex) => (
                    <View
                      key={`cell-${rowIndex}-${columnIndex}`}
                      style={[
                        styles.tableCell,
                        {
                          width: columnWidth(columnIndex),
                          borderRightColor: palette.border,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={2}
                        style={[styles.cellText, { color: palette.text }]}
                      >
                        {row[columnIndex] || ""}
                      </Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
          <Text style={[styles.tableNote, { color: palette.muted }]}>
            {tablePreview.sheetName ? `${tablePreview.sheetName} · ` : ""}
            {Math.min(totalRows, tableRows.length)} of {totalRows} coin rows
            shown · scroll horizontally to view more columns
            {fileType === "csv" ? " · photos are not included in CSV" : ""}
          </Text>
        </View>
      ) : (
        <View style={styles.centerState}>
          <Text style={[styles.stateText, { color: palette.muted }]}>
            No preview is available for this file.
          </Text>
        </View>
      )}

      <View style={styles.bottomActions}>
        <TouchableOpacity
          onPress={() => void openWith()}
          style={[
            styles.actionButton,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Ionicons name="document-outline" size={19} color={palette.text} />
          <Text style={[styles.actionButtonText, { color: palette.text }]}>
            Open with
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => void shareFile()}
          style={[
            styles.actionButton,
            styles.shareButton,
            { backgroundColor: palette.accent },
          ]}
        >
          <Ionicons
            name="share-social-outline"
            size={19}
            color={palette.white}
          />
          <Text style={[styles.actionButtonText, { color: palette.white }]}>
            Share
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    minHeight: 60,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontFamily: SERIF, fontSize: 18, fontWeight: "700" },
  fileMetaCard: {
    marginHorizontal: 17,
    marginTop: 3,
    minHeight: 66,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  fileIcon: {
    width: 46,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  fileIconLabel: {
    fontFamily: SERIF,
    fontSize: 8,
    fontWeight: "700",
    marginTop: -2,
  },
  fileMetaText: { flex: 1, gap: 3 },
  fileName: { fontFamily: SERIF, fontSize: 14, fontWeight: "700" },
  fileDescription: { fontFamily: SERIF, fontSize: 11 },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 26,
    gap: 12,
  },
  stateText: { fontFamily: SERIF, fontSize: 13, textAlign: "center" },
  pdfPreviewWrap: { flex: 1, paddingTop: 14, paddingBottom: 4 },
  pdfPages: { paddingHorizontal: 21, gap: 14 },
  pdfPage: {
    minHeight: 440,
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
    borderRadius: 3,
    elevation: 2,
  },
  pdfHeader: {
    minHeight: 43,
    backgroundColor: "#252E29",
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 9,
  },
  pdfLogo: {
    width: 29,
    height: 29,
    borderRadius: 7,
    backgroundColor: "#101512",
    alignItems: "center",
    justifyContent: "center",
  },
  pdfHeaderText: { flex: 1 },
  pdfHeaderTitle: {
    color: "#E7C18B",
    fontFamily: SERIF,
    fontSize: 12,
    fontWeight: "700",
  },
  pdfHeaderSubtitle: {
    color: "#DED8CC",
    fontFamily: SERIF,
    fontSize: 7,
    marginTop: 2,
  },
  pdfSubheading: {
    color: "#25211D",
    fontFamily: SERIF,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 13,
    marginBottom: 8,
  },
  pdfCoinRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#D8D3CA",
    gap: 6,
    paddingVertical: 5,
  },
  pdfPhotos: { flexDirection: "row", gap: 3 },
  coinThumb: {
    width: 29,
    height: 29,
    borderRadius: 15,
    borderWidth: 1,
    backgroundColor: "#E9E7E0",
  },
  coinThumbFallback: { alignItems: "center", justifyContent: "center" },
  pdfCoinDetails: { flex: 1, minWidth: 0 },
  pdfCoinName: {
    color: "#25211D",
    fontFamily: SERIF,
    fontSize: 9,
    fontWeight: "700",
  },
  pdfCoinMeta: {
    color: "#756D63",
    fontFamily: SERIF,
    fontSize: 7,
    marginTop: 2,
  },
  pdfCoinCondition: {
    color: "#756D63",
    fontFamily: SERIF,
    fontSize: 6.5,
    marginTop: 2,
  },
  pdfPrice: {
    color: "#936039",
    fontFamily: SERIF,
    fontSize: 7,
    fontWeight: "700",
    maxWidth: 67,
    textAlign: "right",
  },
  pdfFooter: {
    marginTop: "auto",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 10,
  },
  pdfFooterText: { color: "#8A837A", fontFamily: SERIF, fontSize: 6.5 },
  pageDots: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 12,
  },
  pageDot: { width: 6, height: 6, borderRadius: 3 },
  pageMeta: {
    fontFamily: SERIF,
    textAlign: "center",
    fontSize: 12,
    marginTop: 9,
  },
  tablePreviewWrap: { flex: 1, paddingTop: 15, paddingHorizontal: 16 },
  sheet: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: "hidden",
    alignSelf: "flex-start",
  },
  columnLetters: { flexDirection: "row", height: 26, borderBottomWidth: 1 },
  columnLetterCell: {
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  columnLetterText: { fontFamily: SERIF, fontSize: 10, fontWeight: "700" },
  tableRow: {
    flexDirection: "row",
    minHeight: 39,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableHeaderRow: { minHeight: 44 },
  rowNumberCell: {
    width: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  rowNumberText: { fontFamily: SERIF, fontSize: 10 },
  tableCell: {
    paddingHorizontal: 8,
    paddingVertical: 7,
    justifyContent: "center",
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  tableHeaderText: { fontFamily: SERIF, fontSize: 10, fontWeight: "700" },
  cellText: { fontFamily: SERIF, fontSize: 10 },
  tableNote: { fontFamily: SERIF, fontSize: 11, marginTop: 13, lineHeight: 17 },
  bottomActions: {
    paddingHorizontal: 19,
    paddingTop: 12,
    paddingBottom: 9,
    flexDirection: "row",
    gap: 10,
  },
  actionButton: {
    minHeight: 53,
    flex: 1,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  shareButton: { borderWidth: 0 },
  actionButtonText: { fontFamily: SERIF, fontSize: 15, fontWeight: "700" },
});
