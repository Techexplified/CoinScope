import { useAppTheme, createAdaptiveStyles } from "../lib/theme";
import { Ionicons } from "@expo/vector-icons";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { setPendingImage } from "../lib/pendingImage";
import {
  getScanHistory,
  ScanRecord,
  deleteScanRecord,
} from "../lib/scanHistory";
import { getCollection } from "../lib/collection";
import { getProfile, UserProfile } from "../lib/profile";
import { getDownloadItems } from "../lib/downloads";
import { SERIF, StarCoin } from "./components/OnboardingShared";
import BottomTabBar from "./components/BottomTabBar";
import HomeBannerAd from "./components/HomeBannerAd";
import ProfileMenuSheet from "./components/ProfileMenuSheet";
import { isHomeRouteAuthorizedForSession } from "../lib/startupFlow";

// ---------- Formatting Helpers ----------

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatCompactNumber(num: number, symbol = "₹"): string {
  if (!num || num === 0) return "0";
  if (num >= 10000000)
    return `${symbol}${(num / 10000000).toFixed(1).replace(/\.0$/, "")}Cr`;
  if (num >= 100000)
    return `${symbol}${(num / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  if (num >= 1000)
    return `${symbol}${(num / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return `${symbol}${Math.round(num).toLocaleString("en-IN")}`;
}

function formatRecentPriceRange(
  symbol: string,
  low?: number,
  high?: number,
): string {
  const fmt = (n?: number) => {
    if (!n || n === 0) return `${symbol}0`;
    if (n >= 1000)
      return `${symbol}${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
    return `${symbol}${Math.round(n).toLocaleString("en-IN")}`;
  };
  if (!low && !high) return `${symbol}0`;
  if (!low) return fmt(high);
  if (!high) return fmt(low);
  return `${fmt(low)} – ${fmt(high)}`;
}

// ---------- Main Screen ----------

export default function Index() {
  const appTheme = useAppTheme();
  const palette = appTheme.palette;
  const router = useRouter();
  // Home may render only after Splash/onboarding authorizes this JS session.
  const [homeRouteAuthorized] = useState(() =>
    isHomeRouteAuthorizedForSession(),
  );
  const [fullHistory, setFullHistory] = useState<ScanRecord[]>([]);
  const [collection, setCollection] = useState<ScanRecord[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [profileMenuVisible, setProfileMenuVisible] = useState(false);
  const [downloadsCount, setDownloadsCount] = useState(0);

  const recentScans = fullHistory.slice(0, 6);

  // Refresh data whenever screen comes back into focus
  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      Promise.all([
        getScanHistory(),
        getCollection(),
        getProfile(),
        getDownloadItems(),
      ])
        .then(([history, coll, prof, downloads]) => {
          if (isActive) {
            setFullHistory(history);
            setCollection(coll);
            setProfile(prof);
            setDownloadsCount(downloads.length);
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

  const rawName = profile?.fullName?.trim() || "";
  const hasName = rawName.length > 0;
  const firstName = hasName ? rawName.split(/\s+/)[0] : "";

  const collectionAvgValue = useMemo(() => {
    return collection.reduce((sum, coin) => {
      const low = coin.analysis?.estimatedValueLow || 0;
      const high = coin.analysis?.estimatedValueHigh || 0;
      return sum + (low + high) / 2;
    }, 0);
  }, [collection]);

  const uniqueCountriesCount = useMemo(() => {
    const set = new Set(
      collection
        .map((c) => c.analysis?.country?.trim())
        .filter((c): c is string => Boolean(c)),
    );
    return set.size;
  }, [collection]);

  const handleScanPress = () => {
    router.push("/scan");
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
      `Delete "${record.analysis?.name || "this coin"}" from your recent scans?`,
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
            } catch {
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

  // Declarative redirect: Expo Router waits until the root navigator is
  // mounted before changing routes. Never render Home during cold-start checks.
  if (!homeRouteAuthorized) {
    return <Redirect href="/splash" />;
  }

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
      edges={["top"]}
    >
      <StatusBar
        barStyle={appTheme.isDark ? "light-content" : "dark-content"}
        backgroundColor={appTheme.palette.background}
      />

      {/* Main scrollable body */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header: Greeting & Profile Avatar */}
        <View style={styles.headerRow}>
          <View style={styles.greetingWrap}>
            {hasName ? (
              <>
                <Text style={[styles.greetingSub, { color: palette.muted }]}>
                  {getGreeting()},
                </Text>
                <Text style={[styles.greetingName, { color: palette.text }]}>
                  {firstName}
                </Text>
              </>
            ) : (
              <Text style={[styles.greetingNameOnly, { color: palette.text }]}>
                Good morning
              </Text>
            )}
          </View>

          <TouchableOpacity
            style={[
              styles.avatarButton,
              { backgroundColor: palette.surface, borderColor: palette.accent },
            ]}
            activeOpacity={0.8}
            onPress={() => setProfileMenuVisible(true)}
          >
            {profile?.photoUri ? (
              <Image
                source={{ uri: profile.photoUri }}
                style={styles.avatarPhoto}
              />
            ) : hasName ? (
              <Text style={[styles.avatarLetter, { color: palette.accent }]}>
                {firstName.charAt(0).toUpperCase()}
              </Text>
            ) : (
              <Ionicons name="person" size={20} color={palette.accent} />
            )}
            <View style={styles.avatarBadge}>
              <Ionicons name="ellipsis-vertical" size={9} color="#FFFFFF" />
            </View>
          </TouchableOpacity>
        </View>

        {/* Hero Card: "Identify any coin" */}
        <View
          style={[
            styles.heroCard,
            { backgroundColor: palette.tile, borderColor: palette.border },
          ]}
        >
          <View style={styles.heroLeft}>
            <Text style={[styles.heroTitle, { color: palette.text }]}>
              Identify any coin
            </Text>
            <Text style={[styles.heroSubtitle, { color: palette.muted }]}>
              Scan front & back for{"\n"}the most accurate match
            </Text>

            <TouchableOpacity
              style={[
                styles.startScanButton,
                { backgroundColor: palette.accent },
              ]}
              activeOpacity={0.85}
              onPress={handleScanPress}
            >
              <Ionicons
                name="camera"
                size={17}
                color={palette.background}
                style={styles.startScanIcon}
              />
              <Text
                style={[styles.startScanText, { color: palette.background }]}
              >
                Start scan
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.heroFooterRow}
              activeOpacity={0.7}
              onPress={handleUploadPress}
            >
              <Ionicons
                name="sync"
                size={13}
                color={palette.muted}
                style={styles.heroFooterIcon}
              />
              <Text style={[styles.heroFooterText, { color: palette.muted }]}>
                Back side optional · Gallery inside
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.heroRight}>
            <View style={styles.viewfinderBox}>
              <View
                style={[
                  styles.cornerBracket,
                  { borderColor: palette.muted },
                  styles.bracketTL,
                ]}
              />
              <View
                style={[
                  styles.cornerBracket,
                  { borderColor: palette.muted },
                  styles.bracketTR,
                ]}
              />
              <View
                style={[
                  styles.cornerBracket,
                  { borderColor: palette.muted },
                  styles.bracketBL,
                ]}
              />
              <View
                style={[
                  styles.cornerBracket,
                  { borderColor: palette.muted },
                  styles.bracketBR,
                ]}
              />
              <StarCoin size={74} tone="bronze" year="1985" />
            </View>
          </View>
        </View>

        {/* Your collection section */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            Your collection
          </Text>
        </View>

        <View style={styles.statsRow}>
          {/* Coins Count */}
          <TouchableOpacity
            style={[
              styles.statCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
            activeOpacity={0.8}
            onPress={() => router.push("/collection")}
          >
            <Text style={[styles.statNumber, { color: palette.text }]}>
              {collection.length}
            </Text>
            <Text style={[styles.statLabel, { color: palette.muted }]}>
              Coins
            </Text>
          </TouchableOpacity>

          {/* Estimated Value */}
          <TouchableOpacity
            style={[
              styles.statCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
            activeOpacity={0.8}
            onPress={() => router.push("/collection")}
          >
            <Text
              style={[
                styles.statNumber,
                styles.statNumberBrown,
                { color: palette.accent },
              ]}
            >
              {collection.length === 0
                ? "0"
                : formatCompactNumber(collectionAvgValue, "₹")}
            </Text>
            <Text style={[styles.statLabel, { color: palette.muted }]}>
              Est. value
            </Text>
          </TouchableOpacity>

          {/* Countries Count */}
          <TouchableOpacity
            style={[
              styles.statCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
            activeOpacity={0.8}
            onPress={() => router.push("/collection")}
          >
            <Text style={[styles.statNumber, { color: palette.text }]}>
              {uniqueCountriesCount}
            </Text>
            <Text style={[styles.statLabel, { color: palette.muted }]}>
              Countries
            </Text>
          </TouchableOpacity>
        </View>

        {/* Recent Scans section */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            Recent scans
          </Text>
          {fullHistory.length > 6 && (
            <TouchableOpacity onPress={() => router.push("/recent-scans")}>
              <Text style={[styles.viewAllText, { color: palette.accent }]}>
                View all
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {recentScans.length === 0 ? (
          <View
            style={[
              styles.emptyRecentCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.emptyRecentZero, { color: palette.text }]}>
              0
            </Text>
            <Text style={[styles.emptyRecentText, { color: palette.muted }]}>
              {historyLoaded ? "No scans yet" : "Loading your scans…"}
            </Text>
          </View>
        ) : (
          <View style={styles.recentList}>
            {recentScans.map((record) => (
              <TouchableOpacity
                key={record.id}
                style={[
                  styles.recentCard,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                  },
                ]}
                activeOpacity={0.8}
                onPress={() =>
                  router.push({
                    pathname: "/scan-result",
                    params: { recordId: record.id },
                  })
                }
                onLongPress={() => handleDeleteScan(record)}
              >
                {record.imageUri ? (
                  <Image
                    source={{ uri: record.imageUri }}
                    style={styles.recentCardImage}
                  />
                ) : (
                  <View style={styles.recentCoinFallback}>
                    <StarCoin
                      size={40}
                      tone="silver"
                      year={record.analysis.year || "1985"}
                    />
                  </View>
                )}

                <View style={styles.recentCardInfo}>
                  <Text
                    style={[styles.recentCardName, { color: palette.text }]}
                    numberOfLines={1}
                  >
                    {record.analysis.name || "Unknown Coin"}
                  </Text>
                  <View style={styles.recentMetaRow}>
                    <Text
                      style={[
                        styles.recentCardSubtitle,
                        { color: palette.muted },
                      ]}
                      numberOfLines={1}
                    >
                      {record.analysis.country || "Coin"}
                      {record.analysis.year ? ` · ${record.analysis.year}` : ""}
                    </Text>
                    {record.analysis.rarity ? (
                      <View
                        style={[
                          styles.sidesBadge,
                          { backgroundColor: palette.tile },
                        ]}
                      >
                        <Text
                          style={[
                            styles.sidesBadgeText,
                            { color: palette.accent },
                          ]}
                        >
                          {record.analysis.rarity === "Common"
                            ? "2 sides"
                            : record.analysis.rarity}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <View style={styles.recentPriceWrap}>
                  <Text
                    style={[styles.recentCardPrice, { color: palette.accent }]}
                    numberOfLines={1}
                  >
                    {formatRecentPriceRange(
                      record.analysis.currencySymbol || "₹",
                      record.analysis.estimatedValueLow,
                      record.analysis.estimatedValueHigh,
                    )}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* AdMob banner */}
        <View style={styles.adWrap}>
          <HomeBannerAd />
        </View>
      </ScrollView>

      {/* Docked bottom tab bar */}
      <BottomTabBar active="home" onScanPress={handleScanPress} />

      {/* Profile menu bottom sheet */}
      <ProfileMenuSheet
        key={appTheme.mode}
        visible={profileMenuVisible}
        onClose={() => setProfileMenuVisible(false)}
        profile={profile}
        downloadsCount={downloadsCount}
        onPressProfile={() => {
          setProfileMenuVisible(false);
          router.push("/profile");
        }}
        onPressDownloads={() => {
          setProfileMenuVisible(false);
          router.push("/downloads");
        }}
        appearanceTheme={appTheme.settings.theme}
        onPressAppearance={() => {
          setProfileMenuVisible(false);
          router.push("/appearance");
        }}
        onPressHelp={() => {
          setProfileMenuVisible(false);
          router.push("/help-feedback");
        }}
        onPressExportImport={() => {
          setProfileMenuVisible(false);
          router.push("/export-import");
        }}
      />
    </SafeAreaView>
  );
}

// ---------- Styles ----------

const styles = createAdaptiveStyles(
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: "#F4EFEB",
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 10,
      paddingBottom: 16,
    },

    // Header
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 16,
      paddingTop: 4,
    },
    greetingWrap: {
      flex: 1,
    },
    greetingSub: {
      fontFamily: SERIF,
      fontSize: 14,
      color: "#7D756B",
      marginBottom: 2,
    },
    greetingName: {
      fontFamily: SERIF,
      fontSize: 26,
      fontWeight: "700",
      color: "#22201C",
      letterSpacing: 0.2,
    },
    greetingNameOnly: {
      fontFamily: SERIF,
      fontSize: 24,
      fontWeight: "700",
      color: "#22201C",
    },
    avatarButton: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: "#FAF7F2",
      borderWidth: 1.5,
      borderColor: "#B0865E",
      alignItems: "center",
      justifyContent: "center",
      position: "relative",
    },
    avatarPhoto: {
      width: "100%",
      height: "100%",
      borderRadius: 23,
    },
    avatarLetter: {
      fontFamily: SERIF,
      fontSize: 20,
      fontWeight: "700",
      color: "#8E5E34",
    },
    avatarBadge: {
      position: "absolute",
      bottom: -2,
      right: -2,
      width: 15,
      height: 15,
      borderRadius: 7.5,
      backgroundColor: "#91603A",
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1.5,
      borderColor: "#F4EFEB",
    },

    // Hero Card
    heroCard: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: "#DCE5E3",
      borderRadius: 24,
      paddingVertical: 18,
      paddingHorizontal: 18,
      marginBottom: 22,
      borderWidth: 1,
      borderColor: "rgba(255,255,255,0.7)",
      ...Platform.select({
        ios: {
          shadowColor: "#2F4858",
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.08,
          shadowRadius: 10,
        },
        android: {
          elevation: 2,
        },
        default: {},
      }),
    },
    heroLeft: {
      flex: 1,
      paddingRight: 10,
    },
    heroTitle: {
      fontFamily: SERIF,
      fontSize: 20,
      fontWeight: "700",
      color: "#22201C",
      letterSpacing: 0.2,
    },
    heroSubtitle: {
      fontSize: 12.5,
      color: "#625B52",
      lineHeight: 17,
      marginTop: 5,
    },
    startScanButton: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      backgroundColor: "#AF7A4D",
      paddingVertical: 9,
      paddingHorizontal: 16,
      borderRadius: 20,
      marginTop: 14,
      ...Platform.select({
        ios: {
          shadowColor: "#4B280A",
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.16,
          shadowRadius: 4,
        },
        android: {
          elevation: 2,
        },
        default: {},
      }),
    },
    startScanIcon: {
      marginRight: 6,
    },
    startScanText: {
      fontSize: 13.5,
      fontWeight: "700",
      color: "#22201C",
    },
    heroFooterRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: 12,
    },
    heroFooterIcon: {
      marginRight: 5,
    },
    heroFooterText: {
      fontSize: 11,
      color: "#6F685E",
    },
    heroRight: {
      width: 96,
      alignItems: "center",
      justifyContent: "center",
    },
    viewfinderBox: {
      width: 90,
      height: 90,
      alignItems: "center",
      justifyContent: "center",
      position: "relative",
    },
    cornerBracket: {
      position: "absolute",
      width: 16,
      height: 16,
      borderColor: "#849695",
    },
    bracketTL: {
      top: 0,
      left: 0,
      borderTopWidth: 2.5,
      borderLeftWidth: 2.5,
      borderTopLeftRadius: 6,
    },
    bracketTR: {
      top: 0,
      right: 0,
      borderTopWidth: 2.5,
      borderRightWidth: 2.5,
      borderTopRightRadius: 6,
    },
    bracketBL: {
      bottom: 0,
      left: 0,
      borderBottomWidth: 2.5,
      borderLeftWidth: 2.5,
      borderBottomLeftRadius: 6,
    },
    bracketBR: {
      bottom: 0,
      right: 0,
      borderBottomWidth: 2.5,
      borderRightWidth: 2.5,
      borderBottomRightRadius: 6,
    },

    // Sections
    sectionHeaderRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 10,
      marginTop: 4,
    },
    sectionTitle: {
      fontFamily: SERIF,
      fontSize: 17.5,
      fontWeight: "700",
      color: "#22201C",
    },
    viewAllText: {
      fontSize: 12,
      color: "#8E5E34",
      fontWeight: "600",
    },

    // Your collection stats
    statsRow: {
      flexDirection: "row",
      gap: 10,
      marginBottom: 22,
    },
    statCard: {
      flex: 1,
      backgroundColor: "#FAF7F2",
      borderRadius: 16,
      borderWidth: 1,
      borderColor: "#E6DFD3",
      paddingVertical: 14,
      paddingHorizontal: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    statNumber: {
      fontFamily: SERIF,
      fontSize: 19,
      fontWeight: "700",
      color: "#22201C",
    },
    statNumberBrown: {
      color: "#8E5E34",
    },
    statLabel: {
      fontSize: 11,
      color: "#8A8276",
      marginTop: 4,
    },

    // Recent scans
    recentList: {
      gap: 10,
      marginBottom: 16,
    },
    recentCard: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: "#FAF7F2",
      borderRadius: 16,
      borderWidth: 1,
      borderColor: "#E6DFD3",
      paddingVertical: 10,
      paddingHorizontal: 12,
    },
    recentCardImage: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: "#EFEBE4",
    },
    recentCoinFallback: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    recentCardInfo: {
      flex: 1,
      paddingHorizontal: 12,
    },
    recentCardName: {
      fontFamily: SERIF,
      fontSize: 14.5,
      fontWeight: "700",
      color: "#22201C",
    },
    recentMetaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: 2,
    },
    recentCardSubtitle: {
      fontSize: 11,
      color: "#8A8276",
    },
    sidesBadge: {
      backgroundColor: "#F2E8DC",
      paddingHorizontal: 6,
      paddingVertical: 1.5,
      borderRadius: 4,
    },
    sidesBadgeText: {
      fontSize: 9.5,
      fontWeight: "600",
      color: "#8E5E34",
    },
    recentPriceWrap: {
      alignItems: "flex-end",
    },
    recentCardPrice: {
      fontFamily: SERIF,
      fontSize: 13,
      fontWeight: "700",
      color: "#8E5E34",
    },
    emptyRecentCard: {
      backgroundColor: "#FAF7F2",
      borderRadius: 16,
      borderWidth: 1,
      borderColor: "#E6DFD3",
      paddingVertical: 20,
      paddingHorizontal: 16,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 16,
    },
    emptyRecentZero: {
      fontFamily: SERIF,
      fontSize: 22,
      fontWeight: "700",
      color: "#22201C",
      marginBottom: 4,
    },
    emptyRecentText: {
      fontSize: 12,
      color: "#8A8276",
    },

    // Ad
    adWrap: {
      marginTop: 8,
      alignItems: "center",
    },
  }),
);
