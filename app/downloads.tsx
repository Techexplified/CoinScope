import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  clearDownloadItems,
  DownloadItem,
  getDownloadItems,
  removeDownloadItem,
} from "../lib/downloads";
import { useAppTheme } from "../lib/theme";
import { SERIF } from "./components/OnboardingShared";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

const DOWNLOAD_DIRECTORY_KEY = "coinscope:pdf-download-directory";

function fileKind(item: DownloadItem): string {
  if (
    item.mimeType === "application/pdf" ||
    item.fileName.toLowerCase().endsWith(".pdf")
  )
    return "PDF";
  if (item.fileName.toLowerCase().endsWith(".xlsx")) return "Excel";
  if (item.fileName.toLowerCase().endsWith(".csv")) return "CSV";
  return item.mimeType.split("/").pop()?.toUpperCase() || "FILE";
}

export default function DownloadsScreen() {
  const router = useRouter();
  const { palette, isDark } = useAppTheme();
  const [items, setItems] = useState<DownloadItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeItem, setActiveItem] = useState<DownloadItem | null>(null);
  const [isSavingAgain, setIsSavingAgain] = useState(false);

  const refreshDownloads = useCallback(async () => {
    setIsLoading(true);
    try {
      setItems(await getDownloadItems());
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshDownloads();
    }, [refreshDownloads]),
  );

  const reportItems = useMemo(
    () => items.filter((item) => item.category === "report"),
    [items],
  );
  const exportItems = useMemo(
    () => items.filter((item) => item.category === "export"),
    [items],
  );
  const storageBytes = useMemo(
    () => items.reduce((sum, item) => sum + item.sizeBytes, 0),
    [items],
  );

  const shareItem = async (item: DownloadItem) => {
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        Alert.alert(
          "Sharing unavailable",
          "This device cannot share files right now.",
        );
        return;
      }
      await Sharing.shareAsync(item.uri, {
        mimeType: item.mimeType,
        dialogTitle: item.title,
        UTI: item.mimeType === "application/pdf" ? "com.adobe.pdf" : undefined,
      });
    } catch (error) {
      console.warn("Could not open downloaded file:", error);
      Alert.alert(
        "Unable to open file",
        "The file may have been removed from this device.",
      );
    }
  };

  const removeItemFromList = async (item: DownloadItem) => {
    try {
      // This removes only the CoinScope index entry. It deliberately does not
      // delete the app copy or the public Downloads/Files copy on the device.
      await removeDownloadItem(item.id);
      setItems((current) => current.filter((saved) => saved.id !== item.id));
      setActiveItem(null);
    } catch (error) {
      console.warn("Could not remove download from CoinScope list:", error);
      Alert.alert("Unable to update downloads", "Please try again.");
    }
  };

  const showItemActions = (item: DownloadItem) => setActiveItem(item);

  const previewItem = async (item: DownloadItem) => {
    setActiveItem(null);
    try {
      const info = await FileSystem.getInfoAsync(item.uri);
      if (!info.exists) {
        Alert.alert(
          "File not found",
          "This file is no longer available in the app's saved files.",
        );
        return;
      }

      if (Platform.OS === "android") {
        const contentUri = await FileSystem.getContentUriAsync(item.uri);
        await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
          data: contentUri,
          type: item.mimeType,
          flags: 1,
        });
      } else {
        // iOS presents the native document preview/share interface, where the
        // user can open the file in a compatible viewer.
        await shareItem(item);
      }
    } catch (error) {
      console.warn("Could not preview downloaded file:", error);
      // Fall back to the system share/open sheet if no viewer handled the URI.
      await shareItem(item);
    }
  };

  const saveAgainToPhone = async (item: DownloadItem) => {
    setActiveItem(null);
    if (isSavingAgain) return;
    setIsSavingAgain(true);
    try {
      const info = await FileSystem.getInfoAsync(item.uri);
      if (!info.exists)
        throw new Error("The saved file is no longer available.");

      if (Platform.OS === "android") {
        const { StorageAccessFramework } = FileSystem;
        const base64 = await FileSystem.readAsStringAsync(item.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const extensionMatch = /\.[^.]+$/.exec(item.fileName);
        const extension = extensionMatch?.[0] ?? "";
        const stem = extension
          ? item.fileName.slice(0, -extension.length)
          : item.fileName;
        const copyName = `${stem}-copy-${Date.now()}${extension}`;

        const writeCopy = async (directoryUri: string) => {
          const destinationUri = await StorageAccessFramework.createFileAsync(
            directoryUri,
            copyName,
            item.mimeType,
          );
          await FileSystem.writeAsStringAsync(destinationUri, base64, {
            encoding: FileSystem.EncodingType.Base64,
          });
        };

        let directoryUri = await AsyncStorage.getItem(DOWNLOAD_DIRECTORY_KEY);
        if (directoryUri) {
          try {
            await writeCopy(directoryUri);
            Alert.alert(
              "Saved to phone",
              `${copyName} was saved again to your Downloads folder.`,
            );
            return;
          } catch (error) {
            console.warn(
              "Stored Downloads folder permission is unavailable:",
              error,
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
        await AsyncStorage.setItem(DOWNLOAD_DIRECTORY_KEY, directoryUri);
        await writeCopy(directoryUri);
        Alert.alert(
          "Saved to phone",
          `${copyName} was saved to your selected folder.`,
        );
        return;
      }

      // On iOS, the system document/share sheet provides Save to Files.
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        Alert.alert(
          "Sharing unavailable",
          "This device cannot export files right now.",
        );
        return;
      }
      await Sharing.shareAsync(item.uri, {
        mimeType: item.mimeType,
        dialogTitle: `Save ${item.title} again`,
      });
    } catch (error) {
      console.warn("Could not save download again:", error);
      Alert.alert(
        "Unable to save file",
        "The file could not be saved again. Please try again.",
      );
    } finally {
      setIsSavingAgain(false);
    }
  };

  const clearAll = () => {
    if (!items.length) return;
    Alert.alert(
      "Clear all downloads?",
      "This removes every entry from the CoinScope Downloads list. The actual files already saved on your phone will not be deleted.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear all",
          style: "destructive",
          onPress: () => {
            void (async () => {
              // Clear only the in-app registry. Never touch the file URIs.
              await clearDownloadItems();
              setItems([]);
              setActiveItem(null);
            })();
          },
        },
      ],
    );
  };

  const styles = useMemo(
    () =>
      StyleSheet.create({
        safeArea: { flex: 1, backgroundColor: palette.background },
        header: {
          minHeight: 66,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 20,
        },
        backButton: {
          position: "absolute",
          left: 18,
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: palette.surface,
          borderWidth: 1,
          borderColor: palette.border,
        },
        headerTitle: {
          color: palette.text,
          fontFamily: SERIF,
          fontSize: 20,
          fontWeight: "700",
        },
        scroll: { flex: 1 },
        content: {
          paddingHorizontal: 18,
          paddingTop: 10,
          paddingBottom: 36,
          gap: 22,
        },
        section: { gap: 8 },
        sectionHeader: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 9,
        },
        sectionTitle: {
          color: palette.text,
          fontFamily: SERIF,
          fontSize: 18,
          fontWeight: "700",
        },
        sectionCount: {
          color: palette.muted,
          fontFamily: SERIF,
          fontSize: 15,
          fontWeight: "600",
        },
        fileCard: {
          minHeight: 69,
          backgroundColor: palette.surface,
          borderWidth: 1,
          borderColor: palette.border,
          borderRadius: 18,
          paddingHorizontal: 12,
          paddingVertical: 8,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        },
        fileBadge: {
          width: 44,
          height: 48,
          borderRadius: 13,
          backgroundColor: palette.tile,
          alignItems: "center",
          justifyContent: "center",
        },
        fileBadgeLabel: {
          color: palette.accent,
          fontSize: 8,
          fontWeight: "700",
          marginTop: -2,
        },
        fileText: { flex: 1, minWidth: 0, gap: 4 },
        fileTitle: {
          color: palette.text,
          fontFamily: SERIF,
          fontSize: 15,
          fontWeight: "700",
        },
        fileSubtitle: { color: palette.muted, fontFamily: SERIF, fontSize: 12 },
        rowAction: {
          width: 28,
          height: 42,
          alignItems: "center",
          justifyContent: "center",
        },
        emptyCard: {
          minHeight: 90,
          borderRadius: 18,
          borderWidth: 1,
          borderColor: palette.border,
          backgroundColor: palette.surface,
          justifyContent: "center",
          alignItems: "center",
          padding: 16,
          gap: 6,
        },
        emptyTitle: {
          color: palette.text,
          fontFamily: SERIF,
          fontWeight: "700",
          fontSize: 16,
        },
        emptySubtitle: {
          color: palette.muted,
          fontFamily: SERIF,
          fontSize: 13,
          textAlign: "center",
        },
        storageCard: {
          marginTop: 8,
          minHeight: 86,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: palette.border,
          backgroundColor: palette.tile,
          paddingHorizontal: 16,
          paddingVertical: 14,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        },
        storageLabel: {
          color: palette.muted,
          fontFamily: SERIF,
          fontSize: 13,
          marginBottom: 5,
        },
        storageValue: {
          color: palette.text,
          fontFamily: SERIF,
          fontSize: 16,
          fontWeight: "700",
        },
        clearButton: {
          borderWidth: 1.3,
          borderColor: palette.danger,
          borderRadius: 24,
          minHeight: 40,
          paddingHorizontal: 13,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 7,
          opacity: items.length ? 1 : 0.5,
        },
        clearText: {
          color: palette.danger,
          fontFamily: SERIF,
          fontSize: 14,
          fontWeight: "700",
        },
        modalRoot: { flex: 1, justifyContent: "flex-end" },
        modalBackdrop: {
          ...StyleSheet.absoluteFillObject,
          backgroundColor: isDark ? "rgba(0,0,0,0.58)" : "rgba(25,20,15,0.42)",
        },
        actionSheet: {
          backgroundColor: palette.surface,
          borderTopLeftRadius: 30,
          borderTopRightRadius: 30,
          paddingTop: 12,
          paddingHorizontal: 24,
          paddingBottom: 28,
          borderWidth: 1,
          borderColor: palette.border,
          gap: 0,
        },
        sheetHandle: {
          width: 42,
          height: 5,
          borderRadius: 4,
          backgroundColor: palette.muted,
          opacity: 0.55,
          alignSelf: "center",
          marginBottom: 22,
        },
        sheetFileHeader: {
          flexDirection: "row",
          alignItems: "center",
          gap: 13,
          paddingBottom: 16,
        },
        sheetFileBadge: {
          width: 47,
          height: 49,
          borderRadius: 14,
          backgroundColor: palette.tile,
          alignItems: "center",
          justifyContent: "center",
        },
        sheetFileTitle: {
          color: palette.text,
          fontFamily: SERIF,
          fontSize: 15,
          fontWeight: "700",
          flex: 1,
        },
        sheetFileSubtitle: {
          color: palette.muted,
          fontFamily: SERIF,
          fontSize: 12,
          marginTop: 4,
        },
        sheetDivider: {
          height: 1,
          backgroundColor: palette.divider,
          marginBottom: 10,
        },
        sheetOption: {
          minHeight: 58,
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
        },
        sheetOptionIcon: {
          width: 46,
          height: 46,
          borderRadius: 15,
          backgroundColor: palette.tile,
          alignItems: "center",
          justifyContent: "center",
        },
        sheetOptionText: {
          color: palette.text,
          fontFamily: SERIF,
          fontSize: 16,
          fontWeight: "700",
        },
        sheetDangerText: {
          color: palette.danger,
          fontFamily: SERIF,
          fontSize: 16,
          fontWeight: "700",
        },
      }),
    [isDark, items.length, palette],
  );

  const renderItem = (item: DownloadItem) => {
    const kind = fileKind(item);
    return (
      <View key={item.id} style={styles.fileCard}>
        <TouchableOpacity
          style={styles.fileBadge}
          activeOpacity={0.8}
          onPress={() => void shareItem(item)}
          accessibilityLabel={`Open ${item.title}`}
        >
          <Ionicons name="document-outline" size={23} color={palette.accent} />
          <Text style={styles.fileBadgeLabel}>{kind}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.fileText}
          activeOpacity={0.75}
          onPress={() => void shareItem(item)}
        >
          <Text style={styles.fileTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.fileSubtitle} numberOfLines={1}>
            {kind} · {formatBytes(item.sizeBytes)} ·{" "}
            {formatDate(item.createdAt)}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.rowAction}
          onPress={() => void shareItem(item)}
          hitSlop={8}
          accessibilityLabel={`Share ${item.title}`}
        >
          <Ionicons
            name="share-social-outline"
            size={19}
            color={palette.muted}
          />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.rowAction}
          onPress={() => showItemActions(item)}
          hitSlop={8}
          accessibilityLabel={`More actions for ${item.title}`}
        >
          <Ionicons name="ellipsis-vertical" size={19} color={palette.muted} />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <StatusBar
        barStyle={isDark ? "light-content" : "dark-content"}
        backgroundColor={palette.background}
      />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.75}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={24} color={palette.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Downloads</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {reportItems.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Coin reports</Text>
              <Text style={styles.sectionCount}>{reportItems.length}</Text>
            </View>
            {reportItems.map(renderItem)}
          </View>
        )}

        {exportItems.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Collection exports</Text>
              <Text style={styles.sectionCount}>{exportItems.length}</Text>
            </View>
            {exportItems.map(renderItem)}
          </View>
        )}

        {!items.length && (
          <View style={styles.emptyCard}>
            <Ionicons
              name="download-outline"
              size={25}
              color={palette.accent}
            />
            <Text style={styles.emptyTitle}>
              {isLoading ? "Loading downloads" : "No downloads yet"}
            </Text>
            <Text style={styles.emptySubtitle}>
              Coin reports and collection exports you save will appear here.
            </Text>
          </View>
        )}

        <View style={styles.storageCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.storageLabel}>Downloads listed</Text>
            <Text style={styles.storageValue}>
              {items.length} {items.length === 1 ? "file" : "files"} ·{" "}
              {formatBytes(storageBytes)}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.clearButton}
            onPress={clearAll}
            disabled={!items.length}
            activeOpacity={0.75}
          >
            <Ionicons name="trash-outline" size={16} color={palette.danger} />
            <Text style={styles.clearText}>Clear all</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <Modal
        visible={!!activeItem}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setActiveItem(null)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setActiveItem(null)}
            accessibilityLabel="Close download actions"
          />
          {activeItem && (
            <View style={styles.actionSheet}>
              <View style={styles.sheetHandle} />
              <View style={styles.sheetFileHeader}>
                <View style={styles.sheetFileBadge}>
                  <Ionicons
                    name="document-outline"
                    size={24}
                    color={palette.accent}
                  />
                  <Text style={styles.fileBadgeLabel}>
                    {fileKind(activeItem)}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.sheetFileTitle} numberOfLines={1}>
                    {activeItem.fileName}
                  </Text>
                  <Text style={styles.sheetFileSubtitle} numberOfLines={1}>
                    {fileKind(activeItem)} · {formatBytes(activeItem.sizeBytes)}{" "}
                    · {formatDate(activeItem.createdAt)}
                  </Text>
                </View>
              </View>
              <View style={styles.sheetDivider} />

              <TouchableOpacity
                style={styles.sheetOption}
                activeOpacity={0.75}
                onPress={() => void previewItem(activeItem)}
              >
                <View style={styles.sheetOptionIcon}>
                  <Ionicons
                    name="eye-outline"
                    size={22}
                    color={palette.accent}
                  />
                </View>
                <Text style={styles.sheetOptionText}>Preview file</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.sheetOption}
                activeOpacity={0.75}
                onPress={() => {
                  const item = activeItem;
                  setActiveItem(null);
                  void shareItem(item);
                }}
              >
                <View style={styles.sheetOptionIcon}>
                  <Ionicons
                    name="share-social-outline"
                    size={22}
                    color={palette.accent}
                  />
                </View>
                <Text style={styles.sheetOptionText}>Share</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.sheetOption}
                activeOpacity={0.75}
                disabled={isSavingAgain}
                onPress={() => void saveAgainToPhone(activeItem)}
              >
                <View style={styles.sheetOptionIcon}>
                  <Ionicons
                    name="download-outline"
                    size={22}
                    color={palette.accent}
                  />
                </View>
                <Text style={styles.sheetOptionText}>
                  {isSavingAgain ? "Saving…" : "Save again to phone"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.sheetOption}
                activeOpacity={0.75}
                onPress={() => void removeItemFromList(activeItem)}
              >
                <View style={styles.sheetOptionIcon}>
                  <Ionicons
                    name="trash-outline"
                    size={22}
                    color={palette.danger}
                  />
                </View>
                <Text style={styles.sheetDangerText}>
                  Remove from Downloads
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
}
