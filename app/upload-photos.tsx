import { useAppTheme, createAdaptiveStyles, resolveThemeColor as themeColor, getAppPalette } from "../lib/theme";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { setPendingImage } from "../lib/pendingImage";
import { getScanHistory } from "../lib/scanHistory";
import { SERIF } from "./components/OnboardingShared";

// ---------- Theme ----------

const C = {
  get bg() { const p = getAppPalette(); return p.mode === "dark" ? p.background : "#F1ECE4"; },
  get ink() { const p = getAppPalette(); return p.mode === "dark" ? p.text : "#22201C"; },
  get muted() { const p = getAppPalette(); return p.mode === "dark" ? p.muted : "#7D756B"; },
  get copper() { const p = getAppPalette(); return p.mode === "dark" ? p.accent : "#91603A"; },
  get card() { const p = getAppPalette(); return p.mode === "dark" ? p.surface : "#FAF7F2"; },
  get cardBorder() { const p = getAppPalette(); return p.mode === "dark" ? p.border : "#E6DFD3"; },
  get emptyCard() { const p = getAppPalette(); return p.mode === "dark" ? p.tile : "#E8E2D9"; },
  get tile() { const p = getAppPalette(); return p.mode === "dark" ? p.tile : "#3A3632"; },
  get green() { const p = getAppPalette(); return p.mode === "dark" ? p.success : "#4E8A6B"; },
};

const GRID_GAP = 8;
const MAX_EDGE = 1024;

type Side = "front" | "back";
// width/height are 0 when unknown (saved scans are already small).
type Photo = { id: string; uri: string; width: number; height: number };

type Shot = { uri: string; base64: string | null; mimeType: string };

