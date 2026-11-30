import { useAppTheme, createAdaptiveStyles, resolveThemeColor as themeColor, getAppPalette } from "../../lib/theme";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SERIF } from "./OnboardingShared";

// ---------- Theme ----------

const C = {
  get bg() { const p = getAppPalette(); return p.mode === "dark" ? p.background : "#F1ECE4"; },
  get ink() { const p = getAppPalette(); return p.mode === "dark" ? p.text : "#22201C"; },
  get muted() { const p = getAppPalette(); return p.mode === "dark" ? p.muted : "#7D756B"; },
  get brown() { const p = getAppPalette(); return p.mode === "dark" ? p.accent : "#8E5E34"; },
  get brownDark() { const p = getAppPalette(); return p.mode === "dark" ? p.accentStrong : "#91603A"; },
  get card() { const p = getAppPalette(); return p.mode === "dark" ? p.surface : "#FAF7F2"; },
  get cardBorder() { const p = getAppPalette(); return p.mode === "dark" ? p.border : "#E6DFD3"; },
  get track() { const p = getAppPalette(); return p.mode === "dark" ? p.tile : "#E2DBD0"; },
  get green() { const p = getAppPalette(); return p.mode === "dark" ? p.success : "#4E8A6B"; },
};

const COIN_SIZE = 112;

// Soft bronze glow behind the coins. There's no radial-gradient support
// without an extra library, so it's drawn as many very faint ellipses stacked
// from large to small; their alpha adds up toward the centre, which gives a
// smooth falloff with no visible edge.
const GLOW_W = 300;
const GLOW_H = 230;
const GLOW_LAYERS = 22;

function Glow() {
  return (
    <View pointerEvents="none" style={styles.glow}>
      {Array.from({ length: GLOW_LAYERS }).map((_, i) => {
        const t = 1 - i / GLOW_LAYERS; // 1 → ~0
        const w = GLOW_W * t;
        const h = GLOW_H * t;
        return (
          <View
            key={i}
            style={{
              position: "absolute",
              left: (GLOW_W - w) / 2,
              top: (GLOW_H - h) / 2,
              width: w,
              height: h,
              borderRadius: Math.min(w, h) / 2,
              backgroundColor: "rgba(201,150,100,0.011)",
            }}
          />
        );
      })}
    </View>
  );
}

// The model call doesn't report real progress, so the bar and checklist are a
// paced visual: they ease toward ~92% while waiting, and the screen is swapped
// for the results as soon as the analysis finishes.
const PROGRESS_CAP = 92;

type Props = {
  frontUri?: string | null;
  backUri?: string | null;
  onClose: () => void;
};

