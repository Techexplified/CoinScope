import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Dimensions,
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import BottomTabBar from "./components/BottomTabBar";
import { setPendingImage } from "../lib/pendingImage";
import {
  getScanHistory,
  ScanRecord,
  deleteScanRecord,
} from "../lib/scanHistory";
import { getCollection } from "../lib/collection";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

// ---------- Derived data helpers ----------

// Trending Valuable Coins isn't backed by a live market-data API — it's
// computed from the coins this user has actually scanned, ranked by
// estimated value. Swap this out if/when a real trending-coins feed exists.
const RARITY_BADGE_STYLES: Record<
  string,
  { label: string; bg: string; color: string }
> = {
  Common: { label: "Common", bg: "#DCF3E4", color: "#1E8A4C" },
  Uncommon: { label: "Uncommon", bg: "#FBF0D2", color: "#B8860B" },
  Rare: { label: "Rare", bg: "#E9E1FB", color: "#6C4FCC" },
  "Very Rare": { label: "High Value", bg: "#FBE4D5", color: "#C2662A" },
};
const DEFAULT_BADGE_STYLE = {
  label: "Notable",
  bg: "#EFEFEF",
  color: "#6B6B6B",
};

function averageValue(record: ScanRecord) {
  const low = record.analysis.estimatedValueLow || 0;
  const high = record.analysis.estimatedValueHigh || 0;
  return (low + high) / 2;
}

const QUICK_ACTIONS = [
  {
    id: "recent",
    label: "Recent Scans",
    icon: "time-outline",
    bg: "#FBEAD1",
    color: "#D68A2C",
  },
  {
    id: "collection",
    label: "My Collection",
    icon: "folder-outline",
    bg: "#DCEFE1",
    color: "#2E9C57",
  },
  {
    id: "favorites",
    label: "Favorites",
    icon: "star-outline",
    bg: "#EAE3FB",
    color: "#7C5CE0",
  },
  // {
  //   id: "alerts",
  //   label: "Price Alerts",
  //   icon: "stats-chart-outline",
  //   bg: "#DCEBFB",
  //   color: "#2C7FD6",
  // },
] as const;

function formatPriceRange(symbol: string, low: number, high: number) {
  const fmt = (n: number) =>
    `${symbol}${Math.round(n).toLocaleString("en-IN")}`;
  return `${fmt(low)} – ${fmt(high)}`;
}

// ---------- Small building blocks ----------

function CoinPlaceholder({
  size = 64,
  bg = "#DDD",
}: {
  size?: number;
  bg?: string;
}) {
  return (
    <View
      style={[
        styles.coinPlaceholder,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
        },
      ]}
    >
      <Ionicons name="ellipse" size={size * 0.55} color="rgba(0,0,0,0.12)" />
    </View>
  );
}

