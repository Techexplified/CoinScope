import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  BannerAd,
  BannerAdSize,
  TestIds,
} from "react-native-google-mobile-ads";

import { initializeAds } from "../../lib/adMob";

export default function HomeBannerAd() {
  const [adsReady, setAdsReady] = useState(false);

  useEffect(() => {
    let isMounted = true;

    void initializeAds().then((ready) => {
      if (isMounted && ready) {
        setAdsReady(true);
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  // Keep the ad unmounted until setup is complete.
  if (!adsReady) {
    return null;
  }

  return (
    <View style={styles.container}>
      <BannerAd
        unitId={
          __DEV__ ? TestIds.BANNER : "ca-app-pub-3356215401564001/8637713851"
        }
        size={BannerAdSize.BANNER}
        onAdFailedToLoad={(error) => {
          console.warn("Banner ad failed to load:", error);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    marginTop: 18,
    marginBottom: 8,
  },
});
