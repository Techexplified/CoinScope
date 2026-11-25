import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImageManipulator from "expo-image-manipulator";
import * as MediaLibrary from "expo-media-library";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  FlatList,
  Image,
  Linking,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { setPendingImage } from "../lib/pendingImage";
import { SERIF } from "./components/OnboardingShared";

// ---------- Theme ----------

const C = {
  bg: "#F1ECE4",
  ink: "#22201C",
  muted: "#7D756B",
  copper: "#91603A",
  card: "#FAF7F2",
  cardBorder: "#E6DFD3",
  emptyCard: "#E8E2D9",
  tile: "#3A3632",
  green: "#4E8A6B",
};

const PAGE_SIZE = 30;
const GRID_GAP = 8;
const MAX_EDGE = 1024;

type Side = "front" | "back";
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
  const router = useRouter();
  const { width } = useWindowDimensions();

  const [permission, requestPermission, getPermission] =
    MediaLibrary.usePermissions({ granularPermissions: ["photo"] });

  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [target, setTarget] = useState<Side>("front");
  const [front, setFront] = useState<Photo | null>(null);
  const [back, setBack] = useState<Photo | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const cursorRef = useRef<string | undefined>(undefined);
  const hasNextRef = useRef(true);
  const loadingRef = useRef(false);
  const askedRef = useRef(false);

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

  // Ask for photo access once on open.
  useEffect(() => {
    if (!permission || permission.granted || askedRef.current) return;
    if (!permission.canAskAgain) return;
    askedRef.current = true;
    void requestPermission();
  }, [permission, requestPermission]);

  // Pick up a permission change made in system settings.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void getPermission();
    });
    return () => sub.remove();
  }, [getPermission]);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasNextRef.current) return;
    loadingRef.current = true;
    setLoadingPhotos(true);
    try {
      const page = await MediaLibrary.getAssetsAsync({
        first: PAGE_SIZE,
        after: cursorRef.current,
        mediaType: [MediaLibrary.MediaType.photo],
        sortBy: [[MediaLibrary.SortBy.creationTime, false]],
      });
      cursorRef.current = page.endCursor;
      hasNextRef.current = page.hasNextPage;
      setPhotos((prev) => [
        ...prev,
        ...page.assets.map((a) => ({
          id: a.id,
          uri: a.uri,
          width: a.width,
          height: a.height,
        })),
      ]);
    } catch {
      hasNextRef.current = false;
    } finally {
      loadingRef.current = false;
      setLoadingPhotos(false);
    }
  }, []);

  // Load (or reload) the grid whenever access becomes available.
  useEffect(() => {
    if (!permission?.granted) return;
    cursorRef.current = undefined;
    hasNextRef.current = true;
    setPhotos([]);
    void loadMore();
  }, [permission?.granted, loadMore]);

  const onSelectPhoto = (photo: Photo) => {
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

  const onAllowPhotos = async () => {
    if (permission && !permission.canAskAgain) {
      Linking.openSettings().catch(() => {});
      return;
    }
    await requestPermission();
  };

  const addedCount = (front ? 1 : 0) + (back ? 1 : 0);

  // ----- Grid pieces -----

  const renderTile = ({ item }: { item: Photo }) => {
    const side: Side | null =
      front?.id === item.id ? "front" : back?.id === item.id ? "back" : null;
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => onSelectPhoto(item)}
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
    if (permission && !permission.granted) {
      return (
        <View style={styles.emptyBox}>
          <Ionicons name="images-outline" size={34} color="#B7AEA2" />
          <Text style={styles.emptyText}>
            Allow photo access to pick your coin photos.
          </Text>
          <TouchableOpacity
            style={styles.allowButton}
            activeOpacity={0.85}
            onPress={onAllowPhotos}
          >
            <Text style={styles.allowButtonText}>
              {permission.canAskAgain ? "Allow photo access" : "Open settings"}
            </Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (loadingPhotos || !permission) {
      return (
        <View style={styles.emptyBox}>
          <ActivityIndicator color={C.copper} />
        </View>
      );
    }
    return (
      <View style={styles.emptyBox}>
        <Ionicons name="image-outline" size={34} color="#B7AEA2" />
        <Text style={styles.emptyText}>No photos found on this phone.</Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StatusBar barStyle="dark-content" backgroundColor={C.bg} />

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
                  <Ionicons name="checkmark" size={14} color="#FFFFFF" />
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
                  <Ionicons name="checkmark" size={14} color="#FFFFFF" />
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
        <Text style={styles.sectionTitle}>Open gallery</Text>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => router.push("/recent-scans")}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.sectionLink}>Recent Scans</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.sectionSubRow}>
        <Ionicons name="phone-portrait-outline" size={13} color={C.muted} />
        <Text style={styles.sectionSub}>From your phone gallery</Text>
      </View>

      {/* Phone gallery grid */}
      <FlatList
        style={styles.grid}
        data={photos}
        keyExtractor={(item) => item.id}
        renderItem={renderTile}
        numColumns={3}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.gridContent}
        ListEmptyComponent={renderEmpty}
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        showsVerticalScrollIndicator={false}
        extraData={`${front?.id}-${back?.id}`}
        ListFooterComponent={
          loadingPhotos && photos.length > 0 ? (
            <ActivityIndicator style={styles.footerSpinner} color={C.copper} />
          ) : null
        }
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
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="sparkles" size={16} color="#FFFFFF" />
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

const styles = StyleSheet.create({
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
  footerSpinner: {
    paddingVertical: 12,
  },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 36,
    paddingHorizontal: 20,
  },
  emptyText: {
    fontFamily: SERIF,
    fontSize: 14,
    color: C.muted,
    textAlign: "center",
    marginTop: 10,
  },
  allowButton: {
    backgroundColor: C.copper,
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 20,
    marginTop: 14,
  },
  allowButtonText: {
    fontFamily: SERIF,
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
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
});
