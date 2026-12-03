import {
  resolveThemeColor as themeColor,
  getAppPalette,
  createAdaptiveStyles,
  useAppTheme,
} from "../../lib/theme";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { ReactNode, useEffect, useRef } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { markOnboardingCompleted } from "../../lib/onboarding";
import { authorizeHomeRouteForSession } from "../../lib/startupFlow";

// ---------- Theme ----------

export const OB_COLORS = {
  get bg() {
    const p = getAppPalette();
    return p.mode === "dark" ? p.background : "#F1ECE4";
  },
  get ink() {
    const p = getAppPalette();
    return p.mode === "dark" ? p.text : "#22201C";
  },
  get muted() {
    const p = getAppPalette();
    return p.mode === "dark" ? p.muted : "#6F685E";
  },
  get brown() {
    const p = getAppPalette();
    return p.mode === "dark" ? p.accent : "#8E5E34";
  },
  get brownButton() {
    const p = getAppPalette();
    return p.mode === "dark" ? p.accentStrong : "#91603A";
  },
  get card() {
    const p = getAppPalette();
    return p.mode === "dark" ? p.surface : "#FAF7F2";
  },
  get cardBorder() {
    const p = getAppPalette();
    return p.mode === "dark" ? p.border : "#E6DFD3";
  },
  get tile() {
    const p = getAppPalette();
    return p.mode === "dark" ? p.tile : "#E9E3D9";
  },
  get dotInactive() {
    const p = getAppPalette();
    return p.mode === "dark" ? p.offTrack : "#CDBFB0";
  },
};

export const SERIF = Platform.select({
  ios: "Georgia",
  android: "serif",
  default: "serif",
}) as string;

export const SCREEN_WIDTH = Dimensions.get("window").width;

// ---------- Navigation helper ----------

/** Marks onboarding as done and lands on the home screen with a clean stack. */
export async function finishOnboarding(router: ReturnType<typeof useRouter>) {
  await markOnboardingCompleted();
  authorizeHomeRouteForSession();
  if (router.canDismiss()) router.dismissAll();
  router.replace("/");
}

// ---------- Coin illustration ----------

export type CoinTone = "gold" | "bronze" | "silver" | "copper";

const TONES: Record<
  CoinTone,
  { rim: string; face: string; inner: string; ink: string }
> = {
  gold: { rim: "#B8892B", face: "#E3B552", inner: "#EBC472", ink: "#7A5712" },
  bronze: { rim: "#8A5A32", face: "#B9784B", inner: "#C68A5E", ink: "#5E3517" },
  silver: { rim: "#9AA0A6", face: "#D6D9DC", inner: "#E6E8EA", ink: "#6B7177" },
  copper: { rim: "#A24F26", face: "#CF7440", inner: "#DB8855", ink: "#6F300F" },
};

export function Coin({
  size,
  tone,
  children,
}: {
  size: number;
  tone: CoinTone;
  children?: ReactNode;
}) {
  const t = TONES[tone];
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: t.rim,
          alignItems: "center",
          justifyContent: "center",
        },
        styles.coinShadow,
      ]}
    >
      <View
        style={{
          width: size * 0.94,
          height: size * 0.94,
          borderRadius: size,
          backgroundColor: t.face,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* dotted rim */}
        <View
          style={{
            position: "absolute",
            width: size * 0.82,
            height: size * 0.82,
            borderRadius: size,
            borderWidth: 1.2,
            borderStyle: "dotted",
            borderColor: t.ink,
            opacity: 0.45,
          }}
        />
        {/* inner disc */}
        <View
          style={{
            width: size * 0.7,
            height: size * 0.7,
            borderRadius: size,
            backgroundColor: t.inner,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {children}
        </View>
        {/* shine */}
        <View
          style={{
            position: "absolute",
            top: size * 0.1,
            left: size * 0.14,
            width: size * 0.3,
            height: size * 0.16,
            borderRadius: size,
            backgroundColor: themeColor("#FFFFFF", "backgroundColor"),
            opacity: 0.28,
            transform: [{ rotate: "-35deg" }],
          }}
        />
      </View>
    </View>
  );
}

/** Star-emblem coin with a tiny year, used on the "Front" card and in the grid. */
export function StarCoin({
  size,
  tone,
  year = "1985",
}: {
  size: number;
  tone: CoinTone;
  year?: string;
}) {
  const ink = TONES[tone].ink;
  return (
    <Coin size={size} tone={tone}>
      <MaterialCommunityIcons
        name="star-four-points"
        size={size * 0.36}
        color={ink}
      />
      <Text
        style={{
          fontFamily: SERIF,
          fontSize: Math.max(5, size * 0.065),
          color: ink,
          marginTop: size * 0.02,
        }}
      >
        {year}
      </Text>
    </Coin>
  );
}

// ---------- Small UI pieces ----------

export function FadeIn({
  children,
  delay = 0,
  style,
}: {
  children: ReactNode;
  delay?: number;
  style?: ViewStyle;
}) {
  const { settings } = useAppTheme();
  const reduceMotion = settings.reduceMotion;
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      progress.stopAnimation();
      progress.setValue(1);
      return;
    }

    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 520,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delay, progress, reduceMotion]);

  if (reduceMotion) {
    return <View style={style}>{children}</View>;
  }

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [14, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function PageDots({
  count,
  activeIndex,
}: {
  count: number;
  activeIndex: number;
}) {
  return (
    <View style={styles.dotsRow}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.dot,
            i === activeIndex ? styles.dotActive : styles.dotInactive,
          ]}
        />
      ))}
    </View>
  );
}

