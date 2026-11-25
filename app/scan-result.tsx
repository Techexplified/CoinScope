import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { consumePendingImage, PendingImage } from "../lib/pendingImage";
import { analyzeCoinImage, CoinAnalysis } from "../lib/openrouter";
import {
  getScanRecordById,
  saveScanRecord,
  ScanRecord,
} from "../lib/scanHistory";
import {
  addToCollection,
  removeFromCollection,
  getCollection,
} from "../lib/collection";
import { saveImagePermanently } from "../lib/imageStorage";
import { getFavoriteIds, toggleFavorite } from "../lib/favorites";
import {
  InterstitialAd,
  AdEventType,
  TestIds,
} from "react-native-google-mobile-ads";

import { initializeAds } from "../lib/adMob";

import AnalyzingView from "./components/AnalyzingView";
import CollectorInsightReward from "./components/CollectorInsightReward";

type ScreenState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; analysis: CoinAnalysis };

const CONDITION_STARS: Record<string, number> = {
  Poor: 1,
  Fair: 2,
  Good: 3,
  "Very Fine": 4,
  "Extremely Fine": 4,
  Uncirculated: 5,
};

const STAR_CONDITIONS = ["Poor", "Fair", "Good", "Very Fine", "Uncirculated"];

const RARITY_COLORS: Record<string, { bg: string; color: string }> = {
  Common: { bg: "#DCF3E4", color: "#1E8A4C" },
  Uncommon: { bg: "#FBF0D2", color: "#B8860B" },
  Rare: { bg: "#E9E1FB", color: "#6C4FCC" },
  "Very Rare": { bg: "#FBE4D5", color: "#C2662A" },
};

function formatMoney(symbol: string, amount: number) {
  return `${symbol}${Math.round(amount).toLocaleString("en-IN")}`;
}

