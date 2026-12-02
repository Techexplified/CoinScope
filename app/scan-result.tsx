import { useAppTheme, getAppPalette, createAdaptiveStyles, resolveThemeColor as themeColor } from "../lib/theme";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { consumePendingImage, PendingImage } from "../lib/pendingImage";
import { setPendingCoinReport } from "../lib/pendingCoinReport";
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
import { SERIF } from "./components/OnboardingShared";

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

function getRarityColors(rarity: string): { bg: string; color: string } {
  const palette = getAppPalette();
  if (palette.mode === "dark") {
    if (rarity === "Uncommon") return { bg: palette.warningSurface, color: palette.warning };
    if (rarity === "Rare") return { bg: palette.surfaceRaised, color: palette.accent };
    if (rarity === "Very Rare") return { bg: palette.warningSurface, color: palette.warning };
    return { bg: palette.successSurface, color: palette.success };
  }
  if (rarity === "Uncommon") return { bg: "#FBF0D2", color: "#B8860B" };
  if (rarity === "Rare") return { bg: "#E9E1FB", color: "#6C4FCC" };
  if (rarity === "Very Rare") return { bg: "#FBE4D5", color: "#C2662A" };
  return { bg: "#DCF3E4", color: "#1E8A4C" };
}

function formatMoney(symbol: string, amount: number) {
  return `${symbol}${Math.round(amount).toLocaleString("en-IN")}`;
}

