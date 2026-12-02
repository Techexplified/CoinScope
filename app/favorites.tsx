import { useAppTheme, createAdaptiveStyles, resolveThemeColor as themeColor } from "../lib/theme";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  Dimensions,
  FlatList,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getScanHistory, ScanRecord } from "../lib/scanHistory";
import { getCollection } from "../lib/collection";
import { getFavoriteIds, toggleFavorite } from "../lib/favorites";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const GRID_PADDING = 16;
const GRID_GAP = 8;
const NUM_COLUMNS = 4;
const CARD_WIDTH =
  (SCREEN_WIDTH - GRID_PADDING * 2 - GRID_GAP * (NUM_COLUMNS - 1)) /
  NUM_COLUMNS;

function formatPriceRange(symbol: string, low: number, high: number) {
  const sym = symbol === "$" ? "$" : "₹";
  return `${sym}${Math.round(low)} - ${sym}${Math.round(high)}`;
}

export default function FavoritesScreen() {
  const appTheme = useAppTheme();
  const router = useRouter();
  const [favoriteCoins, setFavoriteCoins] = useState<ScanRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadFavorites = useCallback(async () => {
    try {
      setLoading(true);
      const [history, collection, favIds] = await Promise.all([
        getScanHistory(),
        getCollection(),
        getFavoriteIds(),
      ]);

      // Prefer the collection copy so imported/replaced coin details take
      // precedence over an older copy retained in recent scan history.
      const combined = [...collection];
      const seenIds = new Set(collection.map((record) => record.id));
      history.forEach((record) => {
        if (!seenIds.has(record.id)) combined.push(record);
      });
      const favoritedItems = combined.filter((record) =>
        favIds.includes(record.id),
      );
      setFavoriteCoins(favoritedItems);
    } catch (err) {
      console.error("Error loading favorites:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFavorites();
    }, [loadFavorites]),
  );

  const handleRemoveFavorite = async (id: string) => {
    setFavoriteCoins((prev) => prev.filter((item) => item.id !== id));
    await toggleFavorite(id);
  };

  const renderCoinItem = ({ item }: { item: ScanRecord }) => {
    return (
      <TouchableOpacity
        style={styles.coinCard}
        activeOpacity={0.8}
        onPress={() =>
          router.push({
            pathname: "/scan-result",
            params: { recordId: item.id },
          })
        }
      >
        <View style={styles.cardTopRow}>
          <TouchableOpacity
            hitSlop={8}
            onPress={() => handleRemoveFavorite(item.id)}
          >
            <Ionicons name="heart" size={13} color={themeColor("#D6455D", "color")} />
          </TouchableOpacity>
        </View>

        {item.imageUri ? (
          <Image source={{ uri: item.imageUri }} style={styles.coinImage} />
        ) : (
          <View style={[styles.coinImage, styles.coinImagePlaceholder]}>
            <Ionicons name="ellipse" size={24} color="rgba(0,0,0,0.12)" />
          </View>
        )}

        <Text style={styles.coinTitle} numberOfLines={1}>
          {item.analysis.name}
        </Text>
        <Text style={styles.coinSubtitle} numberOfLines={1}>
          {item.analysis.country} • {item.analysis.year}
        </Text>
        <Text style={styles.coinPrice} numberOfLines={1}>
          {formatPriceRange(
            item.analysis.currencySymbol,
            item.analysis.estimatedValueLow,
            item.analysis.estimatedValueHigh,
          )}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle={appTheme.isDark ? "light-content" : "dark-content"} backgroundColor={appTheme.palette.background} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity hitSlop={10} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={themeColor("#1B2A4A", "color")} />
        </TouchableOpacity>

        <View style={styles.logoWrap}>
          <Text style={styles.logoTitle}>COIN</Text>
          <Text style={styles.logoSubtitle}>SCOPE</Text>
        </View>

        <View style={{ width: 22 }} />
      </View>

      <FlatList
        data={favoriteCoins}
        keyExtractor={(item) => item.id}
        numColumns={NUM_COLUMNS}
        renderItem={renderCoinItem}
        contentContainerStyle={styles.listContent}
        columnWrapperStyle={
          favoriteCoins.length > 0 ? styles.columnWrapper : undefined
        }
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.titleSection}>
            <Text style={styles.pageTitle}>Favorites</Text>
            <Text style={styles.pageSubtitle}>
              {favoriteCoins.length}{" "}
              {favoriteCoins.length === 1 ? "coin" : "coins"} saved to your
              favorites
            </Text>
          </View>
        }
        ListEmptyComponent={
          !loading ? (
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="heart-outline" size={32} color={themeColor("#7C5CE0", "color")} />
              </View>
              <Text style={styles.emptyTitle}>No Favorites Yet</Text>
              <Text style={styles.emptySubtitle}>
                Tap the heart icon on any coin from your scan results or
                collection to save it here.
              </Text>
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const styles = createAdaptiveStyles(StyleSheet.create({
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
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
  },
  logoTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1B2A4A",
    letterSpacing: 3,
  },
  logoSubtitle: {
    fontSize: 20,
    fontWeight: "600",
    color: "#C9963B",
    letterSpacing: 1.5,
    marginTop: -2,
  },
  listContent: {
    paddingHorizontal: GRID_PADDING,
    paddingBottom: 24,
  },
  titleSection: {
    marginBottom: 16,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: "#1B2A4A",
    marginTop: 8,
  },
  pageSubtitle: {
    fontSize: 12.5,
    color: "#8A8A8A",
    marginTop: 3,
  },
  columnWrapper: {
    gap: GRID_GAP,
    marginBottom: GRID_GAP,
  },
  coinCard: {
    width: CARD_WIDTH,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 8,
    borderWidth: 1,
    borderColor: "#F0F0F0",
    shadowColor: "#000",
    shadowOpacity: 0.02,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardTopRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    marginBottom: 4,
  },
  coinImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignSelf: "center",
    marginVertical: 4,
  },
  coinImagePlaceholder: {
    backgroundColor: "#EDEDED",
    alignItems: "center",
    justifyContent: "center",
  },
  coinTitle: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#1B2A4A",
    textAlign: "center",
    marginTop: 2,
  },
  coinSubtitle: {
    fontSize: 8.5,
    color: "#8A8A8A",
    textAlign: "center",
    marginTop: 1,
  },
  coinPrice: {
    fontSize: 9.5,
    fontWeight: "700",
    color: "#1E8A4C",
    textAlign: "center",
    marginTop: 3,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#EAE3FB",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1B2A4A",
  },
  emptySubtitle: {
    fontSize: 12,
    color: "#8A8A8A",
    textAlign: "center",
    marginTop: 6,
    lineHeight: 18,
  },
}));
