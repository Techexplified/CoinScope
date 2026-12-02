import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { getCollection } from "../lib/collection";
import { saveExportImportCompletion } from "../lib/exportImportSession";
import { getFavoriteIds } from "../lib/favorites";
import {
  exportCollection,
  getImportSummary,
  importCoins,
  parseImportFile,
  pickImportFile,
} from "../lib/exportImport";
import type {
  ExportFormat,
  ExportScope,
  ImportCoin,
  ImportConflictMode,
  ImportSummary,
} from "../lib/exportImport";
import type { ScanRecord } from "../lib/scanHistory";
import { useAppTheme } from "../lib/theme";
import { SERIF } from "./components/OnboardingShared";

const FORMAT_OPTIONS: Array<{
  id: ExportFormat;
  title: string;
  suffix: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { id: "csv", title: "CSV", suffix: ".csv", icon: "document-text-outline" },
  { id: "xlsx", title: "Excel", suffix: ".xlsx", icon: "document-outline" },
  {
    id: "pdf",
    title: "PDF",
    suffix: "catalogue",
    icon: "document-text-outline",
  },
];

const EXPORT_SCOPE_OPTIONS: Array<{
  id: ExportScope;
  title: string;
  subtitle: string;
}> = [
  { id: "all", title: "All coins", subtitle: "" },
  { id: "favorites", title: "Favorites only", subtitle: "" },
  { id: "selected", title: "Choose coins", subtitle: "Select manually" },
];

const CONFLICT_OPTIONS: Array<{ id: ImportConflictMode; title: string }> = [
  { id: "skip", title: "Skip duplicates" },
  { id: "replace", title: "Replace existing" },
  { id: "keep", title: "Keep both" },
];

function formatCount(count: number): string {
  return `${count} ${count === 1 ? "coin" : "coins"}`;
}

function coinTitle(record: ScanRecord): string {
  return (
    record.analysis?.name || record.analysis?.denomination || "Unknown coin"
  );
}

function importMimeType(fileName: string): string {
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return "application/pdf";
  if (extension === "csv") return "text/csv";
  if (extension === "xlsx")
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return "application/octet-stream";
}

function importFormat(fileName: string): ExportFormat {
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return "pdf";
  if (extension === "csv") return "csv";
  return "xlsx";
}

