import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  Dimensions,
  FlatList,
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import BottomTabBar from "./components/BottomTabBar";
import { getCollection, removeFromCollection } from "../lib/collection";
import { ScanRecord } from "../lib/scanHistory";
import { getFavoriteIds, toggleFavorite } from "../lib/favorites";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const GRID_PADDING = 16;
const GRID_GAP = 8;
const NUM_COLUMNS = 4;
const CARD_WIDTH =
  (SCREEN_WIDTH - GRID_PADDING * 2 - GRID_GAP * (NUM_COLUMNS - 1)) /
  NUM_COLUMNS;

function formatCurrency(amount: number) {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

function formatPriceRange(symbol: string, low: number, high: number) {
  const sym = symbol === "$" ? "$" : "₹";
  return `${sym}${Math.round(low)} - ${sym}${Math.round(high)}`;
}

export default function CollectionScreen() {
  const router = useRouter();
  const [collection, setCollection] = useState<ScanRecord[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"all" | "favorites">("all");

  // Load collection + favorites whenever screen comes into focus
  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      Promise.all([getCollection(), getFavoriteIds()])
        .then(([coll, favIds]) => {
          if (isActive) {
            setCollection(coll);
            setFavoriteIds(favIds);
          }
        })
        .catch((err) => console.error("Error loading collection:", err));

      return () => {
        isActive = false;
      };
    }, []),
  );

  const handleToggleFavorite = useCallback(async (id: string) => {
    // Optimistic update so the heart responds instantly.
    setFavoriteIds((current) =>
      current.includes(id)
        ? current.filter((existing) => existing !== id)
        : [...current, id],
    );
    try {
      await toggleFavorite(id);
    } catch (err) {
      console.error("Failed to toggle favorite:", err);
      // Revert on failure.
      setFavoriteIds((current) =>
        current.includes(id)
          ? current.filter((existing) => existing !== id)
          : [...current, id],
      );
    }
  }, []);
  const handleDeleteCoin = (record: ScanRecord) => {
    Alert.alert(
      "Remove Coin",
      `Remove "${record.analysis.name}" from your collection?`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            try {
              await removeFromCollection(record.id);

              setCollection((current) =>
                current.filter((coin) => coin.id !== record.id),
              );

              setFavoriteIds((current) =>
                current.filter((id) => id !== record.id),
              );
            } catch (error) {
              Alert.alert(
                "Error",
                "Failed to remove this coin from your collection.",
              );
            }
          },
        },
      ],
    );
  };

  // Compute summary stats dynamically
  const stats = useMemo(() => {
    const totalCoins = collection.length;

    const totalEstValue = collection.reduce((sum, item) => {
      const avg =
        ((item.analysis.estimatedValueLow || 0) +
          (item.analysis.estimatedValueHigh || 0)) /
        2;
      return sum + avg;
    }, 0);

    // Count coins added in the current month
    const now = new Date();
    const thisMonthCoins = collection.filter((item) => {
      if (!item.createdAt) return false;
      const created = new Date(item.createdAt);
      return (
        created.getMonth() === now.getMonth() &&
        created.getFullYear() === now.getFullYear()
      );
    }).length;

    return {
      totalCoins,
      totalEstValue,
      favoritesCount: favoriteIds.length,
      thisMonthCoins,
    };
  }, [collection, favoriteIds]);

  // Filter list based on selected filter pill
  const filteredCollection = useMemo(() => {
    if (activeTab === "favorites") {
      return collection.filter((item) => favoriteIds.includes(item.id));
    }
    return collection;
  }, [collection, activeTab, favoriteIds]);

  const renderCoinItem = ({ item }: { item: ScanRecord }) => {
    const favorited = favoriteIds.includes(item.id);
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
            onPress={() => handleToggleFavorite(item.id)}
          >
            <Ionicons
              name={favorited ? "heart" : "heart-outline"}
              size={13}
              color={favorited ? "#D6455D" : "#B0B0B0"}
            />
          </TouchableOpacity>
          <TouchableOpacity
            hitSlop={8}
            onPress={(e) => {
              e.stopPropagation();
              handleDeleteCoin(item);
            }}
          >
            <Ionicons name="ellipsis-vertical" size={11} color="#B0B0B0" />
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
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity hitSlop={10} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color="#1B2A4A" />
        </TouchableOpacity>

        <View style={styles.logoWrap}>
          <Text style={styles.logoTitle}>COIN</Text>
          <Text style={styles.logoSubtitle}>VALUE CALCULATOR</Text>
        </View>

        <TouchableOpacity hitSlop={10}>
          <Ionicons name="search-outline" size={22} color="#1B2A4A" />
        </TouchableOpacity>
      </View>

      <FlatList
        data={filteredCollection}
        keyExtractor={(item) => item.id}
        numColumns={NUM_COLUMNS}
        renderItem={renderCoinItem}
        contentContainerStyle={styles.listContent}
        columnWrapperStyle={
          filteredCollection.length > 0 ? styles.columnWrapper : undefined
        }
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            {/* Title Section */}
            <Text style={styles.pageTitle}>My Collection</Text>
            <Text style={styles.pageSubtitle}>
              Your personal collection of discovered coins.
            </Text>

            {/* Stats Dashboard Row */}
            <View style={styles.statsCard}>
              {/* Stat 1: Total Coins */}
              <View style={styles.statItem}>
                <View
                  style={[styles.statIconWrap, { backgroundColor: "#FBEAD1" }]}
                >
                  <Ionicons name="time-outline" size={16} color="#D68A2C" />
                </View>
                <Text style={styles.statLabel}>Total Coins</Text>
                <Text style={styles.statValue}>{stats.totalCoins}</Text>
                <Text style={styles.statUnit}>coins</Text>
              </View>

              {/* Stat 2: Est. Total Value */}
              <View style={styles.statItem}>
                <View
                  style={[styles.statIconWrap, { backgroundColor: "#DCF3E4" }]}
                >
                  <Ionicons
                    name="stats-chart-outline"
                    size={16}
                    color="#1E8A4C"
                  />
                </View>
                <Text style={styles.statLabel}>Est. Total Value</Text>
                <Text style={[styles.statValue, { color: "#1E8A4C" }]}>
                  {formatCurrency(stats.totalEstValue)}
                </Text>
                <Text style={styles.statUnit}>INR</Text>
              </View>

              {/* Stat 3: Favorites */}
              <View style={styles.statItem}>
                <View
                  style={[styles.statIconWrap, { backgroundColor: "#EAE3FB" }]}
                >
                  <Ionicons name="heart-outline" size={16} color="#7C5CE0" />
                </View>
                <Text style={styles.statLabel}>Favorites</Text>
                <Text style={styles.statValue}>{stats.favoritesCount}</Text>
                <Text style={styles.statUnit}>coins</Text>
              </View>

              {/* Stat 4: This Month */}
              <View style={styles.statItem}>
                <View
                  style={[styles.statIconWrap, { backgroundColor: "#FBF0D2" }]}
                >
                  <Ionicons name="calendar-outline" size={16} color="#B8860B" />
                </View>
                <Text style={styles.statLabel}>This Month</Text>
                <Text style={styles.statValue}>{stats.thisMonthCoins}</Text>
                <Text style={styles.statUnit}>added</Text>
              </View>
            </View>

            {/* Filter Pills */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              <TouchableOpacity
                style={[
                  styles.filterPill,
                  activeTab === "all" && styles.filterPillActive,
                ]}
                onPress={() => setActiveTab("all")}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    activeTab === "all" && styles.filterPillTextActive,
                  ]}
                >
                  All Coins ({collection.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.filterPill,
                  activeTab === "favorites" && styles.filterPillActive,
                ]}
                onPress={() => setActiveTab("favorites")}
              >
                <Ionicons
                  name="star-outline"
                  size={12}
                  color={activeTab === "favorites" ? "#FFFFFF" : "#4A4A4A"}
                  style={{ marginRight: 4 }}
                />
                <Text
                  style={[
                    styles.filterPillText,
                    activeTab === "favorites" && styles.filterPillTextActive,
                  ]}
                >
                  Favorites ({stats.favoritesCount})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.filterPill}>
                <Text style={styles.filterPillText}>By Country</Text>
                <Ionicons
                  name="chevron-down"
                  size={12}
                  color="#4A4A4A"
                  style={{ marginLeft: 4 }}
                />
              </TouchableOpacity>

              <TouchableOpacity style={styles.filterPill}>
                <Ionicons
                  name="filter-outline"
                  size={12}
                  color="#4A4A4A"
                  style={{ marginRight: 4 }}
                />
                <Text style={styles.filterPillText}>Sort</Text>
                <Ionicons
                  name="chevron-down"
                  size={12}
                  color="#4A4A4A"
                  style={{ marginLeft: 4 }}
                />
              </TouchableOpacity>
            </ScrollView>
          </View>
        }
        ListFooterComponent={<View style={{ height: 24 }} />}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons
              name={
                activeTab === "favorites"
                  ? "heart-outline"
                  : "folder-open-outline"
              }
              size={42}
              color="#B0B0B0"
            />
            <Text style={styles.emptyTitle}>
              {activeTab === "favorites"
                ? "No favorites yet"
                : "No coins found"}
            </Text>
            <Text style={styles.emptySubtitle}>
              {activeTab === "favorites"
                ? "Tap the heart on any coin to add it to your favorites."
                : "Scan and save coins to see them in your personal collection."}
            </Text>
          </View>
        }
      />

      {/* Bottom Navigation Tab Bar */}
      <BottomTabBar active="collection" />
    </SafeAreaView>
  );
}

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
  bellButton: {
    position: "relative",
  },
  bellBadge: {
    position: "absolute",
    top: 1,
    right: 1,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#C9963B",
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
    fontSize: 8.5,
    fontWeight: "600",
    color: "#C9963B",
    letterSpacing: 1.5,
    marginTop: -2,
  },
  listContent: {
    paddingHorizontal: GRID_PADDING,
    paddingBottom: 8,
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
    marginBottom: 16,
  },

  // Stats Card
  statsCard: {
    flexDirection: "row",
    backgroundColor: "#FAF7F2",
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 8,
    marginBottom: 16,
  },
  statItem: {
    flex: 1,
    alignItems: "center",
  },
  statIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  statLabel: {
    fontSize: 9.5,
    color: "#7A7A7A",
    fontWeight: "500",
    textAlign: "center",
    marginBottom: 2,
  },
  statValue: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1B2A4A",
  },
  statUnit: {
    fontSize: 9,
    color: "#9A9A9A",
  },

  // Filter Pills
  filterRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 16,
  },
  filterPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#EBEBEB",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  filterPillActive: {
    backgroundColor: "#1B2A4A",
    borderColor: "#1B2A4A",
  },
  filterPillText: {
    fontSize: 11.5,
    color: "#4A4A4A",
    fontWeight: "500",
  },
  filterPillTextActive: {
    color: "#FFFFFF",
    fontWeight: "600",
  },

  // Grid items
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
    justifyContent: "space-between",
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

  // Empty state
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1B2A4A",
    marginTop: 10,
  },
  emptySubtitle: {
    fontSize: 12,
    color: "#8A8A8A",
    textAlign: "center",
    marginTop: 4,
    lineHeight: 18,
  },
});
