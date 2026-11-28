import { useAppTheme, createAdaptiveStyles, resolveThemeColor as themeColor } from "../../lib/theme";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  AdEventType,
  RewardedAd,
  RewardedAdEventType,
  TestIds,
} from "react-native-google-mobile-ads";
import { CoinAnalysis } from "../../lib/openrouter";
import { initializeAds } from "../../lib/adMob";
import { SERIF } from "./OnboardingShared";

// Create a Rewarded ad unit in AdMob and replace this value before production.
// Do NOT use your Banner or Interstitial ad unit ID here.
const PRODUCTION_REWARDED_AD_UNIT_ID = "ca-app-pub-3356215401564001/8153077245";

type Props = {
  analysis: CoinAnalysis;
};

type CollectorTip = {
  heading: string;
  body: string;
};

function getCollectorTip(analysis: CoinAnalysis): CollectorTip {
  const rarity = (analysis.rarity || "").toLowerCase();
  const condition = (analysis.condition || "").toLowerCase();
  const mint = analysis.mint?.trim() || "not clearly identified";
  const year = analysis.year?.trim() || "not clearly identified";

  if (rarity.includes("rare")) {
    return {
      heading: "Verify the year and mint mark",
      body: `This scan estimates that ${analysis.name} is ${analysis.rarity}. The identified year is ${year}, and the mint is listed as ${mint}. Compare these details with a trusted numismatic catalogue before relying on the rarity estimate.`,
    };
  }

  if (condition === "poor" || condition === "fair") {
    return {
      heading: "Protect the coin's surface",
      body: `The scan estimates this coin's condition as ${analysis.condition}. Handle collectible coins by their edges and avoid cleaning or polishing them. Surface marks and cleaning can affect how collectors assess a coin.`,
    };
  }

  return {
    heading: "Compare like-for-like sales",
    body: `For ${analysis.name} (${year}), compare examples with the same denomination, mint (${mint}) and condition (${analysis.condition}). Completed sale prices are usually more useful than asking prices when researching a coin's value.`,
  };
}

export default function CollectorInsightReward({ analysis }: Props) {
  useAppTheme();
  return <CollectorInsightRewardContent analysis={analysis} />;
}