export default function ExportImportScreen() {
  const router = useRouter();
  const { palette, isDark, settings } = useAppTheme();
  const [activeTab, setActiveTab] = useState<"export" | "import">("export");
  const [collection, setCollection] = useState<ScanRecord[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [scope, setScope] = useState<ExportScope>("all");
  const [format, setFormat] = useState<ExportFormat>("xlsx");
  const [includePhotos, setIncludePhotos] = useState(true);
  const [selectedCoinIds, setSelectedCoinIds] = useState<string[]>([]);
  const [selectionVisible, setSelectionVisible] = useState(false);
  const [selectionSearch, setSelectionSearch] = useState("");
  const [isExporting, setIsExporting] = useState(false);

  const [pickedFile, setPickedFile] = useState<{
    name: string;
    size?: number;
    uri: string;
    mimeType?: string;
  } | null>(null);
  const [importedCoins, setImportedCoins] = useState<ImportCoin[]>([]);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(
    null,
  );
  const [conflictMode, setConflictMode] = useState<ImportConflictMode>("skip");
  const [isPicking, setIsPicking] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState("");

  const refreshCollection = useCallback(async () => {
    try {
      const [coins, favorites] = await Promise.all([
        getCollection(),
        getFavoriteIds(),
      ]);
      setCollection(coins);
      setFavoriteIds(favorites);
      setSelectedCoinIds((current) =>
        current.filter((id) => coins.some((coin) => coin.id === id)),
      );
    } catch (error) {
      console.warn("Could not load collection for export:", error);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshCollection();
    }, [refreshCollection]),
  );

  const favoriteCoins = useMemo(
    () => collection.filter((record) => favoriteIds.includes(record.id)),
    [collection, favoriteIds],
  );

  const exportCoins = useMemo(() => {
    if (scope === "favorites") return favoriteCoins;
    if (scope === "selected")
      return collection.filter((record) => selectedCoinIds.includes(record.id));
    return collection;
  }, [collection, favoriteCoins, scope, selectedCoinIds]);

  const searchedSelectionCoins = useMemo(() => {
    const query = selectionSearch.trim().toLowerCase();
    if (!query) return collection;
    return collection.filter((record) => {
      const searchable = [
        record.analysis?.name,
        record.analysis?.country,
        record.analysis?.year,
        record.analysis?.denomination,
      ]
        .join(" ")
        .toLowerCase();
      return searchable.includes(query);
    });
  }, [collection, selectionSearch]);

  const activeImportCount = useMemo(() => {
    if (!importSummary) return 0;
    return conflictMode === "skip"
      ? importSummary.newCoins
      : importSummary.total;
  }, [conflictMode, importSummary]);

  const handleExport = async () => {
    if (!exportCoins.length || isExporting) return;
    setIsExporting(true);
    try {
      const saved = await exportCollection(exportCoins, format, includePhotos);
      await saveExportImportCompletion({
        action: "export",
        fileName: saved.fileName,
        fileUri: saved.uri,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        coinCount: exportCoins.length,
        format,
        summary: `${formatCount(exportCoins.length)} · ${FORMAT_OPTIONS.find((item) => item.id === format)?.title || format.toUpperCase()}`,
        previewRecords: exportCoins,
        favoriteIds: favoriteIds.filter((id) =>
          exportCoins.some((coin) => coin.id === id),
        ),
        createdAt: Date.now(),
      });
      router.push("/export-import-complete");
    } catch (error) {
      console.error("CoinScope export failed:", error);
      Alert.alert(
        "Export failed",
        error instanceof Error
          ? error.message
          : "Couldn't export your coins. Please try again.",
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handlePickFile = async () => {
    if (isPicking || isParsing) return;
    setIsPicking(true);
    setImportError("");
    try {
      const asset = await pickImportFile();
      if (!asset) return;
      setPickedFile({
        name: asset.name,
        size: asset.size,
        uri: asset.uri,
        mimeType: asset.mimeType || importMimeType(asset.name),
      });
      setImportedCoins([]);
      setImportSummary(null);
      setIsParsing(true);
      const parsed = await parseImportFile(asset.uri, asset.name);
      if (!parsed.length) {
        throw new Error(
          "No coin records were found. Choose a CoinScope export in PDF, CSV, or XLSX format.",
        );
      }
      const summary = await getImportSummary(parsed);
      setImportedCoins(parsed);
      setImportSummary(summary);
      setConflictMode("skip");
    } catch (error) {
      console.warn("Could not read import file:", error);
      setPickedFile(null);
      setImportedCoins([]);
      setImportSummary(null);
      setImportError(
        error instanceof Error
          ? error.message
          : "Couldn't read this file. Please choose another one.",
      );
    } finally {
      setIsPicking(false);
      setIsParsing(false);
    }
  };

  const handleImport = async () => {
    if (
      !importedCoins.length ||
      !importSummary ||
      !activeImportCount ||
      isImporting
    )
      return;
    setIsImporting(true);
    try {
      const sourceFile = pickedFile;
      if (!sourceFile)
        throw new Error("Choose an import file again before continuing.");
      const previewRecords = importedCoins.map((item) => item.record);
      const result = await importCoins(importedCoins, conflictMode);
      await refreshCollection();
      await saveExportImportCompletion({
        action: "import",
        fileName: sourceFile.name,
        fileUri: sourceFile.uri,
        mimeType: sourceFile.mimeType || importMimeType(sourceFile.name),
        sizeBytes: sourceFile.size || 0,
        coinCount: importedCoins.length,
        format: importFormat(sourceFile.name),
        summary: `${result.imported} imported · ${result.replaced} replaced · ${result.skipped} skipped`,
        previewRecords,
        favoriteIds: importedCoins
          .filter((item) => item.favorite)
          .map((item) => item.record.id),
        createdAt: Date.now(),
      });
      setPickedFile(null);
      setImportedCoins([]);
      setImportSummary(null);
      setImportError("");
      router.push("/export-import-complete");
    } catch (error) {
      console.error("CoinScope import failed:", error);
      Alert.alert(
        "Import failed",
        error instanceof Error
          ? error.message
          : "Couldn't import the selected file.",
      );
    } finally {
      setIsImporting(false);
    }
  };

  const toggleSelectedCoin = (id: string) => {
    setSelectedCoinIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  };

  const selectAllVisible = () => {
    const visibleIds = searchedSelectionCoins.map((coin) => coin.id);
    setSelectedCoinIds((current) => [...new Set([...current, ...visibleIds])]);
  };

  const clearImportFile = () => {
    setPickedFile(null);
    setImportedCoins([]);
    setImportSummary(null);
    setImportError("");
  };

  const border = palette.border;
  const surface = palette.surface;
  const mutedText = palette.muted;
  const iconTint = palette.accent;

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
          activeOpacity={0.75}
          onPress={() => router.back()}
          style={[
            styles.backButton,
            { backgroundColor: surface, borderColor: border },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={21} color={palette.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: palette.text }]}>
          Export & import
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={[styles.tabs, { backgroundColor: palette.tile }]}>
        <TouchableOpacity
          onPress={() => setActiveTab("export")}
          style={[
            styles.tab,
            activeTab === "export" && { backgroundColor: palette.accent },
          ]}
          activeOpacity={0.8}
        >
          <Ionicons
            name="cloud-upload-outline"
            size={16}
            color={activeTab === "export" ? palette.white : mutedText}
          />
          <Text
            style={[
              styles.tabText,
              { color: activeTab === "export" ? palette.white : mutedText },
            ]}
          >
            Export
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setActiveTab("import")}
          style={[
            styles.tab,
            activeTab === "import" && { backgroundColor: palette.accent },
          ]}
          activeOpacity={0.8}
        >
          <Ionicons
            name="download-outline"
            size={16}
            color={activeTab === "import" ? palette.white : mutedText}
          />
          <Text
            style={[
              styles.tabText,
              { color: activeTab === "import" ? palette.white : mutedText },
            ]}
          >
            Import
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === "export" ? (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            What to export
          </Text>
          <View style={styles.optionList}>
            {EXPORT_SCOPE_OPTIONS.map((option) => {
              const selected = scope === option.id;
              const count =
                option.id === "all"
                  ? collection.length
                  : option.id === "favorites"
                    ? favoriteCoins.length
                    : selectedCoinIds.length;
              return (
                <TouchableOpacity
                  key={option.id}
                  style={[
                    styles.choiceCard,
                    {
                      backgroundColor: surface,
                      borderColor: selected ? palette.accent : border,
                    },
                    selected && styles.selectedChoiceCard,
                  ]}
                  activeOpacity={0.8}
                  onPress={() => {
                    setScope(option.id);
                    if (option.id === "selected") setSelectionVisible(true);
                  }}
                >
                  <Ionicons
                    name={selected ? "radio-button-on" : "radio-button-off"}
                    size={22}
                    color={selected ? palette.accent : mutedText}
                  />
                  <Text style={[styles.choiceTitle, { color: palette.text }]}>
                    {option.title}
                  </Text>
                  <Text style={[styles.choiceTrailing, { color: mutedText }]}>
                    {option.id === "selected"
                      ? selectedCoinIds.length
                        ? formatCount(count)
                        : option.subtitle
                      : formatCount(count)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text
            style={[
              styles.sectionTitle,
              styles.formatHeading,
              { color: palette.text },
            ]}
          >
            Format
          </Text>
          <View style={styles.formatRow}>
            {FORMAT_OPTIONS.map((option) => {
              const selected = format === option.id;
              return (
                <TouchableOpacity
                  key={option.id}
                  activeOpacity={0.8}
                  onPress={() => setFormat(option.id)}
                  style={[
                    styles.formatCard,
                    {
                      backgroundColor: surface,
                      borderColor: selected ? palette.accent : border,
                    },
                    selected && styles.selectedFormatCard,
                  ]}
                >
                  <Ionicons
                    name={option.icon}
                    size={23}
                    color={palette.accent}
                  />
                  {selected ? (
                    <View
                      style={[
                        styles.formatCheck,
                        { backgroundColor: palette.accent },
                      ]}
                    >
                      <Ionicons
                        name="checkmark"
                        size={10}
                        color={palette.white}
                      />
                    </View>
                  ) : null}
                  <Text style={[styles.formatTitle, { color: palette.text }]}>
                    {option.title}
                  </Text>
                  <Text style={[styles.formatSuffix, { color: mutedText }]}>
                    {option.suffix}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View
            style={[
              styles.photoToggleRow,
              { backgroundColor: surface, borderColor: border },
            ]}
          >
            <Ionicons name="image-outline" size={20} color={palette.accent} />
            <View style={styles.photoToggleText}>
              <Text style={[styles.photoToggleTitle, { color: palette.text }]}>
                Include coin photos
              </Text>
              <Text style={[styles.photoToggleSubtitle, { color: mutedText }]}>
                Front & back images for Excel and PDF
              </Text>
            </View>
            <Switch
              value={includePhotos}
              onValueChange={setIncludePhotos}
              trackColor={{ false: palette.tile, true: palette.accent }}
              thumbColor={palette.white}
            />
          </View>

          <View style={styles.savedNote}>
            <Ionicons
              name="information-circle-outline"
              size={16}
              color={mutedText}
            />
            <Text style={[styles.savedNoteText, { color: mutedText }]}>
              Saved to Downloads · share anytime
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.primaryButton,
              { backgroundColor: palette.accent },
              (!exportCoins.length || isExporting) && styles.disabledButton,
            ]}
            activeOpacity={0.85}
            onPress={() => void handleExport()}
            disabled={!exportCoins.length || isExporting}
          >
            {isExporting ? (
              <ActivityIndicator color={palette.white} />
            ) : (
              <Ionicons
                name="cloud-upload-outline"
                size={18}
                color={palette.white}
              />
            )}
            <Text style={[styles.primaryButtonText, { color: palette.white }]}>
              {isExporting
                ? "Exporting…"
                : scope === "selected" && !selectedCoinIds.length
                  ? "Choose coins"
                  : `Export ${formatCount(exportCoins.length)}`}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TouchableOpacity
            activeOpacity={0.8}
            style={[
              styles.filePickerBox,
              { backgroundColor: palette.tile, borderColor: palette.accent },
            ]}
            onPress={() => void handlePickFile()}
            disabled={isPicking || isParsing}
          >
            <View style={[styles.filePickerIcon, { backgroundColor: surface }]}>
              {isPicking || isParsing ? (
                <ActivityIndicator color={palette.accent} />
              ) : (
                <Ionicons
                  name="download-outline"
                  size={22}
                  color={palette.accent}
                />
              )}
            </View>
            <Text style={[styles.filePickerTitle, { color: palette.text }]}>
              Choose a file to import
            </Text>
            <Text style={[styles.filePickerSubtitle, { color: mutedText }]}>
              CoinScope PDF, CSV or Excel (.xlsx) only
            </Text>
            <Text style={[styles.browseText, { color: palette.accent }]}>
              Browse files
            </Text>
          </TouchableOpacity>

          {pickedFile ? (
            <View
              style={[
                styles.pickedFileCard,
                { backgroundColor: surface, borderColor: border },
              ]}
            >
              <View
                style={[styles.fileTypeIcon, { backgroundColor: palette.tile }]}
              >
                <Ionicons
                  name="document-outline"
                  size={22}
                  color={palette.accent}
                />
                <Text style={[styles.fileTypeLabel, { color: palette.accent }]}>
                  {pickedFile.name.split(".").pop()?.toUpperCase()}
                </Text>
              </View>
              <View style={styles.pickedFileText}>
                <Text
                  style={[styles.pickedFileName, { color: palette.text }]}
                  numberOfLines={1}
                >
                  {pickedFile.name}
                </Text>
                <Text style={[styles.pickedFileMeta, { color: mutedText }]}>
                  {isParsing
                    ? "Reading file…"
                    : `${formatCount(importSummary?.total || 0)} found${importSummary ? ` · ${importSummary.duplicates} already saved` : ""}`}
                </Text>
              </View>
              <TouchableOpacity
                onPress={clearImportFile}
                hitSlop={10}
                accessibilityLabel="Remove selected file"
              >
                <Ionicons name="close" size={21} color={mutedText} />
              </TouchableOpacity>
            </View>
          ) : null}

          {importError ? (
            <View
              style={[
                styles.errorBox,
                { backgroundColor: palette.dangerSurface },
              ]}
            >
              <Ionicons
                name="alert-circle-outline"
                size={17}
                color={palette.danger}
              />
              <Text style={[styles.errorText, { color: palette.danger }]}>
                {importError}
              </Text>
            </View>
          ) : null}

          {importSummary ? (
            <>
              <Text
                style={[
                  styles.sectionTitle,
                  styles.conflictHeading,
                  { color: palette.text },
                ]}
              >
                If a coin already exists
              </Text>
              <View style={styles.conflictList}>
                {CONFLICT_OPTIONS.map((option) => {
                  const selected = conflictMode === option.id;
                  const detail =
                    option.id === "skip"
                      ? `Import ${importSummary.newCoins} new ${importSummary.newCoins === 1 ? "coin" : "coins"}`
                      : option.id === "replace"
                        ? `Overwrite ${importSummary.duplicates} ${importSummary.duplicates === 1 ? "coin" : "coins"}`
                        : `Import all ${importSummary.total} coins`;
                  return (
                    <TouchableOpacity
                      key={option.id}
                      activeOpacity={0.8}
                      onPress={() => setConflictMode(option.id)}
                      style={[
                        styles.conflictCard,
                        {
                          backgroundColor: surface,
                          borderColor: selected ? palette.accent : border,
                        },
                        selected && styles.selectedConflictCard,
                      ]}
                    >
                      <Ionicons
                        name={selected ? "radio-button-on" : "radio-button-off"}
                        size={22}
                        color={selected ? palette.accent : mutedText}
                      />
                      <View style={styles.conflictTextWrap}>
                        <Text
                          style={[
                            styles.conflictTitle,
                            { color: palette.text },
                          ]}
                        >
                          {option.title}
                        </Text>
                        <Text
                          style={[
                            styles.conflictSubtitle,
                            { color: mutedText },
                          ]}
                        >
                          {detail}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TouchableOpacity
                style={[
                  styles.primaryButton,
                  { backgroundColor: palette.accent },
                  (!activeImportCount || isImporting) && styles.disabledButton,
                ]}
                activeOpacity={0.85}
                onPress={() => void handleImport()}
                disabled={!activeImportCount || isImporting}
              >
                {isImporting ? (
                  <ActivityIndicator color={palette.white} />
                ) : (
                  <Ionicons
                    name="download-outline"
                    size={18}
                    color={palette.white}
                  />
                )}
                <Text
                  style={[styles.primaryButtonText, { color: palette.white }]}
                >
                  {isImporting
                    ? "Importing…"
                    : activeImportCount
                      ? `Import ${formatCount(activeImportCount)}`
                      : "Nothing new to import"}
                </Text>
              </TouchableOpacity>
            </>
          ) : null}
        </ScrollView>
      )}

      <Modal
        visible={selectionVisible}
        transparent
        animationType={settings.reduceMotion ? "none" : "slide"}
        onRequestClose={() => setSelectionVisible(false)}
      >
        <View
          style={[styles.modalOverlay, { backgroundColor: "rgba(0,0,0,0.48)" }]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSelectionVisible(false)}
          />
          <View
            style={[
              styles.selectionSheet,
              {
                backgroundColor: palette.background,
                borderColor: palette.border,
              },
            ]}
          >
            <View
              style={[styles.modalHandle, { backgroundColor: palette.muted }]}
            />
            <View style={styles.selectionHeader}>
              <Text style={[styles.modalTitle, { color: palette.text }]}>
                Choose coins
              </Text>
              <TouchableOpacity
                onPress={() => setSelectionVisible(false)}
                hitSlop={10}
              >
                <Ionicons name="close" size={21} color={palette.muted} />
              </TouchableOpacity>
            </View>
            <TextInput
              value={selectionSearch}
              onChangeText={setSelectionSearch}
              placeholder="Search your collection"
              placeholderTextColor={palette.muted}
              style={[
                styles.searchInput,
                {
                  backgroundColor: surface,
                  color: palette.text,
                  borderColor: border,
                },
              ]}
            />
            <View style={styles.selectionActions}>
              <Text style={[styles.selectionCount, { color: mutedText }]}>
                {formatCount(selectedCoinIds.length)} selected
              </Text>
              <TouchableOpacity onPress={selectAllVisible}>
                <Text style={[styles.selectAllText, { color: palette.accent }]}>
                  Select visible
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSelectedCoinIds([])}>
                <Text style={[styles.selectAllText, { color: mutedText }]}>
                  Clear
                </Text>
              </TouchableOpacity>
            </View>
            <FlatList
              data={searchedSelectionCoins}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.selectionList}
              renderItem={({ item }) => {
                const selected = selectedCoinIds.includes(item.id);
                return (
                  <TouchableOpacity
                    style={[
                      styles.selectionCoin,
                      {
                        backgroundColor: surface,
                        borderColor: selected ? palette.accent : border,
                      },
                    ]}
                    onPress={() => toggleSelectedCoin(item.id)}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={selected ? "checkbox" : "square-outline"}
                      size={21}
                      color={selected ? palette.accent : mutedText}
                    />
                    <View style={styles.selectionCoinText}>
                      <Text
                        style={[
                          styles.selectionCoinTitle,
                          { color: palette.text },
                        ]}
                        numberOfLines={1}
                      >
                        {coinTitle(item)}
                      </Text>
                      <Text
                        style={[
                          styles.selectionCoinSubtitle,
                          { color: mutedText },
                        ]}
                        numberOfLines={1}
                      >
                        {item.analysis?.country} · {item.analysis?.year}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <Text style={[styles.emptySelection, { color: mutedText }]}>
                  No coins found.
                </Text>
              }
            />
            <TouchableOpacity
              onPress={() => setSelectionVisible(false)}
              style={[
                styles.primaryButton,
                { backgroundColor: palette.accent },
              ]}
            >
              <Text
                style={[styles.primaryButtonText, { color: palette.white }]}
              >
                Done · {formatCount(selectedCoinIds.length)}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    minHeight: 64,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontFamily: SERIF, fontSize: 18, fontWeight: "700" },
  headerSpacer: { width: 40 },
  tabs: {
    marginHorizontal: 18,
    marginTop: 4,
    marginBottom: 20,
    height: 44,
    borderRadius: 24,
    padding: 4,
    flexDirection: "row",
  },
  tab: {
    flex: 1,
    borderRadius: 21,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  tabText: { fontFamily: SERIF, fontSize: 14, fontWeight: "700" },
  content: { paddingHorizontal: 18, paddingBottom: 30 },
  sectionTitle: {
    fontFamily: SERIF,
    fontSize: 17,
    fontWeight: "700",
    marginHorizontal: 7,
    marginBottom: 10,
  },
  optionList: { gap: 7 },
  choiceCard: {
    minHeight: 54,
    borderWidth: 1,
    borderRadius: 15,
    paddingHorizontal: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  selectedChoiceCard: { borderWidth: 1.6 },
  choiceTitle: { flex: 1, fontFamily: SERIF, fontSize: 14, fontWeight: "700" },
  choiceTrailing: { fontFamily: SERIF, fontSize: 12 },
  formatHeading: { marginTop: 18 },
  formatRow: { flexDirection: "row", gap: 8 },
  formatCard: {
    flex: 1,
    minHeight: 92,
    borderWidth: 1,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    position: "relative",
    paddingVertical: 8,
  },
  selectedFormatCard: { borderWidth: 1.7 },
  formatCheck: {
    position: "absolute",
    right: 8,
    top: 8,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  formatTitle: { fontFamily: SERIF, fontSize: 14, fontWeight: "700" },
  formatSuffix: { fontFamily: SERIF, fontSize: 12 },
  photoToggleRow: {
    marginTop: 17,
    borderWidth: 1,
    borderRadius: 16,
    minHeight: 66,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  photoToggleText: { flex: 1 },
  photoToggleTitle: { fontFamily: SERIF, fontSize: 14, fontWeight: "700" },
  photoToggleSubtitle: { fontFamily: SERIF, fontSize: 12, marginTop: 2 },
  savedNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 14,
    marginHorizontal: 7,
  },
  savedNoteText: { fontFamily: SERIF, fontSize: 12 },
  lastExportText: { fontSize: 11, marginTop: 8, marginHorizontal: 7 },
  primaryButton: {
    marginTop: 28,
    minHeight: 54,
    paddingHorizontal: 18,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 9,
  },
  primaryButtonText: { fontFamily: SERIF, fontSize: 15, fontWeight: "700" },
  disabledButton: { opacity: 0.45 },
  filePickerBox: {
    minHeight: 166,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  filePickerIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 9,
  },
  filePickerTitle: { fontFamily: SERIF, fontSize: 15, fontWeight: "700" },
  filePickerSubtitle: { fontFamily: SERIF, fontSize: 12, marginTop: 5 },
  browseText: {
    fontFamily: SERIF,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 8,
  },
  pickedFileCard: {
    minHeight: 68,
    borderWidth: 1,
    borderRadius: 15,
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
    marginTop: 15,
    gap: 10,
  },
  fileTypeIcon: {
    width: 44,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  fileTypeLabel: {
    fontFamily: SERIF,
    fontSize: 8,
    fontWeight: "700",
    marginTop: -2,
  },
  pickedFileText: { flex: 1 },
  pickedFileName: { fontFamily: SERIF, fontSize: 13, fontWeight: "700" },
  pickedFileMeta: { fontFamily: SERIF, fontSize: 11, marginTop: 3 },
  errorBox: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    marginTop: 14,
    alignItems: "flex-start",
  },
  errorText: { flex: 1, fontSize: 12, lineHeight: 17 },
  conflictHeading: { marginTop: 22 },
  conflictList: { gap: 7 },
  conflictCard: {
    minHeight: 61,
    borderWidth: 1,
    borderRadius: 15,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  selectedConflictCard: { borderWidth: 1.6 },
  conflictTextWrap: { flex: 1 },
  conflictTitle: { fontFamily: SERIF, fontSize: 14, fontWeight: "700" },
  conflictSubtitle: { fontFamily: SERIF, fontSize: 11.5, marginTop: 2 },
  modalOverlay: { flex: 1, justifyContent: "flex-end" },
  selectionSheet: {
    maxHeight: "85%",
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 18,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 3,
    alignSelf: "center",
    marginBottom: 14,
  },
  selectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  modalTitle: { fontFamily: SERIF, fontSize: 18, fontWeight: "700" },
  searchInput: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 13,
    fontSize: 14,
  },
  selectionActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 12,
  },
  selectionCount: { flex: 1, fontSize: 12 },
  selectAllText: { fontFamily: SERIF, fontSize: 12, fontWeight: "700" },
  selectionList: { paddingBottom: 12, gap: 7 },
  selectionCoin: {
    minHeight: 57,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  selectionCoinText: { flex: 1 },
  selectionCoinTitle: { fontFamily: SERIF, fontSize: 13, fontWeight: "700" },
  selectionCoinSubtitle: { fontFamily: SERIF, fontSize: 11, marginTop: 2 },
  emptySelection: { textAlign: "center", padding: 22, fontSize: 13 },
});