// Downscale (never crop) so the whole coin photo is kept, and read the base64
// the analysis step needs.
async function toShot(photo: Photo): Promise<Shot> {
  const longest = Math.max(photo.width, photo.height);
  const actions: ImageManipulator.Action[] = [];
  if (longest > MAX_EDGE) {
    actions.push(
      photo.width >= photo.height
        ? { resize: { width: MAX_EDGE } }
        : { resize: { height: MAX_EDGE } },
    );
  }
  const out = await ImageManipulator.manipulateAsync(photo.uri, actions, {
    compress: 0.7,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
  return { uri: out.uri, base64: out.base64 ?? null, mimeType: "image/jpeg" };
}

// ---------- Screen ----------

export default function UploadPhotosScreen() {
  const appTheme = useAppTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();

  const [recentScans, setRecentScans] = useState<Photo[]>([]);
  const [scansLoaded, setScansLoaded] = useState(false);
  const [target, setTarget] = useState<Side>("front");
  const [front, setFront] = useState<Photo | null>(null);
  const [back, setBack] = useState<Photo | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const tileSize = (width - 40 - GRID_GAP * 2) / 3;

  const goBackToCamera = useCallback(() => {
    router.replace("/scan");
  }, [router]);

  // The camera screen is replaced by this one, so hardware back returns there.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      goBackToCamera();
      return true;
    });
    return () => sub.remove();
  }, [goBackToCamera]);

  // Load recent scans, and refresh when coming back from the Recent Scans page
  // (a scan may have been deleted there).
  useFocusEffect(
    useCallback(() => {
      let active = true;
      getScanHistory().then((records) => {
        if (!active) return;
        setRecentScans(
          records
            .filter((r) => Boolean(r.imageUri))
            .map((r) => ({ id: r.id, uri: r.imageUri, width: 0, height: 0 })),
        );
        setScansLoaded(true);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  // Assign a photo to whichever slot (front/back) is currently selected.
  const assignPhoto = (photo: Photo) => {
    const other = target === "front" ? back : front;
    if (other?.id === photo.id) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
        () => {},
      );
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    if (target === "front") setFront(photo);
    else setBack(photo);
  };

  // Opens the phone's own gallery.
  const openGallery = async () => {
    if (submitting) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 1,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      assignPhoto({
        id: asset.assetId ?? asset.uri,
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
      });
    } catch {
      Alert.alert("Couldn't open gallery", "Please try again.");
    }
  };

  const onIdentify = async () => {
    if (!front || submitting) return;
    setSubmitting(true);
    try {
      const frontShot = await toShot(front);
      const backShot = back ? await toShot(back) : null;
      setPendingImage({
        uri: frontShot.uri,
        base64: frontShot.base64,
        mimeType: frontShot.mimeType,
        backUri: backShot?.uri ?? null,
        backBase64: backShot?.base64 ?? null,
        backMimeType: backShot?.mimeType ?? null,
      });
      router.replace("/scan-result");
    } catch {
      setSubmitting(false);
      Alert.alert(
        "Couldn't read the photo",
        "Please try picking the photo again.",
      );
    }
  };

  const addedCount = (front ? 1 : 0) + (back ? 1 : 0);

  // ----- Grid pieces -----

  const renderTile = ({ item }: { item: Photo }) => {
    const side: Side | null =
      front?.id === item.id ? "front" : back?.id === item.id ? "back" : null;
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => assignPhoto(item)}
        style={[
          styles.tile,
          { width: tileSize, height: tileSize },
          side && styles.tileSelected,
        ]}
      >
        <Image
          source={{ uri: item.uri }}
          style={styles.tileImage}
          resizeMode="cover"
          resizeMethod="resize"
        />
        {side && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{side === "front" ? "1" : "2"}</Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => {
    if (!scansLoaded) {
      return (
        <View style={styles.emptyBox}>
          <ActivityIndicator color={C.copper} />
        </View>
      );
    }
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyZero}>0</Text>
        <Text style={styles.emptyText}>No recent scans yet</Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StatusBar barStyle={appTheme.isDark ? "light-content" : "dark-content"} backgroundColor={appTheme.palette.background} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          activeOpacity={0.8}
          onPress={goBackToCamera}
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={22} color={C.ink} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Upload photos</Text>
        <View style={styles.headerSpacer} />
      </View>

      <Text style={styles.subtitle}>
        Add the front and back of your coin.{"\n"}The back is optional but
        improves accuracy.
      </Text>

      {/* Front / Back slots */}
      <View style={styles.slotsRow}>
        {/* Front */}
        <TouchableOpacity
          style={[
            styles.slot,
            styles.slotFilled,
            front ? null : styles.slotEmpty,
            target === "front" && styles.slotActive,
          ]}
          activeOpacity={0.9}
          onPress={() => setTarget("front")}
        >
          {front ? (
            <>
              <Image source={{ uri: front.uri }} style={styles.slotCoin} />
              <View style={styles.slotLabelRow}>
                <Text style={styles.slotLabel}>Front</Text>
                <View style={styles.slotCheck}>
                  <Ionicons name="checkmark" size={14} color={themeColor("#FFFFFF", "color")} />
                </View>
              </View>
            </>
          ) : (
            <>
              <View style={styles.plusCircle}>
                <Ionicons name="add" size={26} color={C.copper} />
              </View>
              <Text style={styles.slotLabel}>Add front</Text>
              <Text style={styles.slotHint}>required</Text>
            </>
          )}
        </TouchableOpacity>

        {/* Back */}
        <TouchableOpacity
          style={[
            styles.slot,
            back ? styles.slotFilled : styles.slotEmpty,
            target === "back" && styles.slotActive,
          ]}
          activeOpacity={0.9}
          onPress={() => setTarget("back")}
        >
          {back ? (
            <>
              <Image source={{ uri: back.uri }} style={styles.slotCoin} />
              <View style={styles.slotLabelRow}>
                <Text style={styles.slotLabel}>Back</Text>
                <View style={styles.slotCheck}>
                  <Ionicons name="checkmark" size={14} color={themeColor("#FFFFFF", "color")} />
                </View>
              </View>
              <TouchableOpacity
                style={styles.removeButton}
                activeOpacity={0.8}
                onPress={() => {
                  setBack(null);
                  setTarget("back");
                }}
                accessibilityLabel="Remove back photo"
              >
                <Ionicons name="close" size={14} color={C.ink} />
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.plusCircle}>
                <Ionicons name="add" size={26} color={C.copper} />
              </View>
              <Text style={styles.slotLabel}>Add back</Text>
              <Text style={styles.slotHint}>optional</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Section title */}
      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>Recent Scans</Text>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={openGallery}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.sectionLink}>Open gallery</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.sectionSubRow}>
        <Ionicons name="time-outline" size={13} color={C.muted} />
        <Text style={styles.sectionSub}>From your recent scans</Text>
      </View>

      {/* Recent scans grid */}
      <FlatList
        style={styles.grid}
        data={recentScans}
        keyExtractor={(item) => item.id}
        renderItem={renderTile}
        numColumns={3}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.gridContent}
        ListEmptyComponent={renderEmpty}
        showsVerticalScrollIndicator={false}
        extraData={`${front?.id}-${back?.id}`}
      />

      {/* Footer */}
      <View style={styles.footer}>
        <View style={styles.lockRow}>
          <Ionicons name="lock-closed-outline" size={14} color={C.muted} />
          <Text style={styles.lockText}>
            Only the photos you select are uploaded.
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.cta, (!front || submitting) && styles.ctaDisabled]}
          activeOpacity={0.85}
          onPress={onIdentify}
          disabled={!front || submitting}
        >
          {submitting ? (
            <ActivityIndicator color={themeColor("#FFFFFF", "color")} />
          ) : (
            <>
              <Ionicons name="sparkles" size={16} color={themeColor("#FFFFFF", "color")} />
              <Text style={styles.ctaText}>Identify coin</Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.counter}>{addedCount} of 2 photos added</Text>
      </View>
    </SafeAreaView>
  );
}

