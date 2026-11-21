import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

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
        <Ionicons name="sync" size={22} color="#FFFFFF" />
      </RoundBadge>
    </FadeIn>
  );
}

export default function OnboardingScanScreen() {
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

const styles = StyleSheet.create({
  illustration: {
    width: 320,
    height: 280,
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
});
