import { useAppTheme, createAdaptiveStyles, resolveThemeColor as themeColor } from "../lib/theme";
import { useRouter } from "expo-router";
import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";

import {
  Coin,
  FadeIn,
  finishOnboarding,
  Ionicons,
  OB_COLORS,
  OnboardingFrame,
  RoundBadge,
  SERIF,
  StarCoin,
} from "./components/OnboardingShared";

function Illustration() {
  return (
    <FadeIn style={styles.illustration}>
      {/* Soft bronze glow behind the coin card (same asset as the launch screen) */}
      <Image
        source={require("../assets/images/splash-glow.png")}
        style={styles.glow}
        resizeMode="contain"
      />

      {/* faint card peeking from behind */}
      <View style={styles.backdropCard} />

      <View style={styles.mainCard}>
        <View style={styles.row}>
          <View style={styles.tile}>
            <StarCoin size={66} tone="bronze" />
          </View>
          <View style={styles.tile}>
            <Coin size={66} tone="silver">
              <Text style={styles.silverNumber}>25</Text>
              <Text style={styles.silverCaption}>CENTS</Text>
            </Coin>
          </View>
        </View>

        <View style={styles.row}>
          <View style={styles.tile}>
            <StarCoin size={66} tone="copper" />
          </View>
          <View style={styles.tile}>
            <Coin size={66} tone="silver">
              <View style={styles.bronzeCenter}>
                <Text style={styles.bronzeNumber}>10</Text>
              </View>
            </Coin>
          </View>
        </View>
      </View>

      <RoundBadge size={54} style={styles.exportBadge}>
        <Ionicons name="swap-vertical" size={26} color={themeColor("#FFFFFF", "color")} />
      </RoundBadge>

      <RoundBadge size={50} style={styles.themeBadge}>
        <Ionicons name="moon" size={22} color={themeColor("#2A1B10", "color")} />
      </RoundBadge>
    </FadeIn>
  );
}

export default function OnboardingCollectionScreen() {
  useAppTheme();
  const router = useRouter();

  return (
    <OnboardingFrame
      illustration={<Illustration />}
      title={"Your collection,\nyours to keep"}
      body="Export or import your coins anytime and switch between light and dark mode."
      activeIndex={1}
      buttonLabel="Get started"
      onPressButton={() => router.push("/onboarding-profile")}
      onSkip={() => finishOnboarding(router)}
    />
  );
}

const GLOW_SIZE = 460;
const ILLUSTRATION_WIDTH = 300;
const ILLUSTRATION_HEIGHT = 284;

const styles = createAdaptiveStyles(StyleSheet.create({
  illustration: {
    width: ILLUSTRATION_WIDTH,
    height: ILLUSTRATION_HEIGHT,
    alignItems: "center",
  },
  glow: {
    position: "absolute",
    width: GLOW_SIZE,
    height: GLOW_SIZE,
    left: (ILLUSTRATION_WIDTH - GLOW_SIZE) / 2,
    top: (ILLUSTRATION_HEIGHT - GLOW_SIZE) / 2,
  },
  backdropCard: {
    position: "absolute",
    top: 8,
    width: 236,
    height: 120,
    borderRadius: 24,
    backgroundColor: "#E7DFD3",
    opacity: 0.85,
  },
  mainCard: {
    position: "absolute",
    top: 24,
    width: 256,
    gap: 10,
    padding: 10,
    borderRadius: 24,
    backgroundColor: OB_COLORS.card,
    borderWidth: 1,
    borderColor: OB_COLORS.cardBorder,
    shadowColor: "#3B2410",
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  row: {
    flexDirection: "row",
    gap: 10,
  },
  tile: {
    flex: 1,
    height: 100,
    borderRadius: 16,
    backgroundColor: OB_COLORS.tile,
    alignItems: "center",
    justifyContent: "center",
  },
  silverNumber: {
    fontFamily: SERIF,
    fontSize: 22,
    fontWeight: "700",
    color: "#5F656B",
    lineHeight: 24,
  },
  silverCaption: {
    fontFamily: SERIF,
    fontSize: 5,
    letterSpacing: 0.4,
    color: "#5F656B",
  },
  bronzeCenter: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#B9784B",
    alignItems: "center",
    justifyContent: "center",
  },
  bronzeNumber: {
    fontFamily: SERIF,
    fontSize: 15,
    fontWeight: "700",
    color: "#5E3517",
  },
  exportBadge: {
    top: 0,
    right: 0,
  },
  // Card bottom edge is at y = 256 (top 24 + height 232); the badge (50px)
  // is centered on that edge, as in the design.
  themeBadge: {
    left: 4,
    top: 231,
  },
}));
