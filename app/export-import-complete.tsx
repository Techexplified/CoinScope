import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  Alert,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Sharing from "expo-sharing";

import { useAppTheme } from "../lib/theme";
import {
  getExportImportCompletion,
  type ExportImportCompletion,
} from "../lib/exportImportSession";
import { SERIF } from "./components/OnboardingShared";

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return "File size unavailable";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function fileExtension(fileName: string): string {
  return fileName.split(".").pop()?.toUpperCase() || "FILE";
}

function formatLabel(format: ExportImportCompletion["format"]): string {
  if (format === "xlsx") return "Excel (.xlsx)";
  if (format === "csv") return "CSV";
  if (format === "pdf") return "PDF catalogue";
  return "CoinScope backup";
}

export default function ExportImportCompleteScreen() {
  const router = useRouter();
  const { palette, isDark } = useAppTheme();
  const [completion, setCompletion] = useState<ExportImportCompletion | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      getExportImportCompletion()
        .then((saved) => {
          if (active) setCompletion(saved);
        })
        .catch(() => {
          if (active) setCompletion(null);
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
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        Alert.alert("Sharing unavailable", "File sharing isn't available on this device.");
        return;
      }
      await Sharing.shareAsync(completion.fileUri, {
        mimeType: completion.mimeType,
        dialogTitle: `Share ${completion.fileName}`,
        UTI: completion.format === "pdf" ? "com.adobe.pdf" : undefined,
      });
    } catch (error) {
      Alert.alert("Couldn't share file", error instanceof Error ? error.message : "Please try again.");
    }
  };

  if (!loading && !completion) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.background }]}>
        <StatusBar barStyle={isDark ? "light-content" : "dark-content"} backgroundColor={palette.background} />
        <View style={styles.emptyState}>
          <Ionicons name="document-outline" size={36} color={palette.muted} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>No recent export or import</Text>
          <TouchableOpacity style={[styles.primaryButton, { backgroundColor: palette.accent }]} onPress={() => router.replace("/export-import")}>
            <Text style={[styles.primaryButtonText, { color: palette.white }]}>Back to Export & Import</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const isExport = completion?.action === "export";
  const title = isExport ? "Collection exported" : "Collection imported";
  const countLabel = completion
    ? `${completion.coinCount} ${completion.coinCount === 1 ? "coin" : "coins"} · ${formatLabel(completion.format)}${completion.sizeBytes ? ` · ${formatBytes(completion.sizeBytes)}` : ""}`
    : "";

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.background }]} edges={["top", "bottom"]}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} backgroundColor={palette.background} />
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.closeButton, { backgroundColor: palette.surface, borderColor: palette.border }]}
          accessibilityRole="button"
          accessibilityLabel="Close completion screen"
        >
          <Ionicons name="close" size={22} color={palette.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: palette.text }]}>Export & import</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.successArea}>
          <View style={[styles.successHalo, { backgroundColor: palette.successSurface }]}>
            <View style={[styles.successCircle, { backgroundColor: palette.success }]}>
              <Ionicons name="checkmark" size={42} color={palette.white} />
            </View>
          </View>
          <Text style={[styles.successTitle, { color: palette.text }]}>{loading ? "Finishing…" : title}</Text>
          <Text style={[styles.successSubtitle, { color: palette.muted }]}>{countLabel}</Text>
          {completion?.summary && completion.action === "import" ? (
            <Text style={[styles.summaryText, { color: palette.muted }]}>{completion.summary}</Text>
          ) : null}
        </View>

        {completion ? (
          <View style={[styles.fileCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={[styles.fileIcon, { backgroundColor: palette.tile }]}>
              <Ionicons name="document-outline" size={25} color={palette.accent} />
              <Text style={[styles.fileIconLabel, { color: palette.accent }]}>{fileExtension(completion.fileName)}</Text>
            </View>
            <View style={styles.fileDetails}>
              <Text style={[styles.fileName, { color: palette.text }]} numberOfLines={1}>{completion.fileName}</Text>
              <View style={styles.savedLine}>
                <Ionicons name="checkmark-circle" size={15} color={palette.success} />
                <Text style={[styles.savedText, { color: palette.success }]}>
                  {isExport ? "Saved to Downloads" : "Imported to your collection"}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        <Text style={[styles.hint, { color: palette.muted }]}>Tap Preview to see how the file looks</Text>

        <TouchableOpacity
          activeOpacity={0.82}
          disabled={!completion}
          onPress={() => router.push("/export-file-preview")}
          style={[styles.outlineButton, { borderColor: palette.accent, backgroundColor: palette.background }]}
        >
          <Ionicons name="eye-outline" size={20} color={palette.accent} />
          <Text style={[styles.outlineButtonText, { color: palette.accent }]}>Preview file</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          disabled={!completion}
          onPress={() => void shareFile()}
          style={[styles.primaryButton, { backgroundColor: palette.accent }]}
        >
          <Ionicons name="share-social-outline" size={20} color={palette.white} />
          <Text style={[styles.primaryButtonText, { color: palette.white }]}>Share file</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.82}
          onPress={() => router.replace(isExport ? "/downloads" : "/collection")}
          style={[styles.secondaryButton, { borderColor: palette.border, backgroundColor: palette.surface }]}
        >
          <Ionicons name={isExport ? "download-outline" : "albums-outline"} size={20} color={palette.text} />
          <Text style={[styles.secondaryButtonText, { color: palette.text }]}>{isExport ? "Open Downloads" : "View Collection"}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: { minHeight: 62, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  closeButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontFamily: SERIF, fontSize: 18, fontWeight: "700" },
  headerSpacer: { width: 44 },
  content: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 22, paddingBottom: 28, justifyContent: "center" },
  successArea: { alignItems: "center", marginBottom: 34 },
  successHalo: { width: 126, height: 126, borderRadius: 63, alignItems: "center", justifyContent: "center", marginBottom: 20 },
  successCircle: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
  successTitle: { fontFamily: SERIF, fontSize: 27, lineHeight: 34, fontWeight: "700", textAlign: "center" },
  successSubtitle: { fontFamily: SERIF, fontSize: 14, marginTop: 8, textAlign: "center" },
  summaryText: { fontFamily: SERIF, fontSize: 12, marginTop: 5, textAlign: "center" },
  fileCard: { minHeight: 78, borderRadius: 17, borderWidth: 1, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  fileIcon: { width: 48, height: 54, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  fileIconLabel: { fontFamily: SERIF, fontSize: 8, fontWeight: "700", marginTop: -2 },
  fileDetails: { flex: 1, gap: 5 },
  fileName: { fontFamily: SERIF, fontSize: 15, fontWeight: "700" },
  savedLine: { flexDirection: "row", alignItems: "center", gap: 5 },
  savedText: { fontFamily: SERIF, fontSize: 12, fontWeight: "700" },
  hint: { fontFamily: SERIF, fontSize: 13, textAlign: "center", marginTop: 25, marginBottom: 25 },
  outlineButton: { minHeight: 58, borderRadius: 30, borderWidth: 1.5, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 10, marginBottom: 12 },
  outlineButtonText: { fontFamily: SERIF, fontSize: 16, fontWeight: "700" },
  primaryButton: { minHeight: 58, borderRadius: 30, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 10, marginBottom: 12 },
  primaryButtonText: { fontFamily: SERIF, fontSize: 16, fontWeight: "700" },
  secondaryButton: { minHeight: 58, borderRadius: 30, borderWidth: 1, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 10 },
  secondaryButtonText: { fontFamily: SERIF, fontSize: 16, fontWeight: "700" },
  emptyState: { flex: 1, padding: 28, alignItems: "center", justifyContent: "center", gap: 16 },
  emptyTitle: { fontFamily: SERIF, fontSize: 18, fontWeight: "700" },
});
