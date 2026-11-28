import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  DEFAULT_APPEARANCE_SETTINGS,
  getAppearanceSettings,
  getEffectiveAppearanceTheme,
  saveAppearanceSettings,
} from "../lib/appearance";
import type { AppearanceSettings, AppearanceTheme } from "../lib/appearance";
import { SERIF } from "./components/OnboardingShared";

type Palette = {
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  card: string;
  border: string;
  tile: string;
  divider: string;
  offTrack: string;
  note: string;
};

const PALETTES: Record<"light" | "dark", Palette> = {
  light: {
    bg: "#F1ECE4",
    ink: "#25211D",
    muted: "#756D63",
    accent: "#936039",
    card: "#FBF9F5",
    border: "#DDD4C8",
    tile: "#EAE3D9",
    divider: "#DED5CA",
    offTrack: "#DCD5CA",
    note: "#EAE2D6",
  },
  dark: {
    bg: "#101512",
    ink: "#EEE9E0",
    muted: "#A4AAA4",
    accent: "#CD925B",
    card: "#1A211E",
    border: "#34413A",
    tile: "#242C27",
    divider: "#334039",
    offTrack: "#3B463F",
    note: "#202923",
  },
};

function ThemePreview({
  theme,
  selected,
  palette,
  onPress,
}: {
  theme: AppearanceTheme;
  selected: boolean;
  palette: Palette;
  onPress: () => void;
}) {
  const isDark = theme === "dark";
  const previewBg = isDark ? "#101512" : "#F5F1EA";
  const previewCard = isDark ? "#252E29" : "#E3E7E4";
  const rowBg = isDark ? "#1B221F" : "#FFFFFF";
  const isSystem = theme === "system";

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${theme[0].toUpperCase()}${theme.slice(1)} theme`}
      onPress={onPress}
      style={[
        styles.themeOption,
        {
          backgroundColor: palette.card,
          borderColor: selected ? palette.accent : palette.border,
          borderWidth: selected ? 2 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.previewFrame,
          {
            backgroundColor: previewBg,
            borderColor: isDark ? "#29352F" : "#D8D1C7",
          },
        ]}
      >
        <View style={styles.previewTopLine}>
          <View
            style={[
              styles.previewSmallLine,
              { backgroundColor: isDark ? "#B8B8B0" : "#66635D" },
            ]}
          />
        </View>
        <View style={styles.previewHeroRow}>
          {isSystem ? (
            <>
              <View
                style={[styles.previewHalfHero, { backgroundColor: "#DDE2DF" }]}
              />
              <View
                style={[styles.previewHalfHero, { backgroundColor: "#202824" }]}
              />
            </>
          ) : (
            <View
              style={[styles.previewHero, { backgroundColor: previewCard }]}
            />
          )}
          <View
            style={[styles.previewCoin, { backgroundColor: palette.accent }]}
          />
        </View>
        <View style={styles.previewBlocksRow}>
          <View style={[styles.previewBlock, { backgroundColor: rowBg }]} />
          <View style={[styles.previewBlock, { backgroundColor: rowBg }]} />
        </View>
        <View style={[styles.previewLine, { backgroundColor: rowBg }]} />
        <View style={[styles.previewLine, { backgroundColor: rowBg }]} />
      </View>

      <Text style={[styles.themeLabel, { color: palette.ink }]}>
        {theme[0].toUpperCase() + theme.slice(1)}
      </Text>
      <View
        style={[
          styles.radioOuter,
          { borderColor: selected ? palette.accent : "#A9A197" },
        ]}
      >
        {selected ? (
          <View
            style={[styles.radioInner, { backgroundColor: palette.accent }]}
          />
        ) : null}
      </View>
    </Pressable>
  );
}

function SettingToggle({
  icon,
  label,
  value,
  palette,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: boolean;
  palette: Palette;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={onPress}
      style={styles.settingRow}
    >
      <Ionicons name={icon} size={18} color={palette.accent} />
      <Text style={[styles.settingLabel, { color: palette.ink }]}>{label}</Text>
      <View
        style={[
          styles.switchTrack,
          { backgroundColor: value ? palette.accent : palette.offTrack },
        ]}
      >
        <View
          style={[
            styles.switchThumb,
            value ? styles.switchThumbOn : styles.switchThumbOff,
          ]}
        />
      </View>
    </Pressable>
  );
}

export default function AppearanceScreen() {
  const router = useRouter();
  const systemScheme = useColorScheme();
  const [settings, setSettings] = useState<AppearanceSettings>(
    DEFAULT_APPEARANCE_SETTINGS,
  );
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getAppearanceSettings().then((saved) => {
        if (active) {
          setSettings(saved);
          setLoaded(true);
        }
      });
      return () => {
        active = false;
      };
    }, []),
  );

  const effectiveTheme = getEffectiveAppearanceTheme(
    settings,
    systemScheme ?? null,
  );
  const palette = useMemo(() => PALETTES[effectiveTheme], [effectiveTheme]);

  const updateSettings = async (next: AppearanceSettings) => {
    setSettings(next);
    try {
      await saveAppearanceSettings(next);
    } catch {
      // Keep the current selection responsive; it will be retried on the next change.
    }
  };

  const selectTheme = (theme: AppearanceTheme) => {
    void updateSettings({ ...settings, theme });
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.bg }]}
      edges={["top", "bottom"]}
    >
      <StatusBar
        barStyle={effectiveTheme === "dark" ? "light-content" : "dark-content"}
        backgroundColor={palette.bg}
      />

      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={[
            styles.backButton,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <Ionicons name="chevron-back" size={22} color={palette.ink} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.ink }]}>
          Appearance
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        pointerEvents={loaded ? "auto" : "none"}
        contentContainerStyle={styles.content}
      >
        <View style={styles.sectionHeading}>
          <Text style={[styles.sectionTitle, { color: palette.ink }]}>
            Theme
          </Text>
          <Text style={[styles.sectionSubtitle, { color: palette.muted }]}>
            Choose how CoinScope looks
          </Text>
        </View>

        <View style={styles.themeOptions}>
          {(["light", "dark", "system"] as AppearanceTheme[]).map((theme) => (
            <ThemePreview
              key={theme}
              theme={theme}
              selected={settings.theme === theme}
              palette={palette}
              onPress={() => selectTheme(theme)}
            />
          ))}
        </View>

        <View style={styles.displayHeading}>
          <Text style={[styles.sectionTitle, { color: palette.ink }]}>
            Display
          </Text>
        </View>

        <View
          style={[
            styles.displayCard,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <SettingToggle
            icon="moon-outline"
            label="Auto dark mode at night"
            value={settings.autoDarkAtNight}
            palette={palette}
            onPress={() =>
              void updateSettings({
                ...settings,
                autoDarkAtNight: !settings.autoDarkAtNight,
              })
            }
          />
          <View
            style={[styles.rowDivider, { backgroundColor: palette.divider }]}
          />
          <SettingToggle
            icon="sparkles-outline"
            label="Reduce motion"
            value={settings.reduceMotion}
            palette={palette}
            onPress={() =>
              void updateSettings({
                ...settings,
                reduceMotion: !settings.reduceMotion,
              })
            }
          />
        </View>

        <View style={[styles.infoNote, { backgroundColor: palette.note }]}>
          <Ionicons
            name="information-circle-outline"
            size={19}
            color={palette.accent}
          />
          <Text style={[styles.infoText, { color: palette.muted }]}>
            The camera screen always stays dark for better coin capture.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: "700",
    marginLeft: -42,
  },
  headerSpacer: { width: 42 },
  content: { paddingHorizontal: 18, paddingTop: 22, paddingBottom: 26 },
  sectionHeading: { marginLeft: 8, marginBottom: 14 },
  sectionTitle: { fontFamily: SERIF, fontSize: 17, fontWeight: "700" },
  sectionSubtitle: { fontFamily: SERIF, fontSize: 13, marginTop: 4 },
  themeOptions: { flexDirection: "row", gap: 8 },
  themeOption: {
    flex: 1,
    minWidth: 0,
    borderRadius: 19,
    paddingHorizontal: 8,
    paddingTop: 12,
    paddingBottom: 10,
    alignItems: "center",
  },
  previewFrame: {
    width: "100%",
    maxWidth: 76,
    height: 138,
    borderWidth: 1,
    borderRadius: 12,
    padding: 7,
    overflow: "hidden",
  },
  previewTopLine: { height: 15, justifyContent: "center" },
  previewSmallLine: { width: 30, height: 5, borderRadius: 3 },
  previewHeroRow: {
    height: 42,
    borderRadius: 7,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    position: "relative",
  },
  previewHero: { ...StyleSheet.absoluteFillObject, borderRadius: 7 },
  previewHalfHero: { flex: 1, height: "100%" },
  previewCoin: {
    position: "absolute",
    width: 20,
    height: 20,
    borderRadius: 10,
    right: 5,
    top: 11,
  },
  previewBlocksRow: { flexDirection: "row", gap: 4, marginTop: 7 },
  previewBlock: { flex: 1, height: 22, borderRadius: 6 },
  previewLine: { height: 9, borderRadius: 4, marginTop: 5 },
  themeLabel: {
    fontFamily: SERIF,
    fontSize: 14,
    fontWeight: "700",
    marginTop: 11,
  },
  radioOuter: {
    width: 21,
    height: 21,
    borderRadius: 11,
    borderWidth: 1.8,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 7,
  },
  radioInner: { width: 10, height: 10, borderRadius: 5 },
  displayHeading: { marginTop: 27, marginLeft: 8, marginBottom: 10 },
  displayCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  settingRow: { minHeight: 63, flexDirection: "row", alignItems: "center" },
  settingLabel: { flex: 1, fontFamily: SERIF, fontSize: 14, marginLeft: 13 },
  switchTrack: {
    width: 48,
    height: 27,
    borderRadius: 14,
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  switchThumb: {
    width: 21,
    height: 21,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
  },
  switchThumbOff: { alignSelf: "flex-start" },
  switchThumbOn: { alignSelf: "flex-end" },
  rowDivider: { height: 1, marginLeft: 1 },
  infoNote: {
    borderRadius: 17,
    marginTop: 22,
    paddingHorizontal: 15,
    paddingVertical: 15,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  infoText: { flex: 1, fontFamily: SERIF, fontSize: 13, lineHeight: 19 },
});