function Badge({
  label,
  bg,
  color,
}: {
  label: string;
  bg: string;
  color: string;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

function SectionHeader({
  title,
  onViewAll,
}: {
  title: string;
  onViewAll?: () => void;
}) {
  return (
    <View style={styles.sectionHeaderRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <TouchableOpacity style={styles.viewAllRow} onPress={onViewAll}>
        <Text style={styles.viewAllText}>View All</Text>
        <Ionicons name="chevron-forward" size={14} color="#8A8A8A" />
      </TouchableOpacity>
    </View>
  );
}

// ---------- Main screen ----------

export default function Index() {
  const router = useRouter();
  const [fullHistory, setFullHistory] = useState<ScanRecord[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const recentScans = fullHistory.slice(0, 6);
  const [collection, setCollection] = useState<ScanRecord[]>([]);

  // Refresh Recent Scans every time Home comes back into focus (e.g. after
  // returning from a scan) rather than only once on mount.
  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      Promise.all([getScanHistory(), getCollection()])
        .then(([history, coll]) => {
          if (isActive) {
            setFullHistory(history);
            setCollection(coll);
            setHistoryLoaded(true);
          }
        })
        .catch(() => {
          if (isActive) setHistoryLoaded(true);
        });
      return () => {
        isActive = false;
      };
    }, []),
  );

  const trendingCoins = useMemo(() => {
    return [...fullHistory]
      .sort((a, b) => averageValue(b) - averageValue(a))
      .slice(0, 6);
  }, [fullHistory]);

  const handleScanPress = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Camera permission needed",
        "Please enable camera access in your device settings to scan a coin.",
      );
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    });

    if (!result.canceled && result.assets?.length) {
      const asset = result.assets[0];
      setPendingImage({
        uri: asset.uri,
        base64: asset.base64 ?? null,
        mimeType: asset.mimeType ?? "image/jpeg",
      });
      router.push("/scan-result");
    }
  };

  const handleUploadPress = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Photo library permission needed",
        "Please enable photo library access in your device settings to upload a coin image.",
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    });

    if (!result.canceled && result.assets?.length) {
      const asset = result.assets[0];
      setPendingImage({
        uri: asset.uri,
        base64: asset.base64 ?? null,
        mimeType: asset.mimeType ?? "image/jpeg",
      });
      router.push("/scan-result");
    }
  };
  const handleDeleteScan = (record: ScanRecord) => {
    Alert.alert(
      "Delete Scan",
      `Delete "${record.analysis.name}" from your recent scans?`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteScanRecord(record.id);

              setFullHistory((current) =>
                current.filter((item) => item.id !== record.id),
              );
            } catch (err) {
              Alert.alert(
                "Error",
                "Failed to delete this scan. Please try again.",
              );
            }
          },
        },
      ],
    );
  };

  const collectionTotalLow = collection.reduce(
    (sum, coin) => sum + (coin.analysis.estimatedValueLow || 0),
    0,
  );
  const collectionTotalHigh = collection.reduce(
    (sum, coin) => sum + (coin.analysis.estimatedValueHigh || 0),
    0,
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity hitSlop={10}>
          <Ionicons name="menu" size={26} color="#1B2A4A" />
        </TouchableOpacity>

        <View style={styles.logoWrap}>
          <Text style={styles.logoTitle}>COIN</Text>
          <Text style={styles.logoSubtitle}>VALUE CALCULATOR</Text>
        </View>

        <TouchableOpacity hitSlop={10} style={styles.bellButton}>
          <Ionicons name="notifications-outline" size={24} color="#1B2A4A" />
          <View style={styles.bellBadge}>
            <Text style={styles.bellBadgeText}>2</Text>
          </View>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Welcome */}
        <Text style={styles.welcomeTitle}>Welcome back, Collector! 👋</Text>
        <Text style={styles.welcomeSubtitle}>
          Scan a coin to discover its story and value.
        </Text>

        {/* Primary actions */}
        <View style={styles.primaryActionsRow}>
          <TouchableOpacity
            style={[styles.actionCard, styles.scanCard]}
            activeOpacity={0.85}
            onPress={handleScanPress}
          >
            <Text style={styles.scanCardTitle}>Scan Coin</Text>
            <Text style={styles.scanCardSubtitle}>
              Use camera to scan any coin instantly
            </Text>

            <View style={styles.scanCoinPreview}>
              <View style={styles.scanCoinCircleOuter}>
                <View style={styles.scanCoinCircle}>
                  <Ionicons
                    name="person-circle-outline"
                    size={48}
                    color="#B08B3E"
                  />
                </View>
              </View>
              {/* corner brackets */}
              <View style={[styles.cornerBracket, styles.cornerTL]} />
              <View style={[styles.cornerBracket, styles.cornerTR]} />
              <View style={[styles.cornerBracket, styles.cornerBL]} />
              <View style={[styles.cornerBracket, styles.cornerBR]} />
            </View>

            <View style={styles.scanFabWrap}>
              <View style={styles.scanFab}>
                <Ionicons name="camera" size={22} color="#1B2A4A" />
              </View>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionCard, styles.galleryCard]}
            activeOpacity={0.85}
            onPress={handleUploadPress}
          >
            <Text style={styles.galleryCardTitle}>Upload from Gallery</Text>
            <Text style={styles.galleryCardSubtitle}>
              Choose an image from your gallery
            </Text>

            <View style={styles.galleryIconCircle}>
              <Ionicons name="image-outline" size={28} color="#C9963B" />
            </View>

            <View style={styles.galleryStackWrap}>
              <View
                style={[styles.galleryPolaroid, styles.galleryPolaroidBack]}
              />
              <View
                style={[styles.galleryPolaroid, styles.galleryPolaroidFront]}
              >
                <CoinPlaceholder size={44} bg="#C9C9C9" />
              </View>
            </View>
          </TouchableOpacity>
        </View>

        {/* Quick actions */}
        <View style={styles.quickActionsRow}>
          {QUICK_ACTIONS.map((action) => (
            <TouchableOpacity
              key={action.id}
              style={styles.quickActionItem}
              activeOpacity={0.7}
              onPress={() => {
                if (action.id === "collection") router.push("/collection");
                // optionally handle others like recent, favorites, alerts here later
              }}
            >
              <View
                style={[styles.quickActionIcon, { backgroundColor: action.bg }]}
              >
                <Ionicons
                  name={action.icon as any}
                  size={20}
                  color={action.color}
                />
              </View>
              <Text style={styles.quickActionLabel}>{action.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Recent Scans */}
        <SectionHeader
          title="Recent Scans"
          onViewAll={() => router.push("/recent-scans")}
        />
        {recentScans.length === 0 ? (
          <View style={styles.emptyRecentCard}>
            <Ionicons name="scan-outline" size={22} color="#C9963B" />
            <Text style={styles.emptyRecentText}>
              {historyLoaded
                ? "No scans yet. Scan or upload a coin to get started."
                : "Loading your scans…"}
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalListContent}
          >
            {recentScans.map((record) => (
              <TouchableOpacity
                key={record.id}
                style={styles.recentCard}
                activeOpacity={0.8}
                onPress={() =>
                  router.push({
                    pathname: "/scan-result",
                    params: { recordId: record.id },
                  })
                }
              >
                <TouchableOpacity
                  style={styles.recentCardMenu}
                  hitSlop={8}
                  onPress={(e) => {
                    e.stopPropagation();
                    handleDeleteScan(record);
                  }}
                >
                  <Ionicons
                    name="ellipsis-vertical"
                    size={14}
                    color="#B0B0B0"
                  />
                </TouchableOpacity>
                {record.imageUri ? (
                  <Image
                    source={{ uri: record.imageUri }}
                    style={styles.recentCardImage}
                  />
                ) : (
                  <CoinPlaceholder size={64} bg="#EDEDED" />
                )}
                <Text style={styles.recentCardTitle} numberOfLines={1}>
                  {record.analysis.name}
                </Text>
                <Text style={styles.recentCardSubtitle} numberOfLines={1}>
                  {record.analysis.country} • {record.analysis.year}
                </Text>
                <Text style={styles.recentCardPrice} numberOfLines={1}>
                  {formatPriceRange(
                    record.analysis.currencySymbol,
                    record.analysis.estimatedValueLow,
                    record.analysis.estimatedValueHigh,
                  )}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {/* My Collection banner */}
        <TouchableOpacity
          style={styles.collectionBanner}
          activeOpacity={0.85}
          onPress={() => router.push("/collection")}
        >
          <View style={styles.collectionIconCircle}>
            <Ionicons name="gift-outline" size={22} color="#FFFFFF" />
          </View>
          <View style={styles.collectionTextWrap}>
            <Text style={styles.collectionTitle}>My Collection</Text>
            <Text style={styles.collectionSubtitle}>
              {collection.length} Coins
            </Text>
            <Text style={styles.collectionValue}>
              Total Est. Value{"  "}
              <Text style={styles.collectionValueAmount}>
                {formatPriceRange("₹", collectionTotalLow, collectionTotalHigh)}
              </Text>
            </Text>
          </View>
          <View style={styles.collectionStack}>
            <View
              style={[
                styles.stackCoin,
                { bottom: 0, backgroundColor: "#D9B15C" },
              ]}
            />
            <View
              style={[
                styles.stackCoin,
                { bottom: 8, left: 10, backgroundColor: "#C9963B" },
              ]}
            />
            <View
              style={[
                styles.stackCoin,
                { bottom: 16, left: 20, backgroundColor: "#B7C0C7" },
              ]}
            />
          </View>
          <Ionicons
            name="chevron-forward"
            size={18}
            color="#2E9C57"
            style={styles.collectionChevron}
          />
        </TouchableOpacity>

        {/* Trending Valuable Coins */}
        <SectionHeader title="Trending Valuable Coins" />
        {trendingCoins.length === 0 ? (
          <View style={styles.emptyRecentCard}>
            <Ionicons name="trending-up-outline" size={22} color="#C9963B" />
            <Text style={styles.emptyRecentText}>
              {historyLoaded
                ? "Scan more coins to see your top finds here."
                : "Loading your scans…"}
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalListContent}
          >
            {trendingCoins.map((record) => {
              const badge =
                RARITY_BADGE_STYLES[record.analysis.rarity] ??
                DEFAULT_BADGE_STYLE;
              return (
                <TouchableOpacity
                  key={record.id}
                  style={styles.trendingCard}
                  activeOpacity={0.8}
                  onPress={() =>
                    router.push({
                      pathname: "/scan-result",
                      params: { recordId: record.id },
                    })
                  }
                >
                  <Badge
                    label={badge.label}
                    bg={badge.bg}
                    color={badge.color}
                  />
                  {record.imageUri ? (
                    <Image
                      source={{ uri: record.imageUri }}
                      style={styles.trendingCardImage}
                    />
                  ) : (
                    <CoinPlaceholder size={56} bg="#EDEDED" />
                  )}
                  <Text style={styles.trendingCardTitle} numberOfLines={1}>
                    {record.analysis.name}
                  </Text>
                  <Text style={styles.trendingCardSubtitle} numberOfLines={1}>
                    {record.analysis.country}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        <View style={{ height: 24 }} />
      </ScrollView>

      {/* Bottom tab bar */}
      <BottomTabBar active="home" />
    </SafeAreaView>
  );
}

// ---------- Styles ----------

const CARD_GAP = 12;
const CARD_WIDTH = (SCREEN_WIDTH - 20 * 2 - CARD_GAP) / 2;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  logoWrap: {
    alignItems: "center",
  },
  logoTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1B2A4A",
    letterSpacing: 3,
  },
  logoSubtitle: {
    fontSize: 9,
    fontWeight: "600",
    color: "#C9963B",
    letterSpacing: 1.5,
    marginTop: -2,
  },
  bellButton: {
    position: "relative",
  },
  bellBadge: {
    position: "absolute",
    top: -4,
    right: -6,
    backgroundColor: "#E8A23A",
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  bellBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  welcomeTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1B2A4A",
    marginTop: 8,
  },
  welcomeSubtitle: {
    fontSize: 13,
    color: "#8A8A8A",
    marginTop: 4,
    marginBottom: 16,
  },

  // Primary action cards
  primaryActionsRow: {
    flexDirection: "row",
    gap: CARD_GAP,
  },
  actionCard: {
    width: CARD_WIDTH,
    borderRadius: 20,
    padding: 16,
    overflow: "hidden",
  },
  scanCard: {
    backgroundColor: "#1B2A4A",
    height: 220,
  },
  scanCardTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  scanCardSubtitle: {
    color: "#AEB8CC",
    fontSize: 11,
    marginTop: 4,
    lineHeight: 15,
  },
  scanCoinPreview: {
    marginTop: 12,
    alignSelf: "center",
    width: 96,
    height: 96,
    alignItems: "center",
    justifyContent: "center",
  },
  scanCoinCircleOuter: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "#E9C77B",
    alignItems: "center",
    justifyContent: "center",
  },
  scanCoinCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: "#D9B15C",
    alignItems: "center",
    justifyContent: "center",
  },
  cornerBracket: {
    position: "absolute",
    width: 14,
    height: 14,
    borderColor: "#FFFFFF",
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderTopLeftRadius: 6,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderTopRightRadius: 6,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderBottomLeftRadius: 6,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 6,
  },
  scanFabWrap: {
    position: "absolute",
    bottom: 14,
    alignSelf: "center",
  },
  scanFab: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },

  galleryCard: {
    backgroundColor: "#FBF1DE",
    height: 220,
  },
  galleryCardTitle: {
    color: "#3A2E1E",
    fontSize: 15,
    fontWeight: "700",
  },
  galleryCardSubtitle: {
    color: "#9C8B6E",
    fontSize: 11,
    marginTop: 4,
    lineHeight: 15,
  },
  galleryIconCircle: {
    marginTop: 14,
    alignSelf: "center",
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#F3E3C0",
    alignItems: "center",
    justifyContent: "center",
  },
  galleryStackWrap: {
    position: "absolute",
    bottom: 14,
    right: 14,
    width: 70,
    height: 60,
  },
  galleryPolaroid: {
    position: "absolute",
    width: 56,
    height: 56,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    alignItems: "center",
    justifyContent: "center",
  },
  galleryPolaroidBack: {
    right: 0,
    bottom: 0,
    transform: [{ rotate: "8deg" }],
  },
  galleryPolaroidFront: {
    right: 10,
    bottom: 4,
    transform: [{ rotate: "-6deg" }],
  },

  // Quick actions
  quickActionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#FAFAFA",
    borderRadius: 18,
    paddingVertical: 16,
    paddingHorizontal: 8,
    marginTop: 16,
  },
  quickActionItem: {
    alignItems: "center",
    flex: 1,
  },
  quickActionIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  quickActionLabel: {
    fontSize: 10.5,
    color: "#4A4A4A",
    fontWeight: "500",
    textAlign: "center",
  },

  // Section header
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 22,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1B2A4A",
  },
  viewAllRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  viewAllText: {
    fontSize: 12,
    color: "#8A8A8A",
    fontWeight: "500",
  },

  horizontalListContent: {
    gap: 12,
    paddingRight: 8,
  },

  // Recent scans cards
  recentCard: {
    width: 110,
    backgroundColor: "#FAFAFA",
    borderRadius: 16,
    padding: 12,
    alignItems: "flex-start",
  },
  recentCardMenu: {
    position: "absolute",
    top: 8,
    right: 8,
  },
  recentCardImage: {
    width: 64,
    height: 64,
    borderRadius: 32,
    marginBottom: 8,
    alignSelf: "center",
    backgroundColor: "#EDEDED",
  },
  emptyRecentCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FAFAFA",
    borderRadius: 16,
    paddingVertical: 20,
    paddingHorizontal: 16,
  },
  emptyRecentText: {
    flex: 1,
    fontSize: 12.5,
    color: "#8A8A8A",
    lineHeight: 18,
  },
  coinPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
    alignSelf: "center",
  },
  recentCardTitle: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#1B2A4A",
    marginTop: 4,
  },
  recentCardSubtitle: {
    fontSize: 10.5,
    color: "#9A9A9A",
    marginTop: 2,
  },
  recentCardPrice: {
    fontSize: 11,
    color: "#2E9C57",
    fontWeight: "600",
    marginTop: 4,
  },

  // Collection banner
  collectionBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E4F5E8",
    borderRadius: 18,
    padding: 16,
    marginTop: 20,
    overflow: "hidden",
  },
  collectionIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#2E9C57",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  collectionTextWrap: {
    flex: 1,
  },
  collectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1B2A4A",
  },
  collectionSubtitle: {
    fontSize: 12,
    color: "#6B8F76",
    marginTop: 2,
  },
  collectionValue: {
    fontSize: 11,
    color: "#6B8F76",
    marginTop: 4,
  },
  collectionValueAmount: {
    color: "#1E8A4C",
    fontWeight: "700",
  },
  collectionStack: {
    width: 50,
    height: 40,
    marginRight: 6,
  },
  stackCoin: {
    position: "absolute",
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#E4F5E8",
  },
  collectionChevron: {
    marginLeft: 4,
  },

  // Trending coins
  trendingCard: {
    width: 96,
    backgroundColor: "#FAFAFA",
    borderRadius: 16,
    padding: 10,
    alignItems: "center",
  },
  trendingCardImage: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#EDEDED",
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 8,
  },
  badgeText: {
    fontSize: 8.5,
    fontWeight: "700",
  },
  trendingCardTitle: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#1B2A4A",
    marginTop: 6,
    textAlign: "center",
  },
  trendingCardSubtitle: {
    fontSize: 10,
    color: "#9A9A9A",
    marginTop: 2,
  },
});