export function RoundBadge({
  size,
  style,
  children,
}: {
  size: number;
  style?: ViewStyle;
  children: ReactNode;
}) {
  return (
    <View
      style={[
        {
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: OB_COLORS.brown,
          alignItems: "center",
          justifyContent: "center",
          shadowColor: "#000",
          shadowOpacity: 0.18,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 4 },
          elevation: 5,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

// ---------- Shared onboarding page frame ----------

export function OnboardingFrame({
  illustration,
  title,
  body,
  activeIndex,
  pageCount = 2,
  buttonLabel,
  onPressButton,
  onSkip,
}: {
  illustration: ReactNode;
  title: string;
  body: string;
  activeIndex: number;
  pageCount?: number;
  buttonLabel: string;
  onPressButton: () => void;
  onSkip: () => void;
}) {
  const { isDark } = useAppTheme();
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar
        barStyle={isDark ? "light-content" : "dark-content"}
        backgroundColor={OB_COLORS.bg}
      />

      <View style={styles.topRow}>
        <TouchableOpacity hitSlop={12} onPress={onSkip}>
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.illustrationArea}>{illustration}</View>

      <FadeIn delay={150} style={styles.textBlock}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
      </FadeIn>

      <PageDots count={pageCount} activeIndex={activeIndex} />

      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.primaryButton}
        onPress={onPressButton}
      >
        <Text style={styles.primaryButtonText}>{buttonLabel}</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

// Re-exported so screens don't each need their own icon imports.
export { Ionicons, MaterialCommunityIcons };

const styles = createAdaptiveStyles(
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: OB_COLORS.bg,
      paddingHorizontal: 24,
    },
    topRow: {
      height: 44,
      alignItems: "flex-end",
      justifyContent: "center",
    },
    skipText: {
      fontFamily: SERIF,
      fontSize: 15,
      fontWeight: "700",
      color: OB_COLORS.muted,
    },
    illustrationArea: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    textBlock: {
      alignItems: "center",
      paddingHorizontal: 6,
    },
    title: {
      fontFamily: SERIF,
      fontSize: 28,
      lineHeight: 36,
      fontWeight: "700",
      color: OB_COLORS.ink,
      textAlign: "center",
    },
    body: {
      fontFamily: SERIF,
      fontSize: 15,
      lineHeight: 23,
      color: OB_COLORS.muted,
      textAlign: "center",
      marginTop: 14,
    },
    dotsRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      marginTop: 28,
      marginBottom: 22,
    },
    dot: {
      height: 7,
      borderRadius: 4,
    },
    dotActive: {
      width: 26,
      backgroundColor: OB_COLORS.brown,
    },
    dotInactive: {
      width: 7,
      backgroundColor: OB_COLORS.dotInactive,
    },
    primaryButton: {
      height: 58,
      borderRadius: 29,
      backgroundColor: OB_COLORS.brownButton,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 16,
    },
    primaryButtonText: {
      fontFamily: SERIF,
      fontSize: 17,
      fontWeight: "700",
      color: "#FFFFFF",
    },
    coinShadow: {
      shadowColor: "#3B2410",
      shadowOpacity: 0.28,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 5 },
      elevation: 6,
    },
  }),
);

// expo-router treats every file under app/ as a route, so give it a default
// export (same pattern as the other files in app/components).
export default OnboardingFrame;