export default function ScanResult() {
  const appTheme = useAppTheme();
  const router = useRouter();
  const { recordId } = useLocalSearchParams<{ recordId?: string }>();
  const [image, setImage] = useState<PendingImage | null>(null);
  const [state, setState] = useState<ScreenState>({ phase: "loading" });
  const [isFav, setIsFav] = useState(false);
  const [selectedStars, setSelectedStars] = useState<number | null>(null);
  const [isShareSheetVisible, setIsShareSheetVisible] = useState(false);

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
          const permanentBackImage = img.backUri
            ? await saveImagePermanently(img.backUri)
            : null;

          const saved = await saveScanRecord({
            imageUri: permanentImage,
            analysis,
            imageMimeType: img.mimeType,
            backImageUri: permanentBackImage,
            backImageMimeType: img.backMimeType ?? undefined,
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
      Promise.resolve()
        .then(async () => {
          // The collection is authoritative for saved coins (including records
          // replaced by an import). Recent scans remain a fallback for unsaved coins.
          const record = (await getCollection()).find((item) => item.id === recordId)
            ?? (await getScanRecordById(recordId))
            ?? null;
          if (!record) {
            setState({
              phase: "error",
              message:
                "This scan could not be found. It may have been deleted.",
            });
            return;
          }
          setImage({
            uri: record.imageUri || "",
            base64: null,
            mimeType: record.imageMimeType ?? "image/jpeg",
            backUri: record.backImageUri || null,
            backBase64: null,
            backMimeType: record.backImageMimeType ?? "image/jpeg",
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
      <StatusBar barStyle={appTheme.isDark ? "light-content" : "dark-content"} backgroundColor={appTheme.palette.background} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerIconButton}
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
          <Ionicons name="chevron-back" size={22} color={themeColor("#29241F", "color")} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Coin Details</Text>
        <View style={styles.headerRightRow}>
          <TouchableOpacity
            style={styles.headerIconButton}
            hitSlop={10}
            onPress={handleToggleFavorite}
          >
            <Ionicons
              name={isFav ? "heart" : "heart-outline"}
              size={22}
              color={isFav ? themeColor("#D6455D", "color") : themeColor("#1B2A4A", "color")}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerIconButton}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Share coin"
            onPress={() => setIsShareSheetVisible(true)}
          >
            <Ionicons name="share-social-outline" size={20} color={themeColor("#29241F", "color")} />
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
            color={themeColor("#C9963B", "color")}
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
          <Ionicons name="alert-circle-outline" size={48} color={themeColor("#C2662A", "color")} />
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
            backImageUri={image?.backUri ?? undefined}
            selectedStars={selectedStars}
            onSelectStars={setSelectedStars}
            isInCollection={isInCollection}
            onToggleCollection={handleToggleCollection}
          />
        </ScrollView>
      )}

      <CoinShareSheet
        visible={isShareSheetVisible && state.phase === "ready"}
        analysis={state.phase === "ready" ? state.analysis : null}
        imageUri={image?.uri}
        backImageUri={image?.backUri ?? undefined}
        imageBase64={image?.base64 ?? undefined}
        backImageBase64={image?.backBase64 ?? undefined}
        imageMimeType={image?.mimeType}
        backImageMimeType={image?.backMimeType ?? undefined}
        onClose={() => setIsShareSheetVisible(false)}
      />
    </SafeAreaView>
  );
}

function ReadyContent({
  analysis,
  imageUri,
  backImageUri,
  selectedStars,
  onSelectStars,
  isInCollection,
  onToggleCollection,
}: {
  analysis: CoinAnalysis;
  imageUri?: string;
  backImageUri?: string;
  selectedStars: number | null;
  onSelectStars: (n: number) => void;
  isInCollection: boolean;
  onToggleCollection: () => void;
}) {
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [activeSide, setActiveSide] = useState<"front" | "back">("front");

  const rarityStyle = getRarityColors(analysis.rarity || "Common");
  const selectedCondition =
    selectedStars != null
      ? STAR_CONDITIONS[selectedStars - 1]
      : analysis.condition;
  const hasBackImage = Boolean(backImageUri);
  const displayedImageUri =
    activeSide === "back" && backImageUri ? backImageUri : imageUri;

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

  const quickFacts: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    value: string;
  }[] = [
    { icon: "star-outline", label: "Rarity", value: analysis.rarity },
    {
      icon: "shield-checkmark-outline",
      label: "Condition",
      value: analysis.condition,
    },
    {
      icon: "pricetag-outline",
      label: "Denomination",
      value: analysis.denomination,
    },
  ];

  return (
    <>
      {/* Coin image and identification */}
      <View style={styles.heroSection}>
        <View style={styles.coinViewer}>
          {displayedImageUri ? (
            <Image
              source={{ uri: displayedImageUri }}
              style={styles.coinPhoto}
              resizeMode="contain"
            />
          ) : (
            <View style={[styles.coinPhoto, styles.heroImagePlaceholder]}>
              <Ionicons name="image-outline" size={40} color={themeColor("#9F988E", "color")} />
            </View>
          )}

          {hasBackImage && (
            <TouchableOpacity
              style={styles.sidePreview}
              activeOpacity={0.8}
              onPress={() =>
                setActiveSide(activeSide === "front" ? "back" : "front")
              }
            >
              <Image
                source={{
                  uri:
                    activeSide === "front" ? backImageUri! : imageUri!,
                }}
                style={styles.sidePreviewImage}
                resizeMode="cover"
              />
              <Text style={styles.sidePreviewLabel}>
                {activeSide === "front" ? "Back" : "Front"}
              </Text>
            </TouchableOpacity>
          )}

          {hasBackImage && (
            <View style={styles.sideTabs}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveSide("front")}
                style={[
                  styles.sideTab,
                  activeSide === "front" && styles.sideTabActive,
                ]}
              >
                <Text
                  style={[
                    styles.sideTabText,
                    activeSide === "front" && styles.sideTabTextActive,
                  ]}
                >
                  Front
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveSide("back")}
                style={[
                  styles.sideTab,
                  activeSide === "back" && styles.sideTabActive,
                ]}
              >
                <Text
                  style={[
                    styles.sideTabText,
                    activeSide === "back" && styles.sideTabTextActive,
                  ]}
                >
                  Back
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <Text style={styles.coinName}>{analysis.name}</Text>
        <Text style={styles.coinOrigin}>
          {analysis.country} · {analysis.year} · {analysis.material}
        </Text>
        <View style={styles.heroBadgeRow}>
          <View
            style={[styles.rarityBadge, { backgroundColor: rarityStyle.bg }]}
          >
            <Ionicons name="star" size={11} color={rarityStyle.color} />
            <Text style={[styles.rarityBadgeText, { color: rarityStyle.color }]}>
              {analysis.rarity} coin
            </Text>
          </View>
        </View>
      </View>

      {/* Estimated value */}
      <View style={styles.estimatedCard}>
        <View style={styles.estimatedTopRow}>
          <Text style={styles.estimatedLabel}>Estimated value</Text>
          <View style={[styles.rarityTag, { backgroundColor: rarityStyle.bg }]}>
            <Text style={[styles.rarityTagText, { color: rarityStyle.color }]}>
              {analysis.rarity}
            </Text>
          </View>
        </View>
        <Text style={styles.estimatedValue}>
          {formatMoney(analysis.currencySymbol, analysis.estimatedValueLow)} –{" "}
          {formatMoney(analysis.currencySymbol, analysis.estimatedValueHigh)}
        </Text>
        <Text style={styles.estimatedCondition}>
          For condition: {selectedCondition ?? analysis.condition}
        </Text>
      </View>

      {/* Quick facts */}
      <View style={styles.quickFactsRow}>
        {quickFacts.map((item) => (
          <View key={item.label} style={styles.quickFactCard}>
            <Ionicons name={item.icon} size={17} color={themeColor("#94602F", "color")} />
            <Text style={styles.quickFactValue} numberOfLines={1}>
              {item.value}
            </Text>
            <Text style={styles.quickFactLabel}>{item.label}</Text>
          </View>
        ))}
      </View>

      <TouchableOpacity
        style={[
          styles.collectionButton,
          isInCollection && styles.collectionButtonActive,
        ]}
        onPress={onToggleCollection}
        activeOpacity={0.82}
      >
        <Ionicons
          name={isInCollection ? "checkmark-circle" : "add"}
          size={19}
          color={isInCollection ? themeColor("#3D7958", "color") : themeColor("#FFFFFF", "color")}
        />
        <Text
          style={[
            styles.collectionButtonText,
            isInCollection && styles.collectionButtonTextActive,
          ]}
        >
          {isInCollection ? "Added to collection" : "Add to collection"}
        </Text>
      </TouchableOpacity>

      {/* Price guide */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="pricetag-outline" size={17} color={themeColor("#94602F", "color")} />
          <Text style={styles.cardHeaderTitle}>Price by condition</Text>
        </View>
        <Text style={styles.sectionDescription}>
          Values may vary based on condition and market demand.
        </Text>
        <View style={styles.priceTable}>
          <View style={[styles.tableHeaderRow, styles.priceTableHeader]}>
            <Text style={[styles.tableHeaderCell, styles.conditionColumn]}>
              Condition
            </Text>
            <Text style={styles.tableHeaderCell}>Low</Text>
            <Text style={styles.tableHeaderCell}>Average</Text>
            <Text style={styles.tableHeaderCell}>High</Text>
          </View>
          {analysis.priceGuide.map((row) => {
            const isSelected = row.condition === selectedCondition;
            return (
              <View
                key={row.condition}
                style={[
                  styles.tableRow,
                  isSelected && styles.tableRowSelected,
                ]}
              >
                <Text
                  style={[
                    styles.tableCell,
                    styles.conditionColumn,
                    styles.priceConditionText,
                    isSelected && styles.priceSelectedText,
                  ]}
                  numberOfLines={1}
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
      </View>

      {/* About this coin */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="book-outline" size={17} color={themeColor("#94602F", "color")} />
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
              {aboutExpanded ? "Read less" : "Read more"}
            </Text>
            <Ionicons
              name={aboutExpanded ? "chevron-up" : "chevron-down"}
              size={14}
              color={themeColor("#94602F", "color")}
            />
          </View>
        </TouchableOpacity>
      </View>

      {/* Grade your coin */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="shield-checkmark-outline" size={17} color={themeColor("#94602F", "color")} />
          <Text style={styles.cardHeaderTitle}>Grade Your Coin</Text>
        </View>
        <Text style={styles.sectionDescription}>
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
                size={28}
                color={themeColor("#BD8B3D", "color")}
                style={{ marginHorizontal: 3 }}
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

      {/* Coin specifications */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons
            name="list-outline"
            size={17}
            color={themeColor("#94602F", "color")}
          />
          <Text style={styles.cardHeaderTitle}>Specifications</Text>
        </View>
        <View style={styles.specificationsBox}>
          {details.map((row, i) => (
            <View
              key={row.label}
              style={[
                styles.detailRow,
                i === 0 && { borderTopWidth: 0 },
              ]}
            >
              <View style={styles.detailLabelRow}>
                <Ionicons name={row.icon} size={15} color={themeColor("#9B9185", "color")} />
                <Text style={styles.detailLabel}>{row.label}</Text>
              </View>
              <Text style={styles.detailValue}>{row.value}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* History */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="time-outline" size={17} color={themeColor("#94602F", "color")} />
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
              {historyExpanded ? "Read less" : "Read more"}
            </Text>
            <Ionicons
              name={historyExpanded ? "chevron-up" : "chevron-down"}
              size={14}
              color={themeColor("#94602F", "color")}
            />
          </View>
        </TouchableOpacity>
      </View>

      {/* Collector's Insight remains available below the coin history. */}
      <CollectorInsightReward analysis={analysis} />
      <View style={{ height: 24 }} />
    </>
  );
}


type CoinShareSheetProps = {
  visible: boolean;
  analysis: CoinAnalysis | null;
  imageUri?: string;
  backImageUri?: string;
  imageBase64?: string;
  backImageBase64?: string;
  imageMimeType?: string;
  backImageMimeType?: string;
  onClose: () => void;
};

function buildCoinSummaryTable(analysis: CoinAnalysis) {
  const valueRange = `${formatMoney(analysis.currencySymbol, analysis.estimatedValueLow)} – ${formatMoney(analysis.currencySymbol, analysis.estimatedValueHigh)}`;
  const clean = (value: string | number) =>
    String(value ?? "Not available").replace(/[\t\r\n]+/g, " ").trim();
  const rows: string[] = [
    "COINSCOPE COIN DETAILS\tVALUE",
    `Coin name\t${clean(analysis.name)}`,
    `Country\t${clean(`${analysis.country} ${analysis.countryFlagEmoji}`)}`,
    `Year\t${clean(analysis.year)}`,
    `Denomination\t${clean(analysis.denomination)}`,
    `Material\t${clean(analysis.material)}`,
    `Weight\t${clean(analysis.weight)}`,
    `Diameter\t${clean(analysis.diameter)}`,
    `Thickness\t${clean(analysis.thickness)}`,
    `Shape\t${clean(analysis.shape)}`,
    `Mint\t${clean(analysis.mint)}`,
    `Rarity\t${clean(analysis.rarity)}`,
    `Condition\t${clean(analysis.condition)}`,
    `Estimated value\t${clean(valueRange)}`,
    `About this coin\t${clean(analysis.about)}`,
    `History\t${clean(analysis.history)}`,
    "",
    "PRICE GUIDE",
    "Condition\tLow\tAverage\tHigh",
    ...analysis.priceGuide.map(
      (row) =>
        `${clean(row.condition)}\t${formatMoney(analysis.currencySymbol, row.low)}\t${formatMoney(analysis.currencySymbol, row.average)}\t${formatMoney(analysis.currencySymbol, row.high)}`,
    ),
  ];

  return rows.join("\n");
}

function CoinShareSheet({
  visible,
  analysis,
  imageUri,
  backImageUri,
  imageBase64,
  backImageBase64,
  imageMimeType,
  backImageMimeType,
  onClose,
}: CoinShareSheetProps) {
  const router = useRouter();
  if (!analysis) return null;

  const valueRange = `${formatMoney(analysis.currencySymbol, analysis.estimatedValueLow)} – ${formatMoney(analysis.currencySymbol, analysis.estimatedValueHigh)}`;
  const summary = `${analysis.name} · ${analysis.country} · ${analysis.year}\nEstimated value: ${valueRange}\nCondition: ${analysis.condition}\nMaterial: ${analysis.material}`;
  const fullReport = buildCoinSummaryTable(analysis);

  const shareText = async (message: string, title: string) => {
    try {
      await Share.share({ message, title });
    } catch (error) {
      console.warn('Unable to share coin details:', error);
      Alert.alert('Unable to share', 'Please try again.');
    }
  };

  const copyCoinSummary = async () => {
    try {
      await Clipboard.setStringAsync(buildCoinSummaryTable(analysis));
      onClose();
      Alert.alert(
        "Coin details copied",
        "All coin details and the price guide have been copied as a tabular text table.",
      );
    } catch (error) {
      console.warn("Unable to copy coin details:", error);
      Alert.alert("Unable to copy", "Please try again.");
    }
  };

  const openPdfReport = () => {
    setPendingCoinReport({
      analysis,
      frontImageUri: imageUri,
      backImageUri,
      frontBase64: imageBase64,
      backBase64: backImageBase64,
      frontMimeType: imageMimeType,
      backMimeType: backImageMimeType,
    });
    onClose();
    router.push("/coin-report");
  };

  const openExternalApp = async (url: string, appName: string) => {
    try {
      // Open the URL directly instead of calling canOpenURL first. This avoids
      // Android package-visibility restrictions for SMS and mail URL schemes.
      await Linking.openURL(url);
    } catch (error) {
      console.warn(`Unable to open ${appName}:`, error);
      Alert.alert(`${appName} unavailable`, `No ${appName} app could open this action.`);
    }
  };

  const openMessages = () => {
    const separator = Platform.OS === 'ios' ? '&' : '?';
    void openExternalApp(`sms:${separator}body=${encodeURIComponent(summary)}`, 'Messages');
  };

  const openEmail = () => {
    const subject = encodeURIComponent(`Coin details: ${analysis.name}`);
    const body = encodeURIComponent(summary);
    void openExternalApp(`mailto:?subject=${subject}&body=${body}`, 'Email');
  };

  const quickActions: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
  }[] = [
    { label: 'Messages', icon: 'call-outline', onPress: openMessages },
    { label: 'Email', icon: 'mail-outline', onPress: openEmail },
    {
      label: 'Drive',
      icon: 'folder-outline',
      onPress: () => void shareText(fullReport, `Coin report: ${analysis.name}`),
    },
    {
      label: 'More',
      icon: 'ellipsis-vertical',
      onPress: () => void shareText(summary, `Share ${analysis.name}`),
    },
  ];

  const contentActions: {
    title: string;
    subtitle: string;
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
  }[] = [
    {
      title: 'Copy coin summary',
      subtitle: 'All coin details in a table format',
      icon: 'document-outline',
      onPress: () => void copyCoinSummary(),
    },
    {
      title: 'Share coin card',
      subtitle: 'Coin name, condition and estimated value',
      icon: 'image-outline',
      onPress: () => void shareText(summary, `Coin card: ${analysis.name}`),
    },
    {
      title: 'Share PDF report',
      subtitle: 'View and share a formatted PDF report',
      icon: 'download-outline',
      onPress: () => openPdfReport(),
    },
  ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.shareModalRoot}>
        <Pressable
          style={styles.shareBackdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close share menu"
        />
        <View style={styles.shareSheet}>
          <View style={styles.shareHandle} />
          <Text style={styles.shareSheetTitle}>Share coin</Text>

          <View style={styles.sharePreviewCard}>
            {imageUri ? (
              <Image
                source={{ uri: imageUri }}
                style={styles.sharePreviewImage}
                resizeMode="cover"
              />
            ) : (
              <View style={[styles.sharePreviewImage, styles.sharePreviewFallback]}>
                <Ionicons name="disc-outline" size={25} color={themeColor("#8F928C", "color")} />
              </View>
            )}
            <View style={styles.sharePreviewTextWrap}>
              <Text style={styles.sharePreviewTitle} numberOfLines={1}>
                {analysis.name} · {analysis.country} · {analysis.year}
              </Text>
              <Text style={styles.sharePreviewSubtitle} numberOfLines={1}>
                Est. {valueRange} · {analysis.condition}
              </Text>
            </View>
          </View>

          <View style={styles.shareQuickActionsRow}>
            {quickActions.map((action) => (
              <TouchableOpacity
                key={action.label}
                style={styles.shareQuickAction}
                activeOpacity={0.75}
                onPress={action.onPress}
              >
                <View style={styles.shareQuickIconCircle}>
                  <Ionicons name={action.icon} size={21} color={themeColor("#29241F", "color")} />
                </View>
                <Text style={styles.shareQuickLabel}>{action.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.shareDivider} />

          {contentActions.map((action) => (
            <TouchableOpacity
              key={action.title}
              style={styles.shareContentAction}
              activeOpacity={0.75}
              onPress={action.onPress}
            >
              <View style={styles.shareContentIconBox}>
                <Ionicons name={action.icon} size={21} color={themeColor("#94602F", "color")} />
              </View>
              <View style={styles.shareContentTextWrap}>
                <Text style={styles.shareContentTitle}>{action.title}</Text>
                <Text style={styles.shareContentSubtitle}>{action.subtitle}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const styles = createAdaptiveStyles(StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F1ECE4",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 5,
    paddingBottom: 8,
  },
  headerTitle: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: "700",
    color: "#29241F",
  },
  headerIconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#FAF7F2",
    borderWidth: 1,
    borderColor: "#E6DFD3",
    alignItems: "center",
    justifyContent: "center",
  },
  headerRightRow: {
    flexDirection: "row",
    gap: 9,
    alignItems: "center",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingBottom: 16,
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
    fontFamily: SERIF,
    fontSize: 17,
    fontWeight: "700",
    color: "#29241F",
    marginTop: 16,
    textAlign: "center",
  },
  loadingSubtitle: {
    fontFamily: SERIF,
    fontSize: 13,
    color: "#81796F",
    marginTop: 6,
    textAlign: "center",
  },
  errorMessage: {
    fontFamily: SERIF,
    fontSize: 13,
    color: "#81796F",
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
    backgroundColor: "#91603A",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  retryButtonText: {
    fontFamily: SERIF,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 13,
  },
  backButton: {
    backgroundColor: "#E8E2D9",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  backButtonText: {
    fontFamily: SERIF,
    color: "#51483E",
    fontWeight: "700",
    fontSize: 13,
  },

  shareModalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  shareBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.52)",
  },
  shareSheet: {
    backgroundColor: "#F1ECE4",
    borderTopLeftRadius: 27,
    borderTopRightRadius: 27,
    borderWidth: 1,
    borderColor: "#D9D0C3",
    paddingTop: 12,
    paddingHorizontal: 25,
    paddingBottom: Platform.OS === "ios" ? 30 : 20,
  },
  shareHandle: {
    alignSelf: "center",
    width: 43,
    height: 5,
    borderRadius: 4,
    backgroundColor: "#B3AEA6",
    marginBottom: 23,
  },
  shareSheetTitle: {
    fontFamily: SERIF,
    fontSize: 21,
    fontWeight: "700",
    color: "#29241F",
    marginBottom: 11,
  },
  sharePreviewCard: {
    minHeight: 80,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FCFAF6",
    borderWidth: 1,
    borderColor: "#DDD4C7",
    borderRadius: 20,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  sharePreviewImage: {
    width: 49,
    height: 49,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: "#C9C5BC",
    backgroundColor: "#D9D8D2",
  },
  sharePreviewFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  sharePreviewTextWrap: {
    flex: 1,
    minWidth: 0,
    marginLeft: 13,
  },
  sharePreviewTitle: {
    fontFamily: SERIF,
    fontSize: 15,
    fontWeight: "700",
    color: "#302A24",
  },
  sharePreviewSubtitle: {
    fontFamily: SERIF,
    fontSize: 13,
    fontWeight: "600",
    color: "#94602F",
    marginTop: 4,
  },
  shareQuickActionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 19,
    marginBottom: 17,
    paddingHorizontal: 2,
  },
  shareQuickAction: {
    flex: 1,
    alignItems: "center",
  },
  shareQuickIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#E9E4DB",
    borderWidth: 1,
    borderColor: "#DAD1C4",
    alignItems: "center",
    justifyContent: "center",
  },
  shareQuickLabel: {
    fontFamily: SERIF,
    color: "#766E64",
    fontSize: 12,
    marginTop: 6,
  },
  shareDivider: {
    height: 1,
    backgroundColor: "#DAD1C4",
    marginBottom: 7,
  },
  shareContentAction: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 64,
    paddingVertical: 7,
  },
  shareContentIconBox: {
    width: 49,
    height: 49,
    borderRadius: 15,
    backgroundColor: "#E9E4DB",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  shareContentTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  shareContentTitle: {
    fontFamily: SERIF,
    fontSize: 15.5,
    fontWeight: "700",
    color: "#302A24",
  },
  shareContentSubtitle: {
    fontFamily: SERIF,
    fontSize: 12.5,
    color: "#766E64",
    marginTop: 3,
  },

  heroSection: {
    marginTop: 4,
    alignItems: "center",
  },
  coinViewer: {
    height: 218,
    width: "100%",
    backgroundColor: "#E8E3DA",
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    position: "relative",
    paddingBottom: 15,
  },
  coinPhoto: {
    width: 158,
    height: 158,
    borderRadius: 79,
    backgroundColor: "#D8D2C8",
    borderWidth: 3,
    borderColor: "#C5BFB4",
  },
  heroImagePlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  sidePreview: {
    position: "absolute",
    right: 10,
    top: 10,
    width: 48,
    minHeight: 57,
    padding: 4,
    borderRadius: 12,
    backgroundColor: "#FAF7F2",
    borderWidth: 1,
    borderColor: "#DCD4C8",
    alignItems: "center",
  },
  sidePreviewImage: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#D8D2C8",
  },
  sidePreviewLabel: {
    fontFamily: SERIF,
    fontSize: 9,
    color: "#5F574D",
    marginTop: 2,
  },
  sideTabs: {
    position: "absolute",
    bottom: 9,
    alignSelf: "center",
    flexDirection: "row",
    backgroundColor: "#FAF7F2",
    borderRadius: 18,
    padding: 3,
    borderWidth: 1,
    borderColor: "#DED6CA",
    width: 142,
  },
  sideTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 5,
    borderRadius: 15,
  },
  sideTabActive: {
    backgroundColor: "#91603A",
  },
  sideTabText: {
    fontFamily: SERIF,
    fontSize: 11,
    color: "#746B60",
    fontWeight: "600",
  },
  sideTabTextActive: {
    color: "#FFFFFF",
  },
  coinName: {
    fontFamily: SERIF,
    fontSize: 23,
    fontWeight: "700",
    color: "#29241F",
    textAlign: "center",
    marginTop: 12,
  },
  coinOrigin: {
    fontFamily: SERIF,
    fontSize: 12,
    color: "#7D756B",
    textAlign: "center",
    marginTop: 3,
  },
  heroBadgeRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 8,
  },
  rarityBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  rarityBadgeText: {
    fontFamily: SERIF,
    fontSize: 10.5,
    fontWeight: "700",
    textTransform: "capitalize",
  },

  estimatedCard: {
    backgroundColor: "#DDE1DD",
    borderRadius: 19,
    paddingHorizontal: 15,
    paddingVertical: 13,
    marginTop: 13,
  },
  estimatedTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  estimatedLabel: {
    fontFamily: SERIF,
    fontSize: 11.5,
    color: "#6F756F",
  },
  rarityTag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  rarityTagText: {
    fontFamily: SERIF,
    fontSize: 10,
    fontWeight: "700",
  },
  estimatedValue: {
    fontFamily: SERIF,
    fontSize: 23,
    fontWeight: "700",
    color: "#8D542B",
    marginTop: 3,
  },
  estimatedCondition: {
    fontFamily: SERIF,
    fontSize: 10.5,
    color: "#6F756F",
    marginTop: 2,
  },
  quickFactsRow: {
    flexDirection: "row",
    gap: 7,
    marginTop: 10,
  },
  quickFactCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 65,
    backgroundColor: "#FAF7F2",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E4DCD0",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
    paddingVertical: 7,
  },
  quickFactValue: {
    fontFamily: SERIF,
    fontSize: 11.5,
    fontWeight: "700",
    color: "#342D26",
    marginTop: 4,
    maxWidth: "100%",
  },
  quickFactLabel: {
    fontFamily: SERIF,
    fontSize: 9.5,
    color: "#8A8176",
    marginTop: 1,
  },
  collectionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#91603A",
    borderRadius: 24,
    paddingVertical: 14,
    marginTop: 10,
  },
  collectionButtonActive: {
    backgroundColor: "#E1EEE4",
    borderWidth: 1,
    borderColor: "#9AB9A2",
  },
  collectionButtonText: {
    fontFamily: SERIF,
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  collectionButtonTextActive: {
    color: "#3D7958",
  },

  card: {
    backgroundColor: "#FAF7F2",
    borderColor: "#E6DFD3",
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
    marginTop: 13,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  cardHeaderTitle: {
    fontFamily: SERIF,
    fontSize: 15,
    fontWeight: "700",
    color: "#302A24",
  },
  sectionDescription: {
    fontFamily: SERIF,
    fontSize: 11.5,
    color: "#898176",
    lineHeight: 16,
    marginBottom: 8,
  },
  bodyText: {
    fontFamily: SERIF,
    fontSize: 13,
    color: "#5F574E",
    lineHeight: 20,
  },
  viewMoreRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 8,
  },
  viewMoreText: {
    fontFamily: SERIF,
    fontSize: 12,
    fontWeight: "700",
    color: "#91603A",
  },

  priceTable: {
    borderWidth: 1,
    borderColor: "#E1D9CD",
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#FCFAF6",
  },
  tableHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 9,
    paddingHorizontal: 7,
  },
  priceTableHeader: {
    backgroundColor: "#F1ECE4",
    borderBottomWidth: 1,
    borderBottomColor: "#E1D9CD",
  },
  tableHeaderCell: {
    flex: 1,
    fontFamily: SERIF,
    fontSize: 9.5,
    fontWeight: "700",
    color: "#8A8176",
    textAlign: "right",
  },
  conditionColumn: {
    flex: 1.28,
    textAlign: "left",
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#EEE8DF",
  },
  tableRowSelected: {
    backgroundColor: "#EFE5D8",
  },
  tableCell: {
    flex: 1,
    fontFamily: SERIF,
    fontSize: 9.5,
    color: "#39332C",
    textAlign: "right",
  },
  priceConditionText: {
    fontWeight: "600",
  },
  priceSelectedText: {
    color: "#8D542B",
    fontWeight: "700",
  },

  starsRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginVertical: 5,
  },
  conditionPill: {
    alignSelf: "center",
    backgroundColor: "#E1EEE4",
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 14,
    marginTop: 5,
  },
  conditionPillText: {
    fontFamily: SERIF,
    fontSize: 11.5,
    fontWeight: "700",
    color: "#477657",
  },

  specificationsBox: {
    borderWidth: 1,
    borderColor: "#E1D9CD",
    borderRadius: 14,
    backgroundColor: "#FCFAF6",
    paddingHorizontal: 10,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#EAE3D9",
    gap: 10,
  },
  detailLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  detailLabel: {
    fontFamily: SERIF,
    fontSize: 11.5,
    color: "#7D756B",
  },
  detailValue: {
    fontFamily: SERIF,
    fontSize: 11.5,
    fontWeight: "700",
    color: "#342D26",
    textAlign: "right",
    flexShrink: 1,
  },
}));
