import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  Alert,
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
import BottomTabBar from "./components/BottomTabBar";
import {
  clearScanHistory,
  deleteScanRecord,
  getScanHistory,
  ScanRecord,
} from "../lib/scanHistory";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const NUM_COLUMNS = 4;
const HORIZONTAL_PADDING = 12;
const GAP = 8;
const CARD_WIDTH =
  (SCREEN_WIDTH - HORIZONTAL_PADDING * 2 - GAP * (NUM_COLUMNS - 1)) /
  NUM_COLUMNS;

function formatPriceRange(symbol: string, low: number, high: number) {
  const sym = symbol || "₹";
  const fmt = (n: number) => `${sym}${Math.round(n).toLocaleString("en-IN")}`;
  return `${fmt(low)} - ${fmt(high)}`;
}

function CoinPlaceholder({ size = 44 }: { size?: number }) {
  return (
    <View
      style={[
        styles.coinPlaceholder,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
      ]}
    >
      <Ionicons name="ellipse" size={size * 0.55} color="rgba(0,0,0,0.12)" />
    </View>
  );
}

export default function RecentScansScreen() {
  const router = useRouter();
  const [history, setHistory] = useState<ScanRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [showBackupBanner, setShowBackupBanner] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      getScanHistory()
        .then((data) => {
          if (isActive) {
            setHistory(data);
            setLoaded(true);
          }
        })
        .catch(() => {
          if (isActive) setLoaded(true);
        });

      return () => {
        isActive = false;
      };
    }, []),
  );

  const handleDeleteItem = (record: ScanRecord) => {
    Alert.alert(
      "Delete Scan",
      `Are you sure you want to delete "${record.analysis.name}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteScanRecord(record.id);
              setHistory((prev) =>
                prev.filter((item) => item.id !== record.id),
              );
            } catch (err) {
              Alert.alert("Error", "Failed to delete scan.");
            }
          },
        },
      ],
    );
  };

  const handleClearAll = () => {
    if (history.length === 0) return;

    Alert.alert(
      "Clear All History",
      "Are you sure you want to delete all scan history?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear All",
          style: "destructive",
          onPress: async () => {
            try {
              await clearScanHistory();
              setHistory([]);
            } catch (err) {
              Alert.alert("Error", "Failed to clear history.");
            }
          },
        },
      ],
    );
  };

  const renderItem = ({ item }: { item: ScanRecord }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() =>
        router.push({
          pathname: "/scan-result",
          params: { recordId: item.id },
        })
      }
    >
      {/* Top action menu */}
      <View style={styles.cardHeader}>
        <TouchableOpacity
          hitSlop={8}
          onPress={(e) => {
            e.stopPropagation();
            handleDeleteItem(item);
          }}
        >
          <Ionicons name="ellipsis-vertical" size={12} color="#8A8A8A" />
        </TouchableOpacity>
      </View>

      {/* Coin Image */}
      {item.imageUri ? (
        <Image source={{ uri: item.imageUri }} style={styles.cardImage} />
      ) : (
        <CoinPlaceholder size={44} />
      )}

      {/* Text Details */}
      <Text style={styles.cardTitle} numberOfLines={1}>
        {item.analysis.name}
      </Text>

      <Text style={styles.cardSubtitle} numberOfLines={1}>
        {item.analysis.country} • {item.analysis.year}
      </Text>

      <Text style={styles.cardPrice} numberOfLines={1}>
        {formatPriceRange(
          item.analysis.currencySymbol,
          item.analysis.estimatedValueLow,
          item.analysis.estimatedValueHigh,
        )}
      </Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Header Bar */}
      <View style={styles.headerBar}>
        <TouchableOpacity hitSlop={10} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color="#1B2A4A" />
        </TouchableOpacity>

        <View style={styles.logoWrap}>
          <Text style={styles.logoTitle}>COIN</Text>
          <Text style={styles.logoSubtitle}>VALUE CALCULATOR</Text>
        </View>

        {history.length > 0 ? (
          <TouchableOpacity hitSlop={10} onPress={handleClearAll}>
            <Ionicons name="trash-outline" size={20} color="#D6455D" />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 20 }} />
        )}
      </View>

      {/* Title Section */}
      <View style={styles.titleSection}>
        <Text style={styles.mainTitle}>Recent Scans</Text>
        <Text style={styles.subTitle}>
          Your personal timeline of discovered coins.
        </Text>
      </View>

      {/* Main Grid List */}
      {!loaded ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>Loading your scan history...</Text>
        </View>
      ) : history.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="scan-outline" size={32} color="#C9963B" />
          </View>
          <Text style={styles.emptyTitle}>No Scans Yet</Text>
          <Text style={styles.emptyText}>
            Coins you scan or upload will show up here.
          </Text>
        </View>
      ) : (
        <FlatList
          data={history}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          numColumns={NUM_COLUMNS}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListFooterComponent={
            showBackupBanner ? (
              <View style={styles.bannerCard}>
                <TouchableOpacity
                  style={styles.bannerClose}
                  hitSlop={10}
                  onPress={() => setShowBackupBanner(false)}
                >
                  <Ionicons name="close" size={16} color="#8A8A8A" />
                </TouchableOpacity>

                <View style={styles.bannerBody}>
                  <View style={styles.bannerIconBox}>
                    <Ionicons name="book-outline" size={36} color="#1B2A4A" />
                  </View>

                  <View style={styles.bannerTextContent}>
                    <Text style={styles.bannerTitle}>
                      Keep your scan history safe!
                    </Text>
                    <Text style={styles.bannerSubtitle}>
                      Backup your history and access it anytime, anywhere.
                    </Text>

                    <TouchableOpacity
                      style={styles.backupButton}
                      activeOpacity={0.8}
                    >
                      <Ionicons
                        name="cloud-upload-outline"
                        size={14}
                        color="#FFFFFF"
                      />
                      <Text style={styles.backupButtonText}>
                        Backup History
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ) : null
          }
        />
      )}

      {/* Bottom Navigation */}
      <BottomTabBar active="home" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FCFCFD",
  },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
  },
  logoWrap: {
    alignItems: "center",
  },
  logoTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#1B2A4A",
    letterSpacing: 2.5,
  },
  logoSubtitle: {
    fontSize: 8,
    fontWeight: "600",
    color: "#C9963B",
    letterSpacing: 1.2,
    marginTop: -2,
  },
  titleSection: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    backgroundColor: "#FFFFFF",
  },
  mainTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#1B2A4A",
  },
  subTitle: {
    fontSize: 12,
    color: "#8A8A8A",
    marginTop: 2,
  },
  listContent: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingTop: 12,
    paddingBottom: 24,
  },
  columnWrapper: {
    gap: GAP,
    marginBottom: 10,
  },

  // 4-Column Card
  card: {
    width: CARD_WIDTH,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 6,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#F0F0F3",
    shadowColor: "#000",
    shadowOpacity: 0.03,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  cardHeader: {
    width: "100%",
    alignItems: "flex-end",
    marginBottom: 2,
  },
  cardImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#EDEDED",
    marginVertical: 2,
  },
  coinPlaceholder: {
    backgroundColor: "#EDEDED",
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 2,
  },
  cardTitle: {
    fontSize: 10,
    fontWeight: "700",
    color: "#1B2A4A",
    marginTop: 4,
    textAlign: "center",
  },
  cardSubtitle: {
    fontSize: 8.5,
    color: "#8A8A8A",
    marginTop: 1,
    textAlign: "center",
  },
  cardPrice: {
    fontSize: 9.5,
    fontWeight: "700",
    color: "#2E9C57",
    marginTop: 3,
    textAlign: "center",
  },

  // Banner Promo Card
  bannerCard: {
    backgroundColor: "#FFF9F2",
    borderRadius: 16,
    padding: 14,
    marginTop: 16,
    borderWidth: 1,
    borderColor: "#F7EADC",
    position: "relative",
  },
  bannerClose: {
    position: "absolute",
    top: 10,
    right: 10,
    zIndex: 1,
  },
  bannerBody: {
    flexDirection: "row",
    alignItems: "center",
  },
  bannerIconBox: {
    width: 50,
    height: 50,
    borderRadius: 12,
    backgroundColor: "#F3E8DA",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  bannerTextContent: {
    flex: 1,
  },
  bannerTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1B2A4A",
  },
  bannerSubtitle: {
    fontSize: 10.5,
    color: "#7A7A7A",
    marginTop: 2,
    lineHeight: 14,
  },
  backupButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1B2A4A",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    alignSelf: "flex-start",
    marginTop: 8,
    gap: 6,
  },
  backupButtonText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
  },

  // Empty State
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#FBF1DE",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1B2A4A",
  },
  emptyText: {
    fontSize: 12,
    color: "#8A8A8A",
    marginTop: 4,
    textAlign: "center",
  },
});
