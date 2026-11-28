import { useAppTheme, createAdaptiveStyles } from "../lib/theme";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { getCollection } from "../lib/collection";
import { getProfile, UserProfile } from "../lib/profile";
import { getScanHistory } from "../lib/scanHistory";
import { OB_COLORS, SERIF } from "./components/OnboardingShared";

function ProfileAvatar({ profile, size = 104 }: { profile: UserProfile | null; size?: number }) {
  const name = profile?.fullName?.trim() || "Collector";
  const initial = name.charAt(0).toUpperCase();

  return (
    <View
      style={[
        styles.avatarOuter,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      {profile?.photoUri ? (
        <Image
          source={{ uri: profile.photoUri }}
          style={{ width: "100%", height: "100%", borderRadius: size / 2 }}
        />
      ) : (
        <View style={[styles.avatarInner, { borderRadius: size / 2 }]}>
          <Text style={[styles.avatarInitial, { fontSize: size * 0.48 }]}>
            {initial}
          </Text>
        </View>
      )}
    </View>
  );
}

function Stat({ value, label, bordered }: { value: string | number; label: string; bordered?: boolean }) {
  return (
    <View style={[styles.stat, bordered && styles.statBordered]}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  value: string;
}) {
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon} size={19} color={OB_COLORS.brown} />
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

export default function ProfileScreen() {
  const appTheme = useAppTheme();
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [coinCount, setCoinCount] = useState(0);
  const [scanCount, setScanCount] = useState(0);
  const [countryCount, setCountryCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      Promise.all([getProfile(), getCollection(), getScanHistory()])
        .then(([savedProfile, collection, history]) => {
          if (!active) return;
          setProfile(savedProfile);
          setCoinCount(collection.length);
          setScanCount(history.length);

          const countries = new Set<string>();
          [...collection, ...history].forEach((record) => {
            const country = record.analysis?.country?.trim();
            if (country) countries.add(country.toLocaleLowerCase());
          });
          setCountryCount(countries.size);
        })
        .catch(() => {
          if (!active) return;
          setProfile(null);
          setCoinCount(0);
          setScanCount(0);
          setCountryCount(0);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  const name = profile?.fullName?.trim() || "Collector";
  const username = profile?.username?.trim().replace(/^@+/, "") || "collector";
  const level = profile?.level || "Beginner";

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <StatusBar barStyle={appTheme.isDark ? "light-content" : "dark-content"} backgroundColor={appTheme.palette.background} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backButton}
            activeOpacity={0.75}
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={22} color={OB_COLORS.ink} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Profile</Text>
          <View style={styles.headerBalance} />
        </View>

        <View style={styles.identitySection}>
          <ProfileAvatar profile={profile} />
          <Text style={styles.profileName} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.username}>@{username}</Text>
        </View>

        <View style={styles.statsCard}>
          <Stat value={coinCount} label="Coins" />
          <Stat value={scanCount} label="Scans" bordered />
          <Stat value={countryCount} label="Countries" />
        </View>

        <Text style={styles.sectionTitle}>Personal details</Text>
        <View style={styles.detailsCard}>
          <DetailRow icon="person-outline" label="Full name" value={name} />
          <View style={styles.rowDivider} />
          <DetailRow icon="ribbon-outline" label="Collector level" value={level} />
          <View style={styles.rowDivider} />
          <DetailRow icon="call-outline" label="Phone" value={profile?.phone?.trim() || "Not added"} />
          <View style={styles.rowDivider} />
          <DetailRow icon="globe-outline" label="Country" value={profile?.country || "Not added"} />
        </View>

        <TouchableOpacity
          style={styles.editButton}
          activeOpacity={0.85}
          onPress={() => router.push("/edit-profile")}
        >
          <Ionicons name="pencil" size={17} color={OB_COLORS.brown} />
          <Text style={styles.editButtonText}>Edit profile</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = createAdaptiveStyles(StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: OB_COLORS.bg,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingBottom: 24,
  },
  header: {
    height: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: OB_COLORS.card,
    borderWidth: 1,
    borderColor: OB_COLORS.cardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontFamily: SERIF,
    color: OB_COLORS.ink,
    fontSize: 18,
    fontWeight: "700",
  },
  headerBalance: {
    width: 42,
  },
  identitySection: {
    alignItems: "center",
    paddingTop: 26,
    paddingBottom: 20,
  },
  avatarOuter: {
    borderWidth: 2,
    borderColor: OB_COLORS.brown,
    padding: 3,
    backgroundColor: OB_COLORS.bg,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: OB_COLORS.brown,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 3,
  },
  avatarInner: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#D7DFDC",
  },
  avatarInitial: {
    fontFamily: SERIF,
    color: OB_COLORS.brown,
    fontWeight: "400",
  },
  profileName: {
    fontFamily: SERIF,
    color: OB_COLORS.ink,
    fontSize: 25,
    fontWeight: "700",
    marginTop: 10,
    maxWidth: "92%",
  },
  username: {
    fontFamily: SERIF,
    color: OB_COLORS.muted,
    fontSize: 14,
    marginTop: 2,
  },
  statsCard: {
    minHeight: 84,
    backgroundColor: OB_COLORS.card,
    borderWidth: 1,
    borderColor: OB_COLORS.cardBorder,
    borderRadius: 20,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    marginBottom: 22,
  },
  stat: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 0,
  },
  statBordered: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: OB_COLORS.cardBorder,
  },
  statValue: {
    fontFamily: SERIF,
    color: OB_COLORS.ink,
    fontSize: 22,
    fontWeight: "700",
  },
  statLabel: {
    fontFamily: SERIF,
    color: OB_COLORS.muted,
    fontSize: 12,
    marginTop: 4,
  },
  sectionTitle: {
    fontFamily: SERIF,
    color: OB_COLORS.ink,
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 9,
    marginLeft: 6,
  },
  detailsCard: {
    backgroundColor: OB_COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: OB_COLORS.cardBorder,
    paddingHorizontal: 16,
  },
  detailRow: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  detailLabel: {
    fontFamily: SERIF,
    color: OB_COLORS.muted,
    fontSize: 13,
    flex: 1,
  },
  detailValue: {
    fontFamily: SERIF,
    color: OB_COLORS.ink,
    fontSize: 13,
    fontWeight: "700",
    maxWidth: "48%",
    textAlign: "right",
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: OB_COLORS.cardBorder,
  },
  editButton: {
    minHeight: 54,
    borderRadius: 28,
    borderWidth: 1.3,
    borderColor: OB_COLORS.brown,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 9,
    marginTop: 20,
    marginHorizontal: 8,
  },
  editButtonText: {
    fontFamily: SERIF,
    color: OB_COLORS.brown,
    fontSize: 16,
    fontWeight: "700",
  },
}));