// ---------- Styles ----------

const styles = createAdaptiveStyles(StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: C.bg,
  },

  // Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.cardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: "700",
    color: C.ink,
  },
  headerSpacer: {
    width: 44,
  },
  subtitle: {
    fontFamily: SERIF,
    fontSize: 14,
    lineHeight: 21,
    color: C.muted,
    paddingHorizontal: 24,
    marginTop: 18,
    marginBottom: 16,
  },

  // Slots
  slotsRow: {
    flexDirection: "row",
    gap: 14,
    paddingHorizontal: 20,
  },
  slot: {
    flex: 1,
    height: 190,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  slotFilled: {
    backgroundColor: C.card,
    borderColor: C.cardBorder,
  },
  slotEmpty: {
    backgroundColor: C.emptyCard,
    borderColor: C.copper,
    borderStyle: "dashed",
  },
  slotActive: {
    borderColor: C.copper,
    borderStyle: "solid",
    borderWidth: 2,
  },
  slotCoin: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: "#E7E2DA",
  },
  slotLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
  },
  slotLabel: {
    fontFamily: SERIF,
    fontSize: 15,
    fontWeight: "700",
    color: C.ink,
  },
  slotHint: {
    fontFamily: SERIF,
    fontSize: 13,
    color: C.muted,
    marginTop: 3,
  },
  slotCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: C.green,
    alignItems: "center",
    justifyContent: "center",
  },
  plusCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  removeButton: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#EFE9E0",
    alignItems: "center",
    justifyContent: "center",
  },

  // Section
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    marginTop: 22,
  },
  sectionTitle: {
    fontFamily: SERIF,
    fontSize: 17,
    fontWeight: "700",
    color: C.ink,
  },
  sectionLink: {
    fontFamily: SERIF,
    fontSize: 14,
    fontWeight: "700",
    color: C.copper,
  },
  sectionSubRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 24,
    marginTop: 4,
    marginBottom: 10,
  },
  sectionSub: {
    fontFamily: SERIF,
    fontSize: 12.5,
    color: C.muted,
  },

  // Grid
  grid: {
    flex: 1,
  },
  gridContent: {
    paddingHorizontal: 20,
    paddingBottom: 8,
    flexGrow: 1,
  },
  gridRow: {
    gap: GRID_GAP,
    marginBottom: GRID_GAP,
  },
  tile: {
    borderRadius: 16,
    backgroundColor: C.tile,
    overflow: "hidden",
    borderWidth: 3,
    borderColor: "transparent",
  },
  tileSelected: {
    borderColor: C.copper,
  },
  tileImage: {
    width: "100%",
    height: "100%",
  },
  badge: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.copper,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 36,
    paddingHorizontal: 20,
  },
  emptyZero: {
    fontFamily: SERIF,
    fontSize: 44,
    fontWeight: "700",
    color: "#B7AEA2",
  },
  emptyText: {
    fontFamily: SERIF,
    fontSize: 14,
    color: C.muted,
    textAlign: "center",
    marginTop: 10,
  },
  // Footer
  footer: {
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 16,
  },
  lockRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 12,
  },
  lockText: {
    fontFamily: SERIF,
    fontSize: 12.5,
    color: C.muted,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    height: 56,
    borderRadius: 28,
    backgroundColor: C.copper,
  },
  ctaDisabled: {
    opacity: 0.5,
  },
  ctaText: {
    fontFamily: SERIF,
    fontSize: 17,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  counter: {
    fontFamily: SERIF,
    fontSize: 13,
    color: C.muted,
    textAlign: "center",
    marginTop: 12,
  },
}));