function CollectorInsightRewardContent({ analysis }: Props) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isShowing, setIsShowing] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [adMessage, setAdMessage] = useState<string | null>(null);
  const isMounted = useRef(true);
  const earnedReward = useRef(false);

  const adUnitId = __DEV__ ? TestIds.REWARDED : PRODUCTION_REWARDED_AD_UNIT_ID;

  const rewardedAd = useMemo(
    () => RewardedAd.createForAdRequest(adUnitId),
    [adUnitId],
  );

  const collectorTip = useMemo(() => getCollectorTip(analysis), [analysis]);

  useEffect(() => {
    isMounted.current = true;

    const unsubscribeLoaded = rewardedAd.addAdEventListener(
      RewardedAdEventType.LOADED,
      () => {
        if (!isMounted.current) return;
        setIsLoaded(true);
        setIsLoading(false);
        setAdMessage(null);
      },
    );

    const unsubscribeEarned = rewardedAd.addAdEventListener(
      RewardedAdEventType.EARNED_REWARD,
      (reward) => {
        earnedReward.current = true;
        console.log("Collector's Insight reward earned:", reward);

        if (isMounted.current) {
          // The reward is granted only from the SDK's earned-reward event.
          setIsUnlocked(true);
          setAdMessage(null);
        }
      },
    );

    const unsubscribeClosed = rewardedAd.addAdEventListener(
      AdEventType.CLOSED,
      () => {
        if (!isMounted.current) return;

        setIsShowing(false);
        setIsLoaded(false);

        // If the user closed early without earning the reward, prepare another ad.
        if (!earnedReward.current) {
          setIsLoading(true);
          rewardedAd.load();
        } else {
          setIsLoading(false);
        }

        earnedReward.current = false;
      },
    );

    const unsubscribeError = rewardedAd.addAdEventListener(
      AdEventType.ERROR,
      (error) => {
        console.warn("Rewarded ad error:", error);

        if (isMounted.current) {
          setIsLoaded(false);
          setIsLoading(false);
          setIsShowing(false);
          setAdMessage("The ad couldn't be loaded. Please try again.");
        }
      },
    );

    void initializeAds().then((ready) => {
      if (!isMounted.current) return;

      if (ready) {
        rewardedAd.load();
      } else {
        setIsLoading(false);
        setAdMessage("Ads are unavailable until consent allows ad requests.");
      }
    });

    return () => {
      isMounted.current = false;
      unsubscribeLoaded();
      unsubscribeEarned();
      unsubscribeClosed();
      unsubscribeError();
    };
  }, [rewardedAd]);

  const handleUnlock = () => {
    if (isUnlocked || isShowing) return;

    if (!isLoaded) {
      if (!isLoading) {
        setIsLoading(true);
        setAdMessage(null);
        rewardedAd.load();
      }
      return;
    }

    earnedReward.current = false;
    setIsShowing(true);

    void rewardedAd.show().catch((error) => {
      console.warn("Could not show rewarded ad:", error);
      if (isMounted.current) {
        setIsShowing(false);
        setIsLoaded(false);
        setIsLoading(false);
        setAdMessage("The ad couldn't be shown. Please try again.");
      }
    });
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.iconWrap}>
          <Ionicons name="sparkles" size={19} color={themeColor("#B17A20", "color")} />
        </View>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>Collector&apos;s Insight</Text>
          <Text style={styles.subtitle}>Unlock a useful tip for this coin</Text>
        </View>
        {isUnlocked && (
          <View style={styles.unlockedBadge}>
            <Ionicons name="checkmark-circle" size={13} color={themeColor("#1E8A4C", "color")} />
            <Text style={styles.unlockedBadgeText}>Unlocked</Text>
          </View>
        )}
      </View>

      {isUnlocked ? (
        <View style={styles.insightContent}>
          <Text style={styles.insightHeading}>{collectorTip.heading}</Text>
          <Text style={styles.insightBody}>{collectorTip.body}</Text>
          <Text style={styles.disclaimer}>
            CoinScope&apos;s image-based identification and value estimates are
            informational only. Verify important details independently.
          </Text>
        </View>
      ) : (
        <>
          <Text style={styles.description}>
            Watch a short video ad to reveal a collector tip tailored to this
            coin&apos;s scan details.
          </Text>

          <TouchableOpacity
            style={[
              styles.button,
              (!isLoaded || isLoading || isShowing) && styles.buttonDisabled,
            ]}
            onPress={handleUnlock}
            disabled={isLoading || isShowing}
            activeOpacity={0.85}
          >
            {isLoading ? (
              <ActivityIndicator size="small" color={themeColor("#FFFFFF", "color")} />
            ) : (
              <Ionicons name="play-circle-outline" size={19} color={themeColor("#FFFFFF", "color")} />
            )}
            <Text style={styles.buttonText}>
              {isLoading
                ? "Loading ad..."
                : isShowing
                  ? "Ad is opening..."
                  : isLoaded
                    ? "Watch Ad to Unlock"
                    : "Try Loading Ad Again"}
            </Text>
          </TouchableOpacity>

          {adMessage ? <Text style={styles.adMessage}>{adMessage}</Text> : null}
        </>
      )}
    </View>
  );
}

const styles = createAdaptiveStyles(StyleSheet.create({
  card: {
    backgroundColor: "#FAF7F2",
    borderColor: "#E6DFD3",
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
    marginTop: 13,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#EFE4D4",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  headerTextWrap: {
    flex: 1,
  },
  title: {
    fontFamily: SERIF,
    color: "#302A24",
    fontSize: 15,
    fontWeight: "700",
  },
  subtitle: {
    fontFamily: SERIF,
    color: "#898176",
    fontSize: 11.5,
    marginTop: 3,
  },
  unlockedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#E5F4E9",
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  unlockedBadgeText: {
    color: "#1E8A4C",
    fontSize: 10.5,
    fontWeight: "700",
  },
  description: {
    fontFamily: SERIF,
    color: "#5F574E",
    fontSize: 12.5,
    lineHeight: 19,
    marginTop: 13,
  },
  button: {
    backgroundColor: "#91603A",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonText: {
    fontFamily: SERIF,
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  adMessage: {
    fontFamily: SERIF,
    color: "#A45B35",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 9,
  },
  insightContent: {
    borderTopWidth: 1,
    borderTopColor: "#E6DFD3",
    marginTop: 13,
    paddingTop: 13,
  },
  insightHeading: {
    fontFamily: SERIF,
    color: "#302A24",
    fontSize: 13.5,
    fontWeight: "700",
    marginBottom: 6,
  },
  insightBody: {
    fontFamily: SERIF,
    color: "#5F574E",
    fontSize: 12.5,
    lineHeight: 19,
  },
  disclaimer: {
    fontFamily: SERIF,
    color: "#91887D",
    fontSize: 10.5,
    lineHeight: 15,
    marginTop: 10,
  },
}));
