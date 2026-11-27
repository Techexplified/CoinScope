import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getCollection, removeFromCollection } from "../lib/collection";
import { ScanRecord } from "../lib/scanHistory";
import { getFavoriteIds, toggleFavorite } from "../lib/favorites";
import { setPendingCoinReport } from "../lib/pendingCoinReport";
import BottomTabBar from "./components/BottomTabBar";

const C = {
  background: "#F2EDE5",
  surface: "#FBF9F5",
  surfaceMuted: "#E9E4DA",
  border: "#DDD4C7",
  borderSoft: "#E8E1D7",
  text: "#29251F",
  secondary: "#776F65",
  muted: "#A39B90",
  copper: "#986138",
  copperLight: "#F1E4D5",
  white: "#FFFFFF",
  overlay: "rgba(23, 20, 17, 0.42)",
  danger: "#BE4E3A",
};

type SortMode = "newest" | "value-high" | "name" | "oldest-year";

const SORT_OPTIONS: { id: SortMode; label: string }[] = [
  { id: "newest", label: "Newest first" },
  { id: "value-high", label: "Highest value" },
  { id: "name", label: "Name A–Z" },
  { id: "oldest-year", label: "Oldest year" },
];

function compactAmount(amount?: number) {
  const value = Number(amount || 0);
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1)}K`;
  }
  return Math.round(value).toLocaleString("en-IN");
}

function formatPriceRange(
  symbol: string | undefined,
  low?: number,
  high?: number,
) {
  const currency = symbol || "₹";
  return `${currency}${compactAmount(low)} – ${compactAmount(high)}`;
}

function getRecordTimestamp(record: ScanRecord) {
  const createdAt = (record as ScanRecord & { createdAt?: number | string })
    .createdAt;
  if (typeof createdAt === "number") return createdAt;
  if (typeof createdAt === "string") {
    const parsed = new Date(createdAt).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }
  return record.scannedAt || 0;
}

function getAverageValue(record: ScanRecord) {
  const low = Number(record.analysis?.estimatedValueLow || 0);
  const high = Number(record.analysis?.estimatedValueHigh || 0);
  return (low + high) / 2;
}

function normalize(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLocaleLowerCase();
}

export default function CollectionScreen() {
  const router = useRouter();
  const [collection, setCollection] = useState<ScanRecord[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"all" | "favorites">("all");
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [countryModalVisible, setCountryModalVisible] = useState(false);
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [selectedCoin, setSelectedCoin] = useState<ScanRecord | null>(null);
  const [showRemoveConfirmation, setShowRemoveConfirmation] = useState(false);
  const [isRemovingCoin, setIsRemovingCoin] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      Promise.all([getCollection(), getFavoriteIds()])
        .then(([coins, favorites]) => {
          if (isActive) {
            setCollection(coins);
            setFavoriteIds(favorites);
          }
        })
        .catch((error) => console.error("Error loading collection:", error));

      return () => {
        isActive = false;
      };
    }, []),
  );

  const handleToggleFavorite = useCallback(async (id: string) => {
    setFavoriteIds((current) =>
      current.includes(id)
        ? current.filter((existing) => existing !== id)
        : [...current, id],
    );
    try {
      await toggleFavorite(id);
    } catch (error) {
      console.error("Failed to toggle favorite:", error);
      setFavoriteIds((current) =>
        current.includes(id)
          ? current.filter((existing) => existing !== id)
          : [...current, id],
      );
      Alert.alert("Couldn't update favorite", "Please try again.");
    }
  }, []);

  const closeCoinActionSheet = useCallback(() => {
    if (isRemovingCoin) return;
    setSelectedCoin(null);
    setShowRemoveConfirmation(false);
  }, [isRemovingCoin]);

  const openCoinDetails = useCallback(
    (record: ScanRecord) => {
      setSelectedCoin(null);
      setShowRemoveConfirmation(false);
      router.push({
        pathname: "/scan-result",
        params: { recordId: record.id },
      });
    },
    [router],
  );

  const openCoinPdfReport = useCallback(
    (record: ScanRecord) => {
      // ScanRecord stores the front image as imageUri. The optional back-image
      // properties are included for records created by versions that store both sides.
      const reportImages = record as ScanRecord & {
        backImageUri?: string | null;
        frontBase64?: string | null;
        backBase64?: string | null;
        frontMimeType?: string | null;
        backMimeType?: string | null;
      };

      setPendingCoinReport({
        analysis: record.analysis,
        frontImageUri: record.imageUri,
        backImageUri: reportImages.backImageUri ?? null,
        frontBase64: reportImages.frontBase64 ?? null,
        backBase64: reportImages.backBase64 ?? null,
        frontMimeType: reportImages.frontMimeType ?? null,
        backMimeType: reportImages.backMimeType ?? null,
      });
      setSelectedCoin(null);
      setShowRemoveConfirmation(false);
      router.push("/coin-report");
    },
    [router],
  );

  const shareCoin = useCallback(async (record: ScanRecord) => {
    const analysis = record.analysis;
    const valueRange = formatPriceRange(
      analysis.currencySymbol,
      analysis.estimatedValueLow,
      analysis.estimatedValueHigh,
    );
    const message = [
      `${analysis.name} · ${analysis.country} · ${analysis.year}`,
      `Denomination: ${analysis.denomination}`,
      `Material: ${analysis.material}`,
      `Estimated value: ${valueRange}`,
      `Condition: ${analysis.condition}`,
      `Rarity: ${analysis.rarity}`,
    ].join("\n");

    setSelectedCoin(null);
    setShowRemoveConfirmation(false);
    try {
      await Share.share({ message, title: `Share ${analysis.name}` });
    } catch (error) {
      console.error("Unable to share coin:", error);
      Alert.alert("Unable to share", "Please try again.");
    }
  }, []);

  const confirmRemoveCoin = useCallback(async () => {
    if (!selectedCoin || isRemovingCoin) return;
    const recordToRemove = selectedCoin;
    setIsRemovingCoin(true);
    try {
      await removeFromCollection(recordToRemove.id);
      setCollection((current) =>
        current.filter((coin) => coin.id !== recordToRemove.id),
      );
      setFavoriteIds((current) =>
        current.filter((id) => id !== recordToRemove.id),
      );
      setSelectedCoin(null);
      setShowRemoveConfirmation(false);
    } catch (error) {
      console.error("Failed to remove coin from collection:", error);
      Alert.alert("Couldn't remove coin", "Please try again.");
    } finally {
      setIsRemovingCoin(false);
    }
  }, [selectedCoin, isRemovingCoin]);

  const countries = useMemo(() => {
    return Array.from(
      new Set(
        collection
          .map((record) => record.analysis?.country?.trim())
          .filter((country): country is string => Boolean(country)),
      ),
    ).sort((a, b) => a.localeCompare(b));
  }, [collection]);

  const stats = useMemo(() => {
    const totalValue = collection.reduce(
      (sum, record) => sum + getAverageValue(record),
      0,
    );
    const favoritesCount = collection.filter((record) =>
      favoriteIds.includes(record.id),
    ).length;
    return {
      totalCoins: collection.length,
      totalValue,
      favoritesCount,
      currencySymbol: collection[0]?.analysis?.currencySymbol || "₹",
    };
  }, [collection, favoriteIds]);

  const duplicateCounts = useMemo(() => {
    const counts = new Map<string, number>();
    collection.forEach((record) => {
      const key = [
        record.analysis?.name,
        record.analysis?.country,
        record.analysis?.year,
      ]
        .map(normalize)
        .join("|");
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
  }, [collection]);

  const filteredCollection = useMemo(() => {
    const query = normalize(searchText);
    let records = collection.filter((record) => {
      if (activeTab === "favorites" && !favoriteIds.includes(record.id))
        return false;
      if (selectedCountry && record.analysis?.country !== selectedCountry)
        return false;
      if (!query) return true;

      const analysis = record.analysis;
      const searchable = [
        analysis?.name,
        analysis?.country,
        analysis?.year,
        analysis?.denomination,
        analysis?.material,
        analysis?.mint,
        analysis?.condition,
        analysis?.rarity,
      ]
        .map(normalize)
        .join(" ");
      return searchable.includes(query);
    });

    records = [...records];
    switch (sortMode) {
      case "oldest-year": {
        const getYear = (record: ScanRecord) => {
          const parsed = Number.parseInt(
            String(record.analysis?.year ?? ""),
            10,
          );
          return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
        };
        records.sort((a, b) => getYear(a) - getYear(b));
        break;
      }
      case "name":
        records.sort((a, b) =>
          (a.analysis?.name || "").localeCompare(b.analysis?.name || ""),
        );
        break;
      case "value-high":
        records.sort((a, b) => getAverageValue(b) - getAverageValue(a));
        break;
      case "newest":
      default:
        records.sort((a, b) => getRecordTimestamp(b) - getRecordTimestamp(a));
        break;
    }
    return records;
  }, [
    collection,
    activeTab,
    favoriteIds,
    selectedCountry,
    searchText,
    sortMode,
  ]);

  const renderCoinItem = ({ item }: { item: ScanRecord }) => {
    const favorited = favoriteIds.includes(item.id);
    const duplicateKey = [
      item.analysis?.name,
      item.analysis?.country,
      item.analysis?.year,
    ]
      .map(normalize)
      .join("|");
    const duplicateCount = duplicateCounts.get(duplicateKey) || 1;

    return (
      <TouchableOpacity
        style={styles.coinCard}
        activeOpacity={0.88}
        onPress={() =>
          router.push({
            pathname: "/scan-result",
            params: { recordId: item.id },
          })
        }
      >
        <View style={styles.coinImageFrame}>
          {item.imageUri ? (
            <Image
              source={{ uri: item.imageUri }}
              style={styles.coinImage}
              resizeMode="contain"
            />
          ) : (
            <View style={styles.coinImagePlaceholder}>
              <Ionicons name="disc-outline" size={46} color="#B6ADA0" />
            </View>
          )}

          <TouchableOpacity
            style={styles.imageHeartButton}
            activeOpacity={0.75}
            hitSlop={8}
            onPress={(event) => {
              event.stopPropagation();
              void handleToggleFavorite(item.id);
            }}
          >
            <Ionicons
              name={favorited ? "heart" : "heart-outline"}
              size={17}
              color={favorited ? C.copper : "#766E63"}
            />
          </TouchableOpacity>

          {duplicateCount > 1 ? (
            <View style={styles.duplicateBadge}>
              <Ionicons name="sync" size={12} color={C.copper} />
              <Text style={styles.duplicateText}>{duplicateCount}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.cardInfo}>
          <Text style={styles.coinTitle} numberOfLines={1}>
            {item.analysis?.name || "Unknown coin"}
          </Text>
          <Text style={styles.coinSubtitle} numberOfLines={1}>
            {item.analysis?.country || "Unknown country"}
            {item.analysis?.year ? ` · ${item.analysis.year}` : ""}
          </Text>
          <View style={styles.priceRow}>
            <Text style={styles.coinPrice} numberOfLines={1}>
              {formatPriceRange(
                item.analysis?.currencySymbol,
                item.analysis?.estimatedValueLow,
                item.analysis?.estimatedValueHigh,
              )}
            </Text>
            <TouchableOpacity
              style={styles.moreButton}
              hitSlop={8}
              onPress={(event) => {
                event.stopPropagation();
                setShowRemoveConfirmation(false);
                setSelectedCoin(item);
              }}
              accessibilityRole="button"
              accessibilityLabel={`More actions for ${item.analysis?.name || "coin"}`}
            >
              <Ionicons
                name="ellipsis-vertical"
                size={17}
                color={C.secondary}
              />
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />

      <View style={styles.screen}>
        <FlatList
          data={filteredCollection}
          keyExtractor={(item) => item.id}
          numColumns={2}
          renderItem={renderCoinItem}
          contentContainerStyle={styles.listContent}
          columnWrapperStyle={
            filteredCollection.length > 0 ? styles.columnWrapper : undefined
          }
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <View>
              <View style={styles.headingRow}>
                {searchVisible ? (
                  <View style={styles.searchInputWrap}>
                    <Ionicons
                      name="search-outline"
                      size={19}
                      color={C.secondary}
                    />
                    <TextInput
                      autoFocus
                      value={searchText}
                      onChangeText={setSearchText}
                      placeholder="Search coins, country, year..."
                      placeholderTextColor={C.muted}
                      style={styles.searchInput}
                      returnKeyType="search"
                      clearButtonMode="while-editing"
                    />
                    <TouchableOpacity
                      hitSlop={8}
                      onPress={() => {
                        setSearchText("");
                        setSearchVisible(false);
                      }}
                    >
                      <Ionicons name="close-circle" size={20} color={C.muted} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <Text style={styles.pageTitle}>My collection</Text>
                )}

                {!searchVisible ? (
                  <View style={styles.headerActions}>
                    <TouchableOpacity
                      style={styles.roundAction}
                      activeOpacity={0.75}
                      onPress={() => setSearchVisible(true)}
                      accessibilityRole="button"
                      accessibilityLabel="Search collection"
                    >
                      <Ionicons name="search" size={20} color={C.text} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.roundAction}
                      activeOpacity={0.75}
                      onPress={() => setSortModalVisible(true)}
                      accessibilityRole="button"
                      accessibilityLabel="Sort collection"
                    >
                      <Ionicons name="swap-vertical" size={20} color={C.text} />
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>

              <View style={styles.statsCard}>
                <View style={styles.statItem}>
                  <Text style={styles.statValue}>{stats.totalCoins}</Text>
                  <Text style={styles.statLabel}>Coins</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statItem}>
                  <Text
                    style={[styles.statValue, styles.valueStat]}
                    numberOfLines={1}
                  >
                    {stats.currencySymbol}
                    {compactAmount(stats.totalValue)}
                  </Text>
                  <Text style={styles.statLabel}>Est. value</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statItem}>
                  <Text style={styles.statValue}>{stats.favoritesCount}</Text>
                  <Text style={styles.statLabel}>Favorites</Text>
                </View>
              </View>

              <View style={styles.filtersRow}>
                <TouchableOpacity
                  style={[
                    styles.filterPill,
                    activeTab === "all" && styles.filterPillActive,
                  ]}
                  activeOpacity={0.8}
                  onPress={() => setActiveTab("all")}
                >
                  <Text
                    style={[
                      styles.filterText,
                      activeTab === "all" && styles.filterTextActive,
                    ]}
                  >
                    All {collection.length}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.filterPill,
                    activeTab === "favorites" && styles.filterPillActive,
                  ]}
                  activeOpacity={0.8}
                  onPress={() => setActiveTab("favorites")}
                >
                  <Ionicons
                    name="heart"
                    size={14}
                    color={activeTab === "favorites" ? C.white : C.text}
                  />
                  <Text
                    style={[
                      styles.filterText,
                      activeTab === "favorites" && styles.filterTextActive,
                    ]}
                  >
                    Favorites
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.filterPill,
                    selectedCountry !== null && styles.countryPillSelected,
                  ]}
                  activeOpacity={0.8}
                  onPress={() => setCountryModalVisible(true)}
                >
                  <Text
                    style={[
                      styles.filterText,
                      selectedCountry !== null &&
                        styles.countryPillTextSelected,
                    ]}
                    numberOfLines={1}
                  >
                    {selectedCountry || "Country"}
                  </Text>
                  <Ionicons
                    name="chevron-down"
                    size={13}
                    color={selectedCountry !== null ? C.copper : C.secondary}
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.filterIconButton}
                  activeOpacity={0.75}
                  onPress={() => setSortModalVisible(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Choose sort order"
                >
                  <Ionicons name="list-outline" size={20} color={C.text} />
                </TouchableOpacity>
              </View>

              {searchText.trim().length > 0 ? (
                <Text style={styles.resultCount}>
                  {filteredCollection.length}{" "}
                  {filteredCollection.length === 1 ? "result" : "results"} for “
                  {searchText.trim()}”
                </Text>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconWrap}>
                <Ionicons
                  name={
                    searchText.trim()
                      ? "search-outline"
                      : activeTab === "favorites"
                        ? "heart-outline"
                        : "albums-outline"
                  }
                  size={30}
                  color={C.copper}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {searchText.trim()
                  ? "No matching coins"
                  : activeTab === "favorites"
                    ? "No favorites yet"
                    : selectedCountry
                      ? `No coins from ${selectedCountry}`
                      : "Your collection is empty"}
              </Text>
              <Text style={styles.emptySubtitle}>
                {searchText.trim()
                  ? "Try another coin name, country, denomination, or year."
                  : activeTab === "favorites"
                    ? "Tap the heart on a coin to add it to your favorites."
                    : "Scan and save coins to build your personal collection."}
              </Text>
              {selectedCountry || searchText.trim() ? (
                <TouchableOpacity
                  style={styles.clearFiltersButton}
                  onPress={() => {
                    setSelectedCountry(null);
                    setSearchText("");
                  }}
                >
                  <Text style={styles.clearFiltersText}>Clear filters</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          }
          ListFooterComponent={<View style={{ height: 18 }} />}
        />

        <BottomTabBar
          active="collection"
          onScanPress={() => router.push("/scan")}
        />
      </View>

      <Modal
        visible={countryModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCountryModalVisible(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setCountryModalVisible(false)}
        >
          <Pressable style={styles.modalSheet} onPress={() => undefined}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Filter by country</Text>
            <TouchableOpacity
              style={styles.modalOption}
              onPress={() => {
                setSelectedCountry(null);
                setCountryModalVisible(false);
              }}
            >
              <Text style={styles.modalOptionText}>All countries</Text>
              {selectedCountry === null ? (
                <Ionicons name="checkmark" size={19} color={C.copper} />
              ) : null}
            </TouchableOpacity>
            {countries.map((country) => (
              <TouchableOpacity
                key={country}
                style={styles.modalOption}
                onPress={() => {
                  setSelectedCountry(country);
                  setCountryModalVisible(false);
                }}
              >
                <Text style={styles.modalOptionText}>{country}</Text>
                {selectedCountry === country ? (
                  <Ionicons name="checkmark" size={19} color={C.copper} />
                ) : null}
              </TouchableOpacity>
            ))}
            {countries.length === 0 ? (
              <Text style={styles.modalHint}>
                Countries will appear here as you add coins.
              </Text>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={sortModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSortModalVisible(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setSortModalVisible(false)}
        >
          <Pressable
            style={[styles.modalSheet, styles.sortModalSheet]}
            onPress={() => undefined}
          >
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Sort by</Text>
            {SORT_OPTIONS.map((option) => {
              const isSelected = sortMode === option.id;
              return (
                <TouchableOpacity
                  key={option.id}
                  style={[
                    styles.sortOption,
                    isSelected && styles.sortOptionSelected,
                  ]}
                  activeOpacity={0.8}
                  onPress={() => {
                    setSortMode(option.id);
                    setSortModalVisible(false);
                  }}
                >
                  <Ionicons
                    name={isSelected ? "radio-button-on" : "radio-button-off"}
                    size={21}
                    color={isSelected ? C.copper : C.muted}
                  />
                  <Text style={styles.modalOptionText}>{option.label}</Text>
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={selectedCoin !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closeCoinActionSheet}
      >
        {showRemoveConfirmation && selectedCoin ? (
          <Pressable
            style={styles.confirmationOverlay}
            onPress={closeCoinActionSheet}
          >
            <Pressable
              style={styles.confirmationCard}
              onPress={() => undefined}
            >
              {selectedCoin.imageUri ? (
                <Image
                  source={{ uri: selectedCoin.imageUri }}
                  style={styles.confirmationCoinImage}
                  resizeMode="cover"
                />
              ) : (
                <View
                  style={[
                    styles.confirmationCoinImage,
                    styles.confirmationCoinPlaceholder,
                  ]}
                >
                  <Ionicons name="disc-outline" size={30} color={C.muted} />
                </View>
              )}
              <Text style={styles.confirmationTitle}>
                Remove {selectedCoin.analysis?.name || "coin"}?
              </Text>
              <Text style={styles.confirmationDescription}>
                This deletes the coin and its front &amp; back photos from your
                collection. This can’t be undone.
              </Text>
              <View style={styles.confirmationButtons}>
                <TouchableOpacity
                  style={styles.cancelRemoveButton}
                  activeOpacity={0.8}
                  disabled={isRemovingCoin}
                  onPress={() => setShowRemoveConfirmation(false)}
                >
                  <Text style={styles.cancelRemoveText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.confirmRemoveButton,
                    isRemovingCoin && styles.disabledRemoveButton,
                  ]}
                  activeOpacity={0.8}
                  disabled={isRemovingCoin}
                  onPress={() => void confirmRemoveCoin()}
                >
                  {isRemovingCoin ? (
                    <Text style={styles.confirmRemoveText}>Removing…</Text>
                  ) : (
                    <>
                      <Ionicons
                        name="trash-outline"
                        size={17}
                        color={C.white}
                      />
                      <Text style={styles.confirmRemoveText}>Remove</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </Pressable>
          </Pressable>
        ) : selectedCoin ? (
          <Pressable style={styles.modalOverlay} onPress={closeCoinActionSheet}>
            <Pressable style={styles.coinActionSheet} onPress={() => undefined}>
              <View style={styles.modalHandle} />
              <View style={styles.coinActionHeader}>
                {selectedCoin.imageUri ? (
                  <Image
                    source={{ uri: selectedCoin.imageUri }}
                    style={styles.coinActionThumbnail}
                    resizeMode="cover"
                  />
                ) : (
                  <View
                    style={[
                      styles.coinActionThumbnail,
                      styles.confirmationCoinPlaceholder,
                    ]}
                  >
                    <Ionicons name="disc-outline" size={25} color={C.muted} />
                  </View>
                )}
                <View style={styles.coinActionHeaderText}>
                  <Text style={styles.coinActionTitle} numberOfLines={1}>
                    {selectedCoin.analysis?.name || "Unknown coin"}
                  </Text>
                  <Text style={styles.coinActionSubtitle} numberOfLines={1}>
                    {selectedCoin.analysis?.country || "Unknown country"}
                    {selectedCoin.analysis?.year
                      ? ` · ${selectedCoin.analysis.year}`
                      : ""}
                    {" · in your collection"}
                  </Text>
                </View>
              </View>

              <View style={styles.coinActionDivider} />

              <TouchableOpacity
                style={styles.coinActionRow}
                activeOpacity={0.75}
                onPress={() => openCoinDetails(selectedCoin)}
              >
                <View style={styles.coinActionIconTile}>
                  <Ionicons name="eye-outline" size={21} color={C.copper} />
                </View>
                <Text style={styles.coinActionLabel}>Open details</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.coinActionRow}
                activeOpacity={0.75}
                onPress={() => {
                  const record = selectedCoin;
                  setSelectedCoin(null);
                  setShowRemoveConfirmation(false);
                  void handleToggleFavorite(record.id);
                }}
              >
                <View style={styles.coinActionIconTile}>
                  <Ionicons
                    name={
                      favoriteIds.includes(selectedCoin.id)
                        ? "heart-outline"
                        : "heart"
                    }
                    size={21}
                    color={C.copper}
                  />
                </View>
                <Text style={styles.coinActionLabel}>
                  {favoriteIds.includes(selectedCoin.id)
                    ? "Remove from favorites"
                    : "Add to favorites"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.coinActionRow}
                activeOpacity={0.75}
                onPress={() => openCoinPdfReport(selectedCoin)}
              >
                <View style={styles.coinActionIconTile}>
                  <Ionicons
                    name="download-outline"
                    size={21}
                    color={C.copper}
                  />
                </View>
                <Text style={styles.coinActionLabel}>
                  Download report (PDF)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.coinActionRow}
                activeOpacity={0.75}
                onPress={() => void shareCoin(selectedCoin)}
              >
                <View style={styles.coinActionIconTile}>
                  <Ionicons
                    name="share-social-outline"
                    size={21}
                    color={C.copper}
                  />
                </View>
                <Text style={styles.coinActionLabel}>Share coin</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.coinActionRow}
                activeOpacity={0.75}
                onPress={() => setShowRemoveConfirmation(true)}
              >
                <View style={styles.coinActionIconTile}>
                  <Ionicons name="trash-outline" size={21} color={C.danger} />
                </View>
                <Text style={styles.coinActionRemoveLabel}>
                  Remove from collection
                </Text>
              </TouchableOpacity>
            </Pressable>
          </Pressable>
        ) : null}
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: C.background,
  },
  screen: {
    flex: 1,
    backgroundColor: C.background,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 13,
    paddingBottom: 8,
    flexGrow: 1,
  },
  headingRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  pageTitle: {
    flex: 1,
    color: C.text,
    fontSize: 27,
    lineHeight: 34,
    fontWeight: "700",
    fontFamily: "serif",
    letterSpacing: -0.35,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  roundAction: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  searchInputWrap: {
    flex: 1,
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 13,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 24,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
    color: C.text,
    fontSize: 14,
  },
  statsCard: {
    minHeight: 86,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    paddingVertical: 13,
    paddingHorizontal: 5,
    marginBottom: 15,
  },
  statItem: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: {
    color: C.text,
    fontFamily: "serif",
    fontSize: 20,
    fontWeight: "700",
    lineHeight: 25,
  },
  valueStat: {
    color: C.copper,
    fontSize: 19,
  },
  statLabel: {
    color: C.secondary,
    fontFamily: "serif",
    fontSize: 12,
    marginTop: 5,
  },
  statDivider: {
    width: 1,
    height: 43,
    backgroundColor: C.border,
  },
  filtersRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 17,
  },
  filterPill: {
    minHeight: 39,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  filterPillActive: {
    backgroundColor: C.copper,
    borderColor: C.copper,
  },
  filterText: {
    color: C.text,
    fontFamily: "serif",
    fontSize: 13,
    fontWeight: "600",
  },
  filterTextActive: {
    color: C.white,
  },
  countryPillSelected: {
    borderColor: "#CDAF91",
    backgroundColor: C.copperLight,
    flexShrink: 1,
    maxWidth: 112,
  },
  countryPillTextSelected: {
    color: C.copper,
  },
  filterIconButton: {
    width: 40,
    height: 39,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: "auto",
  },
  resultCount: {
    color: C.secondary,
    fontSize: 12,
    marginTop: -8,
    marginBottom: 12,
  },
  columnWrapper: {
    gap: 12,
    marginBottom: 12,
  },
  coinCard: {
    width: "48%",
    maxWidth: "48%",
    flexGrow: 0,
    flexShrink: 0,
    minWidth: 0,
    padding: 8,
    backgroundColor: C.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
  },
  coinImageFrame: {
    width: "100%",
    aspectRatio: 1.35,
    borderRadius: 15,
    overflow: "hidden",
    backgroundColor: C.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  coinImage: {
    width: "100%",
    height: "100%",
  },
  coinImagePlaceholder: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  imageHeartButton: {
    position: "absolute",
    left: 7,
    top: 7,
    width: 27,
    height: 27,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(251, 249, 245, 0.92)",
  },
  duplicateBadge: {
    position: "absolute",
    right: 7,
    top: 7,
    minWidth: 37,
    height: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 7,
    borderRadius: 14,
    backgroundColor: "rgba(251, 249, 245, 0.94)",
  },
  duplicateText: {
    color: C.copper,
    fontSize: 11,
    fontWeight: "700",
  },
  cardInfo: {
    paddingHorizontal: 7,
    paddingTop: 9,
    paddingBottom: 3,
  },
  coinTitle: {
    color: C.text,
    fontFamily: "serif",
    fontSize: 16,
    fontWeight: "700",
  },
  coinSubtitle: {
    color: C.secondary,
    fontFamily: "serif",
    fontSize: 12,
    marginTop: 3,
  },
  priceRow: {
    minHeight: 25,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  coinPrice: {
    flex: 1,
    color: C.copper,
    fontFamily: "serif",
    fontSize: 15,
    fontWeight: "700",
  },
  moreButton: {
    width: 22,
    height: 24,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingVertical: 54,
  },
  emptyIconWrap: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: C.copperLight,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    color: C.text,
    fontFamily: "serif",
    fontSize: 18,
    fontWeight: "700",
    marginTop: 13,
    textAlign: "center",
  },
  emptySubtitle: {
    color: C.secondary,
    fontFamily: "serif",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 6,
  },
  clearFiltersButton: {
    marginTop: 16,
    backgroundColor: C.copper,
    borderRadius: 20,
    paddingHorizontal: 17,
    paddingVertical: 9,
  },
  clearFiltersText: {
    color: C.white,
    fontSize: 12,
    fontWeight: "700",
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: C.overlay,
  },
  modalSheet: {
    maxHeight: "78%",
    backgroundColor: C.background,
    borderTopLeftRadius: 27,
    borderTopRightRadius: 27,
    paddingHorizontal: 22,
    paddingTop: 11,
    paddingBottom: 30,
  },
  modalHandle: {
    alignSelf: "center",
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#B9B1A6",
    marginBottom: 18,
  },
  modalTitle: {
    color: C.text,
    fontFamily: "serif",
    fontSize: 22,
    fontWeight: "700",
    marginBottom: 12,
  },
  modalOption: {
    minHeight: 49,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: C.borderSoft,
  },
  modalOptionText: {
    color: C.text,
    fontFamily: "serif",
    fontSize: 15,
    fontWeight: "600",
  },
  modalHint: {
    color: C.secondary,
    fontSize: 13,
    paddingVertical: 14,
  },
  sortModalSheet: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 30,
  },
  sortOption: {
    minHeight: 55,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 12,
    paddingHorizontal: 14,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 15,
    marginBottom: 8,
  },
  sortOptionSelected: {
    borderWidth: 1.5,
    borderColor: C.copper,
  },
  coinActionSheet: {
    backgroundColor: C.background,
    borderTopLeftRadius: 27,
    borderTopRightRadius: 27,
    paddingHorizontal: 22,
    paddingTop: 11,
    paddingBottom: 30,
  },
  coinActionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 62,
    paddingHorizontal: 2,
    paddingBottom: 12,
  },
  coinActionThumbnail: {
    width: 47,
    height: 47,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surfaceMuted,
  },
  coinActionHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  coinActionTitle: {
    color: C.text,
    fontFamily: "serif",
    fontSize: 17,
    fontWeight: "700",
  },
  coinActionSubtitle: {
    color: C.secondary,
    fontFamily: "serif",
    fontSize: 13,
    marginTop: 3,
  },
  coinActionDivider: {
    height: 1,
    backgroundColor: C.border,
    marginTop: 2,
    marginBottom: 8,
  },
  coinActionRow: {
    minHeight: 57,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
  },
  coinActionIconTile: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: C.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  coinActionLabel: {
    flex: 1,
    color: C.text,
    fontFamily: "serif",
    fontSize: 16,
    fontWeight: "700",
  },
  coinActionRemoveLabel: {
    flex: 1,
    color: C.danger,
    fontFamily: "serif",
    fontSize: 16,
    fontWeight: "700",
  },
  confirmationOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 35,
    backgroundColor: C.overlay,
  },
  confirmationCard: {
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
    backgroundColor: C.background,
    borderRadius: 27,
    paddingHorizontal: 21,
    paddingTop: 25,
    paddingBottom: 22,
  },
  confirmationCoinImage: {
    width: 61,
    height: 61,
    borderRadius: 31,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surfaceMuted,
  },
  confirmationCoinPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  confirmationTitle: {
    color: C.text,
    fontFamily: "serif",
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 10,
  },
  confirmationDescription: {
    color: C.secondary,
    fontFamily: "serif",
    fontSize: 14,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 6,
    maxWidth: 280,
  },
  confirmationButtons: {
    width: "100%",
    flexDirection: "row",
    gap: 10,
    marginTop: 25,
  },
  cancelRemoveButton: {
    flex: 1,
    minHeight: 49,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelRemoveText: {
    color: C.text,
    fontFamily: "serif",
    fontSize: 15,
    fontWeight: "700",
  },
  confirmRemoveButton: {
    flex: 1,
    minHeight: 49,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 25,
    backgroundColor: C.danger,
  },
  disabledRemoveButton: {
    opacity: 0.65,
  },
  confirmRemoveText: {
    color: C.white,
    fontFamily: "serif",
    fontSize: 15,
    fontWeight: "700",
  },
});
