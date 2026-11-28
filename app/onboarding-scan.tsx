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
      {/* Soft bronze glow behind the cards (same asset as the launch screen) */}
      <Image
        source={require("../assets/images/splash-glow.png")}
        style={styles.glow}
        resizeMode="contain"
      />

      {/* Front card */}
      <View style={[styles.card, styles.frontCard]}>
        <StarCoin size={108} tone="bronze" />
        <Text style={styles.cardLabel}>Front</Text>
      </View>

      {/* Back card (optional) */}
      <View style={[styles.card, styles.backCard]}>
        <Coin size={108} tone="bronze">
          <Text style={styles.backCoinNumber}>1</Text>
          <Text style={styles.backCoinCaption}>RUPEE</Text>
        </Coin>
        <Text style={styles.cardLabel}>Back</Text>
        <Text style={styles.optionalLabel}>optional</Text>
      </View>

      <RoundBadge size={46} style={styles.syncBadge}>
        <Ionicons name="sync" size={22} color={themeColor("#FFFFFF", "color")} />
      </RoundBadge>
    </FadeIn>
  );
}

export default function OnboardingScanScreen() {
  useAppTheme();
  const router = useRouter();

  return (
    <OnboardingFrame
      illustration={<Illustration />}
      title={"Scan both sides,\nget a sharper match"}
      body="CoinScope asks for the front and back of your coin. Adding the back is optional."
      activeIndex={0}
      buttonLabel="Next"
      onPressButton={() => router.push("/onboarding-collection")}
      onSkip={() => finishOnboarding(router)}
    />
  );
}

const GLOW_SIZE = 460;
const ILLUSTRATION_WIDTH = 320;
const ILLUSTRATION_HEIGHT = 280;

const styles = createAdaptiveStyles(StyleSheet.create({
  illustration: {
    width: ILLUSTRATION_WIDTH,
    height: ILLUSTRATION_HEIGHT,
  },
  glow: {
    position: "absolute",
    width: GLOW_SIZE,
    height: GLOW_SIZE,
    left: (ILLUSTRATION_WIDTH - GLOW_SIZE) / 2,
    top: (ILLUSTRATION_HEIGHT - GLOW_SIZE) / 2,
  },
  card: {
    position: "absolute",
    width: 150,
    paddingTop: 20,
    paddingBottom: 16,
    alignItems: "center",
    backgroundColor: OB_COLORS.card,
    borderRadius: 22,
    shadowColor: "#3B2410",
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  frontCard: {
    left: 6,
    top: 18,
    transform: [{ rotate: "-6deg" }],
  },
  backCard: {
    right: 0,
    top: 34,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: OB_COLORS.brown,
    backgroundColor: "#FBF8F3",
    transform: [{ rotate: "5deg" }],
  },
  cardLabel: {
    fontFamily: SERIF,
    fontSize: 16,
    fontWeight: "700",
    color: OB_COLORS.ink,
    marginTop: 14,
  },
  optionalLabel: {
    fontFamily: SERIF,
    fontSize: 12,
    color: OB_COLORS.muted,
    marginTop: 1,
  },
  backCoinNumber: {
    fontFamily: SERIF,
    fontSize: 34,
    fontWeight: "700",
    color: "#5E3517",
    lineHeight: 38,
  },
  backCoinCaption: {
    fontFamily: SERIF,
    fontSize: 7,
    letterSpacing: 0.5,
    color: "#5E3517",
  },
  syncBadge: {
    bottom: 0,
    alignSelf: "center",
    left: 137,
  },
}));
