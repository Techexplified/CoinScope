import React, { useEffect, useMemo, useRef, useState } from "react";

import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import {
  AdEventType,
  RewardedAd,
  RewardedAdEventType,
  TestIds,
} from "react-native-google-mobile-ads";

import { initializeAds } from "../../lib/adMob";

export default function RewardedAdTestButton() {
  // Keep this test component out of production builds.
  if (!__DEV__) {
    return null;
  }

  return <RewardedAdTestButtonContent />;
}

function RewardedAdTestButtonContent() {
  const rewardedAd = useMemo(
    () => RewardedAd.createForAdRequest(TestIds.REWARDED),
    [],
  );

  const [isLoaded, setIsLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const isMounted = useRef(true);
  const earnedReward = useRef(false);

  useEffect(() => {
    isMounted.current = true;

    const unsubscribeLoaded = rewardedAd.addAdEventListener(
      RewardedAdEventType.LOADED,
      () => {
        if (isMounted.current) {
          setIsLoaded(true);
          setIsLoading(false);
        }
      },
    );

    const unsubscribeEarned = rewardedAd.addAdEventListener(
      RewardedAdEventType.EARNED_REWARD,
      (reward) => {
        earnedReward.current = true;
        console.log("Test reward received:", reward);
      },
    );

    const unsubscribeClosed = rewardedAd.addAdEventListener(
      AdEventType.CLOSED,
      () => {
        if (!isMounted.current) return;

        setIsLoaded(false);

        if (earnedReward.current) {
          earnedReward.current = false;

          Alert.alert(
            "Test reward received!",
            "Your rewarded ad integration is working successfully.",
          );
        }

        // Load another test ad.
        setIsLoading(true);

        try {
          rewardedAd.load();
        } catch (error) {
          console.warn("Could not reload rewarded ad:", error);
          setIsLoading(false);
        }
      },
    );

    const unsubscribeError = rewardedAd.addAdEventListener(
      AdEventType.ERROR,
      (error) => {
        console.warn("Rewarded ad error:", error);

        if (isMounted.current) {
          setIsLoaded(false);
          setIsLoading(false);
        }
      },
    );

    // Initialize AdMob after checking consent.
    void initializeAds().then((ready) => {
      if (!isMounted.current) return;

      if (!ready) {
        setIsLoading(false);
        return;
      }

      rewardedAd.load();
    });

    return () => {
      isMounted.current = false;
      unsubscribeLoaded();
      unsubscribeEarned();
      unsubscribeClosed();
      unsubscribeError();
    };
  }, [rewardedAd]);

  const handleWatchAd = () => {
    if (!isLoaded) {
      // Retry loading if the previous request failed.
      if (!isLoading) {
        setIsLoading(true);

        void initializeAds().then((ready) => {
          if (!isMounted.current) return;

          if (ready) {
            rewardedAd.load();
          } else {
            setIsLoading(false);
          }
        });
      }

      return;
    }

    earnedReward.current = false;
    setIsLoaded(false);
    setIsLoading(true);

    try {
      void rewardedAd.show().catch((error) => {
        console.warn("Could not show rewarded ad:", error);

        if (isMounted.current) {
          setIsLoading(false);
        }
      });
    } catch (error) {
      console.warn("Could not show rewarded ad:", error);
      setIsLoading(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Rewarded Ad Testing</Text>

      <Text style={styles.description}>
        Watch a Google test rewarded ad to verify your ad integration.
      </Text>

      <TouchableOpacity
        style={[styles.button, isLoading && styles.buttonDisabled]}
        onPress={handleWatchAd}
        disabled={isLoading}
        activeOpacity={0.8}
      >
        <Text style={styles.buttonText}>
          {isLoading
            ? "Loading test ad..."
            : isLoaded
              ? "Watch Test Ad"
              : "Retry Loading Test Ad"}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FAFAFA",
    borderRadius: 18,
    padding: 16,
    marginTop: 16,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1B2A4A",
  },
  description: {
    fontSize: 12,
    color: "#777777",
    marginTop: 7,
    lineHeight: 19,
  },
  button: {
    backgroundColor: "#1B2A4A",
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 14,
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
});
