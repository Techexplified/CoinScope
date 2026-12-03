import {
  useAppTheme,
  createAdaptiveStyles,
  resolveThemeColor as themeColor,
} from "../lib/theme";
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
  useWindowDimensions,
  View,
} from "react-native";

import { hasCompletedOnboarding } from "../lib/onboarding";
import { authorizeHomeRouteForSession } from "../lib/startupFlow";
import { OB_COLORS, SERIF } from "./components/OnboardingShared";

const SPLASH_MIN_DURATION_MS = 2200;

// The mark+text group glides up from the screen center to its final spot.
// (It must START at the exact center to match the native splash.)
const LIFT_FRACTION = 0.08; // of screen height
const MARK_SIZE = 150;
const GROUP_CENTER_BELOW_MARK_CENTER = 56; // visual center of mark+text group

/** "2.0.0" -> "2.0", "2.1.3" -> "2.1.3", "2.0" -> "2.0" */
function formatVersion(raw?: string | null): string | null {
  if (!raw) return null;
  return raw.replace(/^(\d+\.\d+)\.0$/, "$1");
}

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
  const appTheme = useAppTheme();
  const reduceMotion = appTheme.settings.reduceMotion;
  const router = useRouter();
  const appear = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const version = formatVersion(Constants.expoConfig?.version);

  const liftDistance = Math.round(height * LIFT_FRACTION);
  const glowSize = Math.round(width * 1.4);
  const glowCenterY =
    height / 2 - liftDistance + GROUP_CENTER_BELOW_MARK_CENTER;

  useEffect(() => {
    // Wait for saved preferences so the splash never briefly animates when
    // Reduce Motion was enabled on the previous launch.
    if (!appTheme.ready) return;

    if (reduceMotion) {
      appear.stopAnimation();
      lift.stopAnimation();
      appear.setValue(1);
      lift.setValue(1);
      return;
    }

    const animation = Animated.parallel([
      Animated.timing(appear, {
        toValue: 1,
        duration: 700,
        delay: 150,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(lift, {
        toValue: 1,
        duration: 700,
        delay: 150,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [appTheme.ready, appear, lift, reduceMotion]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const [seen] = await Promise.all([
        hasCompletedOnboarding(),
        new Promise((resolve) => setTimeout(resolve, SPLASH_MIN_DURATION_MS)),
      ]);
      if (cancelled) return;
      if (seen) {
        authorizeHomeRouteForSession();
        router.replace("/");
      } else {
        router.replace("/onboarding-scan");
      }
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
      <StatusBar
        barStyle={appTheme.isDark ? "light-content" : "dark-content"}
        backgroundColor={appTheme.palette.background}
      />

      {/* Soft bronze glow behind the logo + wordmark */}
      <Animated.Image
        source={require("../assets/images/splash-glow.png")}
        style={{
          position: "absolute",
          width: glowSize,
          height: glowSize,
          left: (width - glowSize) / 2,
          top: glowCenterY - glowSize / 2,
          opacity: appear,
        }}
      />

      {/* Logo + wordmark. They start with the logo at the exact screen center
          (where the native splash draws it, so the handoff is seamless) and
          then glide up to their final position. */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              {
                translateY: lift.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, -liftDistance],
                }),
              },
            ],
          },
        ]}
      >
        <View style={styles.markWrap}>
          <AppMark />
        </View>

        <Animated.View style={[styles.textBlock, { opacity: appear }]}>
          <Text style={styles.wordmark}>
            <Text style={{ color: OB_COLORS.ink }}>Coin</Text>
            <Text style={{ color: OB_COLORS.brown }}>Scope</Text>
          </Text>
          <Text style={styles.tagline}>
            Scan both sides. Know its story & value.
          </Text>
        </Animated.View>
      </Animated.View>

      <Animated.View
        style={[
          styles.footer,
          { opacity: appear, paddingBottom: insets.bottom + 28 },
        ]}
      >
        <View style={styles.dotsRow}>
          <View style={[styles.dot, { backgroundColor: OB_COLORS.brown }]} />
          <View
            style={[
              styles.dot,
              { backgroundColor: themeColor("#B79C84", "backgroundColor") },
            ]}
          />
          <View
            style={[
              styles.dot,
              { backgroundColor: themeColor("#D9C9B8", "backgroundColor") },
            ]}
          />
        </View>
        {version ? <Text style={styles.version}>Version {version}</Text> : null}
      </Animated.View>
    </View>
  );
}

const styles = createAdaptiveStyles(
  StyleSheet.create({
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
      marginTop: MARK_SIZE / 2 + 36, // half the mark height + gap
      alignItems: "center",
    },
    mark: {
      width: MARK_SIZE,
      height: MARK_SIZE,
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
  }),
);