export default function AnalyzingView({ frontUri, backUri, onClose }: Props) {
  const appTheme = useAppTheme();
  const reduceMotion = appTheme.settings.reduceMotion;
  const hasBack = Boolean(backUri);

  // With Reduce Motion enabled, show a stable progress state instead of a
  // continuously moving progress bar and scanning indicators.
  const [progress, setProgress] = useState(reduceMotion ? 64 : 4);
  const scan = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      setProgress(64);
      return;
    }

    const id = setInterval(() => {
      setProgress((p) => p + (PROGRESS_CAP - p) * 0.035);
    }, 120);
    return () => clearInterval(id);
  }, [reduceMotion]);

  useEffect(() => {
    if (reduceMotion) {
      scan.stopAnimation();
      spin.stopAnimation();
      scan.setValue(0);
      spin.setValue(0);
      return;
    }

    const scanLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(scan, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(scan, {
          toValue: 0,
          duration: 1600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    const spinLoop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 1800,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    scanLoop.start();
    spinLoop.start();
    return () => {
      scanLoop.stop();
      spinLoop.stop();
    };
  }, [reduceMotion, scan, spin]);

  const steps = [
    {
      label: hasBack ? "Coin detected on front & back" : "Coin detected",
      doneAt: 10,
    },
    { label: "Reading country", doneAt: 28 },
    { label: "Reading year", doneAt: 46 },
    { label: "Matching denomination", doneAt: 64 },
    // Never completes here; the screen disappears when the real result lands.
    { label: "Estimating market value", doneAt: 101 },
  ];
  const activeIndex = steps.findIndex((s) => progress < s.doneAt);

  const scanTranslate = scan.interpolate({
    inputRange: [0, 1],
    outputRange: [0, COIN_SIZE - 30],
  });
  const spinRotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StatusBar barStyle={appTheme.isDark ? "light-content" : "dark-content"} backgroundColor={appTheme.palette.background} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.closeButton}
          activeOpacity={0.8}
          onPress={onClose}
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={22} color={C.ink} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Identifying</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.body}>
        {/* Coins + scan line */}
        <View style={styles.coinStage}>
          <Glow />

          <View style={styles.coinsRow}>
            <View style={styles.coinCol}>
              <View style={styles.coinFrame}>
                {frontUri ? (
                  <Image source={{ uri: frontUri }} style={styles.coinImage} />
                ) : null}
              </View>
              <Text style={styles.coinLabel}>Front</Text>
            </View>

            {hasBack && (
              <View style={styles.coinCol}>
                <View style={styles.coinFrame}>
                  <Image
                    source={{ uri: backUri as string }}
                    style={styles.coinImage}
                  />
                </View>
                <Text style={styles.coinLabel}>Back</Text>
              </View>
            )}
          </View>

          {reduceMotion ? (
            <View pointerEvents="none" style={styles.scanBand}>
              <View style={styles.scanLine} />
            </View>
          ) : (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.scanBand,
                { transform: [{ translateY: scanTranslate }] },
              ]}
            >
              <View style={styles.scanLine} />
            </Animated.View>
          )}
        </View>

        {/* Title + progress */}
        <Text style={styles.title}>
          {hasBack ? "Analyzing both sides…" : "Analyzing your coin…"}
        </Text>

        <View style={styles.progressTrack}>
          <View
            style={[styles.progressFill, { width: `${Math.round(progress)}%` }]}
          />
        </View>
        <Text style={styles.progressPercent}>{Math.round(progress)}%</Text>

        {/* Checklist */}
        <View style={styles.card}>
          {steps.map((step, index) => {
            const done = index < activeIndex || activeIndex === -1;
            const active = index === activeIndex;
            return (
              <View key={step.label} style={styles.stepRow}>
                {done ? (
                  <View style={styles.stepDone}>
                    <Ionicons name="checkmark" size={15} color={themeColor("#FFFFFF", "color")} />
                  </View>
                ) : active ? (
                  reduceMotion ? (
                    <View style={styles.stepActive} />
                  ) : (
                    <Animated.View
                      style={[
                        styles.stepActive,
                        { transform: [{ rotate: spinRotate }] },
                      ]}
                    />
                  )
                ) : (
                  <View style={styles.stepPending} />
                )}
                <Text
                  style={[
                    styles.stepText,
                    active && styles.stepTextActive,
                    !done && !active && styles.stepTextPending,
                  ]}
                >
                  {step.label}
                  {active ? "…" : ""}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      <Text style={styles.footer}>This usually takes a few seconds</Text>
    </SafeAreaView>
  );
}

// ---------- Styles ----------

const styles = createAdaptiveStyles(StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: C.bg,
  },

  // Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.cardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontFamily: SERIF,
    fontSize: 17,
    fontWeight: "700",
    color: C.ink,
  },
  headerSpacer: {
    width: 44,
  },

  body: {
    flex: 1,
    paddingHorizontal: 28,
    justifyContent: "center",
  },

  // Coins
  coinStage: {
    alignItems: "center",
    justifyContent: "flex-start",
    marginBottom: 26,
  },
  glow: {
    position: "absolute",
    // Centred on the coins (coin height + label) so it fades out evenly.
    top: COIN_SIZE / 2 + 10 - GLOW_H / 2,
    alignSelf: "center",
    width: GLOW_W,
    height: GLOW_H,
  },
  coinsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "center",
    gap: 12,
  },
  coinCol: {
    alignItems: "center",
  },
  coinFrame: {
    width: COIN_SIZE,
    height: COIN_SIZE,
    borderRadius: COIN_SIZE / 2,
    borderWidth: 3,
    borderColor: "#D9D3CB",
    backgroundColor: "#E7E2DA",
    overflow: "hidden",
    shadowColor: "#4B3A28",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 5,
  },
  coinImage: {
    width: "100%",
    height: "100%",
  },
  coinLabel: {
    fontFamily: SERIF,
    fontSize: 14,
    fontWeight: "700",
    color: C.muted,
    marginTop: 12,
  },
  scanBand: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 30,
    backgroundColor: "rgba(176,134,94,0.2)",
    justifyContent: "center",
  },
  scanLine: {
    height: 3,
    backgroundColor: C.brownDark,
  },

  // Title + progress
  title: {
    fontFamily: SERIF,
    fontSize: 24,
    fontWeight: "700",
    color: C.ink,
    textAlign: "center",
    marginBottom: 16,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: C.track,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 4,
    backgroundColor: C.brownDark,
  },
  progressPercent: {
    alignSelf: "flex-end",
    fontSize: 13,
    fontWeight: "700",
    color: C.brown,
    marginTop: 8,
    marginBottom: 18,
  },

  // Checklist
  card: {
    backgroundColor: C.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.cardBorder,
    paddingVertical: 20,
    paddingHorizontal: 18,
    gap: 17,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  stepDone: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.green,
    alignItems: "center",
    justifyContent: "center",
  },
  stepActive: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: C.brownDark,
  },
  stepPending: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#C9C2B8",
  },
  stepText: {
    fontFamily: SERIF,
    fontSize: 15,
    color: C.ink,
    marginLeft: 12,
  },
  stepTextActive: {
    fontWeight: "700",
    color: C.brownDark,
  },
  stepTextPending: {
    color: C.muted,
  },

  footer: {
    fontFamily: SERIF,
    fontSize: 13,
    color: C.muted,
    textAlign: "center",
    paddingBottom: 22,
  },
}));