export default function ScanResult() {
  const router = useRouter();
  const { recordId } = useLocalSearchParams<{ recordId?: string }>();
  const [image, setImage] = useState<PendingImage | null>(null);
  const [state, setState] = useState<ScreenState>({ phase: "loading" });
  const [isFav, setIsFav] = useState(false);
  const [selectedStars, setSelectedStars] = useState<number | null>(null);

  // Collection tracking
  const [currentRecord, setCurrentRecord] = useState<ScanRecord | null>(null);
  const [isInCollection, setIsInCollection] = useState(false);

  const interstitial = useMemo(
    () =>
      InterstitialAd.createForAdRequest(
        __DEV__
          ? TestIds.INTERSTITIAL
          : "ca-app-pub-3356215401564001/2493103173",
      ),
    [],
  );

  const [interstitialLoaded, setInterstitialLoaded] = useState(false);

  const backAfterAd = useRef(false);

  const checkCollectionAndFavoriteStatus = async (record: ScanRecord) => {
    const [coll, favIds] = await Promise.all([
      getCollection(),
      getFavoriteIds(),
    ]);
    setIsInCollection(coll.some((item) => item.id === record.id));
    setIsFav(favIds.includes(record.id));
  };

  const handleToggleFavorite = async () => {
    if (!currentRecord) return;
    const nextState = !isFav;
    setIsFav(nextState);
    await toggleFavorite(currentRecord.id);
  };

  const handleToggleCollection = async () => {
    if (!currentRecord) return;

    if (isInCollection) {
      await removeFromCollection(currentRecord.id);
      setIsInCollection(false);
    } else {
      await addToCollection(currentRecord);
      setIsInCollection(true);
    }
  };

  const runAnalysis = (img: PendingImage) => {
    setState({ phase: "loading" });

    if (!img.base64) {
      setState({
        phase: "error",
        message:
          "Couldn't read the captured image data. Please try scanning again.",
      });
      return;
    }

    const dataUrl = `data:${img.mimeType};base64,${img.base64}`;
    const backDataUrl = img.backBase64
      ? `data:${img.backMimeType ?? "image/jpeg"};base64,${img.backBase64}`
      : undefined;

    analyzeCoinImage(dataUrl, backDataUrl)
      .then(async (analysis) => {
        setSelectedStars(CONDITION_STARS[analysis.condition] ?? 3);
        setState({ phase: "ready", analysis });

        try {
          const permanentImage = await saveImagePermanently(img.uri);

          const saved = await saveScanRecord({
            imageUri: permanentImage,
            analysis,
          });
          const recordToUse = saved || {
            id: Date.now().toString(),
            imageUri: img.uri,
            analysis,
            createdAt: new Date().toISOString(),
          };
          setCurrentRecord(recordToUse);
          await checkCollectionAndFavoriteStatus(recordToUse);
        } catch (err) {
          console.warn("Failed to save scan to history:", err);
        }
      })
      .catch((error: unknown) => {
        setState({
          phase: "error",
          message:
            error instanceof Error ? error.message : "Something went wrong.",
        });
      });
  };

  useEffect(() => {
    if (recordId) {
      getScanRecordById(recordId)
        .then(async (record) => {
          if (!record) {
            setState({
              phase: "error",
              message:
                "This scan could not be found. It may have been deleted.",
            });
            return;
          }
          setImage({
            uri: record.imageUri,
            base64: null,
            mimeType: "image/jpeg",
          });
          setSelectedStars(CONDITION_STARS[record.analysis.condition] ?? 3);
          setCurrentRecord(record);
          setState({ phase: "ready", analysis: record.analysis });
          await checkCollectionAndFavoriteStatus(record);
        })
        .catch(() => {
          setState({
            phase: "error",
            message: "Something went wrong loading this scan.",
          });
        });
      return;
    }

    const pending = consumePendingImage();
    setImage(pending);

    if (!pending) {
      setState({
        phase: "error",
        message:
          "No image was found. Go back and scan or upload a coin photo first.",
      });
      return;
    }

    runAnalysis(pending);
  }, [recordId]);

  useEffect(() => {
    // Don't load ads when opening an old scan.
    if (recordId) return;

    let isActive = true;

    const unsubscribeLoaded = interstitial.addAdEventListener(
      AdEventType.LOADED,
      () => {
        if (isActive) {
          setInterstitialLoaded(true);
        }
      },
    );

    const unsubscribeClosed = interstitial.addAdEventListener(
      AdEventType.CLOSED,
      () => {
        if (!isActive) return;

        setInterstitialLoaded(false);

        if (backAfterAd.current) {
          backAfterAd.current = false;
          router.back();
        }
      },
    );

    const unsubscribeError = interstitial.addAdEventListener(
      AdEventType.ERROR,
      (error) => {
        console.warn("Interstitial ad error:", error);

        if (!isActive) return;

        setInterstitialLoaded(false);

        if (backAfterAd.current) {
          backAfterAd.current = false;
          router.back();
        }
      },
    );

    // Initialize AdMob and load the ad.
    void initializeAds().then((ready) => {
      if (isActive && ready) {
        interstitial.load();
      }
    });

    return () => {
      isActive = false;
      unsubscribeLoaded();
      unsubscribeClosed();
      unsubscribeError();
    };
  }, [interstitial, recordId, router]);

  // Fresh scans get the full-screen "Identifying" view; opening a saved scan
  // keeps the plain loading state below.
  if (state.phase === "loading" && !recordId) {
    return (
      <AnalyzingView
        frontUri={image?.uri}
        backUri={image?.backUri}
        onClose={() => router.back()}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          hitSlop={10}
          onPress={() => {
            // Don't show an ad for historical scans,
            // loading screens or failed scans.
            if (recordId || state.phase !== "ready" || !interstitialLoaded) {
              router.back();
              return;
            }

            backAfterAd.current = true;

            try {
              void interstitial.show().catch((error) => {
                console.warn("Could not show interstitial:", error);

                if (backAfterAd.current) {
                  backAfterAd.current = false;
                  router.back();
                }
              });
            } catch (error) {
              console.warn("Could not show interstitial:", error);

              backAfterAd.current = false;
              router.back();
            }
          }}
        >
          <Ionicons name="arrow-back" size={24} color="#1B2A4A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Coin Details</Text>
        <View style={styles.headerRightRow}>
          <TouchableOpacity hitSlop={10} onPress={handleToggleFavorite}>
            <Ionicons
              name={isFav ? "heart" : "heart-outline"}
              size={22}
              color={isFav ? "#D6455D" : "#1B2A4A"}
            />
          </TouchableOpacity>
          <TouchableOpacity hitSlop={10}>
            <Ionicons name="share-outline" size={22} color="#1B2A4A" />
          </TouchableOpacity>
        </View>
      </View>

      {state.phase === "loading" && (
        <View style={styles.centerFill}>
          {image?.uri && (
            <Image source={{ uri: image.uri }} style={styles.loadingPreview} />
          )}
          <ActivityIndicator
            size="large"
            color="#C9963B"
            style={{ marginTop: 20 }}
          />
          <Text style={styles.loadingTitle}>Analyzing your coin…</Text>
          <Text style={styles.loadingSubtitle}>
            AI is identifying the coin and estimating its value.
          </Text>
        </View>
      )}

      {state.phase === "error" && (
        <View style={styles.centerFill}>
          <Ionicons name="alert-circle-outline" size={48} color="#C2662A" />
          <Text style={styles.loadingTitle}>Could not analyze this coin</Text>
          <Text style={styles.errorMessage}>{state.message}</Text>
          <View style={styles.errorButtonsRow}>
            {image?.base64 && (
              <TouchableOpacity
                style={styles.retryButton}
                onPress={() => runAnalysis(image)}
              >
                <Text style={styles.retryButtonText}>Try Again</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
            >
              <Text style={styles.backButtonText}>Go Back</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {state.phase === "ready" && (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <ReadyContent
            analysis={state.analysis}
            imageUri={image?.uri}
            selectedStars={selectedStars}
            onSelectStars={setSelectedStars}
            isInCollection={isInCollection}
            onToggleCollection={handleToggleCollection}
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function ReadyContent({
  analysis,
  imageUri,
  selectedStars,
  onSelectStars,
  isInCollection,
  onToggleCollection,
}: {
  analysis: CoinAnalysis;
  imageUri?: string;
  selectedStars: number | null;
  onSelectStars: (n: number) => void;
  isInCollection: boolean;
  onToggleCollection: () => void;
}) {
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);

  const rarityStyle = RARITY_COLORS[analysis.rarity] ?? RARITY_COLORS.Common;
  const selectedCondition =
    selectedStars != null
      ? STAR_CONDITIONS[selectedStars - 1]
      : analysis.condition;

  const details: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    value: string;
  }[] = [
    {
      icon: "flag-outline",
      label: "Country",
      value: `${analysis.country} ${analysis.countryFlagEmoji}`,
    },
    {
      icon: "pricetag-outline",
      label: "Denomination",
      value: analysis.denomination,
    },
    { icon: "calendar-outline", label: "Year", value: analysis.year },
    { icon: "diamond-outline", label: "Material", value: analysis.material },
    { icon: "scale-outline", label: "Weight", value: analysis.weight },
    { icon: "resize-outline", label: "Diameter", value: analysis.diameter },
    { icon: "layers-outline", label: "Thickness", value: analysis.thickness },
    { icon: "shapes-outline", label: "Shape", value: analysis.shape },
    { icon: "business-outline", label: "Mint", value: analysis.mint },
  ];

  return (
    <>
      <View style={styles.card}>
        <View style={styles.heroImageWrap}>
          {imageUri ? (
            <Image
              source={{ uri: imageUri }}
              style={styles.heroImage}
              resizeMode="cover"
            />
          ) : (
            <View style={[styles.heroImage, styles.heroImagePlaceholder]}>
              <Ionicons name="image-outline" size={40} color="#C9C9C9" />
            </View>
          )}
        </View>

        <Text style={styles.coinName}>{analysis.name}</Text>
        <Text style={styles.coinOrigin}>
          {analysis.country} • {analysis.year}
        </Text>

        <View style={[styles.rarityBadge, { backgroundColor: rarityStyle.bg }]}>
          <Ionicons name="star" size={12} color={rarityStyle.color} />
          <Text style={[styles.rarityBadgeText, { color: rarityStyle.color }]}>
            {analysis.rarity} Coin
          </Text>
        </View>

        <Text style={styles.estimatedLabel}>Estimated Value</Text>
        <Text style={styles.estimatedValue}>
          {formatMoney(analysis.currencySymbol, analysis.estimatedValueLow)} –{" "}
          {formatMoney(analysis.currencySymbol, analysis.estimatedValueHigh)}
        </Text>

        <View style={styles.statsRow}>
          <View style={styles.statChip}>
            <Ionicons name="trending-up-outline" size={18} color="#2E9C57" />
            <View>
              <Text style={styles.statLabel}>Rarity</Text>
              <Text style={styles.statValue}>{analysis.rarity}</Text>
            </View>
          </View>
          <View style={styles.statChip}>
            <Ionicons name="bar-chart-outline" size={18} color="#2C7FD6" />
            <View>
              <Text style={styles.statLabel}>Condition</Text>
              <Text style={styles.statValue}>{analysis.condition}</Text>
            </View>
          </View>
        </View>

        <TouchableOpacity
          style={[
            styles.collectionButton,
            isInCollection && styles.collectionButtonActive,
          ]}
          onPress={onToggleCollection}
          activeOpacity={0.8}
        >
          <Ionicons
            name={isInCollection ? "checkmark-circle" : "folder-outline"}
            size={20}
            color={isInCollection ? "#1E8A4C" : "#FFFFFF"}
          />
          <Text
            style={[
              styles.collectionButtonText,
              isInCollection && styles.collectionButtonTextActive,
            ]}
          >
            {isInCollection ? "In Collection" : "Save to Collection"}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="book-outline" size={18} color="#C9963B" />
          <Text style={styles.cardHeaderTitle}>About This Coin</Text>
        </View>
        <Text
          style={styles.bodyText}
          numberOfLines={aboutExpanded ? undefined : 3}
        >
          {analysis.about}
        </Text>
        <TouchableOpacity onPress={() => setAboutExpanded((v) => !v)}>
          <View style={styles.viewMoreRow}>
            <Text style={styles.viewMoreText}>
              {aboutExpanded ? "View Less" : "View More"}
            </Text>
            <Ionicons
              name={aboutExpanded ? "chevron-up" : "chevron-down"}
              size={14}
              color="#C9963B"
            />
          </View>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="shield-checkmark-outline" size={18} color="#C9963B" />
          <Text style={styles.cardHeaderTitle}>Grade Your Coin</Text>
        </View>
        <Text style={styles.gradeSubtitle}>
          How would you rate the condition?
        </Text>
        <View style={styles.starsRow}>
          {[1, 2, 3, 4, 5].map((n) => (
            <TouchableOpacity
              key={n}
              onPress={() => onSelectStars(n)}
              hitSlop={6}
            >
              <Ionicons
                name={
                  selectedStars != null && n <= selectedStars
                    ? "star"
                    : "star-outline"
                }
                size={26}
                color="#C9963B"
                style={{ marginRight: 6 }}
              />
            </TouchableOpacity>
          ))}
        </View>
        {selectedCondition && (
          <View style={styles.conditionPill}>
            <Text style={styles.conditionPillText}>{selectedCondition}</Text>
          </View>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons
            name="information-circle-outline"
            size={18}
            color="#C9963B"
          />
          <Text style={styles.cardHeaderTitle}>Details</Text>
        </View>
        {details.map((row, i) => (
          <View
            key={row.label}
            style={[styles.detailRow, i === 0 && { borderTopWidth: 0 }]}
          >
            <View style={styles.detailLabelRow}>
              <Ionicons name={row.icon} size={16} color="#9A9A9A" />
              <Text style={styles.detailLabel}>{row.label}</Text>
            </View>
            <Text style={styles.detailValue}>{row.value}</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="shield-outline" size={18} color="#C9963B" />
          <Text style={styles.cardHeaderTitle}>Price Guide</Text>
        </View>
        <Text style={styles.gradeSubtitle}>
          Values may vary based on condition and market demand.
        </Text>

        <View style={styles.tableHeaderRow}>
          <Text style={[styles.tableHeaderCell, { flex: 1.3 }]}>Condition</Text>
          <Text style={styles.tableHeaderCell}>Low</Text>
          <Text style={styles.tableHeaderCell}>Average</Text>
          <Text style={styles.tableHeaderCell}>High</Text>
        </View>
        {analysis.priceGuide.map((row) => {
          const isSelected = row.condition === selectedCondition;
          return (
            <View
              key={row.condition}
              style={[styles.tableRow, isSelected && styles.tableRowSelected]}
            >
              <Text
                style={[styles.tableCell, { flex: 1.3, fontWeight: "600" }]}
              >
                {row.condition}
              </Text>
              <Text style={styles.tableCell}>
                {formatMoney(analysis.currencySymbol, row.low)}
              </Text>
              <Text style={styles.tableCell}>
                {formatMoney(analysis.currencySymbol, row.average)}
              </Text>
              <Text style={styles.tableCell}>
                {formatMoney(analysis.currencySymbol, row.high)}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="time-outline" size={18} color="#C9963B" />
          <Text style={styles.cardHeaderTitle}>History</Text>
        </View>
        <Text
          style={styles.bodyText}
          numberOfLines={historyExpanded ? undefined : 3}
        >
          {analysis.history}
        </Text>
        <TouchableOpacity onPress={() => setHistoryExpanded((v) => !v)}>
          <View style={styles.viewMoreRow}>
            <Text style={styles.viewMoreText}>
              {historyExpanded ? "View Less" : "View More"}
            </Text>
            <Ionicons
              name={historyExpanded ? "chevron-up" : "chevron-down"}
              size={14}
              color="#C9963B"
            />
          </View>
        </TouchableOpacity>
      </View>

      <CollectorInsightReward analysis={analysis} />

      <View style={{ height: 24 }} />
    </>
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
  headerTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#1B2A4A",
  },
  headerRightRow: {
    flexDirection: "row",
    gap: 16,
    alignItems: "center",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 8,
  },

  centerFill: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  loadingPreview: {
    width: 140,
    height: 140,
    borderRadius: 70,
  },
  loadingTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1B2A4A",
    marginTop: 16,
    textAlign: "center",
  },
  loadingSubtitle: {
    fontSize: 13,
    color: "#8A8A8A",
    marginTop: 6,
    textAlign: "center",
  },
  errorMessage: {
    fontSize: 13,
    color: "#8A8A8A",
    marginTop: 8,
    textAlign: "center",
    lineHeight: 19,
  },
  errorButtonsRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 20,
  },
  retryButton: {
    backgroundColor: "#1B2A4A",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 13,
  },
  backButton: {
    backgroundColor: "#F0F0F0",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
  },
  backButtonText: {
    color: "#4A4A4A",
    fontWeight: "600",
    fontSize: 13,
  },

  card: {
    backgroundColor: "#FAFAFA",
    borderRadius: 18,
    padding: 16,
    marginTop: 16,
  },
  heroImageWrap: {
    alignItems: "center",
    marginBottom: 12,
  },
  heroImage: {
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: "#EDEDED",
  },
  heroImagePlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  coinName: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1B2A4A",
    textAlign: "center",
  },
  coinOrigin: {
    fontSize: 13,
    color: "#9A9A9A",
    textAlign: "center",
    marginTop: 2,
  },
  rarityBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginTop: 10,
  },
  rarityBadgeText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  estimatedLabel: {
    fontSize: 12,
    color: "#9A9A9A",
    textAlign: "center",
    marginTop: 16,
  },
  estimatedValue: {
    fontSize: 24,
    fontWeight: "700",
    color: "#1E8A4C",
    textAlign: "center",
    marginTop: 2,
  },
  statsRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
  },
  statChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  statLabel: {
    fontSize: 10.5,
    color: "#9A9A9A",
  },
  statValue: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1B2A4A",
    marginTop: 1,
  },

  collectionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#1B2A4A",
    borderRadius: 14,
    paddingVertical: 14,
    marginTop: 16,
  },
  collectionButtonActive: {
    backgroundColor: "#DCF3E4",
    borderWidth: 1,
    borderColor: "#1E8A4C",
  },
  collectionButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  collectionButtonTextActive: {
    color: "#1E8A4C",
  },

  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  cardHeaderTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: "#1B2A4A",
  },
  bodyText: {
    fontSize: 13,
    color: "#5A5A5A",
    lineHeight: 20,
  },
  viewMoreRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    marginTop: 8,
  },
  viewMoreText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#C9963B",
  },

  gradeSubtitle: {
    fontSize: 12,
    color: "#9A9A9A",
    marginBottom: 10,
  },
  starsRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginVertical: 4,
  },
  conditionPill: {
    alignSelf: "center",
    backgroundColor: "#DCF3E4",
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 10,
    marginTop: 8,
  },
  conditionPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#1E8A4C",
  },

  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#EFEFEF",
  },
  detailLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  detailLabel: {
    fontSize: 12.5,
    color: "#7A7A7A",
  },
  detailValue: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#1B2A4A",
  },

  tableHeaderRow: {
    flexDirection: "row",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#EFEFEF",
  },
  tableHeaderCell: {
    flex: 1,
    fontSize: 11,
    fontWeight: "700",
    color: "#9A9A9A",
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F2F2F2",
  },
  tableRowSelected: {
    backgroundColor: "#FBF1DE",
    borderRadius: 8,
  },
  tableCell: {
    flex: 1,
    fontSize: 12,
    color: "#1B2A4A",
  },
});
