import { useAppTheme } from "../../lib/theme";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type TabKey = "home" | "scan" | "collection" | "explore" | "profile";

interface BottomTabBarProps {
  active: TabKey;
  onScanPress?: () => void;
}

export default function BottomTabBar({ active, onScanPress }: BottomTabBarProps) {
  const { palette } = useAppTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const handleTabPress = (tabKey: TabKey) => {
    if (tabKey === "home") {
      router.push("/");
    } else if (tabKey === "scan") {
      if (onScanPress) {
        onScanPress();
      } else {
        router.push("/");
      }
    } else if (tabKey === "collection") {
      router.push("/collection");
    }
  };

  return (
    <View
      style={[
        styles.tabBar,
        {
          backgroundColor: palette.surface,
          borderTopColor: palette.divider,
          paddingBottom: Math.max(insets.bottom, 12),
        },
      ]}
    >
      {/* Home Tab */}
      <TouchableOpacity
        style={styles.tabItem}
        activeOpacity={0.7}
        onPress={() => handleTabPress("home")}
      >
        <Ionicons
          name={active === "home" ? "home" : "home-outline"}
          size={22}
          color={active === "home" ? palette.accent : palette.muted}
        />
        <Text
          style={[
            styles.tabLabel,
            { color: active === "home" ? palette.accent : palette.muted },
          ]}
        >
          Home
        </Text>
      </TouchableOpacity>

      {/* Center Scan Tab */}
      <TouchableOpacity
        style={styles.centerTabItem}
        activeOpacity={0.85}
        onPress={() => handleTabPress("scan")}
      >
        <View style={[styles.centerButtonOuter, { backgroundColor: palette.accent, borderColor: palette.surface }]}>
          <Ionicons name="camera-outline" size={22} color={palette.background} />
        </View>
        <Text style={[styles.centerLabel, { color: palette.accent }]}>Scan</Text>
      </TouchableOpacity>

      {/* Collection Tab */}
      <TouchableOpacity
        style={styles.tabItem}
        activeOpacity={0.7}
        onPress={() => handleTabPress("collection")}
      >
        <Ionicons
          name={active === "collection" ? "layers" : "layers-outline"}
          size={22}
          color={active === "collection" ? palette.accent : palette.muted}
        />
        <Text
          style={[
            styles.tabLabel,
            { color: active === "collection" ? palette.accent : palette.muted },
          ]}
        >
          Collection
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "flex-end",
    backgroundColor: "transparent",
    borderTopWidth: 1,
    borderTopColor: "transparent",
    paddingTop: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  tabLabel: {
    fontSize: 10.5,
    color: "#756D63",
    fontWeight: "500",
    marginTop: 3,
  },
  tabLabelActive: {
    color: "#936039",
    fontWeight: "700",
  },
  centerTabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -20,
  },
  centerButtonOuter: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#936039",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3.5,
    borderColor: "#F1ECE4",
    ...Platform.select({
      ios: {
        shadowColor: "#3B2410",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.2,
        shadowRadius: 4,
      },
      android: {
        elevation: 4,
      },
      default: {},
    }),
  },
  centerLabel: {
    fontSize: 10.5,
    color: "#936039",
    fontWeight: "600",
    marginTop: 2,
  },
});
