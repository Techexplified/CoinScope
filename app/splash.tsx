import { useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import Constants from "expo-constants";
import React, { useEffect, useRef } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Animated,
  Easing,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { hasCompletedOnboarding } from "../lib/onboarding";
import { OB_COLORS, SERIF } from "./components/OnboardingShared";

const SPLASH_MIN_DURATION_MS = 2200;

// Same artwork the native splash uses (assets/images/splash-icon.png, 150dp),
// so the handoff from native splash to this screen is pixel-identical.
function AppMark() {
  return (
    <Image
      source={require("../assets/images/splash-icon.png")}
      style={styles.mark}
      resizeMode="contain"
    />
  );
}

export default function SplashScreenRoute() {
  const router = useRouter();
  const appear = useRef(new Animated.Value(0)).current;
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version;

  useEffect(() => {
    Animated.timing(appear, {
      toValue: 1,
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [appear]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const [seen] = await Promise.all([
        hasCompletedOnboarding(),
        new Promise((resolve) => setTimeout(resolve, SPLASH_MIN_DURATION_MS)),
      ]);
      if (cancelled) return;
      router.replace(seen ? "/" : "/onboarding-scan");
    })();

    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <View
      style={styles.screen}
      onLayout={() => {
        // Our splash is now drawn; release the native splash.
        SplashScreen.hideAsync().catch(() => {});
      }}
    >
      <StatusBar barStyle="dark-content" backgroundColor={OB_COLORS.bg} />

      {/* The mark is NOT animated and sits at the exact screen center, the same
          spot where the native splash draws it, so the handoff is seamless. */}
      <View style={styles.markWrap} pointerEvents="none">
        <AppMark />
      </View>

      <Animated.View
        style={[
          styles.textBlock,
          {
            opacity: appear,
            transform: [
              {
                translateY: appear.interpolate({
                  inputRange: [0, 1],
                  outputRange: [10, 0],
                }),
              },
            ],
          },
        ]}
      >
        <Text style={styles.wordmark}>
          <Text style={{ color: OB_COLORS.ink }}>Coin</Text>
          <Text style={{ color: OB_COLORS.brown }}>Scope</Text>
        </Text>
        <Text style={styles.tagline}>
          Scan both sides. Know its story & value.
        </Text>
      </Animated.View>

      <Animated.View
        style={[
          styles.footer,
          { opacity: appear, paddingBottom: insets.bottom + 28 },
        ]}
      >
        <View style={styles.dotsRow}>
          <View style={[styles.dot, { backgroundColor: OB_COLORS.brown }]} />
          <View style={[styles.dot, { backgroundColor: "#B79C84" }]} />
          <View style={[styles.dot, { backgroundColor: "#D9C9B8" }]} />
        </View>
        {version ? <Text style={styles.version}>Version {version}</Text> : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: OB_COLORS.bg,
  },
  markWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  textBlock: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "50%",
    marginTop: 75 + 36, // half the mark height + gap
    alignItems: "center",
  },
  mark: {
    width: 150,
    height: 150,
  },
  wordmark: {
    fontFamily: SERIF,
    fontSize: 42,
    fontWeight: "700",
  },
  tagline: {
    fontFamily: SERIF,
    fontSize: 14,
    color: OB_COLORS.muted,
    marginTop: 6,
    textAlign: "center",
    paddingHorizontal: 24,
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
  },
  dotsRow: {
    flexDirection: "row",
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  version: {
    fontFamily: SERIF,
    fontSize: 12,
    color: OB_COLORS.muted,
    marginTop: 26,
  },
});
