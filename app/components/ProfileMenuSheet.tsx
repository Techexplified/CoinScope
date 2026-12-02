import { useAppTheme } from "../../lib/theme";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import {
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { UserProfile } from "../../lib/profile";
import { AppearanceTheme } from "../../lib/appearance";
import { SERIF } from "./OnboardingShared";

interface ProfileMenuSheetProps {
  visible: boolean;
  onClose: () => void;
  profile: UserProfile | null;
  downloadsCount?: number;
  appearanceTheme?: AppearanceTheme;
  onPressProfile: () => void;
  onPressDownloads?: () => void;
  onPressAppearance?: () => void;
  onPressHelp?: () => void;
  onPressExportImport?: () => void;
}

export default function ProfileMenuSheet({
  visible,
  onClose,
  profile,
  downloadsCount = 0,
  appearanceTheme = "light",
  onPressProfile,
  onPressDownloads,
  onPressAppearance,
  onPressHelp,
  onPressExportImport,
}: ProfileMenuSheetProps) {
  const { palette, settings } = useAppTheme();
  const insets = useSafeAreaInsets();

  const rawName = profile?.fullName?.trim() || "";
  const displayName = rawName.length > 0 ? rawName : "Collector";
  const userLevel = profile?.level || "Beginner";
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <Modal
      visible={visible}
      transparent
      animationType={settings.reduceMotion ? "none" : "slide"}
      onRequestClose={onClose}
    >
      <Pressable style={[styles.backdrop, { backgroundColor: palette.mode === "dark" ? "rgba(0,0,0,0.68)" : "rgba(0,0,0,0.45)" }]} onPress={onClose}>
        <Pressable
          style={[
            styles.sheetContainer,
            { backgroundColor: palette.surface, borderColor: palette.border, paddingBottom: Math.max(insets.bottom + 16, 28) },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          {/* Top drag handle indicator */}
          <View style={[styles.handleIndicator, { backgroundColor: palette.muted }]} />

          {/* User info row */}
          <View style={styles.userHeaderRow}>
            {/* Avatar */}
            <View style={[styles.avatarWrap, { backgroundColor: palette.tile, borderColor: palette.accent }]}>
              {profile?.photoUri ? (
                <Image
                  source={{ uri: profile.photoUri }}
                  style={styles.avatarImage}
                />
              ) : (
                <Text style={[styles.avatarInitial, { color: palette.accent }]}>{initial}</Text>
              )}
            </View>

            {/* Name & Collector Level */}
            <View style={styles.userInfoWrap}>
              <Text style={[styles.userName, { color: palette.text }]} numberOfLines={1}>
                {displayName}
              </Text>
              <Text style={[styles.userLevel, { color: palette.muted }]} numberOfLines={1}>
                {userLevel}
              </Text>
            </View>

            {/* Close button */}
            <TouchableOpacity
              style={[styles.closeButton, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}
              activeOpacity={0.7}
              onPress={onClose}
              hitSlop={10}
            >
              <Ionicons name="close" size={20} color={palette.text} />
            </TouchableOpacity>
          </View>

          {/* Thin divider */}
          <View style={[styles.divider, { backgroundColor: palette.divider }]} />

          {/* Menu Options List */}
          <View style={styles.menuList}>
            {/* 1. Profile (Create / Edit profile) */}
            <TouchableOpacity
              style={styles.menuItem}
              activeOpacity={0.7}
              onPress={onPressProfile}
            >
              <View style={[styles.iconCircle, { backgroundColor: palette.tile }]} >
                <Ionicons name="person-outline" size={20} color={palette.accent} />
              </View>
              <View style={styles.menuItemTextWrap}>
                <Text style={[styles.menuItemTitle, { color: palette.text }]} >Profile</Text>
                <Text style={[styles.menuItemSubtitle, { color: palette.muted }]} >
                  View & edit details
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={palette.muted} />
            </TouchableOpacity>

            {/* 2. Downloads */}
            <TouchableOpacity
              style={styles.menuItem}
              activeOpacity={0.7}
              onPress={onPressDownloads}
            >
              <View style={[styles.iconCircle, { backgroundColor: palette.tile }]} >
                <Ionicons name="download-outline" size={20} color={palette.accent} />
              </View>
              <View style={styles.menuItemTextWrap}>
                <Text style={[styles.menuItemTitle, { color: palette.text }]} >Downloads</Text>
                <Text style={[styles.menuItemSubtitle, { color: palette.muted }]} >Reports & exports</Text>
              </View>
              {downloadsCount > 0 && (
                <View style={[styles.countBadge, { backgroundColor: palette.accent }]} >
                  <Text style={[styles.countBadgeText, { color: palette.background }]} >{downloadsCount}</Text>
                </View>
              )}
              <Ionicons name="chevron-forward" size={17} color={palette.muted} />
            </TouchableOpacity>

            {/* 3. Appearance */}
            <TouchableOpacity
              style={styles.menuItem}
              activeOpacity={0.7}
              onPress={onPressAppearance}
            >
              <View style={[styles.iconCircle, { backgroundColor: palette.tile }]} >
                <Ionicons
                  name="color-palette-outline"
                  size={20}
                  color={palette.accent}
                />
              </View>
              <View style={styles.menuItemTextWrap}>
                <Text style={[styles.menuItemTitle, { color: palette.text }]} >Appearance</Text>
                <Text style={[styles.menuItemSubtitle, { color: palette.muted }]} >Light / Dark / System</Text>
              </View>
              <Text style={[styles.appearanceStatusText, { color: palette.muted }]} >
                {appearanceTheme[0].toUpperCase() + appearanceTheme.slice(1)}
              </Text>
              <Ionicons name="chevron-forward" size={17} color={palette.muted} />
            </TouchableOpacity>

            {/* 4. Help & feedback */}
            <TouchableOpacity
              style={styles.menuItem}
              activeOpacity={0.7}
              onPress={onPressHelp}
            >
              <View style={[styles.iconCircle, { backgroundColor: palette.tile }]} >
                <Ionicons
                  name="help-circle-outline"
                  size={20}
                  color={palette.accent}
                />
              </View>
              <View style={styles.menuItemTextWrap}>
                <Text style={[styles.menuItemTitle, { color: palette.text }]} >Help & feedback</Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={palette.muted} />
            </TouchableOpacity>

            {/* 5. Export & import */}
            <TouchableOpacity
              style={styles.menuItem}
              activeOpacity={0.7}
              onPress={onPressExportImport}
            >
              <View style={[styles.iconCircle, { backgroundColor: palette.tile }]} >
                <Ionicons
                  name="swap-vertical-outline"
                  size={20}
                  color={palette.accent}
                />
              </View>
              <View style={styles.menuItemTextWrap}>
                <Text style={[styles.menuItemTitle, { color: palette.text }]} >Export & Import</Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={palette.muted} />
            </TouchableOpacity>
          </View>

          {/* App version footer */}
          <Text style={[styles.versionFooter, { color: palette.muted }]}>CoinScope v2.0</Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.45)",
    justifyContent: "flex-end",
  },
  sheetContainer: {
    backgroundColor: "transparent",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 22,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: "transparent",
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: -3 },
        shadowOpacity: 0.12,
        shadowRadius: 10,
      },
      android: {
        elevation: 10,
      },
      default: {},
    }),
  },
  handleIndicator: {
    width: 40,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: "transparent",
    alignSelf: "center",
    marginBottom: 16,
  },
  userHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatarWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: "#B0865E",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 27,
  },
  avatarInitial: {
    fontFamily: SERIF,
    fontSize: 22,
    fontWeight: "700",
    color: "#936039",
  },
  userInfoWrap: {
    flex: 1,
    marginHorizontal: 14,
  },
  userName: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: "700",
    color: "#25211D",
  },
  userLevel: {
    fontSize: 13,
    color: "#756D63",
    marginTop: 2,
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  divider: {
    height: 1,
    backgroundColor: "#E6DFD3",
    marginVertical: 18,
  },
  menuList: {
    gap: 6,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  menuItemTextWrap: {
    flex: 1,
    marginLeft: 14,
  },
  menuItemTitle: {
    fontFamily: SERIF,
    fontSize: 15.5,
    fontWeight: "700",
    color: "#25211D",
  },
  menuItemSubtitle: {
    fontSize: 12,
    color: "#756D63",
    marginTop: 1.5,
  },
  countBadge: {
    backgroundColor: "transparent",
    borderRadius: 11,
    minWidth: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    marginRight: 8,
  },
  countBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  appearanceStatusText: {
    fontSize: 13,
    color: "#756D63",
    marginRight: 8,
  },
  versionFooter: {
    textAlign: "center",
    fontSize: 11.5,
    color: "#756D63",
    marginTop: 24,
  },
});
